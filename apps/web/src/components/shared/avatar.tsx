import { cn } from "@/lib/utils";

// Soft, distinguishable backgrounds; picked from the worker id so a person keeps their colour.
const PALETTE = [
  "bg-rose-200 text-rose-950 dark:bg-rose-500/30 dark:text-rose-100",
  "bg-amber-200 text-amber-950 dark:bg-amber-500/30 dark:text-amber-100",
  "bg-lime-200 text-lime-950 dark:bg-lime-500/30 dark:text-lime-100",
  "bg-emerald-200 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-100",
  "bg-sky-200 text-sky-950 dark:bg-sky-500/30 dark:text-sky-100",
  "bg-indigo-200 text-indigo-950 dark:bg-indigo-500/30 dark:text-indigo-100",
  "bg-fuchsia-200 text-fuchsia-950 dark:bg-fuchsia-500/30 dark:text-fuchsia-100",
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({
  id,
  name,
  size = "md",
  dot,
  className,
}: {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
  /** Optional presence dot, e.g. green for on site. */
  dot?: string;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <span
        aria-hidden
        className={cn(
          "grid place-items-center rounded-full font-semibold",
          PALETTE[hash(id) % PALETTE.length],
          size === "sm" && "size-7 text-[10px]",
          size === "md" && "size-9 text-xs",
          size === "lg" && "size-12 text-sm",
        )}
      >
        {initials(name)}
      </span>
      {dot && (
        <span
          aria-hidden
          className={cn(
            "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-background",
            dot,
          )}
        />
      )}
    </span>
  );
}

/** Overlapping avatars, "+N" past `max`. */
export function AvatarStack({
  people,
  max = 4,
  label,
}: {
  people: { id: string; name: string }[];
  max?: number;
  label: string;
}) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center -space-x-2" title={people.map((p) => p.name).join(", ")}>
      <span className="sr-only">
        {label}: {people.map((p) => p.name).join(", ")}
      </span>
      {shown.map((p) => (
        <Avatar key={p.id} id={p.id} name={p.name} size="sm" className="rounded-full ring-2 ring-background" />
      ))}
      {extra > 0 && (
        <span
          aria-hidden
          className="grid size-7 place-items-center rounded-full bg-muted text-[10px] font-semibold ring-2 ring-background"
        >
          +{extra}
        </span>
      )}
    </span>
  );
}
