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

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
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

  return (
    <div className="page">
      <SiteHeader />
      <main className="notifications-page">
        <header className="notifications-page__header">
          <div>
            <h1>Notifications</h1>
            <p className="notifications-page__lead">
              Les nouveaux événements qui correspondent à vos préférences.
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

        {data && data.results.length === 0 && (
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

        {data && data.results.length > 0 && (
          <>
            <ul className="notifications-list">
              {data.results.map((notification) => (
                <li
                  key={notification.id}
                  className={
                    notification.lu
                      ? "notifications-list__item"
                      : "notifications-list__item notifications-list__item--unread"
                  }
                >
                  <article>
                    <div className="notifications-list__content">
                      <p className="notifications-list__label">
                        {notification.lu ? "Événement recommandé" : "Nouveau pour vous"}
                      </p>
                      <p>{notification.message}</p>
                      {notification.evenement ? (
                        <div className="notifications-list__event">
                          <Link to={`/evenements/${notification.evenement.id}`}>
                            {notification.evenement.titre}
                          </Link>
                          {notification.evenement.date_debut && (
                            <span>
                              {DATE_FORMAT.format(
                                new Date(notification.evenement.date_debut),
                              )}
                            </span>
                          )}
                          {notification.evenement.lieu && (
                            <span>{notification.evenement.lieu}</span>
                          )}
                        </div>
                      ) : (
                        <p className="notifications-list__unavailable">
                          Cet événement n'est plus disponible.
                        </p>
                      )}
                      <time dateTime={notification.date_creation}>
                        {DATE_FORMAT.format(new Date(notification.date_creation))}
                      </time>
                    </div>
                    {!notification.lu && (
                      <button
                        type="button"
                        className="notifications-page__button"
                        onClick={() => markAsRead(notification)}
                        disabled={busy !== null}
                      >
                        {busy === notification.id ? "Mise à jour…" : "Marquer comme lu"}
                        <span className="visually-hidden">
                          : {notification.evenement?.titre ?? notification.message}
                        </span>
                      </button>
                    )}
                  </article>
                </li>
              ))}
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
