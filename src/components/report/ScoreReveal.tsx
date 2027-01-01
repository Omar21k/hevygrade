"use client";

import { FullSplitScore } from "./ReportDialogs";
import { Blocks, Button, DemoBadge, TestPeriodBadge, StatusLabel, Wordmark, Icon } from "@/components/ui";
import { useReport } from "@/report/ReportContext";
import { markRevealSeen } from "@/report/state";
import {
  METRIC_LABEL,
  METRIC_PROMPT,
  METRICS,
  liftsAreClimbing,
  overviewHeadline,
  scoreStatus,
  scoreTone,
  strengthReveal,
  type Metric,
  type MetricStory,
} from "@/report/view";
import { OVERALL_FLOOR_MARGIN, OVERALL_WEIGHTS, type Grade } from "@/scoring";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { clipSrc, LEAVE_MS, PlateReveal, RisingWords, type PlateClip } from "./PlateReveal";
import { StrengthsReveal } from "./StrengthsReveal";

/** The overall counts up more slowly. */
const OVERALL_COUNT_MS = 2000;

const STEPS = [...METRICS, "overall"] as const;
type Step = (typeof STEPS)[number];
const STEP_LABEL: Record<Step, string> = { ...METRIC_LABEL, overall: "Overall" };

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isStep(value: string | null): value is Step {
  return value !== null && (STEPS as readonly string[]).includes(value);
}

type RevealProps = { instant: boolean; landed: boolean; leaving: boolean; onLanded: () => void };

function MetricStage({
  metric,
  score,
  story,
  clip,
  headingRef,
  reveal,
}: {
  metric: Metric;
  score: number;
  story: MetricStory;
  clip: PlateClip;
  headingRef: RefObject<HTMLHeadingElement | null>;
  reveal: RevealProps;
}) {
  return (
    <section className="mt-10 flex flex-col items-center text-center">
      <p className="hg-label">{METRIC_LABEL[metric]}</p>
      <h1 ref={headingRef} tabIndex={-1} className="hg-h2 mt-1 outline-none">
        {METRIC_PROMPT[metric]}
      </h1>
      <div className="mt-4 w-full">
        <PlateReveal clip={clip} score={score} instant={reveal.instant} leaving={reveal.leaving} onLanded={reveal.onLanded} />
      </div>
      {reveal.landed ? (
        <div
          className={`flex w-full flex-col items-center transition-opacity duration-200 ${reveal.instant ? "" : "hg-rise"} ${reveal.leaving ? "opacity-0!" : ""}`}
        >
          <div className="mt-3 flex items-center gap-2">
            <StatusLabel tone={scoreTone(score)}>{scoreStatus(score)}</StatusLabel>
            {story.projected ? (
              <span className="rounded-full bg-raised px-2.5 py-0.5 text-[12px] leading-[18px] text-ink-2">Projected</span>
            ) : null}
          </div>
          {story.parts ? <ScoreParts parts={story.parts} /> : null}
          <p className="mt-6 max-w-[520px] text-[17px] leading-[28px] text-ink">
            <RisingWords text={story.takeaway} still={reveal.instant} />
          </p>
          {story.fullSplit ? (
            <p className="mt-4 max-w-[520px] text-ink-2">
              That&apos;s from what you logged. Your full saved split would score{" "}
              <FullSplitScore score={story.fullSplit.score} />.
            </p>
          ) : null}
          {story.opportunity ? (
            <div className="mt-6 w-full rounded-card bg-surface px-5 py-4 text-left">
              <p className="font-semibold text-ink">Main opportunity</p>
              <p className="mt-1 text-ink-2">{story.opportunity}</p>
            </div>
          ) : null}
          <p className="mt-6 text-[14px] leading-[22px] text-ink-3">{story.evidence}</p>
          <details className="mt-1 w-full max-w-[520px] text-left text-[14px] leading-[22px]">
            <summary className="mx-auto flex min-h-11 w-max cursor-pointer items-center text-accent hover:text-accent-hover">
              How this estimate works
            </summary>
            <div className="flex flex-col gap-2 rounded-card bg-surface px-5 py-4 text-ink-2">
              <p>{story.how}</p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {story.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </details>
        </div>
      ) : (
        <p className="sr-only" role="status">
          Working out your {METRIC_LABEL[metric].toLowerCase()} score
        </p>
      )}
    </section>
  );
}

/** The pieces a blended score is made of, e.g. coverage: photos 60%, training 40%. */
function ScoreParts({ parts }: { parts: NonNullable<MetricStory["parts"]> }) {
  return (
    <ul className="mt-6 grid w-full max-w-[520px] grid-cols-1 gap-2 text-left sm:grid-cols-2">
      {parts.map((part) => (
        <li key={part.label} className="rounded-card bg-surface px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-medium text-ink">
              {part.label} <span className="font-normal text-ink-3">· {part.weight}%</span>
            </span>
            <span
              className={`text-[18px] font-medium tabular-nums ${scoreTone(part.score) === "good" ? "text-good" : "text-warn"}`}
            >
              {part.score.toFixed(1)}
            </span>
          </div>
          <div className="mt-2">
            <Blocks count={10} value={part.score} tone={scoreTone(part.score)} />
          </div>
          <p className="mt-2 text-[13px] leading-[20px] text-ink-3">{part.note}</p>
        </li>
      ))}
    </ul>
  );
}

export function ScoreReveal() {
  const router = useRouter();
  const params = useSearchParams();
  const report = useReport();
  const stageParam = params.get("stage");
  const stage: "strength" | Step = isStep(stageParam) ? stageParam : "strength";
  const index = stage === "strength" ? -1 : STEPS.indexOf(stage);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const [strengthSeen, setStrengthSeen] = useState(false);
  /** Steps whose score has landed; going back shows them without replaying. */
  const [landedSteps, setLandedSteps] = useState<readonly Step[]>([]);
  const onLanded = useCallback(
    (step: Step) => setLandedSteps((steps) => (steps.includes(step) ? steps : [...steps, step])),
    [],
  );
  const markStrengthSeen = useCallback(() => setStrengthSeen(true), []);

  const [reduced] = useState(prefersReducedMotion);
  const next = index + 1 < STEPS.length ? STEPS[index + 1] : null;

  const physique = report.status === "ready" ? report.data.physique : null;

  useEffect(() => {
    if (report.status === "no-hevy") router.replace("/connect");
    else if (report.status === "ready" && !physique) router.replace("/photos");
  }, [report.status, physique, router]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [stage]);

  const readyData = report.status === "ready" ? report.data : null;
  const strengths = useMemo(
    () =>
      strengthReveal(
        readyData?.physique ?? null,
        readyData
          ? { regions: readyData.regions, logged: readyData.scoring.split.source === "logged" }
          : undefined,
      ),
    [readyData],
  );

  if (report.status !== "ready" || !physique) {
    return <div className="flex flex-1 items-center justify-center text-ink-2">Loading your scores…</div>;
  }

  const { grade, stories, hevy } = report.data;

  const clipFor = (step: Step): PlateClip =>
    step !== "growth" ? step : liftsAreClimbing(grade.growth.parts) ? "growth-up" : "growth-flat";

  function go(step: "strength" | Step) {
    router.push(step === "strength" ? "/reveal" : `/reveal?stage=${step}`, { scroll: false });
  }

  function finish() {
    markRevealSeen();
    router.push("/report");
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-5 md:px-8">
          <div className="flex items-center gap-3">
            <Wordmark />
            {hevy.demo ? <DemoBadge /> : null}
            {hevy.testPeriod ? <TestPeriodBadge period={hevy.testPeriod} /> : null}
          </div>
          <Link
            href="/report"
            onClick={() => markRevealSeen()}
            className="inline-flex min-h-11 shrink-0 items-center whitespace-pre text-[14px] text-ink-2 hover:text-ink"
          >
            Skip<span className="max-sm:sr-only"> to overview</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-5 pb-16 pt-8 md:px-8">
        {stage === "strength" ? (
          <StrengthsReveal
            reveal={strengths}
            headingRef={headingRef}
            startAtRecap={strengthSeen}
            onSeen={markStrengthSeen}
            onNext={() => go("coverage")}
          />
        ) : (
          <>
            <nav aria-label="Score categories">
              <ol className="flex items-center gap-2">
                {STEPS.map((step, position) => (
                  <li
                    key={step}
                    className="flex flex-1 flex-col gap-2"
                    aria-current={step === stage ? "step" : undefined}
                  >
                    <span
                      aria-hidden
                      className={`h-1.5 rounded-[2px] transition-colors ${position <= index ? "bg-ink" : "bg-line"}`}
                    />
                    <span
                      className={`text-[13px] font-medium leading-[18px] ${step === stage ? "text-ink" : "text-ink-3"}`}
                    >
                      {STEP_LABEL[step]}
                    </span>
                  </li>
                ))}
              </ol>
            </nav>
            <StepView
              key={stage}
              step={stage}
              index={index}
              grade={grade}
              story={stage === "overall" ? null : stories[stage]}
              clip={clipFor(stage)}
              headingRef={headingRef}
              still={reduced || landedSteps.includes(stage)}
              onLanded={onLanded}
              onBack={() => go(index === 0 ? "strength" : STEPS[index - 1])}
              onNext={() => (next ? go(next) : finish())}
            />
          </>
        )}
        {/* Fetch the next clip while this one is being read. */}
        {next && !reduced ? <video key={next} src={clipSrc(clipFor(next))} preload="auto" muted hidden aria-hidden /> : null}
      </main>
    </div>
  );
}

function StepView({
  step,
  index,
  grade,
  story,
  clip,
  headingRef,
  still,
  onLanded,
  onBack,
  onNext,
}: {
  step: Step;
  index: number;
  grade: Grade;
  /** Null for the overall, which has no story of its own. */
  story: MetricStory | null;
  clip: PlateClip;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Reduced motion, or this score was already revealed. Only read when the step opens. */
  still: boolean;
  onLanded: (step: Step) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [instant] = useState(still);
  const [landed, setLanded] = useState(still);
  const [leaving, setLeaving] = useState(false);
  const last = index === STEPS.length - 1;
  const land = useCallback(() => {
    setLanded(true);
    onLanded(step);
  }, [onLanded, step]);

  // The ring turns back into iron before the next plate comes in.
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onNext, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onNext]);

  function forward() {
    if (instant || last) return onNext();
    setLeaving(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const reveal: RevealProps = { instant, landed, leaving, onLanded: land };
  return (
    <div>
      {step === "overall" || !story ? (
        <OverallStage grade={grade} headingRef={headingRef} reveal={reveal} />
      ) : (
        <MetricStage
          metric={step}
          score={grade[step].score}
          story={story}
          clip={clip}
          headingRef={headingRef}
          reveal={reveal}
        />
      )}
      <ScoreActions index={index} last={last} ready={landed} busy={leaving} onBack={onBack} onNext={forward} />
    </div>
  );
}

function ScoreActions({
  index,
  last,
  ready,
  busy,
  onBack,
  onNext,
}: {
  index: number;
  last: boolean;
  /** Buttons wait until the score has landed. */
  ready: boolean;
  /** On the way to the next score. */
  busy: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  if (!ready) return null;

  return (
    <div className="hg-rise mt-10 flex flex-col items-center gap-3">
      <div className="flex w-full items-center justify-center gap-3">
        <Button variant="secondary" onClick={onBack}>
          <Icon name="arrow-left" /> Back
        </Button>
        <Button onClick={onNext} disabled={busy}>
          {last ? "See my next steps" : `Next: ${STEP_LABEL[STEPS[index + 1]]}`} <Icon name="arrow-right" />
        </Button>
      </div>
      <p className="text-[14px] leading-[22px] text-ink-3">
        {index + 1} of {STEPS.length}
      </p>
    </div>
  );
}

/** The last reveal: everything rolled into one number. */
function OverallStage({
  grade,
  headingRef,
  reveal,
}: {
  grade: Grade;
  headingRef: RefObject<HTMLHeadingElement | null>;
  reveal: RevealProps;
}) {
  const overall = grade.overall;
  const weighted = METRICS.reduce((sum, metric) => sum + OVERALL_WEIGHTS[metric] * grade[metric].score, 0);
  const weakest = METRICS.reduce((low, metric) => (grade[metric].score < grade[low].score ? metric : low), METRICS[0]);
  const capped = weighted - overall >= 0.1;

  return (
    <section className="mt-10 flex flex-col items-center text-center">
      <p className="hg-label">Overall</p>
      <h1 ref={headingRef} tabIndex={-1} className="hg-h2 mt-1 outline-none">
        So, where does your training land?
      </h1>
      <div className="mt-4 w-full">
        <PlateReveal
          clip="overall"
          score={overall}
          size={244}
          countMs={OVERALL_COUNT_MS}
          plates={METRICS.map((metric) => grade[metric].score)}
          instant={reveal.instant}
          leaving={reveal.leaving}
          onLanded={reveal.onLanded}
        />
      </div>
      {reveal.landed ? (
        <div className={`flex w-full flex-col items-center ${reveal.instant ? "" : "hg-rise"}`}>
          <div className="mt-3">
            <StatusLabel tone={scoreTone(overall)}>{scoreStatus(overall)}</StatusLabel>
          </div>
          <p className="mt-6 max-w-[520px] hg-h2 text-ink">
            <RisingWords text={overviewHeadline(overall)} still={reveal.instant} />
          </p>
          <ul className="mt-8 grid w-full grid-cols-3 gap-2">
            {METRICS.map((metric) => (
              <li key={metric} className="flex flex-col items-center gap-1 rounded-card bg-surface px-3 py-4">
                <span className="text-[13px] font-medium text-ink-3">{METRIC_LABEL[metric]}</span>
                <span
                  className={`hg-score hg-score-md ${
                    scoreTone(grade[metric].score) === "good" ? "text-good" : "text-warn"
                  }`}
                >
                  {grade[metric].score.toFixed(1)}
                </span>
                <span className="text-[12px] text-ink-3">{Math.round(OVERALL_WEIGHTS[metric] * 100)}% of overall</span>
              </li>
            ))}
          </ul>
          {capped ? (
            <p className="mt-4 max-w-[520px] text-[14px] leading-[22px] text-ink-3">
              Held to {overall.toFixed(1)} because {METRIC_LABEL[weakest].toLowerCase()} is at{" "}
              {grade[weakest].score.toFixed(1)}. The overall can&apos;t sit more than {OVERALL_FLOOR_MARGIN} points above
              your weakest score.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="sr-only" role="status">
          Adding up your overall score
        </p>
      )}
    </section>
  );
}

export function RevealFallback() {
  return <div className="flex flex-1 items-center justify-center text-ink-2">Loading your scores…</div>;
}
