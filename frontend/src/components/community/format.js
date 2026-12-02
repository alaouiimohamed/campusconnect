const RELATIVE = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
const DATE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });
const DATE_TIME = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

const STEPS = [
  [60, "second"],
  [60, "minute"],
  [24, "hour"],
  [7, "day"],
];

/** « il y a 5 minutes », « hier »… ; au-delà d'une semaine, la date. */
export function timeAgo(iso, now = Date.now()) {
  const date = new Date(iso);
  let value = Math.round((date.getTime() - now) / 1000);
  for (const [size, unit] of STEPS) {
    if (Math.abs(value) < size) return RELATIVE.format(value, unit);
    value = Math.round(value / size);
  }
  return DATE.format(date);
}

export function shortDate(iso) {
  return DATE.format(new Date(iso));
}

export function fullDate(iso) {
  return DATE_TIME.format(new Date(iso));
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

const VARIANTS = ["teal", "sand", "dark"];

/** Couleur stable par communauté (même slug → même couleur). */
export function communityVariant(slug = "") {
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return VARIANTS[hash % VARIANTS.length];
}
