import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/useAuth";
import {
  CheckIcon,
  GraduationCapIcon,
  LockIcon,
  MailIcon,
  SparklesIcon,
  UserIcon,
} from "../components/icons";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import { getMesInscriptions } from "../services/inscriptions";
import {
  getPreferences,
  getReferentiel,
  savePreferences,
  updateProfil,
} from "../services/preferences";
import "./ProfilePage.css";

const ROLE_LABELS = {
  ETUDIANT: "Étudiant(e)",
  ORGANISATEUR: "Organisateur",
  PROFESSEUR: "Professeur",
  ADMIN: "Administrateur",
};

function formFrom(user, preferences) {
  return {
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    filiere: preferences?.filiere?.id ?? "",
    niveau: preferences?.niveau ?? "",
    categories: (preferences?.categories ?? []).map((c) => c.id),
    centres: (preferences?.centres_interet ?? []).map((c) => c.id),
    notif_interets: preferences?.notif_interets ?? true,
    notif_application: preferences?.notif_application ?? true,
    notif_email: preferences?.notif_email ?? false,
    rappel_evenements: preferences?.rappel_evenements ?? true,
  };
}

function toggleIn(list, id) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function savedLabel(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  const today = new Date();
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === today.toDateString()) return `aujourd'hui à ${time}`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}

/**
 * Profil de l'étudiant : /profil (maquette « Mon profil »).
 * Nom et prénom (PATCH /api/auth/me/), filière, niveau, préférences et
 * notifications (PUT /api/preferences/) ; l'e-mail n'est pas modifiable.
 * « Refaire le quiz » rouvre /bienvenue puis revient ici.
 */
export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState({ attempt: -1, error: null });
  const [initial, setInitial] = useState(null);
  const [form, setForm] = useState(null);
  const [stats, setStats] = useState({ inscriptions: 0, attente: 0 });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    document.title = "Mon profil · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([getReferentiel({ signal }), getPreferences({ signal })])
      .then(([referentiel, preferences]) => {
        const values = formFrom(user, preferences);
        setInitial(values);
        setForm(values);
        setData({ attempt, referentiel, preferences, error: null });
      })
      .catch((error) => {
        if (error?.name !== "AbortError") setData({ attempt, error });
      });
    getMesInscriptions({ signal })
      .then((inscriptions) =>
        setStats({
          inscriptions: inscriptions.filter((i) => i.statut === "CONFIRMEE").length,
          attente: inscriptions.filter((i) => i.statut === "LISTE_ATTENTE").length,
        }),
      )
      .catch(() => {
        // Statistiques facultatives.
      });
    return () => controller.abort();
    // L'utilisateur sert seulement à initialiser le formulaire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const loading = data.attempt !== attempt;
  const { referentiel, preferences } = data;
  const dirty = form && initial && JSON.stringify(form) !== JSON.stringify(initial);

  function update(changes) {
    setForm((current) => ({ ...current, ...changes }));
    setFeedback(null);
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(changes)) delete next[key];
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving || !dirty) return;
    const clientErrors = {};
    if (!form.first_name.trim()) clientErrors.first_name = "Saisissez votre prénom.";
    if (!form.last_name.trim()) clientErrors.last_name = "Saisissez votre nom.";
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSaving(true);
    setFeedback(null);
    try {
      if (
        form.first_name !== initial.first_name ||
        form.last_name !== initial.last_name
      ) {
        const me = await updateProfil({
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
        });
        updateUser(me);
      }
      const saved = await savePreferences({
        filiere: form.filiere || null,
        niveau: form.niveau,
        categories: form.categories,
        centres_interet: form.centres,
        notif_interets: form.notif_interets,
        notif_application: form.notif_interets && form.notif_application,
        notif_email: form.notif_interets && form.notif_email,
        rappel_evenements: form.rappel_evenements,
      });
      updateUser({ quiz_a_faire: false });
      const values = { ...formFrom({ ...form }, saved) };
      setInitial(values);
      setForm(values);
      setData((current) => ({ ...current, preferences: saved }));
      setFeedback({ type: "success", text: "Vos préférences ont été enregistrées." });
    } catch (error) {
      const fields = error?.status === 400 && error.data ? error.data : {};
      setErrors(
        Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [key, [value].flat().join(" ")]),
        ),
      );
      setFeedback({
        type: "error",
        text: "Vos modifications n'ont pas pu être enregistrées. Réessayez.",
      });
    } finally {
      setSaving(false);
    }
  }

  const initials =
    `${user?.first_name?.[0] ?? ""}${user?.last_name?.[0] ?? ""}`.toUpperCase();
  const niveauLabel = referentiel?.niveaux.find(
    (n) => n.code === initial?.niveau,
  )?.libelle;
  const lastSaved = savedLabel(preferences?.date_maj);

  return (
    <div className="page">
      <SiteHeader />
      <main className="profile">
        <div>
          <h1 className="profile__title">Mon profil</h1>
          <p className="profile__lead">Gérez vos informations et vos préférences.</p>
        </div>

        {loading && <div className="skeleton profile__skeleton" role="status" />}
        {!loading && data.error && (
          <div className="profile__alert" role="alert">
            <p>Erreur : impossible de charger votre profil.</p>
            <button
              type="button"
              className="profile-button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Réessayer
            </button>
          </div>
        )}

        {!loading && form && referentiel && (
          <div className="profile__layout">
            <aside className="profile-card" aria-label="Résumé du profil">
              <span className="profile-card__avatar" aria-hidden="true">
                {initials || "?"}
              </span>
              <p className="profile-card__name">
                {user?.first_name} {user?.last_name?.[0] ? `${user.last_name[0]}.` : ""}
              </p>
              <p className="profile-card__email">{user?.email}</p>
              <ul className="profile-card__chips">
                <li className="chip chip--sand">
                  {ROLE_LABELS[user?.role] ?? user?.role}
                </li>
                {niveauLabel && <li className="chip chip--white">{niveauLabel}</li>}
              </ul>
              <dl className="profile-card__stats">
                <div>
                  <dt>Inscriptions</dt>
                  <dd>{stats.inscriptions}</dd>
                </div>
                <div>
                  <dt>Liste d'attente</dt>
                  <dd>{stats.attente}</dd>
                </div>
              </dl>
            </aside>

            <form className="profile__form" onSubmit={handleSubmit} noValidate>
              <section className="profile-section" aria-labelledby="profil-infos">
                <h2 id="profil-infos" className="profile-section__title">
                  Informations personnelles
                </h2>
                <div className="profile-grid">
                  <ProfileField
                    id="profil-nom"
                    label="Nom"
                    icon={UserIcon}
                    error={errors.last_name}
                  >
                    <input
                      id="profil-nom"
                      value={form.last_name}
                      autoComplete="family-name"
                      onChange={(event) => update({ last_name: event.target.value })}
                      aria-invalid={Boolean(errors.last_name) || undefined}
                    />
                  </ProfileField>
                  <ProfileField
                    id="profil-prenom"
                    label="Prénom"
                    icon={UserIcon}
                    error={errors.first_name}
                  >
                    <input
                      id="profil-prenom"
                      value={form.first_name}
                      autoComplete="given-name"
                      onChange={(event) => update({ first_name: event.target.value })}
                      aria-invalid={Boolean(errors.first_name) || undefined}
                    />
                  </ProfileField>
                  <ProfileField
                    id="profil-email"
                    label="Adresse e-mail"
                    icon={MailIcon}
                    wide
                    hint="L'adresse e-mail ne peut pas être modifiée ici."
                  >
                    <input id="profil-email" value={user?.email ?? ""} readOnly />
                    <LockIcon className="profile-field__lock" />
                  </ProfileField>
                  <ProfileField
                    id="profil-filiere"
                    label="Filière"
                    icon={GraduationCapIcon}
                    error={errors.filiere}
                  >
                    <select
                      id="profil-filiere"
                      value={form.filiere}
                      onChange={(event) =>
                        update({
                          filiere: event.target.value ? Number(event.target.value) : "",
                        })
                      }
                    >
                      <option value="">Non renseignée</option>
                      {referentiel.filieres.map((filiere) => (
                        <option key={filiere.id} value={filiere.id}>
                          {filiere.nom} ({filiere.abrv})
                        </option>
                      ))}
                    </select>
                  </ProfileField>
                  <ProfileField
                    id="profil-niveau"
                    label="Niveau"
                    icon={GraduationCapIcon}
                    error={errors.niveau}
                  >
                    <select
                      id="profil-niveau"
                      value={form.niveau}
                      onChange={(event) => update({ niveau: event.target.value })}
                    >
                      <option value="">Non renseigné</option>
                      {referentiel.niveaux.map((niveau) => (
                        <option key={niveau.code} value={niveau.code}>
                          {niveau.libelle}
                        </option>
                      ))}
                    </select>
                  </ProfileField>
                </div>
              </section>

              <section className="profile-section" aria-labelledby="profil-preferences">
                <div className="profile-section__head">
                  <h2 id="profil-preferences" className="profile-section__title">
                    Mes préférences
                  </h2>
                  <Link className="profile-quiz-link" to="/bienvenue?retour=%2Fprofil">
                    <SparklesIcon />
                    Refaire le quiz
                  </Link>
                </div>
                <p className="profile-section__lead">
                  Enregistrées dans votre profil et utilisées pour vos recommandations à
                  chaque connexion.
                </p>
                <ChipGroup
                  legend="Types d'événements"
                  options={referentiel.categories}
                  selected={form.categories}
                  onToggle={(id) =>
                    update({ categories: toggleIn(form.categories, id) })
                  }
                />
                <ChipGroup
                  legend="Centres d'intérêt"
                  options={referentiel.centres_interet}
                  selected={form.centres}
                  onToggle={(id) => update({ centres: toggleIn(form.centres, id) })}
                />
              </section>

              <section
                className="profile-section"
                aria-labelledby="profil-notifications"
              >
                <h2 id="profil-notifications" className="profile-section__title">
                  Notifications
                </h2>
                <Switch
                  label="Événements qui m'intéressent"
                  hint="Nouveaux événements correspondant à vos préférences."
                  checked={form.notif_interets}
                  onChange={(checked) => update({ notif_interets: checked })}
                />
                <div className="profile-channels">
                  <label className="profile-check">
                    <input
                      type="checkbox"
                      checked={form.notif_interets && form.notif_application}
                      disabled={!form.notif_interets}
                      onChange={(event) =>
                        update({ notif_application: event.target.checked })
                      }
                    />
                    <span>Dans l'application</span>
                  </label>
                  <label className="profile-check">
                    <input
                      type="checkbox"
                      checked={form.notif_interets && form.notif_email}
                      disabled={!form.notif_interets}
                      onChange={(event) =>
                        update({ notif_email: event.target.checked })
                      }
                    />
                    <span>Par e-mail universitaire</span>
                  </label>
                </div>
                <Switch
                  label="Rappel avant mes événements"
                  hint="Un rappel la veille de chaque événement auquel vous êtes inscrit(e)."
                  checked={form.rappel_evenements}
                  onChange={(checked) => update({ rappel_evenements: checked })}
                />
              </section>

              <div className="profile-actions">
                <p className="profile-actions__status" role="status">
                  {feedback?.type === "success" && (
                    <>
                      <CheckIcon />
                      {feedback.text}
                    </>
                  )}
                  {!feedback && lastSaved && !dirty && (
                    <>
                      <CheckIcon />
                      Dernière sauvegarde : {lastSaved}
                    </>
                  )}
                  {!feedback && dirty && "Modifications non enregistrées"}
                </p>
                {feedback?.type === "error" && (
                  <p className="profile__alert" role="alert">
                    Erreur : {feedback.text}
                  </p>
                )}
                <button
                  type="button"
                  className="profile-button profile-button--soft"
                  disabled={!dirty || saving}
                  onClick={() => {
                    setForm(initial);
                    setErrors({});
                    setFeedback(null);
                  }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="profile-button"
                  disabled={!dirty}
                  aria-busy={saving || undefined}
                >
                  {saving ? "Enregistrement…" : "Enregistrer les préférences"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function ProfileField({ id, label, icon: FieldIcon, hint, error, wide, children }) {
  return (
    <div className={wide ? "profile-field profile-field--wide" : "profile-field"}>
      <label className="profile-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="profile-field__control">
        <FieldIcon className="profile-field__icon" />
        {children}
      </div>
      {hint && <p className="profile-field__hint">{hint}</p>}
      {error && <p className="profile-field__error">Erreur : {error}</p>}
    </div>
  );
}

function ChipGroup({ legend, options, selected, onToggle }) {
  return (
    <fieldset className="profile-chips">
      <legend>{legend}</legend>
      <div className="profile-chips__list">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="profile-chip"
            aria-pressed={selected.includes(option.id)}
            onClick={() => onToggle(option.id)}
          >
            {option.nom}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Switch({ label, hint, checked, onChange }) {
  return (
    <label className="profile-switch">
      <span className="profile-switch__text">
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="profile-switch__track" aria-hidden="true" />
    </label>
  );
}
