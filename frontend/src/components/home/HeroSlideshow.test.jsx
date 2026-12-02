import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import HeroSlideshow from "./HeroSlideshow";

const FIRST = "Trois étudiants rient ensemble autour d'une table, ordinateurs ouverts";
const SECOND = "Cinq étudiants souriants assis côte à côte en plein air";

describe("HeroSlideshow", () => {
  afterEach(() => vi.useRealTimers());

  it("advances to the next photo every 5 seconds", () => {
    vi.useFakeTimers();
    render(<HeroSlideshow />);
    expect(screen.getByAltText(FIRST)).toBeInTheDocument();
    expect(screen.queryByAltText(SECOND)).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByAltText(SECOND)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Photo 2 sur 4" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("lets the visitor pick a photo with the dots", async () => {
    const user = userEvent.setup();
    render(<HeroSlideshow />);
    await user.click(screen.getByRole("button", { name: "Photo 4 sur 4" }));
    expect(
      screen.getByAltText(
        "Deux étudiants travaillent ensemble sur un ordinateur portable",
      ),
    ).toBeInTheDocument();
  });
});
