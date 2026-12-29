/** Vibration on touch devices. A no-op anywhere it is unsupported or refused. */
function vibrate(pattern: number | number[]) {
  try {
    if (!window.matchMedia?.("(pointer: coarse)")?.matches) return;
    navigator.vibrate?.(pattern);
  } catch {
    // Some browsers throw inside sandboxed frames.
  }
}

export const hapticLand = () => vibrate(12);
export const hapticBlast = () => vibrate([35, 30, 70]);
export const hapticWin = () => vibrate([40, 60, 40, 60, 140]);
