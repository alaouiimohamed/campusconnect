import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import logoSynapse from "../../assets/logo-synapse.png";
import { useAuth } from "../../auth/useAuth";
import { LogOutIcon, MenuIcon } from "../icons";
import "./SpaceLayout.css";

const SPACES = {
  organisateur: {
    tag: "Espace organisateur",
    links: [
      { to: "/organisateur", label: "Tableau de bord", end: true },
      {
        to: "/organisateur/evenements",
        label: "Mes événements",
        end: true,
        // Modification d'un événement : « Mes événements » reste en surbrillance.
        match: (path) => /^\/organisateur\/evenements\/\d+\/modifier/.test(path),
      },
      { to: "/organisateur/evenements/nouveau", label: "Créer un événement" },
      {
        to: "/organisateur/participants",
        label: "Participants",
        match: (path) => /^\/organisateur\/evenements\/\d+\/participants/.test(path),
      },
      { to: "/organisateur/liste-attente", label: "Liste d'attente" },
    ],
  },
  admin: {
    tag: "Administration",
    links: [
      { to: "/admin", label: "Tableau de bord", end: true },
      { to: "/admin/validation", label: "Validation des événements" },
      { to: "/admin/categories", label: "Catégories" },
      { to: "/admin/utilisateurs", label: "Utilisateurs" },
    ],
  },
};

/**
 * Mise en page des espaces organisateur et administrateur (maquettes
 * Synapse) : barre latérale (logo, espace, navigation, déconnexion) et
 * contenu. Sur petit écran, la navigation se replie derrière « Menu ».
 * `space` : "organisateur" ou "admin".
 */
export default function SpaceLayout({ space, children }) {
  const { tag, links } = SPACES[space];
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [path, setPath] = useState(location.pathname);
  if (path !== location.pathname) {
    setPath(location.pathname);
    setOpen(false);
  }

  async function handleLogout() {
    if (leaving) return;
    setLeaving(true);
    await logout();
    navigate("/connexion", { replace: true });
  }

  return (
    <div className="space">
      <aside className="space__sidebar">
        <div className="space__brand">
          <Link to="/" aria-label="Synapse, site public">
            <img className="space__logo" src={logoSynapse} alt="" />
          </Link>
          <span className="chip chip--sand space__tag">{tag}</span>
          <button
            type="button"
            className="space__menu-button"
            aria-expanded={open}
            aria-controls="space-nav"
            onClick={() => setOpen((value) => !value)}
          >
            <MenuIcon />
            <span>Menu</span>
          </button>
        </div>
        <nav
          id="space-nav"
          className={open ? "space__nav space__nav--open" : "space__nav"}
          aria-label={tag}
        >
          <ul>
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  className={({ isActive }) =>
                    isActive || link.match?.(location.pathname)
                      ? "space__link active"
                      : "space__link"
                  }
                  aria-current={link.match?.(location.pathname) ? "page" : undefined}
                  to={link.to}
                  end={link.end}
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="space__account">
            {user && (
              <p className="space__user">
                <span className="space__avatar" aria-hidden="true">
                  {`${user.first_name?.[0] ?? ""}${user.last_name?.[0] ?? ""}`.toUpperCase()}
                </span>
                <span>
                  {user.first_name} {user.last_name}
                </span>
              </p>
            )}
            <Link className="space__link space__link--muted" to="/evenements">
              Voir le site public
            </Link>
            <button
              type="button"
              className="space__link space__logout"
              onClick={handleLogout}
              aria-busy={leaving || undefined}
            >
              <LogOutIcon />
              <span>Déconnexion</span>
            </button>
          </div>
        </nav>
      </aside>
      <main className="space__main">{children}</main>
    </div>
  );
}

/** En-tête de page d'un espace : titre, sous-titre et actions à droite. */
export function SpaceHeader({ title, lead, actions }) {
  return (
    <header className="space-header">
      <div>
        <h1 className="space-header__title">{title}</h1>
        {lead && <p className="space-header__lead">{lead}</p>}
      </div>
      {actions && <div className="space-header__actions">{actions}</div>}
    </header>
  );
}
