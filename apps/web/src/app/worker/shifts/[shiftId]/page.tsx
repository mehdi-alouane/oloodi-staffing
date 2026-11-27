import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { ShiftHeader } from "@/components/shared/shift-header";
import { WorkerPicker } from "@/components/worker/worker-picker";
import { WorkerShiftView } from "@/components/worker/worker-shift-view";
import { fetchShiftSnapshot } from "@/lib/api/server";

export const metadata: Metadata = { title: "My shift" };

export default function WorkerShiftPage(props: PageProps<"/worker/shifts/[shiftId]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageSkeleton />}>
        <WorkerShift {...props} />
      </Suspense>
    </div>
  );
}

async function WorkerShift({ params, searchParams }: PageProps<"/worker/shifts/[shiftId]">) {
  const [{ shiftId }, query] = await Promise.all([params, searchParams]);
  const snapshot = await fetchShiftSnapshot(shiftId);
  if (!snapshot) notFound();

  const workerId = typeof query.worker === "string" ? query.worker : undefined;
  const known = workerId && snapshot.roster.some((r) => r.worker.id === workerId);

  if (!known) {
    return (
      <div className="space-y-6">
        <ShiftHeader shift={snapshot.shift} eyebrow="Worker view" />
        <WorkerPicker shiftId={shiftId} roster={snapshot.roster} />
      </div>
    );
  }
  // Remount per worker so switching identity resets local state.
  return <WorkerShiftView key={workerId} initialSnapshot={snapshot} workerId={workerId} />;
}
