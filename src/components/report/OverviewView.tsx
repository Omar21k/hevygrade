"use client";

import { EvidenceList } from "./Evidence";
import { Blocks, ButtonLink, Dialog, Icon, StatusLabel, TextLink, toneText } from "@/components/ui";
import { useReadyReport } from "@/report/ReportContext";
import {
  focusRegions,
  effectLabel,
  METRIC_LABEL,
  METRICS,
  lackingFromPhotos,
  overviewHeadline,
  overviewSubline,
  scoreStatus,
  scoreTone,
  volumeAxisMax,
  type Metric,
} from "@/report/view";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BodyMap, BodyMapLegend } from "./BodyMap";
import { ChangeRows } from "./ChangeRows";
import { OverallExplanation, ReportDetailsPanel, ScoreExplanation } from "./ReportDialogs";
import { recAnchor } from "./recAnchor";
import { countStatuses, formatSets, statusTone } from "./regionDisplay";

function cardDetail(metric: Metric, data: ReturnType<typeof useReadyReport>): string {
  if (metric === "coverage") {
    const lacking = data.regions.filter(lackingFromPhotos);
    const photos = data.regions.some((row) => row.photo.kind !== "no-photos");
    if (photos) {
      if (lacking.length === 0) return "Photos don't show a clear lag";
      return lacking.length === 1 ? `${lacking[0].name} behind in photos` : `${lacking.length} muscles behind in photos`;
    }
    const below = data.regions.filter((row) => row.status === "below-target").length;
    if (below === 0) return "Every muscle on target";
    return `${below} area${below === 1 ? "" : "s"} below target`;
  }
  if (metric === "growth") {
    return data.stories.growth.projected ? "Projected from routines" : `From ${data.hevy.workoutCount} logged workouts`;
  }
  return data.stories.recovery.fullSplit ? "From what you logged" : "Estimated from your schedule";
}

const PROOF = new Set(["Photos", "Your goal", "Your logs", "Trend"]);

function ScoreRow({
  metric,
  data,
  onOpen,
}: {
  metric: Metric;
  data: ReturnType<typeof useReadyReport>;
  onOpen: () => void;
}) {
  const score = data.grade[metric].score;
  const tone = scoreTone(score);
  const fullSplit = metric === "recovery" ? data.stories.recovery.fullSplit : undefined;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="group flex w-full items-center gap-5 px-5 py-4 text-left transition-colors hover:bg-raised md:px-7"
    >
      <span className="min-w-0 flex-1">
        <span className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 md:grid-cols-[180px_1fr_56px]">
          <span>
            <span className="block text-[17px] font-semibold leading-[24px] text-ink">{METRIC_LABEL[metric]}</span>
            <span className="block text-[14px] leading-[20px] text-ink-3">{cardDetail(metric, data)}</span>
          </span>
          <span className={`hg-score text-right md:order-3 ${toneText(tone)}`}>{score.toFixed(1)}</span>
          <span className="col-span-2 md:order-2 md:col-span-1">
            <Blocks count={10} value={score} tone={tone} animate className="h-4" />
          </span>
        </span>
        {fullSplit ? (
          <span className="mt-3 grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1.5 text-[14px] leading-[20px] text-ink-2 md:grid-cols-[180px_1fr_56px]">
            Your full saved split
            <span className={`text-right text-[17px] font-semibold tabular-nums md:order-3 ${toneText(scoreTone(fullSplit.score))}`}>
              {fullSplit.score.toFixed(1)}
            </span>
            <span className="col-span-2 opacity-60 md:order-2 md:col-span-1">
              <Blocks count={10} value={fullSplit.score} tone={scoreTone(fullSplit.score)} animate className="h-2" />
            </span>
          </span>
        ) : null}
        <span className="sr-only">
          . {scoreStatus(score)}, out of 10. Open details.
        </span>
      </span>
      <Icon name="chevron-right" className="text-ink-3 transition-colors group-hover:text-ink" />
    </button>
  );
}

export function OverviewView() {
  const router = useRouter();
  const data = useReadyReport();
  const { grade, regions, recommendations } = data;
  const [openMetric, setOpenMetric] = useState<Metric | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [overallOpen, setOverallOpen] = useState(false);
  const focus = focusRegions(regions);
  const axisMax = volumeAxisMax(regions);
  const fromPhotos = regions.some((row) => row.photo.kind !== "no-photos");
  const fills = Object.fromEntries(regions.map((row) => [row.id, row.status]));
  const [first, ...rest] = recommendations;

  return (
    <div className="flex flex-col gap-16 md:gap-20">
      <section>
        <h1 className="hg-h1">
          {/* Two short sentences: break between them, never inside one that fits. */}
          {overviewHeadline(grade.overall)
            .split(/(?<=\.) /)
            .map((sentence) => (
              <span key={sentence} className="mr-[0.22em] inline-block">
                {sentence}{" "}
              </span>
            ))}
        </h1>
        <p className="mt-3 max-w-[720px] text-[17px] leading-[27px] text-ink-2">
          {overviewSubline(regions, recommendations)}
        </p>
        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
        <div>
          <div className="rounded-card bg-surface">
            <button
              type="button"
              onClick={() => setOverallOpen(true)}
              aria-haspopup="dialog"
              className="group flex w-full items-end gap-5 rounded-t-card px-5 pb-6 pt-7 text-left transition-colors hover:bg-raised md:gap-7 md:px-7"
            >
              <span className={`hg-score hg-score-xl ${toneText(scoreTone(grade.overall))}`}>
                {grade.overall.toFixed(1)}
              </span>
              <span className="min-w-0 flex-1 pb-1">
                <span className="block text-[17px] font-semibold leading-[26px] text-ink">
                  Overall<span className="max-sm:sr-only">, out of 10</span>
                </span>
                <span className="block text-ink-2">{scoreStatus(grade.overall)}</span>
              </span>
              <Icon name="chevron-right" className="mb-2 text-ink-3 transition-colors group-hover:text-ink" />
              <span className="sr-only">How the overall score is calculated.</span>
            </button>
            <ul className="divide-y divide-line border-t border-line">
              {METRICS.map((metric) => (
                <li key={metric}>
                  <ScoreRow metric={metric} data={data} onOpen={() => setOpenMetric(metric)} />
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            aria-haspopup="dialog"
            className="mt-2 inline-flex min-h-11 items-center text-[14px] text-accent hover:text-accent-hover"
          >
            How scores work
          </button>
        </div>

        <figure className="flex flex-col items-center justify-center gap-4">
          <BodyMap
            fills={fills}
            onPick={(id) => router.push(`/report/regions?open=${id}`)}
            className="h-[300px] min-[420px]:h-[340px] sm:h-[400px] lg:h-[380px]"
          />
          <figcaption className="flex flex-col items-center gap-1 text-center">
            <span className="text-[15px] font-medium text-ink">Your weekly sets against each muscle&apos;s target</span>
            <BodyMapLegend counts={countStatuses(regions)} />
          </figcaption>
        </figure>
        </div>
      </section>

      <section aria-labelledby="next-move">
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <h2 id="next-move" className="hg-h2">
            {recommendations.length > 1 ? "Your next moves" : "Your next move"}
          </h2>
          {first ? (
            <TextLink href="/report/plan">
              View your plan <Icon name="arrow-right" />
            </TextLink>
          ) : null}
        </div>
        {first ? (
          <>
            <article className="mt-4 grid grid-cols-1 gap-x-10 gap-y-6 rounded-card bg-surface p-5 md:p-7 lg:grid-cols-2">
              <div className="flex flex-col items-start">
                <p className="text-[14px] font-medium leading-[22px] text-accent">Start here</p>
                <h3 className="hg-h2 mt-1">{first.headline}</h3>
                <p className="mt-3 text-ink-2">{first.action}.</p>
                <p className="mt-1 text-[14px] leading-[22px] text-ink-3">{first.sessionImpact}</p>
                <p className="mt-4 text-[15px] leading-[24px] text-ink">{effectLabel(first)}</p>
                <ButtonLink href={`/report/plan#${recAnchor(first.id)}`} className="mt-5">
                  See the full change <Icon name="arrow-right" />
                </ButtonLink>
              </div>
              <div className="self-center">
                <ChangeRows rows={first.rows.slice(0, 2)} />
              </div>
              {first.evidence.length > 0 ? (
                <div className="border-t border-line pt-5 lg:col-span-2">
                  <EvidenceList items={first.evidence.filter((item) => PROOF.has(item.label))} />
                </div>
              ) : null}
            </article>
            {rest.length > 0 ? (
              <ol start={2} className="mt-3 divide-y divide-line rounded-card bg-surface">
                {rest.map((rec) => {
                  const proof = rec.evidence.find((item) => item.label === "Your logs") ?? rec.evidence[0];
                  return (
                    <li key={rec.id}>
                      <Link
                        href={`/report/plan#${recAnchor(rec.id)}`}
                        className="group flex items-center gap-5 px-5 py-5 transition-colors hover:bg-raised md:px-7"
                      >
                        <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-10 gap-y-2 lg:grid-cols-2">
                          <span>
                            <span className="hg-h3 block text-ink">{rec.headline}</span>
                            <span className="mt-1 block text-[15px] leading-[24px] text-ink-2">{rec.action}.</span>
                          </span>
                          <span className="text-[14px] leading-[22px]">
                            {proof ? <span className="block text-ink-3">{proof.text}</span> : null}
                            <span className="mt-1 block text-ink-2">{effectLabel(rec)}</span>
                          </span>
                        </span>
                        <Icon name="chevron-right" className="text-ink-3 transition-colors group-hover:text-ink" />
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </>
        ) : (
          <div className="mt-4 rounded-card bg-surface p-5 md:p-7">
            <p className="hg-h3">Keep doing what you&apos;re doing.</p>
            <p className="mt-2 max-w-[640px] text-ink-2">
              No single change improves your balance enough to recommend right now. Keep logging workouts so progression
              can be tracked, and revisit after your next training block.
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="focus">
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <h2 id="focus" className="hg-h2">
            Where to focus
          </h2>
          <TextLink href="/report/regions">
            All muscle regions <Icon name="arrow-right" />
          </TextLink>
        </div>
        <p className="mt-1 max-w-[640px] text-[15px] leading-[24px] text-ink-2">
          {fromPhotos
            ? "What your photos show as behind, with your logged sets as the likely cause."
            : "The muscles your training leaves furthest from their weekly target."}{" "}
          Glutes, calves and forearms only show up here if you set them as a goal.
        </p>
        {focus.length > 0 ? (
          <ul className="mt-4 divide-y divide-line rounded-card bg-surface">
            {focus.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/report/regions?open=${row.id}`}
                  className="group flex items-center gap-5 px-5 py-5 transition-colors hover:bg-raised md:px-7"
                >
                  <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-10 gap-y-3 lg:grid-cols-2">
                    <span>
                      <span className="hg-h3 block text-ink">{row.name}</span>
                      <span className="mt-1 block text-[15px] leading-[24px] text-ink-2">{row.assessment}</span>
                    </span>
                    <span className="flex flex-col justify-center gap-2">
                      <Blocks
                        count={axisMax}
                        value={row.effectiveSets}
                        band={{ min: row.targetMin, max: row.targetMax }}
                        tone={statusTone(row.status)}
                      />
                      <span className="flex flex-wrap items-baseline justify-between gap-x-4 text-[14px] leading-[22px]">
                        <span className="tabular-nums text-ink-3">
                          <span className="font-medium text-ink">{formatSets(row.effectiveSets)}</span> sets a week, target{" "}
                          {row.targetMin}–{row.targetMax}
                        </span>
                        <StatusLabel tone={statusTone(row.status)}>{row.summary}</StatusLabel>
                      </span>
                    </span>
                  </span>
                  <Icon name="chevron-right" className="text-ink-3 transition-colors group-hover:text-ink" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-card bg-surface px-5 py-5 text-ink-2 md:px-7">
            Every muscle is within or above its weekly target.
          </p>
        )}
      </section>

      <footer className="flex flex-col gap-1 border-t border-line pt-6 text-[14px] leading-[22px] sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          aria-haspopup="dialog"
          className="inline-flex min-h-11 items-center text-left text-ink-2 hover:text-ink"
        >
          Report details: date range · data sources · limitations
        </button>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/reveal" className="inline-flex min-h-11 items-center text-ink-2 hover:text-ink">
            Replay reveal
          </Link>
          <Link href="/photos" className="inline-flex min-h-11 items-center text-ink-2 hover:text-ink">
            Update photos
          </Link>
          <Link href="/connect" className="inline-flex min-h-11 items-center text-ink-2 hover:text-ink">
            Reconnect Hevy
          </Link>
        </div>
      </footer>

      <Dialog
        open={openMetric !== null}
        onClose={() => setOpenMetric(null)}
        title={openMetric ? METRIC_LABEL[openMetric] : ""}
      >
        {openMetric ? <ScoreExplanation metric={openMetric} data={data} /> : null}
      </Dialog>
      <Dialog open={overallOpen} onClose={() => setOverallOpen(false)} title="Overall score">
        <OverallExplanation data={data} />
      </Dialog>
      <Dialog open={detailsOpen} onClose={() => setDetailsOpen(false)} title="How scores work">
        <ReportDetailsPanel data={data} />
      </Dialog>
    </div>
  );
}
