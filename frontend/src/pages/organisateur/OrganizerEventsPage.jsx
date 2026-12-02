import { useEffect, useState } from "react";
import { Link } from "react-router";
import EventImage from "../../components/event/EventImage";
import { formatEventDate, formatEventPrice } from "../../components/event/eventFormat";
import { SearchIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getMesEvenements } from "../../services/espaces";
import { useLoader } from "./helpers";
import { FillGauge, LoadError, StatusChip } from "./shared";
import "./OrganizerPages.css";

const FILTERS = [
  { key: "tous", label: "Tous", statuts: null },
  { key: "publie", label: "Publié", statuts: ["PUBLIE", "COMPLET", "EN_COURS"] },
  { key: "attente", label: "En attente", statuts: ["EN_ATTENTE"] },
  { key: "brouillon", label: "Brouillon", statuts: ["BROUILLON"] },
  { key: "termine", label: "Terminé", statuts: ["TERMINE", "ANNULE"] },
];

const load = (signal) => getMesEvenements({ signal });

function normalize(text) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * « Mes événements » de l'organisateur : /organisateur/evenements.
 * Recherche, filtres par statut, inscrits, statut (et motif de refus),
 * accès à la modification et aux participants.
 */
export default function OrganizerEventsPage() {
  const events = useLoader(load);
  const [filter, setFilter] = useState("tous");
  const [query, setQuery] = useState("");

  useEffect(() => {
    document.title = "Mes événements · Synapse";
  }, []);

  const all = Array.isArray(events.data) ? events.data : [];
  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f.key,
      f.statuts ? all.filter((e) => f.statuts.includes(e.statut)).length : all.length,
    ]),
  );
  const current = FILTERS.find((f) => f.key === filter);
  const needle = normalize(query.trim());
  const shown = all.filter(
    (e) =>
      (!current.statuts || current.statuts.includes(e.statut)) &&
      (!needle || normalize(`${e.titre} ${e.lieu}`).includes(needle)),
  );

  return (
    <SpaceLayout space="organisateur">
      <SpaceHeader
        title="Mes événements"
        lead="Suivez le statut, les inscriptions et modifiez chaque événement."
        actions={
          <Link className="btn btn--primary" to="/organisateur/evenements/nouveau">
            <span aria-hidden="true">+</span> Créer un événement
          </Link>
        }
      />

      <div className="search-field">
        <SearchIcon />
        <input
          type="search"
          aria-label="Rechercher dans mes événements"
          placeholder="Rechercher dans mes événements"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="tabs" role="group" aria-label="Filtrer par statut">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="tabs__tab"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label} ({counts[f.key]})
          </button>
        ))}
      </div>

      {events.loading && <div className="skeleton org-skeleton" role="status" />}
      {events.error && (
        <LoadError
          text="impossible de charger vos événements."
          onRetry={events.reload}
        />
      )}
      {!events.loading && !events.error && shown.length === 0 && (
        <div className="panel">
          <p className="muted">
            {all.length === 0
              ? "Vous n'avez pas encore créé d'événement."
              : "Aucun événement ne correspond."}
          </p>
        </div>
      )}

      <ul className="event-rows">
        {shown.map((evenement) => {
          const { day } = formatEventDate(evenement.date_debut);
          const date = day ? day.replace(/^\S+\s/, "") : "Date à définir";
          return (
            <li key={evenement.id} className="panel event-row">
              <EventImage src={evenement.image_url} className="event-row__img" />
              <div className="event-row__text">
                {evenement.categories?.[0] && (
                  <span className="chip chip--sand">{evenement.categories[0].nom}</span>
                )}
                {evenement.is_paid && (
                  <span className="chip chip--sand">
                    Payant · {formatEventPrice(evenement.prix)}
                  </span>
                )}
                <h2 className="event-row__title">{evenement.titre}</h2>
                <p className="muted">
                  {date} · {evenement.lieu}
                </p>
                {evenement.motif_refus && (
                  <p className="event-row__refus">
                    Motif du refus : {evenement.motif_refus}
                  </p>
                )}
              </div>
              <FillGauge evenement={evenement} />
              <StatusChip statut={evenement.statut} />
              <div className="event-row__actions">
                <Link
                  className="btn"
                  to={`/organisateur/evenements/${evenement.id}/modifier`}
                  aria-label={`Modifier ${evenement.titre}`}
                >
                  Modifier
                </Link>
                <Link
                  className="btn btn--primary"
                  to={`/organisateur/evenements/${evenement.id}/participants`}
                  aria-label={`Participants : ${evenement.titre}`}
                >
                  Participants
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </SpaceLayout>
  );
}
