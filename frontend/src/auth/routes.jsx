import { Navigate, Outlet, useLocation, useSearchParams } from "react-router";
import {
  RETURN_PARAM,
  loginPathFor,
  organizerReturnPath,
  pathAfterLogin,
} from "./returnPath";
import { homePathFor, ORGANIZER_ROLES } from "./roles";
import { useAuth } from "./useAuth";
import BrandPreloader from "../components/layout/BrandPreloader";
import useMinimumLoadingDuration from "../components/layout/useMinimumLoadingDuration";
import "./routes.css";

function SessionLoading() {
  return (
    <main className="session-loading" aria-busy="true">
      <BrandPreloader
        className="brand-preloader--page"
        label="Chargement de votre session…"
      />
    </main>
  );
}

/**
 * Route protégée : sans connexion, redirige vers /connexion (?retour= la
 * page demandée).
 * `role` (facultatif) réserve la route à ce rôle, ou à l'un des rôles d'une
 * liste ; un autre utilisateur connecté est renvoyé vers son propre espace.
 */
export function RequireAuth({ role }) {
  const { status, user } = useAuth();
  const location = useLocation();
  const showSessionPreloader = useMinimumLoadingDuration(status === "loading");

  if (showSessionPreloader) return <SessionLoading />;
  if (status !== "authenticated") {
    // Après la connexion, retour à la page demandée.
    const here = `${location.pathname}${location.search}`;
    return <Navigate to={loginPathFor(here)} replace />;
  }
  if (role && ![role].flat().includes(user.role)) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return <Outlet />;
}

/**
 * Pages réservées aux visiteurs (connexion) : un utilisateur connecté va à
 * la page de ?retour= (chemin interne), sinon à son espace.
 */
export function RedirectIfAuthenticated({ space }) {
  const { status, user } = useAuth();
  const [searchParams] = useSearchParams();
  const showSessionPreloader = useMinimumLoadingDuration(status === "loading");

  if (showSessionPreloader) return <SessionLoading />;
  if (status === "authenticated") {
    const organizerSpace = space === "organisateur";
    if (organizerSpace && !ORGANIZER_ROLES.includes(user?.role)) {
      return <Outlet />;
    }

    const returnPath = searchParams.get(RETURN_PARAM);
    // Même destination que LoginForm : quiz de première connexion d'abord.
    const target = pathAfterLogin(
      user,
      organizerSpace ? organizerReturnPath(returnPath) : returnPath,
      homePathFor(user),
    );
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}
