import { scoreTone } from "@/report/view";
import { useId } from "react";

/** Decorative ring of ten blocks, one per point. `fill` is how many points are filled right now. */
export function ScoreRing({ fill, score, radius, stroke }: { fill: number; score: number; radius: number; stroke: number }) {
  const maskId = useId();
  const size = (radius + stroke) * 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width={size} height={size} className="-rotate-90" aria-hidden>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="white"
            strokeWidth={stroke}
            strokeDasharray={`${circumference / 10 - 4} 4`}
            strokeDashoffset={-2}
          />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <circle cx={center} cy={center} r={radius} fill="none" strokeWidth={stroke} className="stroke-line" />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fill / 10)}
          className={`stroke-current ${scoreTone(score) === "good" ? "text-good" : "text-warn"}`}
        />
      </g>
    </svg>
  );
}
