import { useEffect, useState } from "react";
import { creerPublication, firstFieldErrors } from "../../services/communaute";
import { getCatalogue } from "../../services/evenements";
import FormField from "../form/FormField";
import { CalendarIcon, XIcon } from "../icons";
import { fullDate } from "./format";

/**
 * Recherche d'un événement du catalogue à rattacher à la publication
 * (facultatif) : résultats après 2 caractères, choix par bouton.
 */
function EventPicker({ value, onChange }) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState({ search: "", items: [] });
  const term = search.trim();

  useEffect(() => {
    if (term.length < 2) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getCatalogue({ recherche: term, pageSize: 5 }, { signal: controller.signal })
        .then((data) => setResults({ search: term, items: data.results ?? [] }))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  if (value) {
    return (
      <div className="composer__event">
        <CalendarIcon />
        <span>
          <strong>{value.titre}</strong>
          {value.date_debut && <span> · {fullDate(value.date_debut)}</span>}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label={`Retirer l'événement ${value.titre}`}
          onClick={() => onChange(null)}
        >
          <XIcon />
        </button>
      </div>
    );
  }

  const items = term.length >= 2 && results.search === term ? results.items : [];
  return (
    <div className="composer__picker">
      <FormField
        id="composer-event"
        label="Lier un événement (facultatif)"
        type="search"
        icon={CalendarIcon}
        placeholder="Rechercher un événement…"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        autoComplete="off"
      />
      {items.length > 0 && (
        <ul className="composer__results" aria-label="Événements trouvés">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(item);
                  setSearch("");
                }}
              >
                <strong>{item.titre}</strong>
                {item.date_debut && <span>{fullDate(item.date_debut)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {term.length >= 2 && results.search === term && items.length === 0 && (
        <p className="composer__hint">Aucun événement trouvé.</p>
      )}
    </div>
  );
}

/**
 * Formulaire « Nouvelle publication ». `communities` : communautés où
 * l'utilisateur peut publier (ses adhésions) ; `defaultCommunity` : slug
 * présélectionné. `onCreated(publication)` après l'envoi.
 */
export default function PostComposer({
  communities,
  defaultCommunity,
  onCreated,
  onCancel,
}) {
  const [communaute, setCommunaute] = useState(
    defaultCommunity ?? communities[0]?.slug ?? "",
  );
  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [evenement, setEvenement] = useState(null);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    const nextErrors = {};
    if (!communaute) nextErrors.communaute = "Choisissez une communauté.";
    if (titre.trim().length < 3) {
      nextErrors.titre = "Le titre doit contenir au moins 3 caractères.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSending(true);
    try {
      const publication = await creerPublication({
        communaute,
        titre: titre.trim(),
        contenu: contenu.trim(),
        evenement: evenement?.id ?? null,
      });
      onCreated(publication);
    } catch (error) {
      const fieldErrors = firstFieldErrors(error);
      setErrors({
        ...fieldErrors,
        form:
          fieldErrors.detail ??
          (Object.keys(fieldErrors).length === 0
            ? "La publication n'a pas pu être envoyée. Réessayez."
            : undefined),
      });
      setSending(false);
    }
  }

  return (
    <form className="composer panel-card" onSubmit={handleSubmit} noValidate>
      <h2 className="composer__title">Nouvelle publication</h2>
      {!defaultCommunity && (
        <FormField
          id="composer-community"
          label="Communauté"
          as="select"
          value={communaute}
          onChange={(event) => setCommunaute(event.target.value)}
          error={errors.communaute}
        >
          {communities.map((item) => (
            <option key={item.slug} value={item.slug}>
              c/{item.nom}
            </option>
          ))}
        </FormField>
      )}
      <FormField
        id="composer-title"
        label="Titre"
        value={titre}
        maxLength={200}
        onChange={(event) => setTitre(event.target.value)}
        error={errors.titre}
        placeholder="De quoi voulez-vous parler ?"
      />
      <FormField
        id="composer-content"
        label="Texte (facultatif)"
        as="textarea"
        rows={5}
        maxLength={10000}
        value={contenu}
        onChange={(event) => setContenu(event.target.value)}
        error={errors.contenu}
      />
      <EventPicker value={evenement} onChange={setEvenement} />
      {errors.evenement && (
        <p className="community-error" role="alert">
          Erreur : {errors.evenement}
        </p>
      )}
      {errors.form && (
        <p className="community-error" role="alert">
          {errors.form}
        </p>
      )}
      <div className="composer__actions">
        {onCancel && (
          <button type="button" className="community-button" onClick={onCancel}>
            Annuler
          </button>
        )}
        <button
          type="submit"
          className="community-button community-button--primary"
          aria-busy={sending || undefined}
        >
          {sending ? "Publication…" : "Publier"}
        </button>
      </div>
    </form>
  );
}
