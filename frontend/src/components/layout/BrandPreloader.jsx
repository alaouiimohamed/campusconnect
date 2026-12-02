import { useEffect, useRef } from "react";

const animationPath = new URL(
  "../../../Synapse preloader animation.json",
  import.meta.url,
).href;

export function BrandAnimation({ className = "", loop = true, onComplete }) {
  const containerRef = useRef(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let cancelled = false;
    let animation;
    let completeHandler;
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    import("lottie-web")
      .then(({ default: lottie }) => {
        if (cancelled || !containerRef.current) return;
        animation = lottie.loadAnimation({
          container: containerRef.current,
          renderer: "svg",
          loop: loop && !reducedMotion,
          autoplay: !reducedMotion,
          path: animationPath,
        });

        if (reducedMotion) {
          animation.addEventListener("DOMLoaded", () => {
            animation.goToAndStop(0, true);
            if (!loop) onCompleteRef.current?.();
          });
        } else if (!loop) {
          completeHandler = () => onCompleteRef.current?.();
          animation.addEventListener("complete", completeHandler);
        }
      })
      .catch((error) => {
        console.error("Could not load the CampusConnect Lottie animation.", error);
      });

    return () => {
      cancelled = true;
      if (completeHandler) {
        animation?.removeEventListener("complete", completeHandler);
      }
      animation?.destroy();
    };
  }, [loop]);

  return <div ref={containerRef} className={className} aria-hidden="true" />;
}

export default function BrandPreloader({ label = "Chargement…", className = "" }) {
  return (
    <div
      className={`brand-preloader ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <BrandAnimation className="brand-preloader__animation" />
      <span className="visually-hidden">{label}</span>
    </div>
  );
}
