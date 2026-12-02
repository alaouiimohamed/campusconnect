import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PageMotion from "./PageMotion";

let observers;

class IntersectionObserverMock {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.targets = new Set();
    observers.push(this);
  }

  observe(target) {
    this.targets.add(target);
  }

  unobserve(target) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
  }
}

describe("PageMotion", () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal("IntersectionObserver", IntersectionObserverMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reveals semantic page sections and articles as they enter the viewport", () => {
    const { container } = render(
      <StrictMode>
        <MemoryRouter>
          <PageMotion>
            <main>
              <section aria-label="First section" />
              <article aria-label="Event card" />
            </main>
          </PageMotion>
        </MemoryRouter>
      </StrictMode>,
    );

    const observer = observers.at(-1);
    const section = container.querySelector("section");
    const article = container.querySelector("article");

    expect(observers).toHaveLength(2);
    expect(observers[0].targets).toEqual(new Set());
    expect(container.querySelector(".page-motion")).toBeInTheDocument();
    expect(observer.targets).toEqual(new Set([section, article]));
    expect(section).toHaveClass("motion-reveal");
    expect(article).toHaveClass("motion-reveal");

    act(() => {
      observer.callback([{ isIntersecting: true, target: section }], observer);
    });

    expect(section).toHaveClass("motion-reveal--visible");
    expect(observer.targets).toEqual(new Set([article]));
  });
});
