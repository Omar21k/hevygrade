"use client";

import { scoreTone } from "@/report/view";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { paintOverall, type PlatePaint } from "./overallPaint";
import { CAMERA_DISTANCE, CLIP_H, CLIP_W, FOV_DEG, RIM_HALF, RIM_INNER } from "./plateMotion";
import { ScoreRing } from "./ScoreRing";

export type PlateClip = "coverage" | "growth-up" | "growth-flat" | "recovery" | "overall";

export const clipSrc = (clip: PlateClip) => `/reveal/${clip}.mp4`;

/** clip: footage plays. count: the rim fills. land: iron fades, the ring settles. leave: back to iron. */
type Phase = "clip" | "count" | "land" | "done" | "leave";

const LAND_MS = 700;
export const LEAVE_MS = 520;
/** Give up on the footage and go straight to the score if it hasn't started by now. */
const START_TIMEOUT_MS = 2500;
const END_TIMEOUT_MS = 9000;

/** A plate's radius once it faces you, as a share of half the clip's height. */
const PLATE = 1 / (Math.tan((FOV_DEG * Math.PI) / 360) * (CAMERA_DISTANCE - RIM_HALF));
const RIM_MASK = `radial-gradient(circle closest-side, transparent ${RIM_INNER * PLATE * 100 - 0.4}%, #000 ${RIM_INNER * PLATE * 100}%, #000 ${PLATE * 100 + 1}%, transparent ${PLATE * 100 + 1.4}%)`;
const EDGE_FADE: CSSProperties = {
  maskImage: "linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent)",
  maskComposite: "intersect",
  WebkitMaskImage: "linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent)",
  WebkitMaskComposite: "source-in",
};

const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (from: number, to: number, x: number) => from + (to - from) * x;

const COLOR_VAR = { good: "--mint", warn: "--yellow" } as const;

/**
 * The score reveal: an iron plate turns to face you and its rim becomes the score ring. The footage is
 * the same for everyone; the colors and the number are drawn live from the real score.
 */
export function PlateReveal({
  clip,
  score,
  size = 204,
  countMs = 1400,
  plates,
  instant,
  leaving,
  onLanded,
}: {
  clip: PlateClip;
  score: number;
  size?: number;
  countMs?: number;
  /** Overall only: the scores on the three plates, back to front. */
  plates?: number[];
  /** Show the finished ring right away (reduced motion, or already seen). */
  instant: boolean;
  leaving: boolean;
  onLanded: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(instant ? "done" : "clip");
  const [progress, setProgress] = useState(0);
  /** No footage to show: count up on the plain ring instead. */
  const [plain, setPlain] = useState(instant);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [height, setHeight] = useState(300);

  const current: Phase = leaving && phase === "done" && !plain ? "leave" : phase;

  const enter = useCallback((next: Phase) => {
    setProgress(0);
    setPhase(next);
  }, []);
  const giveUp = useCallback(() => {
    setPlain(true);
    enter("count");
  }, [enter]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => setHeight(stage.offsetHeight));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (phase === "done") onLanded();
  }, [phase, onLanded]);

  // Play the footage, with a way out if the browser won't.
  useEffect(() => {
    const video = videoRef.current;
    if (phase !== "clip" || !video) return;
    let active = true;
    video.play().catch((error: unknown) => {
      // React re-running the effect interrupts play(); that isn't the browser refusing it.
      if (active && !(error instanceof DOMException && error.name === "AbortError")) giveUp();
    });
    const start = window.setTimeout(() => {
      if (video.currentTime === 0) giveUp();
    }, START_TIMEOUT_MS);
    const end = window.setTimeout(giveUp, END_TIMEOUT_MS);
    return () => {
      active = false;
      window.clearTimeout(start);
      window.clearTimeout(end);
    };
  }, [phase, giveUp]);

  // Everything after the footage runs on one clock.
  useEffect(() => {
    if (current === "clip" || current === "done") return;
    const duration = current === "count" ? countMs : current === "land" ? LAND_MS : LEAVE_MS;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const next = Math.min(1, Math.max(0, (now - start) / duration));
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
      else if (current === "count") enter("land");
      else if (current === "land") enter("done");
    });
    return () => cancelAnimationFrame(frame);
  }, [current, countMs, enter]);

  useEffect(() => {
    if (phase === "done") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") enter("done");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, enter]);

  // Overall: keep the three rims painted in time with the footage.
  const plateKey = plates?.join();
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!plateKey || !video || !canvas || !ctx) return;
    const styles = getComputedStyle(canvas);
    const paints: PlatePaint[] = plateKey.split(",").map((value) => ({
      score: Number(value),
      color: styles.getPropertyValue(COLOR_VAR[scoreTone(Number(value))]).trim(),
    }));
    let frame = 0;
    const draw = () => {
      paintOverall(ctx, video.currentTime, paints);
      if (!video.ended) next();
    };
    // Paint for the frame that is really on screen where the browser can say which one that is.
    const next = () => {
      if ("requestVideoFrameCallback" in video) {
        frame = video.requestVideoFrameCallback((_, meta) => {
          paintOverall(ctx, meta.mediaTime, paints);
          next();
        });
      } else {
        frame = requestAnimationFrame(draw);
      }
    };
    paintOverall(ctx, video.currentTime, paints);
    next();
    return () => {
      if ("cancelVideoFrameCallback" in video) video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
    };
  }, [plateKey, plain]);

  // morph: 0 = the iron rim, 1 = the ring on the page.
  const morph =
    current === "done" ? 1
    : current === "land" ? (plain ? 1 : easeInOut(progress))
    : current === "leave" ? 1 - easeInOut(Math.min(1, progress * 1.25))
    : plain ? 1
    : 0;
  const fill = current === "clip" ? 0 : current === "count" ? score * easeOut(progress) : score;
  const rim = (height / 2) * PLATE;
  const radius = mix(rim * ((1 + RIM_INNER) / 2), size / 2 - 7, morph);
  const stroke = mix(rim * (1 - RIM_INNER), 14, morph);
  const scale = radius / (rim * ((1 + RIM_INNER) / 2));
  const landed = current === "land" || current === "done";
  // The iron dims first, then the number comes up on it.
  const dim = current === "clip" ? 0 : current === "count" ? Math.min(1, progress * 9) : 1;
  const numberOpacity = current === "count" ? Math.min(1, Math.max(0, progress * 9 - (plain ? 0 : 0.5))) : dim;
  const leaveFade = current === "leave" ? 1 - Math.max(0, progress * 3 - 2) : 1;
  const tone = scoreTone(score) === "good" ? "text-good" : "text-warn";
  const filledTurn = `conic-gradient(#000 ${fill * 10}%, transparent ${fill * 10}%)`;

  return (
    <div
      className="relative -mx-5 w-[calc(100%+2.5rem)] overflow-hidden transition-[height] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none md:-mx-8 md:w-[calc(100%+4rem)]"
      style={{ height: landed ? size + 20 : height, transitionDuration: `${current === "leave" ? LEAVE_MS * 0.7 : LAND_MS}ms` }}
      data-phase={current}
    >
      <div
        ref={stageRef}
        className="absolute left-1/2 top-1/2 h-[300px] -translate-x-1/2 -translate-y-1/2 md:h-[360px]"
        style={{ aspectRatio: `${CLIP_W} / ${CLIP_H}`, opacity: leaveFade }}
      >
        {plain ? null : (
          <div className="absolute inset-0 isolate" style={{ ...EDGE_FADE, opacity: 1 - morph, transform: `scale(${scale})` }}>
            {/* Browsers differ slightly on how dark video black is; the page color always wins over it. */}
            <div className="absolute inset-0 bg-bg" />
            <video
              ref={videoRef}
              className="absolute inset-0 h-full w-full mix-blend-lighten"
              src={clipSrc(clip)}
              width={CLIP_W}
              height={CLIP_H}
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              aria-hidden
              tabIndex={-1}
              onEnded={() => setPhase((now) => (now === "clip" ? "count" : now))}
              onError={giveUp}
            />
            {plates ? (
              <canvas ref={canvasRef} width={CLIP_W} height={CLIP_H} className="absolute inset-0 h-full w-full mix-blend-multiply" />
            ) : null}
            {/* The same rim in white paint, tinted with the score's color and wiped in clockwise. */}
            <div
              className={tone}
              style={{
                position: "absolute",
                inset: 0,
                background: "url(/reveal/enamel.webp) center / 100% 100%, currentColor",
                backgroundBlendMode: "multiply",
                maskImage: `${RIM_MASK}, ${filledTurn}`,
                maskComposite: "intersect",
                WebkitMaskImage: `${RIM_MASK}, ${filledTurn}`,
                WebkitMaskComposite: "source-in",
              }}
            />
            {/* The iron goes dark behind the number. */}
            <div
              className="absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                height: `${RIM_INNER * PLATE * 100 - 1.5}%`,
                opacity: dim,
                background: "radial-gradient(circle closest-side, var(--bg) 45%, color-mix(in srgb, var(--bg) 84%, transparent) 75%, color-mix(in srgb, var(--bg) 62%, transparent))",
              }}
            />
          </div>
        )}
        <div className="absolute inset-0 grid place-items-center">
          <div className="[grid-area:1/1]" style={{ opacity: Math.min(1, morph * 3) }}>
            <ScoreRing fill={fill} score={score} radius={radius} stroke={stroke} />
          </div>
          <div
            aria-hidden
            className="flex flex-col items-center [grid-area:1/1]"
            style={{ opacity: numberOpacity, transform: `scale(${radius / (size / 2 - 7)})` }}
          >
            <span className={`hg-score ${tone}`} style={{ fontSize: size * 0.38, lineHeight: 1 }}>
              {fill.toFixed(1)}
            </span>
            <span className="text-[14px] leading-[20px] text-ink-3" style={{ opacity: morph }}>
              out of 10</span>
          </div>
        </div>
      </div>
      {phase === "done" ? (
        <span className="sr-only">{score.toFixed(1)} out of 10</span>
      ) : (
        <button
          type="button"
          aria-label="Skip to the score"
          onClick={() => enter("done")}
          className="absolute inset-0 flex cursor-pointer items-end justify-center text-[14px] leading-[20px] text-ink-3 hover:text-ink"
        >
          <span className={`transition-opacity ${landed ? "opacity-0" : ""}`}>Skip</span>
        </button>
      )}
    </div>
  );
}

/** Words come up into focus one after another. */
export function RisingWords({ text, still }: { text: string; still: boolean }) {
  if (still) return text;
  return text.split(" ").map((word, index) => (
    <span key={index}>
      {index > 0 ? " " : ""}
      <span className="hg-word" style={{ animationDelay: `${Math.min(index * 45, 1100)}ms` }}>
        {word}
      </span>
    </span>
  ));
}
