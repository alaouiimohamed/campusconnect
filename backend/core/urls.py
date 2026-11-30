from django.urls import path

from .views import (
    CategorieDetailView,
    CategorieListCreateView,
    EvenementDetailView,
    EvenementListCreateView,
    HealthView,
    InscriptionCreateView,
    MesInscriptionsView,
)

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("evenements/", EvenementListCreateView.as_view(), name="evenements"),
    path(
        "evenements/<int:pk>/",
        EvenementDetailView.as_view(),
        name="evenement-detail",
    ),
    path(
        "evenements/<int:pk>/inscription/",
        InscriptionCreateView.as_view(),
        name="evenement-inscription",
    ),
    path(
        "inscriptions/mes/",
        MesInscriptionsView.as_view(),
        name="mes-inscriptions",
    ),
    path("categories/", CategorieListCreateView.as_view(), name="categories"),
    path(
        "categories/<int:pk>/",
        CategorieDetailView.as_view(),
        name="categorie-detail",
    ),
]
