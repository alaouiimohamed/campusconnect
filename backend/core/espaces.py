"""Vues des espaces organisateur et administrateur.

Organisateur (et professeur) :
- GET /api/organisateur/tableau-de-bord/ : chiffres clés, prochains
  événements et dernières inscriptions ;
- GET /api/evenements/<id>/participants/ : inscrits d'un de ses événements ;
- DELETE /api/evenements/<id>/participants/<inscription_id>/ : retirer un
  inscrit (même règles qu'une annulation, la liste d'attente avance).

Administrateur :
- GET /api/admin/tableau-de-bord/ : chiffres de la plateforme ;
- GET /api/admin/utilisateurs/ : comptes, filtrables par rôle et recherche ;
- PATCH /api/admin/utilisateurs/<id>/ : rôle et activation d'un compte.
"""

from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User

from .inscriptions import STATUTS_ACTIFS, annuler, places_restantes
from .models import Categorie, Evenement, Inscription, Paiement, Preferences
from .permissions import EstAdministrateur, EstOrganisateurOuProfesseur

EVENEMENT_INTROUVABLE = "Événement introuvable."
NIVEAUX = dict(Preferences.Niveau.choices)


class EstOrganisateurEspace(EstOrganisateurOuProfesseur):
    message = "Réservé aux organisateurs et aux professeurs."


class EstOrganisateurOuAdministrateur(EstOrganisateurOuProfesseur):
    """Participants d'un événement : son organisateur, ou un administrateur."""

    message = "Seul l'organisateur de cet événement peut consulter ses participants."

    def has_permission(self, request, view):
        return super().has_permission(request, view) or (
            request.user.role == User.Role.ADMIN
        )


class EstAdministrateurEspace(EstAdministrateur):
    message = "Réservé aux administrateurs."


def _avec_comptes(queryset):
    """Annote les inscriptions confirmées et en liste d'attente."""
    return queryset.annotate(
        confirmees=Count(
            "inscriptions",
            filter=Q(inscriptions__statut=Inscription.Statut.CONFIRMEE),
            distinct=True,
        ),
        en_attente=Count(
            "inscriptions",
            filter=Q(inscriptions__statut=Inscription.Statut.LISTE_ATTENTE),
            distinct=True,
        ),
        nb_paiements_en_attente=Count(
            "paiements",
            filter=Q(
                paiements__statut=Paiement.Statut.EN_ATTENTE,
                paiements__expire_le__gt=timezone.now(),
            ),
            distinct=True,
        ),
    )


def _nom(user):
    return f"{user.first_name} {user.last_name}".strip() or user.email


def _parcours(user):
    preferences = getattr(user, "preferences", None)
    if preferences is None:
        return ""
    morceaux = [
        preferences.filiere.abrv if preferences.filiere_id else "",
        NIVEAUX.get(preferences.niveau, ""),
    ]
    return " · ".join(m for m in morceaux if m)


def _resume_evenement(evenement):
    confirmees = getattr(evenement, "confirmees", None)
    return {
        "id": evenement.id,
        "titre": evenement.titre,
        "date_debut": evenement.date_debut,
        "date_fin": evenement.date_fin,
        "lieu": evenement.lieu,
        "statut": evenement.statut,
        "capacite": evenement.capacite,
        "prix": evenement.prix,
        "is_paid": evenement.is_paid,
        "image_url": evenement.image_url,
        "categories": [{"id": c.id, "nom": c.nom} for c in evenement.categories.all()],
        "confirmees": confirmees,
        "liste_attente": getattr(evenement, "en_attente", None),
        "places_restantes": places_restantes(evenement, confirmees),
    }


# ==========================================
# Organisateur
# ==========================================
class TableauDeBordOrganisateurView(APIView):
    permission_classes = [IsAuthenticated, EstOrganisateurEspace]

    def get(self, request):
        evenements = _avec_comptes(
            Evenement.objects.filter(organisateur_id=request.user.pk).prefetch_related(
                "categories"
            )
        )
        ouverts = [
            e
            for e in evenements
            if e.statut in (Evenement.Statut.PUBLIE, Evenement.Statut.COMPLET)
        ]
        capacite = sum(e.capacite or 0 for e in ouverts if e.capacite)
        remplies = sum(e.confirmees for e in ouverts if e.capacite)
        maintenant = timezone.now()
        prochains = sorted(
            (
                e
                for e in evenements
                if e.date_debut
                and e.date_debut > maintenant
                and e.statut
                in (
                    Evenement.Statut.PUBLIE,
                    Evenement.Statut.COMPLET,
                    Evenement.Statut.EN_ATTENTE,
                )
            ),
            key=lambda e: e.date_debut,
        )[:3]
        dernieres = (
            Inscription.objects.filter(
                evenement__organisateur_id=request.user.pk, statut__in=STATUTS_ACTIFS
            )
            .select_related("user", "evenement")
            .order_by("-date_inscription", "-pk")[:6]
        )
        return Response(
            {
                "evenements_publies": sum(
                    e.statut
                    in (
                        Evenement.Statut.PUBLIE,
                        Evenement.Statut.COMPLET,
                        Evenement.Statut.EN_COURS,
                    )
                    for e in evenements
                ),
                "inscriptions": sum(e.confirmees for e in evenements),
                "liste_attente": sum(e.en_attente for e in evenements),
                "taux_remplissage": round(100 * remplies / capacite) if capacite else 0,
                "en_attente_validation": sum(
                    e.statut == Evenement.Statut.EN_ATTENTE for e in evenements
                ),
                "prochains": [_resume_evenement(e) for e in prochains],
                "dernieres_inscriptions": [
                    {
                        "id": i.id,
                        "etudiant": _nom(i.user),
                        "statut": i.statut,
                        "date_inscription": i.date_inscription,
                        "evenement": {"id": i.evenement_id, "titre": i.evenement.titre},
                    }
                    for i in dernieres
                ],
            }
        )


def _evenement_gere(request, pk):
    """Événement de l'organisateur connecté (ou d'un administrateur) : 404 s'il
    n'existe pas, 403 s'il appartient à un autre organisateur."""
    evenement = (
        _avec_comptes(Evenement.objects.filter(pk=pk))
        .prefetch_related("categories")
        .first()
    )
    if evenement is None:
        raise NotFound(EVENEMENT_INTROUVABLE)
    if (
        request.user.role != User.Role.ADMIN
        and evenement.organisateur_id != request.user.pk
    ):
        raise PermissionDenied(
            "Seul l'organisateur de cet événement peut consulter ses participants."
        )
    return evenement


class ParticipantsView(APIView):
    """GET /api/evenements/<id>/participants/ : inscrits, du premier au dernier.

    Toutes les inscriptions (confirmées, liste d'attente avec leur position,
    annulées) avec le nom, l'e-mail et le parcours de l'étudiant.
    """

    permission_classes = [IsAuthenticated, EstOrganisateurOuAdministrateur]

    def get(self, request, pk):
        evenement = _evenement_gere(request, pk)
        inscriptions = evenement.inscriptions.select_related(
            "user", "user__preferences__filiere"
        ).order_by("date_inscription", "pk")
        position = 0
        participants = []
        for inscription in inscriptions:
            rang = None
            if inscription.statut == Inscription.Statut.LISTE_ATTENTE:
                position += 1
                rang = position
            user = inscription.user
            participants.append(
                {
                    "id": inscription.id,
                    "statut": inscription.statut,
                    "date_inscription": inscription.date_inscription,
                    "position_liste_attente": rang,
                    "etudiant": {
                        "id": user.id,
                        "first_name": user.first_name,
                        "last_name": user.last_name,
                        "email": user.email,
                        "parcours": _parcours(user),
                    },
                }
            )
        return Response(
            {"evenement": _resume_evenement(evenement), "participants": participants}
        )


class RetirerParticipantView(APIView):
    """DELETE /api/evenements/<id>/participants/<inscription_id>/.

    L'inscription passe ANNULEE ; une place libérée est proposée au premier
    de la liste d'attente (mêmes règles que l'annulation par l'étudiant,
    impossible une fois l'événement commencé).
    """

    permission_classes = [IsAuthenticated, EstOrganisateurOuAdministrateur]

    def delete(self, request, pk, inscription_id):
        evenement = _evenement_gere(request, pk)
        inscription = evenement.inscriptions.filter(
            pk=inscription_id, statut__in=STATUTS_ACTIFS
        ).first()
        if inscription is None:
            raise NotFound("Inscription introuvable.")
        resultat = annuler(inscription.user, evenement.pk)
        return Response(
            {
                "id": resultat.inscription.id,
                "statut": resultat.inscription.statut,
                "places_restantes": resultat.places_restantes,
            }
        )


# ==========================================
# Administrateur
# ==========================================
class TableauDeBordAdminView(APIView):
    permission_classes = [IsAuthenticated, EstAdministrateurEspace]

    def get(self, request):
        roles = dict(
            User.objects.values_list("role").annotate(n=Count("id")).order_by()
        )
        statuts = dict(
            Evenement.objects.values_list("statut").annotate(n=Count("id")).order_by()
        )
        a_valider = (
            Evenement.objects.filter(statut=Evenement.Statut.EN_ATTENTE)
            .select_related("organisateur__user")
            .order_by("date_debut", "id")[:5]
        )
        capacite = Evenement.objects.filter(
            statut__in=[Evenement.Statut.PUBLIE, Evenement.Statut.COMPLET]
        ).aggregate(total=Sum("capacite"))["total"]
        confirmees = Inscription.objects.filter(
            statut=Inscription.Statut.CONFIRMEE,
            evenement__statut__in=[Evenement.Statut.PUBLIE, Evenement.Statut.COMPLET],
        ).count()
        return Response(
            {
                "utilisateurs": {
                    "total": sum(roles.values()),
                    **{role: roles.get(role, 0) for role in User.Role.values},
                },
                "evenements": {
                    "total": sum(statuts.values()),
                    **{s: statuts.get(s, 0) for s in Evenement.Statut.values},
                },
                "inscriptions": Inscription.objects.filter(
                    statut__in=STATUTS_ACTIFS
                ).count(),
                "taux_remplissage": (
                    round(100 * confirmees / capacite) if capacite else 0
                ),
                "categories": Categorie.objects.count(),
                "a_valider": [
                    {
                        "id": e.id,
                        "titre": e.titre,
                        "date_debut": e.date_debut,
                        "lieu": e.lieu,
                        "organisateur": e.organisateur.organisation
                        or _nom(e.organisateur.user),
                    }
                    for e in a_valider
                ],
            }
        )


class UtilisateurAdminSerializer(serializers.ModelSerializer):
    role = serializers.ChoiceField(
        choices=User.Role.choices,
        error_messages={"invalid_choice": "Rôle invalide."},
    )

    class Meta:
        model = User
        fields = [
            "id",
            "first_name",
            "last_name",
            "email",
            "role",
            "is_active",
            "date_joined",
            "last_login",
        ]
        read_only_fields = [
            "id",
            "first_name",
            "last_name",
            "email",
            "date_joined",
            "last_login",
        ]


class UtilisateursPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class UtilisateursAdminView(generics.ListAPIView):
    """GET /api/admin/utilisateurs/?role=&recherche=&page= (paginé, 20 par page)."""

    serializer_class = UtilisateurAdminSerializer
    permission_classes = [IsAuthenticated, EstAdministrateurEspace]
    pagination_class = UtilisateursPagination

    def get_queryset(self):
        queryset = User.objects.order_by("-date_joined", "-id")
        role = (self.request.query_params.get("role") or "").strip().upper()
        if role:
            queryset = queryset.filter(role=role)
        recherche = (self.request.query_params.get("recherche") or "").strip()
        if recherche:
            queryset = queryset.filter(
                Q(email__icontains=recherche)
                | Q(first_name__icontains=recherche)
                | Q(last_name__icontains=recherche)
            )
        return queryset


class UtilisateurAdminDetailView(generics.UpdateAPIView):
    """PATCH /api/admin/utilisateurs/<id>/ : `role` et `is_active`.

    Un administrateur ne peut pas modifier son propre compte (pour ne pas
    perdre l'accès à l'administration).
    """

    serializer_class = UtilisateurAdminSerializer
    permission_classes = [IsAuthenticated, EstAdministrateurEspace]
    queryset = User.objects.all()
    http_method_names = ["patch", "options"]

    def update(self, request, *args, **kwargs):
        user = self.get_object()
        if user.pk == request.user.pk:
            return Response(
                {"detail": "Vous ne pouvez pas modifier votre propre compte."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        kwargs["partial"] = True
        return super().update(request, *args, **kwargs)
