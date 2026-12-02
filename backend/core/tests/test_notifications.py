"""Tests for personalized in-app notifications."""

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse

from core.models import Evenement, Inscription, Notification, Preferences
from core.tests.test_inscriptions import client_pour, creer_evenement, creer_utilisateur

User = get_user_model()
NOTIFICATIONS = "/api/notifications/"


def validation_url(evenement_id):
    return f"/api/evenements/{evenement_id}/validation/"


@pytest.mark.django_db
def test_publishing_matching_event_creates_one_notification(organisateur, etudiant):
    evenement = creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    preferences = Preferences.objects.create(user=etudiant)
    preferences.categories.add(evenement.categories.first())
    admin = creer_utilisateur("admin@usms.ac.ma", User.Role.ADMIN)
    client = client_pour(admin)

    response = client.post(
        validation_url(evenement.pk), {"decision": "valider"}, format="json"
    )

    assert response.status_code == 200
    (notification,) = Notification.objects.filter(user=etudiant)
    assert notification.message == "Nouvel événement recommandé : Atelier"
    assert list(notification.evenements.all()) == [evenement]
    assert (
        client.post(
            validation_url(evenement.pk), {"decision": "valider"}, format="json"
        ).status_code
        == 400
    )
    assert Notification.objects.filter(user=etudiant).count() == 1


@pytest.mark.django_db
def test_only_opted_in_students_with_a_matching_preference_are_notified(
    organisateur, etudiant
):
    evenement = creer_evenement(organisateur, statut=Evenement.Statut.EN_ATTENTE)
    matching = Preferences.objects.create(user=etudiant)
    matching.categories.add(evenement.categories.first())

    opted_out = creer_utilisateur("off@usms.ac.ma")
    Preferences.objects.create(user=opted_out, notif_application=False)

    no_match = creer_utilisateur("other@usms.ac.ma")
    Preferences.objects.create(user=no_match)

    registered = creer_utilisateur("registered@usms.ac.ma")
    registered_preferences = Preferences.objects.create(user=registered)
    registered_preferences.categories.add(evenement.categories.first())
    Inscription.objects.create(user=registered, evenement=evenement)

    admin = creer_utilisateur("admin@usms.ac.ma", User.Role.ADMIN)
    response = client_pour(admin).post(
        validation_url(evenement.pk), {"decision": "valider"}, format="json"
    )

    assert response.status_code == 200
    assert list(Notification.objects.values_list("user_id", flat=True)) == [etudiant.pk]


@pytest.mark.django_db
def test_notification_list_read_and_read_all_are_user_scoped(organisateur, etudiant):
    evenement = creer_evenement(organisateur)
    notification = Notification.objects.create(
        user=etudiant, message="Nouvel événement recommandé : Atelier"
    )
    notification.evenements.add(evenement)
    other_user = creer_utilisateur("other@usms.ac.ma")
    other_notification = Notification.objects.create(user=other_user, message="Privé")
    client = client_pour(etudiant)

    response = client.get(NOTIFICATIONS)

    assert response.status_code == 200
    body = response.json()
    assert body["unread_count"] == 1
    notification_event = body["results"][0]["evenement"]
    assert notification_event["id"] == evenement.pk
    assert notification_event["titre"] == evenement.titre
    assert notification_event["lieu"] == evenement.lieu
    assert notification_event["date_debut"]

    response = client.post(f"{NOTIFICATIONS}{other_notification.pk}/read/")
    assert response.status_code == 404
    assert client.post(f"{NOTIFICATIONS}{notification.pk}/read/").json() == {
        "id": notification.pk,
        "lu": True,
    }
    notification.refresh_from_db()
    assert notification.lu

    encore = Notification.objects.create(user=etudiant, message="Autre")
    assert client.post(f"{NOTIFICATIONS}read-all/").json() == {"updated": 1}
    encore.refresh_from_db()
    other_notification.refresh_from_db()
    assert encore.lu
    assert not other_notification.lu
    assert reverse("notifications") == NOTIFICATIONS


@pytest.mark.django_db
def test_notifications_require_authentication(organisateur):
    evenement = creer_evenement(organisateur)

    assert client_pour().get(NOTIFICATIONS).status_code == 401
    assert client_pour().get(f"{NOTIFICATIONS}unread-count/").status_code == 401
    assert client_pour().post(f"{NOTIFICATIONS}{evenement.pk}/read/").status_code == 401
