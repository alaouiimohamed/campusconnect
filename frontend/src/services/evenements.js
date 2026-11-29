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
