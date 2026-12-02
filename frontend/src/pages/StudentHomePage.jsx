import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/useAuth";
import EventImage from "../components/event/EventImage";
import {
  dateBadge,
  dayKey,
  formatEventDate,
  hourLabel,
  isPast,
  longDay,
} from "../components/event/eventFormat";
import EventTile from "../components/event/EventTile";
import { capacityLabel } from "../components/event/capacity";
import { ArrowRightIcon, ChatIcon, SparklesIcon } from "../components/icons";
import BrandPreloader from "../components/layout/BrandPreloader";
import useMinimumLoadingDuration from "../components/layout/useMinimumLoadingDuration";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import { getCatalogue, getRecommandations } from "../services/evenements";
import { getMesInscriptions } from "../services/inscriptions";
import { getPreferences } from "../services/preferences";
import "./StudentHomePage.css";

const WEEK_DAYS = 7;

/**
 * Charge une ressource au montage : { loading, data, error }.
 * `load(signal)` renvoie une promesse ; les erreurs sont gardées, pas levées.
 */
function useResource(load, enabled) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    if (!enabled) return undefined;

    const controller = new AbortController();
    load(controller.signal)
      .then((data) => setState({ loading: false, data, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError")
          setState({ loading: false, data: null, error });
      });
    return () => controller.abort();
  }, [enabled, load]);
  return state;
}

const loadRecommandations = (signal) => getRecommandations(6, { signal });
const loadPreferences = (signal) => getPreferences({ signal });
const loadInscriptions = (signal) => getMesInscriptions({ signal });
const loadWeek = (signal) => {
  const today = new Date();
  const end = new Date(today);
  end.setDate(today.getDate() + WEEK_DAYS - 1);
  return getCatalogue({ du: dayKey(today), au: dayKey(end), pageSize: 50 }, { signal });
};

/** Les 7 prochains jours, avec leurs événements. */
function weekDays(events) {
  const today = new Date();
  return Array.from({ length: WEEK_DAYS }, (_, offset) => {
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + offset,
    );
    const key = dayKey(date);
    return {
      key,
      date,
      label: new Intl.DateTimeFormat("fr-FR", { weekday: "short" })
        .format(date)
        .replace(".", ""),
      events: events.filter((event) => dayKey(event.date_debut) === key),
    };
  });
}

/**
 * Accueil de l'étudiant connecté : /accueil (maquette « Bonjour Amina »).
 * Recommandations (GET /api/evenements/recommandes/), semaine sur le campus
 * (catalogue des 7 prochains jours), prochaines inscriptions et Campus AI.
 */
export default function StudentHomePage({ sessionLoading = false }) {
  const { user } = useAuth();
  const recommandations = useResource(loadRecommandations, !sessionLoading);
  const preferences = useResource(loadPreferences, !sessionLoading);
  const inscriptions = useResource(loadInscriptions, !sessionLoading);
  const week = useResource(loadWeek, !sessionLoading);

  useEffect(() => {
    document.title = "Accueil · Synapse";
  }, []);

  const recommended = recommandations.data ?? [];
  const interests = preferences.data?.centres_interet ?? [];
  const quizDone = preferences.data && preferences.data.statut_quiz === "COMPLETE";
  const resourcesLoading =
    recommandations.loading ||
    preferences.loading ||
    inscriptions.loading ||
    week.loading;
  const loading = useMinimumLoadingDuration(sessionLoading || resourcesLoading);

  return (
    <div className="page">
      <SiteHeader />
      {loading ? (
        <main className="student-home student-home--loading" aria-busy="true">
          <BrandPreloader
            className="brand-preloader--page"
            label="Chargement de l'accueil étudiant…"
          />
        </main>
      ) : (
        <main className="student-home">
          <section className="welcome" aria-labelledby="welcome-title">
            <span className="welcome__circle" aria-hidden="true" />
            <div className="welcome__text">
              <h1 id="welcome-title" className="welcome__title">
                Bonjour {user?.first_name}
              </h1>
              <p className="welcome__lead">
                {recommandations.loading
                  ? "Nous préparons vos recommandations…"
                  : recommended.length > 0
                    ? `${recommended.length} événement${recommended.length > 1 ? "s" : ""} recommandé${recommended.length > 1 ? "s" : ""} pour vous cette semaine.`
                    : "De nouveaux événements arrivent bientôt."}
              </p>
              {interests.length > 0 ? (
                <div className="welcome__interests">
                  <span>Vos centres d'intérêt :</span>
                  <ul>
                    {interests.map((centre) => (
                      <li key={centre.id} className="chip chip--white">
                        {centre.nom}
                      </li>
                    ))}
                  </ul>
                  <Link className="welcome__link" to="/profil">
                    Modifier
                  </Link>
                </div>
              ) : (
                !preferences.loading &&
                !quizDone && (
                  <Link className="welcome__link" to="/bienvenue?retour=%2Faccueil">
                    Personnaliser mes recommandations
                  </Link>
                )
              )}
            </div>
            <Link className="welcome__cta" to="/evenements">
              <span>Explorer le catalogue</span>
              <ArrowRightIcon />
            </Link>
          </section>

          <section className="home-block" aria-labelledby="reco-title">
            <div className="home-block__head">
              <div>
                <h2 id="reco-title" className="section-title">
                  Recommandés pour vous
                </h2>
                <p className="home-block__lead">
                  Sélectionnés d'après votre filière et vos centres d'intérêt.
                </p>
              </div>
              <Link className="home-block__more" to="/evenements">
                Tous les événements <ArrowRightIcon />
              </Link>
            </div>
            {recommandations.loading && (
              <ul className="tile-grid" aria-hidden="true">
                {[0, 1, 2].map((n) => (
                  <li key={n} className="skeleton student-home__tile-skeleton" />
                ))}
              </ul>
            )}
            {recommandations.error && (
              <p className="home-block__empty" role="alert">
                Erreur : impossible de charger vos recommandations. Réessayez plus tard.
              </p>
            )}
            {!recommandations.loading &&
              !recommandations.error &&
              recommended.length === 0 && (
                <p className="home-block__empty">
                  Aucune recommandation pour le moment : vous êtes déjà inscrit(e)
                  partout !
                </p>
              )}
            {recommended.length > 0 && (
              <ul className="tile-grid">
                {recommended.slice(0, 6).map((evenement) => (
                  <li key={evenement.id}>
                    <EventTile evenement={evenement} raison={evenement.raison} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <WeekOnCampus state={week} />

          <div className="student-home__duo">
            <UpcomingInscriptions state={inscriptions} />
            <section className="campus-ai" aria-labelledby="campus-ai-title">
              <span className="campus-ai__circle" aria-hidden="true" />
              <h2 id="campus-ai-title" className="campus-ai__title">
                <SparklesIcon />
                Campus AI Assistant
              </h2>
              <p className="campus-ai__text">
                Posez vos questions en langage naturel sur les événements.
              </p>
              <p className="campus-ai__soon">
                <ChatIcon />
                <span>Bientôt disponible</span>
              </p>
            </section>
          </div>
        </main>
      )}
      <SiteFooter />
    </div>
  );
}

function WeekOnCampus({ state }) {
  const days = weekDays(state.data?.results ?? []);
  const firstBusy = days.findIndex((day) => day.events.length > 0);
  const [selected, setSelected] = useState(null);
  const index = selected ?? (firstBusy >= 0 ? firstBusy : 0);
  const day = days[index];
  const max = Math.max(1, ...days.map((d) => d.events.length));
  const label = day.date.toLocaleDateString("fr-FR", { weekday: "long" });

  return (
    <section className="week" aria-labelledby="week-title">
      <div className="week__chart">
        <h2 id="week-title" className="section-title">
          Cette semaine sur le campus
        </h2>
        <p className="home-block__lead">
          {state.loading
            ? "Chargement de la semaine…"
            : `${day.label.charAt(0).toUpperCase()}${day.label.slice(1)} : ${day.events.length} événement${day.events.length > 1 ? "s" : ""}. Choisissez un pilier pour changer de jour.`}
        </p>
        <div className="week__temple">
          <svg
            className="week__roof"
            viewBox="0 0 700 60"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0 60 L350 0 L700 60 Z" />
          </svg>
          <div className="week__pillars" role="group" aria-label="Jours de la semaine">
            {days.map((item, position) => (
              <button
                key={item.key}
                type="button"
                className={
                  position === index ? "week__pillar is-active" : "week__pillar"
                }
                aria-pressed={position === index}
                onClick={() => setSelected(position)}
              >
                <span
                  className="week__bar"
                  style={{ height: `${28 + (item.events.length / max) * 72}%` }}
                  aria-hidden="true"
                >
                  {item.events.length > 0 && (
                    <span className="week__count">{item.events.length}</span>
                  )}
                </span>
                <span className="week__day">
                  {item.label}
                  <span className="visually-hidden">
                    {" "}
                    {item.date.getDate()}, {item.events.length} événement(s)
                  </span>
                </span>
              </button>
            ))}
          </div>
          <span className="week__base" aria-hidden="true" />
        </div>
      </div>

      <div className="week__detail" aria-live="polite">
        <p className="week__date">{longDay(day.date.toISOString()).toUpperCase()}</p>
        {day.events.length === 0 && !state.loading && (
          <p className="home-block__empty">Pas d'événement ce jour-là.</p>
        )}
        <ul className="week__events">
          {day.events.slice(0, 3).map((evenement) => (
            <li key={evenement.id}>
              <Link className="week-event" to={`/evenements/${evenement.id}`}>
                <EventImage src={evenement.image_url} className="week-event__img" />
                <span className="week-event__text">
                  {evenement.categories?.[0] && (
                    <span className="chip chip--sand">
                      {evenement.categories[0].nom}
                    </span>
                  )}
                  <strong>{evenement.titre}</strong>
                  <small>
                    {hourLabel(evenement.date_debut)} · {evenement.lieu} ·{" "}
                    {capacityLabel(evenement)}
                  </small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {day.events.length > 0 && (
          <Link className="week__all" to={`/evenements?du=${day.key}&au=${day.key}`}>
            Voir tous les événements du {label}
          </Link>
        )}
      </div>
    </section>
  );
}

function UpcomingInscriptions({ state }) {
  const upcoming = (state.data ?? [])
    .filter(
      (inscription) =>
        ["CONFIRMEE", "LISTE_ATTENTE"].includes(inscription.statut) &&
        !isPast(inscription.evenement?.date_debut),
    )
    .sort((a, b) => a.evenement.date_debut.localeCompare(b.evenement.date_debut))
    .slice(0, 3);

  return (
    <section className="upcoming" aria-labelledby="upcoming-title">
      <div className="home-block__head">
        <h2 id="upcoming-title" className="section-title">
          Mes prochaines inscriptions
        </h2>
        <Link className="home-block__more" to="/mes-inscriptions">
          Tout voir
        </Link>
      </div>
      {state.loading && <p className="home-block__empty">Chargement…</p>}
      {state.error && (
        <p className="home-block__empty" role="alert">
          Erreur : impossible de charger vos inscriptions.
        </p>
      )}
      {!state.loading && !state.error && upcoming.length === 0 && (
        <p className="home-block__empty">
          Aucune inscription à venir.{" "}
          <Link className="welcome__link" to="/evenements">
            Trouver un événement
          </Link>
        </p>
      )}
      <ul className="upcoming__list">
        {upcoming.map((inscription) => {
          const { evenement } = inscription;
          const badge = dateBadge(evenement.date_debut);
          const { day, hour } = formatEventDate(evenement.date_debut);
          return (
            <li key={inscription.id} className="upcoming__item">
              <span className="date-badge" aria-hidden="true">
                <strong>{badge.number}</strong>
                <span>{badge.month}</span>
              </span>
              <div className="upcoming__text">
                <Link className="upcoming__title" to={`/evenements/${evenement.id}`}>
                  {evenement.titre}
                </Link>
                <p>
                  {day} · {hour} · {evenement.lieu}
                </p>
              </div>
              {inscription.statut === "CONFIRMEE" ? (
                <span className="chip chip--teal">Confirmée</span>
              ) : (
                <span className="chip chip--sand">
                  Liste d'attente
                  {inscription.position_liste_attente
                    ? ` · position ${inscription.position_liste_attente}`
                    : ""}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
