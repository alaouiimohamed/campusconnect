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
  description: "Initiation pratique.",
  date_debut: FUTUR,
  date_fin: FUTUR.replace("14:00", "17:00"),
  lieu: "Salle 3, FPK",
  capacite: 40,
  places_restantes: 18,
  statut: "PUBLIE",
  categories: [{ id: 2, nom: "Atelier" }],
};

const PAGE = { count: 1, next: null, previous: null, results: [EVENEMENT] };

/** Routes des pages publiques : catalogue, catégories et détail. */
const PAGES = {
  "GET /api/categories/": { status: 200, body: CATEGORIES },
  "GET /api/evenements/?page_size=12": { status: 200, body: PAGE },
  "GET /api/evenements/?page_size=12&recherche=IA": { status: 200, body: PAGE },
  "GET /api/evenements/?page_size=4&categorie=2": { status: 200, body: PAGE },
  "GET /api/evenements/7/": { status: 200, body: EVENEMENT },
  "GET /api/inscriptions/mes/": { status: 200, body: [] },
  "GET /api/preferences/": { status: 200, body: { centres_interet: [] } },
  "GET /api/favoris/": { status: 200, body: [] },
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
  const header = screen.getByRole("banner");
  return {
    fetchSpy,
    user: userEv,
    router,
    header,
    nav: screen.getByRole("navigation", NAV),
  };
}

describe("SiteHeader – visiteur", () => {
  it("logo, Accueil, Événements, « Login » et « Sign Up »", async () => {
    const { header, nav } = setup();

    expect(
      within(header).getByRole("link", { name: "Synapse, accueil" }),
    ).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "Accueil" })).toHaveAttribute(
      "href",
      "/",
    );
    const evenements = within(nav).getByRole("link", { name: "Événements" });
    expect(evenements).toHaveAttribute("href", "/evenements");
    expect(evenements).toHaveAttribute("aria-current", "page");
    expect(within(header).getByRole("link", { name: "Login" })).toHaveAttribute(
      "href",
      "/connexion/choix?retour=%2Fevenements",
    );
    expect(within(header).getByRole("link", { name: "Sign Up" })).toHaveAttribute(
      "href",
      "/inscription/choix?retour=%2Fevenements",
    );
    expect(
      within(header).queryByRole("button", { name: "Déconnexion" }),
    ).not.toBeInTheDocument();
    // La barre est au-dessus du contenu principal, pas dedans.
    expect(screen.getByRole("main")).not.toContainElement(header);
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
  });

  it("« Login » revient à la page actuelle, filtres compris", async () => {
    const { header } = setup({ url: "/evenements?recherche=IA" });
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });

    expect(within(header).getByRole("link", { name: "Login" })).toHaveAttribute(
      "href",
      "/connexion/choix?retour=%2Fevenements%3Frecherche%3DIA",
    );
  });

  it("« Login » puis « visiteur » : connexion étudiant avec le même retour", async () => {
    const { header, user, router } = setup({ url: "/evenements/7" });
    await screen.findByRole("heading", { level: 1, name: "Atelier IA générative" });

    await user.click(within(header).getByRole("link", { name: "Login" }));
    await user.click(
      screen.getByRole("link", { name: /Se connecter en tant que visiteur/ }),
    );

    expect(router.state.location.pathname).toBe("/connexion");
    expect(router.state.location.search).toBe("?retour=%2Fevenements%2F7");
  });

  it("le menu se replie derrière « Menu » (petit écran)", async () => {
    const { header, user } = setup();
    const menu = within(header).getByRole("button", { name: "Menu" });

    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    await screen.findByRole("heading", { level: 2, name: "Atelier IA générative" });
  });
});

describe("SiteHeader – utilisateur connecté", () => {
  it("étudiant : Accueil, Événements, Mes inscriptions, Profil et initiales", async () => {
    const { header, nav } = setup({ user: ETUDIANT });

    expect(
      await within(nav).findByRole("link", { name: "Mes inscriptions" }),
    ).toHaveAttribute("href", "/mes-inscriptions");
    expect(within(nav).getByRole("link", { name: "Accueil" })).toHaveAttribute(
      "href",
      "/accueil",
    );
    expect(within(nav).getByRole("link", { name: "Profil" })).toHaveAttribute(
      "href",
      "/profil",
    );
    expect(within(header).getByText("AB")).toBeInTheDocument();
    expect(within(header).getByText("Amina")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Déconnexion" })).toBeEnabled();
    expect(
      within(header).queryByRole("link", { name: "Login" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["organisateur", ORGANISATEUR, "/organisateur"],
    ["professeur", PROFESSEUR, "/organisateur"],
  ])(
    "%s : « Mon espace » mène à son espace, avec « Déconnexion »",
    async (_, user, espace) => {
      const { header, nav } = setup({ user });

      expect(
        await within(nav).findByRole("link", { name: "Mon espace" }),
      ).toHaveAttribute("href", espace);
      expect(within(header).getByRole("button", { name: "Déconnexion" })).toBeEnabled();
      expect(
        within(nav).queryByRole("link", { name: "Mes inscriptions" }),
      ).not.toBeInTheDocument();
      expect(
        within(header).queryByRole("link", { name: "Sign Up" }),
      ).not.toBeInTheDocument();
    },
  );

  it("n'affiche ni l'un ni l'autre pendant la restauration de la session", async () => {
    const { header, nav } = setup({ user: ETUDIANT });

    // Session en cours de restauration (refresh puis /me/ pas encore reçus).
    expect(
      within(header).queryByRole("link", { name: "Login" }),
    ).not.toBeInTheDocument();
    expect(
      within(header).queryByRole("button", { name: "Déconnexion" }),
    ).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Événements" })).toBeInTheDocument();

    expect(
      await within(header).findByRole("button", { name: "Déconnexion" }),
    ).toBeInTheDocument();
  });

  it("« Déconnexion » : jeton révoqué, reste sur la page, focus sur « Login »", async () => {
    const { user, header, router, fetchSpy } = setup({
      url: "/evenements/7",
      user: ETUDIANT,
      routes: { [LOGOUT]: { status: 200, body: {} } },
    });
    await screen.findByRole("button", { name: "S'inscrire à l'événement" });

    await user.click(within(header).getByRole("button", { name: "Déconnexion" }));

    const login = await within(header).findByRole("link", { name: "Login" });
    expect(login).toHaveFocus();
    expect(router.state.location.pathname).toBe("/evenements/7");
    expect(callsTo(fetchSpy, LOGOUT)[0].body).toEqual({ refresh: "refresh-1" });
    expect(getRefreshToken()).toBeNull();
    // La carte d'inscription suit : le visiteur doit se connecter.
    expect(
      screen.getByRole("link", { name: "S'inscrire à l'événement" }),
    ).toHaveAttribute("href", "/connexion?retour=%2Fevenements%2F7%3Finscrire%3D1");
  });

  it("« Déconnexion » sans réponse du serveur : déconnecté quand même", async () => {
    const { user, header } = setup({
      user: ETUDIANT,
      routes: { [LOGOUT]: "network" },
    });

    await user.click(
      await within(header).findByRole("button", { name: "Déconnexion" }),
    );

    expect(await within(header).findByRole("link", { name: "Login" })).toHaveFocus();
    expect(getRefreshToken()).toBeNull();
  });
});
