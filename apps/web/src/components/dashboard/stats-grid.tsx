import {
  formatPercent,
  type ShiftStats,
} from "@oloodi/shared";
import { cn } from "@/lib/utils";

function Stat({
  label,
  value,
  hint,
  tone = "default",
  testId,
  children,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "warning";
  testId?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-card p-4",
        tone === "warning" && "border-orange-300 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10",
      )}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

export function StatsGrid({ stats }: { stats: ShiftStats }) {
  return (
    <section aria-label="Shift statistics" className="grid grid-cols-2 gap-3 md:grid-cols-5">
      <Stat
        label="Positions filled"
        value={
          <>
            {stats.filled}
            <span className="text-base font-normal text-muted-foreground"> / {stats.capacity}</span>
          </>
        }
        hint={stats.openSlots === 0 ? "Fully staffed" : `${stats.openSlots} open`}
        testId="stat-filled"
      >
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: formatPercent(Math.min(stats.fillRate, 1)) }}
          />
        </div>
      </Stat>
      <Stat label="Awaiting reply" value={stats.invited} hint="Invitations sent" testId="stat-invited" />
      <Stat
        label="On site"
        value={stats.checkedIn}
        hint={`${formatPercent(stats.attendanceRate)} attendance · ${stats.checkedOut} done`}
        testId="stat-checked-in"
      />
      <Stat
        label="Late"
        value={stats.late}
        hint="Confirmed, not checked in"
        tone={stats.late > 0 ? "warning" : "default"}
        testId="stat-late"
      />
      <Stat
        label="Declined / cancelled"
        value={stats.declined + stats.cancelled}
        hint={`${stats.declined} declined · ${stats.cancelled} cancelled`}
        testId="stat-dropped"
      />
    </section>
  );
}
