"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useNow, useShiftSnapshot, useShiftStream } from "@/features/shifts/hooks";
import { cn } from "@/lib/utils";
import {
  formatRelative,
  formatTime,
  isLate,
  type AssignmentStatus,
  type RosterEntry,
  type ShiftSnapshot,
  type ShiftTiming,
} from "@oloodi/shared";

/** Show a search box once the list is too long to scan at a glance. */
const SEARCH_THRESHOLD = 8;

type GroupKey = "pending" | "booked" | "out";

/** Grouped by what the worker has to do next: answer first, then working, then everyone else. */
const GROUPS: { key: GroupKey; title: string; statuses: (AssignmentStatus | null)[] }[] = [
  { key: "pending", title: "Waiting on a reply", statuses: ["invited"] },
  { key: "booked", title: "On this shift", statuses: ["checked_in", "accepted", "checked_out"] },
  { key: "out", title: "Not on this shift", statuses: [null, "declined", "cancelled"] },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** One line of context under the name, so the list says more than the badge does. */
function context(entry: RosterEntry, timing: ShiftTiming, now: Date): string {
  const a = entry.assignment;
  if (!a) return "No invitation yet";
  switch (a.status) {
    case "invited":
      return `Offer sent ${formatRelative(a.invitedAt, now)} · needs an answer`;
    case "accepted":
      return isLate(timing, a.status, now)
        ? `Shift started ${formatRelative(timing.startsAt.toISOString(), now)} · not checked in`
        : `Booked · starts at ${formatTime(timing.startsAt.toISOString())}`;
    case "checked_in":
      return `Checked in at ${formatTime(a.checkedInAt!)}`;
    case "checked_out":
      return `Done · ${formatTime(a.checkedInAt!)} – ${formatTime(a.checkedOutAt!)}`;
    case "declined":
      return a.respondedAt ? `Declined ${formatRelative(a.respondedAt, now)}` : "Declined the offer";
    case "cancelled":
      return a.cancelledBy === "manager" ? "Spot cancelled by the manager" : "Gave up their spot";
  }
}

function WorkerRow({
  entry,
  href,
  timing,
  now,
}: {
  entry: RosterEntry;
  href: string;
  timing: ShiftTiming;
  now: Date;
}) {
  const status = entry.assignment?.status ?? null;
  const late = !!status && isLate(timing, status, now);
  const muted = status === null || status === "declined" || status === "cancelled";
  return (
    <li>
      <Link
        href={href}
        data-testid={`picker-row-${entry.worker.id}`}
        className={cn(
          "group flex min-h-14 items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors",
          "hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "relative grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold",
            muted ? "bg-muted text-muted-foreground" : "bg-foreground text-background",
          )}
        >
          {initials(entry.worker.name)}
          {status === "invited" && (
            <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-amber-400 ring-2 ring-card" />
          )}
          {status === "checked_in" && (
            <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-card" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium", muted && "text-muted-foreground")}>
            {entry.worker.name}
          </span>
          <span className={cn("block truncate text-xs", late ? "text-orange-600" : "text-muted-foreground")}>
            {context(entry, timing, now)}
          </span>
        </span>
        <StatusBadge status={status} late={late} className="shrink-0" />
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
        />
      </Link>
    </li>
  );
}

/** Stand-in for authentication: pick which worker you are. Statuses stay live via the shift stream. */
export function WorkerPicker({ initialSnapshot }: { initialSnapshot: ShiftSnapshot }) {
  const shiftId = initialSnapshot.shift.id;
  const { data: snapshot } = useShiftSnapshot(initialSnapshot);
  const streamStatus = useShiftStream(shiftId);
  const now = useNow(initialSnapshot.serverTime, 30_000);
  const [query, setQuery] = useState("");

  const timing = useMemo(
    () => ({ startsAt: new Date(snapshot.shift.startsAt), endsAt: new Date(snapshot.shift.endsAt) }),
    [snapshot.shift.startsAt, snapshot.shift.endsAt],
  );

  const q = query.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({
    ...g,
    entries: snapshot.roster
      .filter((r) => g.statuses.includes(r.assignment?.status ?? null))
      .filter((r) => !q || r.worker.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          g.statuses.indexOf(a.assignment?.status ?? null) - g.statuses.indexOf(b.assignment?.status ?? null) ||
          a.worker.name.localeCompare(b.worker.name),
      ),
  })).filter((g) => g.entries.length > 0);

  return (
    <>
      <ConnectionBanner status={streamStatus} />
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <CardTitle className="text-lg">Who are you?</CardTitle>
            <LiveIndicator status={streamStatus} />
          </div>
          <CardDescription>
            There’s no login in this demo. Pick a worker to see the shift through their eyes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-1">
          {snapshot.roster.length > SEARCH_THRESHOLD && (
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find your name"
                aria-label="Find a worker by name"
                className="h-10 rounded-xl pl-9"
              />
            </div>
          )}

          {snapshot.roster.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nobody is on this shift’s roster yet.
            </p>
          ) : groups.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No worker matches “{query.trim()}”.
            </p>
          ) : (
            groups.map((g) => (
              <section key={g.key} aria-labelledby={`picker-${g.key}`} className="space-y-1">
                <h3
                  id={`picker-${g.key}`}
                  className="flex items-center gap-2 px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  {g.title}
                  <span className="rounded-full bg-muted px-1.5 py-px text-[10px] tabular-nums">
                    {g.entries.length}
                  </span>
                </h3>
                <ul>
                  {g.entries.map((r) => (
                    <WorkerRow
                      key={r.worker.id}
                      entry={r}
                      href={`/worker/shifts/${shiftId}?worker=${r.worker.id}`}
                      timing={timing}
                      now={now}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}
