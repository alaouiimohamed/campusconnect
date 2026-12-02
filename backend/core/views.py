import logging
from datetime import date

from django.db import DatabaseError, connection, transaction
from django.db.models import Count, F, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User

from .inscriptions import annuler, inscrire, places_restantes
from .models import (
    Categorie,
    CentreInteret,
    Evenement,
    Favori,
    Filiere,
    Inscription,
    Organisateur,
    Paiement,
    Preferences,
)
from .notifications import notifier_evenement_publie
from .permissions import (
    EstAdministrateur,
    EstAdministrateurValidation,
    EstEtudiant,
    EstEtudiantMesInscriptions,
    EstEtudiantPreferences,
    EstOrganisateurMesEvenements,
    EstOrganisateurOuProfesseur,
    EstOrganisateurProprietaire,
)
from .recommandations import recommander
from .serializers import (
    STATUTS_CATALOGUE,
    CategorieResumeSerializer,
    CategorieSerializer,
    CentreInteretSerializer,
    EvenementCreateSerializer,
    EvenementListSerializer,
    EvenementUpdateSerializer,
    EvenementValidationSerializer,
    FiliereSerializer,
    InscriptionSerializer,
    MesEvenementSerializer,
    MesInscriptionSerializer,
    PreferencesSerializer,
)
from .statuts import STATUTS_A_REVALIDER, STATUTS_PUBLICS

logger = logging.getLogger(__name__)


class HealthView(APIView):
    """GET /api/health/ : vérifie que l'API et la base répondent."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except DatabaseError:
            logger.exception("Health check : base de données injoignable")
            return Response(
                {"status": "error", "database": "unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"status": "ok"})


class EvenementPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 50


def _parser_date_filtre(valeur, nom_champ):
    try:
        date_val = parse_date(valeur)
    except ValueError:
        date_val = None
    if date_val is None:
        raise ValidationError(
            {nom_champ: ["Date invalide : utilisez le format YYYY-MM-DD."]}
        )
    return date_val


class EvenementListCreateView(generics.ListCreateAPIView):
    """GET et POST /api/evenements/ (US04 & US07).

    GET : catalogue public, trié par date_debut croissante, paginé.
    - Par défaut : PUBLIE, COMPLET, EN_COURS.
    - Avec ?passes=1 : uniquement TERMINE.
    - BROUILLON, EN_ATTENTE et ANNULE ne sont jamais retournés.
    Filtres : ?categorie=<id>, ?recherche=<texte> (ou ?q=<texte> ; titre,
    description et lieu), ?passes=1, ?centre=<slug> (centre d'intérêt),
    ?lieu=<texte>, ?date=AAAA-MM-JJ, ?date_debut=AAAA-MM-JJ et
    ?date_fin=AAAA-MM-JJ (400 si la date est invalide), ?du=AAAA-MM-JJ et
    ?au=AAAA-MM-JJ (jour de début, bornes incluses ; liste vide si la date
    est invalide), ?disponibles=1 (places restantes).

    POST : création d'un événement, réservée aux rôles ORGANISATEUR et
    PROFESSEUR (401 sans jeton, 403 sinon).
    """

    pagination_class = EvenementPagination

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), EstOrganisateurOuProfesseur()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return EvenementCreateSerializer
        return EvenementListSerializer

    def get_queryset(self):
        params = self.request.query_params
        passes = (params.get("passes") or "").strip().lower() in ("1", "true", "oui")
        statuts = (Evenement.Statut.TERMINE,) if passes else STATUTS_CATALOGUE

        queryset = (
            Evenement.objects.filter(statut__in=statuts)
            .select_related("organisateur__user")
            .prefetch_related("categories")
            .annotate(
                nb_inscrits_confirmes=Count(
                    "inscriptions",
                    filter=Q(inscriptions__statut=Inscription.Statut.CONFIRMEE),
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
            .order_by("date_debut", "id")
        )

        categorie_id = (params.get("categorie") or "").strip()
        if categorie_id:
            if not categorie_id.isdigit():
                return queryset.none()
            queryset = queryset.filter(categories__id=int(categorie_id)).distinct()

        lieu = (params.get("lieu") or "").strip()
        if lieu:
            queryset = queryset.filter(lieu__icontains=lieu)

        date_param = (params.get("date") or "").strip()
        if date_param:
            queryset = queryset.filter(
                date_debut__date=_parser_date_filtre(date_param, "date")
            )

        date_debut_param = (params.get("date_debut") or "").strip()
        if date_debut_param:
            queryset = queryset.filter(
                date_debut__date__gte=_parser_date_filtre(
                    date_debut_param, "date_debut"
                )
            )

        date_fin_param = (params.get("date_fin") or "").strip()
        if date_fin_param:
            queryset = queryset.filter(
                date_debut__date__lte=_parser_date_filtre(date_fin_param, "date_fin")
            )

        recherche = (params.get("recherche") or params.get("q") or "").strip()
        if recherche:
            queryset = queryset.filter(
                Q(titre__icontains=recherche)
                | Q(description__icontains=recherche)
                | Q(lieu__icontains=recherche)
            )

        centre = (params.get("centre") or "").strip()
        if centre:
            queryset = queryset.filter(centres_interet__slug=centre).distinct()

        for param, lookup in (
            ("du", "date_debut__date__gte"),
            ("au", "date_debut__date__lte"),
        ):
            valeur = (params.get(param) or "").strip()
            if valeur:
                try:
                    jour = date.fromisoformat(valeur)
                except ValueError:
                    return queryset.none()
                queryset = queryset.filter(**{lookup: jour})

        if (params.get("disponibles") or "").strip().lower() in ("1", "true", "oui"):
            queryset = queryset.filter(
                Q(capacite__isnull=True)
                | Q(
                    capacite__gt=F("nb_inscrits_confirmes")
                    + F("nb_paiements_en_attente")
                )
            )

        return queryset.prefetch_related("centres_interet")

    def perform_create(self, serializer):
        with transaction.atomic():
            organisateur, _ = Organisateur.objects.get_or_create(user=self.request.user)
            serializer.save(organisateur=organisateur)


EVENEMENT_INTROUVABLE = "Événement introuvable."

# Statuts dans lesquels l'organisateur peut encore modifier son événement
# (un événement PUBLIE ou COMPLET modifié repasse EN_ATTENTE, voir le serializer).
STATUTS_MODIFIABLES = (
    Evenement.Statut.BROUILLON,
    Evenement.Statut.EN_ATTENTE,
    *STATUTS_A_REVALIDER,
)
LIBELLES_NON_MODIFIABLES = {
    Evenement.Statut.EN_COURS: "en cours",
    Evenement.Statut.TERMINE: "terminé",
    Evenement.Statut.ANNULE: "annulé",
}


class EvenementDetailView(generics.RetrieveUpdateAPIView):
    """GET et PATCH /api/evenements/<id>/ (US08).

    GET : un événement PUBLIE, COMPLET, EN_COURS ou TERMINE est visible par
    tous ; BROUILLON, EN_ATTENTE et ANNULE ne sont visibles que par son
    organisateur (404 pour les autres, pour ne pas révéler un brouillon).
    PATCH : réservé à l'organisateur de l'événement (401 sans jeton, 404 si
    absent, 403 sinon). PUT n'est pas proposé.
    """

    serializer_class = EvenementUpdateSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsAuthenticated(), EstOrganisateurProprietaire()]
        return [AllowAny()]

    def get_queryset(self):
        queryset = Evenement.objects.select_related("organisateur__user")
        if self.request.method == "PATCH":
            # Verrou pendant la modification : la capacité est comparée aux
            # inscriptions confirmées sans risque d'inscription simultanée.
            queryset = queryset.select_for_update(of=("self",))
        return queryset

    def get_object(self):
        evenement = self.get_queryset().filter(pk=self.kwargs["pk"]).first()
        if evenement is None:
            raise NotFound(EVENEMENT_INTROUVABLE)
        user = self.request.user
        est_admin = bool(
            user
            and user.is_authenticated
            and (user.role == User.Role.ADMIN or user.is_superuser)
        )
        if (
            self.request.method != "PATCH"
            and evenement.statut not in STATUTS_PUBLICS
            and evenement.organisateur_id != user.pk
            and not est_admin
        ):
            raise NotFound(EVENEMENT_INTROUVABLE)
        self.check_object_permissions(self.request, evenement)
        return evenement

    def retrieve(self, request, *args, **kwargs):
        evenement = self.get_object()
        data = self.get_serializer(evenement).data
        # Places restantes (US09) : capacité moins les inscriptions confirmées.
        data["places_restantes"] = places_restantes(evenement)
        return Response(data)

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            evenement = self.get_object()
            if evenement.statut not in STATUTS_MODIFIABLES:
                libelle = LIBELLES_NON_MODIFIABLES[evenement.statut]
                return Response(
                    {
                        "detail": f"Cet événement est {libelle} : "
                        "il ne peut plus être modifié."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            serializer = self.get_serializer(evenement, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
        return Response(serializer.data)


class InscriptionView(APIView):
    """Inscription d'un étudiant à un événement : /api/evenements/<id>/inscription/.

    - POST : inscription (US09), 201 ;
    - DELETE : annulation (US10), 200 ; l'inscription passe ANNULEE.

    Réservé au rôle ETUDIANT (401 sans jeton, 403 sinon). Les règles et le
    verrou sur l'événement sont dans core.inscriptions (inscrire, annuler).
    """

    permission_classes = [IsAuthenticated, EstEtudiant]

    def post(self, request, pk):
        resultat = inscrire(request.user, pk)
        data = InscriptionSerializer(resultat.inscription).data
        data["places_restantes"] = resultat.places_restantes
        data["position_liste_attente"] = resultat.position_liste_attente
        return Response(data, status=status.HTTP_201_CREATED)

    def delete(self, request, pk):
        resultat = annuler(request.user, pk)
        data = InscriptionSerializer(resultat.inscription).data
        data["places_restantes"] = resultat.places_restantes
        data["position_liste_attente"] = None
        return Response(data, status=status.HTTP_200_OK)


class MesInscriptionsView(generics.ListAPIView):
    """GET /api/inscriptions/mes/ : inscriptions de l'étudiant connecté (US09).

    Toutes ses inscriptions (confirmées, en liste d'attente ou annulées), de
    la plus récente à la plus ancienne, avec l'événement résumé.
    """

    serializer_class = MesInscriptionSerializer
    permission_classes = [IsAuthenticated, EstEtudiantMesInscriptions]

    def get_queryset(self):
        return (
            Inscription.objects.filter(user=self.request.user)
            .select_related("evenement")
            .prefetch_related("evenement__categories")
            .annotate(
                confirmees=Count(
                    "evenement__inscriptions",
                    filter=Q(
                        evenement__inscriptions__statut=Inscription.Statut.CONFIRMEE
                    ),
                    distinct=True,
                ),
                nb_paiements_en_attente=Count(
                    "evenement__paiements",
                    filter=Q(
                        evenement__paiements__statut=Paiement.Statut.EN_ATTENTE,
                        evenement__paiements__expire_le__gt=timezone.now(),
                    ),
                    distinct=True,
                ),
            )
            .order_by("-date_inscription", "-id")
        )


class MesEvenementsView(generics.ListAPIView):
    """GET /api/evenements/mes/ : événements de l'organisateur connecté.

    Réservé aux rôles ORGANISATEUR et PROFESSEUR (401 sans jeton, 403
    sinon). Tous ses événements, quel que soit leur statut, triés par date de
    début. Liste non paginée.
    """

    serializer_class = MesEvenementSerializer
    permission_classes = [IsAuthenticated, EstOrganisateurMesEvenements]

    def get_queryset(self):
        # La clé primaire d'Organisateur est l'id de l'utilisateur.
        return (
            Evenement.objects.filter(organisateur_id=self.request.user.pk)
            .prefetch_related("categories")
            .annotate(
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
            .order_by("date_debut", "id")
        )


class CategorieListCreateView(generics.ListCreateAPIView):
    """GET public et création réservée aux administrateurs."""

    queryset = Categorie.objects.all()
    serializer_class = CategorieSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), EstAdministrateur()]
        return [AllowAny()]


class CategorieDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Lecture publique et modification/suppression réservées aux administrateurs."""

    queryset = Categorie.objects.all()
    serializer_class = CategorieSerializer

    def get_permissions(self):
        if self.request.method in ("PUT", "PATCH", "DELETE"):
            return [IsAuthenticated(), EstAdministrateur()]
        return [AllowAny()]

    def destroy(self, request, *args, **kwargs):
        categorie = self.get_object()
        if categorie.evenements.exists():
            return Response(
                {
                    "detail": "Impossible de supprimer cette catégorie : "
                    "elle est utilisée par au moins un événement."
                },
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)


class EvenementEnAttenteListView(generics.ListAPIView):
    """GET /api/evenements/en-attente/ : liste des événements à valider (US14)."""

    serializer_class = EvenementCreateSerializer
    permission_classes = [IsAuthenticated, EstAdministrateurValidation]

    def get_queryset(self):
        return (
            Evenement.objects.filter(statut=Evenement.Statut.EN_ATTENTE)
            .select_related("organisateur__user")
            .prefetch_related("categories")
            .order_by("date_debut", "id")
        )


class EvenementValidationView(APIView):
    """POST /api/evenements/<id>/validation/ : validation ou refus par l'admin (US14).

    Réservé au rôle ADMIN (401 sans jeton, 403 sinon). L'événement doit être
    au statut EN_ATTENTE (400 sinon) :
    - decision="valider" -> statut=PUBLIE, motif_refus=""
    - decision="refuser" -> statut=BROUILLON, motif_refus obligatoire
    """

    permission_classes = [IsAuthenticated, EstAdministrateurValidation]

    def post(self, request, pk):
        with transaction.atomic():
            evenement = (
                Evenement.objects.select_for_update()
                .select_related("organisateur__user")
                .filter(pk=pk)
                .first()
            )
            if evenement is None:
                raise NotFound(EVENEMENT_INTROUVABLE)

            if evenement.statut != Evenement.Statut.EN_ATTENTE:
                return Response(
                    {
                        "detail": "Seuls les événements en attente de validation "
                        "peuvent être validés ou refusés."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            serializer = EvenementValidationSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)

            decision = serializer.validated_data["decision"]
            if decision == EvenementValidationSerializer.ACTION_VALIDER:
                evenement.statut = Evenement.Statut.PUBLIE
                evenement.motif_refus = ""
            else:
                evenement.statut = Evenement.Statut.BROUILLON
                evenement.motif_refus = serializer.validated_data["motif_refus"]

            evenement.save(update_fields=["statut", "motif_refus"])
            if decision == EvenementValidationSerializer.ACTION_VALIDER:
                notifier_evenement_publie(evenement)

        data = EvenementCreateSerializer(evenement).data
        data["motif_refus"] = evenement.motif_refus
        return Response(data, status=status.HTTP_200_OK)


# ==========================================
# Quiz de première connexion, préférences, recommandations, favoris
# ==========================================
class ReferentielView(APIView):
    """GET /api/referentiel/ : listes de choix du quiz et du profil (public).

    Filières, niveaux d'études, types d'événements (catégories) et centres
    d'intérêt.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(
            {
                "filieres": FiliereSerializer(Filiere.objects.all(), many=True).data,
                "niveaux": [
                    {"code": code, "libelle": libelle}
                    for code, libelle in Preferences.Niveau.choices
                ],
                "categories": CategorieResumeSerializer(
                    Categorie.objects.all(), many=True
                ).data,
                "centres_interet": CentreInteretSerializer(
                    CentreInteret.objects.all(), many=True
                ).data,
            }
        )


def preferences_de(user):
    preferences, _ = Preferences.objects.get_or_create(user=user)
    return preferences


class PreferencesView(generics.RetrieveUpdateAPIView):
    """GET, PUT et PATCH /api/preferences/ : préférences de l'étudiant connecté.

    Réservé au rôle ETUDIANT (401 sans jeton, 403 sinon). Les préférences
    sont créées vides à la première lecture ; un enregistrement (PUT ou
    PATCH) marque le quiz comme complété (statut_quiz=COMPLETE).
    """

    serializer_class = PreferencesSerializer
    permission_classes = [IsAuthenticated, EstEtudiantPreferences]

    def get_object(self):
        return preferences_de(self.request.user)


class PreferencesPasserView(APIView):
    """POST /api/preferences/passer/ : l'étudiant passe le quiz pour l'instant.

    statut_quiz passe de A_FAIRE à PASSE (un quiz déjà complété le reste) :
    le quiz n'est plus proposé à la connexion, il reste accessible depuis
    le profil.
    """

    permission_classes = [IsAuthenticated, EstEtudiantPreferences]

    def post(self, request):
        preferences = preferences_de(request.user)
        if preferences.statut_quiz == Preferences.StatutQuiz.A_FAIRE:
            preferences.statut_quiz = Preferences.StatutQuiz.PASSE
            preferences.save(update_fields=["statut_quiz", "date_maj"])
        return Response(PreferencesSerializer(preferences).data)


class RecommandationsView(APIView):
    """GET /api/evenements/recommandes/?limite=6 : événements recommandés.

    Réservé au rôle ETUDIANT. Événements à venir ouverts aux inscriptions,
    hors ceux où l'étudiant est déjà inscrit, classés selon ses préférences
    (voir core.recommandations). Chaque élément du catalogue porte en plus
    `raison` (texte court ou null). Liste non paginée, 1 à 24 éléments.
    """

    permission_classes = [IsAuthenticated, EstEtudiantPreferences]

    def get(self, request):
        try:
            limite = int(request.query_params.get("limite", 6))
        except ValueError:
            limite = 6
        limite = min(max(limite, 1), 24)
        resultats = []
        for recommandation in recommander(request.user, limite):
            data = EvenementListSerializer(recommandation.evenement).data
            data["raison"] = recommandation.raison
            resultats.append(data)
        return Response(resultats)


class FavoriListView(generics.ListAPIView):
    """GET /api/favoris/ : événements favoris de l'utilisateur connecté.

    Du plus récemment ajouté au plus ancien ; seuls les événements visibles
    publiquement sont renvoyés. Liste non paginée.
    """

    serializer_class = EvenementListSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return (
            Evenement.objects.filter(
                favoris__user=self.request.user, statut__in=STATUTS_PUBLICS
            )
            .select_related("organisateur__user")
            .prefetch_related("categories", "centres_interet")
            .annotate(
                nb_inscrits_confirmes=Count(
                    "inscriptions",
                    filter=Q(inscriptions__statut=Inscription.Statut.CONFIRMEE),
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
            .order_by("-favoris__date_creation", "id")
        )


class FavoriView(APIView):
    """POST et DELETE /api/evenements/<id>/favori/ : ajouter ou retirer un favori.

    Tout utilisateur connecté (401 sans jeton). POST : 201 (ajouté) ou 200
    (déjà favori) ; DELETE : 204, même si l'événement n'était pas favori.
    404 si l'événement n'existe pas ou n'est pas public.
    """

    permission_classes = [IsAuthenticated]

    def _evenement(self, pk):
        evenement = Evenement.objects.filter(pk=pk, statut__in=STATUTS_PUBLICS).first()
        if evenement is None:
            raise NotFound(EVENEMENT_INTROUVABLE)
        return evenement

    def post(self, request, pk):
        evenement = self._evenement(pk)
        _, cree = Favori.objects.get_or_create(user=request.user, evenement=evenement)
        return Response(
            {"evenement": evenement.pk, "favori": True},
            status=status.HTTP_201_CREATED if cree else status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        evenement = self._evenement(pk)
        Favori.objects.filter(user=request.user, evenement=evenement).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
