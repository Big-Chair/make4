/** ResultBadges — the achievements this game just unlocked, for the result card. */
import { motion, useReducedMotion } from "motion/react";
import type { Achievement } from "./progress";
import { g } from "./ThemeContext";

export function ResultBadges({ unlocked }: { unlocked: Achievement[] }) {
  const reduced = useReducedMotion();
  if (unlocked.length === 0) return null;

  return (
    <div role="status" className="mt-5">
      <p className="text-sm font-semibold text-g-text">
        {unlocked.length === 1 ? "New badge!" : `${unlocked.length} new badges!`}
      </p>
      <ul className="mt-2 flex flex-wrap justify-center gap-2">
        {unlocked.map(({ id, name, description, icon: Icon, color }, i) => (
          <motion.li
            key={id}
            initial={reduced ? false : { scale: 0, rotate: -25, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: "spring", damping: 12, stiffness: 220, delay: reduced ? 0 : 0.25 + i * 0.12 }}
            title={description}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-left"
            style={{
              background: `color-mix(in srgb, ${color} 16%, transparent)`,
              border: `1px solid color-mix(in srgb, ${color} 45%, transparent)`,
            }}
          >
            <Icon size={18} color={color} aria-hidden />
            <span className="text-sm" style={{ color: g.text }}>{name}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
