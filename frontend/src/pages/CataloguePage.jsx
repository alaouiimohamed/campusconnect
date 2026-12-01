import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { PublishedEventCard } from "../components/event/EventCard";
import SiteHeader from "../components/layout/SiteHeader";
import {
  CATALOGUE_PAGE_SIZE,
  getCatalogue,
  getCategories,
} from "../services/evenements";
import "./CataloguePage.css";

const MESSAGES = {
  network:
    "Impossible de charger les événements. Vérifiez votre connexion internet puis réessayez.",
  server: "Impossible de charger les événements. Réessayez plus tard.",
  pageNotFound: "Cette page du catalogue n'existe pas.",
  categories: "Impossible de charger les catégories.",
};

/** Numéro de page lu dans l'URL : entier positif, 1 par défaut. */
function readPage(value) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function countLabel(count) {
  if (count === 0) return "Aucun événement";
  return count > 1 ? `${count} événements` : "1 événement";
}

/**
 * Catalogue public des événements (US04) : /evenements, sans connexion.
 *
 * La recherche (?recherche=), la catégorie (?categorie=) et la page (?page=)
 * sont dans l'URL : la page peut être partagée, et les boutons Précédent /
 * Suivant du navigateur restaurent les filtres. Changer de filtre revient à
 * la page 1. Chaque carte mène à /evenements/<id> (US05).
 */
export default function CataloguePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const recherche = searchParams.get("recherche") ?? "";
  const categorie = searchParams.get("categorie") ?? "";
  const page = readPage(searchParams.get("page"));
  const titleRef = useRef(null);

  // Événements : la réponse garde la clé de sa requête ; tant qu'elle ne
  // correspond pas aux filtres affichés, la liste est en chargement.
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([categorie, recherche, page, attempt]);
  const [result, setResult] = useState({ key: null, data: null, error: null });

  // Catégories : même principe, avec leur propre « Réessayer ».
  const [categoriesAttempt, setCategoriesAttempt] = useState(0);
  const [categoriesResult, setCategoriesResult] = useState({
    attempt: -1,
    data: [],
    error: null,
  });

  useEffect(() => {
    document.title = "Événements · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const key = JSON.stringify([categorie, recherche, page, attempt]);
    getCatalogue({ categorie, recherche, page }, { signal: controller.signal })
      .then((data) => setResult({ key, data, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") setResult({ key, data: null, error });
      });
    return () => controller.abort();
  }, [categorie, recherche, page, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getCategories({ signal: controller.signal })
      .then((data) =>
        setCategoriesResult({
          attempt: categoriesAttempt,
          data: Array.isArray(data) ? data : [],
          error: null,
        }),
      )
      .catch((error) => {
        if (error?.name !== "AbortError")
          setCategoriesResult({ attempt: categoriesAttempt, data: [], error });
      });
    return () => controller.abort();
  }, [categoriesAttempt]);

  /** Met à jour l'URL ; un changement de filtre revient à la page 1. */
  function updateParams(changes) {
    const next = new URLSearchParams(searchParams);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, String(value));
      else next.delete(name);
    }
    if (!("page" in changes)) next.delete("page");
    setSearchParams(next);
  }

  function handleSearch(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("recherche");
    updateParams({ recherche: String(value ?? "").trim() });
  }

  function goToPage(number) {
    updateParams({ page: number > 1 ? number : "" });
    // Le focus revient en haut de la liste, sur le titre de la page.
    titleRef.current?.focus();
  }

  const loading = result.key !== requestKey;
  const error = loading ? null : result.error;
  const data = loading ? null : result.data;
  const events = data?.results ?? [];
  const count = data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / CATALOGUE_PAGE_SIZE));
  const hasFilters = Boolean(recherche || categorie);

  const categoriesLoading = categoriesResult.attempt !== categoriesAttempt;
  const categories = categoriesResult.data;

  let errorMessage = MESSAGES.server;
  if (error?.status === 404 && page > 1) errorMessage = MESSAGES.pageNotFound;
  else if (error?.isNetworkError) errorMessage = MESSAGES.network;

  return (
    <>
      <SiteHeader />
      <main className="catalogue">
        <h1 ref={titleRef} className="catalogue__title" tabIndex={-1}>
          Événements
        </h1>

        <form
          key={recherche}
          className="catalogue__search"
          role="search"
          onSubmit={handleSearch}
        >
          <label className="catalogue__label" htmlFor="catalogue-recherche">
            Rechercher un événement ou un lieu
          </label>
          <div className="catalogue__search-row">
            <input
              id="catalogue-recherche"
              name="recherche"
              type="search"
              className="catalogue__input"
              defaultValue={recherche}
              placeholder="Ex. Atelier IA, Amphi A"
            />
            <button type="submit" className="catalogue__button">
              Rechercher
            </button>
          </div>
        </form>

        <div
          className="catalogue__categories"
          role="group"
          aria-labelledby="catalogue-categories-label"
        >
          <p id="catalogue-categories-label" className="catalogue__label">
            Catégorie
          </p>
          <ul className="catalogue__chips">
            <li>
              <button
                type="button"
                className="catalogue__chip"
                aria-pressed={!categorie}
                onClick={() => updateParams({ categorie: "" })}
              >
                Tous
              </button>
            </li>
            {categories.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="catalogue__chip"
                  aria-pressed={categorie === String(item.id)}
                  onClick={() => updateParams({ categorie: item.id })}
                >
                  {item.nom}
                </button>
              </li>
            ))}
          </ul>
          {categoriesLoading && (
            <p className="catalogue__muted">Chargement des catégories…</p>
          )}
          {!categoriesLoading && categoriesResult.error && (
            <div className="catalogue__alert" role="alert">
              <p>Erreur : {MESSAGES.categories}</p>
              <button
                type="button"
                className="catalogue__button"
                onClick={() => setCategoriesAttempt((value) => value + 1)}
              >
                Réessayer
              </button>
            </div>
          )}
        </div>

        <p className="catalogue__status" role="status">
          {loading ? "Chargement des événements…" : data && countLabel(count)}
        </p>

        {error && (
          <div className="catalogue__alert" role="alert">
            <p>Erreur : {errorMessage}</p>
            {error.status === 404 && page > 1 ? (
              <button
                type="button"
                className="catalogue__button"
                onClick={() => goToPage(1)}
              >
                Revenir à la première page
              </button>
            ) : (
              <button
                type="button"
                className="catalogue__button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Réessayer
              </button>
            )}
          </div>
        )}

        {data && events.length === 0 && (
          <div className="catalogue__empty">
            <p>
              {hasFilters
                ? "Aucun événement ne correspond à votre recherche."
                : "Aucun événement à venir pour le moment."}
            </p>
            {hasFilters && (
              <Link className="catalogue__reset" to="/evenements">
                Afficher tous les événements
              </Link>
            )}
          </div>
        )}

        {events.length > 0 && (
          <ul className="catalogue__grid">
            {events.map((evenement) => (
              <li key={evenement.id}>
                <PublishedEventCard evenement={evenement} headingLevel={2} />
              </li>
            ))}
          </ul>
        )}

        {data && totalPages > 1 && (
          <nav className="catalogue__pagination" aria-label="Pagination">
            <button
              type="button"
              className="catalogue__page-button"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              <span aria-hidden="true">← </span>Page précédente
            </button>
            <p className="catalogue__page">
              Page {page} sur {totalPages}
            </p>
            <button
              type="button"
              className="catalogue__page-button"
              disabled={page >= totalPages}
              onClick={() => goToPage(page + 1)}
            >
              Page suivante<span aria-hidden="true"> →</span>
            </button>
          </nav>
        )}
      </main>
    </>
  );
}
