"""API de l'espace communautaire.

Communautés :
- GET  /api/communautes/            liste (?q=, ?mes=1) ; POST : en créer une
- GET  /api/communautes/<slug>/     détail
- POST/DELETE /api/communautes/<slug>/adhesion/   rejoindre / quitter

Publications :
- GET  /api/publications/           fil (?communaute=, ?evenement=, ?fil=abonnements,
                                    ?tri=recent|populaire|commentes, ?q=, ?page=)
- POST /api/publications/           publier (membres de la communauté)
- GET/PATCH/DELETE /api/publications/<id>/
- POST /api/publications/<id>/vote/ {"valeur": 1 | -1 | 0}

Commentaires :
- GET/POST /api/publications/<id>/commentaires/   (liste à plat, avec parent)
- PATCH/DELETE /api/commentaires/<id>/
- POST /api/commentaires/<id>/vote/

La lecture est publique ; écrire, voter et rejoindre demandent un compte.
"""

from django.db import IntegrityError, transaction
from django.db.models import (
    Count,
    Exists,
    IntegerField,
    OuterRef,
    Q,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce
from django.utils.text import slugify
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    Adhesion,
    Commentaire,
    Communaute,
    Publication,
    VoteCommentaire,
    VotePublication,
)
from .permissions import communautes_moderees, peut_moderer
from .serializers import (
    CommentaireSerializer,
    CommunauteSerializer,
    PublicationSerializer,
    PublicationUpdateSerializer,
    VoteSerializer,
)

COMMUNAUTE_INTROUVABLE = "Communauté introuvable."
PUBLICATION_INTROUVABLE = "Publication introuvable."
COMMENTAIRE_INTROUVABLE = "Commentaire introuvable."

TRIS = {
    "recent": ["-date_creation", "-pk"],
    "populaire": ["-score", "-date_creation", "-pk"],
    "commentes": ["-nb_commentaires", "-date_creation", "-pk"],
}


def _score(vote_model, champ):
    """Somme des votes d'un objet, 0 sans vote (sous-requête : pas de
    multiplication des lignes avec d'autres annotations)."""
    somme = (
        vote_model.objects.filter(**{champ: OuterRef("pk")})
        .order_by()
        .values(champ)
        .annotate(total=Sum("valeur"))
        .values("total")
    )
    return Coalesce(Subquery(somme, output_field=IntegerField()), 0)


def _mon_vote(vote_model, champ, user):
    if not user.is_authenticated:
        return Value(0, output_field=IntegerField())
    vote = vote_model.objects.filter(**{champ: OuterRef("pk"), "user": user}).values(
        "valeur"
    )[:1]
    return Coalesce(Subquery(vote, output_field=IntegerField()), 0)


def publications_annotees(user):
    nb_commentaires = (
        Commentaire.objects.filter(publication=OuterRef("pk"), supprime=False)
        .order_by()
        .values("publication")
        .annotate(total=Count("pk"))
        .values("total")
    )
    return Publication.objects.select_related(
        "auteur", "communaute", "evenement"
    ).annotate(
        score=_score(VotePublication, "publication"),
        nb_commentaires=Coalesce(
            Subquery(nb_commentaires, output_field=IntegerField()), 0
        ),
        mon_vote=_mon_vote(VotePublication, "publication", user),
    )


def communautes_annotees(user):
    queryset = Communaute.objects.select_related("centre_interet").annotate(
        nb_membres=Count("adhesions", distinct=True),
        nb_publications=Count("publications", distinct=True),
    )
    if user.is_authenticated:
        adhesions = Adhesion.objects.filter(communaute=OuterRef("pk"), user=user)
        queryset = queryset.annotate(
            est_membre=Exists(adhesions),
            est_moderateur=Exists(adhesions.filter(role=Adhesion.Role.MODERATEUR)),
        )
    return queryset


def _slug_unique(nom):
    base = slugify(nom)[:60] or "communaute"
    slug, n = base, 2
    while Communaute.objects.filter(slug=slug).exists():
        slug, n = f"{base}-{n}", n + 1
    return slug


def _appliquer_vote(vote_model, champ, cible, user, valeur):
    filtre = {"user": user, champ: cible}
    if valeur == 0:
        vote_model.objects.filter(**filtre).delete()
    else:
        vote_model.objects.update_or_create(**filtre, defaults={"valeur": valeur})
    score = vote_model.objects.filter(**{champ: cible}).aggregate(s=Sum("valeur"))["s"]
    return {"score": score or 0, "mon_vote": valeur}


class FilPagination(PageNumberPagination):
    page_size = 20


# ---------------------------------------------------------------------------
# Communautés
# ---------------------------------------------------------------------------
class CommunauteListCreateView(generics.ListCreateAPIView):
    serializer_class = CommunauteSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        queryset = communautes_annotees(user)
        params = self.request.query_params
        recherche = params.get("q", "").strip()
        if recherche:
            queryset = queryset.filter(
                Q(nom__icontains=recherche) | Q(description__icontains=recherche)
            )
        if params.get("mes") == "1":
            if not user.is_authenticated:
                return queryset.none()
            queryset = queryset.filter(adhesions__user=user)
        return queryset.order_by("-nb_membres", "nom")

    def perform_create(self, serializer):
        user = self.request.user
        try:
            with transaction.atomic():
                communaute = serializer.save(
                    createur=user, slug=_slug_unique(serializer.validated_data["nom"])
                )
                Adhesion.objects.create(
                    user=user, communaute=communaute, role=Adhesion.Role.MODERATEUR
                )
        except IntegrityError as exc:
            raise ValidationError(
                {"nom": ["Une communauté porte déjà ce nom."]}
            ) from exc

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        communaute = communautes_annotees(request.user).get(pk=serializer.instance.pk)
        return Response(
            self.get_serializer(communaute).data, status=status.HTTP_201_CREATED
        )


class CommunauteDetailView(generics.RetrieveAPIView):
    serializer_class = CommunauteSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return communautes_annotees(self.request.user)

    def get_object(self):
        try:
            return self.get_queryset().get(slug=self.kwargs["slug"])
        except Communaute.DoesNotExist as exc:
            raise NotFound(COMMUNAUTE_INTROUVABLE) from exc


class AdhesionView(APIView):
    permission_classes = [IsAuthenticated]

    def _communaute(self, slug):
        try:
            return Communaute.objects.get(slug=slug)
        except Communaute.DoesNotExist as exc:
            raise NotFound(COMMUNAUTE_INTROUVABLE) from exc

    def _reponse(self, request, communaute, code):
        data = CommunauteSerializer(
            communautes_annotees(request.user).get(pk=communaute.pk),
            context={"request": request},
        ).data
        return Response(data, status=code)

    def post(self, request, slug):
        communaute = self._communaute(slug)
        _, cree = Adhesion.objects.get_or_create(
            user=request.user, communaute=communaute
        )
        code = status.HTTP_201_CREATED if cree else status.HTTP_200_OK
        return self._reponse(request, communaute, code)

    def delete(self, request, slug):
        communaute = self._communaute(slug)
        Adhesion.objects.filter(user=request.user, communaute=communaute).delete()
        return self._reponse(request, communaute, status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Publications
# ---------------------------------------------------------------------------
class ModerationContextMixin:
    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["moderees"] = communautes_moderees(self.request.user)
        return context


class PublicationListCreateView(ModerationContextMixin, generics.ListCreateAPIView):
    serializer_class = PublicationSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    pagination_class = FilPagination

    def get_queryset(self):
        user = self.request.user
        params = self.request.query_params
        queryset = publications_annotees(user)

        if slug := params.get("communaute"):
            queryset = queryset.filter(communaute__slug=slug)
        if (evenement := params.get("evenement", "")).isdigit():
            queryset = queryset.filter(evenement_id=int(evenement))
        if params.get("fil") == "abonnements":
            if not user.is_authenticated:
                return queryset.none()
            queryset = queryset.filter(communaute__adhesions__user=user)
        if recherche := params.get("q", "").strip():
            queryset = queryset.filter(
                Q(titre__icontains=recherche) | Q(contenu__icontains=recherche)
            )
        return queryset.order_by(*TRIS.get(params.get("tri"), TRIS["recent"]))

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        communaute = serializer.validated_data["communaute"]
        if not Adhesion.objects.filter(
            user=request.user, communaute=communaute
        ).exists():
            raise PermissionDenied("Rejoignez la communauté pour y publier.")
        publication = serializer.save(auteur=request.user)
        # Le vote de l'auteur n'est pas automatique : score 0 à la création.
        instance = publications_annotees(request.user).get(pk=publication.pk)
        return Response(
            self.get_serializer(instance).data, status=status.HTTP_201_CREATED
        )


class PublicationDetailView(
    ModerationContextMixin, generics.RetrieveUpdateDestroyAPIView
):
    permission_classes = [IsAuthenticatedOrReadOnly]
    http_method_names = ["get", "patch", "delete", "options"]

    def get_queryset(self):
        return publications_annotees(self.request.user)

    def get_serializer_class(self):
        if self.request.method == "PATCH":
            return PublicationUpdateSerializer
        return PublicationSerializer

    def get_object(self):
        try:
            return self.get_queryset().get(pk=self.kwargs["pk"])
        except Publication.DoesNotExist as exc:
            raise NotFound(PUBLICATION_INTROUVABLE) from exc

    def perform_update(self, serializer):
        if serializer.instance.auteur_id != self.request.user.pk:
            raise PermissionDenied("Seul l'auteur peut modifier cette publication.")
        serializer.save()

    def update(self, request, *args, **kwargs):
        response = super().update(request, *args, partial=True)
        instance = self.get_object()
        response.data = self.get_serializer(instance).data
        return response

    def perform_destroy(self, instance):
        user = self.request.user
        if not peut_moderer(
            user, instance, instance.communaute_id, communautes_moderees(user)
        ):
            raise PermissionDenied(
                "Seuls l'auteur et les modérateurs peuvent supprimer cette publication."
            )
        instance.delete()


class PublicationVoteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        publication = Publication.objects.filter(pk=pk).first()
        if publication is None:
            raise NotFound(PUBLICATION_INTROUVABLE)
        serializer = VoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            _appliquer_vote(
                VotePublication,
                "publication",
                publication,
                request.user,
                serializer.validated_data["valeur"],
            )
        )


# ---------------------------------------------------------------------------
# Commentaires
# ---------------------------------------------------------------------------
class CommentaireListCreateView(generics.ListCreateAPIView):
    serializer_class = CommentaireSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_publication(self):
        if not hasattr(self, "_publication"):
            self._publication = Publication.objects.filter(pk=self.kwargs["pk"]).first()
            if self._publication is None:
                raise NotFound(PUBLICATION_INTROUVABLE)
        return self._publication

    def get_serializer_context(self):
        context = super().get_serializer_context()
        publication = self.get_publication()
        context["publication"] = publication
        context["communaute_id"] = publication.communaute_id
        context["moderees"] = communautes_moderees(self.request.user)
        return context

    def get_queryset(self):
        user = self.request.user
        return (
            Commentaire.objects.filter(publication=self.get_publication())
            .select_related("auteur")
            .annotate(
                score=_score(VoteCommentaire, "commentaire"),
                mon_vote=_mon_vote(VoteCommentaire, "commentaire", user),
            )
            .order_by("date_creation", "pk")
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        commentaire = serializer.save(
            auteur=request.user, publication=self.get_publication()
        )
        instance = self.get_queryset().get(pk=commentaire.pk)
        return Response(
            self.get_serializer(instance).data, status=status.HTTP_201_CREATED
        )


class CommentaireDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _commentaire(self, pk):
        commentaire = (
            Commentaire.objects.select_related("publication", "auteur")
            .filter(pk=pk, supprime=False)
            .first()
        )
        if commentaire is None:
            raise NotFound(COMMENTAIRE_INTROUVABLE)
        return commentaire

    def patch(self, request, pk):
        commentaire = self._commentaire(pk)
        if commentaire.auteur_id != request.user.pk:
            raise PermissionDenied("Seul l'auteur peut modifier ce commentaire.")
        context = {
            "request": request,
            "publication": commentaire.publication,
            "communaute_id": commentaire.publication.communaute_id,
            "moderees": communautes_moderees(request.user),
        }
        serializer = CommentaireSerializer(
            commentaire,
            data={"contenu": request.data.get("contenu")},
            partial=True,
            context=context,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        instance = (
            Commentaire.objects.select_related("auteur")
            .annotate(
                score=_score(VoteCommentaire, "commentaire"),
                mon_vote=_mon_vote(VoteCommentaire, "commentaire", request.user),
            )
            .get(pk=pk)
        )
        return Response(CommentaireSerializer(instance, context=context).data)

    def delete(self, request, pk):
        commentaire = self._commentaire(pk)
        communaute_id = commentaire.publication.communaute_id
        if not peut_moderer(
            request.user,
            commentaire,
            communaute_id,
            communautes_moderees(request.user),
        ):
            raise PermissionDenied(
                "Seuls l'auteur et les modérateurs peuvent supprimer ce commentaire."
            )
        # Suppression douce : les réponses restent lisibles dans le fil.
        commentaire.supprime = True
        commentaire.contenu = ""
        commentaire.save(update_fields=["supprime", "contenu", "date_modification"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class CommentaireVoteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        commentaire = Commentaire.objects.filter(pk=pk, supprime=False).first()
        if commentaire is None:
            raise NotFound(COMMENTAIRE_INTROUVABLE)
        serializer = VoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            _appliquer_vote(
                VoteCommentaire,
                "commentaire",
                commentaire,
                request.user,
                serializer.validated_data["valeur"],
            )
        )
