import { cn } from "@/lib/utils";
import type { StreamStatus } from "@/features/shifts/hooks";

const LABEL: Record<StreamStatus, string> = {
  connecting: "Connecting…",
  live: "Live",
  reconnecting: "Reconnecting…",
};

export function LiveIndicator({ status }: { status: StreamStatus }) {
  return (
    <span
      data-testid="live-indicator"
      data-status={status}
      className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium text-foreground"
      aria-live="polite"
    >
      <span className="relative flex size-2">
        {status === "live" && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        )}
        <span
          className={cn(
            "relative inline-flex size-2 rounded-full",
            status === "live" ? "bg-emerald-500" : "bg-amber-500",
          )}
        />
      </span>
      {LABEL[status]}
    </span>
  );
}
