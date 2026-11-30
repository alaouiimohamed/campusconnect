import { apiRequest } from "./api";
import { authRequest } from "./auth";

/** Catégories d'événements, triées par nom : GET /api/categories/ (public). */
export function getCategories(options) {
  return apiRequest("/api/categories/", options);
}

/**
 * Crée un événement (US07) : POST /api/evenements/.
 * Réservé aux organisateurs et aux professeurs ; `statut` vaut
 * "BROUILLON" ou "EN_ATTENTE" (voir docs/api.md).
 */
export function createEvenement(payload, options) {
  return authRequest("/api/evenements/", {
    ...options,
    method: "POST",
    body: payload,
  });
}

/** Détail d'un événement (US08) : GET /api/evenements/<id>/. */
export function getEvenement(id, options) {
  return authRequest(`/api/evenements/${id}/`, options);
}

/**
 * Modification partielle d'un événement (US08) : PATCH /api/evenements/<id>/.
 * Réservé à son organisateur ; un événement PUBLIE ou COMPLET repasse
 * EN_ATTENTE (voir docs/api.md). Renvoie l'événement modifié.
 */
export function updateEvenement(id, payload, options) {
  return authRequest(`/api/evenements/${id}/`, {
    ...options,
    method: "PATCH",
    body: payload,
  });
}
