import { useState } from "react";
import { Link, useParams } from "react-router";
import SiteFooter from "../components/layout/SiteFooter";
import SiteHeader from "../components/layout/SiteHeader";

export default function ResetPasswordPage() {
  const { uid, token } = useParams();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        "http://localhost:8000/api/auth/password-reset/confirm/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid, token, password }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || "Lien invalide ou expiré.");
        return;
      }
      setDone(true);
    } catch {
      setError("Erreur de connexion au serveur.");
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
        <h1 style={{ marginTop: 0 }}>Nouveau mot de passe</h1>
        {done ? (
          <>
            <p>Votre mot de passe a été modifié avec succès.</p>
            <Link to="/connexion" style={{ color: "#14635F", fontWeight: 500 }}>
              Se connecter
            </Link>
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <label htmlFor="new-password">Nouveau mot de passe</label>
            <input
              id="new-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                padding: "0.65rem 0.85rem",
                borderRadius: 8,
                border: "1px solid #d1d5db",
              }}
            />
            <label htmlFor="confirm-password">Confirmer le mot de passe</label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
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
              {loading ? "Mise à jour…" : "Réinitialiser"}
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
