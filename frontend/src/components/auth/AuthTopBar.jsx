import { Link } from "react-router";
import "./AuthTopBar.css";

const QUESTIONS = {
  etudiant: {
    question: "Vous organisez des événements ?",
    label: "Accéder à l'espace organisateur",
  },
  organisateur: {
    question: "Vous êtes étudiant ?",
    label: "Accéder à l'espace étudiant",
  },
};

// Page de l'autre espace, selon la page courante (inscription ou connexion).
const OTHER_SPACE = {
  inscription: { etudiant: "/organisateur/inscription", organisateur: "/inscription" },
  connexion: { etudiant: "/organisateur/connexion", organisateur: "/connexion" },
};

/**
 * Barre au-dessus de la carte d'inscription : retour aux événements à gauche,
 * lien vers l'autre espace à droite.
 * `space` : "etudiant" (par défaut) ou "organisateur".
 * `mode` : "inscription" (par défaut) ou "connexion" ; le lien mène à la
 * même page dans l'autre espace.
 * `navLabel` : nom accessible de la barre (la page Connexion a le sien).
 */
export default function AuthTopBar({
  space = "etudiant",
  mode = "inscription",
  navLabel = "Navigation de l'inscription",
}) {
  const { question, label } = QUESTIONS[space];
  const to = OTHER_SPACE[mode][space];

  return (
    <nav className="auth-topbar" aria-label={navLabel}>
      <Link to="/evenements" className="auth-topbar__link">
        <span aria-hidden="true">←</span> Retour aux événements
      </Link>
      <p className="auth-topbar__switch">
        <span>{question}</span>{" "}
        <Link to={to} className="auth-topbar__link">
          {label}
        </Link>
      </p>
    </nav>
  );
}
