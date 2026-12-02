import { apiRequest } from "./api";
import { authRequest } from "./auth";

/**
 * Listes de choix du quiz et du profil : GET /api/referentiel/ (public).
 * { filieres, niveaux, categories, centres_interet }.
 */
export function getReferentiel(options) {
  return apiRequest("/api/referentiel/", options);
}

/** Préférences de l'étudiant connecté : GET /api/preferences/. */
export function getPreferences(options) {
  return authRequest("/api/preferences/", options);
}

/**
 * Enregistre les préférences (quiz ou profil) : PUT /api/preferences/.
 * `payload` : { filiere, niveau, categories, centres_interet, notif_interets,
 * notif_application, notif_email, rappel_evenements } (identifiants).
 * Le quiz passe à COMPLETE.
 */
export function savePreferences(payload, options) {
  return authRequest("/api/preferences/", { ...options, method: "PUT", body: payload });
}

/** « Passer pour l'instant » : POST /api/preferences/passer/. */
export function passerQuiz(options) {
  return authRequest("/api/preferences/passer/", { ...options, method: "POST" });
}

/** Nom et prénom de l'utilisateur connecté : PATCH /api/auth/me/. */
export function updateProfil(payload, options) {
  return authRequest("/api/auth/me/", { ...options, method: "PATCH", body: payload });
}
