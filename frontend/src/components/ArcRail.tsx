import type { StepLink } from "@/lib/roadmap";

interface ArcRailProps {
  /** Vertical centre of each step, in pixels */
  ys: number[];
  links: StepLink[];
  width: number;
  height: number;
  /** Step whose links to pick out */
  active?: number | null;
  learned?: boolean[];
  /** Step that was just learned: its links are drawn in as a reward */
  justLearned?: number | null;
  /** Draw the arcs once on arrival, or keep redrawing them while waiting */
  motion?: "draw" | "loop";
  /** Turn off when the points aren't in a set order */
  numbered?: boolean;
}

const RADIUS = 13;

/** The steps as a vertical line of points, with an arc from each prerequisite to the step that needs it. */
export default function ArcRail({ ys, links, width, height, active = null, learned = [], justLearned = null, motion, numbered = true }: ArcRailProps) {
  const x = width - RADIUS - 3;
  const longest = Math.max(1, ...links.map((l) => Math.abs(l.to - l.from)));

  return (
    <svg width={width} height={height} aria-hidden="true" className="absolute left-0 top-0">
      {links.map((link, i) => {
        const y1 = ys[link.from];
        const y2 = ys[link.to];
        if (y1 === undefined || y2 === undefined) return null;

        // Longer links swing out further, so they stay clear of shorter ones.
        // A cubic curve reaches three quarters of the way to its control points.
        const reach = (x - RADIUS) * (0.25 + (0.75 * Math.abs(link.to - link.from)) / longest);
        const bend = x - reach / 0.75;

        const isReward = link.from === justLearned;
        const isPicked = active !== null && (link.to === active || link.from === active);
        const isComplete = learned[link.from] && learned[link.to];
        const tone = isReward
          ? "stroke-mark"
          : isPicked
            ? link.to === active
              ? "stroke-needs"
              : "stroke-opens"
            : isComplete
              ? "stroke-mark/70"
              : active === null
                ? "stroke-dust/60"
                : "stroke-rule";
        const drawn = isReward ? "draw" : motion;

        return (
          <path
            key={`${link.from}-${link.to}-${drawn}`}
            d={`M ${x} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x} ${y2}`}
            pathLength={1}
            fill="none"
            strokeWidth={isReward || isPicked ? 2.5 : 1.5}
            className={`transition-colors ${tone} ${drawn ? `arc-${drawn}` : ""}`}
            style={drawn ? { animationDelay: `${i * 0.12}s` } : undefined}
          />
        );
      })}

      {ys.map((y, i) => (
        <g key={i}>
          <circle
            cx={x}
            cy={y}
            r={RADIUS}
            strokeWidth={2}
            className={`transition-colors ${
              learned[i] ? "fill-mark stroke-mark" : `fill-board ${i === active ? "stroke-chalk" : "stroke-dust"}`
            }`}
          />
          {numbered && (
            <text
              x={x}
              y={y}
              dy="0.36em"
              textAnchor="middle"
              className={`text-[13px] font-bold ${learned[i] ? "fill-board-deep" : "fill-chalk"}`}
            >
              {i + 1}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
