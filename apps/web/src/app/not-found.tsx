import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Shift not found</h1>
      <p className="text-sm text-muted-foreground">
        The link may be outdated, or the demo data was re-seeded.
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        Back to shifts
      </Link>
    </div>
  );
}
