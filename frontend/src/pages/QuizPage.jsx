import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import logoSynapse from "../assets/logo-synapse.png";
import { RETURN_PARAM, safeReturnPath } from "../auth/returnPath";
import { useAuth } from "../auth/useAuth";
import SeatsGauge from "../components/event/SeatsGauge";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  GraduationCapIcon,
  SparklesIcon,
} from "../components/icons";
import {
  CATEGORY_DETAILS,
  INTEREST_ICONS,
  NOTIFICATION_OPTIONS,
  notificationValue,
} from "../preferences/choices";
import {
  getPreferences,
  getReferentiel,
  passerQuiz,
  savePreferences,
} from "../services/preferences";
import "./QuizPage.css";

const STEPS = [
  { key: "filiere", label: "Filière" },
  { key: "types", label: "Types" },
  { key: "interets", label: "Centres d'intérêt" },
  { key: "notifications", label: "Notifications" },
];
const RECAP = STEPS.length;

const MESSAGES = {
  load: "Impossible de charger le questionnaire. Vérifiez votre connexion puis réessayez.",
  save: "Vos réponses n'ont pas pu être enregistrées. Réessayez.",
};

function interestHint(count) {
  if (count === 0) return "Choisissez-en au moins un.";
  if (count < 3)
    return `${count} sélectionné${count > 1 ? "s" : ""} : encore un ou deux ?`;
  return `${count} sélectionnés : excellent choix !`;
}

/** Réponses initiales, reprises des préférences enregistrées (« Refaire le quiz »). */
function initialAnswers(preferences) {
  return {
    filiere: preferences?.filiere?.id ?? null,
    niveau: preferences?.niveau ?? "",
    categories: (preferences?.categories ?? []).map((c) => c.id),
    centres: (preferences?.centres_interet ?? []).map((c) => c.id),
    notifications: notificationValue(
      preferences?.statut_quiz === "A_FAIRE" ? null : preferences,
    ),
    rappel: preferences?.rappel_evenements ?? true,
  };
}

function toggleIn(list, id) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

/**
 * Quiz de première connexion : /bienvenue (étudiants).
 *
 * Quatre questions courtes, une par écran (filière et niveau, types
 * d'événements, centres d'intérêt, notifications), puis un récapitulatif.
 * Les réponses alimentent les recommandations (PUT /api/preferences/).
 * « Passer pour l'instant » (POST /api/preferences/passer/) ne pose plus le
 * quiz à la connexion. Ensuite : retour à ?retour= (par exemple l'événement
 * auquel le visiteur voulait s'inscrire), sinon /accueil.
 */
export default function QuizPage() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const destination = safeReturnPath(searchParams.get(RETURN_PARAM)) ?? "/accueil";

  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState({ attempt: -1, referentiel: null, error: null });
  const [answers, setAnswers] = useState(null);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const [saving, setSaving] = useState(null);
  const [saveError, setSaveError] = useState("");
  const headingRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    document.title = "Bienvenue · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      getReferentiel({ signal }),
      getPreferences({ signal }).catch((error) => {
        if (error?.name === "AbortError") throw error;
        return null;
      }),
    ])
      .then(([referentiel, preferences]) => {
        setAnswers(initialAnswers(preferences));
        setData({ attempt, referentiel, error: null });
      })
      .catch((error) => {
        if (error?.name !== "AbortError")
          setData({ attempt, referentiel: null, error });
      });
    return () => controller.abort();
  }, [attempt]);

  // Le focus suit la question affichée (lecteurs d'écran, clavier).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const loading = data.attempt !== attempt;
  const referentiel = data.referentiel;

  function update(changes) {
    setAnswers((current) => ({ ...current, ...changes }));
  }

  const canContinue =
    !answers ||
    (step === 0 && answers.filiere && answers.niveau) ||
    step === 1 ||
    (step === 2 && answers.centres.length > 0) ||
    step >= 3;

  function goTo(next) {
    setDirection(next > step ? "forward" : "backward");
    setSaveError("");
    setStep(next);
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!canContinue) return;
    if (step < RECAP) goTo(step + 1);
    else save();
  }

  async function save() {
    if (saving) return;
    setSaving("save");
    setSaveError("");
    const notifications = NOTIFICATION_OPTIONS.find(
      (o) => o.value === answers.notifications,
    );
    try {
      await savePreferences({
        filiere: answers.filiere,
        niveau: answers.niveau,
        categories: answers.categories,
        centres_interet: answers.centres,
        rappel_evenements: answers.rappel,
        ...notifications.fields,
      });
      updateUser({ quiz_a_faire: false });
      navigate(destination, { replace: true });
    } catch {
      setSaving(null);
      setSaveError(MESSAGES.save);
    }
  }

  async function skip() {
    if (saving) return;
    setSaving("skip");
    try {
      await passerQuiz();
    } catch {
      // Le quiz sera reproposé à la prochaine connexion : rien de bloquant.
    }
    updateUser({ quiz_a_faire: false });
    navigate(destination, { replace: true });
  }

  const progress = Math.min(step, STEPS.length) / STEPS.length;
  const firstName = user?.first_name ? `, ${user.first_name}` : "";

  return (
    <div className="quiz-page">
      <header className="quiz-topbar">
        <img className="quiz-topbar__logo" src={logoSynapse} alt="Synapse" />
        <button
          type="button"
          className="quiz-topbar__skip"
          onClick={skip}
          aria-busy={saving === "skip" || undefined}
        >
          {saving === "skip" ? "Un instant…" : "Passer pour l'instant"}
        </button>
      </header>

      <main className="quiz">
        <div className="quiz__intro">
          <p className="chip chip--sand">
            <SparklesIcon />
            Première connexion
          </p>
          <h1 className="quiz__title">Bienvenue sur Synapse{firstName} !</h1>
          <p className="quiz__lead">
            Répondez à quatre petites questions (moins d'une minute) pour recevoir des
            événements qui vous correspondent.
          </p>
        </div>

        <div className="quiz-progress">
          <div className="quiz-progress__head">
            <p aria-live="polite">
              {step < RECAP
                ? `Question ${step + 1} sur ${STEPS.length}`
                : `${STEPS.length} questions sur ${STEPS.length} complétées`}
            </p>
            <ol className="quiz-progress__steps">
              {STEPS.map((item, index) => (
                <li
                  key={item.key}
                  className={
                    index < step ? "is-done" : index === step ? "is-current" : undefined
                  }
                >
                  {item.label}
                </li>
              ))}
            </ol>
          </div>
          <SeatsGauge
            filled={Math.max(progress, 0.03)}
            className="quiz-progress__gauge"
          />
        </div>

        {loading && (
          <div className="quiz-card quiz-card--loading skeleton" role="status" />
        )}

        {!loading && data.error && (
          <div className="quiz-card quiz-alert" role="alert">
            <p>Erreur : {MESSAGES.load}</p>
            <button
              type="button"
              className="quiz-button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Réessayer
            </button>
          </div>
        )}

        {!loading && referentiel && answers && (
          <form className="quiz-card" onSubmit={handleSubmit} noValidate>
            <div key={step} className={`quiz-step quiz-step--${direction}`}>
              {step === 0 && (
                <QuestionFiliere
                  headingRef={headingRef}
                  referentiel={referentiel}
                  answers={answers}
                  update={update}
                />
              )}
              {step === 1 && (
                <QuestionTypes
                  headingRef={headingRef}
                  categories={referentiel.categories}
                  selected={answers.categories}
                  onToggle={(id) =>
                    update({ categories: toggleIn(answers.categories, id) })
                  }
                />
              )}
              {step === 2 && (
                <QuestionInterets
                  headingRef={headingRef}
                  centres={referentiel.centres_interet}
                  selected={answers.centres}
                  onToggle={(id) => update({ centres: toggleIn(answers.centres, id) })}
                />
              )}
              {step === 3 && (
                <QuestionNotifications
                  headingRef={headingRef}
                  value={answers.notifications}
                  rappel={answers.rappel}
                  update={update}
                />
              )}
              {step === RECAP && (
                <Recap
                  headingRef={headingRef}
                  referentiel={referentiel}
                  answers={answers}
                  onEdit={goTo}
                />
              )}
            </div>

            {saveError && (
              <p className="quiz-alert" role="alert">
                Erreur : {saveError}
              </p>
            )}

            <div className="quiz-card__footer">
              {step > 0 ? (
                <button
                  type="button"
                  className="quiz-button quiz-button--ghost"
                  onClick={() => goTo(step - 1)}
                >
                  <ArrowLeftIcon />
                  <span>Retour</span>
                </button>
              ) : (
                <p className="quiz-card__hint">
                  Modifiable à tout moment dans votre profil.
                </p>
              )}
              <button
                type="submit"
                className="quiz-button"
                disabled={!canContinue}
                aria-busy={saving === "save" || undefined}
              >
                <span>
                  {step < 3 && "Continuer"}
                  {step === 3 && "Voir le récapitulatif"}
                  {step === RECAP &&
                    (saving === "save"
                      ? "Enregistrement…"
                      : "Enregistrer et voir mes recommandations")}
                </span>
                <ArrowRightIcon />
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

function StepHeading({ headingRef, number, title, hint }) {
  return (
    <div className="quiz-step__head">
      <span className="quiz-step__number" aria-hidden="true">
        {number}
      </span>
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="quiz-step__title">
          {title}
        </h2>
        {hint && <p className="quiz-step__hint">{hint}</p>}
      </div>
    </div>
  );
}

function QuestionFiliere({ headingRef, referentiel, answers, update }) {
  return (
    <>
      <StepHeading
        headingRef={headingRef}
        number={1}
        title="Quelle est votre filière ?"
        hint="Elle nous aide à vous proposer des événements adaptés à votre parcours."
      />
      <fieldset className="quiz-fieldset">
        <legend className="quiz-legend">Filière</legend>
        <div className="quiz-tiles">
          {referentiel.filieres.map((filiere) => (
            <label
              key={filiere.id}
              className={
                answers.filiere === filiere.id ? "quiz-tile is-selected" : "quiz-tile"
              }
            >
              <input
                type="radio"
                name="filiere"
                value={filiere.id}
                checked={answers.filiere === filiere.id}
                onChange={() => update({ filiere: filiere.id })}
              />
              <span className="quiz-tile__abbr">{filiere.abrv}</span>
              <span className="quiz-tile__name">{filiere.nom}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="quiz-fieldset">
        <legend className="quiz-legend">Niveau</legend>
        <div className="quiz-pills">
          {referentiel.niveaux.map((niveau) => (
            <label
              key={niveau.code}
              className={
                answers.niveau === niveau.code ? "quiz-pill is-selected" : "quiz-pill"
              }
            >
              <input
                type="radio"
                name="niveau"
                value={niveau.code}
                checked={answers.niveau === niveau.code}
                onChange={() => update({ niveau: niveau.code })}
              />
              <GraduationCapIcon />
              <span>{niveau.libelle}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

function QuestionTypes({ headingRef, categories, selected, onToggle }) {
  return (
    <>
      <StepHeading
        headingRef={headingRef}
        number={2}
        title="Quels types d'événements vous attirent ?"
        hint="Plusieurs choix possibles, ou aucun si tout vous intéresse."
      />
      <fieldset className="quiz-fieldset">
        <legend className="visually-hidden">Types d'événements</legend>
        <div className="quiz-cards">
          {categories.map((categorie) => {
            const details = CATEGORY_DETAILS[categorie.nom] ?? {};
            const CardIcon = details.icon ?? SparklesIcon;
            const checked = selected.includes(categorie.id);
            return (
              <label
                key={categorie.id}
                className={checked ? "quiz-choice is-selected" : "quiz-choice"}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(categorie.id)}
                />
                <span className="quiz-choice__icon">
                  <CardIcon />
                </span>
                <span className="quiz-choice__text">
                  <strong>{categorie.nom}</strong>
                  {details.hint && <small>{details.hint}</small>}
                </span>
                <span className="quiz-choice__check" aria-hidden="true">
                  <CheckIcon />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

function QuestionInterets({ headingRef, centres, selected, onToggle }) {
  return (
    <>
      <StepHeading
        headingRef={headingRef}
        number={3}
        title="Quels sont vos centres d'intérêt ?"
        hint="Choisissez-en au moins un : ils servent à filtrer vos recommandations."
      />
      <fieldset className="quiz-fieldset">
        <legend className="visually-hidden">Centres d'intérêt</legend>
        <div className="quiz-chips">
          {centres.map((centre) => {
            const ChipIcon = INTEREST_ICONS[centre.slug] ?? SparklesIcon;
            const checked = selected.includes(centre.id);
            return (
              <label
                key={centre.id}
                className={checked ? "quiz-chip is-selected" : "quiz-chip"}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(centre.id)}
                />
                {checked ? <CheckIcon /> : <ChipIcon />}
                <span>{centre.nom}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="quiz-counter" aria-live="polite">
        {interestHint(selected.length)}
      </p>
    </>
  );
}

function QuestionNotifications({ headingRef, value, rappel, update }) {
  return (
    <>
      <StepHeading
        headingRef={headingRef}
        number={4}
        title="Souhaitez-vous être prévenu(e) des événements qui vous intéressent ?"
        hint="Nouveaux événements correspondant à vos choix et rappels avant le début."
      />
      <fieldset className="quiz-fieldset">
        <legend className="visually-hidden">Notifications</legend>
        <div className="quiz-radios">
          {NOTIFICATION_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={
                value === option.value ? "quiz-radio is-selected" : "quiz-radio"
              }
            >
              <input
                type="radio"
                name="notifications"
                value={option.value}
                checked={value === option.value}
                onChange={() => update({ notifications: option.value })}
              />
              <span className="quiz-radio__dot" aria-hidden="true" />
              <span className="quiz-radio__text">
                <strong>{option.label}</strong>
                <small>{option.hint}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="quiz-switch">
        <input
          type="checkbox"
          role="switch"
          checked={rappel}
          onChange={(event) => update({ rappel: event.target.checked })}
        />
        <span className="quiz-switch__track" aria-hidden="true" />
        <span>Me rappeler la veille de chaque événement auquel je suis inscrit(e)</span>
      </label>
    </>
  );
}

function Recap({ headingRef, referentiel, answers, onEdit }) {
  const filiere = referentiel.filieres.find((f) => f.id === answers.filiere);
  const niveau = referentiel.niveaux.find((n) => n.code === answers.niveau);
  const types = referentiel.categories.filter((c) => answers.categories.includes(c.id));
  const centres = referentiel.centres_interet.filter((c) =>
    answers.centres.includes(c.id),
  );
  const notifications = NOTIFICATION_OPTIONS.find(
    (o) => o.value === answers.notifications,
  );

  const rows = [
    {
      step: 0,
      label: "Filière",
      values: [filiere && `${filiere.nom} (${filiere.abrv})`, niveau?.libelle].filter(
        Boolean,
      ),
    },
    {
      step: 1,
      label: "Types d'événements",
      values: types.length ? types.map((t) => t.nom) : ["Tous les types"],
    },
    { step: 2, label: "Centres d'intérêt", values: centres.map((c) => c.nom) },
    {
      step: 3,
      label: "Notifications",
      values: [notifications.label, answers.rappel ? "Rappel la veille" : null].filter(
        Boolean,
      ),
    },
  ];

  return (
    <>
      <div className="quiz-recap__burst" aria-hidden="true">
        <CheckIcon />
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="quiz-recap__title">
        Tout est prêt !
      </h2>
      <p className="quiz-step__hint quiz-recap__lead">
        Vérifiez vos réponses : vos recommandations seront calculées à partir de ces
        choix.
      </p>
      <dl className="quiz-recap">
        {rows.map((row) => (
          <div key={row.label} className="quiz-recap__row">
            <dt>{row.label}</dt>
            <dd>
              <ul className="quiz-recap__values">
                {row.values.map((value) => (
                  <li key={value} className="chip chip--white">
                    {value}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="quiz-recap__edit"
                onClick={() => onEdit(row.step)}
              >
                Modifier<span className="visually-hidden"> : {row.label}</span>
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
