import { cn } from "@/lib/utils";
import type { AssignmentStatus } from "@oloodi/shared";

export const STATUS_META: Record<AssignmentStatus, { label: string; className: string }> = {
  invited: {
    label: "Invited",
    className: "bg-amber-100 text-amber-900 ring-amber-300/60 dark:bg-amber-500/15 dark:text-amber-200",
  },
  accepted: {
    label: "Confirmed",
    className: "bg-sky-100 text-sky-900 ring-sky-300/60 dark:bg-sky-500/15 dark:text-sky-200",
  },
  checked_in: {
    label: "On site",
    className:
      "bg-emerald-100 text-emerald-900 ring-emerald-300/60 dark:bg-emerald-500/15 dark:text-emerald-200",
  },
  checked_out: {
    label: "Completed",
    className: "bg-violet-100 text-violet-900 ring-violet-300/60 dark:bg-violet-500/15 dark:text-violet-200",
  },
  declined: {
    label: "Declined",
    className: "bg-zinc-100 text-zinc-700 ring-zinc-300/60 dark:bg-zinc-500/15 dark:text-zinc-300",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-rose-100 text-rose-900 ring-rose-300/60 dark:bg-rose-500/15 dark:text-rose-200",
  },
};

export function StatusBadge({
  status,
  late,
  className,
}: {
  status: AssignmentStatus | null;
  late?: boolean;
  className?: string;
}) {
  if (!status) {
    return (
      <span
        className={cn(
          "inline-flex h-6 items-center rounded-full border border-dashed border-foreground/20 px-2.5 text-xs font-medium text-muted-foreground",
          className,
        )}
      >
        Not invited
      </span>
    );
  }
  const meta = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        data-testid="status-badge"
        data-status={status}
        className={cn(
          "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ring-1 ring-inset",
          meta.className,
        )}
      >
        {meta.label}
      </span>
      {late && (
        <span className="inline-flex h-6 items-center rounded-full bg-orange-500 px-2 text-xs font-semibold text-white">
          Late
        </span>
      )}
    </span>
  );
}
