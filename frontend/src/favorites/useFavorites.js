import { useContext, useEffect } from "react";
import { FavoritesContext } from "./FavoritesContext";

/**
 * Favoris de l'utilisateur : { enabled, loaded, ids, isFavorite, toggle }.
 * Monter ce hook déclenche le chargement des favoris (une fois).
 */
export function useFavorites() {
  const context = useContext(FavoritesContext);
  if (!context)
    throw new Error("useFavorites doit être utilisé dans un FavoritesProvider.");
  const { load } = context;
  useEffect(() => {
    load();
  }, [load]);
  return context;
}
