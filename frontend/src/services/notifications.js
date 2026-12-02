import { authRequest } from "./auth";

export function getNotifications({ page, signal } = {}) {
  const params = new URLSearchParams();
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return authRequest(`/api/notifications/${query ? `?${query}` : ""}`, { signal });
}

export function getUnreadNotificationCount(options) {
  return authRequest("/api/notifications/unread-count/", options);
}

export function markNotificationRead(id, options) {
  return authRequest(`/api/notifications/${id}/read/`, {
    ...options,
    method: "POST",
  });
}

export function markAllNotificationsRead(options) {
  return authRequest("/api/notifications/read-all/", {
    ...options,
    method: "POST",
  });
}

export const NOTIFICATIONS_CHANGED_EVENT = "campusconnect:notifications-changed";

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
