import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { loginPathFor } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import {
  annulerInscription,
  getMesInscriptions,
  inscrire,
} from "../../services/inscriptions";
import ConfirmDialog from "../dialog/ConfirmDialog";
import { CheckIcon } from "../icons";
import { isComplet } from "./capacity";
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
  network:
    "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
  server: "Une erreur inattendue est survenue. Réessayez plus tard.",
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
 * Bouton d'inscription à un événement (US09) et d'annulation (US10), pour
 * la page de détail (US05).
 *
 * - Visiteur : « Se connecter pour s'inscrire » → /connexion, puis retour ici.
 * - Rôle autre qu'ETUDIANT : court message, sans bouton.
 * - Étudiant non inscrit : « S'inscrire » (places disponibles) ou « Rejoindre
 *   la liste d'attente » (complet) ; inscriptions fermées (événement
 *   commencé, en cours, terminé) : message, sans bouton.
 * - Étudiant inscrit (état lu dans GET /api/inscriptions/mes/) : « Inscrit »
 *   ou « En liste d'attente, position N », et « Annuler mon inscription » ou
 *   « Quitter la liste d'attente », après confirmation dans une boîte de
 *   dialogue ; événement commencé : message, sans bouton d'annulation.
 * - Après la réponse de l'API : message de confirmation (focus dessus), et
 *   `onRegistered(reponse)` (201) ou `onCancelled(reponse)` (200) pour
 *   mettre à jour les places restantes.
 * - Erreurs (400, 401, 403, 404, réseau) : « Erreur : … », avec le message
 *   de l'API quand il existe ; après un 400 ou un 404, l'état est relu.
 *
 * `evenement` : { id, statut, date_debut, places_restantes } (réponse de
 * GET /api/evenements/<id>/). Passer `key={evenement.id}` pour repartir
 * d'un état neuf en changeant d'événement.
 */
export default function InscriptionButton({ evenement, onRegistered, onCancelled }) {
  const { status, user } = useAuth();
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
      setFeedback({ type: "error", text: errorMessage(error) });
      // Déjà inscrit, ou inscriptions fermées entre-temps : l'état est relu.
      if (error?.status === 400) reload();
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

  let content;
  if (status === "loading") {
    content = (
      <p className="inscription__muted" role="status">
        Chargement de votre session…
      </p>
    );
  } else if (status !== "authenticated") {
    content = (
      <Link
        className="inscription__button"
        to={loginPathFor(`${location.pathname}${location.search}`)}
      >
        Se connecter pour s'inscrire
      </Link>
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
  } else if (inscription && INSCRIPTIONS_ACTIVES.includes(inscription.statut)) {
    const fermee = annulationFermee(evenement);
    content = (
      <>
        <p className="inscription__state">
          {enAttente ? (
            waitlistLabel(inscription.position_liste_attente)
          ) : (
            <>
              Inscrit <CheckIcon />
            </>
          )}
        </p>
        {fermee ? (
          <p className="inscription__muted">{fermee}</p>
        ) : (
          <button
            ref={cancelButtonRef}
            type="button"
            className="inscription__button inscription__button--secondary"
            onClick={openConfirmation}
            aria-haspopup="dialog"
          >
            {enAttente ? "Quitter la liste d'attente" : "Annuler mon inscription"}
          </button>
        )}
      </>
    );
  } else if (!inscriptionsOuvertes(evenement)) {
    content = <p className="inscription__muted">{MESSAGES.closed}</p>;
  } else {
    content = (
      <button
        type="button"
        className="inscription__button"
        onClick={handleRegister}
        disabled={submitting}
        aria-busy={submitting || undefined}
      >
        {submitting && "Inscription en cours…"}
        {!submitting &&
          (isComplet(evenement) ? "Rejoindre la liste d'attente" : "S'inscrire")}
      </button>
    );
  }

  return (
    <div className="inscription">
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
    </div>
  );
}
