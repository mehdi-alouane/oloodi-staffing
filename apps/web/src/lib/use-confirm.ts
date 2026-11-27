"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Two-step confirmation for actions that are hard to undo.
 * `request(key)` arms the action; it disarms on its own after `timeoutMs`.
 */
export function useConfirm<K extends string>(timeoutMs = 5_000) {
  const [pending, setPending] = useState<K | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    setPending(null);
  }, []);

  const request = useCallback(
    (key: K) => {
      clearTimeout(timer.current);
      setPending(key);
      timer.current = setTimeout(() => setPending(null), timeoutMs);
    },
    [timeoutMs],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return { pending, request, reset };
}
