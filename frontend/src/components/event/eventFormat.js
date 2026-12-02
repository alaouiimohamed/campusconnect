const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const hourFormat = new Intl.DateTimeFormat("fr-FR", { hour: "numeric" });

/** « Jeu. 10 déc. » et « 14 h », dans le fuseau horaire du navigateur. */
export function formatEventDate(iso) {
  const date = new Date(iso);
  const day = dayFormat.format(date);
  return {
    day: day.charAt(0).toUpperCase() + day.slice(1),
    hour: `${parseInt(hourFormat.format(date), 10)} h`,
  };
}

/** « 18 places restantes », « 1 place restante » ou « Complet ». */
export function seatsLabel(placesRestantes) {
  if (placesRestantes <= 0) return "Complet";
  return placesRestantes === 1
    ? "1 place restante"
    : `${placesRestantes} places restantes`;
}
