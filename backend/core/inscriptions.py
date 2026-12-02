"""Inscription à un événement (US09) et annulation (US10).

Toute la décision (place confirmée ou liste d'attente, promotion depuis la
liste d'attente, passage COMPLET ↔ PUBLIE) se fait dans une transaction,
après un verrou SELECT ... FOR UPDATE sur l'événement : les inscriptions et
annulations d'un même événement sont traitées l'une après l'autre, et deux
étudiants qui visent la dernière place ne peuvent jamais l'obtenir tous les
deux.

La position dans la liste d'attente n'est pas enregistrée : elle se déduit
de l'ordre d'arrivée (date_inscription). Une annulation ou une promotion
décale donc automatiquement les inscriptions suivantes.
"""

from dataclasses import dataclass

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound

from .models import Evenement, Inscription, Paiement
from .statuts import STATUTS_OUVERTS, STATUTS_PUBLICS, STATUTS_SANS_ANNULATION

EVENEMENT_INTROUVABLE = "Événement introuvable."

STATUTS_ACTIFS = (Inscription.Statut.CONFIRMEE, Inscription.Statut.LISTE_ATTENTE)

MESSAGES_FERMEES = {
    Evenement.Statut.EN_COURS: "Les inscriptions sont fermées : "
    "cet événement est en cours.",
    Evenement.Statut.TERMINE: "Les inscriptions sont fermées : "
    "cet événement est terminé.",
}
DEJA_COMMENCE = "Les inscriptions sont fermées : l'événement a déjà commencé."
DEJA_INSCRIT = "Vous êtes déjà inscrit à cet événement."
PAIEMENT_REQUIS = "Cet événement est payant : procédez au paiement pour réserver."

NON_INSCRIT = "Vous n'êtes pas inscrit à cet événement."
MESSAGES_ANNULATION_FERMEE = {
    Evenement.Statut.EN_COURS: "Impossible d'annuler : cet événement est en cours.",
    Evenement.Statut.TERMINE: "Impossible d'annuler : cet événement est terminé.",
    Evenement.Statut.ANNULE: "Impossible d'annuler : cet événement a été annulé.",
}
ANNULATION_DEJA_COMMENCE = "Impossible d'annuler : l'événement a déjà commencé."


class InscriptionRefusee(APIException):
    """Inscription ou annulation impossible : 400 avec {"detail": "<message>"}."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "inscription_refusee"


@dataclass
class ResultatInscription:
    inscription: Inscription
    places_restantes: int | None
    position_liste_attente: int | None


def nombre_confirmees(evenement):
    return evenement.inscriptions.filter(statut=Inscription.Statut.CONFIRMEE).count()


def places_restantes(evenement, confirmees=None, paiements_en_attente=None):
    """Capacité moins les inscriptions confirmées et les réservations payantes."""
    if evenement.capacite is None:
        return None
    if confirmees is None:
        confirmees = nombre_confirmees(evenement)
    if paiements_en_attente is None:
        paiements_en_attente = getattr(evenement, "nb_paiements_en_attente", None)
    if paiements_en_attente is None:
        paiements_en_attente = evenement.paiements.filter(
            statut=Paiement.Statut.EN_ATTENTE,
            expire_le__gt=timezone.now(),
        ).count()
    return max(evenement.capacite - confirmees - paiements_en_attente, 0)


def liste_attente(evenement):
    """Inscriptions LISTE_ATTENTE de l'événement, par ordre d'arrivée."""
    return evenement.inscriptions.filter(
        statut=Inscription.Statut.LISTE_ATTENTE
    ).order_by("date_inscription", "pk")


def position_liste_attente(inscription):
    """Rang (à partir de 1) dans la liste d'attente, par ordre d'arrivée."""
    if inscription.statut != Inscription.Statut.LISTE_ATTENTE:
        return None
    avant = Inscription.objects.filter(
        evenement_id=inscription.evenement_id,
        statut=Inscription.Statut.LISTE_ATTENTE,
    ).filter(
        Q(date_inscription__lt=inscription.date_inscription)
        | Q(date_inscription=inscription.date_inscription, pk__lt=inscription.pk)
    )
    return avant.count() + 1


def _evenement_verrouille(evenement_id):
    """Événement verrouillé (SELECT ... FOR UPDATE) jusqu'à la fin de la
    transaction, ou None. À appeler dans transaction.atomic()."""
    return Evenement.objects.select_for_update().filter(pk=evenement_id).first()


def _synchroniser_statut(evenement, restantes):
    """PUBLIE → COMPLET quand la dernière place est prise ; COMPLET → PUBLIE
    quand une place se libère. Sans capacité (restantes None) : rien."""
    nouveau = None
    if restantes == 0 and evenement.statut == Evenement.Statut.PUBLIE:
        nouveau = Evenement.Statut.COMPLET
    elif restantes and evenement.statut == Evenement.Statut.COMPLET:
        nouveau = Evenement.Statut.PUBLIE
    if nouveau is not None:
        evenement.statut = nouveau
        evenement.save(update_fields=["statut"])


def _promouvoir_liste_attente(evenement, confirmees):
    """Confirme les premières inscriptions LISTE_ATTENTE tant qu'il reste des
    places ; renvoie le nouveau nombre d'inscriptions confirmées."""
    restantes = places_restantes(evenement, confirmees)
    if restantes is not None and restantes <= 0:
        return confirmees
    a_promouvoir = liste_attente(evenement)
    if restantes is not None:
        a_promouvoir = a_promouvoir[:restantes]
    ids = list(a_promouvoir.values_list("pk", flat=True))
    if ids:
        Inscription.objects.filter(pk__in=ids).update(
            statut=Inscription.Statut.CONFIRMEE
        )
    return confirmees + len(ids)


def inscrire(user, evenement_id):
    """Inscrit `user` (étudiant) à l'événement et renvoie le résultat.

    Lève NotFound (événement absent ou non public) ou InscriptionRefusee
    (inscriptions fermées, déjà inscrit).
    """
    with transaction.atomic():
        evenement = _evenement_verrouille(evenement_id)
        # Même visibilité que GET /api/evenements/<id>/ (US08).
        if evenement is None or evenement.statut not in STATUTS_PUBLICS:
            raise NotFound(EVENEMENT_INTROUVABLE)
        if evenement.statut not in STATUTS_OUVERTS:
            raise InscriptionRefusee(MESSAGES_FERMEES[evenement.statut])
        if evenement.date_debut is None or evenement.date_debut <= timezone.now():
            raise InscriptionRefusee(DEJA_COMMENCE)

        inscription = Inscription.objects.filter(user=user, evenement=evenement).first()
        if inscription is not None and inscription.statut in STATUTS_ACTIFS:
            raise InscriptionRefusee(DEJA_INSCRIT)
        if evenement.prix is not None:
            raise InscriptionRefusee(PAIEMENT_REQUIS)

        # Compté après le verrou : aucune autre inscription ne peut s'intercaler.
        confirmees = nombre_confirmees(evenement)
        restantes = places_restantes(evenement, confirmees)
        statut = (
            Inscription.Statut.CONFIRMEE
            if restantes is None or restantes > 0
            else Inscription.Statut.LISTE_ATTENTE
        )

        if inscription is None:
            inscription = Inscription.objects.create(
                user=user, evenement=evenement, statut=statut
            )
        else:
            # Inscription ANNULEE réactivée : nouvelle date, donc fin de file
            # si elle part en liste d'attente.
            inscription.statut = statut
            inscription.date_inscription = timezone.now()
            inscription.save(update_fields=["statut", "date_inscription"])

        if statut == Inscription.Statut.CONFIRMEE:
            confirmees += 1
        restantes = places_restantes(evenement, confirmees)
        _synchroniser_statut(evenement, restantes)

        return ResultatInscription(
            inscription=inscription,
            places_restantes=restantes,
            position_liste_attente=position_liste_attente(inscription),
        )


def annuler(user, evenement_id):
    """Annule l'inscription de `user` à l'événement (US10) et renvoie le résultat.

    L'inscription passe ANNULEE (elle n'est pas supprimée : une nouvelle
    inscription la réactive). S'il y a des places libres, les premières
    inscriptions de la liste d'attente sont confirmées (une par place) ;
    s'il en reste ensuite, un événement COMPLET repasse PUBLIE.

    Lève NotFound (événement absent, ou étudiant non inscrit) ou
    InscriptionRefusee (événement commencé, en cours, terminé ou annulé).
    """
    with transaction.atomic():
        evenement = _evenement_verrouille(evenement_id)
        inscription = (
            Inscription.objects.filter(
                user=user, evenement_id=evenement_id, statut__in=STATUTS_ACTIFS
            ).first()
            if evenement is not None
            else None
        )
        if inscription is None:
            # Sans inscription, un événement non public reste introuvable :
            # son existence n'est pas révélée (comme pour l'inscription).
            if evenement is None or evenement.statut not in STATUTS_PUBLICS:
                raise NotFound(EVENEMENT_INTROUVABLE)
            raise NotFound(NON_INSCRIT)
        if Paiement.objects.filter(
            user=user,
            evenement=evenement,
            statut=Paiement.Statut.PAYE,
        ).exists():
            raise InscriptionRefusee(
                "Pour annuler une inscription payée, contactez l'organisateur."
            )
        if evenement.statut in STATUTS_SANS_ANNULATION:
            raise InscriptionRefusee(MESSAGES_ANNULATION_FERMEE[evenement.statut])
        if evenement.date_debut is None or evenement.date_debut <= timezone.now():
            raise InscriptionRefusee(ANNULATION_DEJA_COMMENCE)

        inscription.statut = Inscription.Statut.ANNULEE
        inscription.save(update_fields=["statut"])

        # Place libérée (inscription CONFIRMEE annulée) : la liste d'attente
        # avance. Une inscription LISTE_ATTENTE annulée ne libère rien.
        confirmees = _promouvoir_liste_attente(evenement, nombre_confirmees(evenement))
        restantes = places_restantes(evenement, confirmees)
        _synchroniser_statut(evenement, restantes)

        return ResultatInscription(
            inscription=inscription,
            places_restantes=restantes,
            position_liste_attente=None,
        )
