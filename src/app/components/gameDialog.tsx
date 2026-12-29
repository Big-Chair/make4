/**
 * gameDialog — the play screen's "are you sure?" dialog.
 */
import { useRef } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";

/** Radix only returns focus to its own Trigger; these dialogs are opened from code. */
export function useReturnFocus() {
  const from = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      from.current = document.activeElement as HTMLElement | null;
    },
    restore: (event: Event) => {
      event.preventDefault();
      from.current?.focus();
    },
  };
}

export interface ConfirmCopy {
  title: string;
  detail: string;
  confirm: string;
  cancel: string;
}

export function ConfirmDialog({
  copy,
  onConfirm,
  onCancel,
}: {
  /** Null while nothing is being asked. */
  copy: ConfirmCopy | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const focus = useReturnFocus();
  return (
    <AlertDialog.Root open={copy !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-g-overlay backdrop-blur-[8px]" />
        {copy && (
          <AlertDialog.Content
            onOpenAutoFocus={focus.remember}
            onCloseAutoFocus={focus.restore}
            className="fixed left-1/2 top-1/2 z-[60] w-[min(360px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-3xl p-6 text-center bg-g-bg-elevated border border-g-border"
          >
            <AlertDialog.Title className="text-xl text-g-text">{copy.title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-sm text-g-text-secondary">
              {copy.detail}
            </AlertDialog.Description>
            <div className="mt-5 flex gap-2">
              <AlertDialog.Cancel className="flex-1 min-h-11 rounded-xl cursor-pointer bg-g-surface border border-g-border text-g-text text-sm">
                {copy.cancel}
              </AlertDialog.Cancel>
              <AlertDialog.Action
                onClick={onConfirm}
                className="flex-1 min-h-11 rounded-xl cursor-pointer border-none bg-figma-purple text-white text-sm font-semibold"
              >
                {copy.confirm}
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        )}
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
