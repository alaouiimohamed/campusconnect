import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { formatEventDate, seatsLabel } from "../components/event/eventFormat";
import { setTokens } from "../services/session";
import { ETUDIANT, mockApi } from "../test/mockApi";

function renderApp(entry = "/") {
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [entry],
  });
  render(<RouterProvider router={router} />);
  return { user, router };
}

describe("HomePage – contenu", () => {
  it("affiche le titre, les chiffres clés et le titre du document", () => {
    renderApp();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Toute la vie du campus, au même endroit.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("événements à venir").closest("li")).toHaveTextContent(
      "6 événements à venir",
    );
    expect(screen.getByText("catégories").closest("li")).toHaveTextContent(
      "4 catégories",
    );
    expect(document.title).toBe("Synapse · La vie du campus");
  });

  it("met en avant le prochain événement", () => {
    renderApp();

    const next = screen.getByText("Prochain événement").closest(".home-next");
    expect(next).toHaveTextContent("Atelier IA générative");
    expect(next).toHaveTextContent("Jeu. 10 déc. · Salle 3");
    expect(next).toHaveTextContent("18 places restantes");
  });

  it("liste les six événements à venir par date", () => {
    renderApp();

    const section = screen.getByRole("region", { name: "Événements à venir" });
    const titles = within(section)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([
      "Atelier IA générative",
      "Conférence cybersécurité",
      "Hackathon campus 24 h",
      "Festival Abidat Rma",
      "Atelier CV et entretien",
      "Mine d'Art · exposition",
    ]);
  });

  it("propose la liste d'attente pour un événement complet", () => {
    renderApp();

    const card = screen.getByRole("article", { name: "Hackathon campus 24 h" });
    expect(card).toHaveTextContent("Complet");
    expect(
      within(card).getByRole("link", {
        name: "Liste d'attente : Hackathon campus 24 h",
      }),
    ).toHaveAttribute("href", "/connexion/choix");
    expect(within(card).queryByRole("link", { name: /^Voir/ })).not.toBeInTheDocument();
  });

  it("ajoute un événement aux favoris (bouton à bascule)", async () => {
    const { user } = renderApp();

    const button = screen.getByRole("button", {
      name: "Ajouter « Atelier IA générative » aux favoris",
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await user.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("mène les organisateurs vers leur page de connexion", () => {
    renderApp();

    expect(screen.getByRole("link", { name: "Espace organisateur" })).toHaveAttribute(
      "href",
      "/organisateur/connexion",
    );
  });
});

describe("HomePage – barre du site", () => {
  it("« Login » ouvre le choix de connexion", async () => {
    const { user, router } = renderApp();

    await user.click(screen.getByRole("link", { name: "Login" }));

    expect(router.state.location.pathname).toBe("/connexion/choix");
    expect(
      screen.getByRole("heading", { level: 1, name: "Se connecter" }),
    ).toBeInTheDocument();
  });

  it("« Sign Up » ouvre le choix d'inscription", async () => {
    const { user, router } = renderApp();

    await user.click(screen.getByRole("link", { name: "Sign Up" }));

    expect(router.state.location.pathname).toBe("/inscription/choix");
    expect(
      screen.getByRole("heading", { level: 1, name: "Créer un compte" }),
    ).toBeInTheDocument();
  });

  it("un utilisateur connecté voit « Mon espace » à la place", async () => {
    setTokens({ access: "old", refresh: "refresh-1" });
    mockApi({
      "POST /api/auth/refresh/": { status: 200, body: { access: "access-1" } },
      "GET /api/auth/me/": { status: 200, body: ETUDIANT },
    });
    renderApp();

    expect(await screen.findByRole("link", { name: "Mon espace" })).toHaveAttribute(
      "href",
      "/accueil",
    );
    expect(screen.queryByRole("link", { name: "Login" })).not.toBeInTheDocument();
  });
});

describe("EventCard – formats", () => {
  it("formate la date et l'heure (heure locale)", () => {
    // 10 décembre 2026 à 14 h, heure locale : indépendant du fuseau de la machine.
    expect(formatEventDate(new Date(2026, 11, 10, 14).toISOString())).toEqual({
      day: "Jeu. 10 déc.",
      hour: "14 h",
    });
  });

  it("accorde le nombre de places restantes", () => {
    expect(seatsLabel(0)).toBe("Complet");
    expect(seatsLabel(1)).toBe("1 place restante");
    expect(seatsLabel(18)).toBe("18 places restantes");
  });
});
