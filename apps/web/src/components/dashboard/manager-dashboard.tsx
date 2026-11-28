"use client";

import {
  AlertTriangle,
  BriefcaseBusiness,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  UserPlus,
  UserX,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { Fragment, useCallback, useMemo, useState } from "react";
import { ActivityFeed } from "@/components/shared/activity-feed";
import { Avatar, AvatarStack } from "@/components/shared/avatar";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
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
  formatCountdown,
  formatMinutes,
  formatRelative,
  formatShiftRange,
  formatTime,
  isLate,
  whyNot,
  workedTime,
  type AssignmentStatus,
  type RosterEntry,
  type ShiftTiming,
  type ShiftEventDTO,
  type ShiftSnapshot,
} from "@oloodi/shared";
import { cn } from "@/lib/utils";
import { StatsGrid, type RosterFilter } from "./stats-grid";

const ROSTER_ORDER: (AssignmentStatus | null)[] = [
  "checked_in",
  "accepted",
  "checked_out",
  "invited",
  "declined",
  "cancelled",
  null,
];

/** Roster sections, in ROSTER_ORDER: who is working, who still has to answer, everyone else. */
const GROUPS: { key: string; title: string; statuses: (AssignmentStatus | null)[] }[] = [
  { key: "booked", title: "On this shift", statuses: ["checked_in", "accepted", "checked_out"] },
  { key: "pending", title: "Awaiting reply", statuses: ["invited"] },
  { key: "out", title: "Not on this shift", statuses: ["declined", "cancelled", null] },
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

/** Presence dot on a worker's avatar. */
const DOT: Partial<Record<AssignmentStatus, string>> = {
  checked_in: "bg-emerald-500",
  accepted: "bg-sky-500",
  invited: "bg-amber-400",
};

function timeContext(timing: ShiftTiming, now: Date): string {
  if (now < timing.startsAt) return `Starts in ${formatCountdown(timing.startsAt.toISOString(), now)}`;
  if (now < timing.endsAt) return `Live now · ends in ${formatCountdown(timing.endsAt.toISOString(), now)}`;
  return "Ended";
}

/** Hours worked, from clock-in to clock-out; ticks while the worker is still on site. */
function Worked({ entry, now }: { entry: RosterEntry; now: Date }) {
  const a = entry.assignment;
  const worked = a ? workedTime(a, now) : null;
  if (!a || !worked) return <span className="text-muted-foreground">—</span>;
  const range = `${formatTime(a.checkedInAt!)} – ${a.checkedOutAt ? formatTime(a.checkedOutAt) : "now"}`;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums" title={range} data-testid="worked">
      {worked.running && (
        <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-label="Still on site" />
      )}
      {formatMinutes(worked.minutes)}
    </span>
  );
}

function ContactButtons({ entry, compact }: { entry: RosterEntry; compact?: boolean }) {
  const { phone, name } = entry.worker;
  if (!phone) return null;
  const tel = phone.replace(/[^+\d]/g, "");
  const size = compact ? "icon-sm" : "sm";
  return (
    <>
      <a
        href={`tel:${tel}`}
        aria-label={`Call ${name}`}
        title={`Call ${phone}`}
        className={buttonVariants({ size, variant: "outline" })}
      >
        <Phone />
        {!compact && "Call"}
      </a>
      <a
        href={`sms:${tel}`}
        aria-label={`Text ${name}`}
        title={`Text ${phone}`}
        className={buttonVariants({ size, variant: "outline" })}
      >
        <MessageSquare />
        {!compact && "Text"}
      </a>
    </>
  );
}

function lastActivity(entry: RosterEntry): string | null {
  const a = entry.assignment;
  if (!a) return null;
  return a.checkedOutAt ?? a.checkedInAt ?? a.cancelledAt ?? a.respondedAt ?? a.invitedAt;
}

function GroupHeading({ title, count, bare }: { title: string; count: number; bare?: boolean }) {
  return (
    <h3
      className={cn(
        "flex items-center gap-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase",
        !bare && "bg-muted/40 px-4 py-1.5",
      )}
    >
      {title}
      <span className="rounded-full bg-background px-1.5 py-px text-[10px] tabular-nums ring-1 ring-border">
        {count}
      </span>
    </h3>
  );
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
  // Worker the remove/withdraw dialog is about; kept while it animates closed.
  const [removing, setRemoving] = useState<{ entry: RosterEntry; open: boolean } | null>(null);
  const removingInvite = removing?.entry.assignment?.status === "invited";

  const sortedRoster = useMemo(() => {
    const late = (r: RosterEntry) => (r.assignment && isLate(timing, r.assignment.status, now) ? 0 : 1);
    return [...roster].sort(
      (a, b) =>
        ROSTER_ORDER.indexOf(a.assignment?.status ?? null) -
          ROSTER_ORDER.indexOf(b.assignment?.status ?? null) ||
        late(a) - late(b) ||
        a.worker.name.localeCompare(b.worker.name),
    );
  }, [roster, timing, now]);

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

  const groupedRoster = GROUPS.map((g) => ({
    ...g,
    entries: visibleRoster.filter((r) => g.statuses.includes(r.assignment?.status ?? null)),
  })).filter((g) => g.entries.length > 0);

  const pendingWorkerId =
    (invite.isPending && invite.variables?.worker.id) ||
    (cancel.isPending && cancel.variables?.worker.id) ||
    null;

  const lateWorkers = roster.filter(
    (r) => r.assignment && isLate(timing, r.assignment.status, now),
  );
  const onSite = roster.filter((r) => r.assignment?.status === "checked_in").map((r) => r.worker);
  const lateBy = formatMinutes(
    Math.max(0, Math.floor((now.getTime() - timing.startsAt.getTime()) / 60_000)),
  );

  const workedTimes = roster
    .map((r) => (r.assignment ? workedTime(r.assignment, now) : null))
    .filter((w) => w !== null);
  const totalWorked = workedTimes.reduce((sum, w) => sum + w.minutes, 0);
  const totalLabel =
    workedTimes.length === 0
      ? null
      : `${formatMinutes(totalWorked)} worked · ${workedTimes.length} ${workedTimes.length === 1 ? "worker" : "workers"}`;

  /** Per-worker actions, shared by the desktop table and the mobile cards. */
  const actionsFor = (entry: RosterEntry) => {
    const status = entry.assignment?.status ?? null;
    const inviteRefusal = whyNot("invite", { shift: timing, status, actor: "manager", now });
    const canCancel = !whyNot("cancel", { shift: timing, status, actor: "manager", now });
    const busy = pendingWorkerId === entry.worker.id;
    const full = stats.openSlots === 0;
    const booked = status === "accepted" || status === "checked_in";
    return (
      <>
        {booked && <ContactButtons entry={entry} compact />}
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
        {canCancel && (
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            disabled={busy}
            onClick={() => setRemoving({ entry, open: true })}
          >
            <X />
            {status === "invited" ? "Withdraw" : "Remove"}
          </Button>
        )}
        <Link
          href={`/worker/shifts/${shift.id}?worker=${entry.worker.id}`}
          target="_blank"
          aria-label={`Open ${entry.worker.name}'s worker view`}
          title="Open worker view"
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
        >
          <ExternalLink />
        </Link>
      </>
    );
  };

  const flashClass = (workerId: string) =>
    flash.workers.has(workerId) && "bg-amber-100/70 dark:bg-amber-500/15";

  return (
    <div className="space-y-6">
      {/* Dispatch header */}
      <header className="flex flex-col gap-4 rounded-3xl bg-primary p-5 text-primary-foreground sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tracking-wider uppercase opacity-70">
              Manager dashboard
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-foreground/10 px-2.5 py-0.5 text-xs font-medium">
              <Clock className="size-3.5" aria-hidden />
              {timeContext(timing, now)}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{shift.title}</h1>
          <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm opacity-80">
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">When</dt>
              <Clock className="size-4" aria-hidden />
              <dd>{formatShiftRange(shift.startsAt, shift.endsAt)}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Where</dt>
              <MapPin className="size-4" aria-hidden />
              <dd>{shift.location}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Role</dt>
              <BriefcaseBusiness className="size-4" aria-hidden />
              <dd>
                {shift.role} · {shift.capacity} positions
              </dd>
            </div>
          </dl>
        </div>
        <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
          <LiveIndicator status={streamStatus} />
          {totalLabel && (
            <span
              className="rounded-full bg-primary-foreground/10 px-2.5 py-0.5 text-xs font-medium tabular-nums"
              data-testid="total-worked"
            >
              {totalLabel}
            </span>
          )}
          {onSite.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <AvatarStack people={onSite} label="On site now" />
              <span className="opacity-80">{onSite.length} on site</span>
            </div>
          )}
        </div>
      </header>

      <ConnectionBanner status={streamStatus} />

      <ConfirmDialog
        open={!!removing?.open}
        onOpenChange={(open) => !open && setRemoving((r) => r && { ...r, open: false })}
        icon={<UserX />}
        title={
          removing &&
          (removingInvite
            ? `Withdraw ${removing.entry.worker.name}’s invitation?`
            : `Remove ${removing.entry.worker.name} from this shift?`)
        }
        description={
          removingInvite
            ? "They won’t be able to accept it anymore. You can invite them again later."
            : "Their spot opens up for someone else. You can invite them again later."
        }
        confirmLabel={removingInvite ? "Withdraw invitation" : "Remove from shift"}
        cancelLabel="Keep"
        onConfirm={() => removing && cancel.mutate(removing.entry)}
      />

      {/* Needs attention: late workers, with one-tap contact */}
      {lateWorkers.length > 0 && (
        <section
          className="rounded-2xl border border-orange-300 bg-orange-50 p-4 dark:border-orange-500/40 dark:bg-orange-500/10"
          aria-labelledby="late-heading"
          data-testid="late-alert"
        >
          <h2 id="late-heading" className="flex items-center gap-2 font-semibold text-orange-950 dark:text-orange-100">
            <AlertTriangle className="size-4" aria-hidden />
            {lateWorkers.length === 1
              ? "1 worker hasn’t checked in"
              : `${lateWorkers.length} workers haven’t checked in`}
            <span className="font-normal opacity-70">· shift started {lateBy} ago</span>
          </h2>
          <ul className="mt-3 divide-y divide-orange-200 dark:divide-orange-500/20">
            {lateWorkers.map((r) => (
              <li key={r.worker.id} className="flex flex-wrap items-center gap-3 py-2">
                <Avatar id={r.worker.id} name={r.worker.name} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.worker.name}</span>
                <div className="flex gap-1.5">
                  <ContactButtons entry={r} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <StatsGrid stats={stats} filter={filter} onFilter={setFilter} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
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
                    : `Invite every worker who hasn’t been invited yet (${stats.openSlots} open ${stats.openSlots === 1 ? "spot" : "spots"})`)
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
                  className="h-9 rounded-full pl-8"
                  data-testid="roster-search"
                />
              </div>
              {filter && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => setFilter(null)}
                  data-testid="clear-filter"
                >
                  {FILTER_LABEL[filter]}
                  <X />
                </Button>
              )}
            </div>

            {visibleRoster.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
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
              </p>
            )}

            {/* Phones: one card per worker */}
            <div className="md:hidden">
              {groupedRoster.map((g) => (
                <section key={g.key} aria-label={g.title}>
                  <GroupHeading title={g.title} count={g.entries.length} />
                  <ul className="divide-y">
                    {g.entries.map((entry) => {
                      const status = entry.assignment?.status ?? null;
                      const updated = lastActivity(entry);
                      return (
                        <li
                          key={entry.worker.id}
                          data-testid={`roster-card-${entry.worker.id}`}
                          className={cn("space-y-3 px-4 py-3 transition-colors duration-1000", flashClass(entry.worker.id))}
                        >
                          <div className="flex items-center gap-3">
                            <Avatar id={entry.worker.id} name={entry.worker.name} dot={status ? DOT[status] : undefined} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{entry.worker.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {updated ? formatRelative(updated, now) : "Not invited"}
                                {entry.assignment?.checkedInAt && (
                                  <>
                                    {" · "}
                                    <span className="text-foreground">
                                      <Worked entry={entry} now={now} />
                                    </span>{" "}
                                    worked
                                  </>
                                )}
                              </p>
                            </div>
                            <StatusBadge status={status} late={!!status && isLate(timing, status, now)} />
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">{actionsFor(entry)}</div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>

            {totalLabel && (
              <p className="px-4 text-right text-xs text-muted-foreground md:hidden">
                Total: <span className="font-medium text-foreground">{totalLabel}</span>
              </p>
            )}

            {/* Larger screens: table */}
            {visibleRoster.length > 0 && (
              <Table data-testid="roster" className="hidden md:table">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Worker</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Worked</TableHead>
                    <TableHead className="hidden lg:table-cell">Updated</TableHead>
                    <TableHead className="pr-4 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupedRoster.map((g) => (
                    <Fragment key={g.key}>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableCell colSpan={5} className="py-1.5 pl-4">
                          <GroupHeading title={g.title} count={g.entries.length} bare />
                        </TableCell>
                      </TableRow>
                      {g.entries.map((entry) => {
                        const status = entry.assignment?.status ?? null;
                        const updated = lastActivity(entry);
                        return (
                          <TableRow
                            key={entry.worker.id}
                            data-testid={`roster-row-${entry.worker.id}`}
                            className={cn("transition-colors duration-1000", flashClass(entry.worker.id))}
                          >
                            <TableCell className="pl-4">
                              <div className="flex items-center gap-3">
                                <Avatar
                                  id={entry.worker.id}
                                  name={entry.worker.name}
                                  dot={status ? DOT[status] : undefined}
                                />
                                <div className="min-w-0">
                                  <div className="font-medium">{entry.worker.name}</div>
                                  <div className="text-xs text-muted-foreground">{entry.worker.email}</div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={status} late={!!status && isLate(timing, status, now)} />
                            </TableCell>
                            <TableCell className="text-sm">
                              <Worked entry={entry} now={now} />
                            </TableCell>
                            <TableCell className="hidden text-sm text-muted-foreground tabular-nums lg:table-cell">
                              {updated ? formatRelative(updated, now) : "—"}
                            </TableCell>
                            <TableCell className="pr-4">
                              <div className="flex items-center justify-end gap-1.5">{actionsFor(entry)}</div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </Fragment>
                  ))}
                </TableBody>
                {totalLabel && (
                  <TableFooter>
                    <TableRow>
                      <TableCell className="pl-4 font-medium" colSpan={2}>
                        Total worked
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums" colSpan={3}>
                        {formatMinutes(totalWorked)}
                        <span className="ml-2 font-normal text-muted-foreground">
                          across {workedTimes.length} {workedTimes.length === 1 ? "worker" : "workers"}
                        </span>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:sticky lg:top-6">
          <CardHeader>
            <CardTitle>Live activity</CardTitle>
            <CardAction>
              <span className="text-xs text-muted-foreground tabular-nums">{recentEvents.length} events</span>
            </CardAction>
          </CardHeader>
          <CardContent className="max-h-[min(70vh,640px)] overflow-y-auto overscroll-contain">
            <ActivityFeed events={recentEvents} now={now} highlightIds={flash.events} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
