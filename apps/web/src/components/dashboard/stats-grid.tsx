import {
  formatPercent,
  type ShiftStats,
} from "@oloodi/shared";
import { cn } from "@/lib/utils";

/** Roster filters, one per stat card. */
export type RosterFilter = "filled" | "invited" | "on_site" | "late" | "dropped";

function Stat({
  label,
  value,
  hint,
  tone = "default",
  testId,
  children,
  filter,
  active,
  onSelect,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "warning";
  testId?: string;
  children?: React.ReactNode;
  filter: RosterFilter;
  active: RosterFilter | null;
  onSelect?: (filter: RosterFilter | null) => void;
}) {
  const pressed = active === filter;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={pressed ? "Show all workers" : `Show only: ${label.toLowerCase()}`}
      data-testid={testId ? `${testId}-filter` : undefined}
      onClick={() => onSelect?.(pressed ? null : filter)}
      className={cn(
        "min-w-[42%] shrink-0 snap-start rounded-xl border bg-card p-4 text-left sm:min-w-[30%] md:min-w-0 transition-colors outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50",
        tone === "warning" && "border-orange-300 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10",
        pressed && "border-primary ring-2 ring-primary/30",
      )}
    >
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      <span className="mt-1 block text-2xl font-semibold tabular-nums" data-testid={testId}>
        {value}
      </span>
      {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
      {children}
    </button>
  );
}

export function StatsGrid({
  stats,
  filter = null,
  onFilter,
}: {
  stats: ShiftStats;
  filter?: RosterFilter | null;
  onFilter?: (filter: RosterFilter | null) => void;
}) {
  const shared = { active: filter, onSelect: onFilter };
  return (
    <section aria-label="Shift statistics" className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
      <Stat
        label="Positions filled"
        filter="filled"
        {...shared}
        value={
          <>
            {stats.filled}
            <span className="text-base font-normal text-muted-foreground"> / {stats.capacity}</span>
          </>
        }
        hint={stats.openSlots === 0 ? "Fully staffed" : `${stats.openSlots} open`}
        testId="stat-filled"
      >
        <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: formatPercent(Math.min(stats.fillRate, 1)) }}
          />
        </span>
      </Stat>
      <Stat label="Awaiting reply"
        filter="invited"
        {...shared} value={stats.invited} hint="Invitations sent" testId="stat-invited" />
      <Stat
        label="On site"
        filter="on_site"
        {...shared}
        value={stats.checkedIn}
        hint={`${formatPercent(stats.attendanceRate)} attendance · ${stats.checkedOut} done`}
        testId="stat-checked-in"
      />
      <Stat
        label="Late"
        filter="late"
        {...shared}
        value={stats.late}
        hint="Confirmed, not checked in"
        tone={stats.late > 0 ? "warning" : "default"}
        testId="stat-late"
      />
      <Stat
        label="Declined / cancelled"
        filter="dropped"
        {...shared}
        value={stats.declined + stats.cancelled}
        hint={`${stats.declined} declined · ${stats.cancelled} cancelled`}
        testId="stat-dropped"
      />
    </section>
  );
}
