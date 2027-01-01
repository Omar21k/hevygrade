"use client";

import type { RegionStatus } from "@/report/view";
import type { RegionId } from "@/scoring";
import { useId } from "react";

export type MuscleFill = RegionStatus | "focus" | "strength";

const FILL: Record<MuscleFill, string> = {
  "below-target": "var(--yellow)",
  "on-track": "var(--mint)",
  "above-target": "var(--orange)",
  "insufficient-data": "var(--text-muted)",
  focus: "var(--blue)",
  strength: "var(--brand)",
};

/** The fill multiplies over a white drawing, so a muscle steps back by going darker, not more transparent. */
function fillFor(fill: MuscleFill, dimmed: boolean): string {
  return dimmed ? `color-mix(in srgb, ${FILL[fill]} 40%, black)` : FILL[fill];
}

/**
 * Muscle outlines traced over the left half of each figure in public/physique,
 * in image pixels. The right half is the mirror image around `axis`.
 */
const VIEWS = {
  front: {
    src: "/physique/front.png",
    width: 254,
    height: 633,
    axis: 128.25,
    muscles: {
      traps: ["105,98 92,105 80,113 76,115 92,118 105,117 108,108"],
      chest_upper: ["125,122 110,119 92,120 80,125 70,133 62,145 61,151 68,146 80,143 95,142 112,140 123,142"],
      chest_mid: ["61,151 68,146 80,143 95,142 112,140 123,142 126,150 126,163 110,167 90,167 70,164 65,157"],
      chest_lower: ["65,157 70,164 90,167 110,167 126,163 123,172 115,178 100,182 90,183 80,180 71,171 66,163"],
      delt_front: ["72,116 88,120 76,127 66,137 58,152 50,161 43,170 41,160 41,145 44,132 52,122 62,117"],
      delt_side: ["62,116 52,122 44,132 41,145 41,160 42,172 38,176 34,165 32,150 33,138 39,128 50,119"],
      biceps: ["62,158 65,170 64,185 60,200 52,213 42,221 34,222 32,208 34,190 40,175 50,164 57,158"],
      brachialis: ["36,178 33,192 31,206 28,202 26,195 28,184 33,174"],
      triceps: ["32,167 24,178 21,188 20,200 20,208 24,204 26,190 31,175"],
      forearms: [
        "28,205 20,209 14,220 10,230 8,245 6,262 7,285 8,300 24,300 28,285 36,270 43,258 46,245 46,232 40,224 33,222 32,210",
      ],
      lats: ["66,170 71,176 74,190 75,205 76,217 70,209 65,197 64,186"],
      abs: ["104,188 118,184 127,185 127,280 108,280 101,252 100,230 98,212 97,196"],
      quads: [
        "56,344 72,345 94,351 98,365 103,392 104,410 100,425 92,434 84,432 78,422 72,408 66,418 60,415 53,400 50,378 52,358",
      ],
      calves: [
        "92,461 96,475 98,495 95,510 87,525 80,540 76,520 74,505 77,487 84,472",
        "55,463 47,478 44,495 47,515 51,520 51,498 53,480",
      ],
    },
  },
  back: {
    src: "/physique/back.png",
    width: 250,
    height: 627,
    axis: 125.25,
    muscles: {
      traps: ["112,92 100,94 88,103 75,111 88,117 98,121 106,128 125,135 125,92"],
      upper_back: [
        "88,127 93,124 100,124 108,131 125,138 125,215 118,202 108,188 100,172 97,165 87,171 76,173 64,170 61,158 60,146 70,137 80,131",
      ],
      lats: [
        "64,172 76,174 88,172 98,168 107,187 116,202 106,212 102,228 99,244 92,233 82,222 75,216 66,200 63,188",
      ],
      erectors: ["117,203 124,218 125,268 106,268 101,248 104,228 108,212"],
      delt_rear: ["90,126 72,120 58,118 46,125 39,138 36,156 46,151 58,144 70,135 80,130"],
      delt_side: ["62,113 48,117 38,127 32,139 30,152 31,161 36,157 39,138 46,125 58,117"],
      triceps: [
        "56,148 60,158 63,175 62,190 56,202 46,214 38,222 40,205 40,187 28,190 23,205 21,200 21,183 26,170 34,159 45,152",
      ],
      forearms: [
        "20,212 12,224 9,245 7,262 8,285 9,300 25,300 30,282 40,266 45,252 46,238 46,226 38,232 30,238 22,232",
      ],
      glutes: ["122,290 100,284 80,292 72,310 72,328 84,338 105,340 122,334"],
      hamstrings: [
        "72,353 96,358 118,361 117,380 108,403 100,425 96,442 92,450 88,440 86,420 80,415 66,432 60,436 62,410 62,385 66,365",
      ],
      calves: [
        "60,450 52,458 44,475 42,495 48,512 58,518 66,513 71,505 75,518 82,524 90,512 95,495 93,475 89,460 84,448 76,465 70,452",
      ],
    },
  },
} satisfies Record<
  string,
  { src: string; width: number; height: number; axis: number; muscles: Partial<Record<RegionId, string[]>> }
>;

/** Neck to ankles: the part that carries information. */
const CROP = { top: 72, bottom: 552 };

type View = (typeof VIEWS)[keyof typeof VIEWS];

function Figure({
  view,
  fills,
  active,
  onPick,
  onHover,
}: {
  view: View;
  fills: Partial<Record<RegionId, MuscleFill>>;
  active?: RegionId | null;
  onPick?: (id: RegionId) => void;
  onHover?: (id: RegionId | null, shape?: SVGElement) => void;
}) {
  const clipId = useId();
  const muscles = (Object.entries(view.muscles) as [RegionId, string[]][]).filter(([id]) => fills[id]);
  const mirror = `translate(${view.axis * 2} 0) scale(-1 1)`;
  const shapes = muscles.flatMap(([id, outlines]) =>
    outlines.flatMap((points, index) => [
      { key: `${id}-${index}-l`, id, points, transform: undefined },
      { key: `${id}-${index}-r`, id, points, transform: mirror },
    ]),
  );
  return (
    <svg
      viewBox={`0 ${CROP.top} ${view.width} ${CROP.bottom - CROP.top}`}
      aria-hidden
      className="hg-figure block h-full w-auto min-w-0"
    >
      <defs>
        <clipPath id={clipId}>
          {shapes.map((shape) => (
            <polygon key={shape.key} points={shape.points} transform={shape.transform} />
          ))}
        </clipPath>
      </defs>
      <image href={view.src} width={view.width} height={view.height} opacity={0.3} />
      {/* Tinted muscles multiply over the full-brightness drawing, so its shading shows through. */}
      <g clipPath={`url(#${clipId})`} style={{ isolation: "isolate" }}>
        <image href={view.src} width={view.width} height={view.height} />
        {shapes.map((shape) => (
          <polygon
            key={shape.key}
            points={shape.points}
            transform={shape.transform}
            fill={fillFor(fills[shape.id] ?? "insufficient-data", Boolean(active) && active !== shape.id)}
            stroke={fillFor(fills[shape.id] ?? "insufficient-data", Boolean(active) && active !== shape.id)}
            // Covers the antialiased clip edge, which would otherwise show as a pale outline.
            strokeWidth={1.5}
            className={`hg-muscle ${onPick ? "cursor-pointer" : ""}`}
            // The drawing's shorts are nearly black, so glutes are laid over instead.
            style={{ mixBlendMode: shape.id === "glutes" ? "overlay" : "multiply" }}
            onClick={onPick ? () => onPick(shape.id) : undefined}
            onPointerEnter={onHover ? (event) => onHover(shape.id, event.currentTarget) : undefined}
            onPointerLeave={onHover ? () => onHover(null) : undefined}
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * Front and back figures with each muscle tinted by status. Picking a muscle
 * is a shortcut: the same muscles are always listed as text next to it.
 */
export function BodyMap({
  fills,
  active,
  onPick,
  onHover,
  className = "h-[360px]",
}: {
  fills: Partial<Record<RegionId, MuscleFill>>;
  active?: RegionId | null;
  onPick?: (id: RegionId) => void;
  onHover?: (id: RegionId | null, shape?: SVGElement) => void;
  className?: string;
}) {
  return (
    <span className={`flex items-stretch justify-center gap-4 ${className}`}>
      <Figure view={VIEWS.front} fills={fills} active={active} onPick={onPick} onHover={onHover} />
      <Figure view={VIEWS.back} fills={fills} active={active} onPick={onPick} onHover={onHover} />
    </span>
  );
}

const LEGEND: { status: RegionStatus; label: string; dot: string }[] = [
  { status: "below-target", label: "Below target", dot: "bg-warn" },
  { status: "on-track", label: "On track", dot: "bg-good" },
  { status: "above-target", label: "Above target", dot: "bg-over" },
];

export function BodyMapLegend({ counts }: { counts: Partial<Record<RegionStatus, number>> }) {
  return (
    <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-[14px] leading-[22px] text-ink-2">
      {LEGEND.map(({ status, label, dot }) => (
        <li key={status} className="flex items-center gap-2">
          <span aria-hidden className={`h-2.5 w-2 rounded-[2px] ${dot}`} />
          {label} <span className="tabular-nums text-ink-3">{counts[status] ?? 0}</span>
        </li>
      ))}
    </ul>
  );
}
