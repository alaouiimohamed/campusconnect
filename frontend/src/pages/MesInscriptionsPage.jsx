import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import ConfirmDialog from "../components/dialog/ConfirmDialog";
import EventImage from "../components/event/EventImage";
import {
  dateBadge,
  formatEventDate,
  formatEventPrice,
  isPast,
} from "../components/event/eventFormat";
import EventTile from "../components/event/EventTile";
import {
  CalendarIcon,
  CheckIcon,
  HeartIcon,
  InfoIcon,
  MapPinIcon,
  TicketIcon,
} from "../components/icons";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import TicketDialog from "../components/ticket/TicketDialog";
import { useFavorites } from "../favorites/useFavorites";
import { getFavoris } from "../services/favoris";
import { annulerInscription, getMesInscriptions } from "../services/inscriptions";
import "./MesInscriptionsPage.css";

const ACTIVES = ["CONFIRMEE", "LISTE_ATTENTE"];
const FERMES = ["EN_COURS", "TERMINE", "ANNULE"];

const TABS = [
  { key: "avenir", label: "À venir" },
  { key: "attente", label: "Liste d'attente" },
  { key: "termines", label: "Terminés" },
  { key: "favoris", label: "Favoris" },
];

function finished(inscription) {
  const evenement = inscription.evenement;
  return (
    evenement.statut === "TERMINE" || isPast(evenement.date_fin || evenement.date_debut)
  );
}

/** Inscriptions actives, réparties par onglet et triées par date. */
function groups(inscriptions) {
  const actives = inscriptions.filter((i) => ACTIVES.includes(i.statut) && i.evenement);
  const byDate = (a, b) => a.evenement.date_debut.localeCompare(b.evenement.date_debut);
  const avenir = actives.filter((i) => !finished(i)).sort(byDate);
  return {
    avenir,
    attente: avenir.filter((i) => i.statut === "LISTE_ATTENTE"),
    termines: actives
      .filter((i) => finished(i) && i.statut === "CONFIRMEE")
      .sort((a, b) => byDate(b, a)),
  };
}

/**
 * « Mes inscriptions » de l'étudiant : /mes-inscriptions.
 * Onglets À venir, Liste d'attente, Terminés et Favoris ; annulation d'une
 * inscription ou départ de la liste d'attente après confirmation (US10).
 */
export default function MesInscriptionsPage() {
  const [tab, setTab] = useState("avenir");
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ attempt: -1, data: null, error: null });
  const [favorites, setFavorites] = useState({ loading: true, data: [] });
  const [confirming, setConfirming] = useState(null);
  // Inscription dont le billet est ouvert, et bouton à refocaliser après.
  const [ticket, setTicket] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [message, setMessage] = useState(null);
  const messageRef = useRef(null);
  const { ids: favoriteIds, loaded: favoritesLoaded } = useFavorites();

  useEffect(() => {
    document.title = "Mes inscriptions · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getMesInscriptions({ signal: controller.signal })
      .then((data) =>
        setState({ attempt, data: Array.isArray(data) ? data : [], error: null }),
      )
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ attempt, data: null, error });
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getFavoris({ signal: controller.signal })
      .then((data) =>
        setFavorites({ loading: false, data: Array.isArray(data) ? data : [] }),
      )
      .catch((error) => {
        if (error?.name !== "AbortError") setFavorites({ loading: false, data: [] });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  const loading = state.attempt !== attempt;
  const lists = groups(state.data ?? []);
  // Un favori retiré depuis une carte disparaît aussitôt de la liste.
  const favoris = favoritesLoaded
    ? favorites.data.filter((evenement) => favoriteIds.has(evenement.id))
    : favorites.data;
  const counts = {
    avenir: lists.avenir.length,
    attente: lists.attente.length,
    termines: lists.termines.length,
    favoris: favoris.length,
  };

  async function handleCancel() {
    if (cancelling || !confirming) return;
    setCancelling(true);
    const enAttente = confirming.statut === "LISTE_ATTENTE";
    try {
      await annulerInscription(confirming.evenement.id);
      setMessage({
        type: "success",
        text: enAttente
          ? `Vous avez quitté la liste d'attente de « ${confirming.evenement.titre} ».`
          : `Votre inscription à « ${confirming.evenement.titre} » a été annulée.`,
      });
    } catch (error) {
      const detail = typeof error?.data?.detail === "string" ? error.data.detail : "";
      setMessage({
        type: "error",
        text:
          detail || "L'annulation n'a pas pu être enregistrée. Réessayez plus tard.",
      });
    } finally {
      setCancelling(false);
      setConfirming(null);
      setAttempt((value) => value + 1);
    }
  }

  const rows = tab === "favoris" ? [] : lists[tab];

  return (
    <div className="page">
      <SiteHeader />
      <main className="mes-inscriptions">
        <h1 className="mes-inscriptions__title">Mes inscriptions</h1>

        <p className="mes-inscriptions__info">
          <InfoIcon />
          <span>
            Les inscriptions gratuites peuvent être annulées avant l'événement. Pour
            annuler une inscription payée, contactez l'organisateur.
          </span>
        </p>

        {message && (
          <p
            ref={messageRef}
            tabIndex={-1}
            className={
              message.type === "success"
                ? "mes-inscriptions__message"
                : "mes-inscriptions__message mes-inscriptions__message--error"
            }
            role={message.type === "success" ? "status" : "alert"}
          >
            {message.type === "success" && <CheckIcon />}
            <span>
              {message.type === "error" && "Erreur : "}
              {message.text}
            </span>
          </p>
        )}

        <div className="tabs" role="tablist" aria-label="Mes inscriptions">
          {TABS.map((item) => (
            <button
              key={item.key}
              id={`tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls="tab-panel"
              className="tabs__tab"
              onClick={() => setTab(item.key)}
            >
              {item.label} ({counts[item.key]})
            </button>
          ))}
        </div>

        <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {loading && tab !== "favoris" && (
            <p className="mes-inscriptions__muted" role="status">
              Chargement de vos inscriptions…
            </p>
          )}
          {!loading && state.error && tab !== "favoris" && (
            <div
              className="mes-inscriptions__message mes-inscriptions__message--error"
              role="alert"
            >
              <span>Erreur : impossible de charger vos inscriptions.</span>
              <button
                type="button"
                className="row-button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Réessayer
              </button>
            </div>
          )}
          {!loading && !state.error && tab !== "favoris" && rows.length === 0 && (
            <div className="mes-inscriptions__empty">
              <p>
                {tab === "avenir" && "Aucune inscription à venir."}
                {tab === "attente" && "Vous n'êtes sur aucune liste d'attente."}
                {tab === "termines" && "Aucun événement terminé pour le moment."}
              </p>
              <Link className="row-button row-button--primary" to="/evenements">
                Découvrir les événements
              </Link>
            </div>
          )}
          {tab !== "favoris" && rows.length > 0 && (
            <ul className="inscription-rows">
              {rows.map((inscription) => (
                <InscriptionRow
                  key={inscription.id}
                  inscription={inscription}
                  past={tab === "termines"}
                  onCancel={() => setConfirming(inscription)}
                  onTicket={(button) => setTicket({ id: inscription.id, button })}
                />
              ))}
            </ul>
          )}
          {tab === "favoris" && (
            <FavoritesGrid loading={favorites.loading} favoris={favoris} />
          )}
        </div>

        {tab !== "favoris" && (
          <section className="mes-favoris" aria-labelledby="mes-favoris-title">
            <div className="mes-favoris__head">
              <h2 id="mes-favoris-title" className="section-title">
                Mes favoris
              </h2>
              {favoris.length > 0 && (
                <button
                  type="button"
                  className="mes-favoris__more"
                  onClick={() => setTab("favoris")}
                >
                  Tout voir
                </button>
              )}
            </div>
            <FavoritesGrid loading={favorites.loading} favoris={favoris.slice(0, 2)} />
          </section>
        )}
      </main>
      <SiteFooter />

      {ticket && (
        <TicketDialog
          inscriptionId={ticket.id}
          onClose={() => {
            ticket.button?.focus();
            setTicket(null);
          }}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={
            confirming.statut === "LISTE_ATTENTE"
              ? "Quitter la liste d'attente ?"
              : "Annuler votre inscription ?"
          }
          confirmLabel={
            confirming.statut === "LISTE_ATTENTE"
              ? "Oui, quitter la liste d'attente"
              : "Oui, annuler mon inscription"
          }
          cancelLabel={
            confirming.statut === "LISTE_ATTENTE"
              ? "Non, rester sur la liste"
              : "Non, garder mon inscription"
          }
          busy={cancelling}
          busyLabel="Annulation en cours…"
          onConfirm={handleCancel}
          onCancel={() => setConfirming(null)}
        >
          <p>
            « {confirming.evenement.titre} » :{" "}
            {confirming.statut === "LISTE_ATTENTE"
              ? "vous perdrez votre place dans la liste d'attente."
              : "votre place sera libérée pour un autre étudiant."}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function InscriptionRow({ inscription, past, onCancel, onTicket }) {
  const { evenement } = inscription;
  const badge = dateBadge(evenement.date_debut);
  const { day, hour } = formatEventDate(evenement.date_debut);
  const enAttente = inscription.statut === "LISTE_ATTENTE";
  const canCancel =
    !past &&
    !evenement.is_paid &&
    !FERMES.includes(evenement.statut) &&
    !isPast(evenement.date_debut);

  return (
    <li className="inscription-row">
      <span className="date-badge" aria-hidden="true">
        <strong>{badge.number}</strong>
        <span>{badge.month}</span>
      </span>
      <EventImage src={evenement.image_url} className="inscription-row__img" />
      <div className="inscription-row__text">
        {evenement.categories?.[0] && (
          <span className="chip chip--sand">{evenement.categories[0].nom}</span>
        )}
        {evenement.is_paid && (
          <span className="chip chip--sand">
            Payant · {formatEventPrice(evenement.prix)}
          </span>
        )}
        <h2 className="inscription-row__title">{evenement.titre}</h2>
        <p className="inscription-row__meta">
          <CalendarIcon />
          <span>
            {day} · {hour}
          </span>
          <MapPinIcon />
          <span>{evenement.lieu}</span>
        </p>
      </div>
      <div className="inscription-row__actions">
        {past ? (
          <span className="chip chip--dark">Terminé</span>
        ) : enAttente ? (
          <span className="chip chip--sand">
            Liste d'attente
            {inscription.position_liste_attente
              ? ` · position ${inscription.position_liste_attente}`
              : ""}
          </span>
        ) : (
          <span className="chip chip--teal">Confirmée</span>
        )}
        {!enAttente && !past && (
          <button
            type="button"
            className="row-button row-button--primary"
            onClick={(event) => onTicket(event.currentTarget)}
            aria-haspopup="dialog"
          >
            <TicketIcon />
            Mon billet
            <span className="visually-hidden"> : {evenement.titre}</span>
          </button>
        )}
        <Link
          className="row-button"
          to={`/evenements/${evenement.id}`}
          aria-label={`Voir ${evenement.titre}`}
        >
          Voir
        </Link>
        {canCancel && (
          <button
            type="button"
            className={
              enAttente
                ? "row-button row-button--dark"
                : "row-button row-button--danger"
            }
            onClick={onCancel}
            aria-haspopup="dialog"
          >
            {enAttente ? "Quitter la liste d'attente" : "Annuler mon inscription"}
            <span className="visually-hidden"> : {evenement.titre}</span>
          </button>
        )}
      </div>
    </li>
  );
}

function FavoritesGrid({ loading, favoris }) {
  if (loading) {
    return (
      <p className="mes-inscriptions__muted" role="status">
        Chargement de vos favoris…
      </p>
    );
  }
  return (
    <ul className="tile-grid mes-favoris__grid">
      {favoris.map((evenement) => (
        <li key={evenement.id}>
          <EventTile evenement={evenement} />
        </li>
      ))}
      <li>
        <Link className="favorite-empty" to="/evenements">
          <HeartIcon />
          <span>Ajoutez des événements à vos favoris pour les retrouver ici.</span>
        </Link>
      </li>
    </ul>
  );
}
