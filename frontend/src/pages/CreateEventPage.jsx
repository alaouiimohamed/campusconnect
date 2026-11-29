import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import campusPhoto from "../assets/campus-fpk.jpg";
import { parseApiErrors } from "../components/auth/registerValidation";
import FormField from "../components/form/FormField";
import { createEvenement, getCategories } from "../services/evenements";
import { expireSession } from "../services/session";
import {
  EVENT_FIELDS,
  TEXT_MAX_LENGTH,
  isFilled,
  parseLocalDateTime,
  validateEvent,
} from "./eventValidation";
import "./CreateEventPage.css";

/** Nombre de piliers de la colonnade de capacité dans l'aperçu. */
const PREVIEW_PILLARS = 20;

const MESSAGES = {
  forbidden:
    "Votre compte n'est pas autorisé à créer un événement : seuls les organisateurs et les professeurs le peuvent.",
  network:
    "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
  server: "Une erreur inattendue est survenue. Réessayez plus tard.",
  categories: "Impossible de charger les catégories.",
};

const dateRangeFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "full",
  timeStyle: "short",
});

function previewDate(values) {
  const debut = parseLocalDateTime(values.date_debut);
  if (!debut) return "Date à définir";
  const fin = parseLocalDateTime(values.date_fin);
  return fin && fin > debut
    ? dateRangeFormat.formatRange(debut, fin)
    : dateRangeFormat.format(debut);
}

function completedLabel(count, total) {
  return count > 1
    ? `${count} champs obligatoires sur ${total} complétés`
    : `${count} champ obligatoire sur ${total} complété`;
}

function RequiredLabel({ children }) {
  return (
    <>
      {children}
      <span aria-hidden="true"> *</span>
    </>
  );
}

/**
 * Création d'un événement (US07), réservée aux organisateurs et aux
 * professeurs. Deux envois possibles : brouillon (BROUILLON) ou soumission
 * pour validation par l'administrateur (EN_ATTENTE).
 * Après un 201, retour vers /organisateur avec l'état { eventCreated: statut },
 * qui y affiche le message de succès.
 */
export default function CreateEventPage() {
  const navigate = useNavigate();
  const formRef = useRef(null);
  const [values, setValues] = useState(() =>
    Object.fromEntries(EVENT_FIELDS.map((name) => [name, ""])),
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(null); // null | BROUILLON | EN_ATTENTE
  const [categories, setCategories] = useState([]);
  const [categoriesStatus, setCategoriesStatus] = useState("loading"); // loading | ready | error
  const [categoriesRequest, setCategoriesRequest] = useState(0);

  useEffect(() => {
    document.title = "Créer un événement · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getCategories({ signal: controller.signal })
      .then((data) => {
        setCategories(Array.isArray(data) ? data : []);
        setCategoriesStatus("ready");
      })
      .catch((error) => {
        if (error?.name !== "AbortError") setCategoriesStatus("error");
      });
    return () => controller.abort();
  }, [categoriesRequest]);

  function reloadCategories() {
    setCategoriesStatus("loading");
    setCategoriesRequest((count) => count + 1);
  }

  function focusFirstError(fieldErrors) {
    const first = EVENT_FIELDS.find((name) => fieldErrors[name]);
    if (first) formRef.current?.elements.namedItem(first)?.focus();
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    // L'erreur du champ disparaît dès que l'utilisateur le corrige.
    setErrors((current) => {
      if (!current[name]) return current;
      const { [name]: _removed, ...rest } = current;
      return rest;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    // Touche Entrée dans un champ : premier bouton, donc le brouillon.
    const statut =
      event.nativeEvent.submitter?.value === "EN_ATTENTE" ? "EN_ATTENTE" : "BROUILLON";
    setFormError("");

    const clientErrors = validateEvent(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      focusFirstError(clientErrors);
      return;
    }

    setSubmitting(statut);
    try {
      // Dates sans fuseau : l'API les lit dans Africa/Casablanca (docs/api.md).
      await createEvenement({
        titre: values.titre.trim(),
        categories: [Number(values.categories)],
        description: values.description.trim(),
        date_debut: values.date_debut,
        date_fin: values.date_fin,
        lieu: values.lieu.trim(),
        capacite: Number(values.capacite),
        statut,
      });
      navigate("/organisateur", { replace: true, state: { eventCreated: statut } });
    } catch (error) {
      setSubmitting(null);
      if (error?.status === 401) {
        // Session refusée : déconnexion, la route protégée renvoie à /connexion.
        expireSession();
      } else if (error?.status === 400) {
        const apiErrors = parseApiErrors(error.data, EVENT_FIELDS);
        setErrors(apiErrors.fields);
        setFormError(apiErrors.form);
        focusFirstError(apiErrors.fields);
      } else if (error?.status === 403) {
        setFormError(MESSAGES.forbidden);
      } else if (error?.isNetworkError) {
        setFormError(MESSAGES.network);
      } else {
        setFormError(MESSAGES.server);
      }
    }
  }

  const fieldProps = (name) => ({
    id: `event-${name}`,
    name,
    value: values[name],
    onChange: handleChange,
    error: errors[name],
    required: true,
  });

  const completed = EVENT_FIELDS.filter((name) => isFilled(values[name])).length;
  const categoryName = categories.find(
    (categorie) => String(categorie.id) === values.categories,
  )?.nom;
  const capacite = Number(values.capacite);
  const hasCapacity = Number.isInteger(capacite) && capacite > 0;

  return (
    <main className="event-form-page">
      <Link className="event-form-page__back" to="/organisateur">
        <span aria-hidden="true">← </span>Espace organisateur
      </Link>
      <h1 className="event-form-page__title">Créer un événement</h1>
      <p className="event-form-page__intro">
        Les champs marqués d'un astérisque (*) sont obligatoires.
      </p>

      <section className="event-progress" aria-label="Progression du formulaire">
        <ol className="event-progress__pillars" aria-hidden="true">
          {EVENT_FIELDS.map((name) => (
            <li
              key={name}
              className={
                isFilled(values[name])
                  ? "event-progress__pillar event-progress__pillar--filled"
                  : "event-progress__pillar"
              }
            />
          ))}
        </ol>
        <p className="event-progress__label">
          {completedLabel(completed, EVENT_FIELDS.length)}
        </p>
      </section>

      <div className="event-form-page__layout">
        <form
          ref={formRef}
          className="event-form"
          onSubmit={handleSubmit}
          noValidate
          aria-labelledby="event-form-title"
        >
          <h2 id="event-form-title" className="event-form__section-title">
            Informations
          </h2>
          <FormField
            {...fieldProps("titre")}
            label={<RequiredLabel>Titre</RequiredLabel>}
            placeholder="Ex. Atelier IA générative"
            maxLength={TEXT_MAX_LENGTH}
          />
          <FormField
            {...fieldProps("categories")}
            as="select"
            label={<RequiredLabel>Catégorie</RequiredLabel>}
            disabled={categoriesStatus === "loading"}
          >
            <option value="">
              {categoriesStatus === "loading"
                ? "Chargement des catégories…"
                : "Choisir une catégorie"}
            </option>
            {categories.map((categorie) => (
              <option key={categorie.id} value={String(categorie.id)}>
                {categorie.nom}
              </option>
            ))}
          </FormField>
          {categoriesStatus === "error" && (
            <div className="event-form__alert" role="alert">
              <p>Erreur : {MESSAGES.categories}</p>
              <button
                type="button"
                className="event-form__retry"
                onClick={reloadCategories}
              >
                Réessayer
              </button>
            </div>
          )}
          <FormField
            {...fieldProps("description")}
            as="textarea"
            label={<RequiredLabel>Description</RequiredLabel>}
            placeholder="Ex. Programme, intervenants, public visé…"
            rows={5}
          />

          <h2 className="event-form__section-title">Date et lieu</h2>
          <FormField
            {...fieldProps("date_debut")}
            type="datetime-local"
            label={<RequiredLabel>Début</RequiredLabel>}
          />
          <FormField
            {...fieldProps("date_fin")}
            type="datetime-local"
            label={<RequiredLabel>Fin</RequiredLabel>}
          />
          <FormField
            {...fieldProps("lieu")}
            label={<RequiredLabel>Lieu</RequiredLabel>}
            placeholder="Ex. Salle 3, FPK"
            maxLength={TEXT_MAX_LENGTH}
          />

          <h2 className="event-form__section-title">Capacité</h2>
          <FormField
            {...fieldProps("capacite")}
            type="number"
            label={<RequiredLabel>Capacité (places)</RequiredLabel>}
            placeholder="Ex. 40"
            min={1}
            step={1}
            inputMode="numeric"
          />

          {formError && (
            <p className="event-form__alert" role="alert">
              Erreur : {formError}
            </p>
          )}

          <div className="event-form__actions">
            <button
              type="submit"
              name="statut"
              value="BROUILLON"
              className="event-form__button event-form__button--secondary"
              disabled={submitting !== null}
              aria-busy={submitting === "BROUILLON" || undefined}
            >
              {submitting === "BROUILLON"
                ? "Enregistrement en cours…"
                : "Enregistrer le brouillon"}
            </button>
            <button
              type="submit"
              name="statut"
              value="EN_ATTENTE"
              className="event-form__button event-form__button--primary"
              disabled={submitting !== null}
              aria-busy={submitting === "EN_ATTENTE" || undefined}
            >
              {submitting === "EN_ATTENTE"
                ? "Envoi en cours…"
                : "Soumettre pour validation"}
            </button>
          </div>
        </form>

        <aside className="event-form-page__aside">
          <section className="event-preview" aria-labelledby="event-preview-title">
            <h2 id="event-preview-title" className="event-preview__heading">
              <strong>Aperçu en direct</strong> · tel que les étudiants le verront
            </h2>
            <article className="event-card" data-testid="event-preview">
              <div className="event-card__media">
                <img
                  className="event-card__image"
                  src={campusPhoto}
                  alt="Photo du campus FPK, image par défaut de l'événement"
                />
                <span className="event-card__place">
                  {values.lieu.trim() || "Lieu à définir"}
                </span>
              </div>
              <span className="event-card__tag">{categoryName ?? "Catégorie"}</span>
              <h3 className="event-card__title">
                {values.titre.trim() || "Titre de votre événement"}
              </h3>
              <p className="event-card__date">{previewDate(values)}</p>
              <div className="event-card__pillars" aria-hidden="true">
                {Array.from({ length: PREVIEW_PILLARS }, (_, index) => (
                  <span key={index} className="event-card__pillar" />
                ))}
              </div>
              <p className="event-card__capacity">
                {hasCapacity
                  ? `${capacite} place${capacite > 1 ? "s" : ""}`
                  : "Capacité à définir"}
              </p>
            </article>
          </section>
          <p className="event-form-page__note">
            Après l'envoi, l'administrateur valide l'événement avant sa publication
            (statut : en attente).
          </p>
        </aside>
      </div>
    </main>
  );
}
