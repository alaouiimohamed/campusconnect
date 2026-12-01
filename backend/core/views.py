import logging

from django.db import DatabaseError, connection, transaction
from django.db.models import Count, Q
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .inscriptions import annuler, inscrire, places_restantes
from .models import Categorie, Evenement, Inscription, Organisateur
from .permissions import (
    EstAdministrateur,
    EstEtudiant,
    EstEtudiantMesInscriptions,
    EstOrganisateurOuProfesseur,
    EstOrganisateurProprietaire,
)
from .serializers import (
    STATUTS_CATALOGUE,
    CategorieSerializer,
    EvenementCreateSerializer,
    EvenementListSerializer,
    EvenementUpdateSerializer,
    InscriptionSerializer,
    MesInscriptionSerializer,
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
        if (
            self.request.method != "PATCH"
            and evenement.statut not in STATUTS_PUBLICS
            and evenement.organisateur_id != user.pk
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
