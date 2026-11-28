"use client";

import { ArrowRight, CalendarClock, Eye, MapPin } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { useNow } from "@/features/shifts/hooks";
import { cn } from "@/lib/utils";
import {
  DISPLAY_TIME_ZONE,
  formatCountdown,
  formatRelative,
  formatShiftRange,
  type ShiftSummary,
} from "@oloodi/shared";

type Phase = "live" | "upcoming" | "ended";

const PHASE_ORDER: Record<Phase, number> = { live: 0, upcoming: 1, ended: 2 };

function phaseOf(shift: ShiftSummary, now: Date): Phase {
  if (now < new Date(shift.startsAt)) return "upcoming";
  if (now < new Date(shift.endsAt)) return "live";
  return "ended";
}

const monthFmt = new Intl.DateTimeFormat("en-CA", { month: "short", timeZone: DISPLAY_TIME_ZONE });
const dayFmt = new Intl.DateTimeFormat("en-CA", { day: "numeric", timeZone: DISPLAY_TIME_ZONE });
const weekdayFmt = new Intl.DateTimeFormat("en-CA", { weekday: "short", timeZone: DISPLAY_TIME_ZONE });

function DateTile({ iso, muted }: { iso: string; muted: boolean }) {
  const d = new Date(iso);
  return (
    <span
      aria-hidden
      className={cn(
        "flex w-14 shrink-0 flex-col items-center rounded-xl border py-1.5 leading-none",
        muted ? "bg-muted/50 text-muted-foreground" : "bg-background",
      )}
    >
      <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
        {monthFmt.format(d).replace(".", "")}
      </span>
      <span className="mt-1 text-xl font-semibold tabular-nums">{dayFmt.format(d)}</span>
      <span className="mt-1 text-[10px] text-muted-foreground">{weekdayFmt.format(d).replace(".", "")}</span>
    </span>
  );
}

function PhaseChip({ shift, phase, now }: { shift: ShiftSummary; phase: Phase; now: Date }) {
  const label =
    phase === "live"
      ? `Live · ends in ${formatCountdown(shift.endsAt, now)}`
      : phase === "upcoming"
        ? Date.parse(shift.startsAt) - now.getTime() > 24 * 3_600_000
          ? `Starts ${formatRelative(shift.startsAt, now)}`
          : `Starts in ${formatCountdown(shift.startsAt, now)}`
        : "Ended";
  return (
    <span
      data-testid="shift-phase"
      data-phase={phase}
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ring-1 ring-inset",
        phase === "live" &&
          "bg-emerald-100 text-emerald-900 ring-emerald-300/60 dark:bg-emerald-500/15 dark:text-emerald-200",
        phase === "upcoming" && "bg-sky-100 text-sky-900 ring-sky-300/60 dark:bg-sky-500/15 dark:text-sky-200",
        phase === "ended" && "bg-muted text-muted-foreground ring-border",
      )}
    >
      {phase === "live" && (
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
          <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
        </span>
      )}
      {label}
    </span>
  );
}

function FillMeter({ filled, capacity }: { filled: number; capacity: number }) {
  const open = Math.max(0, capacity - filled);
  const ratio = capacity === 0 ? 0 : Math.min(1, filled / capacity);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="tabular-nums">
          <strong className="font-semibold">{filled}</strong>
          <span className="text-muted-foreground"> of {capacity} filled</span>
        </span>
        <span className={cn("text-xs font-medium", open === 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300")}>
          {open === 0 ? "Fully staffed" : `${open} open`}
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label="Positions filled"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={filled}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", open === 0 ? "bg-emerald-500" : "bg-primary")}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

/** Shift overview cards; ticks so the live/upcoming countdowns stay current. */
export function ShiftCards({ shifts, serverTime }: { shifts: ShiftSummary[]; serverTime: string }) {
  const now = useNow(serverTime, 30_000);
  const sorted = shifts
    .map((shift) => ({ shift, phase: phaseOf(shift, now) }))
    .sort(
      (a, b) =>
        PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] ||
        // Ended shifts: most recent first; otherwise soonest first.
        (a.phase === "ended" ? -1 : 1) * (Date.parse(a.shift.startsAt) - Date.parse(b.shift.startsAt)),
    );
  const live = sorted.filter((s) => s.phase === "live").length;
  const understaffed = sorted.filter((s) => s.phase !== "ended" && s.shift.filled < s.shift.capacity).length;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" data-testid="shift-summary">
        {shifts.length} {shifts.length === 1 ? "shift" : "shifts"}
        {live > 0 && <> · <span className="font-medium text-emerald-700 dark:text-emerald-300">{live} live now</span></>}
        {understaffed > 0 && (
          <> · <span className="font-medium text-amber-700 dark:text-amber-300">{understaffed} {understaffed === 1 ? "needs" : "need"} more people</span></>
        )}
      </p>
      <ul className="grid gap-4 md:grid-cols-2">
        {sorted.map(({ shift, phase }) => (
          <li
            key={shift.id}
            className={cn(
              "flex flex-col gap-4 rounded-2xl border bg-card p-4 transition-shadow hover:shadow-md sm:p-5",
              phase === "live" && "border-emerald-300/70 dark:border-emerald-500/40",
            )}
          >
            <div className="flex gap-4">
              <DateTile iso={shift.startsAt} muted={phase === "ended"} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <PhaseChip shift={shift} phase={phase} now={now} />
                <h2 className="truncate text-base font-semibold tracking-tight">{shift.title}</h2>
                <dl className="space-y-0.5 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <dt className="sr-only">When</dt>
                    <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                    <dd className="truncate">{formatShiftRange(shift.startsAt, shift.endsAt)}</dd>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <dt className="sr-only">Where</dt>
                    <MapPin className="size-3.5 shrink-0" aria-hidden />
                    <dd className="truncate" title={shift.location}>
                      {shift.location}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <FillMeter filled={shift.filled} capacity={shift.capacity} />
            <div className="mt-auto flex items-center justify-end gap-2 border-t pt-4">
              <Link
                href={`/worker/shifts/${shift.id}`}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <Eye /> Worker view
              </Link>
              <Link href={`/manager/shifts/${shift.id}`} className={buttonVariants({ size: "sm" })}>
                Manage <ArrowRight />
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
