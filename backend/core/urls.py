from django.urls import path

from .views import (
    CategorieDetailView,
    CategorieListCreateView,
    EvenementDetailView,
    EvenementEnAttenteListView,
    EvenementListCreateView,
    EvenementParticipantsView,
    EvenementValidationView,
    HealthView,
    InscriptionView,
    MesEvenementsView,
    MesInscriptionsView,
)

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("evenements/", EvenementListCreateView.as_view(), name="evenements"),
    # Avant evenements/<int:pk>/ : « mes » est une route fixe.
    path("evenements/mes/", MesEvenementsView.as_view(), name="mes-evenements"),
    path(
        "evenements/en-attente/",
        EvenementEnAttenteListView.as_view(),
        name="evenements-en-attente",
    ),
    path(
        "evenements/mes/",
        MesEvenementsView.as_view(),
        name="mes-evenements",
    ),
    path(
        "evenements/en-attente/",
        EvenementEnAttenteListView.as_view(),
        name="evenements-en-attente",
    ),
    path(
        "evenements/<int:pk>/",
        EvenementDetailView.as_view(),
        name="evenement-detail",
    ),
    path(
        "evenements/<int:pk>/participants/",
        EvenementParticipantsView.as_view(),
        name="evenement-participants",
        "evenements/<int:pk>/validation/",
        EvenementValidationView.as_view(),
        name="evenement-validation",
    ),
    path(
        "evenements/<int:pk>/validation/",
        EvenementValidationView.as_view(),
        name="evenement-validation",
    ),
    path(
        "evenements/<int:pk>/inscription/",
        InscriptionView.as_view(),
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
