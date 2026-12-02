const SEGMENTS = 20;

/**
 * Jauge de 20 piliers : la part teal correspond aux places prises.
 * `filled` : part des places occupées, de 0 à 1 (voir filledRatio dans
 * capacity.js). Décorative : le nombre de places est toujours écrit à côté.
 * Styles dans EventTile.css.
 */
export default function SeatsGauge({ filled = 0, className = "" }) {
  const count = Math.round(Math.min(Math.max(filled, 0), 1) * SEGMENTS);
  return (
    <span className={`seats-gauge ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <span
          key={index}
          className={
            index < count
              ? "seats-gauge__cell seats-gauge__cell--on"
              : "seats-gauge__cell"
          }
        />
      ))}
    </span>
  );
}
