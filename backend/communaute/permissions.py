"""Règles de modération de l'espace communautaire.

Une publication ou un commentaire peut être supprimé par son auteur, par un
modérateur de la communauté, ou par un administrateur. Seul l'auteur peut
le modifier.
"""

from accounts.models import User

from .models import Adhesion


def communautes_moderees(user):
    """Ids des communautés que `user` modère (une seule requête)."""
    if not user.is_authenticated:
        return frozenset()
    return frozenset(
        Adhesion.objects.filter(user=user, role=Adhesion.Role.MODERATEUR).values_list(
            "communaute_id", flat=True
        )
    )


def peut_moderer(user, obj, communaute_id, moderees):
    """`obj` a un `auteur_id` ; `moderees` vient de communautes_moderees()."""
    if not user.is_authenticated:
        return False
    return (
        obj.auteur_id == user.pk
        or user.role == User.Role.ADMIN
        or communaute_id in moderees
    )
