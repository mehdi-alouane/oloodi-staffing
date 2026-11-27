import "server-only";
import { connection } from "next/server";
import type { ShiftSnapshot, ShiftSummary } from "@oloodi/shared";

/** Base URL of the Express API, as seen from the Next.js server (internal network in Docker). */
const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function getJson<T>(path: string): Promise<T | null> {
  // Live data: render at request time, never prerender at build.
  await connection();
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`API ${path} responded ${res.status}`);
  return (await res.json()) as T;
}

export const fetchShiftSnapshot = (shiftId: string) =>
  getJson<ShiftSnapshot>(`/api/shifts/${encodeURIComponent(shiftId)}`);

export async function fetchShifts(): Promise<ShiftSummary[]> {
  const body = await getJson<{ shifts: ShiftSummary[] }>("/api/shifts");
  return body?.shifts ?? [];
}
