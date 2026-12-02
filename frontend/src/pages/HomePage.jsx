import { useEffect } from "react";
import { Link } from "react-router";
import campusPhoto from "../assets/campus-fpk.jpg";
import EventCard from "../components/event/EventCard";
import SeatsGauge from "../components/event/SeatsGauge";
import { formatEventDate, seatsLabel } from "../components/event/eventFormat";
import {
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  SearchIcon,
  SparklesIcon,
  TagIcon,
} from "../components/icons";
import SiteFooter from "../components/site/SiteFooter";
import SiteHeader from "../components/site/SiteHeader";
import { EVENEMENTS_A_VENIR } from "../data/evenementsAVenir";
import "./HomePage.css";

/**
 * Page d'accueil publique (maquette Synapse) : présentation, prochain
 * événement, événements à venir et accès à l'espace organisateur.
 * Les événements sont provisoires, voir src/data/evenementsAVenir.js.
 */
export default function HomePage() {
  const events = [...EVENEMENTS_A_VENIR].sort((a, b) =>
    a.date_debut.localeCompare(b.date_debut),
  );
  const next = events[0];
  const categoryCount = new Set(events.map((event) => event.categorie)).size;

  useEffect(() => {
    document.title = "Synapse · La vie du campus";
  }, []);

  return (
    <div className="home-page">
      <SiteHeader />

      <main className="home">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero__text">
            <p className="home-hero__tag">
              <SparklesIcon />
              <span>Événements de la vie universitaire</span>
            </p>
            <h1 id="home-title" className="home-hero__title">
              Toute la vie du <em className="home-hero__highlight">campus</em>, au même
              endroit.
            </h1>
            <p className="home-hero__lead">
              Découvrez les événements, inscrivez-vous en un clic et posez vos questions
              à Campus AI.
            </p>

            <ul className="home-hero__stats">
              <li>
                <CalendarIcon />
                <span>
                  <strong>{events.length}</strong> événements à venir
                </span>
              </li>
              <li>
                <TagIcon />
                <span>
                  <strong>{categoryCount}</strong> catégories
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
            <figure className="home-hero__photo">
              <img
                src={campusPhoto}
                alt="Bâtiment de la Faculté polydisciplinaire de Khouribga"
              />
            </figure>

            <p className="home-hero__ai" aria-hidden="true">
              <span className="home-hero__ai-icon">
                <SearchIcon />
              </span>
              <span>
                <strong>Campus AI</strong>
                <small>Posez vos questions</small>
              </span>
            </p>

            {next && <NextEventCard event={next} />}
          </div>
        </section>

        <section id="evenements" className="home-events" aria-labelledby="events-title">
          <h2 id="events-title" className="home-section-title">
            Événements à venir
          </h2>
          <ul className="home-events__grid">
            {events.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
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

      <SiteFooter />
    </div>
  );
}

function NextEventCard({ event }) {
  const { day } = formatEventDate(event.date_debut);
  return (
    <div className="home-next">
      <p className="home-next__label">
        <CalendarIcon />
        <span>Prochain événement</span>
      </p>
      <p className="home-next__title">{event.titre}</p>
      <p className="home-next__meta">
        {day} · {event.lieu}
      </p>
      <SeatsGauge
        className="home-next__gauge"
        capacite={event.capacite}
        placesRestantes={event.places_restantes}
      />
      <p className="home-next__seats">{seatsLabel(event.places_restantes)}</p>
    </div>
  );
}
