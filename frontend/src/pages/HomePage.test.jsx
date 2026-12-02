import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { formatEventDate, hourRange } from "../components/event/eventFormat";
import { setTokens } from "../services/session";
import { CATEGORIES, session } from "../test/eventForm";
import { ETUDIANT, mockApi } from "../test/mockApi";

const YEAR = new Date().getFullYear() + 1;
const CATALOGUE = "GET /api/evenements/?page_size=6";

function evenement(id, titre, overrides = {}) {
  return {
    id,
    titre,
    description: "Description.",
    date_debut: `${YEAR}-12-1${id}T14:00:00Z`,
    date_fin: `${YEAR}-12-1${id}T17:00:00Z`,
    lieu: "Salle 3, FPK",
    capacite: 40,
    places_restantes: 18,
    statut: "PUBLIE",
    categories: [{ id: 2, nom: "Atelier" }],
    image_url: "",
    ...overrides,
  };
}

const EVENTS = [
  evenement(1, "Atelier IA générative"),
  evenement(2, "Conférence cybersécurité", {
    categories: [{ id: 1, nom: "Conférence" }],
  }),
  evenement(3, "Hackathon campus 24 h", { statut: "COMPLET", places_restantes: 0 }),
];

const PAGE = { count: 24, next: null, previous: null, results: EVENTS };

function setup({ routes = {}, user = null } = {}) {
  if (user) setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    [CATALOGUE]: { status: 200, body: PAGE },
    "GET /api/categories/": { status: 200, body: CATEGORIES },
    ...(user && session(user)),
    ...routes,
  });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: ["/"],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

describe("HomePage – contenu", () => {
  it("affiche le préchargeur pendant le chargement du catalogue", () => {
    setup();

    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Chargement de la page d'accueil…")).toBeInTheDocument();
  });

  it("affiche le titre, les chiffres du catalogue et le titre du document", async () => {
    setup();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Toute la vie du campus, au même endroit.",
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("24")).toBeInTheDocument();
    expect(screen.getByText("24").closest("li")).toHaveTextContent(
      "24 événements à venir",
    );
    expect(screen.getByText("catégories").closest("li")).toHaveTextContent(
      "2 catégories",
    );
    expect(document.title).toBe("Synapse · La vie du campus");
  });

  it("met en avant le prochain événement, avec un lien vers sa page", async () => {
    setup();

    const next = (await screen.findByText("Prochain événement")).closest("a");
    expect(next).toHaveAttribute("href", "/evenements/1");
    expect(next).toHaveTextContent("Atelier IA générative");
    expect(next).toHaveTextContent(
      `${formatEventDate(EVENTS[0].date_debut).day} · Salle 3, FPK`,
    );
    expect(next).toHaveTextContent("18 places restantes");
  });

  it("liste les événements à venir, chacun menant à sa page", async () => {
    setup();

    const section = await screen.findByRole("region", { name: "Événements à venir" });
    const titles = await within(section).findAllByRole("heading", { level: 3 });
    expect(titles.map((heading) => heading.textContent)).toEqual([
      "Atelier IA générative",
      "Conférence cybersécurité",
      "Hackathon campus 24 h",
    ]);
    expect(
      within(section).getByRole("link", { name: "Atelier IA générative" }),
    ).toHaveAttribute("href", "/evenements/1");
    expect(
      within(section).getByRole("link", { name: "Tous les événements" }),
    ).toHaveAttribute("href", "/evenements");
  });

  it("propose la liste d'attente pour un événement complet", async () => {
    setup();

    const card = await screen.findByRole("article", { name: "Hackathon campus 24 h" });
    expect(card).toHaveTextContent("Complet");
    expect(
      within(card).getByRole("link", {
        name: "Liste d'attente : Hackathon campus 24 h",
      }),
    ).toHaveAttribute("href", "/evenements/3");
  });

  it("un visiteur qui clique sur le cœur est invité à se connecter", async () => {
    const { user, router } = setup();

    await user.click(
      await screen.findByRole("button", { name: "Favori : Atelier IA générative" }),
    );

    expect(router.state.location.pathname).toBe("/connexion");
    expect(router.state.location.search).toBe("?retour=%2F");
  });

  it("erreur du catalogue : message et « Réessayer »", async () => {
    const { user } = setup({
      routes: { [CATALOGUE]: ["network", { status: 200, body: PAGE }] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : impossible de charger les événements.",
    );
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(
      await screen.findByRole("article", { name: "Atelier IA générative" }),
    ).toBeInTheDocument();
  });

  it("mène les organisateurs vers leur page de connexion", async () => {
    setup();

    expect(
      await screen.findByRole("link", { name: "Espace organisateur" }),
    ).toHaveAttribute("href", "/organisateur/connexion");
  });
});

describe("HomePage – barre du site", () => {
  it("« Login » ouvre le choix de connexion", async () => {
    const { user, router } = setup();

    await user.click(screen.getByRole("link", { name: "Login" }));

    expect(router.state.location.pathname).toBe("/connexion/choix");
    expect(
      screen.getByRole("heading", { level: 1, name: "Se connecter" }),
    ).toBeInTheDocument();
  });

  it("« Sign Up » ouvre le choix d'inscription", async () => {
    const { user, router } = setup();

    await user.click(screen.getByRole("link", { name: "Sign Up" }));

    expect(router.state.location.pathname).toBe("/inscription/choix");
    expect(
      screen.getByRole("heading", { level: 1, name: "Créer un compte" }),
    ).toBeInTheDocument();
  });

  it("un étudiant connecté voit sa navigation", async () => {
    setup({
      user: ETUDIANT,
      routes: { "GET /api/favoris/": { status: 200, body: [] } },
    });

    expect(
      await screen.findByRole("link", { name: "Mes inscriptions" }),
    ).toHaveAttribute("href", "/mes-inscriptions");
    expect(screen.queryByRole("link", { name: "Login" })).not.toBeInTheDocument();
  });
});

describe("eventFormat", () => {
  it("formate la date et l'heure (heure locale)", () => {
    // 10 décembre 2026 à 14 h, heure locale : indépendant du fuseau de la machine.
    expect(formatEventDate(new Date(2026, 11, 10, 14).toISOString())).toEqual({
      day: "Jeu. 10 déc.",
      hour: "14 h",
    });
  });

  it("calcule la plage horaire et la durée", () => {
    const debut = new Date(2026, 11, 10, 14).toISOString();
    const fin = new Date(2026, 11, 10, 17, 30).toISOString();
    expect(hourRange(debut, fin)).toBe("14 h – 17 h 30 (3 h 30)");
    expect(hourRange(debut, null)).toBe("14 h");
  });
});
