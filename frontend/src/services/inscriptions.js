import { authRequest } from "./auth";

/**
 * Inscription de l'étudiant connecté (US09) :
 * POST /api/evenements/<id>/inscription/, sans corps.
 * Renvoie { id, evenement, statut, date_inscription, places_restantes,
 * position_liste_attente } (voir docs/api.md).
 */
export function inscrire(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/inscription/`, {
    ...options,
    method: "POST",
  });
}

/**
 * Inscriptions de l'étudiant connecté (US09) : GET /api/inscriptions/mes/.
 * Toutes ses inscriptions (CONFIRMEE, LISTE_ATTENTE et ANNULEE), avec
 * l'événement résumé.
 */
export function getMesInscriptions(options) {
  return authRequest("/api/inscriptions/mes/", options);
}
