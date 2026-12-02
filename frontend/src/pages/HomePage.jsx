import { useEffect, useState } from "react";
import { Link } from "react-router";
import { capacityLabel, filledRatio } from "../components/event/capacity";
import { formatEventDate } from "../components/event/eventFormat";
import EventTile from "../components/event/EventTile";
import HeroSlideshow from "../components/home/HeroSlideshow";
import SeatsGauge from "../components/event/SeatsGauge";
import {
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  SparklesIcon,
  TagIcon,
} from "../components/icons";
import BrandPreloader from "../components/layout/BrandPreloader";
import useMinimumLoadingDuration from "../components/layout/useMinimumLoadingDuration";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import { getCatalogue, getCategories } from "../services/evenements";
import "./HomePage.css";

const HOME_EVENTS = 6;

/**
 * Page d'accueil publique (maquette Synapse) : présentation, prochain
 * événement, six événements à venir (GET /api/evenements/) et accès à
 * l'espace organisateur. Chaque carte mène à la page de l'événement.
 */
export default function HomePage() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ attempt: -1, data: null, error: null });
  const [categoryCount, setCategoryCount] = useState(null);

  useEffect(() => {
    document.title = "Synapse · La vie du campus";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getCatalogue({ pageSize: HOME_EVENTS }, { signal: controller.signal })
      .then((data) => setResult({ attempt, data, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") setResult({ attempt, data: null, error });
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getCategories({ signal: controller.signal })
      .then((data) => setCategoryCount(Array.isArray(data) ? data.length : null))
      .catch(() => {
        // Chiffre facultatif.
      });
    return () => controller.abort();
  }, []);

  const loading = result.attempt !== attempt;
  const minimumInitialLoading = useMinimumLoadingDuration(loading && attempt === 0);
  const showPreloader = loading || minimumInitialLoading;
  const events = result.data?.results ?? [];
  const total = result.data?.count ?? 0;
  const next = events[0];

  return (
    <div className="home-page">
      <SiteHeader />

      {showPreloader ? (
        <main className="home home--loading" aria-busy="true">
          <BrandPreloader
            className="brand-preloader--page"
            label="Chargement de la page d'accueil…"
          />
        </main>
      ) : (
        <main className="home">
          <section className="home-hero" aria-labelledby="home-title">
            <div className="home-hero__text">
              <p className="home-hero__tag">
                <SparklesIcon />
                <span>Événements de la vie universitaire</span>
              </p>
              <h1 id="home-title" className="home-hero__title">
                Toute la vie du <em className="home-hero__highlight">campus</em>, au
                même endroit.
              </h1>
              <p className="home-hero__lead">
                Découvrez les événements, inscrivez-vous en un clic et posez vos
                questions à Campus AI.
              </p>

              <ul className="home-hero__stats">
                <li>
                  <CalendarIcon />
                  <span>
                    <strong>{total}</strong> événement
                    {total > 1 ? "s" : ""} à venir
                  </span>
                </li>
                <li>
                  <TagIcon />
                  <span>
                    <strong>{categoryCount ?? "…"}</strong> catégories
                  </span>
                </li>
                <li>
                  <CheckIcon />
                  <span>Inscription en un clic</span>
                </li>
              </ul>
            </div>

            <div className="home-hero__visual">
              <span className="home-hero__halo" aria-hidden="true" />
              <HeroSlideshow className="home-hero__photo" />

              {next && <NextEventCard event={next} />}
            </div>
          </section>

          <section
            id="evenements"
            className="home-events"
            aria-labelledby="events-title"
          >
            <div className="home-events__head">
              <h2 id="events-title" className="home-section-title">
                Événements à venir
              </h2>
              <Link className="home-events__more" to="/evenements">
                Tous les événements <ArrowRightIcon />
              </Link>
            </div>
            {result.error && (
              <div className="home-events__alert" role="alert">
                <p>Erreur : impossible de charger les événements.</p>
                <button
                  type="button"
                  className="home-events__retry"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Réessayer
                </button>
              </div>
            )}
            {!result.error && events.length === 0 && (
              <p className="home-events__empty">
                Aucun événement à venir pour le moment.
              </p>
            )}
            {events.length > 0 && (
              <ul className="tile-grid">
                {events.map((evenement) => (
                  <li key={evenement.id}>
                    <EventTile evenement={evenement} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="home-organizer" aria-labelledby="organizer-title">
            <div>
              <h2 id="organizer-title" className="home-organizer__title">
                Vous organisez des événements ?
              </h2>
              <p className="home-organizer__text">
                Créez, modifiez et suivez vos événements depuis l'espace organisateur.
                Chaque événement est publié après validation par l'administrateur.
              </p>
            </div>
            <Link to="/organisateur/connexion" className="home-organizer__button">
              <BuildingIcon />
              <span>Espace organisateur</span>
            </Link>
          </section>
        </main>
      )}

      <SiteFooter />
    </div>
  );
}

function NextEventCard({ event }) {
  const { day } = formatEventDate(event.date_debut);
  return (
    <Link className="home-next" to={`/evenements/${event.id}`}>
      <span className="home-next__label">
        <CalendarIcon />
        <span>Prochain événement</span>
      </span>
      <span className="home-next__title">{event.titre}</span>
      <span className="home-next__meta">
        {day} · {event.lieu}
      </span>
      <SeatsGauge className="home-next__gauge" filled={filledRatio(event)} />
      <span className="home-next__seats">{capacityLabel(event)}</span>
    </Link>
  );
}
