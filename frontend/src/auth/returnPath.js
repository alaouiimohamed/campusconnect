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

/** Lien vers /connexion qui revient ensuite à `path`. */
export function loginPathFor(path) {
  return `/connexion?${new URLSearchParams({ [RETURN_PARAM]: path })}`;
}
