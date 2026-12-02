import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../../auth/useAuth";
import { formatEventDate } from "../../components/event/eventFormat";
import SeatsGauge from "../../components/event/SeatsGauge";
import { CheckIcon, UserPlusIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getTableauDeBordOrganisateur } from "../../services/espaces";
import { initialsOf, relativeTime, useLoader } from "./helpers";
import { FillGauge, LoadError } from "./shared";
import "./OrganizerPages.css";

/** Message après la création (US07) ou la modification (US08) d'un événement. */
const EVENT_CREATED_MESSAGES = {
  BROUILLON: "Votre brouillon a été enregistré.",
  EN_ATTENTE:
    "Votre événement a été soumis pour validation. L'administrateur le vérifiera avant sa publication.",
};
const EVENT_UPDATED_MESSAGES = {
  BROUILLON: "Vos modifications ont été enregistrées. L'événement reste en brouillon.",
  EN_ATTENTE:
    "Vos modifications ont été enregistrées et l'événement a été soumis pour validation. L'administrateur le vérifiera avant sa publication.",
};

function successMessage(state) {
  if (state?.eventCreated) return EVENT_CREATED_MESSAGES[state.eventCreated] ?? "";
  if (state?.eventUpdated) return EVENT_UPDATED_MESSAGES[state.eventUpdated] ?? "";
  return "";
}

const load = (signal) => getTableauDeBordOrganisateur({ signal });

/**
 * Tableau de bord de l'organisateur : /organisateur.
 * Chiffres clés, prochains événements, dernières inscriptions ; message de
 * succès après la création ou la modification d'un événement (état de
 * navigation, lu une seule fois).
 */
export default function OrganizerDashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [saved] = useState(() => successMessage(location.state));
  const [createdId] = useState(() =>
    location.state?.eventCreated ? location.state.eventId : undefined,
  );
  const board = useLoader(load);

  useEffect(() => {
    document.title = "Espace organisateur · Synapse";
  }, []);

  useEffect(() => {
    if (location.state?.eventCreated || location.state?.eventUpdated) {
      const { pathname, search, hash } = location;
      navigate({ pathname, search, hash }, { replace: true, state: null });
    }
  }, [location, navigate]);

  const data = board.data;
  const stats = data
    ? [
        { value: data.evenements_publies, label: "Événements publiés" },
        { value: data.inscriptions, label: "Inscriptions" },
        {
          value: `${data.taux_remplissage} %`,
          label: "Taux de remplissage",
          gauge: true,
        },
        { value: data.en_attente_validation, label: "En attente de validation" },
      ]
    : [];

  return (
    <SpaceLayout space="organisateur">
      {saved && (
        <p className="success-box" role="status">
          <CheckIcon />
          <span>
            {saved}
            {createdId != null && (
              <>
                {" "}
                <Link to={`/organisateur/evenements/${createdId}/modifier`}>
                  Modifier cet événement
                </Link>
              </>
            )}
          </span>
        </p>
      )}

      <SpaceHeader
        title={`Bonjour ${user?.first_name ?? ""}`}
        lead="Voici l'état de vos événements."
        actions={
          <Link className="btn btn--primary" to="/organisateur/evenements/nouveau">
            <span aria-hidden="true">+</span> Créer un événement
          </Link>
        }
      />

      {board.loading && <div className="skeleton org-skeleton" role="status" />}
      {board.error && (
        <LoadError
          text="impossible de charger le tableau de bord."
          onRetry={board.reload}
        />
      )}

      {data && (
        <>
          <ul className="stat-grid">
            {stats.map((stat) => (
              <li key={stat.label} className="panel stat-card">
                <strong className="stat-card__value">{stat.value}</strong>
                <span className="stat-card__label">{stat.label}</span>
                {stat.gauge && <SeatsGauge filled={data.taux_remplissage / 100} />}
              </li>
            ))}
          </ul>

          <div className="org-duo">
            <section className="panel" aria-labelledby="prochains-title">
              <h2 id="prochains-title" className="panel__title">
                Prochains événements
              </h2>
              {data.prochains.length === 0 && (
                <p className="muted">
                  Aucun événement à venir.{" "}
                  <Link to="/organisateur/evenements/nouveau">Créez-en un</Link>.
                </p>
              )}
              <ul className="org-list">
                {data.prochains.map((evenement) => {
                  const { day } = formatEventDate(evenement.date_debut);
                  return (
                    <li key={evenement.id} className="org-list__item org-upcoming">
                      <div>
                        <p className="org-list__title">{evenement.titre}</p>
                        <p className="muted">
                          {day} · {evenement.lieu}
                        </p>
                      </div>
                      <FillGauge evenement={evenement} />
                      <Link
                        className="btn btn--small"
                        to={`/organisateur/evenements/${evenement.id}/participants`}
                      >
                        Participants
                        <span className="visually-hidden"> : {evenement.titre}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="panel" aria-labelledby="dernieres-title">
              <h2 id="dernieres-title" className="panel__title">
                Dernières inscriptions
              </h2>
              {data.dernieres_inscriptions.length === 0 && (
                <p className="muted">
                  <UserPlusIcon /> Pas encore d'inscription.
                </p>
              )}
              <ul className="org-list">
                {data.dernieres_inscriptions.map((inscription) => {
                  const [first = "", last = ""] = inscription.etudiant.split(" ");
                  return (
                    <li key={inscription.id} className="org-list__item org-person">
                      <span className="avatar" aria-hidden="true">
                        {initialsOf(first, last)}
                      </span>
                      <div>
                        <p className="org-list__title">
                          {first} {last ? `${last[0]}.` : ""}
                        </p>
                        <p className="muted">
                          {inscription.evenement.titre}
                          {inscription.statut === "LISTE_ATTENTE" &&
                            " · liste d'attente"}
                        </p>
                      </div>
                      <span className="muted org-person__time">
                        {relativeTime(inscription.date_inscription)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </>
      )}
    </SpaceLayout>
  );
}
