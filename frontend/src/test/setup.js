import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { clearSession } from "../services/session";

configure({ asyncUtilTimeout: 8000 });

vi.mock("lottie-web", () => ({
  default: {
    loadAnimation: () => ({
      addEventListener: () => {},
      destroy: () => {},
      goToAndStop: () => {},
      removeEventListener: () => {},
    }),
  },
}));

afterEach(() => {
  cleanup();
  // Aucun jeton ne passe d'un test à l'autre.
  clearSession();
  localStorage.clear();
});
