import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { setTokens } from "../../services/session";
import { session } from "../../test/eventForm";
import { ETUDIANT, mockApi } from "../../test/mockApi";
import {
  PREFERENCES,
  REFERENTIEL,
  evenement,
  inscription,
} from "../../test/studentFixtures";
import { ticketFileName } from "./ticketImage";

// jsdom n'a pas de canvas : le QR code est simulé.
vi.mock("qrcode", () => ({
  default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") },
}));

const IA = evenement(1, "Atelier IA générative");
const HACKATHON = evenement(3, "Hackathon campus 24 h", { statut: "COMPLET" });

const BILLET = {
  numero: "SYN-000011",
  code: "11:signature",
  date_inscription: "2026-11-05T10:15:00+01:00",
  participant: {
    prenom: "Amina",
    nom: "Benali",
    email: "amina.benali@usms.ac.ma",
    code_apogee: "20231234",
    filiere: "Sciences Mathématiques et Informatique",
    niveau: "Licence 3",
  },
  evenement: {
    id: 1,
    titre: "Atelier IA générative",
    date_debut: IA.date_debut,
    date_fin: IA.date_fin,
    lieu: "Salle 3, FPK",
    statut: "PUBLIE",
  },
  qr_contenu: "SYNAPSE · BILLET\nN° SYN-000011",
};

function setup() {
  setTokens({ access: null, refresh: "refresh-0" });
  mockApi({
    ...session(ETUDIANT),
    "GET /api/inscriptions/mes/": {
      status: 200,
      body: [inscription(11, IA), inscription(12, HACKATHON, "LISTE_ATTENTE")],
    },
    "GET /api/favoris/": { status: 200, body: [] },
    "GET /api/preferences/": { status: 200, body: PREFERENCES },
    "GET /api/referentiel/": { status: 200, body: REFERENTIEL },
    "GET /api/inscriptions/11/billet/": { status: 200, body: BILLET },
  });
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: ["/mes-inscriptions"],
  });
  render(<RouterProvider router={router} />);
  return { user };
}

describe("Billet d'inscription", () => {
  it("shows the ticket with the participant and a QR code", async () => {
    const { user } = setup();

    await screen.findByText("Atelier IA générative");
    const button = screen.getByRole("button", {
      name: /Mon billet.*Atelier IA générative/,
    });
    // Pas de billet pour la liste d'attente.
    expect(screen.getAllByRole("button", { name: /Mon billet/ })).toHaveLength(1);

    await user.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Mon billet" });
    const ticket = await within(dialog).findByRole("article", {
      name: "Billet SYN-000011",
    });
    expect(within(ticket).getByText("Amina Benali")).toBeInTheDocument();
    expect(within(ticket).getByText("Code Apogée : 20231234")).toBeInTheDocument();
    expect(
      await within(ticket).findByAltText(
        "QR code du billet SYN-000011, à présenter à l'entrée",
      ),
    ).toHaveAttribute("src", "data:image/png;base64,QR");
    expect(
      within(dialog).getByRole("button", { name: "Télécharger le billet (PNG)" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("names the downloaded file after the event", () => {
    expect(ticketFileName(BILLET)).toBe("billet-atelier-ia-generative-SYN-000011.png");
  });
});
