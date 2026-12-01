import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { capacityLabel, withPlacesRestantes } from "../components/event/capacity";
import InscriptionButton from "../components/event/InscriptionButton";
import SiteHeader from "../components/layout/SiteHeader";
import { getEvenementPublic } from "../services/evenements";
import "./CataloguePage.css";

const dateRangeFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "full",
  timeStyle: "short",
});

/** « lundi 15 décembre 2030, 14:00 – 17:00 » (date de fin facultative). */
function eventDate({ date_debut, date_fin }) {
  const debut = new Date(date_debut);
  if (Number.isNaN(debut.getTime())) return "";
  const fin = new Date(date_fin);
  return !Number.isNaN(fin.getTime()) && fin > debut
    ? dateRangeFormat.formatRange(debut, fin)
    : dateRangeFormat.format(debut);
}

/**
 * Page PROVISOIRE du détail d'un événement : /evenements/<id>.
 * Titre, date, lieu, places restantes et bouton d'inscription (US09) et
 * d'annulation (US10), pour
 * que les cartes du catalogue (US04) mènent quelque part ; la vraie page est
 * l'US05 (Salma), qui la remplacera et reprendra InscriptionButton.
 */
export default function EventDetailPage() {
  const { id } = useParams();
  const [result, setResult] = useState({ id: null, evenement: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    getEvenementPublic(id, { signal: controller.signal })
      .then((evenement) => setResult({ id, evenement, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") setResult({ id, evenement: null, error });
      });
    return () => controller.abort();
  }, [id]);

  const loading = result.id !== id;
  const evenement = loading ? null : result.evenement;
  const titre = evenement?.titre;

  useEffect(() => {
    if (titre) document.title = `${titre} · Synapse`;
  }, [titre]);

  /**
   * Après une inscription (US09) ou une annulation (US10) : places restantes
   * renvoyées par l'API, et statut COMPLET / PUBLIE mis à jour comme côté
   * backend.
   */
  function handlePlacesChange(reponse) {
    setResult((current) =>
      current.evenement
        ? {
            ...current,
            evenement: withPlacesRestantes(
              current.evenement,
              reponse?.places_restantes,
            ),
          }
        : current,
    );
  }

  let errorMessage = "Impossible de charger l'événement. Réessayez plus tard.";
  if (result.error?.status === 404) errorMessage = "Événement introuvable.";
  else if (result.error?.isNetworkError)
    errorMessage =
      "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.";

  return (
    <>
      <SiteHeader />
      <main className="catalogue">
        <Link className="catalogue__back" to="/evenements">
          <span aria-hidden="true">← </span>Retour aux événements
        </Link>
        {loading && (
          <p className="catalogue__status" role="status">
            Chargement de l'événement…
          </p>
        )}
        {evenement && (
          <>
            <h1 className="catalogue__title">{titre}</h1>
            <dl className="event-detail__facts">
              <div>
                <dt>Date</dt>
                <dd>
                  <time dateTime={evenement.date_debut}>{eventDate(evenement)}</time>
                </dd>
              </div>
              <div>
                <dt>Lieu</dt>
                <dd>{evenement.lieu}</dd>
              </div>
              <div>
                <dt>Places</dt>
                <dd data-testid="places-restantes">{capacityLabel(evenement)}</dd>
              </div>
            </dl>
            <InscriptionButton
              key={evenement.id}
              evenement={evenement}
              onRegistered={handlePlacesChange}
              onCancelled={handlePlacesChange}
            />
          </>
        )}
        {!loading && result.error && (
          <div className="catalogue__alert" role="alert">
            <p>Erreur : {errorMessage}</p>
          </div>
        )}
      </main>
    </>
  );
}
