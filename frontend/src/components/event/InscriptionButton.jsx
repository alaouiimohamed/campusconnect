import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { loginPathFor } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import { getMesInscriptions, inscrire } from "../../services/inscriptions";
import { CheckIcon } from "../icons";
import { isComplet } from "./capacity";
import "./InscriptionButton.css";

/** Statuts d'événement ouverts aux inscriptions (COMPLET : liste d'attente). */
const STATUTS_OUVERTS = ["PUBLIE", "COMPLET"];
/** Inscriptions en cours ; une inscription ANNULEE peut être réactivée. */
const INSCRIPTIONS_ACTIVES = ["CONFIRMEE", "LISTE_ATTENTE"];

const MESSAGES = {
  notStudent: "Les inscriptions aux événements sont réservées aux étudiants.",
  closed: "Les inscriptions sont fermées pour cet événement.",
  checkFailed: "Impossible de vérifier votre inscription.",
  confirmed: "Votre inscription est confirmée.",
  sessionExpired: "Votre session a expiré. Connectez-vous pour vous inscrire.",
  forbidden: "Seuls les étudiants peuvent s'inscrire à un événement.",
  notFound: "Événement introuvable.",
  refused: "L'inscription n'a pas pu être enregistrée.",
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

/** Message d'une inscription refusée : celui de l'API pour 400, 403 et 404. */
function errorMessage(error) {
  const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
  if (error?.status === 400) return detail || MESSAGES.refused;
  if (error?.status === 401) return MESSAGES.sessionExpired;
  if (error?.status === 403) return detail || MESSAGES.forbidden;
  if (error?.status === 404) return detail || MESSAGES.notFound;
  if (error?.isNetworkError) return MESSAGES.network;
  return MESSAGES.server;
}

function inscriptionsOuvertes({ statut, date_debut }, now = new Date()) {
  const debut = new Date(date_debut);
  return STATUTS_OUVERTS.includes(statut) && !(debut <= now);
}

/**
 * Bouton d'inscription à un événement (US09), pour la page de détail (US05).
 *
 * - Visiteur : « Se connecter pour s'inscrire » → /connexion, puis retour ici.
 * - Rôle autre qu'ETUDIANT : court message, sans bouton.
 * - Étudiant : l'inscription existante vient de GET /api/inscriptions/mes/ ;
 *   « Inscrit » ou « En liste d'attente, position N » sans bouton, sinon
 *   « S'inscrire » (places disponibles) ou « Rejoindre la liste d'attente »
 *   (complet). Inscriptions fermées (événement commencé, en cours,
 *   terminé) : message, sans bouton.
 * - Après la réponse 201 : message de confirmation selon le statut, et
 *   `onRegistered(reponse)` pour mettre à jour les places restantes.
 * - Erreurs (400, 401, 403, 404, réseau) : « Erreur : … », avec le message
 *   de l'API quand il existe.
 *
 * `evenement` : { id, statut, date_debut, places_restantes } (réponse de
 * GET /api/evenements/<id>/). Passer `key={evenement.id}` pour repartir
 * d'un état neuf en changeant d'événement. L'annulation est l'US10.
 */
export default function InscriptionButton({ evenement, onRegistered }) {
  const { status, user } = useAuth();
  const location = useLocation();
  const isStudent = status === "authenticated" && user?.role === "ETUDIANT";
  const userId = user?.id;

  // Inscriptions de l'étudiant : la réponse garde la clé de sa requête.
  const [attempt, setAttempt] = useState(0);
  const mesKey = isStudent ? JSON.stringify([userId, attempt]) : null;
  const [mes, setMes] = useState({ key: null, data: null, error: null });

  const [created, setCreated] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: success | error, text }
  const successRef = useRef(null);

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

  // Le bouton disparaît après l'inscription : le focus passe au message.
  useEffect(() => {
    if (feedback?.type === "success") successRef.current?.focus();
  }, [feedback]);

  async function handleClick() {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const reponse = await inscrire(evenement.id);
      setCreated(reponse);
      setFeedback({
        type: "success",
        text:
          reponse?.statut === "LISTE_ATTENTE"
            ? waitlistMessage(reponse.position_liste_attente)
            : MESSAGES.confirmed,
      });
      onRegistered?.(reponse);
    } catch (error) {
      setFeedback({ type: "error", text: errorMessage(error) });
      // Déjà inscrit, ou inscriptions fermées entre-temps : l'état est relu.
      if (error?.status === 400) setAttempt((value) => value + 1);
    } finally {
      setSubmitting(false);
    }
  }

  const found = mes.data?.find(
    (inscription) =>
      inscription.evenement?.id === evenement.id &&
      INSCRIPTIONS_ACTIVES.includes(inscription.statut),
  );
  const inscription = created ?? found;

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
  } else if (!created && mes.key !== mesKey) {
    content = (
      <p className="inscription__muted" role="status">
        Vérification de votre inscription…
      </p>
    );
  } else if (!created && mes.error) {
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
  } else if (inscription?.statut === "CONFIRMEE") {
    content = (
      <p className="inscription__state">
        Inscrit <CheckIcon />
      </p>
    );
  } else if (inscription?.statut === "LISTE_ATTENTE") {
    content = (
      <p className="inscription__state">
        {waitlistLabel(inscription.position_liste_attente)}
      </p>
    );
  } else if (!inscriptionsOuvertes(evenement)) {
    content = <p className="inscription__muted">{MESSAGES.closed}</p>;
  } else {
    content = (
      <button
        type="button"
        className="inscription__button"
        onClick={handleClick}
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
          ref={successRef}
          className="inscription__success"
          role="status"
          tabIndex={-1}
        >
          <CheckIcon />
          <span>{feedback.text}</span>
        </p>
      )}
      {feedback?.type === "error" && (
        <p className="inscription__alert" role="alert">
          Erreur : {feedback.text}
        </p>
      )}
    </div>
  );
}
