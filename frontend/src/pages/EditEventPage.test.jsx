import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { getRefreshToken, setTokens } from "../services/session";
import {
  CATEGORIES,
  YEAR,
  fieldError,
  session,
  waitForCategories,
} from "../test/eventForm";
import { ETUDIANT, ORGANISATEUR, PROFESSEUR, callsTo, mockApi } from "../test/mockApi";

const TITLE = { level: 1, name: "Modifier l'événement" };
const DRAFT = "Enregistrer le brouillon";
const SUBMIT = "Soumettre pour validation";
const BACK = "Retour à l'espace organisateur";
const REVALIDATION =
  "Après modification, l'événement repassera en validation par l'administrateur.";

// Dates construites dans le fuseau du navigateur : le formulaire affiche
// « YEAR-12-15T09:00 », quel que soit le fuseau de la machine de test.
const DEBUT_ISO = new Date(YEAR, 11, 15, 9, 0).toISOString();
const FIN_ISO = new Date(YEAR, 11, 15, 17, 0).toISOString();

function evenement(overrides = {}) {
  return {
    id: 7,
    titre: "Atelier IA générative",
    description: "Initiation pratique aux modèles génératifs.",
    date_debut: DEBUT_ISO,
    date_fin: FIN_ISO,
    lieu: "Salle 3, FPK",
    capacite: 40,
    categories: [{ id: 2, nom: "Atelier" }],
    statut: "BROUILLON",
    organisateur: {
      id: ORGANISATEUR.id,
      first_name: "Youssef",
      last_name: "Alami",
      organisation: "BDE de la FPK",
    },
    ...overrides,
  };
}

function setup({ user = ORGANISATEUR, id = "7", load, update } = {}) {
  setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...session(user),
    "GET /api/categories/": { status: 200, body: CATEGORIES },
    [`GET /api/evenements/${id}/`]: load ?? { status: 200, body: evenement() },
    ...(update && { [`PATCH /api/evenements/${id}/`]: update }),
  });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [`/organisateur/evenements/${id}/modifier`],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

/** Page chargée et catégories disponibles (la liste a sa valeur). */
async function waitForForm() {
  expect(await screen.findByRole("heading", TITLE)).toBeInTheDocument();
  await waitForCategories();
}

function patchCalls(fetchSpy, id = "7") {
  return callsTo(fetchSpy, `PATCH /api/evenements/${id}/`);
}

describe("EditEventPage – chargement", () => {
  it("charge l'événement et pré-remplit le formulaire et l'aperçu", async () => {
    const { fetchSpy } = setup();

    expect(await screen.findByText("Chargement de l'événement…")).toBeInTheDocument();
    await waitForForm();

    expect(screen.getByLabelText("Titre *")).toHaveValue("Atelier IA générative");
    expect(screen.getByLabelText("Catégorie *")).toHaveValue("2");
    expect(screen.getByLabelText("Description *")).toHaveValue(
      "Initiation pratique aux modèles génératifs.",
    );
    expect(screen.getByLabelText("Début *")).toHaveValue(`${YEAR}-12-15T09:00`);
    expect(screen.getByLabelText("Fin *")).toHaveValue(`${YEAR}-12-15T17:00`);
    expect(screen.getByLabelText("Lieu *")).toHaveValue("Salle 3, FPK");
    expect(screen.getByLabelText("Capacité (places) *")).toHaveValue(40);
    expect(
      screen.getByText("7 champs obligatoires sur 7 complétés"),
    ).toBeInTheDocument();

    const preview = screen.getByTestId("event-preview");
    expect(within(preview).getByText("Atelier IA générative")).toBeInTheDocument();
    expect(within(preview).getByText("Atelier")).toBeInTheDocument();
    expect(within(preview).getByText("Salle 3, FPK")).toBeInTheDocument();
    expect(within(preview).getByText("40 places")).toBeInTheDocument();

    expect(screen.getByText("Brouillon")).toBeInTheDocument();
    expect(screen.queryByText(REVALIDATION)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: DRAFT })).toBeEnabled();
    expect(screen.getByRole("button", { name: SUBMIT })).toBeEnabled();

    const [load] = callsTo(fetchSpy, "GET /api/evenements/7/");
    expect(load.headers.Authorization).toBe("Bearer access-1");
    await waitFor(() => expect(document.title).toBe("Modifier l'événement · Synapse"));
  });

  it("l'aperçu suit les modifications", async () => {
    const { user } = setup();
    await waitForForm();

    const titre = screen.getByLabelText("Titre *");
    await user.clear(titre);
    await user.type(titre, "Hackathon IA");

    const preview = screen.getByTestId("event-preview");
    expect(within(preview).getByText("Hackathon IA")).toBeInTheDocument();
  });
});

describe("EditEventPage – envoi", () => {
  it("« Enregistrer le brouillon » envoie les seuls champs modifiés avec BROUILLON", async () => {
    const { user, fetchSpy, router } = setup({
      update: { status: 200, body: evenement({ lieu: "Amphi A, FPK" }) },
    });
    await waitForForm();

    const lieu = screen.getByLabelText("Lieu *");
    await user.clear(lieu);
    await user.type(lieu, "Amphi A, FPK");
    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(
      await screen.findByText(
        "Vos modifications ont été enregistrées. L'événement reste en brouillon.",
      ),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/organisateur");
    const [call] = patchCalls(fetchSpy);
    expect(call.headers.Authorization).toBe("Bearer access-1");
    expect(call.body).toEqual({ lieu: "Amphi A, FPK", statut: "BROUILLON" });
  });

  it("« Soumettre pour validation » envoie EN_ATTENTE", async () => {
    const { user, fetchSpy } = setup({
      update: { status: 200, body: evenement({ statut: "EN_ATTENTE" }) },
    });
    await waitForForm();

    await user.selectOptions(screen.getByLabelText("Catégorie *"), "Conférence");
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    expect(
      await screen.findByText(
        /Vos modifications ont été enregistrées et l'événement a été soumis pour validation/,
      ),
    ).toBeInTheDocument();
    expect(patchCalls(fetchSpy)[0].body).toEqual({
      categories: [1],
      statut: "EN_ATTENTE",
    });
  });

  it("date de début passée non modifiée : pas d'erreur « dans le futur »", async () => {
    const { user, fetchSpy } = setup({
      load: {
        status: 200,
        body: evenement({ date_debut: new Date(2020, 0, 10, 9, 0).toISOString() }),
      },
      update: { status: 200, body: evenement() },
    });
    await waitForForm();

    const titre = screen.getByLabelText("Titre *");
    await user.clear(titre);
    await user.type(titre, "Nouveau titre");
    await user.click(screen.getByRole("button", { name: DRAFT }));

    await waitFor(() => expect(patchCalls(fetchSpy)).toHaveLength(1));
    expect(patchCalls(fetchSpy)[0].body).toEqual({
      titre: "Nouveau titre",
      statut: "BROUILLON",
    });
  });

  it("un professeur organisateur de l'événement peut le modifier", async () => {
    const { user, fetchSpy } = setup({
      user: PROFESSEUR,
      load: {
        status: 200,
        body: evenement({ organisateur: { id: PROFESSEUR.id, organisation: "" } }),
      },
      update: { status: 200, body: evenement() },
    });
    await waitForForm();

    await user.click(screen.getByRole("button", { name: DRAFT }));

    await waitFor(() => expect(patchCalls(fetchSpy)).toHaveLength(1));
  });
});

describe("EditEventPage – Annuler", () => {
  it("revient à /organisateur sans rien envoyer, même après une modification", async () => {
    const { user, fetchSpy, router } = setup({
      update: { status: 200, body: evenement() },
    });
    await waitForForm();

    const titre = screen.getByLabelText("Titre *");
    await user.clear(titre);
    await user.type(titre, "Titre abandonné");
    await user.click(screen.getByRole("link", { name: "Annuler" }));

    expect(await screen.findByText("Bonjour Youssef")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/organisateur");
    expect(patchCalls(fetchSpy)).toHaveLength(0);
    // Pas de message de succès : rien n'a été enregistré.
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("n'apparaît pas en lecture seule", async () => {
    setup({ load: { status: 200, body: evenement({ statut: "TERMINE" }) } });
    await waitForForm();

    expect(screen.queryByRole("link", { name: "Annuler" })).not.toBeInTheDocument();
  });
});

describe("EditEventPage – statuts", () => {
  it.each(["PUBLIE", "COMPLET"])(
    "%s : bandeau de revalidation, seul « Soumettre pour validation » est proposé",
    async (statut) => {
      const { user, fetchSpy } = setup({
        load: { status: 200, body: evenement({ statut }) },
        update: { status: 200, body: evenement({ statut: "EN_ATTENTE" }) },
      });
      await waitForForm();

      expect(screen.getByText(REVALIDATION)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: DRAFT })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: SUBMIT }));

      expect(
        await screen.findByText(/l'événement a été soumis pour validation/),
      ).toBeInTheDocument();
      expect(patchCalls(fetchSpy)[0].body).toEqual({ statut: "EN_ATTENTE" });
    },
  );

  it("PUBLIE : la touche Entrée soumet pour validation (pas de brouillon)", async () => {
    const { user, fetchSpy } = setup({
      load: { status: 200, body: evenement({ statut: "PUBLIE" }) },
      update: { status: 200, body: evenement({ statut: "EN_ATTENTE" }) },
    });
    await waitForForm();

    await user.type(screen.getByLabelText("Lieu *"), "{Enter}");

    await waitFor(() => expect(patchCalls(fetchSpy)).toHaveLength(1));
    expect(patchCalls(fetchSpy)[0].body.statut).toBe("EN_ATTENTE");
  });

  it.each(["BROUILLON", "EN_ATTENTE"])(
    "%s : les deux boutons et « Annuler » sont proposés",
    async (statut) => {
      setup({ load: { status: 200, body: evenement({ statut }) } });
      await waitForForm();

      expect(screen.getByRole("link", { name: "Annuler" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: DRAFT })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: SUBMIT })).toBeInTheDocument();
    },
  );

  it.each([
    ["TERMINE", "terminé"],
    ["EN_COURS", "en cours"],
    ["ANNULE", "annulé"],
  ])(
    "%s : formulaire en lecture seule avec un message clair",
    async (statut, libelle) => {
      const { fetchSpy } = setup({
        load: { status: 200, body: evenement({ statut }) },
      });
      await waitForForm();

      expect(
        screen.getByText(
          new RegExp(`Cet événement est ${libelle} : il ne peut plus être modifié.`),
        ),
      ).toBeInTheDocument();
      for (const label of ["Titre *", "Catégorie *", "Description *", "Lieu *"]) {
        expect(screen.getByLabelText(label)).toBeDisabled();
      }
      expect(screen.getByLabelText("Titre *")).toHaveValue("Atelier IA générative");
      expect(screen.queryByRole("button", { name: DRAFT })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: SUBMIT })).not.toBeInTheDocument();
      expect(patchCalls(fetchSpy)).toHaveLength(0);
    },
  );
});

describe("EditEventPage – erreurs", () => {
  it("400 : erreurs sous chaque champ, dont la capacité trop basse", async () => {
    const { user } = setup({
      update: {
        status: 400,
        body: {
          capacite: [
            "La capacité ne peut pas être inférieure au nombre d'inscriptions confirmées (22).",
          ],
          lieu: ["Ce champ ne doit pas dépasser 150 caractères."],
        },
      },
    });
    await waitForForm();

    const capacite = screen.getByLabelText("Capacité (places) *");
    await user.clear(capacite);
    await user.type(capacite, "10");
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await waitFor(() =>
      expect(fieldError("Capacité (places) *")).toBe(
        "Erreur : La capacité ne peut pas être inférieure au nombre d'inscriptions confirmées (22).",
      ),
    );
    expect(fieldError("Lieu *")).toBe(
      "Erreur : Ce champ ne doit pas dépasser 150 caractères.",
    );
    expect(screen.getByLabelText("Lieu *")).toHaveFocus();
    expect(screen.getByRole("button", { name: SUBMIT })).toBeEnabled();
  });

  it("400 sans champ (événement devenu non modifiable) : message général", async () => {
    const { user } = setup({
      update: {
        status: 400,
        body: { detail: "Cet événement est terminé : il ne peut plus être modifié." },
      },
    });
    await waitForForm();

    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Cet événement est terminé : il ne peut plus être modifié.",
    );
  });

  it("403 à l'envoi : message clair, on reste sur la page", async () => {
    const { user, router } = setup({
      update: {
        status: 403,
        body: { detail: "Seul l'organisateur de cet événement peut le modifier." },
      },
    });
    await waitForForm();

    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Vous ne pouvez pas modifier cet événement : seul son organisateur peut le faire.",
    );
    expect(router.state.location.pathname).toBe("/organisateur/evenements/7/modifier");
  });

  it("événement d'un autre organisateur : message 403 et lien de retour, sans formulaire", async () => {
    const { user, router } = setup({
      load: {
        status: 200,
        body: evenement({
          statut: "PUBLIE",
          organisateur: { id: 99, organisation: "" },
        }),
      },
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Vous ne pouvez pas modifier cet événement : seul son organisateur peut le faire.",
    );
    expect(screen.queryByLabelText("Titre *")).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("link", { name: BACK }));
    expect(router.state.location.pathname).toBe("/organisateur");
  });

  it("404 : message clair et lien de retour", async () => {
    setup({ load: { status: 404, body: { detail: "Événement introuvable." } } });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Erreur : Cet événement est introuvable : le lien est peut-être incorrect.",
    );
    expect(within(alert).getByRole("link", { name: BACK })).toHaveAttribute(
      "href",
      "/organisateur",
    );
    expect(screen.queryByLabelText("Titre *")).not.toBeInTheDocument();
  });

  it("identifiant invalide : 404 sans appel à l'API", async () => {
    const { fetchSpy } = setup({ id: "abc" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cet événement est introuvable",
    );
    expect(callsTo(fetchSpy, "GET /api/evenements/abc/")).toHaveLength(0);
  });

  it("401 à l'envoi : déconnexion et retour à /connexion", async () => {
    const { user, router } = setup({
      update: {
        status: 401,
        body: { detail: "Informations d'authentification non fournies." },
      },
    });
    await waitForForm();

    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Connexion" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/connexion");
    expect(getRefreshToken()).toBeNull();
  });
});

describe("EditEventPage – accès", () => {
  it("un étudiant est renvoyé vers /accueil, sans charger l'événement", async () => {
    const { router, fetchSpy } = setup({ user: ETUDIANT });

    expect(await screen.findByText("Bonjour Amina")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/accueil");
    expect(callsTo(fetchSpy, "GET /api/evenements/7/")).toHaveLength(0);
  });
});
