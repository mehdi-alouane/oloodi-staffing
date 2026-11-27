/** Shifts are local events; render them in the venue's time zone on server and client alike. */
export const DISPLAY_TIME_ZONE = "America/Toronto";

const time = new Intl.DateTimeFormat("en-CA", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: DISPLAY_TIME_ZONE,
});
const day = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: DISPLAY_TIME_ZONE,
});
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export const formatTime = (iso: string) => time.format(new Date(iso));
export const formatDay = (iso: string) => day.format(new Date(iso));
export const formatShiftRange = (startsAt: string, endsAt: string) =>
  `${formatDay(startsAt)} · ${formatTime(startsAt)} – ${formatTime(endsAt)}`;

export function formatRelative(iso: string, now: Date): string {
  const diffSec = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return "just now";
  if (abs < 3600) return relative.format(Math.round(diffSec / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(diffSec / 3600), "hour");
  return relative.format(Math.round(diffSec / 86_400), "day");
}

export const formatPercent = (ratio: number) => `${Math.round(ratio * 100)}%`;

/** A whole-minute duration, e.g. "45 min", "8 h", "7 h 50 min". */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Time elapsed between two instants, rounded down to the minute. */
export const formatElapsed = (fromIso: string, to: Date) =>
  formatMinutes(Math.max(0, Math.floor((to.getTime() - new Date(fromIso).getTime()) / 60_000)));

/** Time left until `iso`, e.g. "12 min", "2 h 5 min", "less than a minute". */
export function formatCountdown(iso: string, now: Date): string {
  const minutes = Math.ceil((new Date(iso).getTime() - now.getTime()) / 60_000);
  return minutes <= 1 ? "less than a minute" : formatMinutes(minutes);
}
