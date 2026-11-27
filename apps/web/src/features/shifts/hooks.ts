"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ShiftEventDTO, ShiftSnapshot } from "@oloodi/shared";
import { shiftApi } from "./api-client";

export const shiftQueryKey = (shiftId: string) => ["shift", shiftId] as const;

/** Server state for one shift. Seeded from the Server Component, kept fresh by the SSE stream. */
export function useShiftSnapshot(initial: ShiftSnapshot) {
  return useQuery({
    queryKey: shiftQueryKey(initial.shift.id),
    queryFn: () => shiftApi.snapshot(initial.shift.id),
    initialData: initial,
    staleTime: 30_000,
  });
}

export type StreamStatus = "connecting" | "live" | "reconnecting";

/**
 * Subscribes to the shift's SSE stream and refetches the snapshot whenever something changes.
 *
 * - Starts after the snapshot's lastEventId, so nothing between render and connect is lost.
 * - EventSource reconnects on its own and sends Last-Event-ID; the server replays the gap.
 * - If the browser gives up (e.g. the server was down), we reopen manually from the last id seen.
 */
export function useShiftStream(
  shiftId: string,
  onEvent?: (event: ShiftEventDTO) => void,
): StreamStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    const key = shiftQueryKey(shiftId);
    let lastSeen = queryClient.getQueryData<ShiftSnapshot>(key)?.lastEventId ?? 0;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let hadError = false;
    let disposed = false;

    const refresh = () => queryClient.invalidateQueries({ queryKey: key });

    const open = () => {
      source = new EventSource(shiftApi.eventsUrl(shiftId, lastSeen));

      source.onopen = () => {
        setStatus("live");
        // Coming back from an outage: resync in case the snapshot itself is stale.
        if (hadError) refresh();
        hadError = false;
      };

      source.onmessage = (message) => {
        const event = JSON.parse(message.data) as ShiftEventDTO;
        if (event.id <= lastSeen) return;
        lastSeen = event.id;
        onEventRef.current?.(event);
        refresh();
      };

      source.onerror = () => {
        hadError = true;
        setStatus("reconnecting");
        if (source?.readyState === EventSource.CLOSED && !disposed) {
          source.close();
          retryTimer = setTimeout(open, 3_000);
        }
      };
    };

    open();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      source?.close();
    };
  }, [shiftId, queryClient]);

  return status;
}

/** Runs an API mutation, refreshes the snapshot, and surfaces business-rule errors as toasts. */
export function useShiftMutation<TVars, TData = unknown>(
  shiftId: string,
  mutationFn: (vars: TVars) => Promise<TData>,
  successMessage?: (vars: TVars, data: TData) => string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data, vars) => {
      if (successMessage) toast.success(successMessage(vars, data));
    },
    onError: (err) => toast.error(err.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: shiftQueryKey(shiftId) }),
  });
}

/**
 * Current time, ticking every `intervalMs`. Starts at the server's time so the
 * first client render matches the server-rendered HTML.
 */
export function useNow(serverTime: string, intervalMs = 15_000): Date {
  const [now, setNow] = useState(() => new Date(serverTime));
  useEffect(() => {
    const tick = () => setNow(new Date());
    // Switch to the browser clock right after hydration, then keep ticking.
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}
