import { Check, LogIn, LogOut, Send, UserX, X } from "lucide-react";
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

const ICON: Record<string, { icon: React.ReactNode; className: string }> = {
  "assignment.invited": { icon: <Send />, className: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200" },
  "assignment.accepted": { icon: <Check />, className: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200" },
  "assignment.declined": { icon: <X />, className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-500/20 dark:text-zinc-300" },
  "assignment.cancelled": { icon: <UserX />, className: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200" },
  "attendance.checked_in": { icon: <LogIn />, className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" },
  "attendance.checked_out": { icon: <LogOut />, className: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200" },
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
    <ol className="relative" data-testid="activity-feed">
      {events.map((e, i) => {
        const meta = ICON[e.type];
        return (
          <li
            key={e.id}
            className={cn(
              "relative flex gap-3 rounded-lg px-1 pb-4 transition-colors duration-1000",
              highlightIds?.has(e.id) && "bg-amber-100/70 dark:bg-amber-500/15",
            )}
          >
            {/* Timeline rail */}
            {i < events.length - 1 && (
              <span aria-hidden className="absolute top-8 bottom-0 left-[1.1rem] w-px bg-border" />
            )}
            <span
              aria-hidden
              className={cn(
                "relative grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
                meta?.className ?? "bg-muted",
              )}
            >
              {meta?.icon}
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-sm leading-snug">{describeEvent(e)}</p>
              <time
                dateTime={e.createdAt}
                title={formatTime(e.createdAt)}
                className="text-xs tabular-nums text-muted-foreground"
              >
                {formatRelative(e.createdAt, now)}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
