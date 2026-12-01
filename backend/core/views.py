import logging

from django.db import DatabaseError, connection, transaction
from django.db.models import Count, Q
from rest_framework import generics, status
from rest_framework.exceptions import NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User

from .inscriptions import annuler, inscrire, places_restantes
from .models import Categorie, Evenement, Inscription, Organisateur
from .permissions import (
    EstAdministrateur,
    EstAdministrateurValidation,
    EstEtudiant,
    EstEtudiantMesInscriptions,
    EstOrganisateurMesEvenements,
    EstOrganisateurOuProfesseur,
    EstOrganisateurProprietaire,
    EstOrganisateurProprietaireParticipants,
)
from .serializers import (
    STATUTS_CATALOGUE,
    CategorieSerializer,
    EvenementCreateSerializer,
    EvenementListSerializer,
    EvenementUpdateSerializer,
    EvenementValidationSerializer,
    InscriptionSerializer,
    MesEvenementSerializer,
    MesInscriptionSerializer,
    ParticipantSerializer,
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


class EvenementListCreateView(generics.ListCreateAPIView):
    """GET et POST /api/evenements/ (US04 & US07).

    GET : catalogue public, trié par date_debut croissante, paginé.
    - Par défaut : PUBLIE, COMPLET, EN_COURS.
    - Avec ?passes=1 : uniquement TERMINE.
    - BROUILLON, EN_ATTENTE et ANNULE ne sont jamais retournés.
    Filtres : ?categorie=<id>, ?recherche=<texte> (ou ?q=<texte>), ?passes=1.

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
                )
            )
            .order_by("date_debut", "id")
        )

        categorie_id = (params.get("categorie") or "").strip()
        if categorie_id:
            if not categorie_id.isdigit():
                return queryset.none()
            queryset = queryset.filter(categories__id=int(categorie_id)).distinct()

        recherche = (params.get("recherche") or params.get("q") or "").strip()
        if recherche:
            queryset = queryset.filter(
                Q(titre__icontains=recherche) | Q(lieu__icontains=recherche)
            )

        return queryset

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
                )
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
                )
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


class EvenementParticipantsView(APIView):
    """GET /api/evenements/<id>/participants/ : participants et compteurs (US11).

    Réservé à l'organisateur propriétaire de l'événement (401 sans jeton,
    404 si l'événement n'existe pas, 403 sinon).
    Filtre optionnel : ?statut=CONFIRMEE|LISTE_ATTENTE|ANNULEE.
    Par défaut, renvoie les inscriptions actives (CONFIRMEE et LISTE_ATTENTE).
    """

    permission_classes = [IsAuthenticated, EstOrganisateurProprietaireParticipants]

    def get(self, request, pk):
        evenement = Evenement.objects.filter(pk=pk).first()
        if evenement is None:
            raise NotFound(EVENEMENT_INTROUVABLE)
        self.check_object_permissions(request, evenement)

        statuts_valides = set(Inscription.Statut.values)
        statut_filtre = (request.query_params.get("statut") or "").strip().upper()
        if statut_filtre and statut_filtre not in statuts_valides:
            return Response(
                {
                    "statut": [
                        "Statut invalide : choisissez CONFIRMEE, "
                        "LISTE_ATTENTE ou ANNULEE."
                    ]
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        compteurs = evenement.inscriptions.aggregate(
            nb_inscrits_confirmes=Count(
                "id", filter=Q(statut=Inscription.Statut.CONFIRMEE)
            ),
            nb_liste_attente=Count(
                "id", filter=Q(statut=Inscription.Statut.LISTE_ATTENTE)
            ),
        )
        nb_confirmes = compteurs["nb_inscrits_confirmes"]
        nb_attente = compteurs["nb_liste_attente"]

        inscriptions = evenement.inscriptions.select_related("user").order_by(
            "date_inscription", "id"
        )
        if statut_filtre:
            inscriptions = inscriptions.filter(statut=statut_filtre)
        else:
            inscriptions = inscriptions.exclude(statut=Inscription.Statut.ANNULEE)

        return Response(
            {
                "evenement": {
                    "id": evenement.pk,
                    "titre": evenement.titre,
                    "statut": evenement.statut,
                    "capacite": evenement.capacite,
                },
                "nb_inscrits_confirmes": nb_confirmes,
                "nb_liste_attente": nb_attente,
                "places_restantes": places_restantes(evenement, nb_confirmes),
                "participants": ParticipantSerializer(inscriptions, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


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

        data = EvenementCreateSerializer(evenement).data
        data["motif_refus"] = evenement.motif_refus
        return Response(data, status=status.HTTP_200_OK)
