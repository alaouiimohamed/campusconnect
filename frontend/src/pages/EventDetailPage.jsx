import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { getEvenementPublic } from "../services/evenements";
import "./CataloguePage.css";

/**
 * Page PROVISOIRE du détail d'un événement : /evenements/<id>.
 * Elle n'affiche que le titre, pour que les cartes du catalogue (US04) mènent
 * quelque part ; la vraie page est l'US05 (Salma), qui la remplacera.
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
  const titre = loading ? null : result.evenement?.titre;

  useEffect(() => {
    if (titre) document.title = `${titre} · Synapse`;
  }, [titre]);

  let errorMessage = "Impossible de charger l'événement. Réessayez plus tard.";
  if (result.error?.status === 404) errorMessage = "Événement introuvable.";
  else if (result.error?.isNetworkError)
    errorMessage =
      "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.";

  return (
    <main className="catalogue">
      <Link className="catalogue__back" to="/evenements">
        <span aria-hidden="true">← </span>Retour aux événements
      </Link>
      {loading && (
        <p className="catalogue__status" role="status">
          Chargement de l'événement…
        </p>
      )}
      {!loading && titre && <h1 className="catalogue__title">{titre}</h1>}
      {!loading && result.error && (
        <div className="catalogue__alert" role="alert">
          <p>Erreur : {errorMessage}</p>
        </div>
      )}
    </main>
  );
}
