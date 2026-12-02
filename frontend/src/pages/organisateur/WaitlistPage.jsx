import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import ConfirmDialog from "../../components/dialog/ConfirmDialog";
import { formatEventDate, shortDate } from "../../components/event/eventFormat";
import { CheckIcon, ClockIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import {
  getMesEvenements,
  getParticipants,
  retirerParticipant,
} from "../../services/espaces";
import { initialsOf, shortName, useLoader } from "./helpers";
import { FillGauge, LoadError } from "./shared";
import "./OrganizerPages.css";

const OUVERTS = ["PUBLIE", "COMPLET", "EN_COURS"];
const loadEvents = (signal) => getMesEvenements({ signal });

function placesLabel(evenement) {
  if (!Number.isInteger(evenement.capacite)) return "Places non limitées";
  if (evenement.places_restantes > 0) {
    return `${evenement.places_restantes} place${evenement.places_restantes > 1 ? "s" : ""} libre${evenement.places_restantes > 1 ? "s" : ""}`;
  }
  return `Complet · ${evenement.liste_attente ?? 0} en attente`;
}

/**
 * Liste d'attente : /organisateur/liste-attente?evenement=<id>.
 * À gauche, les événements publiés ; à droite, l'état de l'événement choisi
 * et ses étudiants en attente, dans l'ordre de promotion.
 */
export default function WaitlistPage() {
  const events = useLoader(loadEvents);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    document.title = "Liste d'attente · Synapse";
  }, []);

  const list = (Array.isArray(events.data) ? events.data : []).filter((e) =>
    OUVERTS.includes(e.statut),
  );
  const requested = Number(searchParams.get("evenement"));
  const selected =
    list.find((e) => e.id === requested) ??
    list.find((e) => e.liste_attente > 0) ??
    list[0];

  return (
    <SpaceLayout space="organisateur">
      <SpaceHeader
        title="Liste d'attente"
        lead="Suivez les étudiants en attente pour chaque événement."
      />
      {events.loading && <div className="skeleton org-skeleton" role="status" />}
      {events.error && (
        <LoadError
          text="impossible de charger vos événements."
          onRetry={events.reload}
        />
      )}
      {!events.loading && !events.error && list.length === 0 && (
        <p className="panel muted">
          Aucun événement publié : la liste d'attente commence quand un événement est
          complet.
        </p>
      )}
      {selected && (
        <div className="waitlist">
          <section className="panel" aria-labelledby="waitlist-events">
            <h2 id="waitlist-events" className="panel__title">
              Mes événements
            </h2>
            <ul className="waitlist__events">
              {list.map((evenement) => (
                <li key={evenement.id}>
                  <button
                    type="button"
                    className="waitlist__event"
                    aria-pressed={evenement.id === selected.id}
                    onClick={() => setSearchParams({ evenement: String(evenement.id) })}
                  >
                    <strong>{evenement.titre}</strong>
                    <span>{placesLabel(evenement)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <WaitlistDetail
            key={selected.id}
            evenement={selected}
            onChange={events.reload}
          />
        </div>
      )}
    </SpaceLayout>
  );
}

function WaitlistDetail({ evenement, onChange }) {
  const data = useLoader(
    (signal) => getParticipants(evenement.id, { signal }),
    [evenement.id],
  );
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const waiting = (data.data?.participants ?? []).filter(
    (p) => p.statut === "LISTE_ATTENTE",
  );
  const { day } = formatEventDate(evenement.date_debut);

  async function confirmRemove() {
    if (busy) return;
    setBusy(true);
    try {
      await retirerParticipant(evenement.id, removing.id);
      setMessage(`${shortName(removing.etudiant)} a quitté la liste d'attente.`);
    } catch (error) {
      setMessage(
        typeof error?.data?.detail === "string"
          ? `Erreur : ${error.data.detail}`
          : "Erreur : le retrait n'a pas pu être enregistré.",
      );
    } finally {
      setBusy(false);
      setRemoving(null);
      data.reload();
      onChange();
    }
  }

  return (
    <div className="waitlist__detail">
      <section className="panel" aria-labelledby="waitlist-title">
        <div className="waitlist__head">
          <div>
            <h2 id="waitlist-title" className="waitlist__title">
              {evenement.titre}
            </h2>
            <p className="muted">
              {day} · {evenement.lieu}
            </p>
          </div>
          <span className="chip chip--teal">{placesLabel(evenement)}</span>
        </div>
        <FillGauge evenement={evenement} suffix="places confirmées" />
        <p className="chip chip--teal waitlist__auto">
          <CheckIcon /> Promotion automatique : activée
        </p>
        <p className="muted">
          Quand une place se libère (annulation ou retrait), le premier étudiant de la
          liste est confirmé automatiquement.
        </p>
      </section>

      <section className="panel" aria-labelledby="waitlist-students">
        <h2 id="waitlist-students" className="panel__title">
          Étudiants en attente ({data.loading ? "…" : waiting.length})
        </h2>
        {message && (
          <p className="muted" role="status">
            {message}
          </p>
        )}
        {data.error && (
          <LoadError
            text="impossible de charger la liste d'attente."
            onRetry={data.reload}
          />
        )}
        {!data.loading && !data.error && waiting.length === 0 && (
          <p className="muted">
            Aucun étudiant en attente. Tant que l'événement n'est pas complet, les
            inscrits sont confirmés directement.
          </p>
        )}
        <ol className="org-list">
          {waiting.map((p) => (
            <li key={p.id} className="org-list__item org-person">
              <span
                className="waitlist__rank"
                aria-label={`Position ${p.position_liste_attente}`}
              >
                {p.position_liste_attente}
              </span>
              <span className="avatar" aria-hidden="true">
                {initialsOf(p.etudiant.first_name, p.etudiant.last_name)}
              </span>
              <div>
                <p className="org-list__title">{shortName(p.etudiant)}</p>
                <p className="muted">
                  {p.etudiant.parcours || "Parcours non renseigné"} · inscrit le{" "}
                  {shortDate(p.date_inscription)}
                </p>
              </div>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => setRemoving(p)}
                aria-haspopup="dialog"
              >
                <ClockIcon /> Retirer
                <span className="visually-hidden"> {shortName(p.etudiant)}</span>
              </button>
            </li>
          ))}
        </ol>
        <Link
          className="btn"
          to={`/organisateur/evenements/${evenement.id}/participants`}
        >
          Tous les participants
        </Link>
      </section>

      {removing && (
        <ConfirmDialog
          title="Retirer de la liste d'attente ?"
          confirmLabel="Oui, retirer"
          cancelLabel="Non, garder"
          busy={busy}
          busyLabel="Retrait en cours…"
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        >
          <p>{shortName(removing.etudiant)} perdra sa place dans la liste d'attente.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
