"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

type Tone = "muted" | "amber" | "sky" | "emerald" | "violet" | "rose" | "orange";

const TONE: Record<Tone, string> = {
  muted: "border-border bg-card",
  amber: "border-amber-300/70 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10",
  sky: "border-sky-300/70 bg-sky-50 dark:border-sky-500/30 dark:bg-sky-500/10",
  emerald: "border-emerald-300/70 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10",
  violet: "border-violet-300/70 bg-violet-50 dark:border-violet-500/30 dark:bg-violet-500/10",
  rose: "border-rose-300/70 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10",
  orange: "border-orange-400/70 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10",
};

const STATUS_TONE: Record<AssignmentStatus, Tone> = {
  invited: "amber",
  accepted: "sky",
  checked_in: "emerald",
  checked_out: "violet",
  declined: "muted",
  cancelled: "rose",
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
                "block h-1.5 rounded-full bg-foreground/10",
                (done || active) && "bg-foreground/70",
                active && "animate-pulse",
              )}
            />
            <span
              className={cn(
                "flex items-center gap-1 text-xs",
                done || active ? "font-medium text-foreground" : "text-muted-foreground",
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
  // One dot per spot reads well for small crews; use a bar for big ones.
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
            i < filled ? "bg-foreground/70" : "border border-foreground/30",
          )}
        />
      ))}
    </span>
  );
}

function Detail({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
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
  const now = useNow(initialSnapshot.serverTime);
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
  const checkInReason = refusal("check_in");
  const firstName = entry.worker.name.split(" ")[0];

  const actionButton = (
    action: AssignmentTransition,
    label: string,
    opts: { variant?: "default" | "outline" | "ghost"; icon?: React.ReactNode } = {},
  ) => {
    const reason = refusal(action);
    return (
      <Button
        size="lg"
        variant={opts.variant ?? "default"}
        className="h-12 flex-1 text-base"
        disabled={act.isPending || !!reason}
        title={reason ?? undefined}
        onClick={() => (CONFIRM[action] ? confirm.request(action) : act.mutate(action))}
      >
        {opts.icon}
        {act.isPending && act.variables === action ? "Working…" : label}
      </Button>
    );
  };

  /** Phones have no hover, so explain disabled buttons in plain text. */
  const reasons = (...list: (string | null)[]) => {
    const unique = [...new Set(list.filter((r): r is string => !!r))];
    if (unique.length === 0) return null;
    return (
      <ul className="space-y-1 text-xs text-muted-foreground" data-testid="action-reasons">
        {unique.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    );
  };

  // ----- Hero: what's going on, and what to do next -----
  let tone: Tone = status ? STATUS_TONE[status] : "muted";
  let headline: string;
  let detail: React.ReactNode;

  switch (status) {
    case null:
      headline = "Not invited yet";
      detail = "You haven’t been invited to this shift. This page updates as soon as you are.";
      break;
    case "invited":
      headline = "You’re invited";
      detail = (
        <>
          Work as <strong>{shift.role}</strong>. Spots are confirmed first come, first served.
        </>
      );
      break;
    case "accepted":
      if (late) {
        tone = "orange";
        headline = "You’re running late";
        detail = "The shift has started. Check in as soon as you arrive on site.";
      } else {
        headline = "You’re booked";
        detail = checkInNotYetOpen ? (
          <span data-testid="check-in-hint">
            Check-in opens in <strong>{formatCountdown(checkInOpens.toISOString(), now)}</strong>,
            at {formatTime(checkInOpens.toISOString())}.
          </span>
        ) : checkInReason ? (
          checkInReason
        ) : (
          <span data-testid="check-in-hint">Check in when you arrive on site.</span>
        );
      }
      break;
    case "checked_in":
      headline = "You’re on site";
      detail = assignment?.checkedInAt && (
        <>
          Checked in at {formatTime(assignment.checkedInAt)} · on site for{" "}
          <strong className="tabular-nums">{formatElapsed(assignment.checkedInAt, now)}</strong>.
          Check out before you leave.
        </>
      );
      break;
    case "checked_out":
      headline = "Shift complete";
      detail = assignment?.checkedInAt && assignment.checkedOutAt && (
        <>
          {formatTime(assignment.checkedInAt)} – {formatTime(assignment.checkedOutAt)} ·{" "}
          <strong>{formatElapsed(assignment.checkedInAt, new Date(assignment.checkedOutAt))}</strong>{" "}
          worked. Thanks!
        </>
      );
      break;
    case "declined":
      headline = "You declined";
      detail = "Your manager can invite you again if plans change.";
      break;
    case "cancelled":
      headline = assignment?.cancelledBy === "manager" ? "Your spot was cancelled" : "You cancelled";
      detail =
        assignment?.cancelledBy === "manager"
          ? "Your manager cancelled your spot on this shift."
          : "You cancelled this shift. Your manager can invite you again.";
      break;
  }

  // ----- Actions for the current state -----
  let buttons: React.ReactNode = null;
  let notes: React.ReactNode = null;
  if (status === "invited") {
    buttons = (
      <>
        {actionButton("accept", stats.openSlots > 0 ? "Accept shift" : "Shift is full", {
          icon: <CheckCircle2 />,
        })}
        {actionButton("decline", "Decline", { variant: "outline" })}
      </>
    );
    notes = reasons(refusal("accept"), refusal("decline"));
  } else if (status === "accepted") {
    buttons = (
      <>
        {actionButton("check_in", "Check in", { icon: <LogIn /> })}
        {actionButton("cancel", "Can’t make it", { variant: "outline" })}
      </>
    );
    notes = reasons(refusal("cancel"));
  } else if (status === "checked_in") {
    buttons = actionButton("check_out", "Check out", { icon: <LogOut /> });
  }

  const pending = confirm.pending;
  const ask = pending ? CONFIRM[pending] : undefined;

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shift.location)}`;
  const shiftMinutes = Math.round((timing.endsAt.getTime() - timing.startsAt.getTime()) / 60_000);

  return (
    <div className="space-y-5">
      {/* Who and where */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Hi {firstName} 👋</p>
          <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{shift.title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <LiveIndicator status={streamStatus} />
          <Link
            href={`/worker/shifts/${shift.id}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            aria-label="Switch worker"
            title="Switch worker"
          >
            <ArrowLeftRight />
            <span className="hidden sm:inline">Switch</span>
          </Link>
        </div>
      </header>

      <ConnectionBanner status={streamStatus} />

      {/* Status hero */}
      <section
        className={cn("space-y-4 rounded-2xl border p-5 transition-colors", TONE[tone])}
        aria-live="polite"
        data-testid="status-hero"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              {tone === "orange" && <AlertTriangle className="size-5 text-orange-600" aria-hidden />}
              {headline}
            </h2>
            <p className="text-sm text-foreground/80">{detail}</p>
          </div>
          {status && <StatusBadge status={status} late={late} className="shrink-0" />}
        </div>

        {status && <Progress status={status} />}

        <p className="inline-flex items-center gap-1.5 rounded-full bg-background/70 px-2.5 py-1 text-xs font-medium ring-1 ring-foreground/10">
          <Clock className="size-3.5" aria-hidden />
          {timeContext(timing, now)}
        </p>
      </section>

      {/* Actions: stay within thumb reach on phones */}
      {buttons && (
        <section
          className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
          aria-label="Actions"
        >
          {pending && ask ? (
            <div
              className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3"
              data-testid="confirm-action"
            >
              <p className="text-sm">{ask.prompt}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  size="lg"
                  variant="destructive"
                  className="h-12 flex-1 text-base"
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
                  variant="outline"
                  className="h-12 flex-1 text-base"
                  onClick={confirm.reset}
                >
                  Keep it
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">{buttons}</div>
          )}
          {notes}
        </section>
      )}

      {/* Shift details */}
      <Card>
        <CardHeader>
          <CardTitle>Shift details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="divide-y">
            <Detail icon={<CalendarDays />} label="When">
              {formatDay(shift.startsAt)} · {formatTime(shift.startsAt)} – {formatTime(shift.endsAt)}
              <span className="text-muted-foreground"> · {formatMinutes(shiftMinutes)}</span>
            </Detail>
            <Detail icon={<MapPin />} label="Where">
              <span className="block">{shift.location}</span>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
              >
                <Navigation className="size-3.5" aria-hidden /> Get directions
              </a>
            </Detail>
            <Detail icon={<BriefcaseBusiness />} label="Role">
              {shift.role}
            </Detail>
            <Detail icon={<CheckCircle2 />} label="Positions">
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
        </CardContent>
      </Card>
    </div>
  );
}
