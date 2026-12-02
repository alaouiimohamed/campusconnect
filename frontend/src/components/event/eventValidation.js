/**
 * Validation côté client du formulaire de création d'événement (US07).
 * Elle évite un aller-retour inutile ; l'API reste la référence.
 */

/** Champs obligatoires, dans l'ordre du formulaire (sert aussi au focus). */
export const EVENT_FIELDS = [
  "titre",
  "categories",
  "description",
  "date_debut",
  "date_fin",
  "lieu",
  "capacite",
];

/** Champs facultatifs : détails pratiques, tarif et photo de couverture. */
export const OPTIONAL_FIELDS = ["niveau", "prerequis", "image_url", "prix"];

export const NIVEAUX = ["Tous niveaux", "Débutant", "Intermédiaire", "Avancé"];

export const TEXT_MAX_LENGTH = 150;

const INTEGER_PATTERN = /^\d+$/;
const PRICE_PATTERN = /^\d+(?:[.,]\d{1,2})?$/;

/** Un champ obligatoire est complété dès qu'il n'est plus vide. */
export function isFilled(value) {
  return String(value ?? "").trim() !== "";
}

/**
 * Date et heure saisies (« 2026-12-15T09:00 », sans fuseau) → Date locale.
 * Renvoie null si la valeur est vide ou invalide.
 */
export function parseLocalDateTime(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * @param {Record<string, string>} values valeurs du formulaire
 * @param {Date} now instant de référence pour « dans le futur »
 * @param {{ initialDateDebut?: string }} options en modification, la date de
 *   début enregistrée : « dans le futur » n'est vérifié que si elle change
 *   (comme l'API, qui ne valide que les champs envoyés).
 * @returns {Record<string, string>} message d'erreur par champ (vide si valide)
 */
export function validateEvent(values, now = new Date(), { initialDateDebut } = {}) {
  const errors = {};

  if (!isFilled(values.titre)) errors.titre = "Le titre est obligatoire.";
  if (!isFilled(values.categories)) errors.categories = "Choisissez une catégorie.";
  if (!isFilled(values.description)) {
    errors.description = "La description est obligatoire.";
  }

  const debut = parseLocalDateTime(values.date_debut);
  if (!values.date_debut) {
    errors.date_debut = "La date de début est obligatoire.";
  } else if (!debut) {
    errors.date_debut = "Saisissez une date et une heure valides.";
  } else if (values.date_debut !== initialDateDebut && debut <= now) {
    errors.date_debut = "La date de début doit être dans le futur.";
  }

  const fin = parseLocalDateTime(values.date_fin);
  if (!values.date_fin) {
    errors.date_fin = "La date de fin est obligatoire.";
  } else if (!fin) {
    errors.date_fin = "Saisissez une date et une heure valides.";
  } else if (debut && fin <= debut) {
    errors.date_fin = "La date de fin doit être après la date de début.";
  }

  if (!isFilled(values.lieu)) errors.lieu = "Le lieu est obligatoire.";

  const image = String(values.image_url ?? "").trim();
  if (image && !/^https?:\/\/\S+$/i.test(image)) {
    errors.image_url = "Saisissez une adresse web valide (https://…).";
  }

  const prix = String(values.prix ?? "").trim();
  if (prix && (!PRICE_PATTERN.test(prix) || Number(prix.replace(",", ".")) <= 0)) {
    errors.prix = "Saisissez un prix supérieur à 0, avec 2 décimales au maximum.";
  }

  const capacite = String(values.capacite ?? "").trim();
  if (!capacite) {
    errors.capacite = "La capacité est obligatoire.";
  } else if (!INTEGER_PATTERN.test(capacite)) {
    errors.capacite = "Saisissez un nombre entier de places.";
  } else if (Number(capacite) <= 0) {
    errors.capacite = "La capacité doit être supérieure à 0.";
  }

  return errors;
}

/**
 * Valeurs du formulaire → corps de requête de l'API (sans le statut).
 * Dates sans fuseau : l'API les lit dans Africa/Casablanca (docs/api.md).
 */
export function toPayload(values) {
  return {
    titre: values.titre.trim(),
    categories: [Number(values.categories)],
    description: values.description.trim(),
    date_debut: values.date_debut,
    date_fin: values.date_fin,
    lieu: values.lieu.trim(),
    capacite: Number(values.capacite),
    ...optionalPayload(values),
  };
}

/**
 * Champs facultatifs envoyés seulement s'ils sont renseignés, ou s'ils
 * l'étaient déjà (modification : un champ vidé est bien effacé).
 */
function optionalPayload(values) {
  const payload = {};
  for (const name of OPTIONAL_FIELDS) {
    if (name === "prix") continue;
    const value = String(values[name] ?? "").trim();
    if (value || values.initialOptional?.[name]) payload[name] = value;
  }
  const prix = String(values.prix ?? "").trim();
  if (prix) payload.prix = prix.replace(",", ".");
  else if (values.initialOptional?.prix) payload.prix = null;
  return payload;
}

const pad = (number) => String(number).padStart(2, "0");

/** Date ISO de l'API → valeur d'un champ datetime-local (« 2026-12-15T09:00 »). */
export function toDateTimeInput(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * Événement renvoyé par l'API → valeurs du formulaire. Le formulaire n'a
 * qu'une catégorie : la première de l'événement est sélectionnée.
 */
export function fromEvenement(evenement) {
  return {
    titre: evenement.titre ?? "",
    categories: evenement.categories?.[0] ? String(evenement.categories[0].id) : "",
    description: evenement.description ?? "",
    date_debut: toDateTimeInput(evenement.date_debut),
    date_fin: toDateTimeInput(evenement.date_fin),
    lieu: evenement.lieu ?? "",
    capacite: evenement.capacite == null ? "" : String(evenement.capacite),
    prix: evenement.prix == null ? "" : String(evenement.prix),
    niveau: evenement.niveau ?? "",
    prerequis: evenement.prerequis ?? "",
    image_url: evenement.image_url ?? "",
    initialOptional: {
      niveau: Boolean(evenement.niveau),
      prerequis: Boolean(evenement.prerequis),
      image_url: Boolean(evenement.image_url),
      prix: evenement.prix != null,
    },
  };
}
