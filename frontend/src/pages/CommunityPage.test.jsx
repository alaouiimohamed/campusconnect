import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { buildTree } from "../components/community/thread";
import { setTokens } from "../services/session";
import { session } from "../test/eventForm";
import { ETUDIANT, callsTo, mockApi } from "../test/mockApi";

const DATE = "2026-11-30T10:00:00Z";

const ROBOTIQUE = {
  id: 1,
  nom: "Club Robotique",
  slug: "club-robotique",
  description: "On construit des robots.",
  centre_interet: null,
  centre_interet_nom: null,
  date_creation: DATE,
  nb_membres: 12,
  nb_publications: 1,
  est_membre: false,
  est_moderateur: false,
};

const POST = {
  id: 5,
  communaute: "club-robotique",
  communaute_nom: "Club Robotique",
  auteur: { id: 9, nom: "Karim B.", role: "ETUDIANT" },
  titre: "Qui vient au hackathon ?",
  contenu: "On monte une équipe.",
  evenement: 7,
  evenement_detail: {
    id: 7,
    titre: "Hackathon FPK",
    date_debut: DATE,
    lieu: "FPK",
    image_url: "",
  },
  date_creation: DATE,
  date_modification: DATE,
  score: 3,
  nb_commentaires: 2,
  mon_vote: 0,
  peut_supprimer: false,
};

const COMMENTS = [
  {
    id: 1,
    parent: null,
    auteur: { id: 9, nom: "Karim B.", role: "ETUDIANT" },
    contenu: "Je suis partant.",
    supprime: false,
    date_creation: DATE,
    date_modification: DATE,
    score: 1,
    mon_vote: 0,
    peut_supprimer: false,
  },
  {
    id: 2,
    parent: 1,
    auteur: { id: 10, nom: "Zineb A.", role: "ETUDIANT" },
    contenu: "Moi aussi !",
    supprime: false,
    date_creation: DATE,
    date_modification: DATE,
    score: 0,
    mon_vote: 0,
    peut_supprimer: false,
  },
];

function page(results) {
  return {
    status: 200,
    body: { count: results.length, next: null, previous: null, results },
  };
}

function setup({ path, routes, authenticated = true }) {
  if (authenticated) setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...(authenticated ? session(ETUDIANT) : {}),
    ...routes,
  });
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, router, user };
}

describe("buildTree", () => {
  it("nests replies under their parent", () => {
    const tree = buildTree(COMMENTS);
    expect(tree).toHaveLength(1);
    expect(tree[0].replies.map((item) => item.id)).toEqual([2]);
  });
});

describe("CommunityPage", () => {
  it("lets a visitor read the feed and sends them to login to vote", async () => {
    const { user, router } = setup({
      path: "/communaute",
      authenticated: false,
      routes: {
        "GET /api/communautes/": { status: 200, body: [ROBOTIQUE] },
        "GET /api/publications/?tri=recent&page=1": page([POST]),
      },
    });

    // Préchargeur de marque à la place du contenu tant que rien n'est chargé.
    expect(screen.getByText("Chargement de la communauté…")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Communauté" }),
    ).not.toBeInTheDocument();

    const nav = await screen.findByRole("navigation", {
      name: "Navigation principale",
    });
    expect(within(nav).getByRole("link", { name: "Communauté" })).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Qui vient au hackathon ?" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Chargement de la communauté…")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Hackathon FPK/ })).toHaveAttribute(
      "href",
      "/evenements/7",
    );
    expect(
      screen.getByRole("link", { name: /c\/Club Robotique.*12 membres/ }),
    ).toBeVisible();

    await user.click(
      screen.getByRole("button", {
        name: "Voter pour la publication « Qui vient au hackathon ? »",
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/connexion"));
  });

  it("joins a community and publishes a post in it", async () => {
    const membre = { ...ROBOTIQUE, est_membre: true, nb_membres: 13 };
    const created = {
      ...POST,
      id: 42,
      titre: "Atelier soudure samedi",
      evenement: null,
    };
    const { user, router, fetchSpy } = setup({
      path: "/communaute/c/club-robotique",
      routes: {
        "GET /api/communautes/": { status: 200, body: [ROBOTIQUE] },
        "GET /api/communautes/?mes=1": { status: 200, body: [] },
        "GET /api/communautes/club-robotique/": { status: 200, body: ROBOTIQUE },
        "GET /api/publications/?communaute=club-robotique&tri=recent&page=1": page([]),
        "POST /api/communautes/club-robotique/adhesion/": { status: 201, body: membre },
        "POST /api/publications/": { status: 201, body: created },
        "GET /api/publications/42/": { status: 200, body: created },
        "GET /api/publications/42/commentaires/": { status: 200, body: [] },
      },
    });

    expect(
      await screen.findByRole("heading", { name: "c/Club Robotique", level: 1 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Rejoignez cette communauté pour y publier."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Rejoindre" }));
    expect(
      await screen.findByRole("button", { name: "Membre · Quitter" }),
    ).toHaveAttribute("aria-pressed", "true");
    // La communauté rejointe apparaît dans « Mes communautés ».
    const mine = screen.getByRole("heading", { name: "Mes communautés" }).parentElement;
    expect(within(mine).getByText("13 membres")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Publier dans c/Club Robotique" }),
    );
    await user.click(screen.getByRole("button", { name: "Publier" }));
    expect(
      await screen.findByText("Erreur : Le titre doit contenir au moins 3 caractères."),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Titre"), "Atelier soudure samedi");
    await user.type(screen.getByLabelText("Texte (facultatif)"), "Ramenez vos fers.");
    await user.click(screen.getByRole("button", { name: "Publier" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/communaute/publications/42"),
    );
    expect(callsTo(fetchSpy, "POST /api/publications/")[0].body).toEqual({
      communaute: "club-robotique",
      titre: "Atelier soudure samedi",
      contenu: "Ramenez vos fers.",
      evenement: null,
    });
  });

  it("shows a not-found message for an unknown community", async () => {
    setup({
      path: "/communaute/c/inconnue",
      routes: {
        "GET /api/communautes/": { status: 200, body: [] },
        "GET /api/communautes/?mes=1": { status: 200, body: [] },
        "GET /api/communautes/inconnue/": {
          status: 404,
          body: { detail: "Communauté introuvable." },
        },
        "GET /api/publications/?communaute=inconnue&tri=recent&page=1": page([]),
      },
    });
    expect(
      await screen.findByRole("heading", { name: "Communauté introuvable" }),
    ).toBeInTheDocument();
  });
});

describe("PostPage", () => {
  it("shows the threaded discussion, votes and replies", async () => {
    const reply = {
      ...COMMENTS[1],
      id: 3,
      parent: 2,
      auteur: { id: 1, nom: "Amina B.", role: "ETUDIANT" },
      contenu: "On se retrouve à 9 h.",
      peut_supprimer: true,
    };
    const { user, fetchSpy } = setup({
      path: "/communaute/publications/5",
      routes: {
        "GET /api/publications/5/": { status: 200, body: POST },
        "GET /api/publications/5/commentaires/": { status: 200, body: COMMENTS },
        "POST /api/publications/5/vote/": {
          status: 200,
          body: { score: 4, mon_vote: 1 },
        },
        "POST /api/publications/5/commentaires/": { status: 201, body: reply },
      },
    });

    expect(screen.getByText("Chargement de la discussion…")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", {
        name: "Qui vient au hackathon ?",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "2 commentaires" })).toBeInTheDocument();

    // La réponse de Zineb est imbriquée sous le commentaire de Karim.
    const karim = screen.getByText("Je suis partant.").closest("li");
    expect(within(karim).getByText("Moi aussi !")).toBeInTheDocument();

    const upvote = screen.getByRole("button", {
      name: "Voter pour la publication « Qui vient au hackathon ? »",
    });
    await user.click(upvote);
    await waitFor(() => expect(upvote).toHaveAttribute("aria-pressed", "true"));
    expect(callsTo(fetchSpy, "POST /api/publications/5/vote/")[0].body).toEqual({
      valeur: 1,
    });

    const zineb = screen.getByText("Moi aussi !").closest("li");
    await user.click(within(zineb).getByRole("button", { name: "Répondre" }));
    await user.type(
      within(zineb).getByLabelText("Votre réponse"),
      "On se retrouve à 9 h.",
    );
    await user.click(within(zineb).getAllByRole("button", { name: "Répondre" }).at(-1));

    expect(await screen.findByText("On se retrouve à 9 h.")).toBeInTheDocument();
    expect(callsTo(fetchSpy, "POST /api/publications/5/commentaires/")[0].body).toEqual(
      {
        contenu: "On se retrouve à 9 h.",
        parent: 2,
      },
    );
    expect(screen.getByRole("heading", { name: "3 commentaires" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeInTheDocument();
  });
});
