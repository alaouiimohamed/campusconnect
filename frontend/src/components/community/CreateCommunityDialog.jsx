import { useEffect, useId, useRef, useState } from "react";
import { creerCommunaute, firstFieldErrors } from "../../services/communaute";
import FormField from "../form/FormField";
import "../dialog/ConfirmDialog.css";

const FOCUSABLE =
  "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

/**
 * Boîte « Créer une communauté » : nom (3 à 60 caractères) et description.
 * Mêmes règles d'accessibilité que ConfirmDialog (focus piégé, Échap).
 * `onCreated(communaute)` reçoit la communauté créée ; son créateur en
 * devient modérateur.
 */
export default function CreateCommunityDialog({ onCreated, onCancel }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const [nom, setNom] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!sending) onCancel();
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

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    if (nom.trim().length < 3) {
      setErrors({ nom: "Le nom doit contenir au moins 3 caractères." });
      nameRef.current?.focus();
      return;
    }
    setErrors({});
    setSending(true);
    try {
      onCreated(
        await creerCommunaute({ nom: nom.trim(), description: description.trim() }),
      );
    } catch (error) {
      const fieldErrors = firstFieldErrors(error);
      setErrors(
        Object.keys(fieldErrors).length > 0
          ? fieldErrors
          : { form: "La communauté n'a pas pu être créée. Réessayez." },
      );
      setSending(false);
    }
  }

  return (
    <div className="confirm-dialog__backdrop">
      <form
        ref={dialogRef}
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
        onSubmit={handleSubmit}
        noValidate
      >
        <h2 id={titleId} className="confirm-dialog__title">
          Créer une communauté
        </h2>
        <p className="community-muted">
          Rassemblez les étudiants autour d'un sujet, d'un club ou d'un projet. Vous en
          serez le modérateur.
        </p>
        <FormField
          id="community-name"
          label="Nom"
          ref={nameRef}
          value={nom}
          maxLength={60}
          onChange={(event) => setNom(event.target.value)}
          error={errors.nom}
          placeholder="Club photo, Révisions L2 Info…"
        />
        <FormField
          id="community-description"
          label="Description (facultatif)"
          as="textarea"
          rows={3}
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={errors.description}
        />
        {(errors.form || errors.detail) && (
          <p className="community-error" role="alert">
            {errors.form ?? errors.detail}
          </p>
        )}
        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="confirm-dialog__button confirm-dialog__button--secondary"
            onClick={() => {
              if (!sending) onCancel();
            }}
          >
            Annuler
          </button>
          <button
            type="submit"
            className="community-button community-button--primary"
            aria-busy={sending || undefined}
          >
            {sending ? "Création…" : "Créer la communauté"}
          </button>
        </div>
      </form>
    </div>
  );
}
