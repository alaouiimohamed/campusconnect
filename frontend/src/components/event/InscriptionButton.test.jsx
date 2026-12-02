import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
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

const { redirectCheckout } = vi.hoisted(() => ({ redirectCheckout: vi.fn() }));
vi.mock("../../services/paiements", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, redirigerVersCheckout: redirectCheckout };
});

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

/**
 * Carte d'inscription de la page (« Inscription » ou « Votre inscription »),
 * pour vérifier ses seuls boutons (la page a aussi le favori et le partage).
 */
function principal() {
  return within(screen.getByRole("region", { name: /^(votre )?inscription$/i }));
}

describe("InscriptionButton – visiteur et autres rôles", () => {
  it("visiteur : « S'inscrire à l'événement » → connexion, puis inscription reprise", async () => {
    const { user, router, fetchSpy } = setup({
      user: null,
      routes: {
        "POST /api/auth/login/": {
          status: 200,
          body: { access: "access-1", refresh: "refresh-1", user: ETUDIANT },
        },
        [INSCRIPTION]: {
          status: 201,
          body: { ...inscription("CONFIRMEE"), places_restantes: 17 },
        },
      },
    });

    const link = await screen.findByRole("link", { name: "S'inscrire à l'événement" });
    expect(link).toHaveAttribute(
      "href",
      "/connexion?retour=%2Fevenements%2F7%3Finscrire%3D1",
    );
    expect(screen.getByRole("link", { name: "créez un compte" })).toHaveAttribute(
      "href",
      "/inscription?retour=%2Fevenements%2F7%3Finscrire%3D1",
    );
    expect(
      screen.queryByRole("button", { name: "S'inscrire à l'événement" }),
    ).not.toBeInTheDocument();

    await user.click(link);
    await user.type(await screen.findByLabelText("Adresse e-mail"), ETUDIANT.email);
    await user.type(screen.getByLabelText("Mot de passe"), "MotDePasse123!");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    // De retour sur l'événement, l'inscription se fait sans nouveau clic.
    expect(
      await screen.findByText("Votre inscription est confirmée."),
    ).toBeInTheDocument();
    expect(callsTo(fetchSpy, INSCRIPTION)).toHaveLength(1);
    expect(places()).toHaveTextContent("17 places restantes");
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(router.state.location.pathname).toBe("/evenements/7");
  });

  it("?inscrire=1 sans effet si l'étudiant est déjà inscrit", async () => {
    const { fetchSpy } = setup({
      url: "/evenements/7?inscrire=1",
      mes: { status: 200, body: [inscription("CONFIRMEE")] },
    });

    expect(await screen.findByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(callsTo(fetchSpy, INSCRIPTION)).toHaveLength(0);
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
      expect(principal().queryByRole("button")).not.toBeInTheDocument();
      expect(callsTo(fetchSpy, MES)).toHaveLength(0);
    },
  );
});

describe("InscriptionButton – étudiant, avant l'inscription", () => {
  it("places disponibles : « S'inscrire à l'événement »", async () => {
    const { fetchSpy } = setup();

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeEnabled();
    expect(places()).toHaveTextContent("18 places restantes");
    expect(screen.getAllByText("Salle 3, FPK").length).toBeGreaterThan(0);
    expect(callsTo(fetchSpy, MES)[0].headers.Authorization).toBe("Bearer access-1");
  });

  it("complet : « Rejoindre la liste d'attente »", async () => {
    setup({ detail: evenement({ statut: "COMPLET", places_restantes: 0 }) });

    expect(
      await screen.findByRole("button", { name: "Rejoindre la liste d'attente" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("Complet");
  });

  it("un événement payant ouvre Stripe Checkout au tarif affiché", async () => {
    redirectCheckout.mockClear();
    const { user, fetchSpy } = setup({
      detail: evenement({ is_paid: true, prix: "25.00" }),
      routes: {
        "POST /api/evenements/7/paiement/checkout/": {
          status: 201,
          body: {
            payment_id: 12,
            checkout_url: "https://checkout.stripe.test/session",
          },
        },
      },
    });

    await user.click(
      await screen.findByRole("button", {
        name: "Réserver et payer · 25 MAD",
      }),
    );

    await waitFor(() =>
      expect(
        callsTo(fetchSpy, "POST /api/evenements/7/paiement/checkout/"),
      ).toHaveLength(1),
    );
    expect(redirectCheckout).toHaveBeenCalledWith(
      "https://checkout.stripe.test/session",
    );
    expect(callsTo(fetchSpy, INSCRIPTION)).toHaveLength(0);
  });

  it("un événement payant complet ne propose pas de liste d'attente", async () => {
    setup({
      detail: evenement({
        is_paid: true,
        prix: "25.00",
        statut: "PUBLIE",
        places_restantes: 0,
      }),
    });

    expect(
      await screen.findByText(
        "Il n'y a plus de places disponibles pour cet événement payant.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Rejoindre la liste d'attente" }),
    ).not.toBeInTheDocument();
  });

  it("déjà inscrit : « Vous êtes inscrit(e) », calendrier et annulation", async () => {
    setup({ mes: { status: 200, body: [inscription("CONFIRMEE")] } });

    expect(await screen.findByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(
      principal()
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Ajouter au calendrier", "Annuler mon inscription"]);
  });

  it("en liste d'attente : position affichée, seul « Quitter la liste d'attente »", async () => {
    setup({ mes: { status: 200, body: [inscription("LISTE_ATTENTE")] } });

    expect(
      await screen.findByText("En liste d'attente, position 2"),
    ).toBeInTheDocument();
    expect(
      principal()
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Quitter la liste d'attente"]);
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
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Vous êtes inscrit(e)")).not.toBeInTheDocument();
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
    expect(principal().queryByRole("button")).not.toBeInTheDocument();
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
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
  });
});

describe("InscriptionButton – réponse 201", () => {
  it("inscription confirmée : message, « Vous êtes inscrit(e) » et places mises à jour", async () => {
    const { user, fetchSpy } = setup({
      routes: {
        [INSCRIPTION]: {
          status: 201,
          body: { ...inscription("CONFIRMEE"), evenement: 7, places_restantes: 17 },
        },
      },
    });

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    const message = await screen.findByText("Votre inscription est confirmée.");
    expect(message.closest("[role=status]")).toHaveFocus();
    expect(screen.getByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "S'inscrire à l'événement" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Annuler mon inscription" }),
    ).toBeInTheDocument();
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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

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
    const button = await screen.findByRole("button", {
      name: "S'inscrire à l'événement",
    });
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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Vous êtes déjà inscrit à cet événement.",
    );
    expect(await screen.findByText("Vous êtes inscrit(e)")).toBeInTheDocument();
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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Votre session a expiré. Connectez-vous pour vous inscrire.",
    );
    expect(
      screen.getByRole("link", { name: "S'inscrire à l'événement" }),
    ).toHaveAttribute("href", "/connexion?retour=%2Fevenements%2F7%3Finscrire%3D1");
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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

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

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Événement introuvable.",
    );
  });

  it("erreur réseau : message, le bouton reste disponible", async () => {
    const { user } = setup({ routes: { [INSCRIPTION]: "network" } });

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
    );
    expect(
      screen.getByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeEnabled();
    expect(places()).toHaveTextContent("18 places restantes");
  });

  it("erreur serveur : message générique", async () => {
    const { user } = setup({ routes: { [INSCRIPTION]: { status: 500, body: {} } } });

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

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
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/evenements/7");
  });
});

describe("InscriptionButton – annulation (US10)", () => {
  const ANNULATION = "DELETE /api/evenements/7/inscription/";

  function annulee(places_restantes) {
    return {
      status: 200,
      body: {
        ...inscription("ANNULEE"),
        evenement: 7,
        places_restantes,
        position_liste_attente: null,
      },
    };
  }

  /** Étudiant inscrit (CONFIRMEE par défaut) qui ouvre la confirmation. */
  async function ouvrirConfirmation({ etat = "CONFIRMEE", ...options } = {}) {
    const result = setup({
      mes: { status: 200, body: [inscription(etat)] },
      ...options,
    });
    const name =
      etat === "LISTE_ATTENTE"
        ? "Quitter la liste d'attente"
        : "Annuler mon inscription";
    const bouton = await screen.findByRole("button", { name });
    await result.user.click(bouton);
    return { ...result, bouton, dialog: screen.getByRole("dialog") };
  }

  function confirmer(dialog, name = "Oui, annuler mon inscription") {
    return within(dialog).getByRole("button", { name });
  }

  it("annulation confirmée : message, « S'inscrire » de nouveau et places mises à jour", async () => {
    const { user, fetchSpy, dialog } = await ouvrirConfirmation({
      routes: { [ANNULATION]: annulee(19) },
    });

    expect(dialog).toHaveAccessibleName("Annuler votre inscription ?");
    expect(dialog).toHaveAccessibleDescription(
      /Votre place sera libérée pour un autre étudiant\./,
    );
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // Focus sur le choix sans conséquence.
    expect(
      within(dialog).getByRole("button", { name: "Non, garder mon inscription" }),
    ).toHaveFocus();
    expect(callsTo(fetchSpy, ANNULATION)).toHaveLength(0);

    await user.click(confirmer(dialog));

    const message = await screen.findByText("Votre inscription a été annulée.");
    expect(message.closest("[role=status]")).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Vous êtes inscrit(e)")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeEnabled();
    expect(places()).toHaveTextContent("19 places restantes");

    const [call] = callsTo(fetchSpy, ANNULATION);
    expect(call.headers.Authorization).toBe("Bearer access-1");
    expect(call.body).toBeUndefined();
  });

  it("annulation abandonnée : aucune requête, retour sur le bouton", async () => {
    const { user, fetchSpy, dialog, bouton } = await ouvrirConfirmation();

    await user.click(
      within(dialog).getByRole("button", { name: "Non, garder mon inscription" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bouton).toHaveFocus();
    expect(screen.getByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(callsTo(fetchSpy, ANNULATION)).toHaveLength(0);
  });

  it("Échap ferme la boîte sans annuler ; Tab reste dans la boîte", async () => {
    const { user, fetchSpy, dialog, bouton } = await ouvrirConfirmation();
    const garder = within(dialog).getByRole("button", {
      name: "Non, garder mon inscription",
    });

    await user.tab();
    expect(confirmer(dialog)).toHaveFocus();
    await user.tab();
    expect(garder).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirmer(dialog)).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bouton).toHaveFocus();
    expect(callsTo(fetchSpy, ANNULATION)).toHaveLength(0);
  });

  it("liste d'attente : « Quitter la liste d'attente »", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      etat: "LISTE_ATTENTE",
      detail: evenement({ statut: "COMPLET", places_restantes: 0 }),
      routes: { [ANNULATION]: annulee(0) },
    });

    expect(dialog).toHaveAccessibleName("Quitter la liste d'attente ?");
    expect(dialog).toHaveAccessibleDescription(
      /Vous perdrez votre place dans la liste d'attente\./,
    );

    await user.click(confirmer(dialog, "Oui, quitter la liste d'attente"));

    expect(
      await screen.findByText("Votre inscription a été annulée."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Rejoindre la liste d'attente" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("Complet");
  });

  it("une place libérée sur un événement complet : « S'inscrire » de nouveau", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      detail: evenement({ statut: "COMPLET", places_restantes: 0 }),
      routes: { [ANNULATION]: annulee(1) },
    });

    await user.click(confirmer(dialog));

    expect(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("1 place restante");
  });

  it("réinscription après annulation", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      routes: {
        [ANNULATION]: annulee(19),
        [INSCRIPTION]: {
          status: 201,
          body: { ...inscription("CONFIRMEE"), evenement: 7, places_restantes: 18 },
        },
      },
    });
    await user.click(confirmer(dialog));

    await user.click(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    );

    expect(
      await screen.findByText("Votre inscription est confirmée."),
    ).toBeInTheDocument();
    expect(screen.getByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Annuler mon inscription" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("18 places restantes");
  });

  it("pendant l'envoi, la confirmation indique « Annulation en cours… »", async () => {
    const { user, dialog } = await ouvrirConfirmation();
    let reply;
    const original = globalThis.fetch.getMockImplementation();
    globalThis.fetch.mockImplementation((url, init = {}) =>
      init.method === "DELETE"
        ? new Promise((resolve) => {
            reply = () =>
              resolve(
                new Response(JSON.stringify(annulee(19).body), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                }),
              );
          })
        : original(url, init),
    );

    await user.click(confirmer(dialog));

    const busy = within(dialog).getByRole("button", { name: "Annulation en cours…" });
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toHaveAttribute("aria-disabled", "true");
    // Un second clic ou Échap ne font rien pendant l'envoi.
    await user.click(busy);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      globalThis.fetch.mock.calls.filter(([, init = {}]) => init.method === "DELETE"),
    ).toHaveLength(1);

    reply();
    expect(
      await screen.findByText("Votre inscription a été annulée."),
    ).toBeInTheDocument();
  });

  it.each([
    [
      "l'événement a commencé",
      { date_debut: PASSE, date_fin: PASSE },
      "L'événement a commencé : votre inscription ne peut plus être annulée.",
    ],
    [
      "l'événement est en cours",
      { statut: "EN_COURS" },
      "L'événement a commencé : votre inscription ne peut plus être annulée.",
    ],
    [
      "l'événement est terminé",
      { statut: "TERMINE" },
      "L'événement a commencé : votre inscription ne peut plus être annulée.",
    ],
    ["l'événement est annulé", { statut: "ANNULE" }, "Cet événement a été annulé."],
  ])("pas de bouton d'annulation si %s", async (_, overrides, message) => {
    setup({
      detail: evenement(overrides),
      mes: { status: 200, body: [inscription("CONFIRMEE")] },
    });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(principal().queryByRole("button")).not.toBeInTheDocument();
  });

  it("400 : message de l'API, focus sur l'erreur, état relu", async () => {
    const { user, dialog, fetchSpy } = await ouvrirConfirmation({
      mes: [
        { status: 200, body: [inscription("CONFIRMEE")] },
        { status: 200, body: [inscription("CONFIRMEE")] },
      ],
      routes: {
        [ANNULATION]: {
          status: 400,
          body: { detail: "Impossible d'annuler : l'événement a déjà commencé." },
        },
      },
    });

    await user.click(confirmer(dialog));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Impossible d'annuler : l'événement a déjà commencé.",
    );
    expect(alert).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(callsTo(fetchSpy, MES)).toHaveLength(2));
  });

  it("404 : déjà annulée ailleurs, « S'inscrire » après relecture", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      mes: [
        { status: 200, body: [inscription("CONFIRMEE")] },
        { status: 200, body: [inscription("ANNULEE")] },
      ],
      routes: {
        [ANNULATION]: {
          status: 404,
          body: { detail: "Vous n'êtes pas inscrit à cet événement." },
        },
      },
    });

    await user.click(confirmer(dialog));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Vous n'êtes pas inscrit à cet événement.",
    );
    expect(
      await screen.findByRole("button", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
  });

  it("401 : session expirée, proposition de se reconnecter", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      routes: {
        "POST /api/auth/refresh/": [
          { status: 200, body: { access: "access-1", refresh: "refresh-1" } },
          TOKEN_NOT_VALID,
        ],
        [ANNULATION]: TOKEN_NOT_VALID,
      },
    });

    await user.click(confirmer(dialog));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Votre session a expiré. Connectez-vous pour vous inscrire.",
    );
    expect(
      screen.getByRole("link", { name: "S'inscrire à l'événement" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("403 : message de l'API", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      routes: {
        [ANNULATION]: {
          status: 403,
          body: { detail: "Seuls les étudiants peuvent s'inscrire à un événement." },
        },
      },
    });

    await user.click(confirmer(dialog));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Seuls les étudiants peuvent s'inscrire à un événement.",
    );
  });

  it("erreur réseau : message, l'inscription et le bouton restent", async () => {
    const { user, dialog } = await ouvrirConfirmation({
      routes: { [ANNULATION]: "network" },
    });

    await user.click(confirmer(dialog));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.",
    );
    expect(alert).toHaveFocus();
    expect(screen.getByText("Vous êtes inscrit(e)")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Annuler mon inscription" }),
    ).toBeInTheDocument();
    expect(places()).toHaveTextContent("18 places restantes");
  });
});
