import { Navigate, Outlet, useSearchParams } from "react-router";
import { RETURN_PARAM, safeReturnPath } from "./returnPath";
import { homePathFor } from "./roles";
import { useAuth } from "./useAuth";
import "./routes.css";

function SessionLoading() {
  return (
    <p className="session-loading" role="status">
      Chargement de votre session…
    </p>
  );
}

/**
 * Route protégée : sans connexion, redirige vers /connexion.
 * `role` (facultatif) réserve la route à ce rôle, ou à l'un des rôles d'une
 * liste ; un autre utilisateur connecté est renvoyé vers son propre espace.
 */
export function RequireAuth({ role }) {
  const { status, user } = useAuth();

  if (status === "loading") return <SessionLoading />;
  if (status !== "authenticated") return <Navigate to="/connexion" replace />;
  if (role && ![role].flat().includes(user.role)) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return <Outlet />;
}

/**
 * Pages réservées aux visiteurs (connexion) : un utilisateur connecté va à
 * la page de ?retour= (chemin interne), sinon à son espace.
 */
export function RedirectIfAuthenticated() {
  const { status, user } = useAuth();
  const [searchParams] = useSearchParams();

  if (status === "loading") return <SessionLoading />;
  if (status === "authenticated") {
    const returnPath = safeReturnPath(searchParams.get(RETURN_PARAM));
    return <Navigate to={returnPath ?? homePathFor(user)} replace />;
  }
  return <Outlet />;
}
