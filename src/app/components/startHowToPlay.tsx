const CELL = { r: "#F24E1E", y: "#FFBF00", x: "#A259FF", ".": "var(--g-surface-hover)" } as const;

/** A tiny board drawn from rows such as "..r.". `x` marks a Blasted cell. */
function Mini({ rows }: { rows: string[] }) {
  return (
    <div className="flex flex-col gap-1" aria-hidden="true">
      {rows.map((row, r) => (
        <div key={r} className="flex gap-1">
          {Array.from(row, (cell, c) => (
            <span key={c} className="size-3.5 rounded-full" style={{ background: CELL[cell as keyof typeof CELL] }} />
          ))}
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  {
    title: "Drop",
    text: "Take turns. A piece falls to the lowest empty space in its column.",
    boards: [["..r.", "....", ".yry"]],
  },
  {
    title: "Make four",
    text: "Line up four across, down or diagonally to win.",
    boards: [["...r", "..ry", ".ryy", "ryyr"]],
  },
  {
    title: "Blast, once",
    text: "Remove a piece and its neighbours up, down, left and right. The rest fall.",
    boards: [
      [".r..", "rxxx", "yrxy"],
      ["....", "rr..", "yr.y"],
    ],
  },
];

const Key = ({ children }: { children: string }) => <kbd className="kbd-key">{children}</kbd>;

export function StartHowToPlay() {
  return (
    <section aria-labelledby="start-how-title" className="scroll-mt-4" id="how-to-play">
      <h2 id="start-how-title" tabIndex={-1} className="mb-3 text-center text-g-text">
        How to play
      </h2>

      <ol className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((step) => (
          <li key={step.title} className="flex flex-col items-center gap-2 rounded-2xl p-4 text-center bg-g-surface-subtle border border-g-border-light">
            <div className="flex-1 flex items-end justify-center gap-2 min-h-17">
              {step.boards.map((rows, i) => (
                <div key={i} className="flex items-end gap-2">
                  {i > 0 && <span className="self-center text-g-text-muted" aria-hidden="true">→</span>}
                  <Mini rows={rows} />
                </div>
              ))}
            </div>
            <h3 className="text-g-text">{step.title}</h3>
            <p className="text-sm text-g-text-muted">{step.text}</p>
          </li>
        ))}
      </ol>

      <dl className="mt-3 rounded-2xl p-4 flex flex-col gap-3 text-sm leading-relaxed text-left bg-g-surface-subtle border border-g-border-light">
        <div>
          <dt className="font-semibold text-g-text">Mouse</dt>
          <dd className="text-g-text-muted">Click a column to drop. In Blast mode, click a piece to fire.</dd>
        </div>
        <div>
          <dt className="font-semibold text-g-text">Touch</dt>
          <dd className="text-g-text-muted">Tap a column to drop. In Blast mode, tap to aim and tap again to fire.</dd>
        </div>
        <div>
          <dt className="font-semibold text-g-text">Keyboard</dt>
          <dd className="text-g-text-muted">
            <Key>1</Key>–<Key>7</Key> drops in a column, or choose one with <Key>←</Key> <Key>→</Key> and press <Key>Enter</Key>.{" "}
            <Key>0</Key> turns Blast mode on or off. In Blast mode, aim with the arrows or <Key>WASD</Key>, fire with{" "}
            <Key>Enter</Key>, leave with <Key>Esc</Key>.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-g-text">Camera (computer only)</dt>
          <dd className="text-g-text-muted">
            Point to choose a column, push down to drop, make a fist to auto-blast, thumbs up for a rematch.
          </dd>
        </div>
      </dl>
    </section>
  );
}
