"use client";

import { goThroughPlate } from "@/components/landing/PlateDoor";
import { TableScene } from "@/components/landing/TableScene";
import { ButtonLink } from "@/components/ui";
import { loadHevySession } from "@/hevy/session";
import { useSessionReady } from "@/report/ReportContext";
import { loadPhysique } from "@/report/state";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const LINE = "Are you leaving gains on the table?";
/** Timed so "on the table?" is typed as the table comes into view. */
const LETTER_MS = 65;
const BUTTON_AFTER_MS = 500;
/** Don't keep people waiting for the clip: this long for it to load, then again for it to move. */
const WAIT_FOR_CLIP_MS = 400;

/** Coming back from another page shows how the intro ends; loading the page again plays it again. */
let seen = false;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HomeLanding() {
  const router = useRouter();
  const ready = useSessionReady();
  const [still, setStill] = useState(() => seen);
  const [started, setStarted] = useState(false);
  const [letters, setLetters] = useState(() => (seen ? LINE.length : 0));
  const [showButton, setShowButton] = useState(() => seen);
  const [rested, setRested] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pictureRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const done = letters >= LINE.length;

  useEffect(() => {
    if (ready && loadHevySession() && loadPhysique()) router.replace("/report");
  }, [ready, router]);

  const begin = useCallback(() => setStarted(true), []);
  const rest = useCallback(() => setRested(true), []);
  const showStill = useCallback(() => setStill(true), []);

  useEffect(() => {
    const wait = window.setTimeout(begin, prefersReducedMotion() ? 0 : WAIT_FOR_CLIP_MS);
    return () => window.clearTimeout(wait);
  }, [begin]);

  useEffect(() => {
    if (!started || done) return;
    const instant = prefersReducedMotion();
    const start = performance.now();
    // The words follow the clip, so the two stay together on a slow machine. No clip, no waiting.
    let alone = false;
    const tick = window.setInterval(() => {
      const waited = performance.now() - start;
      const clip = (videoRef.current?.currentTime ?? 0) * 1000;
      if (clip === 0 && waited > WAIT_FOR_CLIP_MS) alone = true;
      const time = alone ? waited - WAIT_FOR_CLIP_MS : clip;
      setLetters((now) => (instant ? LINE.length : Math.min(LINE.length, Math.max(now, Math.ceil(time / LETTER_MS)))));
    }, 20);
    return () => window.clearInterval(tick);
  }, [started, done]);

  useEffect(() => {
    if (!done) return;
    seen = true;
    const wait = window.setTimeout(() => setShowButton(true), prefersReducedMotion() ? 0 : BUTTON_AFTER_MS);
    return () => window.clearTimeout(wait);
  }, [done]);

  return (
    <div className="relative isolate flex min-h-full flex-1 flex-col overflow-hidden bg-bg text-ink">
      <TableScene
        pictureRef={pictureRef}
        videoRef={videoRef}
        play={started}
        still={still}
        rested={rested}
        hidden={leaving}
        onReady={begin}
        onRest={rest}
        onFail={showStill}
      />
      <main
        className={`relative mx-auto flex w-full max-w-[1120px] flex-1 flex-col px-5 pb-10 pt-[clamp(28px,9svh,96px)] transition-opacity duration-300 md:px-8 lg:justify-center lg:py-10 ${leaving ? "opacity-0" : ""}`}
      >
        <p className="font-display text-[24px] font-bold tracking-[0.02em] text-brand">HEVYGRADE</p>
        <h1
          aria-label={LINE}
          className="mt-6 max-w-[6.1em] text-[50px] font-semibold leading-none tracking-[-0.045em] max-[359px]:text-[44px] sm:text-[72px] lg:max-w-[4.8em] lg:text-[80px] xl:text-[88px]"
        >
          <span aria-hidden>{LINE.slice(0, letters)}</span>
          {/* Absolutely placed: an inline box here would let a word break mid-type. */}
          <span aria-hidden className="relative">
            <span
              className={`absolute bottom-[0.28em] left-[0.08em] h-[0.74em] w-[4px] bg-ink ${done ? "motion-safe:animate-pulse" : ""}`}
            />
          </span>
          {/* The rest of the line holds its place, so nothing moves while it types. */}
          <span aria-hidden className="invisible">
            {LINE.slice(letters)}
          </span>
        </h1>
        {showButton ? (
          <ButtonLink
            href="/connect"
            className={`mt-8 min-h-14 self-start px-10 text-[18px] lg:mt-10 ${still ? "" : "hg-rise"}`}
            onNavigate={(event) => {
              const picture = pictureRef.current?.getBoundingClientRect();
              if (!picture || !goThroughPlate(picture)) return;
              event.preventDefault();
              // One frame later, so the picture is never gone before its stand-in is on screen.
              requestAnimationFrame(() => setLeaving(true));
            }}
          >
            Find out
          </ButtonLink>
        ) : (
          <div className="mt-8 h-14 lg:mt-10" aria-hidden />
        )}
      </main>
    </div>
  );
}
