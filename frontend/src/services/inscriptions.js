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
 * Annulation de l'inscription de l'étudiant connecté (US10) :
 * DELETE /api/evenements/<id>/inscription/. L'inscription passe ANNULEE ;
 * renvoie { id, evenement, statut, date_inscription, places_restantes,
 * position_liste_attente } (voir docs/api.md).
 */
export function annulerInscription(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/inscription/`, {
    ...options,
    method: "DELETE",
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

/**
 * Billet d'une inscription confirmée : GET /api/inscriptions/<id>/billet/.
 * Renvoie { numero, code, date_inscription, participant, evenement,
 * qr_contenu } ; 409 si l'inscription n'est pas confirmée.
 */
export function getBillet(inscriptionId, options) {
  return authRequest(`/api/inscriptions/${inscriptionId}/billet/`, options);
}
