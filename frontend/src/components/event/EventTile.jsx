import { Link } from "react-router";
import { CalendarIcon, MapPinIcon, SparklesIcon } from "../icons";
import { capacityLabel, filledRatio, isComplet } from "./capacity";
import EventImage from "./EventImage";
import { formatEventDate, formatEventPrice } from "./eventFormat";
import FavoriteButton from "./FavoriteButton";
import SeatsGauge from "./SeatsGauge";
import "./EventTile.css";

/**
 * Carte d'un événement publié (maquettes : accueil, recommandations,
 * favoris, événements similaires) : photo, catégorie, cœur, date, lieu,
 * jauge des places et bouton « Voir » (ou « Liste d'attente » si complet),
 * qui mènent à /evenements/<id>.
 *
 * `evenement` : élément de GET /api/evenements/ ; `raison` : motif de la
 * recommandation (« Pour vous : … ») ; `headingLevel` : niveau du titre.
 */
export default function EventTile({ evenement, raison, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  const { day, hour } = formatEventDate(evenement.date_debut);
  const complet = isComplet(evenement);
  const titleId = `event-tile-${evenement.id}`;
  const category = evenement.categories?.[0]?.nom;
  const payant = evenement.is_paid === true;
  const to = `/evenements/${evenement.id}`;

  return (
    <article className="event-tile" aria-labelledby={titleId}>
      <div className="event-tile__media">
        <EventImage src={evenement.image_url} className="event-tile__img" />
        {category && <span className="event-tile__category">{category}</span>}
        {payant && (
          <span className="event-tile__paid">
            Payant · {formatEventPrice(evenement.prix)}
          </span>
        )}
        <FavoriteButton evenement={evenement} className="event-tile__favorite" />
      </div>

      <div className="event-tile__body">
        {raison && (
          <p className="event-tile__reason">
            <SparklesIcon />
            <span>Pour vous : {raison}</span>
          </p>
        )}
        <p className="event-tile__date">
          <CalendarIcon />
          <time dateTime={evenement.date_debut}>
            <strong>{day}</strong> · {hour}
          </time>
        </p>
        <Heading id={titleId} className="event-tile__title">
          <Link className="event-tile__title-link" to={to}>
            {evenement.titre}
          </Link>
        </Heading>
        <p className="event-tile__place">
          <MapPinIcon />
          <span>{evenement.lieu}</span>
        </p>

        <SeatsGauge filled={filledRatio(evenement)} />

        <div className="event-tile__footer">
          <span className="event-tile__seats">{capacityLabel(evenement)}</span>
          <Link
            className={
              complet
                ? "event-tile__action event-tile__action--outline"
                : "event-tile__action"
            }
            to={to}
            aria-label={`${complet ? (payant ? "Complet" : "Liste d'attente") : "Voir"} : ${evenement.titre}`}
            tabIndex={-1}
          >
            {complet ? (payant ? "Complet" : "Liste d'attente") : "Voir"}
          </Link>
        </div>
      </div>
    </article>
  );
}
