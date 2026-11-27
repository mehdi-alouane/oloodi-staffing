import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ManagerDashboard } from "@/components/dashboard/manager-dashboard";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { fetchShiftSnapshot } from "@/lib/api/server";

export const metadata: Metadata = { title: "Manager dashboard" };

export default function ManagerShiftPage({ params }: PageProps<"/manager/shifts/[shiftId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ManagerShift params={params} />
    </Suspense>
  );
}

async function ManagerShift({ params }: { params: Promise<{ shiftId: string }> }) {
  const { shiftId } = await params;
  const snapshot = await fetchShiftSnapshot(shiftId);
  if (!snapshot) notFound();
  return <ManagerDashboard initialSnapshot={snapshot} />;
}
