import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { loginPathFor, withReturn } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import {
  annulerInscription,
  getMesInscriptions,
  inscrire,
} from "../../services/inscriptions";
import { creerSessionCheckout, redirigerVersCheckout } from "../../services/paiements";
import BrandPreloader from "../layout/BrandPreloader";
import useMinimumLoadingDuration from "../layout/useMinimumLoadingDuration";
import ConfirmDialog from "../dialog/ConfirmDialog";
import { CheckIcon, ClockIcon, InfoIcon, TicketIcon, CalendarIcon } from "../icons";
import { downloadIcs } from "./calendar";
import { filledRatio, isComplet } from "./capacity";
import { formatEventPrice, shortDate } from "./eventFormat";
import FavoriteButton from "./FavoriteButton";
import SeatsGauge from "./SeatsGauge";
import "./InscriptionButton.css";

/** Statuts d'événement ouverts aux inscriptions (COMPLET : liste d'attente). */
const STATUTS_OUVERTS = ["PUBLIE", "COMPLET"];
/** Statuts d'événement où une inscription ne peut plus être annulée (US10). */
const STATUTS_SANS_ANNULATION = ["EN_COURS", "TERMINE", "ANNULE"];
/** Inscriptions en cours ; une inscription ANNULEE peut être réactivée. */
const INSCRIPTIONS_ACTIVES = ["CONFIRMEE", "LISTE_ATTENTE"];

const MESSAGES = {
  notStudent: "Les inscriptions aux événements sont réservées aux étudiants.",
  closed: "Les inscriptions sont fermées pour cet événement.",
  checkFailed: "Impossible de vérifier votre inscription.",
  confirmed: "Votre inscription est confirmée.",
  cancelled: "Votre inscription a été annulée.",
  cancelStarted:
    "L'événement a commencé : votre inscription ne peut plus être annulée.",
  cancelEventCancelled: "Cet événement a été annulé.",
  sessionExpired: "Votre session a expiré. Connectez-vous pour vous inscrire.",
  forbidden: "Seuls les étudiants peuvent s'inscrire à un événement.",
  notFound: "Événement introuvable.",
  refused: "L'inscription n'a pas pu être enregistrée.",
  cancelRefused: "L'annulation n'a pas pu être enregistrée.",
  paidCancellation: "Pour annuler une inscription payée, contactez l'organisateur.",
  network:
    "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
  server: "Une erreur inattendue est survenue. Réessayez plus tard.",
  cancelNote:
    "Annulation possible avant l'événement : votre place est proposée à l'étudiant suivant.",
};

function waitlistMessage(position) {
  return Number.isInteger(position)
    ? `L'événement est complet : vous êtes sur la liste d'attente, en position ${position}.`
    : "L'événement est complet : vous êtes sur la liste d'attente.";
}

function waitlistLabel(position) {
  return Number.isInteger(position)
    ? `En liste d'attente, position ${position}`
    : "En liste d'attente";
}

/**
 * Message d'une requête refusée : celui de l'API pour 400, 403 et 404.
 * `refused` : message par défaut d'un 400 sans détail.
 */
function errorMessage(error, refused = MESSAGES.refused) {
  const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
  if (error?.status === 400) return detail || refused;
  if (error?.status === 401) return MESSAGES.sessionExpired;
  if (error?.status === 403) return detail || MESSAGES.forbidden;
  if (error?.status === 404) return detail || MESSAGES.notFound;
  if (error?.isNetworkError) return MESSAGES.network;
  return MESSAGES.server;
}

/** « 18 places restantes sur 40 », « Complet · 40 / 40 places »… */
function placesText({ capacite, places_restantes, statut }) {
  const complet = statut === "COMPLET" || places_restantes === 0;
  if (!Number.isInteger(capacite)) return "Places non limitées";
  if (complet) return `Complet · ${capacite} / ${capacite} places`;
  const places = Number.isInteger(places_restantes) ? places_restantes : capacite;
  return places > 1
    ? `${places} places restantes sur ${capacite}`
    : `${places} place restante sur ${capacite}`;
}

/** Paramètre ?inscrire=1 : l'inscription reprend après la connexion. */
export const AUTO_REGISTER_PARAM = "inscrire";

function aCommence({ date_debut }, now = new Date()) {
  return new Date(date_debut) <= now;
}

function inscriptionsOuvertes(evenement) {
  return STATUTS_OUVERTS.includes(evenement.statut) && !aCommence(evenement);
}

/** Pourquoi l'annulation est fermée (US10), ou null si elle est possible. */
function annulationFermee(evenement) {
  if (evenement.statut === "ANNULE") return MESSAGES.cancelEventCancelled;
  if (STATUTS_SANS_ANNULATION.includes(evenement.statut) || aCommence(evenement))
    return MESSAGES.cancelStarted;
  return null;
}

/**
 * Carte d'inscription de la page d'un événement (US05, US09, US10) : places
 * restantes, jauge, puis selon le cas (maquette « Carte d'inscription ·
 * états ») :
 *
 * - Visiteur : « S'inscrire à l'événement » → /connexion, puis retour ici
 *   avec ?inscrire=1 : l'inscription reprend automatiquement
 *   (`autoRegister`), après le quiz de première connexion le cas échéant.
 * - Rôle autre qu'ETUDIANT : court message, sans bouton.
 * - Étudiant non inscrit : « S'inscrire à l'événement » (places disponibles)
 *   ou « Rejoindre la liste d'attente » (complet), et « Ajouter aux
 *   favoris » ; inscriptions fermées (événement commencé, en cours,
 *   terminé) : message, sans bouton.
 * - Étudiant inscrit (état lu dans GET /api/inscriptions/mes/) : « Vous êtes
 *   inscrit(e) » ou « En liste d'attente, position N », « Ajouter au
 *   calendrier » et « Annuler mon inscription » ou
 *   « Quitter la liste d'attente », après confirmation dans une boîte de
 *   dialogue ; événement commencé : message, sans bouton d'annulation.
 * - Après la réponse de l'API : message de confirmation (focus dessus), et
 *   `onRegistered(reponse)` (201) ou `onCancelled(reponse)` (200) pour
 *   mettre à jour les places restantes.
 * - Erreurs (400, 401, 403, 404, réseau) : « Erreur : … », avec le message
 *   de l'API quand il existe ; après un 400 ou un 404, l'état est relu.
 *
 * `evenement` : réponse de GET /api/evenements/<id>/. Passer
 * `key={evenement.id}` pour repartir d'un état neuf en changeant
 * d'événement. `autoRegister` : inscrire dès que possible (une seule fois),
 * puis `onAutoRegisterDone()`.
 */
export default function InscriptionButton({
  evenement,
  onRegistered,
  onCancelled,
  autoRegister = false,
  onAutoRegisterDone,
}) {
  const { status, user } = useAuth();
  const showSessionPreloader = useMinimumLoadingDuration(status === "loading");
  const location = useLocation();
  const isStudent = status === "authenticated" && user?.role === "ETUDIANT";
  const userId = user?.id;

  // Inscriptions de l'étudiant : la réponse garde la clé de sa requête.
  const [attempt, setAttempt] = useState(0);
  const mesKey = isStudent ? JSON.stringify([userId, attempt]) : null;
  const [mes, setMes] = useState({ key: null, data: null, error: null });

  // Résultat de la dernière action ({ inscription }) : prime sur la liste
  // lue au chargement ; inscription null après une annulation.
  const [local, setLocal] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // { type: success | error, text, focus }
  const [feedback, setFeedback] = useState(null);
  const feedbackRef = useRef(null);
  const cancelButtonRef = useRef(null);

  useEffect(() => {
    if (!isStudent) return undefined;
    const key = JSON.stringify([userId, attempt]);
    const controller = new AbortController();
    getMesInscriptions({ signal: controller.signal })
      .then((data) =>
        setMes({ key, data: Array.isArray(data) ? data : [], error: null }),
      )
      .catch((error) => {
        if (error?.name !== "AbortError") setMes({ key, data: null, error });
      });
    return () => controller.abort();
  }, [isStudent, userId, attempt]);

  // Le bouton cliqué a disparu (inscription, annulation) : le focus passe
  // au message.
  useEffect(() => {
    if (feedback?.focus) feedbackRef.current?.focus();
  }, [feedback]);

  /** Relit l'état depuis GET /api/inscriptions/mes/ (il a changé entre-temps). */
  function reload() {
    setLocal(null);
    setAttempt((value) => value + 1);
  }

  async function handleRegister() {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (evenement.is_paid) {
        const session = await creerSessionCheckout(evenement.id);
        redirigerVersCheckout(session.checkout_url);
        return;
      }
      const reponse = await inscrire(evenement.id);
      setLocal({ inscription: reponse });
      setFeedback({
        type: "success",
        focus: true,
        text:
          reponse?.statut === "LISTE_ATTENTE"
            ? waitlistMessage(reponse.position_liste_attente)
            : MESSAGES.confirmed,
      });
      onRegistered?.(reponse);
    } catch (error) {
      setFeedback({
        type: "error",
        text: (evenement.is_paid && error?.data?.detail) || errorMessage(error),
      });
      // Déjà inscrit, ou inscriptions fermées entre-temps : l'état est relu.
      if (error?.status === 400 || error?.status === 409) reload();
    } finally {
      setSubmitting(false);
    }
  }

  function openConfirmation() {
    setFeedback(null);
    setConfirming(true);
  }

  function closeConfirmation() {
    setConfirming(false);
    // Annulation abandonnée : retour sur le bouton qui a ouvert la boîte.
    cancelButtonRef.current?.focus();
  }

  async function handleCancel() {
    if (cancelling) return;
    setCancelling(true);
    try {
      const reponse = await annulerInscription(evenement.id);
      setLocal({ inscription: null });
      setFeedback({ type: "success", focus: true, text: MESSAGES.cancelled });
      onCancelled?.(reponse);
    } catch (error) {
      setFeedback({
        type: "error",
        focus: true,
        text: errorMessage(error, MESSAGES.cancelRefused),
      });
      // Déjà annulée ou événement commencé entre-temps : l'état est relu.
      if (error?.status === 400 || error?.status === 404) reload();
    } finally {
      setCancelling(false);
      setConfirming(false);
    }
  }

  const found = mes.data?.find(
    (inscription) =>
      inscription.evenement?.id === evenement.id &&
      INSCRIPTIONS_ACTIVES.includes(inscription.statut),
  );
  const inscription = local ? local.inscription : found;
  const enAttente = inscription?.statut === "LISTE_ATTENTE";

  // Retour de la connexion avec ?inscrire=1 : l'inscription reprend dès que
  // l'état est connu, si l'étudiant n'est pas déjà inscrit.
  const autoState = !autoRegister
    ? null
    : status === "loading" || (isStudent && !local && mes.key !== mesKey)
      ? "wait"
      : isStudent &&
          !local &&
          !mes.error &&
          !inscription &&
          inscriptionsOuvertes(evenement) &&
          (!evenement.is_paid || !isComplet(evenement))
        ? "register"
        : "skip";
  const autoHandled = useRef(false);
  useEffect(() => {
    if (!autoState || autoState === "wait" || autoHandled.current) return;
    autoHandled.current = true;
    // L'inscription (asynchrone) démarre hors du rendu de l'effet.
    if (autoState === "register") Promise.resolve().then(handleRegister);
    onAutoRegisterDone?.();
    // handleRegister lit l'état courant : un seul déclenchement voulu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoState]);

  const here = `${location.pathname}`;
  const loginTarget = loginPathFor(`${here}?${AUTO_REGISTER_PARAM}=1`);
  const registerTarget = withReturn("/inscription", `${here}?${AUTO_REGISTER_PARAM}=1`);
  const complet = isComplet(evenement);
  const registered = Boolean(
    inscription && INSCRIPTIONS_ACTIVES.includes(inscription.statut),
  );
  let note = null;

  let content;
  if (showSessionPreloader) {
    content = (
      <BrandPreloader
        className="brand-preloader--inline"
        label="Chargement de votre session…"
      />
    );
  } else if (status !== "authenticated") {
    content = (
      <>
        <Link className="inscription__button" to={loginTarget}>
          <TicketIcon />
          <span>
            {evenement.is_paid
              ? `Réserver et payer · ${formatEventPrice(evenement.prix)}`
              : "S'inscrire à l'événement"}
          </span>
        </Link>
        <p className="inscription__info">
          <InfoIcon />
          <span>
            Visiteur ?{" "}
            <Link className="inscription__link" to={loginTarget}>
              Connectez-vous
            </Link>{" "}
            pour vous inscrire, ou{" "}
            <Link className="inscription__link" to={registerTarget}>
              créez un compte
            </Link>
            .
          </span>
        </p>
      </>
    );
  } else if (!isStudent) {
    content = <p className="inscription__muted">{MESSAGES.notStudent}</p>;
  } else if (!local && mes.key !== mesKey) {
    content = (
      <p className="inscription__muted" role="status">
        Vérification de votre inscription…
      </p>
    );
  } else if (!local && mes.error) {
    content = (
      <div className="inscription__alert" role="alert">
        <p>Erreur : {MESSAGES.checkFailed}</p>
        <button
          type="button"
          className="inscription__button"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Réessayer
        </button>
      </div>
    );
  } else if (registered) {
    const fermee = annulationFermee(evenement);
    const paid = evenement.is_paid === true;
    const depuis = shortDate(inscription.date_inscription);
    content = (
      <>
        <div
          className={
            enAttente
              ? "inscription__state inscription__state--waitlist"
              : "inscription__state"
          }
        >
          {enAttente ? <ClockIcon /> : <CheckIcon />}
          <div>
            <p className="inscription__state-title">
              {enAttente
                ? waitlistLabel(inscription.position_liste_attente)
                : "Vous êtes inscrit(e)"}
            </p>
            <p className="inscription__state-detail">
              {enAttente ? "Liste d'attente" : "Confirmée"}
              {depuis && ` · inscription du ${depuis}`}
            </p>
          </div>
        </div>
        {!enAttente && !fermee && (
          <button
            type="button"
            className="inscription__button inscription__button--outline"
            onClick={() => downloadIcs(evenement)}
          >
            <CalendarIcon />
            <span>Ajouter au calendrier</span>
          </button>
        )}
        {fermee || paid ? (
          <p className="inscription__muted">{fermee || MESSAGES.paidCancellation}</p>
        ) : (
          <button
            ref={cancelButtonRef}
            type="button"
            className="inscription__button inscription__button--danger"
            onClick={openConfirmation}
            aria-haspopup="dialog"
          >
            {enAttente ? "Quitter la liste d'attente" : "Annuler mon inscription"}
          </button>
        )}
      </>
    );
    if (!fermee && !paid) note = MESSAGES.cancelNote;
  } else if (complet && evenement.is_paid) {
    content = (
      <p className="inscription__muted">
        Il n'y a plus de places disponibles pour cet événement payant.
      </p>
    );
  } else if (!inscriptionsOuvertes(evenement)) {
    content = <p className="inscription__muted">{MESSAGES.closed}</p>;
  } else {
    content = (
      <>
        <button
          type="button"
          className={
            complet
              ? "inscription__button inscription__button--dark"
              : "inscription__button"
          }
          onClick={handleRegister}
          disabled={submitting}
          aria-busy={submitting || undefined}
        >
          {!complet && <TicketIcon />}
          <span>
            {submitting &&
              (evenement.is_paid ? "Ouverture du paiement…" : "Inscription en cours…")}
            {!submitting &&
              (complet
                ? "Rejoindre la liste d'attente"
                : evenement.is_paid
                  ? `Réserver et payer · ${formatEventPrice(evenement.prix)}`
                  : "S'inscrire à l'événement")}
          </span>
        </button>
        {complet ? (
          <p className="inscription__info">
            <ClockIcon />
            <span>
              Si une place se libère, le premier étudiant de la liste est confirmé et
              prévenu.
            </span>
          </p>
        ) : (
          <FavoriteButton evenement={evenement} variant="full" />
        )}
      </>
    );
    if (!complet) note = MESSAGES.cancelNote;
  }

  return (
    <section className="inscription" aria-labelledby="inscription-title">
      <h2 id="inscription-title" className="inscription__title">
        {registered ? "Votre inscription" : "Inscription"}
      </h2>
      <p className="inscription__places" data-testid="places-restantes">
        {placesText(evenement)}
      </p>
      <SeatsGauge filled={filledRatio(evenement)} className="inscription__gauge" />
      {content}
      {feedback?.type === "success" && (
        <p
          ref={feedbackRef}
          className="inscription__success"
          role="status"
          tabIndex={-1}
        >
          <CheckIcon />
          <span>{feedback.text}</span>
        </p>
      )}
      {feedback?.type === "error" && (
        <p ref={feedbackRef} className="inscription__alert" role="alert" tabIndex={-1}>
          Erreur : {feedback.text}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title={
            enAttente ? "Quitter la liste d'attente ?" : "Annuler votre inscription ?"
          }
          confirmLabel={
            enAttente
              ? "Oui, quitter la liste d'attente"
              : "Oui, annuler mon inscription"
          }
          cancelLabel={
            enAttente ? "Non, rester sur la liste" : "Non, garder mon inscription"
          }
          busy={cancelling}
          busyLabel="Annulation en cours…"
          onConfirm={handleCancel}
          onCancel={closeConfirmation}
        >
          <p>
            {enAttente
              ? "Vous perdrez votre place dans la liste d'attente."
              : "Votre place sera libérée pour un autre étudiant."}{" "}
            Vous pourrez vous réinscrire tant que l'événement n'a pas commencé, selon
            les places disponibles.
          </p>
        </ConfirmDialog>
      )}
      {note && <p className="inscription__note">{note}</p>}
    </section>
  );
}
