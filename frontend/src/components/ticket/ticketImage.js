import QRCode from "qrcode";
import logoInverse from "../../assets/logo-synapse-inverse.png";

/** Couleurs de tokens.css (le canvas ne lit pas les variables CSS). */
const TEAL = "#1e847f";
const SAND = "#ecc19c";
const CREAM = "#faf4ec";
const INK = "#000000";
const MUTED = "#4a4a4a";
const BORDER = "#eadccb";

const DATE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full" });
const HOUR = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short" });

export function ticketDate(iso) {
  if (!iso) return { day: "Date à définir", hour: "" };
  const date = new Date(iso);
  return { day: DATE.format(date), hour: HOUR.format(date) };
}

/** QR code du billet en data URL (PNG), noir sur blanc, marge minimale. */
export function qrDataUrl(text, width = 320) {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 1,
    width,
    color: { dark: INK, light: "#ffffff" },
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Écrit `text` sur plusieurs lignes ; renvoie l'ordonnée suivante. */
function wrap(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text).split(/\s+/);
  let line = "";
  let lines = 0;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines += 1;
      if (lines === maxLines) {
        ctx.fillText(`${line}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, y);
  return y + lineHeight;
}

/**
 * Dessine le billet (800 × 1240 px) et renvoie un Blob PNG.
 * Même contenu que la carte affichée à l'écran.
 */
export async function ticketPng(billet) {
  const W = 800;
  const H = 1240;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  // Les polices ne sont chargées que si la page les utilise déjà : on les
  // demande explicitement pour que le PNG ait la même typographie.
  await Promise.allSettled(
    ['700 46px "Poppins"', '600 22px "Inter"', '400 22px "Inter"'].map((font) =>
      document.fonts?.load(font),
    ),
  );
  const heading = '"Poppins", system-ui, sans-serif';
  const body = '"Inter", system-ui, sans-serif';

  // Fond et carte.
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  roundRect(ctx, 40, 40, W - 80, H - 80, 36);
  ctx.clip();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(40, 40, W - 80, H - 80);

  // Bandeau teal : logo, « Billet d'entrée », numéro.
  ctx.fillStyle = TEAL;
  ctx.fillRect(40, 40, W - 80, 440);
  ctx.fillStyle = "rgb(255 255 255 / 10%)";
  ctx.beginPath();
  ctx.arc(W - 90, 90, 150, 0, Math.PI * 2);
  ctx.fill();

  try {
    const logo = await loadImage(logoInverse);
    const h = 64;
    ctx.drawImage(logo, 90, 88, (logo.width / logo.height) * h, h);
  } catch {
    // Logo indisponible : le billet reste valable sans lui.
  }

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = SAND;
  ctx.font = `600 22px ${body}`;
  ctx.textAlign = "right";
  ctx.fillText(billet.numero, W - 90, 130);
  ctx.textAlign = "left";
  ctx.fillText("BILLET D'ENTRÉE", 90, 210);

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 46px ${heading}`;
  let y = wrap(ctx, billet.evenement.titre, 90, 270, W - 180, 56, 2);

  const { day, hour } = ticketDate(billet.evenement.date_debut);
  ctx.font = `500 24px ${body}`;
  ctx.fillText(hour ? `${day} · ${hour}` : day, 90, y + 14);
  ctx.fillText(billet.evenement.lieu, 90, y + 52);

  // Perforation.
  ctx.restore();
  ctx.fillStyle = CREAM;
  for (const x of [40, W - 40]) {
    ctx.beginPath();
    ctx.arc(x, 480, 28, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(84, 480);
  ctx.lineTo(W - 84, 480);
  ctx.stroke();
  ctx.setLineDash([]);

  // Participant.
  const p = billet.participant;
  ctx.fillStyle = MUTED;
  ctx.font = `600 18px ${body}`;
  ctx.fillText("PARTICIPANT", 90, 548);
  ctx.fillStyle = INK;
  ctx.font = `700 36px ${heading}`;
  ctx.fillText(`${p.prenom} ${p.nom}`, 90, 594);
  ctx.fillStyle = MUTED;
  ctx.font = `400 22px ${body}`;
  const details = [
    [p.filiere, p.niveau].filter(Boolean).join(" · "),
    p.code_apogee && `Code Apogée : ${p.code_apogee}`,
    p.email,
  ].filter(Boolean);
  details.forEach((line, index) => ctx.fillText(line, 90, 634 + index * 34));

  // QR code centré, sur fond crème.
  const qr = await loadImage(await qrDataUrl(billet.qr_contenu, 420));
  const size = 380;
  const qx = (W - size) / 2;
  const qy = 740;
  ctx.fillStyle = CREAM;
  roundRect(ctx, qx - 24, qy - 24, size + 48, size + 48, 28);
  ctx.fill();
  ctx.drawImage(qr, qx, qy, size, size);

  ctx.textAlign = "center";
  ctx.fillStyle = MUTED;
  ctx.font = `500 20px ${body}`;
  ctx.fillText("Présentez ce QR code à l'entrée de l'événement", W / 2, 1180);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** Nom de fichier : billet-hackathon-campus-24-h-SYN-000042.png */
export function ticketFileName(billet) {
  const slug = billet.evenement.titre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
  return `billet-${slug}-${billet.numero}.png`;
}

/** Télécharge le billet en PNG. */
export async function downloadTicket(billet) {
  const blob = await ticketPng(billet);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = ticketFileName(billet);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
