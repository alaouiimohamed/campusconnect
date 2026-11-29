import logging

from django.db import DatabaseError, connection, transaction
from rest_framework import generics, status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Categorie, Evenement, Organisateur
from .permissions import (
    EstAdministrateur,
    EstOrganisateurOuProfesseur,
    EstOrganisateurProprietaire,
)
from .serializers import (
    STATUTS_A_REVALIDER,
    STATUTS_PUBLICS,
    CategorieSerializer,
    EvenementCreateSerializer,
    EvenementUpdateSerializer,
)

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


class EvenementCreateView(generics.CreateAPIView):
    """POST /api/evenements/ : création d'un événement (US07).

    Réservé aux rôles ORGANISATEUR et PROFESSEUR (401 sans jeton, 403 sinon).
    L'organisateur est l'utilisateur connecté ; un professeur (ou un compte
    créé sans profil, par exemple depuis l'admin) reçoit son profil
    Organisateur à sa première création, dans la même transaction.
    """

    serializer_class = EvenementCreateSerializer
    permission_classes = [IsAuthenticated, EstOrganisateurOuProfesseur]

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
        if (
            self.request.method != "PATCH"
            and evenement.statut not in STATUTS_PUBLICS
            and evenement.organisateur_id != user.pk
        ):
            raise NotFound(EVENEMENT_INTROUVABLE)
        self.check_object_permissions(self.request, evenement)
        return evenement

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
