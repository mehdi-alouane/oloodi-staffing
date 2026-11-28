import { CalendarX2 } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { ShiftCards } from "@/components/shared/shift-cards";
import { fetchShifts } from "@/lib/api/server";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Shifts</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Open the manager dashboard and a worker view side by side to watch changes sync live.
        </p>
      </div>
      <Suspense fallback={<ShiftListSkeleton />}>
        <ShiftList />
      </Suspense>
    </div>
  );
}

function ShiftListSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading shifts">
      <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="h-56 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}

async function ShiftList() {
  const shifts = await fetchShifts();
  if (shifts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-14 text-center">
        <CalendarX2 className="size-8 text-muted-foreground" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">No shifts yet</p>
          <p className="text-sm text-muted-foreground">
            Run <code className="rounded bg-muted px-1.5 py-0.5 text-xs">npm run db:seed</code> to load demo data.
          </p>
        </div>
      </div>
    );
  }
  // Request-time clock for the live/upcoming countdowns (not part of the prerendered shell).
  await connection();
  return <ShiftCards shifts={shifts} serverTime={new Date().toISOString()} />;
}
