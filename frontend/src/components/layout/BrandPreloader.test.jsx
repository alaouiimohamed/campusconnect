import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import BrandPreloader from "./BrandPreloader";
import useMinimumLoadingDuration from "./useMinimumLoadingDuration";

function PreloaderDurationHarness() {
  const [loading, setLoading] = useState(true);
  const showPreloader = useMinimumLoadingDuration(loading);

  return (
    <>
      {showPreloader ? (
        <BrandPreloader label="Chargement des événements…" />
      ) : (
        <p>Loaded</p>
      )}
      <button type="button" onClick={() => setLoading(false)}>
        Finish loading
      </button>
    </>
  );
}

describe("BrandPreloader", () => {
  it("announces the current loading task accessibly", () => {
    render(<BrandPreloader label="Chargement des événements…" />);

    expect(screen.getByRole("status")).toHaveTextContent("Chargement des événements…");
  });

  it("keeps the animation visible for at least three seconds", () => {
    vi.useFakeTimers();
    try {
      render(<PreloaderDurationHarness />);
      fireEvent.click(screen.getByRole("button", { name: "Finish loading" }));

      expect(screen.getByRole("status")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(2999));
      expect(screen.getByRole("status")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
