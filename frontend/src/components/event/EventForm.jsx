import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import BrandPreloader from "../layout/BrandPreloader";
import useMinimumLoadingDuration from "../layout/useMinimumLoadingDuration";
import SpaceLayout from "../layout/SpaceLayout";
import { getCategories } from "../../services/evenements";
import { expireSession } from "../../services/session";
import { parseApiErrors } from "../auth/registerValidation";
import FormField from "../form/FormField";
import EventCard from "./EventCard";
import { formatEventPrice } from "./eventFormat";
import {
  EVENT_FIELDS,
  NIVEAUX,
  OPTIONAL_FIELDS,
  TEXT_MAX_LENGTH,
  isFilled,
  parseLocalDateTime,
  validateEvent,
} from "./eventValidation";
import "./EventForm.css";

const EMPTY_VALUES = Object.fromEntries(
  [...EVENT_FIELDS, ...OPTIONAL_FIELDS].map((name) => [name, ""]),
);

const MESSAGES = {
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
 * En-tête commun des pages d'événement (création US07, modification US08) :
 * lien de retour, titre et rappel des champs obligatoires (`intro`, masqué
 * pendant un chargement ou une erreur).
 */
export function EventPage({ title, intro = true, children }) {
  useEffect(() => {
    document.title = `${title} · Synapse`;
  }, [title]);

  return (
    <SpaceLayout space="organisateur">
      <div className="event-form-page">
        <Link className="event-form-page__back" to="/organisateur/evenements">
          <span aria-hidden="true">← </span>Mes événements
        </Link>
        <h1 className="event-form-page__title">{title}</h1>
        {intro && (
          <p className="event-form-page__intro">
            Les champs marqués d'un astérisque (*) sont obligatoires.
          </p>
        )}
        {children}
      </div>
    </SpaceLayout>
  );
}

/**
 * Formulaire d'événement partagé par la création (US07) et la modification
 * (US08) : progression des champs obligatoires, champs, aperçu en direct et
 * deux envois, brouillon (BROUILLON) ou soumission pour validation (EN_ATTENTE).
 *
 * - `onSubmit({ values, statut })` envoie la requête ; il navigue lui-même
 *   après un succès. Ses erreurs (ApiError) sont affichées ici : 400 sous
 *   chaque champ, 401 → déconnexion, 403 et 404 → `messages.forbidden` et
 *   `messages.notFound`, sinon erreur réseau ou serveur.
 * - `initialValues` pré-remplit le formulaire (modification).
 * - `validationOptions` est passé à validateEvent (date de début enregistrée).
 * - `readOnly` affiche les champs sans permettre de les modifier ni d'envoyer.
 * - `allowDraft` à false masque « Enregistrer le brouillon » (événement
 *   publié ou complet : toute modification repasse en validation).
 * - `cancelTo` ajoute un lien « Annuler » vers ce chemin, sans rien envoyer.
 * - `aside` s'affiche sous l'aperçu.
 */
export default function EventForm({
  onSubmit,
  initialValues = EMPTY_VALUES,
  validationOptions,
  readOnly = false,
  allowDraft = true,
  cancelTo,
  messages,
  aside,
}) {
  const formRef = useRef(null);
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(null); // null | BROUILLON | EN_ATTENTE
  const [categories, setCategories] = useState([]);
  const [categoriesStatus, setCategoriesStatus] = useState("loading"); // loading | ready | error
  const [categoriesRequest, setCategoriesRequest] = useState(0);
  const showCategoriesPreloader = useMinimumLoadingDuration(
    categoriesStatus === "loading",
  );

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
    const first = [...EVENT_FIELDS, ...OPTIONAL_FIELDS].find(
      (name) => fieldErrors[name],
    );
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
    if (submitting || readOnly) return;
    // Touche Entrée dans un champ : premier bouton, donc le brouillon.
    const statut =
      event.nativeEvent.submitter?.value === "EN_ATTENTE" ? "EN_ATTENTE" : "BROUILLON";
    setFormError("");

    const clientErrors = validateEvent(values, new Date(), validationOptions);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      focusFirstError(clientErrors);
      return;
    }

    setSubmitting(statut);
    try {
      await onSubmit({ values, statut });
    } catch (error) {
      setSubmitting(null);
      if (error?.status === 401) {
        // Session refusée : déconnexion, la route protégée renvoie à /connexion.
        expireSession();
      } else if (error?.status === 400) {
        const apiErrors = parseApiErrors(error.data, [
          ...EVENT_FIELDS,
          ...OPTIONAL_FIELDS,
        ]);
        setErrors(apiErrors.fields);
        setFormError(apiErrors.form);
        focusFirstError(apiErrors.fields);
      } else if (error?.status === 403) {
        setFormError(messages.forbidden);
      } else if (error?.status === 404 && messages.notFound) {
        setFormError(messages.notFound);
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
    <>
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
          <fieldset className="event-form__fields" disabled={readOnly}>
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
              <option value="">Choisir une catégorie</option>
              {categories.map((categorie) => (
                <option key={categorie.id} value={String(categorie.id)}>
                  {categorie.nom}
                </option>
              ))}
            </FormField>
            {showCategoriesPreloader && (
              <BrandPreloader
                className="brand-preloader--inline"
                label="Chargement des catégories…"
              />
            )}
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

            <div className="event-form__details">
              <h3 className="event-form__details-title">
                Détails {categoryName ? `· ${categoryName}` : "pratiques"}{" "}
                <span className="event-form__optional">(facultatif)</span>
              </h3>
              <FormField
                {...fieldProps("niveau")}
                required={false}
                as="select"
                label="Niveau"
              >
                <option value="">Non précisé</option>
                {NIVEAUX.map((niveau) => (
                  <option key={niveau} value={niveau}>
                    {niveau}
                  </option>
                ))}
              </FormField>
              <FormField
                {...fieldProps("prerequis")}
                required={false}
                label="Prérequis et matériel"
                placeholder="Ex. Aucun, ou ordinateur portable"
                maxLength={255}
              />
            </div>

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
            <FormField
              {...fieldProps("prix")}
              required={false}
              type="number"
              label="Prix (MAD)"
              placeholder="Ex. 50.00"
              min={0.01}
              step={0.01}
              inputMode="decimal"
            />
            <p className="event-form__optional">
              Facultatif. Laissez vide pour un événement gratuit.
            </p>
            <FormField
              {...fieldProps("image_url")}
              required={false}
              type="url"
              label="Photo de couverture (facultatif) · adresse de l'image"
              placeholder="https://…"
              inputMode="url"
            />
          </fieldset>

          {formError && (
            <p className="event-form__alert" role="alert">
              Erreur : {formError}
            </p>
          )}

          {!readOnly && (
            <div className="event-form__actions">
              {cancelTo && (
                <Link
                  className="event-form__button event-form__button--secondary"
                  to={cancelTo}
                >
                  Annuler
                </Link>
              )}
              {allowDraft && (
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
              )}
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
          )}
        </form>

        <aside className="event-form-page__aside">
          <section className="event-preview" aria-labelledby="event-preview-title">
            <h2 id="event-preview-title" className="event-preview__heading">
              <strong>Aperçu en direct</strong> · tel que les étudiants le verront
            </h2>
            <EventCard
              data-testid="event-preview"
              title={values.titre.trim() || "Titre de votre événement"}
              place={values.lieu.trim() || "Lieu à définir"}
              category={categoryName ?? "Catégorie"}
              date={previewDate(values)}
              capacityLabel={
                hasCapacity
                  ? `${capacite} place${capacite > 1 ? "s" : ""}`
                  : "Capacité à définir"
              }
              priceLabel={formatEventPrice(values.prix)}
              image={
                /^https?:\/\//i.test(values.image_url ?? "")
                  ? values.image_url
                  : undefined
              }
              imageAlt="Photo du campus FPK, image par défaut de l'événement"
            />
          </section>
          {aside}
        </aside>
      </div>
    </>
  );
}
