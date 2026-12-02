import { useEffect, useState } from "react";

/** Libellés et couleurs des statuts d'événement. */
export const STATUTS = {
  BROUILLON: { label: "Brouillon", chip: "chip--dark" },
  EN_ATTENTE: { label: "En attente", chip: "chip--sand" },
  PUBLIE: { label: "Publié", chip: "chip--teal" },
  COMPLET: { label: "Complet", chip: "chip--teal" },
  EN_COURS: { label: "En cours", chip: "chip--teal" },
  TERMINE: { label: "Terminé", chip: "chip--sand" },
  ANNULE: { label: "Annulé", chip: "chip--dark" },
};

export const INSCRIPTION_STATUTS = {
  CONFIRMEE: { label: "Confirmée", chip: "chip--teal" },
  LISTE_ATTENTE: { label: "Liste d'attente", chip: "chip--sand" },
  ANNULEE: { label: "Annulée", chip: "chip--dark" },
};

export function initialsOf(first = "", last = "") {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "?";
}

/** « Amina B. » */
export function shortName({ first_name, last_name, email }) {
  const name = `${first_name ?? ""} ${last_name?.[0] ? `${last_name[0]}.` : ""}`.trim();
  return name || email;
}

/** « il y a 5 min », « il y a 2 h », « hier », « 3 nov. ». */
export function relativeTime(iso, now = new Date()) {
  const date = new Date(iso);
  const minutes = Math.round((now - date) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  if (hours < 48) return "hier";
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/**
 * Charge une ressource : { loading, data, error, reload }.
 * `deps` relance le chargement quand elles changent.
 */
export function useLoader(load, deps = []) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([...deps, attempt]);
  const [state, setState] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => setState({ key, data, error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ key, data: null, error });
      });
    return () => controller.abort();
    // `key` résume `deps` et le nombre d'essais.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    loading: state.key !== key,
    data: state.key === key ? state.data : null,
    error: state.key === key ? state.error : null,
    reload: () => setAttempt((value) => value + 1),
  };
}

/** Fichier CSV (séparateur « ; », BOM pour Excel) téléchargé dans le navigateur. */
export function downloadCsv(filename, rows) {
  const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const content = rows.map((row) => row.map(escape).join(";")).join("\r\n");
  const blob = new Blob([`${String.fromCharCode(0xfeff)}${content}`], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}
