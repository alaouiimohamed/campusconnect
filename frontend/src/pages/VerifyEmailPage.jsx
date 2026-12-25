import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { CheckIcon, MailIcon } from "../components/icons";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export default function VerifyEmailPage() {
  const { uid, token } = useParams();
  const [status, setStatus] = useState("loading"); // loading | success | error
  const [message, setMessage] = useState("");
  const hasFetched = useRef(false);

  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;

    async function verify() {
      try {
        const res = await fetch(`${API_BASE}/api/auth/verify-email/${uid}/${token}/`);
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          setStatus("success");
          setMessage(
            data.detail ||
              "Votre adresse e-mail est confirmée. Vous pouvez maintenant vous connecter.",
          );
        } else {
          setStatus("error");
          setMessage(data.detail || "Le lien de vérification est invalide ou expiré.");
        }
      } catch {
        setStatus("error");
        setMessage("Impossible de joindre le serveur. Vérifiez votre connexion.");
      }
    }

    verify();
  }, [uid, token]);

  return (
    <main
      style={{
        minHeight: "80vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "2rem 1rem",
      }}
    >
      <section className="register-card" style={{ maxWidth: 480, textAlign: "center" }}>
        <div className="register-card__header" style={{ justifyContent: "center" }}>
          <span className="register-card__badge" aria-hidden="true">
            {status === "success" ? <CheckIcon /> : <MailIcon />}
          </span>
        </div>

        <h1 className="register-card__title" style={{ marginBottom: "0.75rem" }}>
          {status === "loading" && "Vérification en cours…"}
          {status === "success" && "Compte activé !"}
          {status === "error" && "Lien invalide"}
        </h1>

        <p className="register-card__subtitle" style={{ marginBottom: "1.5rem" }}>
          {status === "loading"
            ? "Merci de patienter pendant la confirmation de votre adresse e-mail."
            : message}
        </p>

        {status !== "loading" && (
          <Link
            to="/connexion"
            className="register-card__submit"
            style={{ display: "inline-flex", justifyContent: "center", textDecoration: "none" }}
          >
            <span>Se connecter</span>
          </Link>
        )}
      </section>
    </main>
  );
}