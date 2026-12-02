import { apiRequest } from "./api";
import { authRequest } from "./auth";

/** Catégories d'événements, triées par nom : GET /api/categories/ (public). */
export function getCategories(options) {
  return apiRequest("/api/categories/", options);
}

/** Taille de page du catalogue (US04), envoyée explicitement à l'API. */
export const CATALOGUE_PAGE_SIZE = 12;

/**
 * Catalogue public des événements (US04) : GET /api/evenements/, sans jeton.
 * Tous les filtres sont facultatifs : `categorie` (id), `recherche` (titre
 * ou lieu), `centre` (slug d'un centre d'intérêt), `du` et `au` (jours
 * AAAA-MM-JJ), `disponibles` (places restantes), `page` et `pageSize`.
 * Renvoie { count, next, previous, results } (voir docs/api.md).
 */
export function getCatalogue(
  { categorie, recherche, centre, du, au, disponibles, page, pageSize } = {},
  options,
) {
  const params = new URLSearchParams({
    page_size: String(pageSize ?? CATALOGUE_PAGE_SIZE),
  });
  if (categorie) params.set("categorie", categorie);
  if (recherche) params.set("recherche", recherche);
  if (centre) params.set("centre", centre);
  if (du) params.set("du", du);
  if (au) params.set("au", au);
  if (disponibles) params.set("disponibles", "1");
  if (page && page > 1) params.set("page", String(page));
  return apiRequest(`/api/evenements/?${params}`, options);
}

/**
 * Événements recommandés à l'étudiant connecté :
 * GET /api/evenements/recommandes/?limite=N. Chaque événement porte
 * `raison` (texte court, ou null).
 */
export function getRecommandations(limite = 6, options) {
  return authRequest(`/api/evenements/recommandes/?limite=${limite}`, options);
}

/** Détail public d'un événement (US05) : GET /api/evenements/<id>/, sans jeton. */
export function getEvenementPublic(id, options) {
  return apiRequest(`/api/evenements/${id}/`, options);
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
