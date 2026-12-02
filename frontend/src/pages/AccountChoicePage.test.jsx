import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";

function renderApp(entry) {
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: [entry],
  });
  render(<RouterProvider router={router} />);
  return { user, router };
}

describe("AccountChoicePage – connexion", () => {
  it("propose les deux espaces de connexion", () => {
    renderApp("/connexion/choix");

    expect(document.title).toBe("Se connecter · Synapse");
    expect(
      screen.getByRole("link", { name: /Se connecter en tant qu'organisateur/ }),
    ).toHaveAttribute("href", "/organisateur/connexion");
    expect(
      screen.getByRole("link", { name: /Se connecter en tant que visiteur/ }),
    ).toHaveAttribute("href", "/connexion");
    expect(screen.getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/inscription/choix",
    );
  });

  it("« organisateur » ouvre la connexion de l'espace organisateur", async () => {
    const { user, router } = renderApp("/connexion/choix");

    await user.click(
      screen.getByRole("link", { name: /Se connecter en tant qu'organisateur/ }),
    );

    expect(router.state.location.pathname).toBe("/organisateur/connexion");
    expect(
      screen.getByRole("heading", { level: 1, name: "Connexion" }),
    ).toBeInTheDocument();
  });

  it("« visiteur » ouvre la connexion de l'espace étudiant", async () => {
    const { user, router } = renderApp("/connexion/choix");

    await user.click(
      screen.getByRole("link", { name: /Se connecter en tant que visiteur/ }),
    );

    expect(router.state.location.pathname).toBe("/connexion");
  });
});

describe("AccountChoicePage – inscription", () => {
  it("propose les deux types de compte", () => {
    renderApp("/inscription/choix");

    expect(document.title).toBe("Créer un compte · Synapse");
    expect(
      screen.getByRole("link", { name: /S'inscrire en tant qu'organisateur/ }),
    ).toHaveAttribute("href", "/organisateur/inscription");
    expect(
      screen.getByRole("link", { name: /S'inscrire en tant que visiteur/ }),
    ).toHaveAttribute("href", "/inscription");
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/connexion/choix",
    );
  });

  it("« visiteur » ouvre l'inscription étudiant", async () => {
    const { user, router } = renderApp("/inscription/choix");

    await user.click(
      screen.getByRole("link", { name: /S'inscrire en tant que visiteur/ }),
    );

    expect(router.state.location.pathname).toBe("/inscription");
  });
});
