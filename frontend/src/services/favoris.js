import { authRequest } from "./auth";

/** Événements favoris de l'utilisateur connecté : GET /api/favoris/. */
export function getFavoris(options) {
  return authRequest("/api/favoris/", options);
}

/** Ajoute un favori : POST /api/evenements/<id>/favori/. */
export function ajouterFavori(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/favori/`, {
    ...options,
    method: "POST",
  });
}

/** Retire un favori : DELETE /api/evenements/<id>/favori/ (204). */
export function retirerFavori(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/favori/`, {
    ...options,
    method: "DELETE",
  });
}
