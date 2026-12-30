"use client";

import { BodyMap, type MuscleFill } from "@/components/report/BodyMap";
import { ButtonLink } from "@/components/ui";
import { loadHevySession } from "@/hevy/session";
import { useSessionReady } from "@/report/ReportContext";
import { loadPhysique } from "@/report/state";
import type { RegionId } from "@/scoring";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const LINE = "Are you leaving gains on the table?";

/** Muscles that light up once the question lands: the usual ones people miss. */
const TEASER: Partial<Record<RegionId, MuscleFill>> = {
  chest_upper: "below-target",
  delt_rear: "below-target",
  hamstrings: "below-target",
  calves: "below-target",
};

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HomeLanding() {
  const router = useRouter();
  const ready = useSessionReady();
  const [shown, setShown] = useState("");
  const [done, setDone] = useState(false);
  const [showButton, setShowButton] = useState(false);

  useEffect(() => {
    if (ready && loadHevySession() && loadPhysique()) router.replace("/report");
  }, [ready, router]);

  useEffect(() => {
    const instant = prefersReducedMotion();
    let index = 0;
    const tick = window.setInterval(() => {
      index = instant ? LINE.length : index + 1;
      setShown(LINE.slice(0, index));
      if (index >= LINE.length) {
        window.clearInterval(tick);
        setDone(true);
      }
    }, 42);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!done) return;
    const wait = window.setTimeout(() => setShowButton(true), prefersReducedMotion() ? 0 : 1000);
    return () => window.clearTimeout(wait);
  }, [done]);

  return (
    <div className="flex min-h-full flex-1 flex-col overflow-hidden bg-bg text-ink">
      <main className="mx-auto grid w-full max-w-[1120px] flex-1 grid-cols-1 content-center items-center gap-10 px-5 py-10 md:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
        <div>
          <p className="font-display text-[24px] font-bold tracking-[0.02em] text-brand">HEVYGRADE</p>
          <h1
            aria-label={LINE}
            className="mt-6 max-w-[11ch] font-display text-[60px] font-bold leading-[0.95] sm:text-[88px] lg:text-[112px]"
          >
            <span aria-hidden>{shown}</span>
            {/* Absolutely placed: an inline box here would let a word break mid-type. */}
            <span aria-hidden className="relative">
              <span
                className={`absolute bottom-[0.1em] left-[0.03em] h-[0.74em] w-[4px] bg-ink ${done ? "motion-safe:animate-pulse" : ""}`}
              />
            </span>
            {/* The rest of the line holds its place, so nothing moves while it types. */}
            <span aria-hidden className="invisible">
              {LINE.slice(shown.length)}
            </span>
          </h1>
          {showButton ? (
            <ButtonLink href="/connect" className="hg-rise mt-10 min-h-14 px-10 text-[18px]">
              Find out
            </ButtonLink>
          ) : (
            <div className="mt-10 h-14" aria-hidden />
          )}
        </div>
        <BodyMap fills={done ? TEASER : {}} className="h-[300px] sm:h-[420px] lg:h-[480px]" />
      </main>
    </div>
  );
}
