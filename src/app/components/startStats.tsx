import { Activity, AlertTriangle } from "lucide-react";
import type { SiteStats } from "./api";
import { g } from "./ThemeContext";

export function StartStats({ stats }: { stats: SiteStats }) {
  const busy = stats.capacityPercent >= 80;
  const full = stats.capacityPercent >= 100;
  const tiles = [
    { label: "Visits", value: stats.totalVisits.toLocaleString() },
    { label: "Games played", value: stats.totalGamesPlayed.toLocaleString() },
    { label: "Players", value: stats.totalPlayers.toLocaleString() },
    { label: "Active rooms", value: `${stats.activeRooms}/${stats.maxRooms}` },
  ];

  return (
    <section aria-label="Live stats" className="rounded-2xl px-4 py-4 bg-g-surface-faint border border-g-border-subtle">
      <h2 className="flex items-center gap-2 mb-3 text-sm text-g-text-muted">
        <Activity size={13} />
        Live stats
        <span className="size-1.5 rounded-full bg-figma-green motion-safe:animate-pulse" />
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col items-center gap-1 py-2 rounded-xl bg-g-surface-subtle">
            <span className="stat-value text-g-text">{tile.value}</span>
            <span className="text-xs text-g-text-muted">{tile.label}</span>
          </div>
        ))}
      </div>
      {busy && (
        <p
          className="flex items-center gap-2 mt-3 px-3 py-2 rounded-lg text-sm"
          style={{
            color: full ? "#F24E1E" : g.yellow,
            background: full ? "rgba(242,78,30,0.1)" : "rgba(255,191,0,0.08)",
            border: `1px solid ${full ? "rgba(242,78,30,0.3)" : "rgba(255,191,0,0.25)"}`,
          }}
        >
          <AlertTriangle size={14} className="shrink-0" />
          {full
            ? "All rooms are full! Try again shortly — rooms expire after 30 minutes."
            : "Server getting busy — room slots filling up. Jump in soon!"}
        </p>
      )}
    </section>
  );
}
