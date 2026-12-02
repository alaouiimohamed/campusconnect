/**
 * Retour après la connexion : /connexion?retour=/evenements/5 ramène
 * l'utilisateur à la page qu'il quittait (US09, bouton d'inscription).
 * Seuls les chemins internes sont acceptés, jamais une autre origine.
 */
export const RETURN_PARAM = "retour";

/** Chemin interne sûr (« /… », sans « // » ni « /\ »), sinon null. */
export function safeReturnPath(value) {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  if (value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}

/** Retour autorisé dans l'espace organisateur, sans sortie vers un autre espace. */
export function organizerReturnPath(value) {
  const safe = safeReturnPath(value);
  return safe && /^\/organisateur(?:\/|[?#]|$)/.test(safe) ? safe : null;
}

/** Lien vers /connexion qui revient ensuite à `path`. */
export function loginPathFor(path) {
  return `/connexion?${new URLSearchParams({ [RETURN_PARAM]: path })}`;
}

/** Lien vers `path` (« /inscription »…) qui garde le retour, s'il existe. */
export function withReturn(path, returnPath) {
  const safe = safeReturnPath(returnPath);
  return safe ? `${path}?${new URLSearchParams({ [RETURN_PARAM]: safe })}` : path;
}

/**
 * Page d'arrivée après la connexion : le quiz de première connexion pour un
 * étudiant qui ne l'a ni complété ni passé (le retour est conservé pour
 * après le quiz), sinon la page de retour, sinon `fallback`.
 */
export function pathAfterLogin(user, returnPath, fallback) {
  const safe = safeReturnPath(returnPath);
  if (user?.role === "ETUDIANT" && user.quiz_a_faire) {
    return withReturn("/bienvenue", safe);
  }
  return safe ?? fallback;
}
