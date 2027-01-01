import { useState } from "react";
import { Link } from "react-router";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("http://localhost:8000/api/auth/password-reset/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error();
      setSent(true);
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <SiteHeader />
      <main
        style={{
          maxWidth: 460,
          margin: "4rem auto",
          padding: "2rem",
          background: "#fff",
          borderRadius: 16,
          border: "1px solid #e8e4dc",
        }}
      >
        <h1 style={{ marginTop: 0 }}>Mot de passe oublié</h1>
        {sent ? (
          <>
            <p>
              Si un compte correspond à <strong>{email}</strong>, vous allez recevoir un
              e-mail avec un lien pour réinitialiser votre mot de passe.
            </p>
            <Link to="/connexion" style={{ color: "#14635F", fontWeight: 500 }}>
              Retour à la connexion
            </Link>
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <p style={{ margin: 0, color: "#555e5c" }}>
              Entrez votre adresse e-mail pour recevoir un lien de réinitialisation.
            </p>
            <label htmlFor="reset-email">Adresse e-mail</label>
            <input
              id="reset-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom.nom@exemple.com"
              style={{
                padding: "0.65rem 0.85rem",
                borderRadius: 8,
                border: "1px solid #d1d5db",
              }}
            />
            {error && <p style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: "0.7rem",
                borderRadius: 8,
                border: "none",
                background: "#14635F",
                color: "#fff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {loading ? "Envoi…" : "Envoyer le lien"}
            </button>
            <Link
              to="/connexion"
              style={{ color: "#14635F", fontSize: "0.9rem", textAlign: "center" }}
            >
              Retour à la connexion
            </Link>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
