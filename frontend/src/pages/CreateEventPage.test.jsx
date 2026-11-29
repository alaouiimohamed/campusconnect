import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { getRefreshToken, setTokens } from "../services/session";
import { ETUDIANT, ORGANISATEUR, PROFESSEUR, callsTo, mockApi } from "../test/mockApi";
import { validateEvent } from "./eventValidation";

const PAGE = "/organisateur/evenements/nouveau";
const TITLE = { level: 1, name: "Créer un événement" };
const DRAFT = "Enregistrer le brouillon";
const SUBMIT = "Soumettre pour validation";

const CATEGORIES = [
  { id: 2, nom: "Atelier", description: "", abrv: "ATEL" },
  { id: 1, nom: "Conférence", description: "", abrv: "CONF" },
];

// Dates toujours dans le futur, quel que soit le jour où les tests tournent.
const YEAR = new Date().getFullYear() + 1;
const DEBUT = `${YEAR}-12-15T09:00`;
const FIN = `${YEAR}-12-15T17:00`;

function session(user) {
  return {
    "POST /api/auth/refresh/": {
      status: 200,
      body: { access: "access-1", refresh: "refresh-1" },
    },
    "GET /api/auth/me/": { status: 200, body: user },
  };
}

function setup({
  user = ORGANISATEUR,
  categories = { status: 200, body: CATEGORIES },
  create,
} = {}) {
  setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...session(user),
    "GET /api/categories/": categories,
    ...(create && { "POST /api/evenements/": create }),
  });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [PAGE],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

async function waitForCategories() {
  await waitFor(() =>
    expect(screen.getByRole("option", { name: "Conférence" })).toBeInTheDocument(),
  );
}

/** Le champ datetime-local se remplit d'un coup (la saisie caractère par caractère n'est pas gérée par jsdom). */
function setDate(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function fillForm(user, overrides = {}) {
  const values = {
    titre: "Atelier IA générative",
    categorie: "Conférence",
    description: "Découverte des modèles génératifs.",
    debut: DEBUT,
    fin: FIN,
    lieu: "Salle 3, FPK",
    capacite: "40",
    ...overrides,
  };
  await waitForCategories();
  if (values.titre) await user.type(screen.getByLabelText("Titre *"), values.titre);
  if (values.categorie) {
    await user.selectOptions(screen.getByLabelText("Catégorie *"), values.categorie);
  }
  if (values.description) {
    await user.type(screen.getByLabelText("Description *"), values.description);
  }
  if (values.debut) setDate("Début *", values.debut);
  if (values.fin) setDate("Fin *", values.fin);
  if (values.lieu) await user.type(screen.getByLabelText("Lieu *"), values.lieu);
  if (values.capacite) {
    await user.type(screen.getByLabelText("Capacité (places) *"), values.capacite);
  }
}

function fieldError(label) {
  const field = screen.getByLabelText(label);
  const ids = (field.getAttribute("aria-describedby") ?? "").split(" ");
  const error = ids.map((id) => document.getElementById(id)).find(Boolean);
  return error?.textContent;
}

describe("CreateEventPage – affichage", () => {
  it("affiche le formulaire, la progression et l'aperçu vide", async () => {
    setup();

    expect(await screen.findByRole("heading", TITLE)).toBeInTheDocument();
    for (const label of [
      "Titre",
      "Catégorie",
      "Description",
      "Début",
      "Fin",
      "Lieu",
      "Capacité (places)",
    ]) {
      expect(screen.getByLabelText(`${label} *`)).toBeRequired();
    }
    expect(screen.queryByLabelText(/photo/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: DRAFT })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: SUBMIT })).toBeInTheDocument();
    expect(screen.getByText("0 champ obligatoire sur 7 complété")).toBeInTheDocument();

    const preview = screen.getByTestId("event-preview");
    expect(within(preview).getByText("Titre de votre événement")).toBeInTheDocument();
    expect(within(preview).getByText("Lieu à définir")).toBeInTheDocument();
    expect(within(preview).getByText("Date à définir")).toBeInTheDocument();
    expect(within(preview).getByText("Capacité à définir")).toBeInTheDocument();
    // Le titre de l'onglet est fixé dans un effet, après l'affichage de la
    // page (elle-même rendue après la restauration asynchrone de la session).
    await waitFor(() => expect(document.title).toBe("Créer un événement · Synapse"));
  });

  it("charge les catégories depuis l'API dans la liste", async () => {
    const { fetchSpy } = setup();

    await waitForCategories();
    const options = within(screen.getByLabelText("Catégorie *")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Choisir une catégorie",
      "Atelier",
      "Conférence",
    ]);
    expect(callsTo(fetchSpy, "GET /api/categories/").length).toBeGreaterThan(0);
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
    await waitForCategories();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("met à jour la progression et l'aperçu en direct", async () => {
    const { user } = setup();

    await fillForm(user);

    expect(
      screen.getByText("7 champs obligatoires sur 7 complétés"),
    ).toBeInTheDocument();
    const preview = screen.getByTestId("event-preview");
    expect(within(preview).getByText("Atelier IA générative")).toBeInTheDocument();
    expect(within(preview).getByText("Conférence")).toBeInTheDocument();
    expect(within(preview).getByText("Salle 3, FPK")).toBeInTheDocument();
    expect(within(preview).getByText("40 places")).toBeInTheDocument();
    expect(within(preview).queryByText("Date à définir")).not.toBeInTheDocument();
  });
});

describe("CreateEventPage – validation avant l'envoi", () => {
  it("formulaire vide : une erreur sous chaque champ, aucun envoi", async () => {
    const { user, fetchSpy } = setup({ create: { status: 201, body: {} } });
    await waitForCategories();

    await user.click(screen.getByRole("button", { name: SUBMIT }));

    expect(fieldError("Titre *")).toBe("Erreur : Le titre est obligatoire.");
    expect(fieldError("Catégorie *")).toBe("Erreur : Choisissez une catégorie.");
    expect(fieldError("Description *")).toBe(
      "Erreur : La description est obligatoire.",
    );
    expect(fieldError("Début *")).toBe("Erreur : La date de début est obligatoire.");
    expect(fieldError("Fin *")).toBe("Erreur : La date de fin est obligatoire.");
    expect(fieldError("Lieu *")).toBe("Erreur : Le lieu est obligatoire.");
    expect(fieldError("Capacité (places) *")).toBe(
      "Erreur : La capacité est obligatoire.",
    );
    expect(screen.getByLabelText("Titre *")).toHaveFocus();
    expect(screen.getByLabelText("Titre *")).toHaveAttribute("aria-invalid", "true");
    expect(callsTo(fetchSpy, "POST /api/evenements/")).toHaveLength(0);
  });

  it("refuse une fin avant le début, un début passé et une capacité nulle", async () => {
    const { user, fetchSpy } = setup({ create: { status: 201, body: {} } });

    await fillForm(user, { capacite: "0" });
    setDate("Début *", "2020-01-10T09:00");
    setDate("Fin *", "2020-01-09T09:00");
    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(fieldError("Début *")).toBe(
      "Erreur : La date de début doit être dans le futur.",
    );
    expect(fieldError("Fin *")).toBe(
      "Erreur : La date de fin doit être après la date de début.",
    );
    expect(fieldError("Capacité (places) *")).toBe(
      "Erreur : La capacité doit être supérieure à 0.",
    );
    expect(callsTo(fetchSpy, "POST /api/evenements/")).toHaveLength(0);
  });

  it("efface l'erreur d'un champ dès qu'il est corrigé", async () => {
    const { user } = setup();
    await waitForCategories();

    await user.click(screen.getByRole("button", { name: SUBMIT }));
    await user.type(screen.getByLabelText("Titre *"), "A");

    expect(fieldError("Titre *")).toBeUndefined();
  });

  it("placeholders « Ex. … » : un champ vide avec placeholder reste invalide", async () => {
    const { user, fetchSpy } = setup({ create: { status: 201, body: {} } });
    expect(await screen.findByRole("heading", TITLE)).toBeInTheDocument();

    for (const [label, placeholder] of [
      ["Titre *", "Ex. Atelier IA générative"],
      ["Description *", "Ex. Programme, intervenants, public visé…"],
      ["Lieu *", "Ex. Salle 3, FPK"],
      ["Capacité (places) *", "Ex. 40"],
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("placeholder", placeholder);
    }

    // Tout est rempli sauf la capacité, qui n'affiche que son exemple.
    await fillForm(user, { capacite: "" });
    const capacite = screen.getByLabelText("Capacité (places) *");
    expect(capacite).toHaveValue(null);
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    expect(fieldError("Capacité (places) *")).toBe(
      "Erreur : La capacité est obligatoire.",
    );
    expect(capacite).toHaveAttribute("aria-invalid", "true");
    expect(capacite).toHaveFocus();
    expect(callsTo(fetchSpy, "POST /api/evenements/")).toHaveLength(0);
  });
});

describe("validateEvent", () => {
  const valid = {
    titre: "Atelier",
    categories: "1",
    description: "Texte",
    date_debut: DEBUT,
    date_fin: FIN,
    lieu: "Salle 3",
    capacite: "40",
  };

  it("accepte un formulaire complet", () => {
    expect(validateEvent(valid)).toEqual({});
  });

  it("refuse une fin égale au début et une capacité non entière", () => {
    expect(validateEvent({ ...valid, date_fin: DEBUT, capacite: "2.5" })).toEqual({
      date_fin: "La date de fin doit être après la date de début.",
      capacite: "Saisissez un nombre entier de places.",
    });
  });

  it("refuse les champs remplis d'espaces", () => {
    const errors = validateEvent({ ...valid, titre: "   ", lieu: " " });
    expect(Object.keys(errors)).toEqual(["titre", "lieu"]);
  });
});

describe("CreateEventPage – envoi", () => {
  it("« Enregistrer le brouillon » envoie le statut BROUILLON puis revient à /organisateur", async () => {
    const { user, fetchSpy, router } = setup({
      create: { status: 201, body: { id: 7, statut: "BROUILLON" } },
    });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: DRAFT }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/organisateur"));
    const [call] = callsTo(fetchSpy, "POST /api/evenements/");
    expect(call.headers.Authorization).toBe("Bearer access-1");
    expect(call.body).toEqual({
      titre: "Atelier IA générative",
      categories: [1],
      description: "Découverte des modèles génératifs.",
      date_debut: DEBUT,
      date_fin: FIN,
      lieu: "Salle 3, FPK",
      capacite: 40,
      statut: "BROUILLON",
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Votre brouillon a été enregistré.",
    );
    // Message lu une seule fois : l'état est retiré de l'historique.
    await waitFor(() => expect(router.state.location.state).toBeNull());
  });

  it("« Soumettre pour validation » envoie le statut EN_ATTENTE", async () => {
    const { user, fetchSpy, router } = setup({
      create: { status: 201, body: { id: 8, statut: "EN_ATTENTE" } },
    });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/organisateur"));
    const [call] = callsTo(fetchSpy, "POST /api/evenements/");
    expect(call.body.statut).toBe("EN_ATTENTE");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Votre événement a été soumis pour validation. L'administrateur le vérifiera avant sa publication.",
    );
  });

  it("un professeur crée un événement et revient à /organisateur", async () => {
    const { user, fetchSpy, router } = setup({
      user: PROFESSEUR,
      create: { status: 201, body: { id: 9, statut: "BROUILLON" } },
    });

    expect(await screen.findByRole("heading", TITLE)).toBeInTheDocument();
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Votre brouillon a été enregistré.",
    );
    expect(router.state.location.pathname).toBe("/organisateur");
    expect(screen.getByText("Bonjour Karim")).toBeInTheDocument();
    expect(callsTo(fetchSpy, "POST /api/evenements/")).toHaveLength(1);
  });

  it("affiche les erreurs 400 de l'API sous chaque champ", async () => {
    const { user } = setup({
      create: {
        status: 400,
        body: {
          titre: ["Ce champ ne doit pas dépasser 150 caractères."],
          categories: ["Catégorie introuvable : 1."],
          date_debut: ["La date de début doit être dans le futur."],
          statut: ["Statut invalide : choisissez BROUILLON ou EN_ATTENTE."],
        },
      },
    });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await waitFor(() =>
      expect(fieldError("Titre *")).toBe(
        "Erreur : Ce champ ne doit pas dépasser 150 caractères.",
      ),
    );
    expect(fieldError("Catégorie *")).toBe("Erreur : Catégorie introuvable : 1.");
    expect(fieldError("Début *")).toBe(
      "Erreur : La date de début doit être dans le futur.",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Erreur : Statut invalide : choisissez BROUILLON ou EN_ATTENTE.",
    );
    expect(screen.getByLabelText("Titre *")).toHaveFocus();
    expect(screen.getByRole("button", { name: SUBMIT })).toBeEnabled();
  });

  it("403 : affiche un message clair et reste sur la page", async () => {
    const { user, router } = setup({
      create: {
        status: 403,
        body: {
          detail:
            "Seuls les organisateurs et les professeurs peuvent créer un événement.",
        },
      },
    });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Votre compte n'est pas autorisé à créer un événement : seuls les organisateurs et les professeurs le peuvent.",
    );
    expect(router.state.location.pathname).toBe(PAGE);
  });

  it("401 : déconnecte l'utilisateur et renvoie vers /connexion", async () => {
    const { user, router } = setup({
      create: {
        status: 401,
        body: { detail: "Informations d'authentification non fournies." },
      },
    });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Connexion" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/connexion");
    expect(getRefreshToken()).toBeNull();
  });

  it("erreur réseau : message d'erreur, formulaire conservé", async () => {
    const { user } = setup({ create: "network" });

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: DRAFT }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Erreur : Impossible de joindre le serveur.",
    );
    expect(screen.getByLabelText("Titre *")).toHaveValue("Atelier IA générative");
  });
});

describe("Espace organisateur – bouton « Créer un événement »", () => {
  function renderAt(entry, user) {
    setTokens({ access: null, refresh: "refresh-0" });
    mockApi({
      ...session(user),
      "GET /api/categories/": { status: 200, body: CATEGORIES },
    });
    const router = createMemoryRouter([{ path: "*", element: <App /> }], {
      initialEntries: [entry],
    });
    render(<RouterProvider router={router} />);
    return { user: userEvent.setup(), router };
  }

  it("mène de /organisateur au formulaire", async () => {
    const { user, router } = renderAt("/organisateur", ORGANISATEUR);

    await user.click(await screen.findByRole("link", { name: "Créer un événement" }));

    expect(await screen.findByRole("heading", TITLE)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PAGE);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("n'apparaît pas sur l'accueil étudiant", async () => {
    renderAt("/accueil", ETUDIANT);

    expect(await screen.findByText("Bonjour Amina")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Créer un événement" }),
    ).not.toBeInTheDocument();
  });
});

describe("CreateEventPage – accès", () => {
  it("un étudiant est renvoyé vers /accueil, sans appel à l'API des catégories", async () => {
    const { router, fetchSpy } = setup({ user: ETUDIANT });

    expect(await screen.findByText("Bonjour Amina")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/accueil");
    expect(screen.queryByRole("heading", TITLE)).not.toBeInTheDocument();
    expect(callsTo(fetchSpy, "GET /api/categories/")).toHaveLength(0);
  });

  it("sans connexion, renvoie vers /connexion", async () => {
    mockApi({});
    const router = createMemoryRouter([{ path: "*", element: <App /> }], {
      initialEntries: [PAGE],
    });
    render(<RouterProvider router={router} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Connexion" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/connexion");
  });
});
