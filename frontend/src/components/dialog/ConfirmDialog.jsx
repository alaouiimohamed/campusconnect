import { useEffect, useId, useRef } from "react";
import "./ConfirmDialog.css";

const FOCUSABLE =
  "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

/**
 * Boîte de dialogue de confirmation accessible (US10), à la place de
 * window.confirm :
 * - role="dialog" et aria-modal, titre et description reliés ;
 * - à l'ouverture, le focus va sur le bouton qui ne change rien
 *   (`cancelLabel`) ; Tab reste dans la boîte ; Échap la ferme ;
 * - pendant l'envoi (`busy`), le bouton de confirmation affiche `busyLabel`
 *   et ignore les clics, sans être désactivé (le focus n'est pas perdu) ;
 *   Échap et le bouton d'abandon sont alors inactifs.
 *
 * Le parent l'affiche ou la retire, et remet le focus où il convient en
 * la fermant (par exemple sur le bouton qui l'a ouverte).
 */
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  busy = false,
  busyLabel,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    if (focusable.length === 0) return;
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

  return (
    <div className="confirm-dialog__backdrop">
      <div
        ref={dialogRef}
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="confirm-dialog__title">
          {title}
        </h2>
        <div id={descriptionId} className="confirm-dialog__body">
          {children}
        </div>
        <div className="confirm-dialog__actions">
          <button
            ref={cancelRef}
            type="button"
            className="confirm-dialog__button confirm-dialog__button--secondary"
            onClick={() => {
              if (!busy) onCancel();
            }}
            aria-disabled={busy || undefined}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="confirm-dialog__button confirm-dialog__button--danger"
            onClick={() => {
              if (!busy) onConfirm();
            }}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
