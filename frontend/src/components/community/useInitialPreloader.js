import { useState } from "react";
import useMinimumLoadingDuration from "../layout/useMinimumLoadingDuration";

/**
 * Préchargeur de marque pour le premier chargement d'une page seulement :
 * affiché tant que `loading` est vrai la première fois (et au moins la
 * durée minimale de useMinimumLoadingDuration), puis plus jamais — les
 * rechargements suivants (tri, page suivante…) gardent leurs squelettes.
 */
export default function useInitialPreloader(loading) {
  const [loadedOnce, setLoadedOnce] = useState(!loading);
  if (!loadedOnce && !loading) setLoadedOnce(true);
  return useMinimumLoadingDuration(!loadedOnce && loading);
}
