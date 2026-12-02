import { useEffect, useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { SearchIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getUtilisateurs, updateUtilisateur } from "../../services/espaces";
import { initialsOf, useLoader } from "../organisateur/helpers";
import { LoadError } from "../organisateur/shared";
import "../organisateur/OrganizerPages.css";

const ROLES = [
  { value: "ETUDIANT", label: "Étudiant" },
  { value: "ORGANISATEUR", label: "Organisateur" },
  { value: "PROFESSEUR", label: "Professeur" },
  { value: "ADMIN", label: "Administrateur" },
];
const PAGE_SIZE = 20;

/**
 * Utilisateurs : /admin/utilisateurs.
 * Recherche, filtre par rôle, changement de rôle (attribution du rôle
 * professeur ou administrateur, US03) et activation des comptes.
 */
export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [role, setRole] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState(null);
  const [pending, setPending] = useState(null);
  const users = useLoader(
    (signal) => getUtilisateurs({ role, recherche: search, page }, { signal }),
    [role, search, page],
  );

  useEffect(() => {
    document.title = "Utilisateurs · Synapse";
  }, []);

  async function change(user, payload, text) {
    if (pending) return;
    setPending(user.id);
    setMessage(null);
    try {
      await updateUtilisateur(user.id, payload);
      setMessage({ type: "success", text });
      users.reload();
    } catch (error) {
      const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
      setMessage({
        type: "error",
        text: detail || "La modification n'a pas pu être enregistrée.",
      });
    } finally {
      setPending(null);
    }
  }

  const results = users.data?.results ?? [];
  const pages = Math.max(1, Math.ceil((users.data?.count ?? 0) / PAGE_SIZE));

  return (
    <SpaceLayout space="admin">
      <SpaceHeader
        title="Utilisateurs"
        lead={
          users.data ? `${users.data.count} compte(s)` : "Comptes de la plateforme."
        }
      />

      {message && (
        <p
          className={message.type === "success" ? "success-box" : "alert-box"}
          role={message.type === "success" ? "status" : "alert"}
        >
          <span>
            {message.type === "error" && "Erreur : "}
            {message.text}
          </span>
        </p>
      )}

      <form
        className="admin-form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(query.trim());
          setPage(1);
        }}
      >
        <div className="search-field" style={{ maxWidth: "none" }}>
          <SearchIcon />
          <input
            type="search"
            aria-label="Rechercher un nom ou un e-mail"
            placeholder="Nom ou e-mail"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <label>
          Rôle
          <select
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous les rôles</option>
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn--primary">
          Rechercher
        </button>
      </form>

      {users.loading && <div className="skeleton org-skeleton" role="status" />}
      {users.error && (
        <LoadError
          text="impossible de charger les utilisateurs."
          onRetry={users.reload}
        />
      )}
      {!users.loading && !users.error && results.length === 0 && (
        <p className="panel muted">Aucun utilisateur ne correspond.</p>
      )}

      {results.length > 0 && (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Utilisateur</th>
                <th scope="col">Rôle</th>
                <th scope="col">Inscrit le</th>
                <th scope="col">Statut</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {results.map((user) => {
                const self = user.id === me?.id;
                const name =
                  `${user.first_name} ${user.last_name}`.trim() || user.email;
                return (
                  <tr key={user.id}>
                    <td>
                      <span className="person">
                        <span className="avatar" aria-hidden="true">
                          {initialsOf(user.first_name, user.last_name)}
                        </span>
                        <span>
                          {name}
                          {self && " (vous)"}
                          <small className="person__email">{user.email}</small>
                        </span>
                      </span>
                    </td>
                    <td>
                      <select
                        aria-label={`Rôle de ${name}`}
                        value={user.role}
                        disabled={self || pending === user.id}
                        onChange={(event) =>
                          change(
                            user,
                            { role: event.target.value },
                            `${name} est maintenant ${ROLES.find((r) => r.value === event.target.value).label.toLowerCase()}.`,
                          )
                        }
                      >
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="muted">
                      {new Date(user.date_joined).toLocaleDateString("fr-FR")}
                    </td>
                    <td>
                      <span
                        className={
                          user.is_active ? "chip chip--teal" : "chip chip--dark"
                        }
                      >
                        {user.is_active ? "Actif" : "Désactivé"}
                      </span>
                    </td>
                    <td>
                      {!self && (
                        <button
                          type="button"
                          className={
                            user.is_active
                              ? "btn btn--small btn--danger"
                              : "btn btn--small"
                          }
                          disabled={pending === user.id}
                          onClick={() =>
                            change(
                              user,
                              { is_active: !user.is_active },
                              user.is_active
                                ? `Le compte de ${name} est désactivé.`
                                : `Le compte de ${name} est réactivé.`,
                            )
                          }
                        >
                          {user.is_active ? "Désactiver" : "Réactiver"}
                          <span className="visually-hidden"> {name}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="tabs" aria-label="Pagination">
          <button
            type="button"
            className="tabs__tab"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ← Précédente
          </button>
          <span className="muted" style={{ alignSelf: "center" }}>
            Page {page} sur {pages}
          </span>
          <button
            type="button"
            className="tabs__tab"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Suivante →
          </button>
        </nav>
      )}
    </SpaceLayout>
  );
}
