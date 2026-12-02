import { useEffect, useState } from "react";
import ConfirmDialog from "../../components/dialog/ConfirmDialog";
import { CheckIcon } from "../../components/icons";
import SpaceLayout, { SpaceHeader } from "../../components/layout/SpaceLayout";
import { getCategories } from "../../services/evenements";
import {
  createCategorie,
  deleteCategorie,
  updateCategorie,
} from "../../services/espaces";
import { useLoader } from "../organisateur/helpers";
import { LoadError } from "../organisateur/shared";
import "../organisateur/OrganizerPages.css";

const EMPTY = { nom: "", abrv: "", description: "" };
const load = (signal) => getCategories({ signal });

function apiMessage(error, fallback) {
  const data = error?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    const first = Object.values(data).flat()[0];
    if (typeof first === "string") return first;
  }
  return fallback;
}

/**
 * Catégories d'événements (US15) : /admin/categories.
 * Ajout, modification en ligne et suppression (refusée par l'API si une
 * catégorie est utilisée par un événement).
 */
export default function AdminCategoriesPage() {
  const categories = useLoader(load);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null); // { id, nom, abrv, description }
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    document.title = "Catégories · Synapse";
  }, []);

  async function run(action, success, fallback) {
    if (busy) return false;
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ type: "success", text: success });
      categories.reload();
      return true;
    } catch (error) {
      setMessage({ type: "error", text: apiMessage(error, fallback) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    if (!form.nom.trim()) {
      setMessage({ type: "error", text: "Le nom de la catégorie est obligatoire." });
      return;
    }
    const ok = await run(
      () => createCategorie({ ...form, nom: form.nom.trim() }),
      `Catégorie « ${form.nom.trim()} » ajoutée.`,
      "La catégorie n'a pas pu être ajoutée.",
    );
    if (ok) setForm(EMPTY);
  }

  async function handleSave() {
    const ok = await run(
      () =>
        updateCategorie(editing.id, {
          nom: editing.nom.trim(),
          abrv: editing.abrv.trim(),
          description: editing.description.trim(),
        }),
      "Catégorie modifiée.",
      "La catégorie n'a pas pu être modifiée.",
    );
    if (ok) setEditing(null);
  }

  async function handleDelete() {
    await run(
      () => deleteCategorie(deleting.id),
      `Catégorie « ${deleting.nom} » supprimée.`,
      "La catégorie n'a pas pu être supprimée.",
    );
    setDeleting(null);
  }

  const list = Array.isArray(categories.data) ? categories.data : [];

  return (
    <SpaceLayout space="admin">
      <SpaceHeader
        title="Catégories"
        lead="Les types d'événements proposés aux organisateurs et aux étudiants."
      />

      {message && (
        <p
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

      <section className="panel" aria-labelledby="new-category">
        <h2 id="new-category" className="panel__title">
          Nouvelle catégorie
        </h2>
        <form className="admin-form" onSubmit={handleCreate} noValidate>
          <label>
            Nom *
            <input
              value={form.nom}
              maxLength={100}
              onChange={(event) => setForm({ ...form, nom: event.target.value })}
            />
          </label>
          <label>
            Abréviation
            <input
              value={form.abrv}
              maxLength={50}
              onChange={(event) => setForm({ ...form, abrv: event.target.value })}
            />
          </label>
          <label>
            Description
            <input
              value={form.description}
              maxLength={255}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />
          </label>
          <button
            type="submit"
            className="btn btn--primary"
            aria-busy={busy || undefined}
          >
            Ajouter
          </button>
        </form>
      </section>

      {categories.loading && <div className="skeleton org-skeleton" role="status" />}
      {categories.error && (
        <LoadError
          text="impossible de charger les catégories."
          onRetry={categories.reload}
        />
      )}

      {list.length > 0 && (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Nom</th>
                <th scope="col">Abréviation</th>
                <th scope="col">Description</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((categorie) =>
                editing?.id === categorie.id ? (
                  <tr key={categorie.id}>
                    <td>
                      <input
                        aria-label="Nom"
                        className="admin-textarea"
                        style={{ minHeight: 0 }}
                        value={editing.nom}
                        onChange={(event) =>
                          setEditing({ ...editing, nom: event.target.value })
                        }
                      />
                    </td>
                    <td>
                      <input
                        aria-label="Abréviation"
                        className="admin-textarea"
                        style={{ minHeight: 0 }}
                        value={editing.abrv}
                        onChange={(event) =>
                          setEditing({ ...editing, abrv: event.target.value })
                        }
                      />
                    </td>
                    <td>
                      <input
                        aria-label="Description"
                        className="admin-textarea"
                        style={{ minHeight: 0 }}
                        value={editing.description}
                        onChange={(event) =>
                          setEditing({ ...editing, description: event.target.value })
                        }
                      />
                    </td>
                    <td>
                      <span style={{ display: "inline-flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          className="btn btn--small"
                          onClick={() => setEditing(null)}
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          className="btn btn--small btn--primary"
                          onClick={handleSave}
                        >
                          Enregistrer
                        </button>
                      </span>
                    </td>
                  </tr>
                ) : (
                  <tr key={categorie.id}>
                    <td>
                      <strong>{categorie.nom}</strong>
                    </td>
                    <td className="muted">{categorie.abrv || "—"}</td>
                    <td className="muted">{categorie.description || "—"}</td>
                    <td>
                      <span style={{ display: "inline-flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          className="btn btn--small"
                          onClick={() =>
                            setEditing({
                              id: categorie.id,
                              nom: categorie.nom,
                              abrv: categorie.abrv ?? "",
                              description: categorie.description ?? "",
                            })
                          }
                        >
                          Modifier
                          <span className="visually-hidden"> {categorie.nom}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--small btn--danger"
                          onClick={() => setDeleting(categorie)}
                          aria-haspopup="dialog"
                        >
                          Supprimer
                          <span className="visually-hidden"> {categorie.nom}</span>
                        </button>
                      </span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title="Supprimer cette catégorie ?"
          confirmLabel="Oui, supprimer"
          cancelLabel="Non, garder"
          busy={busy}
          busyLabel="Suppression…"
          onConfirm={handleDelete}
          onCancel={() => setDeleting(null)}
        >
          <p>
            « {deleting.nom} » sera supprimée. Une catégorie utilisée par un événement
            ne peut pas l'être.
          </p>
        </ConfirmDialog>
      )}
    </SpaceLayout>
  );
}
