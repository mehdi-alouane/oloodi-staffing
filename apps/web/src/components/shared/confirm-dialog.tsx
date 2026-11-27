"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Asks before an action that's hard to undo. Accessible modal (focus trap, Escape to close);
 * a bottom sheet on phones, a centred dialog on larger screens.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  icon,
  tone = "destructive",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  icon?: React.ReactNode;
  tone?: "destructive" | "default";
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <AlertDialog.Popup
          data-testid="confirm-dialog"
          className={cn(
            "fixed z-50 bg-background p-6 shadow-xl outline-none",
            // Phones: bottom sheet within thumb reach.
            "inset-x-0 bottom-0 rounded-t-3xl pb-[max(1.5rem,env(safe-area-inset-bottom))]",
            // Larger screens: centred dialog.
            "sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:pb-6",
            "transition-[opacity,transform] duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
            "max-sm:data-[ending-style]:translate-y-6 max-sm:data-[starting-style]:translate-y-6",
          )}
        >
          <span className="mx-auto -mt-2 mb-4 block h-1 w-10 rounded-full bg-foreground/15 sm:hidden" aria-hidden />
          {icon && (
            <span
              aria-hidden
              className={cn(
                "mb-4 grid size-11 place-items-center rounded-full [&_svg]:size-5",
                tone === "destructive" ? "bg-destructive/10 text-destructive" : "bg-muted",
              )}
            >
              {icon}
            </span>
          )}
          <AlertDialog.Title className="text-lg font-semibold tracking-tight">{title}</AlertDialog.Title>
          {description && (
            <AlertDialog.Description className="mt-1.5 text-sm text-muted-foreground">
              {description}
            </AlertDialog.Description>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close
              render={<Button variant="outline" size="lg" className="h-11 sm:h-9" />}
            >
              {cancelLabel}
            </AlertDialog.Close>
            <Button
              size="lg"
              className={cn(
                "h-11 sm:h-9",
                tone === "destructive" && "bg-destructive text-white hover:bg-destructive/90",
              )}
              onClick={() => {
                onConfirm();
                onOpenChange(false);
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
