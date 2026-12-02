import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

const REVEAL_SELECTOR = "main section, main article";

export default function PageMotion({ children }) {
  const { pathname } = useLocation();
  const pageRef = useRef(null);

  useEffect(() => {
    const page = pageRef.current;
    if (!page || typeof IntersectionObserver === "undefined") return undefined;

    let delay = 0;
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("motion-reveal--visible");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.1 },
    );

    function observeNode(node) {
      if (!(node instanceof Element)) return;
      const targets = [];
      if (node.matches(REVEAL_SELECTOR)) targets.push(node);
      targets.push(...node.querySelectorAll(REVEAL_SELECTOR));

      targets.forEach((target) => {
        if (!target.classList.contains("motion-reveal")) {
          target.classList.add("motion-reveal");
          target.style.setProperty("--motion-delay", `${Math.min(delay, 180)}ms`);
          delay += 45;
        }
        revealObserver.observe(target);
      });
    }

    observeNode(page);
    const mutationObserver = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach(observeNode));
    });
    mutationObserver.observe(page, { childList: true, subtree: true });

    return () => {
      mutationObserver.disconnect();
      revealObserver.disconnect();
    };
  }, [pathname]);

  return (
    <div className="page-motion" key={pathname} ref={pageRef}>
      {children}
    </div>
  );
}
