"use client";

import Link from "next/link";
import { ConnectionBanner } from "@/components/shared/connection-banner";
import { LiveIndicator } from "@/components/shared/live-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useShiftSnapshot, useShiftStream } from "@/features/shifts/hooks";
import type { ShiftSnapshot } from "@oloodi/shared";

/** Stand-in for authentication: pick which worker you are. Statuses stay live via the shift stream. */
export function WorkerPicker({ initialSnapshot }: { initialSnapshot: ShiftSnapshot }) {
  const shiftId = initialSnapshot.shift.id;
  const { data: snapshot } = useShiftSnapshot(initialSnapshot);
  const streamStatus = useShiftStream(shiftId);

  return (
    <>
      <ConnectionBanner status={streamStatus} />
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <CardTitle>Who are you?</CardTitle>
            <LiveIndicator status={streamStatus} />
          </div>
          <CardDescription>
            This demo has no login. Choose a worker to see the shift from their side.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {snapshot.roster.map((r) => (
              <li key={r.worker.id}>
                <Link
                  href={`/worker/shifts/${shiftId}?worker=${r.worker.id}`}
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-3 hover:bg-muted"
                >
                  <span className="font-medium">{r.worker.name}</span>
                  <StatusBadge status={r.assignment?.status ?? null} />
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
