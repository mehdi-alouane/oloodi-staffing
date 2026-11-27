import { CalendarClock, MapPin, Users } from "lucide-react";
import {
  formatShiftRange,
  type ShiftDTO,
} from "@oloodi/shared";

export function ShiftHeader({
  shift,
  eyebrow,
  aside,
}: {
  shift: ShiftDTO;
  eyebrow: string;
  aside?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {eyebrow}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{shift.title}</h1>
        <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <CalendarClock className="size-4" aria-hidden />
            <dt className="sr-only">When</dt>
            <dd>{formatShiftRange(shift.startsAt, shift.endsAt)}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="size-4" aria-hidden />
            <dt className="sr-only">Where</dt>
            <dd>{shift.location}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Users className="size-4" aria-hidden />
            <dt className="sr-only">Role</dt>
            <dd>
              {shift.role} · {shift.capacity} positions
            </dd>
          </div>
        </dl>
      </div>
      {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
    </header>
  );
}
