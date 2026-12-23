import type { CSSProperties } from "react";

const HEIGHT = 400;
const LANES = [
  { y: 70, turn: -90, end: 132, color: "#5aa9e6", time: 6 },
  { y: 165, turn: -110, end: 88, color: "#e9a23b", time: 5.2 },
  { y: 260, turn: -130, end: 44, color: "#b28cf0", time: 6.8 },
];

function Bundle({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`absolute bottom-0 h-[400px] w-px overflow-visible fill-none ${
        side === "left" ? "left-[clamp(18px,4vw,40px)]" : "right-[clamp(18px,4vw,40px)] -scale-x-100"
      }`}
      viewBox={`0 0 1 ${HEIGHT}`}
    >
      {LANES.map(({ y, turn, end, color, time }, index) => {
        const bend = { x: end - 60, y: y + (HEIGHT - y) * 0.35 };
        const path = `M-1200 ${y} H${turn} C ${bend.x} ${y}, ${end} ${bend.y}, ${end} ${HEIGHT}`;
        const node = {
          x: (turn + 3 * bend.x + 4 * end) / 8,
          y: (4 * y + 3 * bend.y + HEIGHT) / 8,
        };
        const order = side === "left" ? index * 2 : index * 2 + 1;
        return (
          <g
            key={y}
            style={{ "--i": order, "--time": `${time}s` } as CSSProperties}
            stroke={color}
            strokeLinecap="round"
          >
            <path d={path} pathLength={1} className="lane-draw" strokeWidth="2" strokeOpacity="0.55" />
            <path d={path} pathLength={1} className="lane-pulse" strokeWidth="3" strokeDasharray="0.05 2" />
            <circle cx={node.x} cy={node.y} r="6" className="fill-page" strokeWidth="2.5" />
          </g>
        );
      })}
    </svg>
  );
}

export function Lanes() {
  return (
    <div className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block" aria-hidden="true">
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[1200px] -translate-x-1/2">
        <Bundle side="left" />
        <Bundle side="right" />
      </div>
    </div>
  );
}
