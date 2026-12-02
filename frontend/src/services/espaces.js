import { authRequest } from "./auth";

/* ---------- Espace organisateur ---------- */

/** Chiffres clés, prochains événements, dernières inscriptions. */
export function getTableauDeBordOrganisateur(options) {
  return authRequest("/api/organisateur/tableau-de-bord/", options);
}

/** Événements de l'organisateur connecté, tous statuts : GET /api/evenements/mes/. */
export function getMesEvenements(options) {
  return authRequest("/api/evenements/mes/", options);
}

/** { evenement, participants } d'un de ses événements. */
export function getParticipants(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/participants/`, options);
}

/** Retire un inscrit (la liste d'attente avance). */
export function retirerParticipant(evenementId, inscriptionId, options) {
  return authRequest(`/api/evenements/${evenementId}/participants/${inscriptionId}/`, {
    ...options,
    method: "DELETE",
  });
}

/* ---------- Espace administrateur ---------- */

export function getTableauDeBordAdmin(options) {
  return authRequest("/api/admin/tableau-de-bord/", options);
}

/** Événements à valider (US14) : GET /api/evenements/en-attente/. */
export function getEvenementsEnAttente(options) {
  return authRequest("/api/evenements/en-attente/", options);
}

/** decision : "valider" ou "refuser" (motif_refus obligatoire). */
export function validerEvenement(id, payload, options) {
  return authRequest(`/api/evenements/${id}/validation/`, {
    ...options,
    method: "POST",
    body: payload,
  });
}

export function createCategorie(payload, options) {
  return authRequest("/api/categories/", { ...options, method: "POST", body: payload });
}

export function updateCategorie(id, payload, options) {
  return authRequest(`/api/categories/${id}/`, {
    ...options,
    method: "PATCH",
    body: payload,
  });
}

export function deleteCategorie(id, options) {
  return authRequest(`/api/categories/${id}/`, { ...options, method: "DELETE" });
}

/** Comptes paginés : { count, next, previous, results }. */
export function getUtilisateurs({ role, recherche, page } = {}, options) {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (recherche) params.set("recherche", recherche);
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return authRequest(`/api/admin/utilisateurs/${query ? `?${query}` : ""}`, options);
}

/** Rôle ou activation d'un compte : PATCH /api/admin/utilisateurs/<id>/. */
export function updateUtilisateur(id, payload, options) {
  return authRequest(`/api/admin/utilisateurs/${id}/`, {
    ...options,
    method: "PATCH",
    body: payload,
  });
}
