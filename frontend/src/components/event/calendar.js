/**
 * Fichier .ics d'un événement (« Ajouter au calendrier »), lisible par
 * Google Agenda, Outlook et Calendrier d'Apple.
 */
function icsDate(iso) {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function escapeText(text = "") {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function icsContent(evenement, url) {
  const fin = evenement.date_fin || evenement.date_debut;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Synapse//Evenements//FR",
    "BEGIN:VEVENT",
    `UID:evenement-${evenement.id}@synapse`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(evenement.date_debut)}`,
    `DTEND:${icsDate(fin)}`,
    `SUMMARY:${escapeText(evenement.titre)}`,
    `LOCATION:${escapeText(evenement.lieu)}`,
    `DESCRIPTION:${escapeText(`${evenement.description ?? ""}\n${url ?? ""}`.trim())}`,
    url ? `URL:${url}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}

/** Télécharge le fichier .ics de l'événement. */
export function downloadIcs(evenement) {
  const url = `${window.location.origin}/evenements/${evenement.id}`;
  const blob = new Blob([icsContent(evenement, url)], {
    type: "text/calendar;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `evenement-${evenement.id}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}
