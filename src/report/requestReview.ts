import { loadHevySession, type HevyPayload } from "@/hevy/session";
import type { PlanReview } from "@/coach/review";
import { loadLagOverrides, loadPhysique, loadReview, saveReview, withCurrentLagRules, type PhysiqueResult } from "./state";
import { trainedSplit } from "./trainedSplit";
import { buildReport } from "./view";

const inflight = new Map<string, Promise<void>>();

/**
 * Sends the one-pager to Claude and saves the answer. Two callers with the
 * same page share one request: React runs effects twice in development.
 */
export function requestReview(brief: { key: string; full: string }): Promise<void> {
  const running = inflight.get(brief.key);
  if (running) return running;
  const request = fetch("/api/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ brief: brief.full }),
  })
    .then(async (response) => {
      const payload = (await response.json().catch(() => ({}))) as { review?: PlanReview; error?: string };
      if (!response.ok || !payload.review) throw new Error(payload.error ?? "Claude's review didn't come back.");
      saveReview({ key: brief.key, review: payload.review });
    })
    .finally(() => inflight.delete(brief.key));
  inflight.set(brief.key, request);
  return request;
}

function briefFor(hevy: HevyPayload, physique: PhysiqueResult | null) {
  const overrides = loadLagOverrides();
  const lagMap = { ...(physique?.lagMap ?? {}), ...overrides };
  return buildReport({ hevy, split: trainedSplit(hevy), lagMap, physique, overrides }).brief;
}

/** Logged training on one page, to send along with photos. */
export function trainingSummary(): string | undefined {
  const hevy = loadHevySession();
  return hevy ? briefFor(hevy, null).training : undefined;
}

/** Reviews whatever is saved in this tab right now. */
export async function reviewSavedReport(): Promise<void> {
  const hevy = loadHevySession();
  if (!hevy) return;
  const brief = briefFor(hevy, withCurrentLagRules(loadPhysique()));
  if (loadReview()?.key !== brief.key) await requestReview(brief);
}
