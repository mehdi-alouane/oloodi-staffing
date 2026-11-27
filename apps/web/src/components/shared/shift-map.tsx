import { cn } from "@/lib/utils";

export const directionsUrl = (location: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}`;

/**
 * The shift's location on a map, as the backdrop of the page (gig-app style).
 * Non-interactive so it never traps scrolling; "Directions" opens the real maps app.
 */
export function ShiftMap({ location, className }: { location: string; className?: string }) {
  const src = `https://maps.google.com/maps?q=${encodeURIComponent(location)}&z=15&output=embed`;
  return (
    <div
      className={cn(
        "relative overflow-hidden bg-[linear-gradient(var(--color-border)_1px,transparent_1px),linear-gradient(90deg,var(--color-border)_1px,transparent_1px)] bg-[size:24px_24px] bg-muted",
        className,
      )}
    >
      <iframe
        title={`Map of ${location}`}
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full border-0 grayscale-[35%] dark:invert dark:hue-rotate-180"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/70 via-transparent to-background/40" />
    </div>
  );
}
