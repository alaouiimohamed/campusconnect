"""Tests de Stripe Checkout et de la réservation temporaire des places."""

from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
import stripe
from django.conf import settings
from django.utils import timezone
from rest_framework.test import APIClient

from core.inscriptions import places_restantes
from core.models import Categorie, Evenement, Inscription, Paiement
from core.paiements import cle_idempotence

CHECKOUT = "/api/evenements/{}/paiement/checkout/"
WEBHOOK = "/api/paiements/stripe/webhook/"


def creer_evenement(organisateur, capacite=2, prix=Decimal("50.00")):
    debut = timezone.now() + timedelta(days=10)
    return Evenement.objects.create(
        organisateur=organisateur,
        titre="Atelier payant",
        description="Atelier de démonstration.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=2),
        lieu="Salle 3",
        capacite=capacite,
        prix=prix,
        statut=Evenement.Statut.PUBLIE,
    )


def client_pour(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def session_paiement(payment, **overrides):
    fields = {
        "id": payment.stripe_session_id,
        "metadata": {"payment_id": str(payment.pk)},
        "payment_status": "paid",
        "amount_total": int(payment.montant * 100),
        "currency": payment.devise,
        "status": "complete",
    }
    fields.update(overrides)
    return stripe.StripeObject.construct_from(fields, None)


def configurer_stripe(monkeypatch, create=None):
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_campusconnect")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_test_campusconnect")
    monkeypatch.setattr(settings, "FRONTEND_URL", "http://localhost:5173")
    if create is not None:
        monkeypatch.setattr(stripe.checkout.Session, "create", create)


@pytest.mark.django_db
def test_checkout_reserves_capacity_and_reuses_pending_session(
    monkeypatch, organisateur, etudiant
):
    calls = []

    def create(**params):
        calls.append(params)
        return SimpleNamespace(id="cs_test_1", url="https://checkout.stripe.test/1")

    configurer_stripe(monkeypatch, create)
    evenement = creer_evenement(organisateur, capacite=1)
    client = client_pour(etudiant)

    first = client.post(CHECKOUT.format(evenement.pk), format="json")
    again = client.post(CHECKOUT.format(evenement.pk), format="json")

    assert first.status_code == 201
    assert again.status_code == 200
    assert first.json()["checkout_url"] == again.json()["checkout_url"]
    assert len(calls) == 1
    assert calls[0]["allowed_payment_method_types"] == ["card"]
    assert "payment_method_types" not in calls[0]
    assert calls[0]["line_items"][0]["price_data"]["currency"] == "mad"
    assert calls[0]["line_items"][0]["price_data"]["unit_amount"] == 5000
    # Clé d'idempotence unique d'une base à l'autre (pas seulement l'id).
    paiement = Paiement.objects.get(user=etudiant, evenement=evenement)
    assert calls[0]["idempotency_key"] == cle_idempotence(paiement)
    assert calls[0]["idempotency_key"].startswith(f"synapse-paiement-{paiement.pk}-")
    assert places_restantes(evenement) == 0
    assert (
        Paiement.objects.get(user=etudiant, evenement=evenement).statut == "EN_ATTENTE"
    )
    catalogue = APIClient().get("/api/evenements/?disponibles=1")
    assert evenement.pk not in [item["id"] for item in catalogue.json()["results"]]

    update = client_pour(organisateur.user).patch(
        f"/api/evenements/{evenement.pk}/",
        {"prix": "60.00"},
        format="json",
    )
    assert update.status_code == 400
    assert update.json()["detail"][0].startswith(
        "Impossible de modifier l'événement pendant une réservation"
    )


@pytest.mark.django_db
def test_checkout_rejects_another_student_when_pending_payment_holds_last_seat(
    monkeypatch, organisateur, etudiant
):
    from core.tests.test_inscriptions import creer_utilisateur

    configurer_stripe(
        monkeypatch,
        lambda **params: SimpleNamespace(
            id="cs_test_2", url="https://checkout.stripe.test/2"
        ),
    )
    evenement = creer_evenement(organisateur, capacite=1)
    first = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")
    second_student = creer_utilisateur("second-payer@usms.ac.ma")

    response = client_pour(second_student).post(
        CHECKOUT.format(evenement.pk), format="json"
    )

    assert first.status_code == 201
    assert response.status_code == 409
    assert response.json() == {"detail": "Il n'y a plus de places disponibles."}
    assert Paiement.objects.filter(evenement=evenement).count() == 1


@pytest.mark.django_db
def test_paid_event_cannot_use_free_registration(organisateur, etudiant):
    from core.inscriptions import PAIEMENT_REQUIS

    evenement = creer_evenement(organisateur)

    response = client_pour(etudiant).post(
        f"/api/evenements/{evenement.pk}/inscription/"
    )

    assert response.status_code == 400
    assert response.json() == {"detail": PAIEMENT_REQUIS}
    assert not Inscription.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "prix,status_code",
    [("25.50", 201), ("0", 400), ("12.345", 400)],
)
def test_event_price_validation_and_representation(organisateur, prix, status_code):
    categorie, _ = Categorie.objects.get_or_create(nom="Atelier")
    debut = timezone.now() + timedelta(days=10)
    response = client_pour(organisateur.user).post(
        "/api/evenements/",
        {
            "titre": "Atelier tarifé",
            "categories": [categorie.pk],
            "description": "Description.",
            "date_debut": debut.isoformat(),
            "date_fin": (debut + timedelta(hours=2)).isoformat(),
            "lieu": "Salle 3",
            "capacite": 25,
            "prix": prix,
        },
        format="json",
    )

    assert response.status_code == status_code
    if status_code == 201:
        assert response.json()["prix"] == "25.50"
        assert response.json()["is_paid"] is True


@pytest.mark.django_db
def test_missing_stripe_secret_is_reported(monkeypatch, organisateur, etudiant):
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "")
    evenement = creer_evenement(organisateur)

    response = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")

    assert response.status_code == 503
    assert response.json() == {"detail": "Le paiement en ligne n'est pas configuré."}
    assert not Paiement.objects.exists()


@pytest.mark.django_db
def test_stripe_checkout_failure_releases_reservation(
    monkeypatch, organisateur, etudiant
):
    def fail(**params):
        raise stripe.StripeError("Stripe unavailable")

    configurer_stripe(monkeypatch, fail)
    evenement = creer_evenement(organisateur, capacite=1)

    response = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")

    paiement = Paiement.objects.get(user=etudiant, evenement=evenement)
    assert response.status_code == 502
    assert paiement.statut == Paiement.Statut.ECHEC
    assert places_restantes(evenement) == 1


@pytest.mark.django_db
def test_verified_webhook_confirms_registration_idempotently(
    monkeypatch, organisateur, etudiant
):
    configurer_stripe(
        monkeypatch,
        lambda **params: SimpleNamespace(
            id="cs_test_3", url="https://checkout.stripe.test/3"
        ),
    )
    evenement = creer_evenement(organisateur, capacite=1)
    response = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")
    paiement = Paiement.objects.get(pk=response.json()["payment_id"])
    session = session_paiement(paiement)
    event = SimpleNamespace(
        type="checkout.session.completed",
        data=SimpleNamespace(object=session),
    )
    monkeypatch.setattr(stripe.Webhook, "construct_event", lambda *args: event)
    webhook = APIClient()

    first = webhook.post(
        WEBHOOK,
        data=b"{}",
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE="signature",
    )
    repeated = webhook.post(
        WEBHOOK,
        data=b"{}",
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE="signature",
    )

    assert first.status_code == 200
    assert repeated.status_code == 200
    assert paiement.__class__.objects.get(pk=paiement.pk).statut == "PAYE"
    assert (
        Inscription.objects.get(user=etudiant, evenement=evenement).statut
        == "CONFIRMEE"
    )
    cancel = client_pour(etudiant).delete(
        f"/api/evenements/{evenement.pk}/inscription/"
    )
    assert cancel.status_code == 400
    assert cancel.json() == {
        "detail": "Pour annuler une inscription payée, contactez l'organisateur."
    }
    evenement.refresh_from_db()
    assert evenement.statut == Evenement.Statut.COMPLET


@pytest.mark.django_db
def test_return_status_reconciles_paid_checkout_without_webhook(
    monkeypatch, organisateur, etudiant
):
    configurer_stripe(
        monkeypatch,
        lambda **params: SimpleNamespace(
            id="cs_test_4", url="https://checkout.stripe.test/4"
        ),
    )
    evenement = creer_evenement(organisateur)
    checkout = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")
    paiement = Paiement.objects.get(pk=checkout.json()["payment_id"])
    session = session_paiement(paiement)
    monkeypatch.setattr(
        stripe.checkout.Session,
        "retrieve",
        lambda session_id: session,
    )

    response = client_pour(etudiant).get(f"/api/paiements/{paiement.pk}/")

    assert response.status_code == 200
    assert response.json()["status"] == "PAYE"
    assert Inscription.objects.filter(user=etudiant, evenement=evenement).exists()


@pytest.mark.django_db
def test_expired_webhook_releases_temporary_seat(monkeypatch, organisateur, etudiant):
    configurer_stripe(
        monkeypatch,
        lambda **params: SimpleNamespace(
            id="cs_test_5", url="https://checkout.stripe.test/5"
        ),
    )
    evenement = creer_evenement(organisateur, capacite=1)
    checkout = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")
    paiement = Paiement.objects.get(pk=checkout.json()["payment_id"])
    session = session_paiement(paiement, status="expired", payment_status="unpaid")
    event = SimpleNamespace(
        type="checkout.session.expired",
        data=SimpleNamespace(object=session),
    )
    monkeypatch.setattr(stripe.Webhook, "construct_event", lambda *args: event)

    response = APIClient().post(
        WEBHOOK,
        data=b"{}",
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE="signature",
    )

    paiement.refresh_from_db()
    assert response.status_code == 200
    assert paiement.statut == Paiement.Statut.EXPIRE
    assert places_restantes(evenement) == 1


@pytest.mark.django_db
def test_invalid_webhook_signature_is_rejected(monkeypatch):
    configurer_stripe(monkeypatch)

    def reject(*args):
        raise stripe.SignatureVerificationError("invalid signature", "bad")

    monkeypatch.setattr(stripe.Webhook, "construct_event", reject)

    response = APIClient().post(
        WEBHOOK,
        data=b"{}",
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE="bad",
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Signature du webhook Stripe invalide."}


@pytest.mark.django_db
def test_webhook_amount_mismatch_is_not_confirmed(monkeypatch, organisateur, etudiant):
    configurer_stripe(
        monkeypatch,
        lambda **params: SimpleNamespace(
            id="cs_test_6", url="https://checkout.stripe.test/6"
        ),
    )
    evenement = creer_evenement(organisateur, capacite=1)
    checkout = client_pour(etudiant).post(CHECKOUT.format(evenement.pk), format="json")
    paiement = Paiement.objects.get(pk=checkout.json()["payment_id"])
    session = session_paiement(paiement, amount_total=2000)
    event = SimpleNamespace(
        type="checkout.session.completed",
        data=SimpleNamespace(object=session),
    )
    monkeypatch.setattr(stripe.Webhook, "construct_event", lambda *args: event)

    response = APIClient().post(
        WEBHOOK,
        data=b"{}",
        content_type="application/json",
        HTTP_STRIPE_SIGNATURE="signature",
    )

    paiement.refresh_from_db()
    assert response.status_code == 200
    assert paiement.statut == Paiement.Statut.ECHEC
    assert not Inscription.objects.filter(user=etudiant, evenement=evenement).exists()
    assert places_restantes(evenement) == 1
