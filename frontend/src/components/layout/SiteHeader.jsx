import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import logoSynapse from "../../assets/logo-synapse.png";
import { loginPathFor } from "../../auth/returnPath";
import { homePathFor } from "../../auth/roles";
import { useAuth } from "../../auth/useAuth";
import { LogOutIcon } from "../icons";
import "./SiteHeader.css";

/**
 * Barre de navigation des pages publiques (/evenements, /evenements/<id>).
 *
 * - Logo Synapse → accueil ; « Événements » → catalogue (aria-current sur
 *   /evenements).
 * - Visiteur : « Se connecter » (retour à la page actuelle après la
 *   connexion) et « Créer un compte ».
 * - Utilisateur connecté : « Mon espace » (espace de son rôle) et
 *   « Déconnexion ». Après la déconnexion, il reste sur la page publique et
 *   le focus passe sur « Se connecter ».
 * - Pendant la restauration de la session : ni l'un ni l'autre (pas de
 *   clignotement).
 */
export default function SiteHeader() {
  const { status, user, logout } = useAuth();
  const location = useLocation();
  const [leaving, setLeaving] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const loginRef = useRef(null);

  // Le bouton « Déconnexion » a disparu : le focus passe sur « Se connecter ».
  useEffect(() => {
    if (loggedOut && status === "anonymous") loginRef.current?.focus();
  }, [loggedOut, status]);

  async function handleLogout() {
    if (leaving) return;
    setLeaving(true);
    try {
      // La session locale est effacée même si l'API ne répond pas.
      await logout();
      setLoggedOut(true);
    } finally {
      setLeaving(false);
    }
  }

  let account = null;
  if (status === "authenticated") {
    account = (
      <>
        <Link className="site-header__link" to={homePathFor(user)}>
          Mon espace
        </Link>
        <button
          type="button"
          className="site-header__button site-header__button--secondary"
          onClick={handleLogout}
          aria-busy={leaving || undefined}
        >
          <LogOutIcon />
          <span>{leaving ? "Déconnexion en cours…" : "Déconnexion"}</span>
        </button>
      </>
    );
  } else if (status === "anonymous") {
    account = (
      <>
        <Link
          ref={loginRef}
          className="site-header__link"
          to={loginPathFor(`${location.pathname}${location.search}`)}
        >
          Se connecter
        </Link>
        <Link className="site-header__button" to="/inscription">
          Créer un compte
        </Link>
      </>
    );
  }

  return (
    <header className="site-header">
      <nav className="site-header__nav" aria-label="Navigation principale">
        <Link className="site-header__brand" to="/" aria-label="Synapse, accueil">
          <img className="site-header__logo" src={logoSynapse} alt="" />
          <span className="site-header__name">Synapse</span>
        </Link>
        <ul className="site-header__links">
          <li>
            <NavLink className="site-header__link" to="/evenements" end>
              Événements
            </NavLink>
          </li>
        </ul>
        <div className="site-header__account">{account}</div>
      </nav>
    </header>
  );
}
