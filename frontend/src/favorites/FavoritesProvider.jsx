import { useCallback, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth/useAuth";
import { ajouterFavori, getFavoris, retirerFavori } from "../services/favoris";
import { FavoritesContext } from "./FavoritesContext";

const EMPTY = new Set();

/**
 * Favoris de l'utilisateur connecté, partagés par toutes les cartes (cœur)
 * et la page « Mes inscriptions ».
 *
 * Chargés à la demande : GET /api/favoris/ n'est appelé que lorsqu'un
 * composant qui affiche des favoris est monté (`load`, via useFavorites),
 * une fois par utilisateur. Ajout et retrait sont optimistes : le cœur
 * change tout de suite et revient en arrière si l'API refuse.
 */
export default function FavoritesProvider({ children }) {
  const { status, user } = useAuth();
  const userId = status === "authenticated" ? user?.id : null;
  // { userId, ids, loaded } : les favoris d'un autre utilisateur sont ignorés.
  const [state, setState] = useState({ userId: null, ids: EMPTY, loaded: false });
  const requested = useRef(null);

  const load = useCallback(() => {
    if (!userId || requested.current === userId) return;
    requested.current = userId;
    getFavoris()
      .then((events) =>
        setState({
          userId,
          ids: new Set(Array.isArray(events) ? events.map((event) => event.id) : []),
          loaded: true,
        }),
      )
      .catch(() => {
        // Favoris indisponibles : les cœurs restent vides, nouvel essai plus tard.
        requested.current = null;
        setState({ userId, ids: EMPTY, loaded: true });
      });
  }, [userId]);

  const ids = state.userId === userId ? state.ids : EMPTY;

  const setFavorite = useCallback(
    (id, favorite) => {
      setState((current) => {
        const next = new Set(current.userId === userId ? current.ids : EMPTY);
        if (favorite) next.add(id);
        else next.delete(id);
        return { userId, ids: next, loaded: true };
      });
    },
    [userId],
  );

  /** Ajoute ou retire `id` ; renvoie le nouvel état (true : favori). */
  const toggle = useCallback(
    async (id) => {
      const favorite = !ids.has(id);
      setFavorite(id, favorite);
      try {
        if (favorite) await ajouterFavori(id);
        else await retirerFavori(id);
        return favorite;
      } catch (error) {
        setFavorite(id, !favorite);
        throw error;
      }
    },
    [ids, setFavorite],
  );

  const value = useMemo(
    () => ({
      enabled: Boolean(userId),
      loaded: state.userId === userId && state.loaded,
      ids,
      isFavorite: (id) => ids.has(id),
      load,
      toggle,
    }),
    [userId, state, ids, load, toggle],
  );

  return (
    <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
  );
}
