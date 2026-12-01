import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../../App";
import { getRefreshToken, setTokens } from "../../services/session";
import { CATEGORIES, session } from "../../test/eventForm";
import {
  ETUDIANT,
  ORGANISATEUR,
  PROFESSEUR,
  callsTo,
  mockApi,
} from "../../test/mockApi";

const NAV = { name: "Navigation principale" };
const LOGOUT = "POST /api/auth/logout/";
const FUTUR = `${new Date().getFullYear() + 1}-12-15T14:00:00Z`;

const EVENEMENT = {
  id: 7,
  titre: "Atelier IA générative",
  date_debut: FUTUR,
  date_fin: FUTUR.replace("14:00", "17:00"),
  lieu: "Salle 3, FPK",
  capacite: 40,
  places_restantes: 18,
  statut: "PUBLIE",
  categories: [{ id: 2, nom: "Atelier" }],
};

/** Routes des pages publiques : catalogue, catégories et détail. */
const PAGES = {
  "GET /api/categories/": { status: 200, body: CATEGORIES },
  "GET /api/evenements/?page_size=12": {
    status: 200,
    body: { count: 1, next: null, previous: null, results: [EVENEMENT] },
  },
  "GET /api/evenements/?page_size=12&recherche=IA": {
    status: 200,
    body: { count: 1, next: null, previous: null, results: [EVENEMENT] },
  },
  "GET /api/evenements/7/": { status: 200, body: EVENEMENT },
  "GET /api/inscriptions/mes/": { status: 200, body: [] },
};

/** `url` affichée par un visiteur (`user` null) ou un utilisateur connecté. */
function setup({ url = "/evenements", user = null, routes = {} } = {}) {
  if (user) setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({ ...PAGES, ...(user && session(user)), ...routes });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router, nav: screen.getByRole("navigation", NAV) };
}

describe("SiteHeader – visiteur", () => {
  it("logo, « Événements », « Se connecter » et « Créer un compte »", async () => {
    const { nav } = setup();

    expect(within(nav).getByRole("link", { name: "Synapse, accueil" })).toHaveAttribute(
      "href",
      "/",
    );
    const evenements = within(nav).getByRole("link", { name: "Événements" });
    expect(evenements).toHaveAttribute("href", "/evenements");
    expect(evenements).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/connexion?retour=%2Fevenements",
    );
    expect(within(nav).getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/inscription",
    );
    expect(
      within(nav).queryByRole("link", { name: "Mon espace" }),
    ).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("button", { name: "Déconnexion" }),
    ).not.toBeInTheDocument();
    // La barre est au-dessus du contenu principal, pas dedans.
    expect(screen.getByRole("main")).not.toContainElement(nav);
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
  });

  it("« Se connecter » revient à la page actuelle, filtres compris", async () => {
    const { nav } = setup({ url: "/evenements?recherche=IA" });
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });

    expect(within(nav).getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/connexion?retour=%2Fevenements%3Frecherche%3DIA",
    );
  });

  it("sur la page d'un événement : même barre, « Événements » n'est pas la page actuelle", async () => {
    const { nav } = setup({ url: "/evenements/7" });

    await screen.findByRole("heading", { level: 1, name: "Atelier IA générative" });
    expect(within(nav).getByRole("link", { name: "Événements" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(nav).getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/connexion?retour=%2Fevenements%2F7",
    );
  });
});

describe("SiteHeader – utilisateur connecté", () => {
  it.each([
    ["étudiant", ETUDIANT, "/accueil"],
    ["organisateur", ORGANISATEUR, "/organisateur"],
    ["professeur", PROFESSEUR, "/organisateur"],
  ])(
    "%s : « Mon espace » mène à son espace, avec « Déconnexion »",
    async (_, user, espace) => {
      const { nav } = setup({ user });

      expect(
        await within(nav).findByRole("link", { name: "Mon espace" }),
      ).toHaveAttribute("href", espace);
      expect(within(nav).getByRole("button", { name: "Déconnexion" })).toBeEnabled();
      expect(
        within(nav).queryByRole("link", { name: "Se connecter" }),
      ).not.toBeInTheDocument();
      expect(
        within(nav).queryByRole("link", { name: "Créer un compte" }),
      ).not.toBeInTheDocument();
    },
  );

  it("n'affiche ni l'un ni l'autre pendant la restauration de la session", async () => {
    const { nav } = setup({ user: ETUDIANT });

    // Session en cours de restauration (refresh puis /me/ pas encore reçus).
    expect(
      within(nav).queryByRole("link", { name: "Se connecter" }),
    ).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Mon espace" }),
    ).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Événements" })).toBeInTheDocument();

    expect(
      await within(nav).findByRole("link", { name: "Mon espace" }),
    ).toBeInTheDocument();
  });

  it("« Déconnexion » : jeton révoqué, reste sur la page, focus sur « Se connecter »", async () => {
    const { user, nav, router, fetchSpy } = setup({
      url: "/evenements/7",
      user: ETUDIANT,
      routes: { [LOGOUT]: { status: 200, body: {} } },
    });
    await screen.findByRole("button", { name: "S'inscrire" });

    await user.click(within(nav).getByRole("button", { name: "Déconnexion" }));

    const login = await within(nav).findByRole("link", { name: "Se connecter" });
    expect(login).toHaveFocus();
    expect(router.state.location.pathname).toBe("/evenements/7");
    expect(callsTo(fetchSpy, LOGOUT)[0].body).toEqual({ refresh: "refresh-1" });
    expect(getRefreshToken()).toBeNull();
    // Le bouton d'inscription suit : le visiteur doit se connecter.
    expect(
      screen.getByRole("link", { name: "Se connecter pour s'inscrire" }),
    ).toBeInTheDocument();
  });

  it("« Déconnexion » sans réponse du serveur : déconnecté quand même", async () => {
    const { user, nav } = setup({
      user: ETUDIANT,
      routes: { [LOGOUT]: "network" },
    });

    await user.click(await within(nav).findByRole("button", { name: "Déconnexion" }));

    expect(
      await within(nav).findByRole("link", { name: "Se connecter" }),
    ).toHaveFocus();
    expect(getRefreshToken()).toBeNull();
  });
});
