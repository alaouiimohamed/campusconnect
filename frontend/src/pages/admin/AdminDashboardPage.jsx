import { useEffect } from "react";
import { Link } from "react-router";
import { useAuth } from "../../auth/useAuth";
import { formatEventDate } from "../../components/event/eventFormat";
import SeatsGauge from "../../components/event/SeatsGauge";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getTableauDeBordAdmin } from "../../services/espaces";
import { STATUTS, useLoader } from "../organisateur/helpers";
import { LoadError } from "../organisateur/shared";
import "../organisateur/OrganizerPages.css";

const ROLES = {
  ETUDIANT: "Étudiants",
  ORGANISATEUR: "Organisateurs",
  PROFESSEUR: "Professeurs",
  ADMIN: "Administrateurs",
};

const load = (signal) => getTableauDeBordAdmin({ signal });

function BarList({ entries, total }) {
  return (
    <ul className="bar-list">
      {entries.map(([label, value]) => (
        <li key={label}>
          <span>{label}</span>
          <span className="bar-list__track" aria-hidden="true">
            <span
              className="bar-list__fill"
              style={{ width: `${total ? (100 * value) / total : 0}%` }}
            />
          </span>
          <strong>{value}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Tableau de bord de l'administrateur : /admin. */
export default function AdminDashboardPage() {
  const { user } = useAuth();
  const board = useLoader(load);

  useEffect(() => {
    document.title = "Administration · Synapse";
  }, []);

  const data = board.data;
  const publies = data
    ? data.evenements.PUBLIE + data.evenements.COMPLET + data.evenements.EN_COURS
    : 0;

  return (
    <SpaceLayout space="admin">
      <SpaceHeader
        title={`Bonjour ${user?.first_name ?? ""}`}
        lead="Vue d'ensemble de la plateforme."
        actions={
          <Link className="btn btn--primary" to="/admin/validation">
            Valider les événements
            {data?.evenements.EN_ATTENTE ? ` (${data.evenements.EN_ATTENTE})` : ""}
          </Link>
        }
      />

      {board.loading && <div className="skeleton org-skeleton" role="status" />}
      {board.error && (
        <LoadError
          text="impossible de charger les statistiques."
          onRetry={board.reload}
        />
      )}

      {data && (
        <>
          <ul className="stat-grid">
            <li className="panel stat-card">
              <strong className="stat-card__value">{data.utilisateurs.total}</strong>
              <span className="stat-card__label">Utilisateurs</span>
            </li>
            <li className="panel stat-card">
              <strong className="stat-card__value">{publies}</strong>
              <span className="stat-card__label">Événements publiés</span>
            </li>
            <li className="panel stat-card">
              <strong className="stat-card__value">{data.inscriptions}</strong>
              <span className="stat-card__label">Inscriptions actives</span>
            </li>
            <li className="panel stat-card">
              <strong className="stat-card__value">{data.taux_remplissage} %</strong>
              <span className="stat-card__label">Taux de remplissage</span>
              <SeatsGauge filled={data.taux_remplissage / 100} />
            </li>
          </ul>

          <div className="org-duo">
            <section className="panel" aria-labelledby="a-valider-title">
              <h2 id="a-valider-title" className="panel__title">
                En attente de validation ({data.evenements.EN_ATTENTE})
              </h2>
              {data.a_valider.length === 0 && (
                <p className="muted">Aucun événement à valider. Tout est à jour !</p>
              )}
              <ul className="org-list">
                {data.a_valider.map((evenement) => (
                  <li key={evenement.id} className="org-list__item">
                    <div style={{ flex: 1 }}>
                      <p className="org-list__title">{evenement.titre}</p>
                      <p className="muted">
                        {evenement.organisateur} ·{" "}
                        {formatEventDate(evenement.date_debut).day} · {evenement.lieu}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {data.a_valider.length > 0 && (
                <Link className="btn" to="/admin/validation">
                  Examiner les événements
                </Link>
              )}
            </section>

            <div className="org-duo__stack" style={{ display: "grid", gap: "1.5rem" }}>
              <section className="panel" aria-labelledby="roles-title">
                <h2 id="roles-title" className="panel__title">
                  Utilisateurs par rôle
                </h2>
                <BarList
                  entries={Object.entries(ROLES).map(([role, label]) => [
                    label,
                    data.utilisateurs[role] ?? 0,
                  ])}
                  total={data.utilisateurs.total}
                />
                <Link
                  className="btn btn--small"
                  to="/admin/utilisateurs"
                  style={{ marginTop: "1rem" }}
                >
                  Gérer les utilisateurs
                </Link>
              </section>
              <section className="panel" aria-labelledby="statuts-title">
                <h2 id="statuts-title" className="panel__title">
                  Événements par statut
                </h2>
                <BarList
                  entries={Object.entries(STATUTS).map(([statut, config]) => [
                    config.label,
                    data.evenements[statut] ?? 0,
                  ])}
                  total={data.evenements.total}
                />
                <p className="muted" style={{ marginTop: "1rem" }}>
                  {data.categories} catégories ·{" "}
                  <Link to="/admin/categories">gérer les catégories</Link>
                </p>
              </section>
            </div>
          </div>
        </>
      )}
    </SpaceLayout>
  );
}
