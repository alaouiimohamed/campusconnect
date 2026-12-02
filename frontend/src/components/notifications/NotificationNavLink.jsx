import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import { BellIcon } from "../icons";
import {
  getUnreadNotificationCount,
  NOTIFICATIONS_CHANGED_EVENT,
} from "../../services/notifications";

export default function NotificationNavLink() {
  const [unreadCount, setUnreadCount] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    function loadCount() {
      getUnreadNotificationCount({ signal: controller.signal })
        .then(({ unread_count: count }) => {
          setUnreadCount(count);
          setUnavailable(false);
        })
        .catch((error) => {
          if (error?.name !== "AbortError") setUnavailable(true);
        });
    }

    loadCount();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, loadCount);
    window.addEventListener("focus", loadCount);
    const interval = window.setInterval(loadCount, 60_000);
    return () => {
      controller.abort();
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, loadCount);
      window.removeEventListener("focus", loadCount);
      window.clearInterval(interval);
    };
  }, []);

  const accessibleCount = unavailable
    ? "compteur indisponible"
    : unreadCount
      ? `${unreadCount} non lue${unreadCount > 1 ? "s" : ""}`
      : "";

  return (
    <NavLink
      className="site-header__link site-header__notification-link"
      to="/notifications"
      aria-label={`Notifications${accessibleCount ? `, ${accessibleCount}` : ""}`}
    >
      <BellIcon />
      <span>Notifications</span>
      {unavailable && (
        <span className="site-header__notification-count" aria-hidden="true">
          !
        </span>
      )}
      {!unavailable && unreadCount > 0 && (
        <span className="site-header__notification-count" aria-hidden="true">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </NavLink>
  );
}
