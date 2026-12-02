import { filledRatio } from "../../components/event/capacity";
import SeatsGauge from "../../components/event/SeatsGauge";
import { STATUTS } from "./helpers";

export function StatusChip({ statut }) {
  const config = STATUTS[statut] ?? { label: statut, chip: "chip--white" };
  return <span className={`chip ${config.chip}`}>{config.label}</span>;
}

/** Jauge + « 22 / 40 inscrits » (ou « Capacité à définir »). */
export function FillGauge({ evenement, suffix = "inscrits" }) {
  const confirmees =
    evenement.confirmees ??
    (Number.isInteger(evenement.capacite) &&
    Number.isInteger(evenement.places_restantes)
      ? evenement.capacite - evenement.places_restantes
      : 0);
  const label = Number.isInteger(evenement.capacite)
    ? `${confirmees} / ${evenement.capacite} ${suffix}`
    : "Capacité à définir";
  return (
    <div className="fill-gauge">
      <SeatsGauge filled={filledRatio(evenement)} />
      <p className="fill-gauge__label">{label}</p>
    </div>
  );
}

export function LoadError({ text, onRetry }) {
  return (
    <div className="alert-box" role="alert">
      <span>Erreur : {text}</span>
      {onRetry && (
        <button type="button" className="btn btn--small" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}
