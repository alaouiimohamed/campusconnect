import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useAuth } from "../auth/useAuth";
import { downloadIcs } from "../components/event/calendar";
import { withPlacesRestantes } from "../components/event/capacity";
import EventImage from "../components/event/EventImage";
import { formatEventPrice, hourRange, longDay } from "../components/event/eventFormat";
import EventTile from "../components/event/EventTile";
import FavoriteButton from "../components/event/FavoriteButton";
import InscriptionButton, {
  AUTO_REGISTER_PARAM,
} from "../components/event/InscriptionButton";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  GraduationCapIcon,
  LinkIcon,
  MapPinIcon,
  ShareIcon,
  SparklesIcon,
  UsersIcon,
} from "../components/icons";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import { getCatalogue, getEvenementPublic } from "../services/evenements";
import { getPreferences } from "../services/preferences";
import "./EventDetailPage.css";

const STATUS_CHIPS = {
  PUBLIE: "Inscriptions ouvertes",
  COMPLET: "Complet · liste d'attente",
  EN_COURS: "En cours",
  TERMINE: "Terminé",
  ANNULE: "Annulé",
};

function organisateurNom(organisateur) {
  if (!organisateur) return "";
  return (
    organisateur.organisation ||
    `${organisateur.first_name ?? ""} ${organisateur.last_name ?? ""}`.trim()
  );
}

function initials(text) {
  return (
    text
      .split(/\s+/)
      .filter((word) => /^[A-Za-zÀ-ÿ]/.test(word))
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join("") || "?"
  );
}

/**
 * Centre d'intérêt de l'étudiant que l'événement partage (badge
 * « Recommandé pour vous »), ou null. Visiteurs et autres rôles : null.
 */
function useCommonInterest(evenement) {
  const { status, user } = useAuth();
  const isStudent = status === "authenticated" && user?.role === "ETUDIANT";
  const [preferences, setPreferences] = useState(null);

  useEffect(() => {
    if (!isStudent) return undefined;
    const controller = new AbortController();
    getPreferences({ signal: controller.signal })
      .then(setPreferences)
      .catch(() => {
        // Badge facultatif : sans préférences, il n'est simplement pas affiché.
      });
    return () => controller.abort();
  }, [isStudent]);

  if (!isStudent || !preferences || !evenement) return null;
  const mine = new Set((preferences.centres_interet ?? []).map((c) => c.id));
  return (evenement.centres_interet ?? []).find((c) => mine.has(c.id))?.nom ?? null;
}

/** Trois événements à venir de la même catégorie (sans erreur affichée). */
function useSimilarEvents(evenement) {
  const [result, setResult] = useState({ id: null, events: [] });
  const id = evenement?.id;
  const categorie = evenement?.categories?.[0]?.id;

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    getCatalogue({ categorie, pageSize: 4 }, { signal: controller.signal })
      .then((data) =>
        setResult({
          id,
          events: (data?.results ?? []).filter((e) => e.id !== id).slice(0, 3),
        }),
      )
      .catch(() => {
        // Section facultative : masquée si le catalogue ne répond pas.
      });
    return () => controller.abort();
  }, [id, categorie]);

  return result.id === id ? result.events : [];
}

/**
 * Page d'un événement : /evenements/<id> (US05), publique.
 *
 * Photo, catégorie et statut, informations pratiques (date, horaire, lieu,
 * organisateur, niveau, prérequis), description, programme, lieu,
 * organisateur, carte d'inscription (US09, US10), partage et événements
 * similaires. ?inscrire=1 (retour de la connexion d'un visiteur) relance
 * l'inscription automatiquement, puis le paramètre est retiré de l'URL.
 */
export default function EventDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [result, setResult] = useState({ id: null, evenement: null, error: null });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getEvenementPublic(id, { signal: controller.signal })
      .then((evenement) => setResult({ id, evenement, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") setResult({ id, evenement: null, error });
      });
    return () => controller.abort();
  }, [id]);

  const loading = result.id !== id;
  const evenement = loading ? null : result.evenement;
  const titre = evenement?.titre;
  const interest = useCommonInterest(evenement);
  const similar = useSimilarEvents(evenement);
  const autoRegister = searchParams.get(AUTO_REGISTER_PARAM) === "1";

  useEffect(() => {
    if (titre) document.title = `${titre} · Synapse`;
  }, [titre]);

  /** Places restantes renvoyées par l'API après une inscription ou une annulation. */
  function handlePlacesChange(reponse) {
    setResult((current) =>
      current.evenement
        ? {
            ...current,
            evenement: withPlacesRestantes(
              current.evenement,
              reponse?.places_restantes,
            ),
          }
        : current,
    );
  }

  function clearAutoRegister() {
    const next = new URLSearchParams(searchParams);
    next.delete(AUTO_REGISTER_PARAM);
    setSearchParams(next, { replace: true });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href.split("?")[0]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  let errorMessage = "Impossible de charger l'événement. Réessayez plus tard.";
  if (result.error?.status === 404) errorMessage = "Événement introuvable.";
  else if (result.error?.isNetworkError)
    errorMessage =
      "Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.";

  const category = evenement?.categories?.[0];
  const organisateur = organisateurNom(evenement?.organisateur);

  return (
    <div className="page">
      <SiteHeader />
      <main className="event-page">
        <div className="event-page__topbar">
          <nav aria-label="Fil d'Ariane" className="event-page__breadcrumb">
            <ol>
              <li>
                <Link to="/evenements">Événements</Link>
              </li>
              {category && (
                <li>
                  <ChevronRightIcon />
                  <Link to={`/evenements?categorie=${category.id}`}>
                    {category.nom}
                  </Link>
                </li>
              )}
              {titre && (
                <li aria-current="page">
                  <ChevronRightIcon />
                  <span>{titre}</span>
                </li>
              )}
            </ol>
          </nav>
          <Link className="event-page__back" to="/evenements">
            <ArrowLeftIcon />
            <span>Retour aux événements</span>
          </Link>
        </div>

        {searchParams.get("paiement") === "annule" && evenement && (
          <p className="event-page__payment-note" role="status">
            Le paiement a été interrompu : aucun montant n'a été débité. Vous pouvez
            reprendre la session avec le bouton de réservation.
          </p>
        )}

        {loading && (
          <div className="event-page__skeleton" role="status">
            <span className="visually-hidden">Chargement de l'événement…</span>
          </div>
        )}

        {!loading && result.error && (
          <div className="event-page__alert" role="alert">
            <p>Erreur : {errorMessage}</p>
            <Link className="event-page__alert-link" to="/evenements">
              Voir tous les événements
            </Link>
          </div>
        )}

        {evenement && (
          <>
            <div className="event-page__layout">
              <div className="event-page__main">
                <article className="event-hero" aria-labelledby="event-title">
                  <div className="event-hero__media">
                    <EventImage
                      src={evenement.image_url}
                      alt=""
                      className="event-hero__img"
                    />
                    <span className="event-hero__place">
                      <MapPinIcon />
                      <span>{evenement.lieu}</span>
                    </span>
                    <FavoriteButton
                      evenement={evenement}
                      className="event-hero__favorite"
                    />
                  </div>
                  {evenement.image_credit && (
                    <p className="event-hero__credit">
                      Photo : {evenement.image_credit}
                    </p>
                  )}

                  <ul className="event-hero__chips" aria-label="Étiquettes">
                    {category && <li className="chip chip--sand">{category.nom}</li>}
                    {evenement.is_paid && (
                      <li className="chip chip--sand">
                        Payant · {formatEventPrice(evenement.prix)}
                      </li>
                    )}
                    {STATUS_CHIPS[evenement.statut] && (
                      <li
                        className={
                          evenement.statut === "PUBLIE"
                            ? "chip chip--teal"
                            : "chip chip--dark"
                        }
                      >
                        {STATUS_CHIPS[evenement.statut]}
                      </li>
                    )}
                    {interest && (
                      <li className="chip chip--soft">
                        <SparklesIcon />
                        Recommandé pour vous · {interest}
                      </li>
                    )}
                  </ul>

                  <h1 id="event-title" className="event-hero__title">
                    {titre}
                  </h1>

                  <dl className="event-facts">
                    <Fact icon={CalendarIcon} label="Date">
                      <time dateTime={evenement.date_debut}>
                        {longDay(evenement.date_debut)}
                      </time>
                    </Fact>
                    <Fact icon={ClockIcon} label="Horaire">
                      {hourRange(evenement.date_debut, evenement.date_fin)}
                    </Fact>
                    <Fact icon={MapPinIcon} label="Lieu">
                      {evenement.lieu}
                    </Fact>
                    <Fact icon={UsersIcon} label="Organisateur">
                      {organisateur || "—"}
                    </Fact>
                    <Fact icon={GraduationCapIcon} label="Niveau">
                      {evenement.niveau || "Tous niveaux"}
                    </Fact>
                    <Fact icon={CheckIcon} label="Prérequis">
                      {evenement.prerequis || "Aucun"}
                    </Fact>
                  </dl>
                </article>

                <section
                  className="event-card-block"
                  aria-labelledby="event-description"
                >
                  <h2 id="event-description" className="event-card-block__title">
                    Description
                  </h2>
                  <p className="event-description">{evenement.description}</p>

                  {evenement.programme?.length > 0 && (
                    <>
                      <h2 className="event-card-block__title event-card-block__title--spaced">
                        Programme
                      </h2>
                      <ol className="event-programme">
                        {evenement.programme.map((etape, index) => (
                          <li key={`${etape.heure}-${index}`}>
                            <span className="event-programme__time">{etape.heure}</span>
                            <span className="event-programme__title">
                              {etape.titre}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </>
                  )}
                </section>

                <div className="event-page__duo">
                  <section className="event-card-block" aria-labelledby="event-lieu">
                    <h2 id="event-lieu" className="event-card-block__title">
                      Lieu
                    </h2>
                    <div className="event-map" aria-hidden="true">
                      <MapPinIcon />
                    </div>
                    <p className="event-map__address">{evenement.lieu}</p>
                    <a
                      className="event-page__text-link"
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${evenement.lieu}, Khouribga`,
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Voir l'itinéraire
                      <span className="visually-hidden"> (nouvel onglet)</span>
                    </a>
                  </section>

                  <section
                    className="event-card-block"
                    aria-labelledby="event-organisateur"
                  >
                    <h2 id="event-organisateur" className="event-card-block__title">
                      Organisateur
                    </h2>
                    <div className="event-organizer">
                      <span className="event-organizer__avatar" aria-hidden="true">
                        {initials(organisateur)}
                      </span>
                      <div>
                        <p className="event-organizer__name">{organisateur}</p>
                        {evenement.organisateur?.organisation && (
                          <p className="event-organizer__contact">
                            Contact : {evenement.organisateur.first_name}{" "}
                            {evenement.organisateur.last_name}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              </div>

              <aside className="event-page__aside" aria-label="Inscription et partage">
                <InscriptionButton
                  key={evenement.id}
                  evenement={evenement}
                  onRegistered={handlePlacesChange}
                  onCancelled={handlePlacesChange}
                  autoRegister={autoRegister}
                  onAutoRegisterDone={clearAutoRegister}
                />
                <section className="event-share" aria-labelledby="event-share-title">
                  <h2 id="event-share-title" className="event-share__title">
                    <ShareIcon />
                    Partager
                  </h2>
                  <div className="event-share__buttons">
                    <button
                      type="button"
                      className="event-page__soft-button"
                      onClick={() => downloadIcs(evenement)}
                    >
                      <CalendarIcon />
                      <span>Calendrier</span>
                    </button>
                    <button
                      type="button"
                      className="event-page__soft-button"
                      onClick={copyLink}
                    >
                      <LinkIcon />
                      <span>{copied ? "Lien copié !" : "Copier le lien"}</span>
                    </button>
                  </div>
                </section>
              </aside>
            </div>

            {similar.length > 0 && (
              <section className="event-similar" aria-labelledby="event-similar-title">
                <h2 id="event-similar-title" className="section-title">
                  Événements similaires
                </h2>
                <ul className="tile-grid">
                  {similar.map((item) => (
                    <li key={item.id}>
                      <EventTile evenement={item} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function Fact({ icon: FactIcon, label, children }) {
  return (
    <div className="event-facts__item">
      <span className="event-facts__icon" aria-hidden="true">
        <FactIcon />
      </span>
      <div>
        <dt>{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}
