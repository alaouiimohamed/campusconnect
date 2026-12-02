/**
 * Rôles qui utilisent l'espace organisateur (décision d'équipe : le
 * professeur crée et gère ses événements comme un organisateur).
 */
export const ORGANIZER_ROLES = ["ORGANISATEUR", "PROFESSEUR"];

/**
 * Espace d'arrivée après la connexion, selon le rôle.
 * ORGANISATEUR et PROFESSEUR → /organisateur ; ADMIN → /admin ;
 * ETUDIANT → /accueil.
 */
export function homePathFor(user) {
  if (ORGANIZER_ROLES.includes(user?.role)) return "/organisateur";
  if (user?.role === "ADMIN") return "/admin";
  return "/accueil";
}
