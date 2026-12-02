import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { setTokens } from "../services/session";
import { session } from "../test/eventForm";
import { ETUDIANT, callsTo, mockApi } from "../test/mockApi";
import { PREFERENCES, PREFERENCES_VIDES, REFERENTIEL } from "../test/studentFixtures";

const NOUVEL_ETUDIANT = { ...ETUDIANT, quiz_a_faire: true };
const PUT = "PUT /api/preferences/";
const PASSER = "POST /api/preferences/passer/";

const BASE = {
  "GET /api/referentiel/": { status: 200, body: REFERENTIEL },
  "GET /api/preferences/": { status: 200, body: PREFERENCES_VIDES },
};

function setup({ url = "/bienvenue", user = NOUVEL_ETUDIANT, routes = {} } = {}) {
  if (user) setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({ ...BASE, ...(user && session(user)), ...routes });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

const continuer = () => screen.getByRole("button", { name: "Continuer" });

/** Répond aux quatre questions (SMI, L3, Atelier, IA et Sport, e-mail). */
async function answerAll(user) {
  await user.click(
    await screen.findByRole("radio", { name: /Mathématiques et Informatique/ }),
  );
  await user.click(screen.getByRole("radio", { name: "Licence 3" }));
  await user.click(continuer());

  await user.click(await screen.findByRole("checkbox", { name: /Atelier/ }));
  await user.click(continuer());

  expect(continuer()).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: "Intelligence artificielle" }));
  await user.click(screen.getByRole("checkbox", { name: "Sport" }));
  expect(screen.getByText("2 sélectionnés : encore un ou deux ?")).toBeInTheDocument();
  await user.click(continuer());

  await user.click(
    screen.getByRole("radio", { name: /Oui, dans l'application et par e-mail/ }),
  );
  await user.click(screen.getByRole("button", { name: "Voir le récapitulatif" }));
}

describe("QuizPage – après la connexion", () => {
  it("un étudiant sans quiz y est conduit, le retour est conservé", async () => {
    const { user, router } = setup({
      url: "/connexion?retour=%2Fevenements%2F7%3Finscrire%3D1",
      user: null,
      routes: {
        "POST /api/auth/login/": {
          status: 200,
          body: { access: "access-1", refresh: "refresh-1", user: NOUVEL_ETUDIANT },
        },
      },
    });

    await user.type(await screen.findByLabelText("Adresse e-mail"), ETUDIANT.email);
    await user.type(screen.getByLabelText("Mot de passe"), "MotDePasse123!");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Bienvenue sur Synapse, Amina !",
      }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/bienvenue");
    expect(router.state.location.search).toBe(
      "?retour=%2Fevenements%2F7%3Finscrire%3D1",
    );
  });

  it("un étudiant qui a déjà répondu va directement à son espace", async () => {
    const { user, router } = setup({
      url: "/connexion",
      user: null,
      routes: {
        "POST /api/auth/login/": {
          status: 200,
          body: {
            access: "access-1",
            refresh: "refresh-1",
            user: { ...ETUDIANT, quiz_a_faire: false },
          },
        },
      },
    });

    await user.type(await screen.findByLabelText("Adresse e-mail"), ETUDIANT.email);
    await user.type(screen.getByLabelText("Mot de passe"), "MotDePasse123!");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/accueil"));
  });
});

describe("QuizPage – questions", () => {
  it("une question par écran, progression et validation", async () => {
    const { user } = setup();

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Quelle est votre filière ?",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Question 1 sur 4")).toBeInTheDocument();
    // Filière et niveau sont nécessaires pour continuer.
    expect(continuer()).toBeDisabled();
    await user.click(
      screen.getByRole("radio", { name: /Mathématiques et Informatique/ }),
    );
    expect(continuer()).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Licence 3" }));
    await user.click(continuer());

    const titre = await screen.findByRole("heading", {
      level: 2,
      name: "Quels types d'événements vous attirent ?",
    });
    expect(titre).toHaveFocus();
    expect(screen.getByText("Question 2 sur 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retour" }));
    expect(
      await screen.findByRole("radio", { name: /Mathématiques et Informatique/ }),
    ).toBeChecked();
  });

  it("récapitulatif puis enregistrement, et retour à l'événement", async () => {
    const { user, router, fetchSpy } = setup({
      url: "/bienvenue?retour=%2Fevenements%2F7%3Finscrire%3D1",
      routes: {
        [PUT]: { status: 200, body: PREFERENCES },
        "GET /api/evenements/7/": {
          status: 404,
          body: { detail: "Événement introuvable." },
        },
      },
    });

    await answerAll(user);

    expect(
      await screen.findByRole("heading", { name: "Tout est prêt !" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mathématiques et Informatique (SMI)")).toBeInTheDocument();
    expect(
      screen.getByText("Oui, dans l'application et par e-mail"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Enregistrer et voir mes recommandations" }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe("/evenements/7"));
    expect(router.state.location.search).toBe("?inscrire=1");
    expect(callsTo(fetchSpy, PUT)[0].body).toEqual({
      filiere: 1,
      niveau: "L3",
      categories: [2],
      centres_interet: [5, 6],
      rappel_evenements: true,
      notif_interets: true,
      notif_application: true,
      notif_email: true,
    });
  });

  it("« Modifier » dans le récapitulatif ramène à la question", async () => {
    const { user } = setup();
    await answerAll(user);

    await user.click(
      screen.getByRole("button", { name: /Modifier\s*:\s*Centres d'intérêt/ }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Quels sont vos centres d'intérêt ?",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Sport" })).toBeChecked();
  });

  it("échec de l'enregistrement : message, l'étudiant reste sur le quiz", async () => {
    const { user, router } = setup({ routes: { [PUT]: { status: 500, body: {} } } });
    await answerAll(user);

    await user.click(
      screen.getByRole("button", { name: "Enregistrer et voir mes recommandations" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Vos réponses n'ont pas pu être enregistrées. Réessayez.",
    );
    expect(router.state.location.pathname).toBe("/bienvenue");
  });

  it("« Passer pour l'instant » : quiz marqué passé, puis /accueil", async () => {
    const { user, router, fetchSpy } = setup({
      routes: {
        [PASSER]: { status: 200, body: { ...PREFERENCES_VIDES, statut_quiz: "PASSE" } },
      },
    });
    await screen.findByText("Question 1 sur 4");

    await user.click(screen.getByRole("button", { name: "Passer pour l'instant" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/accueil"));
    expect(callsTo(fetchSpy, PASSER)).toHaveLength(1);
  });

  it("« Refaire le quiz » : réponses enregistrées déjà cochées", async () => {
    setup({
      user: { ...ETUDIANT, quiz_a_faire: false },
      routes: { "GET /api/preferences/": { status: 200, body: PREFERENCES } },
    });

    expect(
      await screen.findByRole("radio", { name: /Mathématiques et Informatique/ }),
    ).toBeChecked();
    expect(screen.getByRole("radio", { name: "Licence 3" })).toBeChecked();
  });

  it("référentiel indisponible : message et « Réessayer »", async () => {
    const { user } = setup({
      routes: {
        "GET /api/referentiel/": ["network", { status: 200, body: REFERENTIEL }],
      },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de charger le questionnaire",
    );
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(await screen.findByText("Question 1 sur 4")).toBeInTheDocument();
    expect(
      await screen.findByRole("radio", { name: /Mathématiques et Informatique/ }),
    ).toBeInTheDocument();
  });

  it("réservé aux étudiants : un organisateur est renvoyé vers son espace", async () => {
    const { router } = setup({
      user: { id: 2, first_name: "Youssef", last_name: "Alami", role: "ORGANISATEUR" },
    });

    await waitFor(() => expect(router.state.location.pathname).toBe("/organisateur"));
  });
});
