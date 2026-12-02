from django.urls import path

from .billets import BilletView
from .espaces import (
    ParticipantsView,
    RetirerParticipantView,
    TableauDeBordAdminView,
    TableauDeBordOrganisateurView,
    UtilisateurAdminDetailView,
    UtilisateursAdminView,
)
from .notifications import (
    NotificationListView,
    NotificationReadAllView,
    NotificationReadView,
    NotificationUnreadCountView,
)
from .paiements import CheckoutSessionView, PaiementStatusView, StripeWebhookView
from .views import (
    CategorieDetailView,
    CategorieListCreateView,
    EvenementDetailView,
    EvenementEnAttenteListView,
    EvenementListCreateView,
    EvenementValidationView,
    FavoriListView,
    FavoriView,
    HealthView,
    InscriptionView,
    MesEvenementsView,
    MesInscriptionsView,
    PreferencesPasserView,
    PreferencesView,
    RecommandationsView,
    ReferentielView,
)

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path(
        "paiements/stripe/webhook/",
        StripeWebhookView.as_view(),
        name="stripe-webhook",
    ),
    path("paiements/<int:pk>/", PaiementStatusView.as_view(), name="paiement-status"),
    path("notifications/", NotificationListView.as_view(), name="notifications"),
    path(
        "notifications/unread-count/",
        NotificationUnreadCountView.as_view(),
        name="notifications-unread-count",
    ),
    path(
        "notifications/read-all/",
        NotificationReadAllView.as_view(),
        name="notifications-read-all",
    ),
    path(
        "notifications/<int:pk>/read/",
        NotificationReadView.as_view(),
        name="notification-read",
    ),
    path("evenements/", EvenementListCreateView.as_view(), name="evenements"),
    # Avant evenements/<int:pk>/ : « mes » est une route fixe.
    path("evenements/mes/", MesEvenementsView.as_view(), name="mes-evenements"),
    path(
        "evenements/recommandes/",
        RecommandationsView.as_view(),
        name="evenements-recommandes",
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
        "evenements/<int:pk>/paiement/checkout/",
        CheckoutSessionView.as_view(),
        name="evenement-paiement-checkout",
    ),
    path(
        "evenements/<int:pk>/favori/",
        FavoriView.as_view(),
        name="evenement-favori",
    ),
    path("favoris/", FavoriListView.as_view(), name="favoris"),
    path(
        "evenements/<int:pk>/participants/",
        ParticipantsView.as_view(),
        name="evenement-participants",
    ),
    path(
        "evenements/<int:pk>/participants/<int:inscription_id>/",
        RetirerParticipantView.as_view(),
        name="evenement-participant",
    ),
    path(
        "organisateur/tableau-de-bord/",
        TableauDeBordOrganisateurView.as_view(),
        name="organisateur-tableau-de-bord",
    ),
    path(
        "admin/tableau-de-bord/",
        TableauDeBordAdminView.as_view(),
        name="admin-tableau-de-bord",
    ),
    path(
        "admin/utilisateurs/",
        UtilisateursAdminView.as_view(),
        name="admin-utilisateurs",
    ),
    path(
        "admin/utilisateurs/<int:pk>/",
        UtilisateurAdminDetailView.as_view(),
        name="admin-utilisateur",
    ),
    path("referentiel/", ReferentielView.as_view(), name="referentiel"),
    path("preferences/", PreferencesView.as_view(), name="preferences"),
    path(
        "preferences/passer/",
        PreferencesPasserView.as_view(),
        name="preferences-passer",
    ),
    path(
        "inscriptions/mes/",
        MesInscriptionsView.as_view(),
        name="mes-inscriptions",
    ),
    path(
        "inscriptions/<int:pk>/billet/",
        BilletView.as_view(),
        name="inscription-billet",
    ),
    path("categories/", CategorieListCreateView.as_view(), name="categories"),
    path(
        "categories/<int:pk>/",
        CategorieDetailView.as_view(),
        name="categorie-detail",
    ),
]
