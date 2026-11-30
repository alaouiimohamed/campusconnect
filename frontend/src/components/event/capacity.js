/**
 * Capacité d'un événement publié (US04, US09), partagée par la carte du
 * catalogue, la page de détail et le bouton d'inscription.
 *
 * Un événement est « complet » s'il est COMPLET ou n'a plus de place
 * (places_restantes à 0) ; places_restantes vaut null sans capacité.
 */
export function isComplet({ statut, places_restantes }) {
  return statut === "COMPLET" || places_restantes === 0;
}

/** « 18 places restantes », « 1 place restante », « Complet » ou « Places non limitées ». */
export function capacityLabel(evenement) {
  const places = evenement.places_restantes;
  if (isComplet(evenement)) return "Complet";
  if (!Number.isInteger(places)) return "Places non limitées";
  return places > 1 ? `${places} places restantes` : `${places} place restante`;
}

/** Part des places occupées, de 0 à 1 (colonnade de la carte). */
export function filledRatio(evenement) {
  const { capacite, places_restantes } = evenement;
  if (isComplet(evenement)) return 1;
  if (!Number.isInteger(capacite) || capacite <= 0) return 0;
  if (!Number.isInteger(places_restantes)) return 0;
  return (capacite - places_restantes) / capacite;
}
