"use client";

import { Blocks, Icon, TextLink } from "@/components/ui";
import { muscleCall, photoContextLabel, volumeAxisMax, type Recommendation, type RegionView } from "@/report/view";
import type { RegionId } from "@/scoring";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { BodyMap, BodyMapLegend } from "./BodyMap";
import { countStatuses, formatSets, statusTone } from "./regionDisplay";

/** Gap between a muscle and its card, and the least space kept to the window's edges. */
const GAP = 14;
const EDGE = 12;

function Feedback({ row, axisMax, nextMove }: { row: RegionView; axisMax: number; nextMove?: string }) {
  return (
    <>
      <p className="text-[14px] leading-[20px] text-ink-2">{row.name}</p>
      <p className="hg-h3">{muscleCall(row)}</p>
      <div className="mt-3">
        <Blocks
          count={axisMax}
          value={row.effectiveSets}
          band={{ min: row.targetMin, max: row.targetMax }}
          tone={statusTone(row.status)}
        />
      </div>
      <p className="mt-1.5 text-[14px] leading-[20px] tabular-nums text-ink-2">
        <span className="font-semibold text-ink">{formatSets(row.effectiveSets)}</span> sets a week, target {row.targetMin}–
        {row.targetMax}
      </p>
      {row.photo.kind === "seen" ? (
        <p className="mt-3 text-[14px] leading-[20px] text-ink-2">
          <span className="text-ink-3">Photos:</span> {photoContextLabel(row.photo)}
        </p>
      ) : null}
      {nextMove ? (
        <p className="mt-3 text-[14px] leading-[20px] text-ink">
          <span className="text-accent">Next move:</span> {nextMove}
        </p>
      ) : null}
    </>
  );
}

/** Sits beside the hovered muscle, on whichever side has room, and never leaves the window. */
function FloatingCard({ anchor, children }: { anchor: DOMRect; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const { width, height } = card.getBoundingClientRect();
    const right = anchor.right + GAP;
    const left = right + width + EDGE <= window.innerWidth ? right : anchor.left - GAP - width;
    const top = anchor.top + anchor.height / 2 - height / 2;
    card.style.left = `${Math.max(EDGE, left)}px`;
    card.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE))}px`;
  });
  return (
    <div
      ref={ref}
      className="pointer-events-none fixed z-30 w-[280px] rounded-card border border-line bg-raised p-4 text-left shadow-[0_16px_40px_rgb(0_0_0/0.5)]"
    >
      {children}
    </div>
  );
}

/**
 * The body map with feedback on each muscle: a card beside it on hover, or a
 * panel below the map after a tap. The same details are listed as text under
 * Muscle regions, so the map stays hidden from screen readers.
 */
export function MuscleFeedbackMap({
  regions,
  recommendations,
}: {
  regions: RegionView[];
  recommendations: Recommendation[];
}) {
  const router = useRouter();
  const [hovered, setHovered] = useState<{ id: RegionId; anchor: DOMRect } | null>(null);
  const [tapped, setTapped] = useState<RegionId | null>(null);
  const touch = useRef(false);
  const fills = Object.fromEntries(regions.map((row) => [row.id, row.status]));
  const axisMax = volumeAxisMax(regions);

  function feedback(id: RegionId) {
    const row = regions.find((item) => item.id === id);
    if (!row) return null;
    const nextMove = recommendations.find((rec) => row.recommendationIds.includes(rec.id))?.headline;
    return <Feedback row={row} axisMax={axisMax} nextMove={nextMove} />;
  }

  return (
    <figure
      className="flex flex-col items-center justify-center gap-4"
      onPointerOverCapture={(event) => {
        touch.current = event.pointerType === "touch";
      }}
    >
      <BodyMap
        fills={fills}
        active={hovered?.id ?? tapped}
        onHover={(id, shape) => {
          if (touch.current) return;
          setTapped(null);
          setHovered(id && shape ? { id, anchor: shape.getBoundingClientRect() } : null);
        }}
        onPick={(id) => {
          if (touch.current) setTapped((current) => (current === id ? null : id));
          else router.push(`/report/regions?open=${id}`);
        }}
        className="h-[300px] min-[420px]:h-[340px] sm:h-[400px] lg:h-[380px]"
      />
      {hovered ? <FloatingCard anchor={hovered.anchor}>{feedback(hovered.id)}</FloatingCard> : null}
      {tapped ? (
        <div className="w-full max-w-[420px] rounded-card bg-surface p-5" aria-live="polite">
          {feedback(tapped)}
          <TextLink href={`/report/regions?open=${tapped}`} className="mt-1 text-[14px]">
            See everything on this muscle <Icon name="arrow-right" />
          </TextLink>
        </div>
      ) : null}
      <figcaption className="flex flex-col items-center gap-1 text-center">
        <span className="text-[15px] font-medium text-ink">Your weekly sets against each muscle&apos;s target</span>
        <BodyMapLegend counts={countStatuses(regions)} />
        <span className="text-[14px] leading-[22px] text-ink-3">
          <span className="pointer-coarse:hidden">Hover over</span>
          <span className="hidden pointer-coarse:inline">Tap</span> a muscle for feedback.
        </span>
      </figcaption>
    </figure>
  );
}
