import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import { getPaiement } from "../services/paiements";
import { formatEventPrice } from "../components/event/eventFormat";
import "./PaymentReturnPage.css";

export default function PaymentReturnPage() {
  const [searchParams] = useSearchParams();
  const paymentId = searchParams.get("payment_id");
  const invalidPaymentId = !paymentId || !/^\d+$/.test(paymentId);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ id: null, payment: null, error: null });
  const loading =
    !invalidPaymentId && (result.id !== paymentId || result.attempt !== attempt);

  useEffect(() => {
    if (invalidPaymentId) return undefined;

    const controller = new AbortController();
    getPaiement(paymentId, { signal: controller.signal })
      .then((payment) => setResult({ id: paymentId, attempt, payment, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setResult({ id: paymentId, attempt, payment: null, error });
        }
      });
    return () => controller.abort();
  }, [paymentId, attempt, invalidPaymentId]);

  const payment = loading || invalidPaymentId ? null : result.payment;
  const error = invalidPaymentId
    ? new Error("Identifiant de paiement invalide.")
    : loading
      ? null
      : result.error;
  const retry = () => setAttempt((value) => value + 1);
  let message = "Impossible de vérifier le paiement. Réessayez.";
  if (error?.status === 404) message = "Paiement introuvable.";
  else if (error?.isNetworkError) {
    message =
      "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.";
  } else if (error?.data?.detail) {
    message = error.data.detail;
  } else if (invalidPaymentId) {
    message = error.message;
  }

  return (
    <div className="page">
      <SiteHeader />
      <main className="payment-page">
        <h1>Résultat du paiement</h1>
        {loading && (
          <p role="status" className="payment-page__message">
            Vérification de votre paiement…
          </p>
        )}
        {!loading && error && (
          <section className="payment-page__card" role="alert">
            <p>Erreur : {message}</p>
            {!invalidPaymentId && (
              <button type="button" className="payment-page__button" onClick={retry}>
                Réessayer
              </button>
            )}
          </section>
        )}
        {payment?.status === "PAYE" && (
          <section className="payment-page__card" role="status">
            <h2>Paiement confirmé</h2>
            <p>
              Votre paiement de {formatEventPrice(payment.amount)} est confirmé et votre
              place est réservée pour « {payment.event.title} ».
            </p>
            <Link className="payment-page__button" to="/mes-inscriptions">
              Voir mes inscriptions
            </Link>
            <Link className="payment-page__link" to={`/evenements/${payment.event.id}`}>
              Retour à l'événement
            </Link>
          </section>
        )}
        {payment?.status === "EN_ATTENTE" && (
          <section className="payment-page__card">
            <h2>Paiement en cours de vérification</h2>
            <p>
              Votre réservation temporaire reste valable jusqu'à l'expiration de la
              session. Si vous avez terminé le paiement, vérifiez à nouveau dans un
              instant.
            </p>
            <button type="button" className="payment-page__button" onClick={retry}>
              Vérifier le paiement
            </button>
            <Link className="payment-page__link" to={`/evenements/${payment.event.id}`}>
              Retour à l'événement
            </Link>
          </section>
        )}
        {payment?.status === "EXPIRE" && (
          <section className="payment-page__card">
            <h2>Session de paiement expirée</h2>
            <p>
              Aucun paiement n'a été confirmé. Vous pouvez retourner à l'événement pour
              réserver une place à nouveau.
            </p>
            <Link
              className="payment-page__button"
              to={`/evenements/${payment.event.id}`}
            >
              Revenir à l'événement
            </Link>
          </section>
        )}
        {payment?.status === "ECHEC" && (
          <section className="payment-page__card" role="alert">
            <h2>Réservation non confirmée</h2>
            <p>
              Le paiement n'a pas pu être associé à une place. Ne réessayez pas avant
              d'avoir contacté l'organisateur de « {payment.event.title} ».
            </p>
            <Link className="payment-page__link" to={`/evenements/${payment.event.id}`}>
              Coordonnées de l'organisateur
            </Link>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
