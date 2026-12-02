import { useState } from "react";
import { SparklesIcon } from "../icons";

/**
 * Photo d'un événement (image_url), ou panneau teal décoré quand il n'y en
 * a pas ou qu'elle ne se charge pas. Décorative par défaut (`alt` vide).
 */
export default function EventImage({ src, alt = "", className = "" }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return (
      <span className={`event-image event-image--plain ${className}`.trim()}>
        <SparklesIcon className="event-image__sparkle" />
      </span>
    );
  }
  return (
    <img
      className={`event-image ${className}`.trim()}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(src)}
    />
  );
}
