import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/useAuth";
import { CheckIcon, LogOutIcon } from "../components/icons";
import "./SpacePage.css";

/** Message affiché après la création d'un événement (US07), selon son statut. */
const EVENT_CREATED_MESSAGES = {
  BROUILLON: "Votre brouillon a été enregistré.",
  EN_ATTENTE:
    "Votre événement a été soumis pour validation. L'administrateur le vérifiera avant sa publication.",
};

/**
 * Page provisoire des espaces connectés (US02) : /accueil (étudiant) et
 * /organisateur. Sera remplacée par les vraies pages d'accueil.
 *
 * `canCreateEvent` affiche le bouton « Créer un événement » (US07).
 * L'état de navigation { eventCreated: statut } affiche un message de succès,
 * lu une seule fois puis retiré de l'historique (comme sur la page Connexion).
 */
export default function SpacePage({ title, canCreateEvent = false }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const [eventCreated] = useState(
    () => EVENT_CREATED_MESSAGES[location.state?.eventCreated] ?? "",
  );

  useEffect(() => {
    document.title = `${title} · Synapse`;
  }, [title]);

  useEffect(() => {
    if (location.state?.eventCreated) {
      const { pathname, search, hash } = location;
      navigate({ pathname, search, hash }, { replace: true, state: null });
    }
  }, [location, navigate]);

  async function handleLogout() {
    setLeaving(true);
    await logout();
    navigate("/connexion", { replace: true });
  }

  return (
    <main className="space-page">
      {eventCreated && (
        <p className="space-page__banner" role="status">
          <CheckIcon />
          <span>{eventCreated}</span>
        </p>
      )}
      <h1 className="space-page__title">Bonjour {user.first_name}</h1>
      <div className="space-page__actions">
        {canCreateEvent && (
          <Link className="space-page__button" to="/organisateur/evenements/nouveau">
            Créer un événement
          </Link>
        )}
        <button
          type="button"
          className="space-page__logout"
          onClick={handleLogout}
          disabled={leaving}
          aria-busy={leaving || undefined}
        >
          <LogOutIcon />
          <span>Déconnexion</span>
        </button>
      </div>
    </main>
  );
}
