import { apiRequest } from "./api";
import { authRequest } from "./auth";
import { getAccessToken, getRefreshToken } from "./session";

/**
 * Lecture publique : avec une session, la requête est authentifiée (pour
 * recevoir `est_membre`, `mon_vote`, `peut_supprimer`) ; sans session, elle
 * part anonyme.
 */
function readRequest(path, options) {
  if (getAccessToken() || getRefreshToken()) return authRequest(path, options);
  return apiRequest(path, options);
}

function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** GET /api/communautes/ (?q=, ?mes=1). */
export function getCommunautes({ q, mes, ...options } = {}) {
  return readRequest(`/api/communautes/${query({ q, mes: mes ? 1 : "" })}`, options);
}

/** GET /api/communautes/<slug>/. */
export function getCommunaute(slug, options) {
  return readRequest(`/api/communautes/${encodeURIComponent(slug)}/`, options);
}

/** POST /api/communautes/ : { nom, description }. */
export function creerCommunaute(body, options) {
  return authRequest("/api/communautes/", { ...options, method: "POST", body });
}

/** POST (rejoindre) ou DELETE (quitter) /api/communautes/<slug>/adhesion/. */
export function changerAdhesion(slug, rejoindre, options) {
  return authRequest(`/api/communautes/${encodeURIComponent(slug)}/adhesion/`, {
    ...options,
    method: rejoindre ? "POST" : "DELETE",
  });
}

/** GET /api/publications/ (?communaute=, ?evenement=, ?fil=, ?tri=, ?page=). */
export function getPublications({
  communaute,
  evenement,
  fil,
  tri,
  q,
  page,
  ...options
} = {}) {
  return readRequest(
    `/api/publications/${query({ communaute, evenement, fil, tri, q, page })}`,
    options,
  );
}

/** GET /api/publications/<id>/. */
export function getPublication(id, options) {
  return readRequest(`/api/publications/${id}/`, options);
}

/** POST /api/publications/ : { communaute, titre, contenu, evenement }. */
export function creerPublication(body, options) {
  return authRequest("/api/publications/", { ...options, method: "POST", body });
}

/** DELETE /api/publications/<id>/ (204). */
export function supprimerPublication(id, options) {
  return authRequest(`/api/publications/${id}/`, { ...options, method: "DELETE" });
}

/** POST /api/publications/<id>/vote/ : renvoie { score, mon_vote }. */
export function voterPublication(id, valeur, options) {
  return authRequest(`/api/publications/${id}/vote/`, {
    ...options,
    method: "POST",
    body: { valeur },
  });
}

/** GET /api/publications/<id>/commentaires/ : liste à plat (champ parent). */
export function getCommentaires(publicationId, options) {
  return readRequest(`/api/publications/${publicationId}/commentaires/`, options);
}

/** POST /api/publications/<id>/commentaires/ : { contenu, parent }. */
export function commenter(publicationId, body, options) {
  return authRequest(`/api/publications/${publicationId}/commentaires/`, {
    ...options,
    method: "POST",
    body,
  });
}

/** DELETE /api/commentaires/<id>/ (204, suppression douce). */
export function supprimerCommentaire(id, options) {
  return authRequest(`/api/commentaires/${id}/`, { ...options, method: "DELETE" });
}

/** POST /api/commentaires/<id>/vote/ : renvoie { score, mon_vote }. */
export function voterCommentaire(id, valeur, options) {
  return authRequest(`/api/commentaires/${id}/vote/`, {
    ...options,
    method: "POST",
    body: { valeur },
  });
}

/** Premier message d'erreur d'une réponse 400 de DRF, champ par champ. */
export function firstFieldErrors(error) {
  const data = error?.data;
  if (!data || typeof data !== "object") return {};
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      Array.isArray(value) ? String(value[0]) : String(value),
    ]),
  );
}
