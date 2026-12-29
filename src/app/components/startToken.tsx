import { getTokenVisuals, type TokenConfig } from "./tokens";

/** A player's token, filling its (positioned, sized) parent. */
export function StartToken({ config, color }: { config: TokenConfig; color: "red" | "yellow" }) {
  const tv = getTokenVisuals(config, color);
  return (
    <span
      className="absolute inset-0 rounded-full overflow-hidden flex items-center justify-center leading-none"
      style={{
        background: tv.bg,
        boxShadow: `inset 0 0 0 2px ${tv.highlight}, inset 0 -3px 5px ${tv.dark}`,
        containerType: "size",
      }}
    >
      {tv.imageUrl && <img src={tv.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
      {tv.emoji && <span className="relative" style={{ fontSize: "60cqw" }}>{tv.emoji}</span>}
    </span>
  );
}
