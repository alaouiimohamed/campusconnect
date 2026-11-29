"""Inscription d'un étudiant à un événement (US09).

Toute la décision (place confirmée ou liste d'attente, passage en COMPLET)
se fait dans une transaction, après un verrou SELECT ... FOR UPDATE sur
l'événement : deux étudiants qui visent la dernière place sont traités l'un
après l'autre et ne peuvent jamais l'obtenir tous les deux.
"""

from dataclasses import dataclass

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound

from .models import Evenement, Inscription
from .statuts import STATUTS_OUVERTS, STATUTS_PUBLICS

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


class InscriptionRefusee(APIException):
    """Inscription impossible : 400 avec {"detail": "<message>"}."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "inscription_refusee"


@dataclass
class ResultatInscription:
    inscription: Inscription
    places_restantes: int | None
    position_liste_attente: int | None


def nombre_confirmees(evenement):
    return evenement.inscriptions.filter(statut=Inscription.Statut.CONFIRMEE).count()


def places_restantes(evenement, confirmees=None):
    """Capacité moins les inscriptions CONFIRMEE ; None si pas de capacité."""
    if evenement.capacite is None:
        return None
    if confirmees is None:
        confirmees = nombre_confirmees(evenement)
    return max(evenement.capacite - confirmees, 0)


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


def inscrire(user, evenement_id):
    """Inscrit `user` (étudiant) à l'événement et renvoie le résultat.

    Lève NotFound (événement absent ou non public) ou InscriptionRefusee
    (inscriptions fermées, déjà inscrit).
    """
    with transaction.atomic():
        evenement = (
            Evenement.objects.select_for_update()
            # Même visibilité que GET /api/evenements/<id>/ (US08).
            .filter(pk=evenement_id, statut__in=STATUTS_PUBLICS).first()
        )
        if evenement is None:
            raise NotFound(EVENEMENT_INTROUVABLE)
        if evenement.statut not in STATUTS_OUVERTS:
            raise InscriptionRefusee(MESSAGES_FERMEES[evenement.statut])
        if evenement.date_debut is None or evenement.date_debut <= timezone.now():
            raise InscriptionRefusee(DEJA_COMMENCE)

        inscription = Inscription.objects.filter(user=user, evenement=evenement).first()
        if inscription is not None and inscription.statut in STATUTS_ACTIFS:
            raise InscriptionRefusee(DEJA_INSCRIT)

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
        if restantes == 0 and evenement.statut == Evenement.Statut.PUBLIE:
            evenement.statut = Evenement.Statut.COMPLET
            evenement.save(update_fields=["statut"])

        return ResultatInscription(
            inscription=inscription,
            places_restantes=restantes,
            position_liste_attente=position_liste_attente(inscription),
        )
