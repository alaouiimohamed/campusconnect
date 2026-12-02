import { useEffect, useState } from "react";
import heroCafe from "../../assets/hero-cafe.jpg";
import heroCode from "../../assets/hero-code.jpg";
import heroEtudiants from "../../assets/hero-etudiants.jpg";
import heroGroupe from "../../assets/hero-groupe.jpg";
import "./HeroSlideshow.css";

const SLIDES = [
  {
    src: heroEtudiants,
    alt: "Trois étudiants rient ensemble autour d'une table, ordinateurs ouverts",
  },
  {
    src: heroGroupe,
    alt: "Cinq étudiants souriants assis côte à côte en plein air",
    // Photo verticale : on cadre sur le groupe, en bas de l'image.
    position: "center 82%",
  },
  {
    src: heroCafe,
    alt: "Des étudiants discutent autour d'une tablette, un café à la main",
  },
  {
    src: heroCode,
    alt: "Deux étudiants travaillent ensemble sur un ordinateur portable",
  },
];

const SLIDE_DURATION_MS = 5000;

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/**
 * Photo du bandeau d'accueil : diaporama en fondu enchaîné (une photo toutes
 * les 5 s). Pause au survol et au focus ; sans défilement automatique si
 * l'utilisateur a demandé moins d'animations. Les pastilles permettent de
 * choisir une photo.
 */
export default function HeroSlideshow({ className = "" }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion] = useState(prefersReducedMotion);

  useEffect(() => {
    if (paused || reducedMotion) return undefined;
    const timer = window.setTimeout(
      () => setIndex((value) => (value + 1) % SLIDES.length),
      SLIDE_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [index, paused, reducedMotion]);

  return (
    <figure
      className={`hero-slideshow ${className}`.trim()}
      aria-roledescription="carrousel"
      aria-label="Photos de la vie étudiante"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {SLIDES.map((slide, slideIndex) => (
        <img
          key={slide.src}
          className={
            slideIndex === index
              ? "hero-slideshow__image hero-slideshow__image--active"
              : "hero-slideshow__image"
          }
          src={slide.src}
          alt={slideIndex === index ? slide.alt : ""}
          aria-hidden={slideIndex === index ? undefined : "true"}
          style={slide.position ? { objectPosition: slide.position } : undefined}
          loading={slideIndex === 0 ? "eager" : "lazy"}
        />
      ))}
      <div className="hero-slideshow__dots" role="group" aria-label="Choisir une photo">
        {SLIDES.map((slide, slideIndex) => (
          <button
            key={slide.src}
            type="button"
            className="hero-slideshow__dot"
            aria-label={`Photo ${slideIndex + 1} sur ${SLIDES.length}`}
            aria-pressed={slideIndex === index}
            onClick={() => setIndex(slideIndex)}
          />
        ))}
      </div>
    </figure>
  );
}
