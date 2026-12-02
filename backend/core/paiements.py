"""Paiements Stripe Checkout et réservations temporaires de places."""

import logging
from datetime import timedelta

import stripe
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .inscriptions import STATUTS_ACTIFS, nombre_confirmees, places_restantes
from .models import Evenement, Inscription, Paiement
from .permissions import EstEtudiant
from .statuts import STATUTS_PUBLICS

logger = logging.getLogger(__name__)

DELAI_RESERVATION = timedelta(minutes=31)
STATUTS_OUVERTS = (Evenement.Statut.PUBLIE,)


def _valeur(objet, cle, defaut=None):
    if isinstance(objet, dict):
        return objet.get(cle, defaut)
    return getattr(objet, cle, defaut)


def cle_idempotence(paiement):
    """Clé d'idempotence Stripe d'un paiement.

    L'identifiant seul ne suffit pas : plusieurs bases (développement local,
    production, base remise à zéro) partagent le même compte Stripe et
    numérotent leurs paiements à partir de 1. Stripe garde les clés 24 h et
    refuse une clé déjà vue avec d'autres paramètres. La date de création
    (fixe pour un paiement donné) rend la clé unique tout en restant stable
    si la même demande est renvoyée.
    """
    horodatage = int(paiement.date_creation.timestamp() * 1_000_000)
    return f"synapse-paiement-{paiement.pk}-{horodatage}"


def _session_creer_checkout(paiement):
    stripe.api_key = settings.STRIPE_SECRET_KEY
    debut_frontend = settings.FRONTEND_URL.rstrip("/")
    evenement = paiement.evenement
    session = stripe.checkout.Session.create(
        mode="payment",
        allowed_payment_method_types=["card"],
        line_items=[
            {
                "price_data": {
                    "currency": paiement.devise,
                    "product_data": {
                        "name": evenement.titre[:250],
                        "description": evenement.description[:500],
                    },
                    "unit_amount": int(paiement.montant * 100),
                },
                "quantity": 1,
            }
        ],
        metadata={"payment_id": str(paiement.pk)},
        client_reference_id=str(paiement.pk),
        success_url=(f"{debut_frontend}/paiement/retour?payment_id={paiement.pk}"),
        cancel_url=(f"{debut_frontend}/evenements/{evenement.pk}?paiement=annule"),
        expires_at=int(paiement.expire_le.timestamp()),
        idempotency_key=cle_idempotence(paiement),
    )
    if not session.url:
        raise stripe.StripeError("Stripe Checkout n'a pas renvoyé d'URL.")
    paiement.stripe_session_id = session.id
    paiement.checkout_url = session.url
    paiement.save(update_fields=["stripe_session_id", "checkout_url", "date_maj"])
    return session.url


def _confirmer_paiement(session):
    payment_id = _valeur(_valeur(session, "metadata", {}) or {}, "payment_id")
    session_id = _valeur(session, "id")
    if not payment_id:
        logger.error(
            "Stripe Checkout session %s has no payment_id metadata.", session_id
        )
        return False

    reference = Paiement.objects.filter(pk=payment_id).values("evenement_id").first()
    if reference is None:
        logger.error(
            "Stripe Checkout session %s refers to an unknown payment.", session_id
        )
        return False

    with transaction.atomic():
        evenement = (
            Evenement.objects.select_for_update()
            .filter(pk=reference["evenement_id"])
            .first()
        )
        paiement = Paiement.objects.select_for_update().filter(pk=payment_id).first()
        if evenement is None or paiement is None:
            logger.error(
                "Payment %s or its event disappeared during confirmation.", payment_id
            )
            return False
        if paiement.stripe_session_id != session_id:
            logger.error("Stripe session does not match payment %s.", paiement.pk)
            return False
        if paiement.statut == Paiement.Statut.PAYE:
            return True
        if paiement.statut != Paiement.Statut.EN_ATTENTE:
            logger.warning(
                "Ignoring completed Stripe session for payment %s in state %s.",
                paiement.pk,
                paiement.statut,
            )
            return False

        expected_amount = int(paiement.montant * 100)
        if (
            _valeur(session, "payment_status") != "paid"
            or _valeur(session, "amount_total") != expected_amount
            or (_valeur(session, "currency") or "").lower() != paiement.devise
        ):
            logger.error(
                "Stripe amount or payment status mismatch for payment %s.", paiement.pk
            )
            paiement.statut = Paiement.Statut.ECHEC
            paiement.save(update_fields=["statut", "date_maj"])
            return False

        inscription = (
            Inscription.objects.select_for_update()
            .filter(
                user=paiement.user,
                evenement=evenement,
            )
            .first()
        )
        if inscription is not None and inscription.statut in STATUTS_ACTIFS:
            logger.error(
                "Payment %s completed despite an existing active registration.",
                paiement.pk,
            )
            paiement.statut = Paiement.Statut.ECHEC
            paiement.save(update_fields=["statut", "date_maj"])
            return False

        if evenement.statut not in STATUTS_OUVERTS and (
            evenement.statut != Evenement.Statut.COMPLET
        ):
            logger.error(
                "Payment %s completed for event %s that is no longer open.",
                paiement.pk,
                evenement.pk,
            )
            paiement.statut = Paiement.Statut.ECHEC
            paiement.save(update_fields=["statut", "date_maj"])
            return False

        paiement.statut = Paiement.Statut.PAYE
        paiement.save(update_fields=["statut", "date_maj"])
        if inscription is None:
            Inscription.objects.create(
                user=paiement.user,
                evenement=evenement,
                statut=Inscription.Statut.CONFIRMEE,
            )
        else:
            inscription.statut = Inscription.Statut.CONFIRMEE
            inscription.date_inscription = timezone.now()
            inscription.save(update_fields=["statut", "date_inscription"])

        confirmees = nombre_confirmees(evenement)
        restantes = (
            max(evenement.capacite - confirmees, 0)
            if evenement.capacite is not None
            else None
        )
        if restantes == 0 and evenement.statut == Evenement.Statut.PUBLIE:
            evenement.statut = Evenement.Statut.COMPLET
            evenement.save(update_fields=["statut"])
        elif restantes and evenement.statut == Evenement.Statut.COMPLET:
            evenement.statut = Evenement.Statut.PUBLIE
            evenement.save(update_fields=["statut"])
        return True


def _marquer_expire(session):
    payment_id = _valeur(_valeur(session, "metadata", {}) or {}, "payment_id")
    session_id = _valeur(session, "id")
    if not payment_id:
        logger.error(
            "Expired Stripe Checkout session %s has no payment_id metadata.",
            session_id,
        )
        return
    reference = Paiement.objects.filter(pk=payment_id).values("evenement_id").first()
    if reference is None:
        logger.error(
            "Expired Stripe session %s refers to an unknown payment.", session_id
        )
        return
    with transaction.atomic():
        Evenement.objects.select_for_update().filter(
            pk=reference["evenement_id"]
        ).first()
        paiement = Paiement.objects.select_for_update().filter(pk=payment_id).first()
        if (
            paiement is not None
            and paiement.stripe_session_id == session_id
            and paiement.statut == Paiement.Statut.EN_ATTENTE
        ):
            paiement.statut = Paiement.Statut.EXPIRE
            paiement.save(update_fields=["statut", "date_maj"])


class CheckoutSessionView(APIView):
    """Crée ou reprend une session Stripe et réserve une place 30 minutes."""

    permission_classes = [IsAuthenticated, EstEtudiant]

    def post(self, request, pk):
        if not settings.STRIPE_SECRET_KEY:
            return Response(
                {"detail": "Le paiement en ligne n'est pas configuré."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        now = timezone.now()
        with transaction.atomic():
            evenement = (
                Evenement.objects.select_for_update()
                .filter(pk=pk, statut__in=STATUTS_PUBLICS)
                .first()
            )
            if evenement is None:
                return Response(
                    {"detail": "Événement introuvable."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if evenement.prix is None:
                return Response(
                    {"detail": "Cet événement est gratuit : utilisez l'inscription."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if evenement.statut not in STATUTS_OUVERTS:
                return Response(
                    {
                        "detail": "Les inscriptions à cet événement sont "
                        "fermées ou complètes."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if (
                evenement.date_debut is None
                or evenement.date_debut <= now + DELAI_RESERVATION
            ):
                return Response(
                    {
                        "detail": "Le paiement en ligne ferme 31 minutes avant "
                        "le début de l'événement."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if Inscription.objects.filter(
                user=request.user,
                evenement=evenement,
                statut__in=STATUTS_ACTIFS,
            ).exists():
                return Response(
                    {"detail": "Vous êtes déjà inscrit à cet événement."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            paiement = (
                Paiement.objects.select_for_update()
                .filter(
                    user=request.user,
                    evenement=evenement,
                    statut=Paiement.Statut.EN_ATTENTE,
                )
                .first()
            )
            if paiement is not None and paiement.expire_le > now:
                if paiement.checkout_url:
                    return Response(
                        {
                            "payment_id": paiement.pk,
                            "checkout_url": paiement.checkout_url,
                            "expires_at": paiement.expire_le,
                        }
                    )
                return Response(
                    {
                        "detail": "La session de paiement est en cours de "
                        "création. Réessayez."
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            if paiement is not None:
                paiement.statut = Paiement.Statut.EXPIRE
                paiement.save(update_fields=["statut", "date_maj"])

            restantes = places_restantes(evenement)
            if restantes == 0:
                return Response(
                    {"detail": "Il n'y a plus de places disponibles."},
                    status=status.HTTP_409_CONFLICT,
                )

            paiement = Paiement.objects.create(
                user=request.user,
                evenement=evenement,
                montant=evenement.prix,
                expire_le=now + DELAI_RESERVATION,
            )

        try:
            checkout_url = _session_creer_checkout(paiement)
        except stripe.StripeError:
            logger.exception(
                "Could not create Stripe Checkout for payment %s.", paiement.pk
            )
            Paiement.objects.filter(
                pk=paiement.pk,
                statut=Paiement.Statut.EN_ATTENTE,
            ).update(statut=Paiement.Statut.ECHEC, date_maj=timezone.now())
            return Response(
                {"detail": "Impossible de créer la session de paiement. Réessayez."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "payment_id": paiement.pk,
                "checkout_url": checkout_url,
                "expires_at": paiement.expire_le,
            },
            status=status.HTTP_201_CREATED,
        )


class PaiementStatusView(APIView):
    """Renvoie le statut d'un paiement et vérifie Stripe au retour de Checkout."""

    permission_classes = [IsAuthenticated, EstEtudiant]

    def get(self, request, pk):
        paiement = (
            Paiement.objects.select_related("evenement")
            .filter(
                pk=pk,
                user=request.user,
            )
            .first()
        )
        if paiement is None:
            return Response(
                {"detail": "Paiement introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if paiement.statut == Paiement.Statut.EN_ATTENTE:
            if not paiement.stripe_session_id:
                return Response(
                    {"detail": "La session de paiement n'est pas encore disponible."},
                    status=status.HTTP_409_CONFLICT,
                )
            if not settings.STRIPE_SECRET_KEY:
                return Response(
                    {"detail": "La vérification Stripe n'est pas configurée."},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            stripe.api_key = settings.STRIPE_SECRET_KEY
            try:
                session = stripe.checkout.Session.retrieve(paiement.stripe_session_id)
            except stripe.StripeError:
                logger.exception("Could not retrieve Stripe payment %s.", paiement.pk)
                return Response(
                    {"detail": "Impossible de vérifier le paiement auprès de Stripe."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            if _valeur(session, "payment_status") == "paid":
                if not _confirmer_paiement(session):
                    paiement.refresh_from_db()
                    if paiement.statut != Paiement.Statut.ECHEC:
                        return Response(
                            {
                                "detail": "Le paiement n'a pas pu être confirmé. "
                                "Contactez l'organisateur avant de réessayer."
                            },
                            status=status.HTTP_409_CONFLICT,
                        )
            elif _valeur(session, "status") == "expired":
                _marquer_expire(session)
            paiement.refresh_from_db()

        return Response(
            {
                "id": paiement.pk,
                "status": paiement.statut,
                "event": {
                    "id": paiement.evenement_id,
                    "title": paiement.evenement.titre,
                },
                "amount": str(paiement.montant),
                "currency": paiement.devise.upper(),
                "expires_at": paiement.expire_le,
            }
        )


class StripeWebhookView(APIView):
    """Reçoit les événements Checkout après vérification de leur signature."""

    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = []

    def post(self, request):
        if not settings.STRIPE_WEBHOOK_SECRET:
            return Response(
                {"detail": "Le webhook Stripe n'est pas configuré."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        signature = request.headers.get("Stripe-Signature", "")
        try:
            event = stripe.Webhook.construct_event(
                request.body,
                signature,
                settings.STRIPE_WEBHOOK_SECRET,
            )
        except ValueError:
            return Response(
                {"detail": "Corps de webhook Stripe invalide."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except stripe.SignatureVerificationError:
            return Response(
                {"detail": "Signature du webhook Stripe invalide."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        session = event.data.object
        if event.type == "checkout.session.completed":
            _confirmer_paiement(session)
        elif event.type == "checkout.session.expired":
            _marquer_expire(session)
        return Response({"received": True})
