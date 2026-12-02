/**
 * Dates des événements, en français et dans le fuseau du navigateur.
 * Toutes les fonctions acceptent une date ISO (réponse de l'API).
 */
const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const longDayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short" });
const hourFormat = new Intl.DateTimeFormat("fr-FR", { hour: "numeric" });
const minuteFormat = new Intl.DateTimeFormat("fr-FR", { minute: "numeric" });
const shortDateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
});
const priceFormat = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 2,
});

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function toDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** « 14 h » ou « 14 h 30 ». */
export function hourLabel(iso) {
  const date = toDate(iso);
  if (!date) return "";
  const hour = parseInt(hourFormat.format(date), 10);
  const minutes = parseInt(minuteFormat.format(date), 10);
  return minutes ? `${hour} h ${String(minutes).padStart(2, "0")}` : `${hour} h`;
}

/** { day: « Jeu. 10 déc. », hour: « 14 h » }. */
export function formatEventDate(iso) {
  const date = toDate(iso);
  if (!date) return { day: "", hour: "" };
  return { day: capitalize(dayFormat.format(date)), hour: hourLabel(iso) };
}

/** « Jeudi 10 décembre ». */
export function longDay(iso) {
  const date = toDate(iso);
  return date ? capitalize(longDayFormat.format(date)) : "";
}

/** { number: « 10 », month: « DÉC. » } pour les pastilles de date. */
export function dateBadge(iso) {
  const date = toDate(iso);
  if (!date) return { number: "", month: "" };
  return {
    number: String(date.getDate()),
    month: monthFormat.format(date).toUpperCase(),
  };
}

/** « 05 nov. » (date d'inscription). */
export function shortDate(iso) {
  const date = toDate(iso);
  return date ? shortDateFormat.format(date) : "";
}

/** « 50 MAD » ; renvoie une chaîne vide pour un événement gratuit/invalide. */
export function formatEventPrice(price) {
  const amount = Number(price);
  return Number.isFinite(amount) && amount > 0
    ? `${priceFormat.format(amount)} MAD`
    : "";
}

/** « 14 h – 17 h (3 h) » ; sans date de fin : « 14 h ». */
export function hourRange(debut, fin) {
  const start = toDate(debut);
  const end = toDate(fin);
  if (!start) return "";
  if (!end || end <= start) return hourLabel(debut);
  const minutes = Math.round((end - start) / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  let duration = rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
  if (!hours) duration = `${rest} min`;
  const sameDay = start.toDateString() === end.toDateString();
  const endLabel = sameDay
    ? hourLabel(fin)
    : `${formatEventDate(fin).day}, ${hourLabel(fin)}`;
  return `${hourLabel(debut)} – ${endLabel} (${duration})`;
}

/** Jour local « AAAA-MM-JJ » (filtres du catalogue ?du= et ?au=). */
export function dayKey(dateOrIso) {
  const date = dateOrIso instanceof Date ? dateOrIso : toDate(dateOrIso);
  if (!date) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** L'événement a-t-il déjà commencé ? */
export function isPast(iso, now = new Date()) {
  const date = toDate(iso);
  return Boolean(date && date <= now);
}
