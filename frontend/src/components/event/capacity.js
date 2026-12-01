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

/**
 * Événement mis à jour après une inscription (US09) ou une annulation
 * (US10), avec les places restantes renvoyées par l'API. Le statut suit la
 * même règle que le backend : PUBLIE → COMPLET à la dernière place,
 * COMPLET → PUBLIE quand une place se libère.
 */
export function withPlacesRestantes(evenement, places) {
  const placesRestantes = Number.isInteger(places) ? places : null;
  let { statut } = evenement;
  if (placesRestantes === 0 && statut === "PUBLIE") statut = "COMPLET";
  else if (placesRestantes > 0 && statut === "COMPLET") statut = "PUBLIE";
  return { ...evenement, statut, places_restantes: placesRestantes };
}

/** Part des places occupées, de 0 à 1 (colonnade de la carte). */
export function filledRatio(evenement) {
  const { capacite, places_restantes } = evenement;
  if (isComplet(evenement)) return 1;
  if (!Number.isInteger(capacite) || capacite <= 0) return 0;
  if (!Number.isInteger(places_restantes)) return 0;
  return (capacite - places_restantes) / capacite;
}
