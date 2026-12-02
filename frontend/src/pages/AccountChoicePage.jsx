import { useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { RETURN_PARAM, withReturn } from "../auth/returnPath";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  GraduationCapIcon,
  LogInIcon,
  UserPlusIcon,
} from "../components/icons";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import "./AccountChoicePage.css";

const MODES = {
  connexion: {
    documentTitle: "Se connecter · Synapse",
    icon: LogInIcon,
    title: "Se connecter",
    subtitle: "Choisissez votre espace pour vous connecter.",
    organizer: {
      label: "Se connecter en tant qu'organisateur",
      to: "/organisateur/connexion",
    },
    visitor: { label: "Se connecter en tant que visiteur", to: "/connexion" },
    switchText: "Pas encore de compte ?",
    switchLink: { label: "Créer un compte", to: "/inscription/choix" },
  },
  inscription: {
    documentTitle: "Créer un compte · Synapse",
    icon: UserPlusIcon,
    title: "Créer un compte",
    subtitle: "Choisissez le type de compte à créer.",
    organizer: {
      label: "S'inscrire en tant qu'organisateur",
      to: "/organisateur/inscription",
    },
    visitor: { label: "S'inscrire en tant que visiteur", to: "/inscription" },
    switchText: "Déjà un compte ?",
    switchLink: { label: "Se connecter", to: "/connexion/choix" },
  },
};

/**
 * Choix de l'espace après « Login » ou « Sign Up » sur la page d'accueil :
 * organisateur ou visiteur (étudiant), puis la page de connexion ou
 * d'inscription correspondante.
 * `mode` : "connexion" ou "inscription".
 */
export default function AccountChoicePage({ mode }) {
  const config = MODES[mode];
  // Page à retrouver après la connexion ou l'inscription (?retour=).
  const [searchParams] = useSearchParams();
  const returnPath = searchParams.get(RETURN_PARAM);
  const link = (to) => withReturn(to, returnPath);
  const { icon: TitleIcon } = config;

  useEffect(() => {
    document.title = config.documentTitle;
  }, [config.documentTitle]);

  return (
    <div className="choice-page">
      <SiteHeader />

      <main className="choice-page__main">
        <section className="choice-card" aria-labelledby="choice-title">
          <span className="choice-card__badge" aria-hidden="true">
            <TitleIcon />
          </span>
          <h1 id="choice-title" className="choice-card__title">
            {config.title}
          </h1>
          <p className="choice-card__subtitle">{config.subtitle}</p>

          <div className="choice-card__options">
            <Link to={link(config.organizer.to)} className="choice-option">
              <span className="choice-option__icon">
                <BriefcaseIcon />
              </span>
              <span className="choice-option__text">
                <strong>{config.organizer.label}</strong>
                <small>Créez et gérez vos événements.</small>
              </span>
              <ArrowRightIcon className="choice-option__arrow" />
            </Link>

            <Link
              to={link(config.visitor.to)}
              className="choice-option choice-option--light"
            >
              <span className="choice-option__icon">
                <GraduationCapIcon />
              </span>
              <span className="choice-option__text">
                <strong>{config.visitor.label}</strong>
                <small>Découvrez les événements et inscrivez-vous.</small>
              </span>
              <ArrowRightIcon className="choice-option__arrow" />
            </Link>
          </div>

          <p className="choice-card__switch">
            <span>{config.switchText}</span>{" "}
            <Link to={link(config.switchLink.to)} className="choice-card__link">
              {config.switchLink.label}
            </Link>
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
