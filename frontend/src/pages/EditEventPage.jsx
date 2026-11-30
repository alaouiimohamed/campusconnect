import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../auth/useAuth";
import EventForm, { EventPage } from "../components/event/EventForm";
import { fromEvenement, toPayload } from "../components/event/eventValidation";
import { InfoIcon } from "../components/icons";
import { getEvenement, updateEvenement } from "../services/evenements";
import { expireSession } from "../services/session";

const TITLE = "Modifier l'événement";

const MESSAGES = {
  forbidden:
    "Vous ne pouvez pas modifier cet événement : seul son organisateur peut le faire.",
  notFound: "Cet événement est introuvable : le lien est peut-être incorrect.",
  network:
    "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
  server: "Une erreur inattendue est survenue. Réessayez plus tard.",
};

const STATUT_LIBELLES = {
  BROUILLON: "Brouillon",
  EN_ATTENTE: "En attente de validation",
  PUBLIE: "Publié",
  COMPLET: "Complet",
  EN_COURS: "En cours",
  TERMINE: "Terminé",
  ANNULE: "Annulé",
};

/** Statuts validés par l'administration : toute modification les y renvoie. */
const A_REVALIDER = ["PUBLIE", "COMPLET"];

/** Statuts qui ne peuvent plus être modifiés (l'API répond 400). */
const NON_MODIFIABLES = { EN_COURS: "en cours", TERMINE: "terminé", ANNULE: "annulé" };

const STATUT_EXPLICATIONS = {
  BROUILLON: "Visible par vous seul. Soumettez-le pour validation quand il est prêt.",
  EN_ATTENTE: "L'administrateur doit valider l'événement avant sa publication.",
};

function loadErrorMessage(error) {
  if (error?.status === 404) return MESSAGES.notFound;
  if (error?.status === 403) return MESSAGES.forbidden;
  if (error?.isNetworkError) return MESSAGES.network;
  return MESSAGES.server;
}

/** Champs dont la valeur a changé (l'API ne valide que les champs envoyés). */
function changedFields(initialValues, values) {
  const before = toPayload(initialValues);
  return Object.fromEntries(
    Object.entries(toPayload(values)).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name]),
    ),
  );
}

function StatusCard({ statut }) {
  const explication = NON_MODIFIABLES[statut]
    ? "Cet événement ne peut plus être modifié."
    : (STATUT_EXPLICATIONS[statut] ??
      "Toute modification renvoie l'événement en validation par l'administrateur.");

  return (
    <section className="event-form-page__note" aria-labelledby="event-status-title">
      <h2 id="event-status-title" className="event-status__title">
        Statut
      </h2>
      <p className="event-status__badge">{STATUT_LIBELLES[statut] ?? statut}</p>
      <p>{explication}</p>
    </section>
  );
}

/**
 * Modification d'un événement (US08), réservée à son organisateur (rôle
 * ORGANISATEUR ou PROFESSEUR). Charge l'événement, pré-remplit le formulaire
 * de l'US07 et envoie un PATCH avec les seuls champs modifiés et le statut
 * choisi (BROUILLON ou EN_ATTENTE).
 * - PUBLIE ou COMPLET : bandeau, l'événement repassera en validation, et
 *   seul « Soumettre pour validation » est proposé ;
 * - EN_COURS, TERMINE ou ANNULE : formulaire en lecture seule.
 * Un lien « Annuler » revient à /organisateur sans rien envoyer.
 * Après un succès, retour vers /organisateur avec l'état
 * { eventUpdated: statut }, qui y affiche le message de succès.
 */
export default function EditEventPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const validId = /^\d+$/.test(id ?? "");
  const [state, setState] = useState(() =>
    validId ? { status: "loading" } : { status: "error", message: MESSAGES.notFound },
  );

  useEffect(() => {
    if (!validId) return undefined;
    const controller = new AbortController();
    getEvenement(id, { signal: controller.signal })
      .then((evenement) => {
        // Un événement publié est lisible par tous : seul son organisateur
        // peut le modifier (l'API répondrait 403 au PATCH).
        if (evenement?.organisateur?.id !== user.id) {
          setState({ status: "error", message: MESSAGES.forbidden });
        } else {
          setState({ status: "ready", evenement, values: fromEvenement(evenement) });
        }
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        if (error?.status === 401) {
          // Session refusée : déconnexion, la route protégée renvoie à /connexion.
          expireSession();
          return;
        }
        setState({ status: "error", message: loadErrorMessage(error) });
      });
    return () => controller.abort();
  }, [id, validId, user.id]);

  if (state.status === "loading") {
    return (
      <EventPage title={TITLE} intro={false}>
        <p className="event-form-page__loading" role="status">
          Chargement de l'événement…
        </p>
      </EventPage>
    );
  }

  if (state.status === "error") {
    return (
      <EventPage title={TITLE} intro={false}>
        <div className="event-form-page__error" role="alert">
          <p>Erreur : {state.message}</p>
          <Link className="event-form-page__error-link" to="/organisateur">
            Retour à l'espace organisateur
          </Link>
        </div>
      </EventPage>
    );
  }

  const { evenement, values: initialValues } = state;
  const lockedLabel = NON_MODIFIABLES[evenement.statut];

  async function handleSubmit({ values, statut }) {
    const updated = await updateEvenement(id, {
      ...changedFields(initialValues, values),
      statut,
    });
    navigate("/organisateur", {
      replace: true,
      state: { eventUpdated: updated?.statut ?? statut },
    });
  }

  return (
    <EventPage title={TITLE}>
      {A_REVALIDER.includes(evenement.statut) && (
        <p className="event-form-page__notice">
          <InfoIcon />
          <span>
            Après modification, l'événement repassera en validation par
            l'administrateur.
          </span>
        </p>
      )}
      {lockedLabel && (
        <p className="event-form-page__notice">
          <InfoIcon />
          <span>
            Cet événement est {lockedLabel} : il ne peut plus être modifié. Ses
            informations sont affichées en lecture seule.
          </span>
        </p>
      )}
      <EventForm
        onSubmit={handleSubmit}
        initialValues={initialValues}
        validationOptions={{ initialDateDebut: initialValues.date_debut }}
        readOnly={Boolean(lockedLabel)}
        // Publié ou complet : toute modification repasse en validation,
        // « Enregistrer le brouillon » n'aurait pas de sens.
        allowDraft={!A_REVALIDER.includes(evenement.statut)}
        cancelTo="/organisateur"
        messages={MESSAGES}
        aside={<StatusCard statut={evenement.statut} />}
      />
    </EventPage>
  );
}
