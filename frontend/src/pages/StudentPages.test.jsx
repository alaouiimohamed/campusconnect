import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { dayKey } from "../components/event/eventFormat";
import { setTokens } from "../services/session";
import { session } from "../test/eventForm";
import { ETUDIANT, ORGANISATEUR, callsTo, mockApi } from "../test/mockApi";
import {
  PREFERENCES,
  REFERENTIEL,
  YEAR,
  evenement,
  inscription,
} from "../test/studentFixtures";

const RECOMMANDES = "GET /api/evenements/recommandes/?limite=6";
const MES = "GET /api/inscriptions/mes/";
const FAVORIS = "GET /api/favoris/";

function weekKey() {
  const today = new Date();
  const end = new Date(today);
  end.setDate(today.getDate() + 6);
  return `GET /api/evenements/?page_size=50&du=${dayKey(today)}&au=${dayKey(end)}`;
}

/** Événement à `offset` jours d'aujourd'hui, à 14 h (heure locale). */
function inDays(id, titre, offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setHours(14, 0, 0, 0);
  return evenement(id, titre, { date_debut: date.toISOString(), date_fin: null });
}

const IA = evenement(1, "Atelier IA générative", {
  centres_interet: [REFERENTIEL.centres_interet[0]],
});
const CYBER = evenement(2, "Conférence cybersécurité");
const HACKATHON = evenement(3, "Hackathon campus 24 h", {
  statut: "COMPLET",
  places_restantes: 0,
});
const GIT = evenement(4, "Atelier Git et GitHub", {
  date_debut: `${YEAR - 2}-10-01T14:00:00Z`,
  date_fin: `${YEAR - 2}-10-01T16:00:00Z`,
  statut: "TERMINE",
});
const FESTIVAL = evenement(5, "Festival Abidat Rma", {
  categories: [{ id: 3, nom: "Culture" }],
});

const MES_INSCRIPTIONS = [
  inscription(11, IA, "CONFIRMEE"),
  inscription(12, HACKATHON, "LISTE_ATTENTE"),
  inscription(13, GIT, "CONFIRMEE"),
  inscription(14, CYBER, "ANNULEE"),
];

function setup({ url, user = ETUDIANT, routes = {} }) {
  setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...session(user),
    [FAVORIS]: { status: 200, body: [FESTIVAL] },
    [MES]: { status: 200, body: MES_INSCRIPTIONS },
    "GET /api/preferences/": { status: 200, body: PREFERENCES },
    "GET /api/referentiel/": { status: 200, body: REFERENTIEL },
    ...routes,
  });
  const userEv = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user: userEv, router };
}

describe("Accueil étudiant (/accueil)", () => {
  const routes = () => ({
    [RECOMMANDES]: {
      status: 200,
      body: [
        { ...CYBER, raison: "Conférence" },
        { ...FESTIVAL, raison: null },
      ],
    },
    [weekKey()]: {
      status: 200,
      body: {
        count: 2,
        next: null,
        previous: null,
        results: [inDays(21, "Café des langues", 0), inDays(22, "Tournoi d'échecs", 2)],
      },
    },
  });

  it("affiche le préchargeur pendant le chargement des données de l'accueil", async () => {
    setup({
      url: "/accueil",
      routes: {
        ...routes(),
        [RECOMMANDES]: () => new Promise(() => {}),
      },
    });

    expect(await screen.findByRole("main")).toHaveAttribute("aria-busy", "true");
    expect(
      await screen.findByText("Chargement de l'accueil étudiant…"),
    ).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("salue l'étudiant et affiche ses centres d'intérêt et recommandations", async () => {
    setup({ url: "/accueil", routes: routes() });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Bonjour Amina" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("2 événements recommandés pour vous cette semaine."),
    ).toBeInTheDocument();
    expect(screen.getByText("Intelligence artificielle")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      "/profil",
    );

    const reco = screen.getByRole("region", { name: "Recommandés pour vous" });
    const card = within(reco).getByRole("article", {
      name: "Conférence cybersécurité",
    });
    expect(card).toHaveTextContent("Pour vous : Conférence");
    expect(
      within(reco).getByRole("article", { name: "Festival Abidat Rma" }),
    ).not.toHaveTextContent("Pour vous");
  });

  it("semaine sur le campus : choisir un jour affiche ses événements", async () => {
    const { user } = setup({ url: "/accueil", routes: routes() });
    const week = await screen.findByRole("region", {
      name: "Cette semaine sur le campus",
    });

    expect(await within(week).findByText("Café des langues")).toBeInTheDocument();
    const pillars = within(week).getAllByRole("button");
    expect(pillars).toHaveLength(7);
    expect(pillars[0]).toHaveAttribute("aria-pressed", "true");

    await user.click(pillars[2]);

    expect(pillars[2]).toHaveAttribute("aria-pressed", "true");
    expect(within(week).getByText("Tournoi d'échecs")).toBeInTheDocument();
    expect(within(week).queryByText("Café des langues")).not.toBeInTheDocument();
    const key = dayKey(new Date(Date.now() + 2 * 86400000));
    expect(
      within(week).getByRole("link", { name: /Voir tous les événements du/ }),
    ).toHaveAttribute("href", `/evenements?du=${key}&au=${key}`);
  });

  it("prochaines inscriptions : à venir seulement, avec leur statut", async () => {
    setup({ url: "/accueil", routes: routes() });
    const upcoming = await screen.findByRole("region", {
      name: "Mes prochaines inscriptions",
    });

    expect(
      await within(upcoming).findByText("Atelier IA générative"),
    ).toBeInTheDocument();
    expect(within(upcoming).getByText("Confirmée")).toBeInTheDocument();
    expect(
      within(upcoming).getByText("Liste d'attente · position 2"),
    ).toBeInTheDocument();
    // Ni l'événement terminé, ni l'inscription annulée.
    expect(
      within(upcoming).queryByText("Atelier Git et GitHub"),
    ).not.toBeInTheDocument();
    expect(
      within(upcoming).queryByText("Conférence cybersécurité"),
    ).not.toBeInTheDocument();
  });

  it("un organisateur garde son espace provisoire", async () => {
    setup({ url: "/accueil", user: ORGANISATEUR });

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Bonjour Amina" }),
      ).not.toBeInTheDocument(),
    );
  });
});

describe("Mes inscriptions (/mes-inscriptions)", () => {
  it("onglets avec leurs nombres, « À venir » par défaut", async () => {
    setup({ url: "/mes-inscriptions" });

    expect(
      await screen.findByRole("tab", { name: "À venir (2)", selected: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Liste d'attente (1)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Terminés (1)" })).toBeInTheDocument();
    expect(await screen.findByRole("tab", { name: "Favoris (1)" })).toBeInTheDocument();

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Atelier IA générative")).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: /Annuler mon inscription/ }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: /Quitter la liste d'attente/ }),
    ).toBeInTheDocument();
  });

  it("« Terminés » : événement passé, sans annulation", async () => {
    const { user } = setup({ url: "/mes-inscriptions" });

    await user.click(await screen.findByRole("tab", { name: "Terminés (1)" }));

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Atelier Git et GitHub")).toBeInTheDocument();
    expect(within(panel).getByText("Terminé")).toBeInTheDocument();
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
  });

  it("annuler une inscription après confirmation, puis la liste est relue", async () => {
    const { user, fetchSpy } = setup({
      url: "/mes-inscriptions",
      routes: {
        [MES]: [
          { status: 200, body: MES_INSCRIPTIONS },
          { status: 200, body: MES_INSCRIPTIONS.slice(1) },
        ],
        "DELETE /api/evenements/1/inscription/": {
          status: 200,
          body: { statut: "ANNULEE", places_restantes: 19 },
        },
      },
    });

    await user.click(
      await screen.findByRole("button", { name: /Annuler mon inscription/ }),
    );
    const dialog = screen.getByRole("dialog", { name: "Annuler votre inscription ?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Oui, annuler mon inscription" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Votre inscription à « Atelier IA générative » a été annulée.",
    );
    expect(callsTo(fetchSpy, "DELETE /api/evenements/1/inscription/")).toHaveLength(1);
    expect(await screen.findByRole("tab", { name: "À venir (1)" })).toBeInTheDocument();
  });

  it("« Favoris » : cartes des favoris et carte vide", async () => {
    const { user } = setup({ url: "/mes-inscriptions" });

    await user.click(await screen.findByRole("tab", { name: "Favoris (1)" }));

    const panel = screen.getByRole("tabpanel");
    expect(
      within(panel).getByRole("article", { name: "Festival Abidat Rma" }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("link", {
        name: "Ajoutez des événements à vos favoris pour les retrouver ici.",
      }),
    ).toHaveAttribute("href", "/evenements");
  });

  it("retirer un favori le fait disparaître de la liste", async () => {
    const { user, fetchSpy } = setup({
      url: "/mes-inscriptions",
      // L'API répond 204 ; mockApi ne sait pas créer une réponse 204 avec un corps.
      routes: { "DELETE /api/evenements/5/favori/": { status: 200, body: {} } },
    });
    await user.click(await screen.findByRole("tab", { name: "Favoris (1)" }));
    const heart = await screen.findByRole("button", {
      name: "Favori : Festival Abidat Rma",
      pressed: true,
    });

    await user.click(heart);

    expect(await screen.findByRole("tab", { name: "Favoris (0)" })).toBeInTheDocument();
    expect(callsTo(fetchSpy, "DELETE /api/evenements/5/favori/")).toHaveLength(1);
  });
});

describe("Profil (/profil)", () => {
  it("affiche les informations, préférences et notifications", async () => {
    setup({ url: "/profil" });

    expect(await screen.findByLabelText("Prénom")).toHaveValue("Amina");
    expect(screen.getByLabelText("Adresse e-mail")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Filière")).toHaveValue("1");
    expect(screen.getByLabelText("Niveau")).toHaveValue("L3");
    expect(
      screen.getByRole("button", { name: "Atelier", pressed: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Intelligence artificielle", pressed: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sport", pressed: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: /Événements qui m'intéressent/ }),
    ).toBeChecked();
    expect(screen.getByRole("link", { name: "Refaire le quiz" })).toHaveAttribute(
      "href",
      "/bienvenue?retour=%2Fprofil",
    );
    expect(
      screen.getByRole("button", { name: "Enregistrer les préférences" }),
    ).toBeDisabled();
    // Statistiques : 2 inscriptions confirmées, 1 en liste d'attente.
    expect(screen.getByText("Inscriptions").nextElementSibling).toHaveTextContent("2");
  });

  it("enregistre le nom et les préférences", async () => {
    const { user, fetchSpy } = setup({
      url: "/profil",
      routes: {
        "PATCH /api/auth/me/": {
          status: 200,
          body: { ...ETUDIANT, last_name: "B.", quiz_a_faire: false },
        },
        "PUT /api/preferences/": {
          status: 200,
          body: {
            ...PREFERENCES,
            centres_interet: [
              REFERENTIEL.centres_interet[0],
              REFERENTIEL.centres_interet[1],
            ],
          },
        },
      },
    });
    const nom = await screen.findByLabelText("Nom");

    await user.clear(nom);
    await user.type(nom, "B.");
    await user.click(screen.getByRole("button", { name: "Sport" }));
    await user.click(
      screen.getByRole("checkbox", { name: "Par e-mail universitaire" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Enregistrer les préférences" }),
    );

    expect(
      await screen.findByText("Vos préférences ont été enregistrées."),
    ).toBeInTheDocument();
    expect(callsTo(fetchSpy, "PATCH /api/auth/me/")[0].body).toEqual({
      first_name: "Amina",
      last_name: "B.",
    });
    expect(callsTo(fetchSpy, "PUT /api/preferences/")[0].body).toEqual({
      filiere: 1,
      niveau: "L3",
      categories: [2],
      centres_interet: [5, 6],
      notif_interets: true,
      notif_application: true,
      notif_email: true,
      rappel_evenements: true,
    });
  });

  it("« Annuler » rétablit les valeurs ; nom vide refusé", async () => {
    const { user, fetchSpy } = setup({ url: "/profil" });
    const prenom = await screen.findByLabelText("Prénom");

    await user.clear(prenom);
    await user.click(
      screen.getByRole("button", { name: "Enregistrer les préférences" }),
    );
    expect(screen.getByText("Erreur : Saisissez votre prénom.")).toBeInTheDocument();
    expect(callsTo(fetchSpy, "PUT /api/preferences/")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(prenom).toHaveValue("Amina");
  });
});
