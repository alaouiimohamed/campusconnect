/**
 * Rôles qui utilisent l'espace organisateur (décision d'équipe : le
 * professeur crée et gère ses événements comme un organisateur).
 */
export const ORGANIZER_ROLES = ["ORGANISATEUR", "PROFESSEUR"];

/**
 * Espace d'arrivée après la connexion, selon le rôle.
 * ORGANISATEUR et PROFESSEUR → /organisateur ; ETUDIANT (et, en attendant
 * son espace, ADMIN) → /accueil.
 */
export function homePathFor(user) {
  return ORGANIZER_ROLES.includes(user?.role) ? "/organisateur" : "/accueil";
}
