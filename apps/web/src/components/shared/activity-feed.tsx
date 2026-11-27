import {
  formatRelative,
  formatTime,
  type ShiftEventDTO,
} from "@oloodi/shared";
import { cn } from "@/lib/utils";

const DESCRIBE: Record<string, (name: string, e: ShiftEventDTO) => string> = {
  "assignment.invited": (n, e) => (e.payload.from ? `${n} was re-invited` : `${n} was invited`),
  "assignment.accepted": (n) => `${n} accepted the shift`,
  "assignment.declined": (n) => `${n} declined the invitation`,
  "assignment.cancelled": (n, e) =>
    e.actor === "manager"
      ? `Manager cancelled ${n}${e.payload.from === "invited" ? "’s invitation" : ""}`
      : `${n} cancelled`,
  "attendance.checked_in": (n) => `${n} checked in`,
  "attendance.checked_out": (n) => `${n} checked out`,
};

export function describeEvent(e: ShiftEventDTO): string {
  const name = e.payload.workerName ?? "A worker";
  return DESCRIBE[e.type]?.(name, e) ?? e.type;
}

export function ActivityFeed({
  events,
  now,
  highlightIds,
}: {
  events: ShiftEventDTO[];
  now: Date;
  highlightIds?: Set<number>;
}) {
  if (events.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol className="space-y-1" data-testid="activity-feed">
      {events.map((e) => (
        <li
          key={e.id}
          className={cn(
            "flex items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors duration-1000",
            highlightIds?.has(e.id) && "bg-amber-100/70 dark:bg-amber-500/15",
          )}
        >
          <span>{describeEvent(e)}</span>
          <time
            dateTime={e.createdAt}
            title={formatTime(e.createdAt)}
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {formatRelative(e.createdAt, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}
