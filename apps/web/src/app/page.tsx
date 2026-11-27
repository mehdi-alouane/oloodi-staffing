import { formatShiftRange } from "@oloodi/shared";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchShifts } from "@/lib/api/server";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shifts</h1>
        <p className="text-sm text-muted-foreground">
          Open the manager dashboard and a worker view side by side to watch changes sync live.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading shifts…</p>}>
        <ShiftList />
      </Suspense>
    </div>
  );
}

async function ShiftList() {
  const shifts = await fetchShifts();
  if (shifts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No shifts yet. Run <code>npm run db:seed</code> to load demo data.
      </p>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {shifts.map((shift) => (
        <Card key={shift.id}>
          <CardHeader>
            <CardTitle>{shift.title}</CardTitle>
            <CardDescription>
              {formatShiftRange(shift.startsAt, shift.endsAt)} · {shift.location}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm tabular-nums">
              <strong>{shift.filled}</strong> / {shift.capacity} filled
            </span>
            <div className="flex gap-2">
              <Link href={`/worker/shifts/${shift.id}`} className={buttonVariants({ variant: "outline" })}>
                Worker view
              </Link>
              <Link href={`/manager/shifts/${shift.id}`} className={buttonVariants()}>
                Manage <ArrowRight />
              </Link>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
