import { useEffect, useId, useRef, useState } from "react";
import logoInverse from "../../assets/logo-synapse-inverse.png";
import { getBillet } from "../../services/inscriptions";
import { CalendarIcon, MapPinIcon, XIcon } from "../icons";
import { downloadTicket, qrDataUrl, ticketDate } from "./ticketImage";
import "./TicketDialog.css";

const FOCUSABLE =
  "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

/** Billet affiché : bandeau de l'événement, participant, QR code. */
function Ticket({ billet, qr }) {
  const { day, hour } = ticketDate(billet.evenement.date_debut);
  const p = billet.participant;
  return (
    <article className="ticket" aria-label={`Billet ${billet.numero}`}>
      <header className="ticket__head">
        <div className="ticket__brand">
          <img src={logoInverse} alt="Synapse" className="ticket__logo" />
          <span className="ticket__number">{billet.numero}</span>
        </div>
        <p className="ticket__kicker">Billet d'entrée</p>
        <h3 className="ticket__title">{billet.evenement.titre}</h3>
        <p className="ticket__meta">
          <CalendarIcon />
          <span>{hour ? `${day} · ${hour}` : day}</span>
        </p>
        <p className="ticket__meta">
          <MapPinIcon />
          <span>{billet.evenement.lieu}</span>
        </p>
      </header>

      <div className="ticket__perforation" aria-hidden="true" />

      <div className="ticket__body">
        <div className="ticket__participant">
          <p className="ticket__label">Participant</p>
          <p className="ticket__name">
            {p.prenom} {p.nom}
          </p>
          {(p.filiere || p.niveau) && (
            <p className="ticket__detail">
              {[p.filiere, p.niveau].filter(Boolean).join(" · ")}
            </p>
          )}
          {p.code_apogee && (
            <p className="ticket__detail">Code Apogée : {p.code_apogee}</p>
          )}
          <p className="ticket__detail">{p.email}</p>
        </div>
        <div className="ticket__qr">
          {qr === "error" ? (
            <p className="ticket__hint">QR code indisponible : réessayez plus tard.</p>
          ) : qr ? (
            <img
              src={qr}
              alt={`QR code du billet ${billet.numero}, à présenter à l'entrée`}
            />
          ) : (
            <span className="skeleton ticket__qr-skeleton" />
          )}
        </div>
        <p className="ticket__hint">Présentez ce QR code à l'entrée de l'événement.</p>
      </div>
    </article>
  );
}

/**
 * Boîte « Mon billet » d'une inscription confirmée : charge le billet,
 * affiche le QR code et propose le téléchargement en PNG. Focus piégé,
 * Échap ferme (comme ConfirmDialog).
 */
export default function TicketDialog({ inscriptionId, onClose }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const [state, setState] = useState({ status: "loading" });
  const [qr, setQr] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getBillet(inscriptionId, { signal: controller.signal })
      .then((billet) => {
        setState({ status: "ready", billet });
        // Le billet reste lisible même si le QR code n'a pas pu être généré.
        qrDataUrl(billet.qr_contenu)
          .then(setQr)
          .catch(() => setQr("error"));
      })
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ status: "error" });
      });
    return () => controller.abort();
  }, [inscriptionId]);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function handleDownload() {
    if (downloading || state.status !== "ready") return;
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadTicket(state.billet);
    } catch {
      setDownloadError("Le billet n'a pas pu être téléchargé. Réessayez.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="ticket-dialog__backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="ticket-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ticket-dialog__head">
          <h2 id={titleId} className="ticket-dialog__title">
            Mon billet
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="ticket-dialog__close"
            aria-label="Fermer"
            onClick={onClose}
          >
            <XIcon />
          </button>
        </div>

        {state.status === "loading" && (
          <div className="skeleton ticket-dialog__skeleton" role="status">
            Chargement du billet…
          </div>
        )}
        {state.status === "error" && (
          <p className="ticket-dialog__error" role="alert">
            Impossible de charger le billet. Réessayez plus tard.
          </p>
        )}
        {state.status === "ready" && (
          <>
            <Ticket billet={state.billet} qr={qr} />
            {downloadError && (
              <p className="ticket-dialog__error" role="alert">
                {downloadError}
              </p>
            )}
            <button
              type="button"
              className="ticket-dialog__download"
              onClick={handleDownload}
              aria-busy={downloading || undefined}
            >
              {downloading ? "Préparation…" : "Télécharger le billet (PNG)"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
