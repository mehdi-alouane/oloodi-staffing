"use client";

import { ExternalLink, Search, UserPlus, Users, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ActivityFeed } from "@/components/shared/activity-feed";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { ShiftHeader } from "@/components/shared/shift-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { shiftApi } from "@/features/shifts/api-client";
import {
  useNow,
  useShiftMutation,
  useShiftSnapshot,
  useShiftStream,
} from "@/features/shifts/hooks";
import {
  formatRelative,
  isLate,
  whyNot,
  type AssignmentStatus,
  type RosterEntry,
  type ShiftEventDTO,
  type ShiftSnapshot,
} from "@oloodi/shared";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import { StatsGrid, type RosterFilter } from "./stats-grid";

const ROSTER_ORDER: (AssignmentStatus | null)[] = [
  "checked_in",
  "accepted",
  "invited",
  "checked_out",
  "declined",
  "cancelled",
  null,
];

const HIGHLIGHT_MS = 2_500;

const FILTER_LABEL: Record<RosterFilter, string> = {
  filled: "Booked",
  invited: "Awaiting reply",
  on_site: "On site",
  late: "Late",
  dropped: "Declined or cancelled",
};

function matchesFilter(
  filter: RosterFilter,
  status: AssignmentStatus | null,
  late: boolean,
): boolean {
  switch (filter) {
    case "filled":
      return status === "accepted" || status === "checked_in" || status === "checked_out";
    case "invited":
      return status === "invited";
    case "on_site":
      return status === "checked_in";
    case "late":
      return late;
    case "dropped":
      return status === "declined" || status === "cancelled";
  }
}

function lastActivity(entry: RosterEntry): string | null {
  const a = entry.assignment;
  if (!a) return null;
  return a.checkedOutAt ?? a.checkedInAt ?? a.cancelledAt ?? a.respondedAt ?? a.invitedAt;
}

export function ManagerDashboard({ initialSnapshot }: { initialSnapshot: ShiftSnapshot }) {
  const { data } = useShiftSnapshot(initialSnapshot);
  const { shift, stats, roster, recentEvents } = data;
  const now = useNow(initialSnapshot.serverTime);
  const timing = useMemo(
    () => ({ startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt) }),
    [shift.startsAt, shift.endsAt],
  );

  // Briefly highlight rows and feed entries that changed live.
  const [flash, setFlash] = useState<{ workers: Set<string>; events: Set<number> }>({
    workers: new Set(),
    events: new Set(),
  });
  const onEvent = useCallback((event: ShiftEventDTO) => {
    const workerId = event.payload.workerId;
    setFlash((f) => ({
      workers: workerId ? new Set(f.workers).add(workerId) : f.workers,
      events: new Set(f.events).add(event.id),
    }));
    setTimeout(() => {
      setFlash((f) => {
        const workers = new Set(f.workers);
        const events = new Set(f.events);
        if (workerId) workers.delete(workerId);
        events.delete(event.id);
        return { workers, events };
      });
    }, HIGHLIGHT_MS);
  }, []);
  const streamStatus = useShiftStream(shift.id, onEvent);

  const invite = useShiftMutation(
    shift.id,
    (entry: RosterEntry) => shiftApi.invite(shift.id, entry.worker.id),
    (entry) => `Invitation sent to ${entry.worker.name}.`,
  );
  const cancel = useShiftMutation(
    shift.id,
    (entry: RosterEntry) =>
      shiftApi.transition(shift.id, entry.assignment!.id, "cancel", { actor: "manager" }),
    (entry) => `${entry.worker.name} was removed from the shift.`,
  );

  const inviteAll = useShiftMutation(
    shift.id,
    () => shiftApi.inviteAll(shift.id),
    (_vars, { invited }) =>
      invited.length === 1
        ? "Invitation sent to 1 worker."
        : `Invitations sent to ${invited.length} workers.`,
  );
  const uninvitedCount = roster.filter((r) => !r.assignment).length;
  // Same rule the API applies (e.g. no invitations once the shift has ended).
  const inviteAllRefusal = whyNot("invite", { shift: timing, status: null, actor: "manager", now });

  const [filter, setFilter] = useState<RosterFilter | null>(null);
  const [query, setQuery] = useState("");
  const confirmRemove = useConfirm<string>();

  const sortedRoster = useMemo(
    () =>
      [...roster].sort(
        (a, b) =>
          ROSTER_ORDER.indexOf(a.assignment?.status ?? null) -
          ROSTER_ORDER.indexOf(b.assignment?.status ?? null),
      ),
    [roster],
  );

  const visibleRoster = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedRoster.filter((entry) => {
      const status = entry.assignment?.status ?? null;
      if (filter && !matchesFilter(filter, status, !!status && isLate(timing, status, now))) {
        return false;
      }
      if (!q) return true;
      return (
        entry.worker.name.toLowerCase().includes(q) || entry.worker.email.toLowerCase().includes(q)
      );
    });
  }, [sortedRoster, filter, query, timing, now]);

  const pendingWorkerId =
    (invite.isPending && invite.variables?.worker.id) ||
    (cancel.isPending && cancel.variables?.worker.id) ||
    null;

  return (
    <div className="space-y-8">
      <ShiftHeader
        shift={shift}
        eyebrow="Manager dashboard"
        aside={<LiveIndicator status={streamStatus} />}
      />

      <ConnectionBanner status={streamStatus} />

      <StatsGrid stats={stats} filter={filter} onFilter={setFilter} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle>Workers</CardTitle>
            <CardAction>
              <Button
                size="sm"
                variant="outline"
                data-testid="invite-all"
                disabled={uninvitedCount === 0 || !!inviteAllRefusal || inviteAll.isPending}
                title={
                  inviteAllRefusal?.message ??
                  (uninvitedCount === 0
                    ? "Everyone has been invited. Re-invite people individually."
                    : "Invite every worker who hasn’t been invited yet")
                }
                onClick={() => inviteAll.mutate(undefined)}
              >
                <Users />
                {inviteAll.isPending
                  ? "Inviting…"
                  : uninvitedCount > 0
                    ? `Invite all (${uninvitedCount})`
                    : "Invite all"}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3 px-0 sm:px-0">
            <div className="flex flex-wrap items-center gap-2 px-4">
              <div className="relative min-w-48 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search workers by name or email"
                  aria-label="Search workers"
                  className="pl-8"
                  data-testid="roster-search"
                />
              </div>
              {filter && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setFilter(null)}
                  data-testid="clear-filter"
                >
                  {FILTER_LABEL[filter]}
                  <X />
                </Button>
              )}
            </div>
            <Table data-testid="roster">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Worker</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Updated</TableHead>
                  <TableHead className="pr-4 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRoster.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                      No workers match.{" "}
                      <button
                        type="button"
                        className="underline underline-offset-4 hover:text-foreground"
                        onClick={() => {
                          setFilter(null);
                          setQuery("");
                        }}
                      >
                        Show everyone
                      </button>
                    </TableCell>
                  </TableRow>
                )}
                {visibleRoster.map((entry) => {
                  const status = entry.assignment?.status ?? null;
                  const updated = lastActivity(entry);
                  const inviteRefusal = whyNot("invite", {
                    shift: timing,
                    status,
                    actor: "manager",
                    now,
                  });
                  const canCancel =
                    !whyNot("cancel", { shift: timing, status, actor: "manager", now });
                  const busy = pendingWorkerId === entry.worker.id;
                  const full = stats.openSlots === 0;

                  return (
                    <TableRow
                      key={entry.worker.id}
                      data-testid={`roster-row-${entry.worker.id}`}
                      className={cn(
                        "transition-colors duration-1000",
                        flash.workers.has(entry.worker.id) && "bg-amber-100/70 dark:bg-amber-500/15",
                      )}
                    >
                      <TableCell className="pl-4">
                        <div className="font-medium">{entry.worker.name}</div>
                        <div className="text-xs text-muted-foreground">{entry.worker.email}</div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={status} late={!!status && isLate(timing, status, now)} />
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground tabular-nums md:table-cell">
                        {updated ? formatRelative(updated, now) : "—"}
                      </TableCell>
                      <TableCell className="pr-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {!inviteRefusal && (
                            <Button
                              size="sm"
                              variant={full ? "outline" : "default"}
                              disabled={busy}
                              onClick={() => invite.mutate(entry)}
                              title={full ? "All positions are filled; they can accept only if a spot opens." : undefined}
                            >
                              <UserPlus />
                              {status ? "Re-invite" : "Invite"}
                            </Button>
                          )}
                          {canCancel &&
                            (confirmRemove.pending === entry.worker.id ? (
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={busy}
                                onClick={() => {
                                  confirmRemove.reset();
                                  cancel.mutate(entry);
                                }}
                              >
                                <X />
                                {status === "invited" ? "Confirm withdraw" : "Confirm remove"}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                title="Click again to confirm"
                                onClick={() => confirmRemove.request(entry.worker.id)}
                              >
                                <X />
                                {status === "invited" ? "Withdraw" : "Remove"}
                              </Button>
                            ))}
                          <Link
                            href={`/worker/shifts/${shift.id}?worker=${entry.worker.id}`}
                            target="_blank"
                            aria-label={`Open ${entry.worker.name}'s worker view`}
                            title="Open worker view"
                            className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
                          >
                            <ExternalLink />
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityFeed events={recentEvents} now={now} highlightIds={flash.events} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
