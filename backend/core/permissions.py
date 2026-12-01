from rest_framework.permissions import BasePermission

from accounts.models import User

# Rôles qui utilisent l'espace organisateur (le professeur y crée ses événements).
ROLES_ORGANISATEUR = (User.Role.ORGANISATEUR, User.Role.PROFESSEUR)
ROLES_ADMINISTRATEUR = (User.Role.ADMIN,)


class EstEtudiant(BasePermission):
    """Réservé au rôle ETUDIANT (US09). À placer après IsAuthenticated."""

    message = "Seuls les étudiants peuvent s'inscrire à un événement."

    def has_permission(self, request, view):
        return request.user.role == User.Role.ETUDIANT


class EstEtudiantMesInscriptions(EstEtudiant):
    """Liste « Mes inscriptions » (US09), réservée aux étudiants."""

    message = "Seuls les étudiants ont des inscriptions."


class EstOrganisateurOuProfesseur(BasePermission):
    """Réservé aux rôles ORGANISATEUR et PROFESSEUR (403 pour les autres).

    À placer après IsAuthenticated : sans jeton, la réponse reste un 401.
    """

    message = "Seuls les organisateurs et les professeurs peuvent créer un événement."

    def has_permission(self, request, view):
        return request.user.role in ROLES_ORGANISATEUR


class EstOrganisateurMesEvenements(EstOrganisateurOuProfesseur):
    """Liste « Mes événements », réservée aux organisateurs et professeurs."""

    message = "Seuls les organisateurs et les professeurs ont des événements."


class EstOrganisateurProprietaire(BasePermission):
    """Réservé à l'organisateur de l'événement (US08).

    Contrôle par objet : la vue renvoie d'abord 404 si l'événement n'existe
    pas, puis 403 pour tout autre utilisateur (autre organisateur, étudiant,
    administrateur). À placer après IsAuthenticated (401 sans jeton).
    """

    message = "Seul l'organisateur de cet événement peut le modifier."

    def has_object_permission(self, request, view, obj):
        return (
            request.user.role in ROLES_ORGANISATEUR
            and obj.organisateur_id == request.user.pk
        )


class EstOrganisateurProprietaireParticipants(EstOrganisateurProprietaire):
    """Réservé à l'organisateur propriétaire de l'événement (US11)."""

    message = (
        "Seul l'organisateur de cet événement peut consulter la liste des participants."
    )


class EstAdministrateur(BasePermission):
    """Réservé aux comptes ayant le rôle ADMIN."""

    message = "Seuls les administrateurs peuvent gérer les catégories."

    def has_permission(self, request, view):
        return request.user.role in ROLES_ADMINISTRATEUR


class EstAdministrateurValidation(EstAdministrateur):
    """Validation des événements (US14) : même règle, message dédié."""

    message = "Seuls les administrateurs peuvent valider les événements."
