import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RosterEntry } from "@oloodi/shared";

/** Stand-in for authentication: pick which worker you are. */
export function WorkerPicker({ shiftId, roster }: { shiftId: string; roster: RosterEntry[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Who are you?</CardTitle>
        <CardDescription>
          This demo has no login. Choose a worker to see the shift from their side.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {roster.map((r) => (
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
  );
}
