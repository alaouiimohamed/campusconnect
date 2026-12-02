import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import ConfirmDialog from "../../components/dialog/ConfirmDialog";
import { formatEventDate, shortDate } from "../../components/event/eventFormat";
import SeatsGauge from "../../components/event/SeatsGauge";
import { CheckIcon, SearchIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import {
  getMesEvenements,
  getParticipants,
  retirerParticipant,
} from "../../services/espaces";
import {
  INSCRIPTION_STATUTS,
  downloadCsv,
  initialsOf,
  shortName,
  useLoader,
} from "./helpers";
import { FillGauge, LoadError, StatusChip } from "./shared";
import "./OrganizerPages.css";

const FILTERS = [
  { key: "tous", label: "Tous" },
  { key: "CONFIRMEE", label: "Confirmée" },
  { key: "LISTE_ATTENTE", label: "Liste d'attente" },
  { key: "ANNULEE", label: "Annulée" },
];

/**
 * Participants : /organisateur/participants (choix de l'événement) et
 * /organisateur/evenements/<id>/participants (inscrits de l'événement).
 */
export default function ParticipantsPage() {
  const { id } = useParams();
  useEffect(() => {
    document.title = "Participants · Synapse";
  }, []);
  return (
    <SpaceLayout space="organisateur">
      {id ? <EventParticipants key={id} id={id} /> : <EventPicker />}
    </SpaceLayout>
  );
}

const loadEvents = (signal) => getMesEvenements({ signal });

/** Liste des événements (hors brouillons) pour choisir celui à consulter. */
export function EventPicker({
  to = (e) => `/organisateur/evenements/${e.id}/participants`,
}) {
  const events = useLoader(loadEvents);
  const list = (Array.isArray(events.data) ? events.data : []).filter(
    (e) => e.statut !== "BROUILLON",
  );
  return (
    <>
      <SpaceHeader
        title="Participants"
        lead="Choisissez un événement pour voir ses inscrits."
      />
      {events.loading && <div className="skeleton org-skeleton" role="status" />}
      {events.error && (
        <LoadError
          text="impossible de charger vos événements."
          onRetry={events.reload}
        />
      )}
      {!events.loading && !events.error && list.length === 0 && (
        <p className="panel muted">Aucun événement soumis ou publié pour le moment.</p>
      )}
      <ul className="picker">
        {list.map((evenement) => (
          <li key={evenement.id}>
            <Link className="panel picker__item" to={to(evenement)}>
              <span>
                <strong>{evenement.titre}</strong>
                <span className="muted">
                  {formatEventDate(evenement.date_debut).day} · {evenement.lieu}
                </span>
              </span>
              <FillGauge evenement={evenement} />
              <StatusChip statut={evenement.statut} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function EventParticipants({ id }) {
  const data = useLoader((signal) => getParticipants(id, { signal }), [id]);
  const [filter, setFilter] = useState("tous");
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const messageRef = useRef(null);

  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  if (data.loading) return <div className="skeleton org-skeleton" role="status" />;
  if (data.error) {
    return (
      <>
        <SpaceHeader title="Participants" />
        <LoadError
          text={
            data.error.status === 404
              ? "événement introuvable."
              : data.error.status === 403
                ? "cet événement ne vous appartient pas."
                : "impossible de charger les participants."
          }
          onRetry={
            data.error.status >= 500 || data.error.isNetworkError ? data.reload : null
          }
        />
        <Link className="btn" to="/organisateur/participants">
          Choisir un autre événement
        </Link>
      </>
    );
  }

  const { evenement, participants } = data.data;
  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f.key,
      f.key === "tous"
        ? participants.length
        : participants.filter((p) => p.statut === f.key).length,
    ]),
  );
  const needle = query.trim().toLowerCase();
  const shown = participants.filter(
    (p) =>
      (filter === "tous" || p.statut === filter) &&
      (!needle ||
        `${p.etudiant.first_name} ${p.etudiant.last_name} ${p.etudiant.email} ${p.etudiant.parcours}`
          .toLowerCase()
          .includes(needle)),
  );
  const { day } = formatEventDate(evenement.date_debut);

  function exportCsv() {
    downloadCsv(`participants-${evenement.id}.csv`, [
      [
        "Nom",
        "Prénom",
        "E-mail",
        "Parcours",
        "Inscrit le",
        "Statut",
        "Position d'attente",
      ],
      ...participants.map((p) => [
        p.etudiant.last_name,
        p.etudiant.first_name,
        p.etudiant.email,
        p.etudiant.parcours,
        new Date(p.date_inscription).toLocaleString("fr-FR"),
        INSCRIPTION_STATUTS[p.statut]?.label ?? p.statut,
        p.position_liste_attente ?? "",
      ]),
    ]);
  }

  async function confirmRemove() {
    if (busy) return;
    setBusy(true);
    const name = shortName(removing.etudiant);
    try {
      await retirerParticipant(evenement.id, removing.id);
      setMessage({ type: "success", text: `${name} a été retiré(e) de l'événement.` });
    } catch (error) {
      const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
      setMessage({
        type: "error",
        text: detail || "Le retrait n'a pas pu être enregistré.",
      });
    } finally {
      setBusy(false);
      setRemoving(null);
      data.reload();
    }
  }

  return (
    <>
      <SpaceHeader
        title="Participants"
        lead={`${evenement.titre} · ${day} · ${evenement.lieu}`}
        actions={
          <>
            <Link
              className="btn"
              to={`/organisateur/liste-attente?evenement=${evenement.id}`}
            >
              Liste d'attente
            </Link>
            <button type="button" className="btn" onClick={exportCsv}>
              Exporter (CSV)
            </button>
          </>
        }
      />

      {message && (
        <p
          ref={messageRef}
          tabIndex={-1}
          className={message.type === "success" ? "success-box" : "alert-box"}
          role={message.type === "success" ? "status" : "alert"}
        >
          {message.type === "success" && <CheckIcon />}
          <span>
            {message.type === "error" && "Erreur : "}
            {message.text}
          </span>
        </p>
      )}

      <section className="panel big-gauge" aria-label="Places confirmées">
        <p className="big-gauge__value">
          <strong>
            {evenement.confirmees}
            {Number.isInteger(evenement.capacite) && ` / ${evenement.capacite}`}
          </strong>
          <span>places confirmées</span>
        </p>
        <SeatsGauge
          filled={evenement.capacite ? evenement.confirmees / evenement.capacite : 0}
          className="big-gauge__bar"
        />
      </section>

      <div className="search-field">
        <SearchIcon />
        <input
          type="search"
          aria-label="Rechercher un participant"
          placeholder="Rechercher"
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

      <div className="panel table-wrap">
        {shown.length === 0 ? (
          <p className="muted">
            {participants.length === 0
              ? "Aucun inscrit pour le moment."
              : "Aucun participant ne correspond."}
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Participant</th>
                <th scope="col">Parcours</th>
                <th scope="col">Inscrit le</th>
                <th scope="col">Statut</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const statut = INSCRIPTION_STATUTS[p.statut];
                return (
                  <tr key={p.id}>
                    <td>
                      <span className="person">
                        <span className="avatar" aria-hidden="true">
                          {initialsOf(p.etudiant.first_name, p.etudiant.last_name)}
                        </span>
                        <span>
                          {shortName(p.etudiant)}
                          <small className="person__email">{p.etudiant.email}</small>
                        </span>
                      </span>
                    </td>
                    <td className="muted">{p.etudiant.parcours || "—"}</td>
                    <td>{shortDate(p.date_inscription)}</td>
                    <td>
                      <span className={`chip ${statut.chip}`}>
                        {statut.label}
                        {p.position_liste_attente
                          ? ` · ${p.position_liste_attente}`
                          : ""}
                      </span>
                    </td>
                    <td>
                      {p.statut !== "ANNULEE" && (
                        <button
                          type="button"
                          className="btn btn--small"
                          onClick={() => setRemoving(p)}
                          aria-haspopup="dialog"
                        >
                          Retirer
                          <span className="visually-hidden">
                            {" "}
                            {shortName(p.etudiant)}
                          </span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {removing && (
        <ConfirmDialog
          title="Retirer ce participant ?"
          confirmLabel="Oui, retirer"
          cancelLabel="Non, garder"
          busy={busy}
          busyLabel="Retrait en cours…"
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        >
          <p>
            {shortName(removing.etudiant)} ne sera plus inscrit(e) à « {evenement.titre}{" "}
            ».
            {removing.statut === "CONFIRMEE" &&
              " La place libérée sera proposée au premier étudiant de la liste d'attente."}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
