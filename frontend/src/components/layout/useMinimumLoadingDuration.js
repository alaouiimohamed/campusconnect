import { useEffect, useRef, useState } from "react";

const MINIMUM_PRELOADER_DURATION_MS = 3000;

export default function useMinimumLoadingDuration(isLoading) {
  const [minimumPending, setMinimumPending] = useState(isLoading);
  const startedAtRef = useRef(null);
  const initialLoadingRef = useRef(isLoading);

  useEffect(() => {
    if (!initialLoadingRef.current) return;

    if (isLoading) {
      if (startedAtRef.current === null) startedAtRef.current = Date.now();
      return;
    }

    if (startedAtRef.current === null) return;

    const remaining = Math.max(
      0,
      MINIMUM_PRELOADER_DURATION_MS - (Date.now() - startedAtRef.current),
    );
    const timeoutId = window.setTimeout(() => {
      startedAtRef.current = null;
      initialLoadingRef.current = false;
      setMinimumPending(false);
    }, remaining);
    return () => window.clearTimeout(timeoutId);
  }, [isLoading]);

  return isLoading || minimumPending;
}
