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

/** Message affiché après la modification d'un événement (US08), selon son statut. */
const EVENT_UPDATED_MESSAGES = {
  BROUILLON: "Vos modifications ont été enregistrées. L'événement reste en brouillon.",
  EN_ATTENTE:
    "Vos modifications ont été enregistrées et l'événement a été soumis pour validation. L'administrateur le vérifiera avant sa publication.",
};

function successMessage(state) {
  if (state?.eventCreated) return EVENT_CREATED_MESSAGES[state.eventCreated] ?? "";
  if (state?.eventUpdated) return EVENT_UPDATED_MESSAGES[state.eventUpdated] ?? "";
  return "";
}

/**
 * Page provisoire des espaces connectés (US02) : /accueil (étudiant) et
 * /organisateur. Sera remplacée par les vraies pages d'accueil.
 *
 * `canCreateEvent` affiche le bouton « Créer un événement » (US07).
 * L'état de navigation { eventCreated: statut } (US07) ou
 * { eventUpdated: statut } (US08) affiche un message de succès, lu une seule
 * fois puis retiré de l'historique (comme sur la page Connexion).
 */
export default function SpacePage({ title, canCreateEvent = false }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const [eventSaved] = useState(() => successMessage(location.state));
  // Événement tout juste créé : lien vers sa modification (US08), en attendant
  // la page « Mes événements ».
  const [createdEventId] = useState(() =>
    location.state?.eventCreated ? location.state.eventId : undefined,
  );

  useEffect(() => {
    document.title = `${title} · Synapse`;
  }, [title]);

  useEffect(() => {
    if (location.state?.eventCreated || location.state?.eventUpdated) {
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
      {eventSaved && (
        <p className="space-page__banner" role="status">
          <CheckIcon />
          <span>
            {eventSaved}
            {createdEventId != null && (
              <>
                {" "}
                <Link
                  className="space-page__banner-link"
                  to={`/organisateur/evenements/${createdEventId}/modifier`}
                >
                  Modifier cet événement
                </Link>
              </>
            )}
          </span>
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
