import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";

/** Outils communs aux tests des pages de création (US07) et de modification (US08). */

export const CATEGORIES = [
  { id: 2, nom: "Atelier", description: "", abrv: "ATEL" },
  { id: 1, nom: "Conférence", description: "", abrv: "CONF" },
];

// Dates toujours dans le futur, quel que soit le jour où les tests tournent.
export const YEAR = new Date().getFullYear() + 1;
export const DEBUT = `${YEAR}-12-15T09:00`;
export const FIN = `${YEAR}-12-15T17:00`;

/** Session restaurée au démarrage pour `user` (refresh puis /me/). */
export function session(user) {
  return {
    "POST /api/auth/refresh/": {
      status: 200,
      body: { access: "access-1", refresh: "refresh-1" },
    },
    "GET /api/auth/me/": { status: 200, body: user },
    "GET /api/notifications/unread-count/": {
      status: 200,
      body: { unread_count: 0 },
    },
  };
}

export async function waitForCategories() {
  await waitFor(() =>
    expect(screen.getByRole("option", { name: "Conférence" })).toBeInTheDocument(),
  );
}

/** Le champ datetime-local se remplit d'un coup (la saisie caractère par caractère n'est pas gérée par jsdom). */
export function setDate(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** Message d'erreur relié au champ par aria-describedby (undefined s'il n'y en a pas). */
export function fieldError(label) {
  const field = screen.getByLabelText(label);
  const ids = (field.getAttribute("aria-describedby") ?? "").split(" ");
  const error = ids.map((id) => document.getElementById(id)).find(Boolean);
  return error?.textContent;
}
