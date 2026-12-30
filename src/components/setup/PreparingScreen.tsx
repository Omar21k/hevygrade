"use client";

import { Button, Wordmark } from "@/components/ui";
import { clearPendingPhotos, hasPendingPhotos, postPendingPhotos } from "@/physique/pendingAnalysis";
import { loadHevySession } from "@/hevy/session";
import { reviewSavedReport, trainingSummary } from "@/report/requestReview";
import { loadPhysique, resetReportProgress, saveLagOverrides, savePhysique } from "@/report/state";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const PHOTO_LINES = [
  "Reading your photos",
  "Analyzing chest",
  "Checking shoulders and arms",
  "Looking at your back",
  "Comparing that with your logged training",
  "Spotting what's already working",
  "Looking at gaps",
];

const REVIEW_LINES = [
  "Going through your logged sets",
  "Checking which lifts are moving",
  "Looking at what tires what",
  "Checking the order of your exercises",
  "Choosing your next moves",
];

const STEP_MS = 900;
const MIN_MS = 3200;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function PreparingScreen() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const withPhotos = hasPendingPhotos();
    if (!withPhotos && !(loadHevySession() && loadPhysique())) {
      router.replace("/photos");
      return;
    }
    const reduced = prefersReducedMotion();
    const started = performance.now();
    let timer = 0;
    timer = window.setInterval(
      () => setStep((current) => current + 1),
      reduced ? 40 : STEP_MS,
    );

    let cancelled = false;
    const finish = async () => {
      setReviewing(true);
      setStep(0);
      // The rules' plan stands on its own, so a failed review never blocks the report.
      await reviewSavedReport().catch(() => undefined);
      const wait = reduced ? 0 : Math.max(0, MIN_MS - (performance.now() - started));
      await new Promise((resolve) => window.setTimeout(resolve, wait));
      if (cancelled) return;
      clearPendingPhotos();
      router.replace("/reveal");
    };
    (async () => {
      try {
        if (!withPhotos) return await finish();
        const result = await postPendingPhotos(trainingSummary());
        if (cancelled) return;
        if (!result.ok || !result.payload.assessment) {
          throw new Error(
            result.status === 501
              ? "Photo analysis isn't set up on this server yet, so it can't read photos."
              : (result.payload.error ?? "Photo analysis came back without a read."),
          );
        }
        savePhysique({
          status: "graded",
          lagMap: result.payload.lagMap ?? {},
          findings: result.payload.findings ?? [],
          assessment: result.payload.assessment,
          views: result.views,
        });
        saveLagOverrides({});
        resetReportProgress();
        await finish();
      } catch (caught) {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : "Photo analysis failed.");
      }
    })();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [router]);

  const lines = reviewing ? REVIEW_LINES : PHOTO_LINES;
  const line = lines[step % lines.length];

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-line/70">
        <div className="mx-auto flex max-w-[1120px] items-center px-5 md:px-8">
          <Wordmark />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col items-center justify-center px-5 py-16 text-center md:px-8">
        {error ? (
          <div role="alert" className="flex flex-col items-center">
            <h1 className="hg-h1">Could not read those photos</h1>
            <p className="mt-4 text-ink-2">{error}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button onClick={() => router.push("/photos")}>Back to photos</Button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="sr-only">Putting your report together</h1>
            <p className="hg-eyebrow">Putting your report together</p>
            <p key={line} className="hg-swap mt-6 min-h-[36px] text-[26px] font-medium leading-[34px] text-ink" aria-live="polite">
              {line}…
            </p>
          </>
        )}
      </main>
    </div>
  );
}
