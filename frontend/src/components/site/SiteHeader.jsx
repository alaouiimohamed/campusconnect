import { Link, NavLink } from "react-router";
import logoSynapse from "../../assets/logo-synapse.png";
import { homePathFor } from "../../auth/roles";
import { useAuth } from "../../auth/useAuth";
import { UserIcon, UserPlusIcon } from "../icons";
import "./SiteHeader.css";

/**
 * Barre du site public (maquette Synapse) : logo, navigation, puis
 * « Login » et « Sign Up » qui ouvrent le choix de l'espace
 * (organisateur ou visiteur). Un utilisateur connecté voit « Mon espace ».
 */
export default function SiteHeader() {
  const { status, user } = useAuth();

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="site-header__brand">
          <img
            className="site-header__logo"
            src={logoSynapse}
            alt="Synapse – accueil"
          />
        </Link>

        <nav className="site-header__nav" aria-label="Navigation principale">
          <NavLink to="/" end className="site-header__nav-link">
            Accueil
          </NavLink>
          <a href="/#evenements" className="site-header__nav-link">
            Événements
          </a>
        </nav>

        <div className="site-header__actions">
          {status === "authenticated" ? (
            <Link
              to={homePathFor(user)}
              className="site-header__button site-header__button--solid"
            >
              <UserIcon />
              <span>Mon espace</span>
            </Link>
          ) : (
            <>
              <Link
                to="/connexion/choix"
                className="site-header__button site-header__button--outline"
              >
                <UserIcon />
                <span>Login</span>
              </Link>
              <Link
                to="/inscription/choix"
                className="site-header__button site-header__button--solid"
              >
                <UserPlusIcon />
                <span>Sign Up</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
