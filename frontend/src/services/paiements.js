import { authRequest } from "./auth";

/** Crée ou reprend une session Stripe Checkout pour un événement payant. */
export function creerSessionCheckout(evenementId, options) {
  return authRequest(`/api/evenements/${evenementId}/paiement/checkout/`, {
    ...options,
    method: "POST",
  });
}

/** Vérifie le statut d'un paiement et réconcilie le résultat Stripe. */
export function getPaiement(paymentId, options) {
  return authRequest(`/api/paiements/${paymentId}/`, options);
}

export function redirigerVersCheckout(checkoutUrl) {
  window.location.assign(checkoutUrl);
}
