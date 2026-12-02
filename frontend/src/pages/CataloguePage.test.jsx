import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { CATEGORIES } from "../test/eventForm";
import { callsTo, mockApi } from "../test/mockApi";

const LIST = "GET /api/evenements/?page_size=12";
const TITLE = { level: 1, name: "Événements" };

function evenement(overrides = {}) {
  return {
    id: 5,
    titre: "Atelier IA générative",
    description: "Initiation pratique.",
    date_debut: "2030-11-12T09:00:00Z",
    date_fin: "2030-11-12T12:00:00Z",
    lieu: "Salle 3",
    capacite: 40,
    places_restantes: 18,
    statut: "PUBLIE",
    categories: [{ id: 2, nom: "Atelier" }],
    organisateur: { id: 2, first_name: "Youssef", last_name: "Alami" },
    ...overrides,
  };
}

function page(results, count = results.length) {
  return { status: 200, body: { count, next: null, previous: null, results } };
}

function setup({ url = "/evenements", routes = {}, categories } = {}) {
  const fetchSpy = mockApi({
    "GET /api/categories/": categories ?? { status: 200, body: CATEGORIES },
    [LIST]: page([evenement()]),
    ...routes,
  });
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user, router };
}

describe("CataloguePage – affichage", () => {
  it("est publique et affiche les événements en cartes", async () => {
    const { fetchSpy } = setup({
      routes: {
        [LIST]: page([
          evenement(),
          evenement({
            id: 6,
            titre: "Conférence cybersécurité",
            lieu: "Amphi A",
            places_restantes: 1,
            categories: [{ id: 1, nom: "Conférence" }],
          }),
        ]),
      },
    });

    expect(screen.getByRole("heading", TITLE)).toBeInTheDocument();
    expect(screen.getByText("Chargement des événements…")).toBeInTheDocument();
    expect(screen.getByText("Chargement des catégories…")).toBeInTheDocument();

    const titre = await screen.findByRole("heading", {
      level: 2,
      name: "Atelier IA générative",
    });
    const card = titre.closest("article");
    expect(within(card).getByText("Atelier")).toBeInTheDocument();
    const date = card.querySelector("time");
    expect(date).toHaveTextContent("Mar. 12 nov.");
    expect(date).toHaveAttribute("datetime", "2030-11-12T09:00:00Z");
    expect(date.parentElement).toHaveTextContent("Mar. 12 nov. · Salle 3");
    expect(within(card).getByText("18 places restantes")).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: "Atelier IA générative" }),
    ).toHaveAttribute("href", "/evenements/5");
    expect(screen.getByText("1 place restante")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 événements");

    // Catalogue public : aucun jeton envoyé.
    const [call] = callsTo(fetchSpy, LIST);
    expect(call.headers.Authorization).toBeUndefined();
    await waitFor(() => expect(document.title).toBe("Événements · Synapse"));
  });

  it("charge les catégories depuis l'API en filtres, « Tous » sélectionné", async () => {
    setup();

    const group = screen.getByRole("group", { name: "Catégorie" });
    await within(group).findByRole("button", { name: "Conférence" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Tous",
      "Atelier",
      "Conférence",
    ]);
    expect(within(group).getByRole("button", { name: "Tous" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("affiche « Complet » pour un événement complet, même si l'API indique des places", async () => {
    setup({
      routes: {
        [LIST]: page([
          evenement({
            id: 7,
            titre: "Hackathon",
            statut: "COMPLET",
            places_restantes: 0,
          }),
          evenement({
            id: 8,
            titre: "Forum",
            statut: "COMPLET",
            capacite: 40,
            places_restantes: 3,
          }),
          evenement({ id: 9, titre: "Café langues", places_restantes: 0 }),
        ]),
      },
    });

    for (const name of ["Hackathon", "Forum", "Café langues"]) {
      const titre = await screen.findByRole("heading", { level: 2, name });
      const card = titre.closest("article");
      expect(within(card).getByText("Complet")).toBeInTheDocument();
      expect(within(card).queryByText(/places? restantes?/)).not.toBeInTheDocument();
    }
  });

  it("affiche le badge Payant et le tarif sur les événements concernés", async () => {
    setup({
      routes: {
        [LIST]: page([
          evenement({ is_paid: true, prix: "50.00" }),
          evenement({ id: 6, titre: "Atelier gratuit" }),
        ]),
      },
    });

    const paidTitle = await screen.findByRole("heading", {
      level: 2,
      name: "Atelier IA générative",
    });
    expect(paidTitle.closest("article")).toHaveTextContent("Payant · 50 MAD");
    const freeTitle = screen.getByRole("heading", {
      level: 2,
      name: "Atelier gratuit",
    });
    expect(freeTitle.closest("article")).not.toHaveTextContent("Payant");
  });

  it("affiche « Places non limitées » sans capacité", async () => {
    setup({
      routes: {
        [LIST]: page([evenement({ capacite: null, places_restantes: null })]),
      },
    });

    expect(await screen.findByText("Places non limitées")).toBeInTheDocument();
  });
});

describe("CataloguePage – filtres et recherche", () => {
  it("le filtre par catégorie met à jour l'URL et la liste", async () => {
    const { user, router, fetchSpy } = setup({
      routes: {
        [`${LIST}&categorie=1`]: page([
          evenement({ id: 6, titre: "Conférence cybersécurité" }),
        ]),
      },
    });
    const group = screen.getByRole("group", { name: "Catégorie" });

    await user.click(await within(group).findByRole("button", { name: "Conférence" }));

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Conférence cybersécurité",
      }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe("?categorie=1");
    expect(callsTo(fetchSpy, `${LIST}&categorie=1`)).toHaveLength(1);
    expect(within(group).getByRole("button", { name: "Conférence" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(group).getByRole("button", { name: "Tous" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(within(group).getByRole("button", { name: "Tous" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("la recherche par mot-clé met à jour l'URL et revient à la page 1", async () => {
    const { user, router, fetchSpy } = setup({
      url: "/evenements?page=2",
      routes: {
        [`${LIST}&page=2`]: page([evenement()], 13),
        [`${LIST}&recherche=Amphi`]: page([
          evenement({ id: 6, titre: "Conférence cybersécurité", lieu: "Amphi A" }),
        ]),
      },
    });
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });

    await user.type(
      screen.getByLabelText("Rechercher un événement ou un lieu"),
      "  Amphi ",
    );
    await user.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Conférence cybersécurité",
      }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe("?recherche=Amphi");
    expect(callsTo(fetchSpy, `${LIST}&recherche=Amphi`)).toHaveLength(1);
  });

  it("reprend les filtres présents dans l'URL", async () => {
    const { fetchSpy } = setup({
      url: "/evenements?recherche=IA&categorie=2",
      routes: { [`${LIST}&categorie=2&recherche=IA`]: page([evenement()]) },
    });

    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
    expect(screen.getByLabelText("Rechercher un événement ou un lieu")).toHaveValue(
      "IA",
    );
    expect(callsTo(fetchSpy, `${LIST}&categorie=2&recherche=IA`)).toHaveLength(1);
    const group = screen.getByRole("group", { name: "Catégorie" });
    expect(
      await within(group).findByRole("button", { name: "Atelier" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

describe("CataloguePage – pagination", () => {
  it("passe d'une page à l'autre et met à jour l'URL", async () => {
    const { user, router } = setup({
      routes: {
        [LIST]: page([evenement()], 30),
        [`${LIST}&page=2`]: page([evenement({ id: 20, titre: "Page deux" })], 30),
      },
    });

    const nav = await screen.findByRole("navigation", { name: "Pagination" });
    expect(within(nav).getByText("Page 1 sur 3")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /Page précédente/ })).toBeDisabled();

    await user.click(within(nav).getByRole("button", { name: /Page suivante/ }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Page deux" }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe("?page=2");
    expect(screen.getByText("Page 2 sur 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", TITLE)).toHaveFocus();

    await user.click(screen.getByRole("button", { name: /Page précédente/ }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("n'affiche pas de pagination sur une seule page", async () => {
    setup();

    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
    expect(
      screen.queryByRole("navigation", { name: "Pagination" }),
    ).not.toBeInTheDocument();
  });
});

describe("CataloguePage – états", () => {
  it("indique qu'aucun événement n'est publié", async () => {
    setup({ routes: { [LIST]: page([]) } });

    expect(
      await screen.findByText("Aucun événement à venir pour le moment."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Aucun événement");
    expect(
      screen.queryByRole("link", { name: "Afficher tous les événements" }),
    ).not.toBeInTheDocument();
  });

  it("indique qu'aucun événement ne correspond à la recherche", async () => {
    setup({
      url: "/evenements?recherche=zzz",
      routes: { [`${LIST}&recherche=zzz`]: page([]) },
    });

    expect(
      await screen.findByText("Aucun événement ne correspond à votre recherche."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Afficher tous les événements" }),
    ).toHaveAttribute("href", "/evenements");
  });

  it("signale une erreur réseau et permet de réessayer", async () => {
    const { user } = setup({
      routes: { [LIST]: ["network", page([evenement()])] },
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Impossible de charger les événements. Vérifiez votre connexion internet puis réessayez.",
    );

    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("signale l'échec du chargement des catégories et permet de réessayer", async () => {
    const { user } = setup({
      categories: [
        { status: 500, body: {} },
        { status: 200, body: CATEGORIES },
      ],
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erreur : Impossible de charger les catégories.");

    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));

    const group = screen.getByRole("group", { name: "Catégorie" });
    expect(
      await within(group).findByRole("button", { name: "Conférence" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("propose de revenir à la première page quand la page n'existe plus", async () => {
    const { user, router } = setup({
      url: "/evenements?page=9",
      routes: { [`${LIST}&page=9`]: { status: 404, body: {} } },
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erreur : Cette page du catalogue n'existe pas.");

    await user.click(
      within(alert).getByRole("button", { name: "Revenir à la première page" }),
    );

    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
    expect(router.state.location.search).toBe("");
  });
});

describe("EventDetailPage (provisoire, en attendant l'US05)", () => {
  it("une carte du catalogue mène à la page de l'événement avec son titre", async () => {
    const { user, router } = setup({
      routes: {
        "GET /api/evenements/5/": { status: 200, body: evenement() },
      },
    });

    await user.click(
      await screen.findByRole("link", { name: "Atelier IA générative" }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Atelier IA générative" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/evenements/5");
    expect(screen.getByRole("link", { name: "Retour aux événements" })).toHaveAttribute(
      "href",
      "/evenements",
    );
  });

  it("signale un événement introuvable", async () => {
    setup({
      url: "/evenements/99",
      routes: { "GET /api/evenements/99/": { status: 404, body: {} } },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Événement introuvable.",
    );
  });
});
