import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../../App";
import { setTokens } from "../../services/session";
import { session } from "../../test/eventForm";
import {
  ETUDIANT,
  ORGANISATEUR,
  PROFESSEUR,
  TOKEN_NOT_VALID,
  callsTo,
  mockApi,
} from "../../test/mockApi";

const DETAIL = "GET /api/evenements/7/";
const MES = "GET /api/inscriptions/mes/";
const INSCRIPTION = "POST /api/evenements/7/inscription/";
const FUTUR = `${new Date().getFullYear() + 1}-12-15T14:00:00Z`;
const PASSE = `${new Date().getFullYear() - 1}-12-15T14:00:00Z`;

function evenement(overrides = {}) {
  return {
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
    ...overrides,
  };
}

function inscription(statut, overrides = {}) {
  return {
    id: 31,
    statut,
    date_inscription: "2026-11-30T10:15:00+01:00",
    position_liste_attente: statut === "LISTE_ATTENTE" ? 2 : null,
    evenement: { id: 7, titre: "Atelier IA générative" },
    ...overrides,
  };
}

/**
 * Page /evenements/7 ; `user` connecté (session restaurée) ou visiteur
 * (null). `mes` : réponse(s) de GET /api/inscriptions/mes/.
 */
function setup({
  user = ETUDIANT,
  detail = evenement(),
  mes = { status: 200, body: [] },
  routes = {},
  url = "/evenements/7",
} = {}) {
  if (user) setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...(user && session(user)),
    [DETAIL]: { status: 200, body: detail },
    [MES]: mes,
    ...routes,
  });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

function places() {
  return screen.getByTestId("places-restantes");
}

describe("InscriptionButton – visiteur et autres rôles", () => {
  it("visiteur : « Se connecter pour s'inscrire » puis retour à l'événement", async () => {
    const { user, router } = setup({
      user: null,
      routes: {
        "POST /api/auth/login/": {
          status: 200,
          body: { access: "access-1", refresh: "refresh-1", user: ETUDIANT },
        },
      },
    });

    const link = await screen.findByRole("link", {
      name: "Se connecter pour s'inscrire",
    });
    expect(link).toHaveAttribute("href", "/connexion?retour=%2Fevenements%2F7");
    expect(
      screen.queryByRole("button", { name: "S'inscrire" }),
    ).not.toBeInTheDocument();

    await user.click(link);
    await user.type(await screen.findByLabelText("Adresse e-mail"), ETUDIANT.email);
    await user.type(screen.getByLabelText("Mot de passe"), "MotDePasse123!");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(
      await screen.findByRole("button", { name: "S'inscrire" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/evenements/7");
  });

  it.each([
    ["organisateur", ORGANISATEUR],
    ["professeur", PROFESSEUR],
  ])(
    "%s : message explicatif, sans bouton ni requête d'inscriptions",
    async (_, user) => {
      const { fetchSpy } = setup({ user });

      expect(
        await screen.findByText(
          "Les inscriptions aux événements sont réservées aux étudiants.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(callsTo(fetchSpy, MES)).toHaveLength(0);
    },
  );
});

describe("InscriptionButton – étudiant, avant l'inscription", () => {
  it("places disponibles : « S'inscrire »", async () => {
    const { fetchSpy } = setup();

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "S'inscrire" })).toBeEnabled();
    expect(places()).toHaveTextContent("18 places restantes");
    expect(screen.getByText("Salle 3, FPK")).toBeInTheDocument();
    expect(callsTo(fetchSpy, MES)[0].headers.Authorization).toBe("Bearer access-1");
  });

  it("complet : « Rejoindre la liste d'attente »", async () => {
    setup({ detail: evenement({ statut: "COMPLET", places_restantes: 0 }) });

    expect(
      await screen.findByRole("button", { name: "Rejoindre la liste d'attente" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("Complet");
  });

  it("déjà inscrit : « Inscrit », sans bouton", async () => {
    setup({ mes: { status: 200, body: [inscription("CONFIRMEE")] } });

    expect(await screen.findByText("Inscrit")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("en liste d'attente : position affichée, sans bouton", async () => {
    setup({ mes: { status: 200, body: [inscription("LISTE_ATTENTE")] } });

    expect(
      await screen.findByText("En liste d'attente, position 2"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("ignore une inscription annulée et celles des autres événements", async () => {
    setup({
      mes: {
        status: 200,
        body: [
          inscription("ANNULEE"),
          inscription("CONFIRMEE", { id: 40, evenement: { id: 8, titre: "Autre" } }),
        ],
      },
    });

    expect(
      await screen.findByRole("button", { name: "S'inscrire" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Inscrit")).not.toBeInTheDocument();
  });

  it.each([
    ["l'événement a commencé", { date_debut: PASSE, date_fin: PASSE }],
    ["l'événement est en cours", { statut: "EN_COURS" }],
    ["l'événement est terminé", { statut: "TERMINE" }],
  ])("inscriptions fermées si %s", async (_, overrides) => {
    setup({ detail: evenement(overrides) });

    expect(
      await screen.findByText("Les inscriptions sont fermées pour cet événement."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("signale l'échec de la vérification et permet de réessayer", async () => {
    const { user } = setup({
      mes: ["network", { status: 200, body: [] }],
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Impossible de vérifier votre inscription.",
    );

    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));

    expect(
      await screen.findByRole("button", { name: "S'inscrire" }),
    ).toBeInTheDocument();
  });
});

describe("InscriptionButton – réponse 201", () => {
  it("inscription confirmée : message, « Inscrit » et places mises à jour", async () => {
    const { user, fetchSpy } = setup({
      routes: {
        [INSCRIPTION]: {
          status: 201,
          body: { ...inscription("CONFIRMEE"), evenement: 7, places_restantes: 17 },
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    const message = await screen.findByText("Votre inscription est confirmée.");
    expect(message.closest("[role=status]")).toHaveFocus();
    expect(screen.getByText("Inscrit")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(places()).toHaveTextContent("17 places restantes");

    const [call] = callsTo(fetchSpy, INSCRIPTION);
    expect(call.headers.Authorization).toBe("Bearer access-1");
    expect(call.body).toBeUndefined();
  });

  it("dernière place prise : l'événement s'affiche complet", async () => {
    const { user } = setup({
      detail: evenement({ places_restantes: 1 }),
      routes: {
        [INSCRIPTION]: {
          status: 201,
          body: { ...inscription("CONFIRMEE"), evenement: 7, places_restantes: 0 },
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    await screen.findByText("Votre inscription est confirmée.");
    expect(places()).toHaveTextContent("Complet");
  });

  it("liste d'attente : message avec la position", async () => {
    const { user } = setup({
      detail: evenement({ statut: "COMPLET", places_restantes: 0 }),
      routes: {
        [INSCRIPTION]: {
          status: 201,
          body: {
            ...inscription("LISTE_ATTENTE", { position_liste_attente: 3 }),
            evenement: 7,
            places_restantes: 0,
          },
        },
      },
    });

    await user.click(
      await screen.findByRole("button", { name: "Rejoindre la liste d'attente" }),
    );

    expect(
      await screen.findByText(
        "L'événement est complet : vous êtes sur la liste d'attente, en position 3.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("En liste d'attente, position 3")).toBeInTheDocument();
    expect(places()).toHaveTextContent("Complet");
  });

  it("désactive le bouton pendant l'envoi", async () => {
    let reply;
    const { user } = setup();
    const button = await screen.findByRole("button", { name: "S'inscrire" });
    // Réponse retenue tant que le test ne la libère pas.
    const fetchSpy = globalThis.fetch;
    const original = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation((url, init = {}) =>
      String(url).endsWith("/inscription/")
        ? new Promise((resolve) => {
            reply = () =>
              resolve(
                new Response(
                  JSON.stringify({
                    ...inscription("CONFIRMEE"),
                    evenement: 7,
                    places_restantes: 17,
                  }),
                  { status: 201, headers: { "Content-Type": "application/json" } },
                ),
              );
          })
        : original(url, init),
    );

    await user.click(button);

    const busy = screen.getByRole("button", { name: "Inscription en cours…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");

    reply();
    expect(
      await screen.findByText("Votre inscription est confirmée."),
    ).toBeInTheDocument();
  });
});

describe("InscriptionButton – erreurs", () => {
  it("400 déjà inscrit : message de l'API, puis état relu", async () => {
    const { user, fetchSpy } = setup({
      mes: [
        { status: 200, body: [] },
        { status: 200, body: [inscription("CONFIRMEE")] },
      ],
      routes: {
        [INSCRIPTION]: {
          status: 400,
          body: { detail: "Vous êtes déjà inscrit à cet événement." },
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Vous êtes déjà inscrit à cet événement.",
    );
    expect(await screen.findByText("Inscrit")).toBeInTheDocument();
    expect(callsTo(fetchSpy, MES)).toHaveLength(2);
  });

  it("400 événement commencé : message de l'API", async () => {
    const { user } = setup({
      routes: {
        [INSCRIPTION]: {
          status: 400,
          body: {
            detail: "Les inscriptions sont fermées : l'événement a déjà commencé.",
          },
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Les inscriptions sont fermées : l'événement a déjà commencé.",
    );
  });

  it("401 : session expirée, proposition de se reconnecter", async () => {
    const { user } = setup({
      routes: {
        "POST /api/auth/refresh/": [
          { status: 200, body: { access: "access-1", refresh: "refresh-1" } },
          TOKEN_NOT_VALID,
        ],
        [INSCRIPTION]: TOKEN_NOT_VALID,
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Votre session a expiré. Connectez-vous pour vous inscrire.",
    );
    expect(
      screen.getByRole("link", { name: "Se connecter pour s'inscrire" }),
    ).toHaveAttribute("href", "/connexion?retour=%2Fevenements%2F7");
  });

  it("403 : message de l'API", async () => {
    const { user } = setup({
      routes: {
        [INSCRIPTION]: {
          status: 403,
          body: { detail: "Seuls les étudiants peuvent s'inscrire à un événement." },
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Seuls les étudiants peuvent s'inscrire à un événement.",
    );
  });

  it("404 : événement introuvable", async () => {
    const { user } = setup({
      routes: {
        [INSCRIPTION]: { status: 404, body: { detail: "Événement introuvable." } },
      },
    });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Événement introuvable.",
    );
  });

  it("erreur réseau : message, le bouton reste disponible", async () => {
    const { user } = setup({ routes: { [INSCRIPTION]: "network" } });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
    );
    expect(screen.getByRole("button", { name: "S'inscrire" })).toBeEnabled();
    expect(places()).toHaveTextContent("18 places restantes");
  });

  it("erreur serveur : message générique", async () => {
    const { user } = setup({ routes: { [INSCRIPTION]: { status: 500, body: {} } } });

    await user.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Une erreur inattendue est survenue. Réessayez plus tard.",
    );
  });
});

describe("Connexion – retour à la page demandée", () => {
  function loginRoutes() {
    return {
      "POST /api/auth/login/": {
        status: 200,
        body: { access: "access-1", refresh: "refresh-1", user: ETUDIANT },
      },
    };
  }

  async function signIn(user) {
    await user.type(await screen.findByLabelText("Adresse e-mail"), ETUDIANT.email);
    await user.type(screen.getByLabelText("Mot de passe"), "MotDePasse123!");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));
  }

  it.each(["//exemple.com/piege", "https://exemple.com", "/\\exemple.com"])(
    "ignore un retour externe (%s) et va à l'espace du rôle",
    async (retour) => {
      const { user, router } = setup({
        user: null,
        url: `/connexion?retour=${encodeURIComponent(retour)}`,
        routes: loginRoutes(),
      });

      await signIn(user);

      await waitFor(() => expect(router.state.location.pathname).toBe("/accueil"));
    },
  );

  it("un utilisateur déjà connecté qui ouvre /connexion?retour= y est renvoyé", async () => {
    const { router } = setup({ url: "/connexion?retour=%2Fevenements%2F7" });

    expect(
      await screen.findByRole("button", { name: "S'inscrire" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/evenements/7");
  });
});
