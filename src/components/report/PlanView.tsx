"use client";

import { ChangeRows } from "./ChangeRows";
import { EvidenceList } from "./Evidence";
import { Blocks, Button, Icon, TextLink } from "@/components/ui";
import { requestReview } from "@/report/requestReview";
import { useReadyReport } from "@/report/ReportContext";
import {
  effectLabel,
  METRIC_LABEL,
  METRICS,
  projectChanges,
  scoreTone,
  type Recommendation,
} from "@/report/view";
import { useEffect, useId, useMemo, useState } from "react";
import { recAnchor } from "./recAnchor";

const ORIGIN_LABEL: Record<NonNullable<Recommendation["origin"]>, string> = {
  kept: "Rules, kept by Claude",
  edited: "Edited by Claude",
  added: "Added by Claude",
  rules: "From the rules",
};

/** Who wrote this list: the rules alone, or the rules after Claude's review. */
function ReviewPanel() {
  const { brief, reviewStatus, hevy, physique } = useReadyReport();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (reviewStatus.state === "reviewed") {
    const { summary, dropped, rejected } = reviewStatus;
    return (
      <section aria-labelledby="claude-review" className="rounded-card bg-surface p-5 md:p-7">
        <h2 id="claude-review" className="hg-h2">
          Claude&apos;s review
        </h2>
        <p className="mt-2 max-w-[720px] text-ink">{summary}</p>
        {rejected.length > 0 ? (
          <p className="mt-2 max-w-[720px] text-[14px] leading-[22px] text-ink-3">
            {rejected.length === 1 ? "One of these edits" : `${rejected.length} of these edits`} didn&apos;t pass the
            safety limits, so the list below differs slightly.
          </p>
        ) : null}
        {dropped.length + rejected.length > 0 ? (
          <details className="mt-2 text-[14px] leading-[22px]">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent hover:text-accent-hover">
              What was left out
            </summary>
            <ul className="flex flex-col gap-2 text-ink-2">
              {dropped.map((item) => (
                <li key={`dropped-${item.headline}`}>
                  <span className="text-ink">{item.headline}.</span> {item.reason}
                </li>
              ))}
              {rejected.map((item) => (
                <li key={`rejected-${item.headline}`}>
                  <span className="text-ink">{item.headline}.</span> Claude suggested this, but {item.reason}.
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    );
  }
  if (hevy.demo) return null;

  async function review() {
    setBusy(true);
    setError(null);
    try {
      await requestReview(brief);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Claude's review didn't come back.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-card bg-surface p-5 md:p-7">
      <div className="max-w-[560px]">
        <p className="text-ink">These come from fixed rules, not yet reviewed for you.</p>
        <p className="mt-1 text-[14px] leading-[22px] text-ink-3">
          Claude can check them against {physique?.status === "graded" ? "your photo read, " : ""}your lifts and your
          exercise order. This sends your training summary to Anthropic.
        </p>
        {error ? (
          <p role="alert" className="mt-2 text-[14px] leading-[22px] text-warn">
            {error}
          </p>
        ) : null}
      </div>
      <Button variant="secondary" onClick={review} disabled={busy}>
        {busy ? "Reviewing…" : "Review with Claude"}
      </Button>
    </section>
  );
}

function RecommendationCard({
  rec,
  position,
  expanded,
  selected,
  onToggle,
  onInclude,
  onRemove,
  onDismiss,
}: {
  rec: Recommendation;
  position: number;
  expanded: boolean;
  selected: boolean;
  onToggle: () => void;
  onInclude: () => void;
  onRemove: () => void;
  onDismiss: () => void;
}) {
  const panelId = useId();
  return (
    <article
      id={recAnchor(rec.id)}
      tabIndex={-1}
      className={`scroll-mt-20 rounded-card border bg-surface outline-none ${selected ? "border-accent" : "border-transparent"}`}
    >
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="group flex min-h-14 w-full items-center gap-4 rounded-card px-5 py-5 text-left transition-colors hover:bg-raised md:px-7"
        >
          <span className="min-w-0 flex-1">
            <span className="hg-h3 block text-ink">{rec.headline}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-4 text-[14px] font-normal leading-[22px]">
              {selected ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-accent">
                  <Icon name="check" className="h-4 w-4" /> In your plan
                </span>
              ) : position === 0 ? (
                <span className="font-medium text-accent">Start here</span>
              ) : null}
              <span className="text-ink-2">{effectLabel(rec)}</span>
              {rec.origin ? <span className="text-ink-3">{ORIGIN_LABEL[rec.origin]}</span> : null}
            </span>
          </span>
          <Icon
            name="chevron-down"
            className={`text-ink-3 transition-transform duration-200 group-hover:text-ink motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div id={panelId} hidden={!expanded} className="px-5 pb-6 pt-1 md:px-7 md:pb-7">
        <p className="text-ink">{rec.action}.</p>
        <p className="mt-1 text-[14px] leading-[22px] text-ink-3">
          {rec.sessionImpact}
        </p>
        <div className="mt-5">
          <ChangeRows rows={rec.rows} />
        </div>
        {rec.evidence.length > 0 ? (
          <div className="mt-5">
            <h3 className="font-semibold text-ink">The numbers behind it</h3>
            <div className="mt-2">
              <EvidenceList items={rec.evidence} />
            </div>
          </div>
        ) : null}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <h3 className="font-semibold text-ink">Why this helps</h3>
            <p className="mt-1 text-[15px] leading-[24px] text-ink-2">{rec.why}</p>
          </div>
          <div>
            <h3 className="font-semibold text-ink">Trade-off</h3>
            <p className="mt-1 text-[15px] leading-[24px] text-ink-2">{rec.tradeOff}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          {selected ? (
            <Button variant="secondary" onClick={onRemove}>
              Remove from my plan
            </Button>
          ) : (
            <>
              <Button onClick={onInclude}>Include in my plan</Button>
              <Button variant="ghost" onClick={onDismiss}>
                Not for me
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export function PlanView() {
  const { recommendations, choices, setChoices, scoring, grade } = useReadyReport();
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(recommendations[0] ? [recommendations[0].id] : []),
  );
  const [reviewOpen, setReviewOpen] = useState(false);
  const [lastDismissed, setLastDismissed] = useState<string | null>(null);

  // The router commits the URL after first render, so read the hash a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const hash = window.location.hash.slice(1);
      const rec = recommendations.find((item) => recAnchor(item.id) === hash);
      if (!rec) return;
      setExpanded((current) => new Set(current).add(rec.id));
      const target = document.getElementById(hash);
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [recommendations]);

  const ids = new Set(recommendations.map((rec) => rec.id));
  const selectedIds = choices.selected.filter((id) => ids.has(id));
  const dismissedIds = new Set(choices.dismissed.filter((id) => ids.has(id)));
  const visible = recommendations.filter((rec) => !dismissedIds.has(rec.id));
  const dismissed = recommendations.filter((rec) => dismissedIds.has(rec.id));
  const selected = recommendations.filter((rec) => selectedIds.includes(rec.id));

  const projection = useMemo(() => {
    const changes = recommendations
      .filter((rec) => choices.selected.includes(rec.id))
      .flatMap((rec) => rec.changes);
    if (changes.length === 0) return null;
    return projectChanges(scoring, changes);
  }, [recommendations, choices.selected, scoring]);

  function update(next: { selected?: string[]; dismissed?: string[] }) {
    setChoices({
      selected: next.selected ?? choices.selected,
      dismissed: next.dismissed ?? choices.dismissed,
    });
  }

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (recommendations.length === 0) {
    return (
      <div className="max-w-[720px]">
        <h1 className="hg-h1">Your split is at its balance point.</h1>
        <p className="mt-3 text-ink-2">
          Nothing is worth changing right now. Keep logging workouts so progression can
          be tracked, and check back after your next training block.
        </p>
        <div className="mt-6">
          <ReviewPanel />
        </div>
        <TextLink href="/report/regions" className="mt-4">
          Review your muscle regions <Icon name="arrow-right" />
        </TextLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <section>
        <h1 className="hg-h1">Small changes. Clear priorities.</h1>
        <p className="mt-4 max-w-[640px] text-[17px] leading-[27px] text-ink-2">Start with one change and review how it fits your training.</p>
        <p className="mt-1 text-[15px] leading-[24px] text-ink-3">
          This plan does not modify your Hevy routines. Make the changes in Hevy when you&apos;re ready.
        </p>
      </section>

      <ReviewPanel />

      <div className="flex flex-col gap-3">
        {visible.map((rec) => (
          <RecommendationCard
            key={rec.id}
            rec={rec}
            position={recommendations.indexOf(rec)}
            expanded={expanded.has(rec.id)}
            selected={selectedIds.includes(rec.id)}
            onToggle={() => toggle(rec.id)}
            onInclude={() => update({ selected: [...selectedIds, rec.id] })}
            onRemove={() => update({ selected: selectedIds.filter((id) => id !== rec.id) })}
            onDismiss={() => {
              update({ dismissed: [...dismissedIds, rec.id] });
              setLastDismissed(rec.id);
            }}
          />
        ))}
      </div>

      {dismissed.length > 0 ? (
        <section aria-label="Dismissed suggestions" className="flex flex-col gap-1">
          {dismissed.map((rec) => (
            <div
              key={rec.id}
              className="flex min-h-12 items-center justify-between gap-4 rounded-control bg-surface px-4 text-[14px] text-ink-3"
            >
              <span>
                Dismissed: <span className="text-ink-2">{rec.headline}</span>
              </span>
              <button
                type="button"
                onClick={() => update({ dismissed: [...dismissedIds].filter((id) => id !== rec.id) })}
                className="inline-flex min-h-11 items-center px-2 font-medium text-accent hover:text-accent-hover"
              >
                Undo
              </button>
            </div>
          ))}
          <p className="sr-only" aria-live="polite">
            {lastDismissed ? "Suggestion dismissed. Undo is available." : ""}
          </p>
        </section>
      ) : null}

      <section aria-labelledby="selected-plan" className="rounded-card bg-surface p-5 md:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="selected-plan" className="hg-h2">
              My selected changes
            </h2>
            <p className="mt-1 text-ink" aria-live="polite">
              {selected.length === 0 ? "Nothing selected yet" : `${selected.length} selected`}
            </p>
          </div>
          <Button
            variant="secondary"
            disabled={selected.length === 0}
            aria-expanded={reviewOpen}
            onClick={() => setReviewOpen((open) => !open)}
          >
            {reviewOpen ? "Hide selected plan" : "Review selected plan"}
          </Button>
        </div>

        {projection ? (
          <div className="mt-4">
            <p className="text-[14px] leading-[22px] text-ink-3">Estimated with these changes</p>
            <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-3">
              {METRICS.map((metric) => {
                const before = grade[metric].score.toFixed(1);
                const after = projection[metric].toFixed(1);
                return (
                  <div key={metric} className="grid grid-cols-[1fr_auto] items-baseline gap-y-1.5">
                    <dt className="text-ink-2">{METRIC_LABEL[metric]}</dt>
                    <dd className="flex items-center gap-1.5 text-[15px] tabular-nums text-ink-3">
                      {before === after ? null : (
                        <>
                          {before} <Icon name="arrow-right" className="h-3.5 w-3.5" />
                          <span className="sr-only">to</span>
                        </>
                      )}
                      <span className="hg-score hg-score-sm text-ink">{after}</span>
                    </dd>
                    <dd className="col-span-2" aria-hidden>
                      <Blocks count={10} value={projection[metric]} tone={scoreTone(projection[metric])} />
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}

        {reviewOpen && selected.length > 0 ? (
          <ol className="mt-5 flex list-decimal flex-col gap-2 border-t border-line pl-5 pt-4 text-[15px] leading-[24px] text-ink-2">
            {selected.flatMap((rec) =>
              rec.rows.map((row, index) => (
                <li key={`${rec.id}-${index}`}>
                  <span className="text-ink">{row.dayTitle}:</span>{" "}
                  {row.order
                    ? `new order: ${row.order.to.join(", ")}`
                    : row.resume
                    ? "do it once a week again"
                    : row.toDayTitle
                    ? `move ${row.current?.name} to ${row.toDayTitle}`
                    : row.current && row.suggested && row.current.name !== row.suggested.name
                      ? `replace ${row.current.name} with ${row.suggested.name} (${row.suggested.sets} sets)`
                      : row.current && row.suggested
                        ? `${row.current.name} from ${row.current.sets} to ${row.suggested.sets} sets`
                        : `add ${row.suggested?.name} (${row.suggested?.sets} sets)`}
                </li>
              )),
            )}
          </ol>
        ) : null}

        <p className="mt-4 text-[13px] leading-[20px] text-ink-3">
          Selections are saved in this browser tab until you close it. Estimates come from the same scoring engine and
          are not guarantees.
        </p>
      </section>
    </div>
  );
}
