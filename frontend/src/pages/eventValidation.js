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

export const TEXT_MAX_LENGTH = 150;

const INTEGER_PATTERN = /^\d+$/;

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
 * @returns {Record<string, string>} message d'erreur par champ (vide si valide)
 */
export function validateEvent(values, now = new Date()) {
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
  } else if (debut <= now) {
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
