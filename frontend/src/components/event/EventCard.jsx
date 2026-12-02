import { useState } from "react";
import { Link } from "react-router";
import { CalendarIcon, HeartIcon, MapPinIcon, SparklesIcon } from "../icons";
import { formatEventDate, seatsLabel } from "./eventFormat";
import SeatsGauge from "./SeatsGauge";
import "./EventCard.css";

/**
 * Carte d'un événement à venir (page d'accueil publique).
 * « Voir » et « Liste d'attente » mènent pour l'instant au choix de
 * connexion : la page de détail d'un événement n'existe pas encore.
 */
export default function EventCard({ event }) {
  const [favorite, setFavorite] = useState(false);
  const { day, hour } = formatEventDate(event.date_debut);
  const full = event.places_restantes <= 0;
  const titleId = `event-${event.id}-title`;

  return (
    <article className="event-tile" aria-labelledby={titleId}>
      <div
        className={
          event.image
            ? "event-tile__media"
            : "event-tile__media event-tile__media--plain"
        }
      >
        {event.image ? (
          <img className="event-tile__img" src={event.image} alt="" />
        ) : (
          <SparklesIcon className="event-tile__sparkle" />
        )}
        <span className="event-tile__category">{event.categorie}</span>
        <button
          type="button"
          className="event-tile__favorite"
          aria-pressed={favorite}
          aria-label={`Ajouter « ${event.titre} » aux favoris`}
          onClick={() => setFavorite((value) => !value)}
        >
          <HeartIcon />
        </button>
      </div>

      <div className="event-tile__body">
        <p className="event-tile__date">
          <CalendarIcon />
          <time dateTime={event.date_debut}>
            <strong>{day}</strong> · {hour}
          </time>
        </p>
        <h3 id={titleId} className="event-tile__title">
          {event.titre}
        </h3>
        <p className="event-tile__place">
          <MapPinIcon />
          <span>{event.lieu}</span>
        </p>

        <SeatsGauge
          capacite={event.capacite}
          placesRestantes={event.places_restantes}
        />

        <div className="event-tile__footer">
          <span className="event-tile__seats">
            {seatsLabel(event.places_restantes)}
          </span>
          {full ? (
            <Link
              to="/connexion/choix"
              className="event-tile__action event-tile__action--outline"
              aria-label={`Liste d'attente : ${event.titre}`}
            >
              Liste d'attente
            </Link>
          ) : (
            <Link
              to="/connexion/choix"
              className="event-tile__action"
              aria-label={`Voir ${event.titre}`}
            >
              Voir
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
