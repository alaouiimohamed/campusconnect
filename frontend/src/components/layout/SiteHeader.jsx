import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import logoSynapse from "../../assets/logo-synapse.png";
import { withReturn } from "../../auth/returnPath";
import { homePathFor } from "../../auth/roles";
import { useAuth } from "../../auth/useAuth";
import { LogOutIcon, MenuIcon, UserIcon, UserPlusIcon } from "../icons";
import NotificationNavLink from "../notifications/NotificationNavLink";
import "./SiteHeader.css";

/** Liens de navigation selon le profil (maquettes Synapse). */
function navLinksFor(status, user) {
  if (status === "authenticated" && user?.role === "ETUDIANT") {
    return [
      { to: "/accueil", label: "Accueil" },
      { to: "/evenements", label: "Événements" },
      { to: "/communaute", label: "Communauté" },
      { to: "/mes-inscriptions", label: "Mes inscriptions" },
      { to: "/profil", label: "Profil" },
    ];
  }
  const links = [
    { to: "/", label: "Accueil" },
    { to: "/evenements", label: "Événements" },
    { to: "/communaute", label: "Communauté" },
  ];
  if (status === "authenticated") {
    links.push({ to: homePathFor(user), label: "Mon espace" });
  }
  return links;
}

function initials(user) {
  const first = user?.first_name?.trim()?.[0] ?? "";
  const last = user?.last_name?.trim()?.[0] ?? "";
  return `${first}${last}`.toUpperCase() || "?";
}

/**
 * Barre de navigation commune à toutes les pages du site.
 *
 * - Visiteur : Accueil, Événements, Communauté ; « Login » et « Sign Up » ouvrent le
 *   choix de l'espace (organisateur ou visiteur) et ramènent ensuite à la
 *   page actuelle (?retour=).
 * - Étudiant : Accueil (/accueil), Événements, Communauté, Mes inscriptions,
 *   Profil ;
 *   avatar avec ses initiales et « Déconnexion ».
 * - Organisateur, professeur, administrateur : Accueil, Événements,
 *   Communauté, Mon espace, « Déconnexion ».
 * - Pendant la restauration de la session : ni l'un ni l'autre.
 * Sur petit écran, la navigation se replie derrière le bouton « Menu ».
 * Après la déconnexion, l'utilisateur reste sur la page et le focus passe
 * sur « Login ».
 */
export default function SiteHeader() {
  const { status, user, logout } = useAuth();
  const location = useLocation();
  const [leaving, setLeaving] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const loginRef = useRef(null);
  const here = `${location.pathname}${location.search}`;

  // Le bouton « Déconnexion » a disparu : le focus passe sur « Login ».
  useEffect(() => {
    if (loggedOut && status === "anonymous") loginRef.current?.focus();
  }, [loggedOut, status]);

  // Le menu replié se referme à chaque changement de page.
  const [menuPath, setMenuPath] = useState(location.pathname);
  if (menuPath !== location.pathname) {
    setMenuPath(location.pathname);
    setMenuOpen(false);
  }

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
        <span className="site-header__user">
          <span className="site-header__avatar" aria-hidden="true">
            {initials(user)}
          </span>
          <span className="site-header__user-name">{user?.first_name}</span>
        </span>
        <button
          type="button"
          className="site-header__button site-header__button--soft"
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
          className="site-header__button site-header__button--outline"
          to={withReturn("/connexion/choix", here)}
        >
          <UserIcon />
          <span>Login</span>
        </Link>
        <Link
          className="site-header__button"
          to={withReturn("/inscription/choix", here)}
        >
          <UserPlusIcon />
          <span>Sign Up</span>
        </Link>
      </>
    );
  }

  return (
    <header className="site-header">
      <div className="site-header__bar">
        <Link className="site-header__brand" to="/" aria-label="Synapse, accueil">
          <img className="site-header__logo" src={logoSynapse} alt="" />
        </Link>

        <button
          type="button"
          className="site-header__menu-button"
          aria-expanded={menuOpen}
          aria-controls="site-header-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MenuIcon />
          <span>Menu</span>
        </button>

        <div
          id="site-header-menu"
          className={
            menuOpen ? "site-header__menu site-header__menu--open" : "site-header__menu"
          }
        >
          <nav className="site-header__nav" aria-label="Navigation principale">
            <ul className="site-header__links">
              {navLinksFor(status, user).map((item) => (
                <li key={item.label}>
                  <NavLink
                    className="site-header__link"
                    to={item.to}
                    end={item.to === "/" || item.to === "/accueil"}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
              {status === "authenticated" && user?.role === "ETUDIANT" && (
                <li>
                  <NotificationNavLink />
                </li>
              )}
            </ul>
          </nav>
          <div className="site-header__account">{account}</div>
        </div>
      </div>
    </header>
  );
}
