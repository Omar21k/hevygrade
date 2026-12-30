"use client";

import { scoreTone } from "@/report/view";
import { useEffect, useId, useState } from "react";

const COUNT_MS = 1100;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useCountUp(target: number, duration: number): number {
  const [reduced] = useState(prefersReducedMotion);
  const [progress, setProgress] = useState(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = Math.min(1, (now - start) / duration);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced, duration]);
  return target * (1 - Math.pow(1 - progress, 3));
}

/** Decorative ring of ten blocks, one per point; the score is also given as text for assistive tech. */
export function ScoreRing({ score, size = 196, duration = COUNT_MS }: { score: number; size?: number; duration?: number }) {
  const value = useCountUp(score, duration);
  const maskId = useId();
  const radius = size / 2 - 8;
  const circumference = 2 * Math.PI * radius;
  const tone = scoreTone(score) === "good" ? "text-good" : "text-warn";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="white"
              strokeWidth={14}
              strokeDasharray={`${circumference / 10 - 4} 4`}
            />
          </mask>
        </defs>
        <g mask={`url(#${maskId})`}>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={14} className="stroke-line" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={14}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - value / 10)}
            className={`stroke-current ${tone}`}
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span aria-hidden className={`hg-score ${tone}`} style={{ fontSize: size * 0.36, lineHeight: 1 }}>
          {value.toFixed(1)}
        </span>
        <span aria-hidden className="text-[14px] leading-[20px] text-ink-3">
          out of 10
        </span>
        <span className="sr-only">{score.toFixed(1)} out of 10</span>
      </div>
    </div>
  );
}
