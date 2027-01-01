import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { setTokens } from "../services/session";
import { YEAR, session } from "../test/eventForm";
import { ETUDIANT, mockApi } from "../test/mockApi";

const EVENT_DATE = `${YEAR}-12-15T14:00:00Z`;

const NOTIFICATION = {
  id: 8,
  message: "Nouvel événement recommandé : Intelligence artificielle",
  lu: false,
  date_creation: EVENT_DATE,
  evenement: {
    id: 7,
    titre: "Atelier IA générative",
    date_debut: EVENT_DATE,
    lieu: "Salle 3, FPK",
  },
};

function setup({
  notifications,
  unreadCounts = [{ status: 200, body: { unread_count: 1 } }],
  routes = {},
}) {
  setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...session(ETUDIANT),
    "GET /api/notifications/": {
      status: 200,
      body: {
        count: notifications.length,
        next: null,
        previous: null,
        results: notifications,
        unread_count: notifications.filter((item) => !item.lu).length,
      },
    },
    "GET /api/notifications/unread-count/": unreadCounts,
    ...routes,
  });
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: ["/notifications"],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, router, user };
}

describe("NotificationsPage", () => {
  it("shows a personalized event and marks it as read", async () => {
    const { user, fetchSpy } = setup({
      notifications: [NOTIFICATION],
      unreadCounts: [
        { status: 200, body: { unread_count: 1 } },
        { status: 200, body: { unread_count: 0 } },
      ],
      routes: {
        "POST /api/notifications/8/read/": {
          status: 200,
          body: { id: 8, lu: true },
        },
      },
    });

    expect(await screen.findByRole("heading", { name: "Notifications" })).toBeVisible();
    expect(await screen.findByText("Atelier IA générative")).toBeVisible();
    expect(screen.getByRole("link", { name: "Voir" })).toHaveAttribute(
      "href",
      "/evenements/7",
    );
    expect(
      screen.getByRole("link", { name: /Notifications, 1 non lue/ }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Marquer comme lu.*Atelier IA générative/ }),
    );

    expect(
      await screen.findByRole("link", { name: "Notifications" }),
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("renders a useful empty state when there are no notifications", async () => {
    setup({
      notifications: [],
      unreadCounts: [{ status: 200, body: { unread_count: 0 } }],
    });

    expect(
      await screen.findByRole("heading", { name: "Rien de nouveau pour le moment" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Parcourir les événements" }),
    ).toHaveAttribute("href", "/evenements");
    expect(
      screen.queryByRole("button", { name: "Tout marquer comme lu" }),
    ).not.toBeInTheDocument();
  });

  it("shows a retry when loading fails, then renders the empty state", async () => {
    const { user } = setup({
      notifications: [],
      unreadCounts: [{ status: 200, body: { unread_count: 0 } }],
      routes: {
        "GET /api/notifications/": [
          "network",
          {
            status: 200,
            body: {
              count: 0,
              next: null,
              previous: null,
              results: [],
              unread_count: 0,
            },
          },
        ],
      },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de charger vos notifications.",
    );
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { name: "Rien de nouveau pour le moment" }),
    ).toBeVisible();
  });

  it("marks all unread notifications as read", async () => {
    const { user, fetchSpy } = setup({
      notifications: [NOTIFICATION],
      unreadCounts: [
        { status: 200, body: { unread_count: 1 } },
        { status: 200, body: { unread_count: 0 } },
      ],
      routes: {
        "POST /api/notifications/read-all/": {
          status: 200,
          body: { updated: 1 },
        },
      },
    });

    await user.click(
      await screen.findByRole("button", { name: "Tout marquer comme lu" }),
    );

    expect(
      await screen.findByRole("link", { name: "Notifications" }),
    ).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
  });
});
