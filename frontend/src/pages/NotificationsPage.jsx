import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BellIcon } from "../components/icons";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";
import {
  announceNotificationsChanged,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notifications";
import "./NotificationsPage.css";

const DATE_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

function isRappel(notification) {
  return notification.message?.toLowerCase().startsWith("rappel");
}

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("all"); // "all" | "unread" | "recommended" | "reminders"
  const [state, setState] = useState({ status: "loading", page: 1, attempt: 0 });
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    document.title = "Notifications · Synapse";
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getNotifications({ page, signal: controller.signal })
      .then((data) => setState({ status: "ready", page, attempt, data }))
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setState({ status: "error", page, attempt });
        }
      });
    return () => controller.abort();
  }, [page, attempt]);

  async function markAsRead(notification) {
    if (busy) return;
    setBusy(notification.id);
    setActionError("");
    try {
      await markNotificationRead(notification.id);
      setState((current) => ({
        ...current,
        data: {
          ...current.data,
          unread_count: Math.max(0, current.data.unread_count - 1),
          results: current.data.results.map((item) =>
            item.id === notification.id ? { ...item, lu: true } : item,
          ),
        },
      }));
      announceNotificationsChanged();
    } catch {
      setActionError("La notification n'a pas pu être marquée comme lue.");
    } finally {
      setBusy(null);
    }
  }

  async function markAllAsRead() {
    if (busy) return;
    setBusy("all");
    setActionError("");
    try {
      await markAllNotificationsRead();
      setState((current) => ({
        ...current,
        data: {
          ...current.data,
          unread_count: 0,
          results: current.data.results.map((item) => ({ ...item, lu: true })),
        },
      }));
      announceNotificationsChanged();
    } catch {
      setActionError("Les notifications n'ont pas pu être marquées comme lues.");
    } finally {
      setBusy(null);
    }
  }

  const loading =
    state.status === "loading" || state.page !== page || state.attempt !== attempt;
  const data = state.status === "ready" && !loading ? state.data : null;

  const allItems = data?.results ?? [];
  const filteredItems = allItems.filter((item) => {
    if (filter === "unread") return !item.lu;
    if (filter === "reminders") return isRappel(item);
    if (filter === "recommended") return !isRappel(item);
    return true;
  });

  const filters = [
    { key: "all", label: `Toutes (${data?.count ?? allItems.length})` },
    { key: "unread", label: "Non lues" },
    { key: "recommended", label: "Recommandés" },
    { key: "reminders", label: "Rappels" },
  ];

  return (
    <div className="page">
      <SiteHeader />
      <main className="notifications-page">
        <nav className="notifications-breadcrumb" aria-label="Fil d'Ariane">
          <Link to="/">Tableau de bord</Link>
          <span aria-hidden="true">/</span>
          <span>Notifications</span>
        </nav>

        <header className="notifications-page__header">
          <div>
            <h1>Notifications</h1>
            <p className="notifications-page__lead">
              Les nouveaux événements et rappels qui correspondent à vos préférences.
            </p>
          </div>
          {data?.unread_count > 0 && (
            <button
              type="button"
              className="notifications-page__button"
              onClick={markAllAsRead}
              disabled={busy !== null}
            >
              Tout marquer comme lu
            </button>
          )}
        </header>

        {data && allItems.length > 0 && (
          <div
            className="notifications-filters"
            role="tablist"
            aria-label="Filtrer les notifications"
          >
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={filter === item.key}
                className={
                  filter === item.key
                    ? "notifications-filter notifications-filter--active"
                    : "notifications-filter"
                }
                onClick={() => setFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div className="skeleton notifications-page__skeleton" role="status">
            Chargement des notifications…
          </div>
        )}
        {!loading && state.status === "error" && (
          <div className="notifications-page__message" role="alert">
            <p>Impossible de charger vos notifications.</p>
            <button
              type="button"
              className="notifications-page__button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Réessayer
            </button>
          </div>
        )}
        {actionError && (
          <p className="notifications-page__error" role="alert">
            {actionError}
          </p>
        )}

        {data && allItems.length === 0 && (
          <section className="notifications-page__empty panel">
            <span className="notifications-page__empty-icon" aria-hidden="true">
              <BellIcon />
            </span>
            <h2>Rien de nouveau pour le moment</h2>
            <p>
              Les événements correspondant à vos centres d'intérêt et aux catégories
              choisies apparaîtront ici lorsqu'ils seront publiés.
            </p>
            <Link className="notifications-page__button" to="/evenements">
              Parcourir les événements
            </Link>
          </section>
        )}

        {data && allItems.length > 0 && filteredItems.length === 0 && (
          <section className="notifications-page__empty panel">
            <h2>Aucune notification dans cette catégorie</h2>
            <p>Essayez un autre filtre pour afficher vos notifications.</p>
          </section>
        )}

        {data && filteredItems.length > 0 && (
          <>
            <ul className="notifications-list">
              {filteredItems.map((notification) => {
                const rappel = isRappel(notification);
                return (
                  <li
                    key={notification.id}
                    className={
                      notification.lu
                        ? "notifications-list__item"
                        : "notifications-list__item notifications-list__item--unread"
                    }
                  >
                    <article className="notification-card">
                      <div className="notification-card__top">
                        <div className="notification-card__badges">
                          <span
                            className={
                              rappel
                                ? "notification-badge notification-badge--reminder"
                                : "notification-badge notification-badge--recommended"
                            }
                          >
                            {rappel ? "Rappel" : "Événement recommandé"}
                          </span>
                          {!notification.lu && (
                            <span
                              className="notification-unread-dot"
                              title="Non lue"
                              aria-label="Non lue"
                            />
                          )}
                        </div>
                        <time
                          className="notification-card__time"
                          dateTime={notification.date_creation}
                        >
                          {DATE_FORMAT.format(new Date(notification.date_creation))}
                        </time>
                      </div>

                      <div className="notification-card__body">
                        <div className="notifications-list__content">
                          <p className="notification-card__message">
                            {notification.message}
                          </p>
                          {notification.evenement ? (
                            <div className="notifications-list__event">
                              <span>{notification.evenement.titre}</span>
                              {notification.evenement.date_debut && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {DATE_FORMAT.format(
                                      new Date(notification.evenement.date_debut),
                                    )}
                                  </span>
                                </>
                              )}
                              {notification.evenement.lieu && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{notification.evenement.lieu}</span>
                                </>
                              )}
                            </div>
                          ) : (
                            <p className="notifications-list__unavailable">
                              Cet événement n'est plus disponible.
                            </p>
                          )}
                        </div>

                        <div className="notification-card__actions">
                          {notification.evenement && (
                            <Link
                              to={`/evenements/${notification.evenement.id}`}
                              className="notification-btn-primary"
                            >
                              Voir
                            </Link>
                          )}
                          {!notification.lu && (
                            <button
                              type="button"
                              className="notification-btn-link"
                              onClick={() => markAsRead(notification)}
                              disabled={busy !== null}
                            >
                              {busy === notification.id
                                ? "Mise à jour…"
                                : "Marquer comme lu"}
                              <span className="visually-hidden">
                                :{" "}
                                {notification.evenement?.titre ?? notification.message}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>

            {data.count > 20 && (
              <nav className="notifications-page__pagination" aria-label="Pagination">
                <button
                  type="button"
                  className="notifications-page__button"
                  disabled={!data.previous || busy !== null}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  Précédent
                </button>
                <span>Page {page}</span>
                <button
                  type="button"
                  className="notifications-page__button"
                  disabled={!data.next || busy !== null}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Suivante
                </button>
              </nav>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
