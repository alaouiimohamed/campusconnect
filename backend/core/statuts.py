"""Groupes de statuts d'événement partagés par les vues, les serializers et
les inscriptions."""

from .models import Evenement

# Statuts visibles par tous (GET /api/evenements/<id>/, US08) ; les autres
# (BROUILLON, EN_ATTENTE, REFUSE, ANNULE) sont réservés à l'organisateur
# et à l'administration.
STATUTS_PUBLICS = (
    Evenement.Statut.PUBLIE,
    Evenement.Statut.COMPLET,
    Evenement.Statut.EN_COURS,
    Evenement.Statut.TERMINE,
)

# Événements validés par l'administration : toute modification les renvoie
# en EN_ATTENTE pour une nouvelle validation (US08).
STATUTS_A_REVALIDER = (Evenement.Statut.PUBLIE, Evenement.Statut.COMPLET)

# Événements ouverts aux inscriptions (US09) ; COMPLET : liste d'attente.
STATUTS_OUVERTS = (Evenement.Statut.PUBLIE, Evenement.Statut.COMPLET)

# Événements dont on ne peut plus annuler une inscription (US10) ; un
# événement dont la date de début est passée est refusé lui aussi.
STATUTS_SANS_ANNULATION = (
    Evenement.Statut.EN_COURS,
    Evenement.Statut.TERMINE,
    Evenement.Statut.ANNULE,
)
