"use client";

import { ArrowLeftRight, CheckCircle2, LogIn, LogOut } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { ShiftHeader } from "@/components/shared/shift-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  checkInOpensAt,
  formatTime,
  isLate,
  whyNot,
  type AssignmentTransition,
  type ShiftEventDTO,
  type ShiftSnapshot,
} from "@oloodi/shared";
import { shiftApi } from "@/features/shifts/api-client";
import { useNow, useShiftMutation, useShiftSnapshot, useShiftStream } from "@/features/shifts/hooks";

const SUCCESS: Record<AssignmentTransition, string> = {
  accept: "You’re booked on this shift.",
  decline: "Invitation declined.",
  cancel: "You’ve been removed from this shift.",
  check_in: "Checked in. Have a good shift!",
  check_out: "Checked out. Thanks for your work today.",
};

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

  const refusal = (action: AssignmentTransition) =>
    whyNot(action, { shift: timing, status, actor: "worker", now })?.message ?? null;

  if (!entry) {
    return <p className="text-muted-foreground">This worker does not exist.</p>;
  }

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
        className="h-11 flex-1 text-base"
        disabled={act.isPending || !!reason}
        title={reason ?? undefined}
        onClick={() => act.mutate(action)}
      >
        {opts.icon}
        {label}
      </Button>
    );
  };

  const checkInReason = refusal("check_in");

  return (
    <div className="space-y-6">
      <ShiftHeader
        shift={shift}
        eyebrow={`Signed in as ${entry.worker.name}`}
        aside={
          <>
            <LiveIndicator status={streamStatus} />
            <Link
              href={`/worker/shifts/${shift.id}`}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <ArrowLeftRight /> Switch
            </Link>
          </>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Your status</CardTitle>
            <StatusBadge status={status} late={!!status && isLate(timing, status, now)} />
          </div>
          <CardDescription data-testid="positions-left">
            {stats.openSlots > 0
              ? `${stats.filled} of ${stats.capacity} positions filled · ${stats.openSlots} left`
              : `All ${stats.capacity} positions are filled`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === null && (
            <p className="text-sm text-muted-foreground">
              You haven’t been invited to this shift. This page updates as soon as you are.
            </p>
          )}

          {status === "invited" && (
            <>
              <p className="text-sm">
                You’re invited to work as <strong>{shift.role}</strong>. Spots are confirmed first
                come, first served.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                {actionButton("accept", stats.openSlots > 0 ? "Accept shift" : "Shift is full", {
                  icon: <CheckCircle2 />,
                })}
                {actionButton("decline", "Decline", { variant: "outline" })}
              </div>
            </>
          )}

          {status === "accepted" && (
            <>
              <p className="text-sm">
                You’re confirmed.{" "}
                {checkInReason
                  ? `Check-in opens at ${formatTime(checkInOpensAt(timing).toISOString())}.`
                  : "Check in when you arrive on site."}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                {actionButton("check_in", "Check in", { icon: <LogIn /> })}
                {actionButton("cancel", "Can’t make it", { variant: "outline" })}
              </div>
              {refusal("cancel") && (
                <p className="text-xs text-muted-foreground">{refusal("cancel")}</p>
              )}
            </>
          )}

          {status === "checked_in" && assignment?.checkedInAt && (
            <>
              <p className="text-sm">
                Checked in at <strong>{formatTime(assignment.checkedInAt)}</strong>. Remember to
                check out before you leave.
              </p>
              <div className="flex">{actionButton("check_out", "Check out", { icon: <LogOut /> })}</div>
            </>
          )}

          {status === "checked_out" && assignment?.checkedInAt && assignment.checkedOutAt && (
            <p className="text-sm">
              Shift complete: {formatTime(assignment.checkedInAt)} –{" "}
              {formatTime(assignment.checkedOutAt)}. Thanks!
            </p>
          )}

          {status === "declined" && (
            <p className="text-sm text-muted-foreground">
              You declined this shift. Your manager can invite you again if plans change.
            </p>
          )}

          {status === "cancelled" && (
            <p className="text-sm text-muted-foreground">
              {assignment?.cancelledBy === "manager"
                ? "Your manager cancelled your spot on this shift."
                : "You cancelled this shift."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
