import { WifiOff } from "lucide-react";
import type { StreamStatus } from "@/features/shifts/hooks";

/** Explains, in words, that the page may be stale while the live stream is down. */
export function ConnectionBanner({ status }: { status: StreamStatus }) {
  if (status !== "reconnecting") return null;
  return (
    <div
      role="status"
      data-testid="connection-banner"
      className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <strong className="font-medium">Live updates paused.</strong> What you see may be out of
        date. We’re reconnecting and will catch up on anything you missed.
      </p>
    </div>
  );
}
