import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { loginPathFor } from "../../auth/returnPath";
import { useAuth } from "../../auth/useAuth";
import { useFavorites } from "../../favorites/useFavorites";
import { HeartIcon } from "../icons";
import "./FavoriteButton.css";

/**
 * Bouton « favori » (cœur) d'un événement.
 * - Utilisateur connecté : ajoute ou retire le favori (aria-pressed).
 * - Visiteur : mène à la connexion, puis revient à la page actuelle.
 * `variant` : "icon" (rond, sur les photos) ou "full" (bouton avec texte).
 */
export default function FavoriteButton({
  evenement,
  variant = "icon",
  className = "",
}) {
  const { status } = useAuth();
  const { isFavorite, toggle } = useFavorites();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const pressed = isFavorite(evenement.id);

  async function handleClick() {
    if (status !== "authenticated") {
      navigate(loginPathFor(`${location.pathname}${location.search}`));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await toggle(evenement.id);
    } catch {
      // Le cœur est revenu à son état précédent (voir FavoritesProvider).
    } finally {
      setBusy(false);
    }
  }

  const label =
    variant === "full"
      ? pressed
        ? "Retirer des favoris"
        : "Ajouter aux favoris"
      : `Favori : ${evenement.titre}`;

  return (
    <button
      type="button"
      className={`favorite-button favorite-button--${variant} ${className}`.trim()}
      aria-pressed={pressed}
      aria-label={variant === "icon" ? label : undefined}
      aria-busy={busy || undefined}
      onClick={handleClick}
    >
      <HeartIcon />
      {variant === "full" && <span>{label}</span>}
    </button>
  );
}
