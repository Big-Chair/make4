import { useEffect, useRef } from "react";

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), a[href], [tabindex='0']";

/**
 * Keyboard behaviour for a hand-drawn modal panel: focus moves in when it opens,
 * Tab stays inside, Escape closes it, and focus goes back where it was.
 * Put the returned ref on the panel, which needs `tabIndex={-1}`.
 */
export function useModalPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      if (e.key === "Escape") {
        // Only this panel closes, not a sheet that lies under it.
        e.stopPropagation();
        close.current();
      } else if (e.key === "Tab") {
        const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
        const inside = panel.contains(document.activeElement) && document.activeElement !== panel;
        if (stops.length > 0 && (!inside || document.activeElement === edge)) {
          e.preventDefault();
          (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  return panelRef;
}
