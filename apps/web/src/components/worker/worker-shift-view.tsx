"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { ShiftMap, directionsUrl } from "@/components/shared/shift-map";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  checkInOpensAt,
  formatCountdown,
  formatDay,
  formatElapsed,
  formatMinutes,
  formatTime,
  isLate,
  whyNot,
  type AssignmentStatus,
  type AssignmentTransition,
  type ShiftEventDTO,
  type ShiftSnapshot,
  type ShiftTiming,
} from "@oloodi/shared";
import { shiftApi } from "@/features/shifts/api-client";
import { useNow, useShiftMutation, useShiftSnapshot, useShiftStream } from "@/features/shifts/hooks";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";

/** Actions that give up a spot: ask before doing them. */
const CONFIRM: Partial<Record<AssignmentTransition, { prompt: string; yes: string }>> = {
  decline: {
    prompt: "Decline this shift? Only your manager can invite you again.",
    yes: "Yes, decline",
  },
  cancel: {
    prompt: "Give up your spot? Someone else may take it, and only your manager can rebook you.",
    yes: "Yes, give up my spot",
  },
};

const SUCCESS: Record<AssignmentTransition, string> = {
  accept: "You’re booked on this shift.",
  decline: "Invitation declined.",
  cancel: "You’ve been removed from this shift.",
  check_in: "Checked in. Have a good shift!",
  check_out: "Checked out. Thanks for your work today.",
};

const STEPS: { status: AssignmentStatus; label: string }[] = [
  { status: "invited", label: "Invited" },
  { status: "accepted", label: "Booked" },
  { status: "checked_in", label: "On site" },
  { status: "checked_out", label: "Done" },
];

/** Where the shift is in time, in words: "Starts in 3 h", "Ends in 40 min", "Ended". */
function timeContext(timing: ShiftTiming, now: Date): string {
  if (now < timing.startsAt) return `Starts in ${formatCountdown(timing.startsAt.toISOString(), now)}`;
  if (now < timing.endsAt) return `In progress · ends in ${formatCountdown(timing.endsAt.toISOString(), now)}`;
  return "Ended";
}

/** "02:14:09", for the on-shift timer. */
function clock(fromIso: string, now: Date): string {
  const s = Math.max(0, Math.floor((now.getTime() - new Date(fromIso).getTime()) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function Progress({ status }: { status: AssignmentStatus }) {
  const current = STEPS.findIndex((s) => s.status === status);
  if (current === -1) return null;
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Your progress on this shift">
      {STEPS.map((step, i) => {
        const done = i < current || status === "checked_out";
        const active = i === current && !done;
        return (
          <li key={step.status} className="space-y-1.5" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "block h-1 rounded-full bg-foreground/10",
                (done || active) && "bg-foreground",
                active && "animate-pulse",
              )}
            />
            <span
              className={cn(
                "flex items-center gap-1 text-[11px] font-medium tracking-wide uppercase",
                done || active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {done && <Check className="size-3" aria-hidden />}
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Spots({ filled, capacity }: { filled: number; capacity: number }) {
  if (capacity > 12) {
    return (
      <span className="block h-1.5 w-24 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
        <span
          className="block h-full rounded-full bg-foreground/70"
          style={{ width: `${Math.min(100, (filled / capacity) * 100)}%` }}
        />
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1" aria-hidden>
      {Array.from({ length: capacity }, (_, i) => (
        <span
          key={i}
          className={cn(
            "size-2.5 rounded-full",
            i < filled ? "bg-foreground/80" : "border border-foreground/30",
          )}
        />
      ))}
    </span>
  );
}

/** One big number in a row of facts (offer card, receipt). */
function Fact({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-muted/60 px-3 py-2.5">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-3">
      <span className="mt-0.5 text-muted-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 text-sm">{children}</dd>
      </div>
    </div>
  );
}

export function WorkerShiftView({
  initialSnapshot,
  workerId,
}: {
  initialSnapshot: ShiftSnapshot;
  workerId: string;
}) {
  const { data } = useShiftSnapshot(initialSnapshot);
  const { shift, stats } = data;
  const entry = data.roster.find((r) => r.worker.id === workerId);
  const assignment = entry?.assignment ?? null;
  const status = assignment?.status ?? null;
  // Tick every second while on shift (the timer), otherwise every 15 s.
  const now = useNow(initialSnapshot.serverTime, status === "checked_in" ? 1_000 : 15_000);
  const timing = useMemo(
    () => ({ startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt) }),
    [shift.startsAt, shift.endsAt],
  );

  // Tell the worker when the manager changes their assignment.
  const onEvent = useCallback(
    (event: ShiftEventDTO) => {
      if (event.payload.workerId !== workerId || event.actor !== "manager") return;
      if (event.type === "assignment.invited") toast.info("You’ve been invited to this shift.");
      if (event.type === "assignment.cancelled") toast.warning("Your manager cancelled your spot.");
    },
    [workerId],
  );
  const streamStatus = useShiftStream(shift.id, onEvent);

  // While deciding on an invitation, say when the last spot goes or one opens up.
  const previousOpen = useRef(stats.openSlots);
  useEffect(() => {
    const before = previousOpen.current;
    previousOpen.current = stats.openSlots;
    if (status !== "invited" || before === stats.openSlots) return;
    if (before === 0 && stats.openSlots > 0) toast.success("A spot just opened. Accept now to take it.");
    if (before > 0 && stats.openSlots === 0) toast.warning("The shift just filled up.");
  }, [stats.openSlots, status]);

  const act = useShiftMutation(
    shift.id,
    (action: AssignmentTransition) =>
      shiftApi.transition(
        shift.id,
        assignment!.id,
        action,
        action === "cancel" ? { actor: "worker", workerId } : { workerId },
      ),
    (action) => SUCCESS[action],
  );
  const confirm = useConfirm<AssignmentTransition>(8_000);
  // A pending confirmation belongs to the state it was asked in.
  const resetConfirm = confirm.reset;
  useEffect(() => resetConfirm(), [status, resetConfirm]);

  const refusal = (action: AssignmentTransition) =>
    whyNot(action, { shift: timing, status, actor: "worker", now })?.message ?? null;

  if (!entry) {
    return (
      <div className="space-y-3 py-12 text-center">
        <p className="text-muted-foreground">We couldn’t find this worker.</p>
        <Link href={`/worker/shifts/${shift.id}`} className={buttonVariants({ variant: "outline" })}>
          Choose who you are
        </Link>
      </div>
    );
  }

  const late = !!status && isLate(timing, status, now);
  const checkInOpens = checkInOpensAt(timing);
  const checkInNotYetOpen = now < checkInOpens;
  const firstName = entry.worker.name.split(" ")[0];
  const shiftMinutes = Math.round((timing.endsAt.getTime() - timing.startsAt.getTime()) / 60_000);
  const busy = (action: AssignmentTransition) => act.isPending && act.variables === action;
  const place = shift.location.split("·")[0].trim();

  /** Phones have no hover, so explain disabled actions in plain text. */
  const reasons = (...list: (string | null)[]) => {
    const unique = [...new Set(list.filter((r): r is string => !!r))];
    if (unique.length === 0) return null;
    return (
      <ul className="space-y-1 text-center text-xs text-muted-foreground" data-testid="action-reasons">
        {unique.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    );
  };

  /** Quiet secondary action ("Decline", "Can't make it"), confirmed before it runs. */
  const secondary = (action: AssignmentTransition, label: string) => {
    const reason = refusal(action);
    return (
      <Button
        variant="ghost"
        className="h-11 w-full text-muted-foreground"
        disabled={act.isPending || !!reason}
        title={reason ?? undefined}
        onClick={() => confirm.request(action)}
      >
        {busy(action) ? "Working…" : label}
      </Button>
    );
  };

  const pending = confirm.pending;
  const ask = pending ? CONFIRM[pending] : undefined;

  // ----- The main panel for each state -----
  let panel: React.ReactNode;
  switch (status) {
    case null:
      panel = (
        <div className="space-y-2 py-2">
          <h2 className="text-2xl font-semibold tracking-tight">Not invited yet</h2>
          <p className="text-sm text-muted-foreground">
            You haven’t been invited to this shift. This page updates as soon as you are.
          </p>
        </div>
      );
      break;

    case "invited": {
      const full = stats.openSlots === 0;
      const acceptReason = refusal("accept");
      panel = (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950">
              <Zap className="size-3.5" aria-hidden /> New shift offer
            </span>
            <StatusBadge status={status} />
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{shift.role}</h2>
            <p className="text-sm text-muted-foreground">
              {place} · {formatDay(shift.startsAt)}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Fact label="Starts" value={formatTime(shift.startsAt)} sub={timeContext(timing, now).replace("Starts in ", "in ")} />
            <Fact label="Length" value={formatMinutes(shiftMinutes)} sub={`until ${formatTime(shift.endsAt)}`} />
            <Fact
              label="Spots"
              value={full ? "Full" : `${stats.openSlots} left`}
              sub={`of ${stats.capacity}`}
            />
          </div>
          {!full && stats.invited > stats.openSlots && (
            <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
              <Users className="size-4 shrink-0" aria-hidden />
              {stats.invited} people invited for {stats.openSlots}{" "}
              {stats.openSlots === 1 ? "spot" : "spots"}. First to accept gets it.
            </p>
          )}
          <Button
            size="lg"
            className="h-14 w-full rounded-full text-base font-semibold"
            disabled={act.isPending || !!acceptReason}
            title={acceptReason ?? undefined}
            onClick={() => act.mutate("accept")}
          >
            {busy("accept") ? "Accepting…" : full ? "Shift is full" : "Accept shift"}
          </Button>
          {secondary("decline", "Decline")}
          {reasons(acceptReason, refusal("decline"))}
        </div>
      );
      break;
    }

    case "accepted": {
      const checkInReason = refusal("check_in");
      panel = (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                {late && <AlertTriangle className="size-5 text-orange-600" aria-hidden />}
                {late ? "You’re running late" : "You’re booked"}
              </h2>
              <p className="text-sm text-muted-foreground" data-testid="check-in-hint">
                {late ? (
                  "The shift has started. Check in as soon as you arrive."
                ) : checkInNotYetOpen ? (
                  <>
                    Check-in opens in{" "}
                    <strong className="text-foreground">
                      {formatCountdown(checkInOpens.toISOString(), now)}
                    </strong>
                    , at {formatTime(checkInOpens.toISOString())}.
                  </>
                ) : (
                  (checkInReason ?? "Check in when you arrive on site.")
                )}
              </p>
            </div>
            <StatusBadge status={status} late={late} className="shrink-0" />
          </div>

          {/* Uber-style "head to" card */}
          <div className="flex items-center gap-3 rounded-2xl border p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <MapPin className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">Head to</p>
              <p className="truncate font-medium">{place}</p>
            </div>
            <a
              href={directionsUrl(shift.location)}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}
            >
              <Navigation /> Go
            </a>
          </div>

          <Button
            size="lg"
            className={cn(
              "h-14 w-full rounded-full text-base font-semibold",
              late && "bg-orange-600 text-white hover:bg-orange-600/90",
            )}
            disabled={act.isPending || !!checkInReason}
            title={checkInReason ?? undefined}
            onClick={() => act.mutate("check_in")}
          >
            <LogIn />
            {busy("check_in") ? "Checking in…" : "Check in"}
          </Button>
          {secondary("cancel", "Can’t make it")}
          {reasons(refusal("cancel"))}
        </div>
      );
      break;
    }

    case "checked_in": {
      const total = timing.endsAt.getTime() - timing.startsAt.getTime();
      const done = Math.min(1, Math.max(0, (now.getTime() - timing.startsAt.getTime()) / total));
      panel = (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
              <span className="size-1.5 animate-pulse rounded-full bg-white" /> On shift
            </span>
            <StatusBadge status={status} />
          </div>
          <div className="text-center">
            <p
              className="font-mono text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl"
              aria-label={`On site for ${formatElapsed(assignment!.checkedInAt!, now)}`}
              data-testid="on-shift-timer"
            >
              {clock(assignment!.checkedInAt!, now)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Checked in at {formatTime(assignment!.checkedInAt!)} · shift ends{" "}
              {formatTime(shift.endsAt)}
            </p>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-emerald-600 transition-[width] duration-1000"
              style={{ width: `${done * 100}%` }}
            />
          </div>
          <Button
            size="lg"
            className="h-14 w-full rounded-full text-base font-semibold"
            disabled={act.isPending || !!refusal("check_out")}
            title={refusal("check_out") ?? undefined}
            onClick={() => act.mutate("check_out")}
          >
            <LogOut />
            {busy("check_out") ? "Checking out…" : "Check out"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Remember to check out before you leave.
          </p>
        </div>
      );
      break;
    }

    case "checked_out": {
      const inAt = assignment!.checkedInAt!;
      const outAt = assignment!.checkedOutAt!;
      panel = (
        <div className="space-y-4">
          <div className="space-y-2 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-violet-600 text-white">
              <Check className="size-7" aria-hidden />
            </span>
            <h2 className="text-2xl font-semibold tracking-tight">Shift complete</h2>
            <p className="text-sm text-muted-foreground">Thanks for your work today, {firstName}.</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Fact label="In" value={formatTime(inAt)} />
            <Fact label="Out" value={formatTime(outAt)} />
            <Fact label="Worked" value={formatElapsed(inAt, new Date(outAt))} />
          </div>
          <div className="flex justify-center">
            <StatusBadge status={status} />
          </div>
        </div>
      );
      break;
    }

    case "declined":
    case "cancelled": {
      const byManager = status === "cancelled" && assignment?.cancelledBy === "manager";
      panel = (
        <div className="space-y-2 py-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">
              {status === "declined" ? "You declined" : byManager ? "Your spot was cancelled" : "You cancelled"}
            </h2>
            <StatusBadge status={status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {byManager
              ? "Your manager cancelled your spot on this shift."
              : "Your manager can invite you again if plans change."}
          </p>
        </div>
      );
      break;
    }
  }

  return (
    <div className="-mx-4 -mt-8 sm:mx-0 sm:mt-0">
      {/* Map backdrop with floating controls */}
      <div className="relative">
        <ShiftMap location={shift.location} className="h-56 sm:h-64 sm:rounded-3xl" />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
          <div className="min-w-0 rounded-2xl bg-background/90 px-3 py-2 shadow-sm backdrop-blur">
            <p className="text-xs text-muted-foreground">Hi {firstName} 👋</p>
            <h1 className="truncate text-sm font-semibold">{shift.title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <LiveIndicator status={streamStatus} />
            <Link
              href={`/worker/shifts/${shift.id}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "icon-sm" }),
                "rounded-full bg-background/90 shadow-sm backdrop-blur",
              )}
              aria-label="Switch worker"
              title="Switch worker"
            >
              <ArrowLeftRight />
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom sheet */}
      <div className="relative -mt-6 space-y-5 rounded-t-3xl bg-background px-4 pt-3 pb-8 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] sm:mt-4 sm:rounded-3xl sm:border sm:px-6 sm:pt-6 sm:shadow-none">
        <span className="mx-auto block h-1 w-10 rounded-full bg-foreground/15 sm:hidden" aria-hidden />

        <ConnectionBanner status={streamStatus} />

        <section aria-live="polite" data-testid="status-hero">
          {pending && ask ? (
            <div
              className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
              data-testid="confirm-action"
            >
              <p className="font-medium">{ask.prompt}</p>
              <Button
                size="lg"
                variant="destructive"
                className="h-12 w-full rounded-full text-base"
                disabled={act.isPending}
                onClick={() => {
                  confirm.reset();
                  act.mutate(pending);
                }}
              >
                {ask.yes}
              </Button>
              <Button
                size="lg"
                variant="ghost"
                className="h-12 w-full rounded-full text-base"
                onClick={confirm.reset}
              >
                Keep it
              </Button>
            </div>
          ) : (
            panel
          )}
        </section>

        {status && status !== "declined" && status !== "cancelled" && <Progress status={status} />}

        <p className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
          <Clock className="size-3.5" aria-hidden />
          {timeContext(timing, now)}
        </p>

        {/* Shift details */}
        <section aria-labelledby="details-heading" className="rounded-2xl border px-4">
          <h2 id="details-heading" className="pt-4 text-sm font-semibold">
            Shift details
          </h2>
          <dl className="divide-y">
            <Detail icon={<CalendarDays />} label="When">
              {formatDay(shift.startsAt)} · {formatTime(shift.startsAt)} – {formatTime(shift.endsAt)}
              <span className="text-muted-foreground"> · {formatMinutes(shiftMinutes)}</span>
            </Detail>
            <Detail icon={<MapPin />} label="Where">
              <span className="block">{shift.location}</span>
              <a
                href={directionsUrl(shift.location)}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
              >
                <Navigation className="size-3.5" aria-hidden /> Get directions
              </a>
            </Detail>
            <Detail icon={<BriefcaseBusiness />} label="Role">
              {shift.role}
            </Detail>
            <Detail icon={<Users />} label="Positions">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Spots filled={stats.filled} capacity={stats.capacity} />
                <span data-testid="positions-left">
                  {stats.openSlots > 0
                    ? `${stats.filled} of ${stats.capacity} positions filled · ${stats.openSlots} left`
                    : `All ${stats.capacity} positions are filled`}
                </span>
              </span>
            </Detail>
          </dl>
        </section>
      </div>
    </div>
  );
}
