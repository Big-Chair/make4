/**
 * Short-lived particles on one canvas over the board: Blast debris and win
 * confetti. Nothing here holds game state, and the frame loop runs only while
 * something is still alive.
 */
export interface Point {
  x: number;
  y: number;
}

export interface FrameScheduler {
  request: (callback: (time: number) => void) => number;
  cancel: (handle: number) => void;
}

interface Particle extends Point {
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  spin: number;
  color: string;
}

interface Ring extends Point {
  age: number;
  life: number;
  radius: number;
}

export interface BoardEffects {
  /** `pieces` are the destroyed pieces' centres and colours; `size` is a cell's width. */
  blast: (opts: { center: Point; pieces: (Point & { color: string })[]; size: number }) => void;
  confetti: (opts: { from: Point; to: Point; colors: string[]; size: number }) => void;
  clear: () => void;
  readonly running: boolean;
}

const FRAMES: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

const GRAVITY = 1400;

export function createBoardEffects(canvas: HTMLCanvasElement, frames: FrameScheduler = FRAMES): BoardEffects {
  let ctx: CanvasRenderingContext2D | null = null;
  let particles: Particle[] = [];
  let rings: Ring[] = [];
  let frame: number | null = null;
  let last: number | null = null;
  let width = 0;
  let height = 0;

  const prepare = () => {
    ctx ??= canvas.getContext("2d");
    if (!ctx) return false;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    width = rect.width;
    height = rect.height;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  };

  const draw = (time: number) => {
    frame = null;
    if (!ctx) return;
    const dt = last === null ? 0.016 : Math.min(0.05, (time - last) / 1000);
    last = time;
    ctx.clearRect(0, 0, width, height);

    rings = rings.filter((ring) => (ring.age += dt) < ring.life);
    for (const ring of rings) {
      const t = ring.age / ring.life;
      const radius = ring.radius * (0.3 + 2.2 * (1 - (1 - t) ** 3));
      if (t < 0.35) {
        ctx.globalAlpha = (1 - t / 0.35) * 0.85;
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius * (0.6 + t * 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = "#A259FF";
      ctx.lineWidth = 2 + 6 * (1 - t);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    particles = particles.filter((p) => (p.age += dt) < p.life);
    for (const p of particles) {
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, (1 - p.age / p.life) * 2);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin * p.age);
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (particles.length || rings.length) schedule();
    else last = null;
  };

  const schedule = () => {
    if (frame === null) frame = frames.request(draw);
  };

  const spray = (opts: Point & { color: string; speed: number; lift: number; size: number; life: number }) => {
    const angle = Math.random() * Math.PI * 2;
    const speed = opts.speed * (0.35 + Math.random() * 0.65);
    particles.push({
      x: opts.x,
      y: opts.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - opts.lift,
      age: 0,
      life: opts.life * (0.6 + Math.random() * 0.4),
      size: opts.size * (0.6 + Math.random() * 0.8),
      spin: (Math.random() - 0.5) * 16,
      color: opts.color,
    });
  };

  return {
    blast({ center, pieces, size }) {
      if (!prepare()) return;
      rings.push({ ...center, age: 0, life: 0.45, radius: size * 0.6 });
      for (const piece of pieces) {
        for (let i = 0; i < 14; i++) {
          spray({ x: piece.x, y: piece.y, color: piece.color, speed: size * 6, lift: size * 2, size: size * 0.13, life: 0.75 });
        }
      }
      schedule();
    },
    confetti({ from, to, colors, size }) {
      if (!prepare()) return;
      for (let i = 0; i < 110; i++) {
        const t = Math.random();
        spray({
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          color: colors[i % colors.length],
          speed: size * 5,
          lift: size * 6,
          size: size * 0.14,
          life: 1.6,
        });
      }
      schedule();
    },
    clear() {
      if (frame !== null) frames.cancel(frame);
      frame = null;
      last = null;
      particles = [];
      rings = [];
      ctx?.clearRect(0, 0, width, height);
    },
    get running() {
      return frame !== null;
    },
  };
}
