/** Keyframes for the board. A piece's resting style is its final one, so an
 *  interrupted or skipped animation can never leave it displaced or hidden. */
export const BOARD_CSS = `
@keyframes board-fall {
  0% { transform: translateY(var(--board-fall)); animation-timing-function: cubic-bezier(0.33, 0, 0.67, 0.33); }
  68% { transform: translateY(-1%) scale(0.96, 1.05); }
  74% { transform: translateY(0) scale(1.12, 0.87); animation-timing-function: ease-out; }
  86% { transform: translateY(-6%) scale(0.97, 1.03); animation-timing-function: ease-in; }
  100% { transform: translateY(0) scale(1); }
}
@keyframes board-fade { from { opacity: 0; } }
@keyframes board-pop {
  from { opacity: 1; transform: scale(1); filter: brightness(2.4); }
  to { opacity: 0; transform: scale(1.45); filter: brightness(1); }
}
@keyframes board-lift {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-45%) scale(0.85); }
}
@keyframes board-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes board-pulse { 50% { transform: scale(1.09); filter: brightness(1.25); } }
@keyframes board-draw { from { stroke-dashoffset: 1; opacity: 0; } 1% { opacity: 1; } to { stroke-dashoffset: 0; } }
@keyframes board-shake-a {
  20% { transform: translate(-6px, 3px); } 40% { transform: translate(5px, -3px); }
  60% { transform: translate(-3px, -2px); } 80% { transform: translate(2px, 1px); }
}
@keyframes board-shake-b {
  20% { transform: translate(-6px, 3px); } 40% { transform: translate(5px, -3px); }
  60% { transform: translate(-3px, -2px); } 80% { transform: translate(2px, 1px); }
}
.board-piece { transform-origin: 50% 100%; }
.board-cell:focus-visible { outline: 3px solid #1ABCFE; outline-offset: 2px; }
`;
