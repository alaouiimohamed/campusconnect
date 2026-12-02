"""Recommandations d'événements pour un étudiant.

Score simple et explicable, calculé sur les événements à venir ouverts aux
inscriptions (PUBLIE, COMPLET) auxquels l'étudiant n'est pas déjà inscrit :

- centre d'intérêt en commun avec ses préférences : +3 par centre ;
- type d'événement (catégorie) choisi au quiz : +3 ;
- événement destiné à sa filière : +2 ;
- places encore disponibles : +1 ;
- proximité : jusqu'à +1 pour un événement dans les prochains jours.

Chaque recommandation porte une `raison` lisible (« Intelligence
artificielle », « Atelier », « Votre filière »…) affichée sur la carte.
Sans préférences, les événements sont simplement classés par date.
"""

from dataclasses import dataclass
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone

from .inscriptions import STATUTS_ACTIFS, places_restantes
from .models import Evenement, Inscription, Paiement, Preferences
from .statuts import STATUTS_OUVERTS

# Fenêtre de proximité : un événement dans plus de 60 jours n'a pas de bonus.
HORIZON_JOURS = 60
# Nombre maximal d'événements examinés (les plus proches d'abord).
CANDIDATS_MAX = 300


@dataclass
class Recommandation:
    evenement: Evenement
    score: float
    raison: str | None


def evenements_candidats(user):
    """Événements à venir ouverts aux inscriptions, sans ceux où `user` est
    déjà inscrit (ou en liste d'attente), annotés de leurs inscriptions
    confirmées."""
    deja = Inscription.objects.filter(user=user, statut__in=STATUTS_ACTIFS).values(
        "evenement_id"
    )
    return (
        Evenement.objects.filter(
            statut__in=STATUTS_OUVERTS, date_debut__gt=timezone.now()
        )
        .exclude(pk__in=deja)
        .select_related("organisateur__user")
        .prefetch_related("categories", "centres_interet", "filieres")
        .annotate(
            nb_inscrits_confirmes=Count(
                "inscriptions",
                filter=Q(inscriptions__statut=Inscription.Statut.CONFIRMEE),
                distinct=True,
            ),
            nb_paiements_en_attente=Count(
                "paiements",
                filter=Q(
                    paiements__statut=Paiement.Statut.EN_ATTENTE,
                    paiements__expire_le__gt=timezone.now(),
                ),
                distinct=True,
            ),
        )
        .order_by("date_debut", "id")[:CANDIDATS_MAX]
    )


def _bonus_proximite(evenement, maintenant):
    jours = (evenement.date_debut - maintenant) / timedelta(days=1)
    return max(0.0, 1.0 - jours / HORIZON_JOURS)


def noter(evenement, preferences, maintenant):
    """(score, raison) d'un événement pour ces préférences (ou None)."""
    score = _bonus_proximite(evenement, maintenant)
    raison = None

    restantes = places_restantes(
        evenement, getattr(evenement, "nb_inscrits_confirmes", None)
    )
    if restantes is None or restantes > 0:
        score += 1

    if preferences is None:
        return score, raison

    centres = {c.pk: c.nom for c in preferences.centres_interet.all()}
    categories = {c.pk: c.nom for c in preferences.categories.all()}

    communs = [c.nom for c in evenement.centres_interet.all() if c.pk in centres]
    if communs:
        score += 3 * len(communs)
        raison = communs[0]

    types = [c.nom for c in evenement.categories.all() if c.pk in categories]
    if types:
        score += 3
        raison = raison or types[0]

    if preferences.filiere_id and any(
        f.pk == preferences.filiere_id for f in evenement.filieres.all()
    ):
        score += 2
        raison = raison or "Votre filière"

    return score, raison


def recommander(user, limite=6):
    """Les `limite` meilleurs événements pour `user`, du plus au moins pertinent
    (à score égal, le plus proche d'abord)."""
    preferences = (
        Preferences.objects.filter(user=user)
        .prefetch_related("centres_interet", "categories")
        .first()
    )
    maintenant = timezone.now()
    notes = []
    for evenement in evenements_candidats(user):
        score, raison = noter(evenement, preferences, maintenant)
        notes.append(Recommandation(evenement, score, raison))
    notes.sort(key=lambda r: (-r.score, r.evenement.date_debut, r.evenement.pk))
    return notes[:limite]
