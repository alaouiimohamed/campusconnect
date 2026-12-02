import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import App from "../App";
import { setTokens } from "../services/session";
import { session } from "../test/eventForm";
import { ETUDIANT, callsTo, mockApi } from "../test/mockApi";

const PAYMENT = "GET /api/paiements/12/";

function setup(paymentResponses) {
  setTokens({ access: null, refresh: "refresh-0" });
  const fetchSpy = mockApi({
    ...session(ETUDIANT),
    [PAYMENT]: paymentResponses,
  });
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: "*", element: <App /> }], {
    initialEntries: ["/paiement/retour?payment_id=12"],
  });
  render(<RouterProvider router={router} />);
  return { fetchSpy, user };
}

describe("PaymentReturnPage", () => {
  it("affiche une confirmation avec l'événement après paiement réussi", async () => {
    setup({
      status: 200,
      body: {
        id: 12,
        status: "PAYE",
        event: { id: 5, title: "Atelier payant" },
        amount: "50.00",
        currency: "MAD",
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Paiement confirmé" }),
    ).toBeVisible();
    expect(
      screen.getByText(/50 MAD est confirmé et votre place est réservée/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir mes inscriptions" })).toHaveAttribute(
      "href",
      "/mes-inscriptions",
    );
    expect(screen.getByRole("link", { name: "Retour à l'événement" })).toHaveAttribute(
      "href",
      "/evenements/5",
    );
  });

  it("permet de revérifier un paiement en attente", async () => {
    const { fetchSpy, user } = setup([
      {
        status: 200,
        body: {
          id: 12,
          status: "EN_ATTENTE",
          event: { id: 5, title: "Atelier payant" },
          amount: "50.00",
          currency: "MAD",
        },
      },
      {
        status: 200,
        body: {
          id: 12,
          status: "PAYE",
          event: { id: 5, title: "Atelier payant" },
          amount: "50.00",
          currency: "MAD",
        },
      },
    ]);

    expect(
      await screen.findByRole("heading", {
        name: "Paiement en cours de vérification",
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Vérifier le paiement" }));

    expect(
      await screen.findByRole("heading", { name: "Paiement confirmé" }),
    ).toBeVisible();
    expect(callsTo(fetchSpy, PAYMENT)).toHaveLength(2);
  });
});
