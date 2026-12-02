const SEGMENTS = 20;

/**
 * Jauge de 20 segments : la part teal correspond aux places prises.
 * Décorative : le nombre de places est toujours écrit à côté.
 * Styles dans EventCard.css.
 */
export default function SeatsGauge({ capacite, placesRestantes, className = "" }) {
  const taken = capacite > 0 ? (capacite - placesRestantes) / capacite : 1;
  const filled = Math.round(Math.min(Math.max(taken, 0), 1) * SEGMENTS);
  return (
    <span className={`seats-gauge ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <span
          key={index}
          className={
            index < filled
              ? "seats-gauge__cell seats-gauge__cell--on"
              : "seats-gauge__cell"
          }
        />
      ))}
    </span>
  );
}
