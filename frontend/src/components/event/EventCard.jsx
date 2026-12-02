import { Link } from "react-router";
import campusPhoto from "../../assets/campus-fpk.jpg";
import { capacityLabel as capacityText, filledRatio } from "./capacity";
import { formatEventPrice } from "./eventFormat";
import "./EventCard.css";

/** Nombre de piliers de la colonnade de capacité (docs/design-tokens.md, section 4). */
const CARD_PILLARS = 20;

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** « Jeu. 12 nov. », comme sur la maquette du catalogue. */
function shortDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const text = dayFormat.format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Carte d'événement partagée : aperçu en direct du formulaire (US07, US08),
 * catalogue (US04) et page d'accueil.
 *
 * - `title`, `place`, `category`, `date` : textes affichés (`category`
 *   facultatif) ; `dateTime` : date ISO de l'élément <time>, si connue ;
 *   `placeWithDate` répète le lieu après la date (« Jeu. 12 nov. · Salle 3 »).
 * - `filled` : part des piliers remplis, de 0 à 1 (places occupées).
 * - `capacityLabel` : texte sous la colonnade (« 18 places restantes »,
 *   « Complet »…), seule information de capacité lue par les lecteurs
 *   d'écran (les piliers sont décoratifs).
 * - `to` : lien de la carte (le titre est le lien, toute la carte est cliquable).
 * - `headingLevel` : niveau du titre (3 par défaut).
 * - `image` : URL de la photo (photo du campus par défaut) ;
 *   `imageAlt` : texte de l'image (vide : image décorative).
 * Les autres propriétés (data-testid…) sont passées à l'<article>.
 */
export default function EventCard({
  title,
  place,
  category,
  date,
  dateTime,
  placeWithDate = false,
  filled = 0,
  capacityLabel,
  to,
  headingLevel = 3,
  image,
  priceLabel,
  imageAlt = "",
  ...rest
}) {
  const Heading = `h${headingLevel}`;
  const filledPillars = Math.round(Math.min(Math.max(filled, 0), 1) * CARD_PILLARS);

  return (
    <article className={to ? "event-card event-card--link" : "event-card"} {...rest}>
      <div className="event-card__media">
        <img
          className="event-card__image"
          src={image || campusPhoto}
          alt={imageAlt}
          loading="lazy"
        />
        <span className="event-card__place">{place}</span>
      </div>
      {(category || priceLabel) && (
        <div className="event-card__tags">
          {category && <span className="event-card__tag">{category}</span>}
          {priceLabel && (
            <span className="event-card__tag event-card__tag--paid">
              Payant · {priceLabel}
            </span>
          )}
        </div>
      )}
      <Heading className="event-card__title">
        {to ? (
          <Link className="event-card__link" to={to}>
            {title}
          </Link>
        ) : (
          title
        )}
      </Heading>
      <p className="event-card__date">
        {dateTime ? <time dateTime={dateTime}>{date}</time> : date}
        {placeWithDate && place && ` · ${place}`}
      </p>
      <div className="event-card__pillars" aria-hidden="true">
        {Array.from({ length: CARD_PILLARS }, (_, index) => (
          <span
            key={index}
            className={
              index < filledPillars
                ? "event-card__pillar event-card__pillar--filled"
                : "event-card__pillar"
            }
          />
        ))}
      </div>
      <p className="event-card__capacity">{capacityLabel}</p>
    </article>
  );
}

/**
 * Carte d'un événement renvoyé par GET /api/evenements/ (US04), menant à sa
 * page de détail /evenements/<id> (US05).
 *
 * « Complet » si l'événement est COMPLET ou n'a plus de place ; sinon les
 * places restantes calculées par l'API (null : capacité non limitée).
 */
export function PublishedEventCard({ evenement, headingLevel, ...rest }) {
  const { id, titre, lieu, date_debut } = evenement;

  return (
    <EventCard
      title={titre}
      place={lieu}
      category={evenement.categories?.[0]?.nom}
      date={shortDate(date_debut)}
      dateTime={date_debut}
      placeWithDate
      filled={filledRatio(evenement)}
      capacityLabel={capacityText(evenement)}
      to={`/evenements/${id}`}
      image={evenement.image_url}
      priceLabel={evenement.is_paid ? formatEventPrice(evenement.prix) : ""}
      headingLevel={headingLevel}
      {...rest}
    />
  );
}
