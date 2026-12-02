from django.urls import path

from .views import (
    AdhesionView,
    CommentaireDetailView,
    CommentaireListCreateView,
    CommentaireVoteView,
    CommunauteDetailView,
    CommunauteListCreateView,
    PublicationDetailView,
    PublicationListCreateView,
    PublicationVoteView,
)

urlpatterns = [
    path("communautes/", CommunauteListCreateView.as_view(), name="communautes"),
    path(
        "communautes/<slug:slug>/",
        CommunauteDetailView.as_view(),
        name="communaute-detail",
    ),
    path(
        "communautes/<slug:slug>/adhesion/",
        AdhesionView.as_view(),
        name="communaute-adhesion",
    ),
    path("publications/", PublicationListCreateView.as_view(), name="publications"),
    path(
        "publications/<int:pk>/",
        PublicationDetailView.as_view(),
        name="publication-detail",
    ),
    path(
        "publications/<int:pk>/vote/",
        PublicationVoteView.as_view(),
        name="publication-vote",
    ),
    path(
        "publications/<int:pk>/commentaires/",
        CommentaireListCreateView.as_view(),
        name="publication-commentaires",
    ),
    path(
        "commentaires/<int:pk>/",
        CommentaireDetailView.as_view(),
        name="commentaire-detail",
    ),
    path(
        "commentaires/<int:pk>/vote/",
        CommentaireVoteView.as_view(),
        name="commentaire-vote",
    ),
]
