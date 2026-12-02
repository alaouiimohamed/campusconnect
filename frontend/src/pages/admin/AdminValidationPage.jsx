import { useEffect, useRef, useState } from "react";
import ConfirmDialog from "../../components/dialog/ConfirmDialog";
import EventImage from "../../components/event/EventImage";
import {
  formatEventDate,
  formatEventPrice,
  hourRange,
} from "../../components/event/eventFormat";
import { CheckIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getEvenementsEnAttente, validerEvenement } from "../../services/espaces";
import { useLoader } from "../organisateur/helpers";
import { LoadError } from "../organisateur/shared";
import "../organisateur/OrganizerPages.css";

const load = (signal) => getEvenementsEnAttente({ signal });

function organisateurNom(organisateur) {
  if (!organisateur) return "";
  return (
    organisateur.organisation ||
    `${organisateur.first_name ?? ""} ${organisateur.last_name ?? ""}`.trim()
  );
}

/**
 * Validation des événements (US14) : /admin/validation.
 * Chaque événement en attente peut être publié, ou renvoyé en brouillon
 * avec un motif que l'organisateur verra dans « Mes événements ».
 */
export default function AdminValidationPage() {
  const events = useLoader(load);
  const [decision, setDecision] = useState(null); // { evenement, type }
  const [motif, setMotif] = useState("");
  const [motifError, setMotifError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const messageRef = useRef(null);

  useEffect(() => {
    document.title = "Validation des événements · Synapse";
  }, []);

  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  function open(evenement, type) {
    setDecision({ evenement, type });
    setMotif("");
    setMotifError("");
  }

  async function confirm() {
    if (busy) return;
    const { evenement, type } = decision;
    if (type === "refuser" && !motif.trim()) {
      setMotifError("Le motif de refus est obligatoire.");
      return;
    }
    setBusy(true);
    try {
      await validerEvenement(
        evenement.id,
        type === "valider"
          ? { decision: "valider" }
          : { decision: "refuser", motif_refus: motif.trim() },
      );
      setMessage({
        type: "success",
        text:
          type === "valider"
            ? `« ${evenement.titre} » est publié : les étudiants peuvent s'y inscrire.`
            : `« ${evenement.titre} » a été renvoyé à son organisateur avec votre motif.`,
      });
      setDecision(null);
      events.reload();
    } catch (error) {
      const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
      const motifApi = error?.data?.motif_refus;
      if (motifApi) {
        setMotifError([motifApi].flat().join(" "));
      } else {
        setMessage({
          type: "error",
          text: detail || "La décision n'a pas pu être enregistrée.",
        });
        setDecision(null);
        events.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  const list = Array.isArray(events.data) ? events.data : [];

  return (
    <SpaceLayout space="admin">
      <SpaceHeader
        title="Validation des événements"
        lead="Vérifiez chaque événement avant sa publication sur la plateforme."
      />

      {message && (
        <p
          ref={messageRef}
          tabIndex={-1}
          className={message.type === "success" ? "success-box" : "alert-box"}
          role={message.type === "success" ? "status" : "alert"}
        >
          {message.type === "success" && <CheckIcon />}
          <span>
            {message.type === "error" && "Erreur : "}
            {message.text}
          </span>
        </p>
      )}

      {events.loading && <div className="skeleton org-skeleton" role="status" />}
      {events.error && (
        <LoadError
          text="impossible de charger les événements."
          onRetry={events.reload}
        />
      )}
      {!events.loading && !events.error && list.length === 0 && (
        <p className="panel muted">Aucun événement en attente de validation.</p>
      )}

      <ul className="event-rows">
        {list.map((evenement) => (
          <li key={evenement.id} className="panel validation-card">
            <EventImage src={evenement.image_url} className="validation-card__img" />
            <div className="validation-card__body">
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                {evenement.categories?.map((c) => (
                  <span key={c.id} className="chip chip--sand">
                    {c.nom}
                  </span>
                ))}
                {evenement.is_paid && (
                  <span className="chip chip--sand">
                    Payant · {formatEventPrice(evenement.prix)}
                  </span>
                )}
              </div>
              <h2 className="event-row__title">{evenement.titre}</h2>
              <p className="muted">
                {formatEventDate(evenement.date_debut).day} ·{" "}
                {hourRange(evenement.date_debut, evenement.date_fin)} · {evenement.lieu}
                {Number.isInteger(evenement.capacite) &&
                  ` · ${evenement.capacite} places`}
              </p>
              <p>
                Organisateur :{" "}
                <strong>{organisateurNom(evenement.organisateur)}</strong>
              </p>
              <p className="validation-card__desc">{evenement.description}</p>
              <div className="validation-card__actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => open(evenement, "valider")}
                  aria-haspopup="dialog"
                >
                  Valider et publier
                  <span className="visually-hidden"> : {evenement.titre}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={() => open(evenement, "refuser")}
                  aria-haspopup="dialog"
                >
                  Refuser
                  <span className="visually-hidden"> : {evenement.titre}</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {decision && (
        <ConfirmDialog
          title={
            decision.type === "valider"
              ? "Publier cet événement ?"
              : "Refuser cet événement ?"
          }
          confirmLabel={
            decision.type === "valider" ? "Oui, publier" : "Refuser l'événement"
          }
          cancelLabel="Annuler"
          busy={busy}
          busyLabel="Enregistrement…"
          onConfirm={confirm}
          onCancel={() => setDecision(null)}
        >
          {decision.type === "valider" ? (
            <p>
              « {decision.evenement.titre} » sera visible par tous et ouvert aux
              inscriptions.
            </p>
          ) : (
            <>
              <p>
                L'événement repassera en brouillon. Expliquez à l'organisateur ce qu'il
                doit corriger.
              </p>
              <label htmlFor="motif-refus" style={{ fontWeight: 600 }}>
                Motif du refus *
              </label>
              <textarea
                id="motif-refus"
                className="admin-textarea"
                value={motif}
                onChange={(event) => {
                  setMotif(event.target.value);
                  setMotifError("");
                }}
                aria-invalid={Boolean(motifError) || undefined}
                aria-describedby={motifError ? "motif-erreur" : undefined}
              />
              {motifError && (
                <p id="motif-erreur" className="alert-box" role="alert">
                  Erreur : {motifError}
                </p>
              )}
            </>
          )}
        </ConfirmDialog>
      )}
    </SpaceLayout>
  );
}
