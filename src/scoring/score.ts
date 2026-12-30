import { getExercise, tryGetExercise } from "./catalog";
import { clamp, round1, weightedMean } from "./math";
import { readinessBetween, type Readiness } from "./readiness";
import {
  REGION_IDS,
  REGION_META,
  regionScoreWeight,
  regionVerb,
  type RegionId,
} from "./regions";
import type {
  CoverageParts,
  Finding,
  Grade,
  GrowthParts,
  HistorySet,
  RegionBreakdown,
  RoutineDay,
  ScoreInput,
} from "./types";
import { perWeekOf } from "./logged";
import { describeTrend, exerciseTrend, formatDay, recentHistory } from "./trends";
import { LOGGED_WINDOW_DAYS } from "./logged";
import { analyzeVolume, regionLabel, regionTargets } from "./volume";

function coverageForRegion(
  effectiveSets: number,
  targetLow: number,
  targetHigh: number,
  priority: ScoreInput["lagMap"][RegionId],
): number {
  if (effectiveSets <= 0) {
    if (priority === "lagging") return 0;
    if (priority === "overdeveloped") return 8;
    return 3;
  }
  if (effectiveSets < targetLow) {
    const cap = priority === "lagging" ? 7 : 8.5;
    return cap * (effectiveSets / targetLow);
  }
  if (effectiveSets <= targetHigh) {
    const span = Math.max(targetHigh - targetLow, 1);
    return 8 + 2 * ((effectiveSets - targetLow) / span);
  }
  const over = (effectiveSets - targetHigh) / 4;
  return Math.max(7, 10 - over);
}

function buildBreakdown(input: ScoreInput): RegionBreakdown[] {
  const { byRegion, scoredRegions } = analyzeVolume(input.split, input.lagMap);
  return scoredRegions.map((region) => {
    const volume = byRegion.get(region);
    const targets = regionTargets(region, input.lagMap);
    const effectiveSets = volume?.effectiveSets ?? 0;
    const priority = input.lagMap[region];
    return {
      region,
      label: regionLabel(region),
      priority,
      effectiveSets: round1(effectiveSets),
      primarySets: round1(volume?.primarySets ?? 0),
      targetLow: targets.low,
      targetHigh: targets.high,
      mrv: targets.mrv,
      frequency: volume?.frequency ?? 0,
      coverageScore: round1(
        coverageForRegion(effectiveSets, targets.low, targets.high, priority),
      ),
      hasPrimary: volume?.hasPrimary ?? false,
    };
  });
}

function scoreCoverage(
  input: ScoreInput,
  regions: RegionBreakdown[],
): { score: number; findings: Finding[]; notes: string[]; parts: CoverageParts } {
  const findings: Finding[] = [];
  const notes: string[] = [];

  // Training part: does weekly work match what each muscle needs (photo priorities raise targets).
  const training = weightedMean(
    regions.map((row) => ({
      value: row.coverageScore,
      weight: regionScoreWeight(row.region, row.priority),
    })),
  );

  for (const row of regions) {
    if (row.priority === "lagging" && row.coverageScore < 6) {
      const needsPrimary = !row.hasPrimary;
      findings.push({
        id: `coverage-lag-${row.region}`,
        metric: "coverage",
        severity: row.effectiveSets < 2 ? "blocker" : "warn",
        region: row.region,
        title: `${row.label} ${regionVerb(row.region)} a priority but under-trained`,
        detail: `${row.effectiveSets} effective sets/week vs a priority target of ${row.targetLow}–${row.targetHigh}. ${
          needsPrimary
            ? "Nothing in the split is a primary movement for this region."
            : "The movement is present but weekly volume is too low."
        }`,
        suggestedChange: needsPrimary
          ? suggestionForMissingPrimary(row.region)
          : `Add 4–8 hard sets/week for ${row.label.toLowerCase()}, preferably as primary work.`,
      });
    }
  }

  const redundancy = siblingRedundancyFindings(regions);
  findings.push(...redundancy);

  if (findings.length === 0) {
    notes.push("Lagging regions are receiving stimulus in the target range.");
  }

  const trainingScore = round1(clamp(training, 0, 10));
  const photos = input.photoBalance === undefined ? null : round1(clamp(input.photoBalance, 0, 10));
  // Photos lead: how you look is 60%, training aimed at it is 40%.
  const score =
    photos === null
      ? trainingScore
      : COVERAGE_WEIGHTS.photos * photos + COVERAGE_WEIGHTS.training * trainingScore;
  return {
    score: round1(clamp(score, 0, 10)),
    findings,
    notes,
    parts: { photos, training: trainingScore },
  };
}

export const COVERAGE_WEIGHTS = { photos: 0.6, training: 0.4 } as const;

function suggestionForMissingPrimary(region: RegionId): string {
  if (region === "brachialis") {
    return "Add hammer curls (or neutral-grip curls) as primary work — supinated curls will not fix front-arm thickness.";
  }
  if (region === "chest_upper") {
    return "Add incline pressing as a primary movement, not just flat bench or flys.";
  }
  return `Add a primary exercise for ${regionLabel(region).toLowerCase()}.`;
}

function siblingRedundancyFindings(regions: RegionBreakdown[]): Finding[] {
  const findings: Finding[] = [];

  for (const row of regions) {
    if (row.priority !== "lagging" || row.hasPrimary) continue;
    const group = REGION_META[row.region].group;
    const siblings = regions.filter(
      (other) =>
        other.region !== row.region &&
        REGION_META[other.region].group === group &&
        other.primarySets >= 4,
    );
    if (siblings.length === 0) continue;

    findings.push({
      id: `coverage-redundant-${row.region}`,
      metric: "coverage",
      severity: "warn",
      region: row.region,
      title: `Sibling work is covering the wrong tissue`,
      detail: `${siblings.map((s) => s.label).join(", ")} are trained, but ${row.label.toLowerCase()} has no primary stimulus. A generic app would call the parent muscle "trained."`,
      suggestedChange: suggestionForMissingPrimary(row.region),
    });
  }

  return findings;
}

function scoreGrowth(
  input: ScoreInput,
  regions: RegionBreakdown[],
): { score: number; findings: Finding[]; notes: string[]; capped: boolean; parts: GrowthParts } {
  const findings: Finding[] = [];
  const notes: string[] = [];
  const lagging = regions.filter((row) => row.priority === "lagging");

  // Every region counts, weighted like coverage, so one lagging muscle shifts
  // growth instead of becoming the whole score.
  const growthMean = (value: (row: RegionBreakdown) => number, fallback: number) =>
    regions.length === 0
      ? fallback
      : weightedMean(
          regions.map((row) => ({ value: value(row), weight: regionScoreWeight(row.region, row.priority) })),
        );
  const volumeRatio = (row: RegionBreakdown) =>
    clamp(row.effectiveSets / Math.max(row.targetLow, 1), 0, 1);

  const volumePts = growthMean(volumeRatio, 0.75) * 4;

  // Logged frequency is an average (1.5× a week), so credit scales up to twice a week.
  const freqPts = growthMean((row) => clamp(row.frequency, 0, 2), 1.5);

  // Indirect work earns up to half credit; a dedicated primary movement earns full.
  const selectionPts =
    growthMean((row) => (row.hasPrimary ? 1 : Math.min(volumeRatio(row), 0.5)), 0.75) * 2;

  const usedHistory = Boolean(input.history && input.history.length > 0);
  let progressionPts = 0;
  if (usedHistory) {
    progressionPts = estimateProgression(input);
    if (progressionPts === UNKNOWN_PROGRESSION) {
      notes.push("Not enough repeat sessions per exercise in Hevy yet to read a progression trend.");
    }
  } else {
    notes.push("No Hevy history yet — growth is projected from the routine only and capped at 7.");
    findings.push({
      id: "growth-no-history",
      metric: "growth",
      severity: "info",
      title: "Growth is projected, not observed",
      detail:
        "Long-term growth uses load × rep trends from logged Hevy workouts. Until history is connected, this score cannot go above 7.",
    });
  }

  for (const row of lagging) {
    if (row.frequency < 1.75) {
      findings.push({
        id: `growth-freq-${row.region}`,
        metric: "growth",
        severity: "warn",
        region: row.region,
        title: `${row.label} ${regionVerb(row.region) === "are" ? "get" : "gets"} hit only ${row.frequency}× a week`,
        detail:
          "Lagging tissue usually grows faster with 2+ exposures per week than with one junk-filled session.",
        suggestedChange: `Split ${row.label.toLowerCase()} work across two days instead of stacking it on one.`,
      });
    }
    if (row.effectiveSets < row.targetLow) {
      findings.push({
        id: `growth-volume-${row.region}`,
        metric: "growth",
        severity: row.effectiveSets < row.targetLow * 0.5 ? "blocker" : "warn",
        region: row.region,
        title: `${row.label} volume is below a growth range`,
        detail: `Effective weekly sets ${row.effectiveSets} vs ${row.targetLow}–${row.targetHigh} for a lagging region. Presence of an exercise is not the same as enough stimulus.`,
        suggestedChange:
          row.region === "chest_upper"
            ? "Keep incline work and add 4+ weekly sets rather than swapping the whole chest day."
            : `Increase weekly hard sets for ${row.label.toLowerCase()} into the ${row.targetLow}–${row.targetHigh} range.`,
      });
    }
  }

  let score = volumePts + freqPts + selectionPts + progressionPts;
  const capped = !usedHistory;
  if (!usedHistory) score = Math.min(score, 7);

  return {
    score: round1(clamp(score, 0, 10)),
    findings,
    notes,
    capped,
    parts: {
      volume: round1(volumePts),
      frequency: round1(freqPts),
      selection: round1(selectionPts),
      progression: usedHistory ? round1(progressionPts) : null,
    },
  };
}

const UNKNOWN_PROGRESSION = 0.5;
const MIN_SESSIONS_FOR_TREND = 3;
/** Within ±2% of the starting estimate counts as holding, not progressing. */
const TREND_BAND = 0.02;

/** Epley estimated 1RM for loaded sets; reps for bodyweight sets. */
function setStrength(weightKg: number | undefined, reps: number): number {
  return weightKg && weightKg > 0 ? weightKg * (1 + reps / 30) : reps;
}

export { PROGRESSION_WINDOW_DAYS, recentHistory } from "./trends";

/**
 * Trend per exercise: best set of each session, earliest third of sessions vs
 * latest third, within the recent window. Compared per exercise so rotating
 * movements isn't read as regression. Exercises in the current split are
 * preferred when they have data.
 */
function estimateProgression(input: ScoreInput): number {
  const sessionsByExercise = new Map<string, Map<string, number>>();
  for (const set of recentHistory(input.history ?? [])) {
    if (set.type === "warmup" || !set.reps || set.reps <= 0) continue;
    const strength = setStrength(set.weightKg, set.reps);
    const sessions = sessionsByExercise.get(set.exerciseId) ?? new Map<string, number>();
    const day = set.date.slice(0, 10);
    sessions.set(day, Math.max(sessions.get(day) ?? 0, strength));
    sessionsByExercise.set(set.exerciseId, sessions);
  }

  const trends = new Map<string, number>();
  for (const [exerciseId, sessions] of sessionsByExercise) {
    if (sessions.size < MIN_SESSIONS_FOR_TREND) continue;
    const ordered = [...sessions.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, strength]) => strength);
    const third = Math.ceil(ordered.length / 3);
    const avg = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const early = avg(ordered.slice(0, third));
    const late = avg(ordered.slice(-third));
    if (early <= 0) continue;
    const change = (late - early) / early;
    trends.set(exerciseId, change > TREND_BAND ? 1 : change >= -TREND_BAND ? 0.5 : 0);
  }
  if (trends.size === 0) return UNKNOWN_PROGRESSION;

  const inSplit = new Set(
    input.split.days
      .filter((day) => perWeekOf(day) > 0)
      .flatMap((day) => day.exercises.map((item) => item.exerciseId)),
  );
  const current = [...trends].filter(([id]) => inSplit.has(id)).map(([, value]) => value);
  const pool = current.length > 0 ? current : [...trends.values()];
  return (pool.reduce((sum, value) => sum + value, 0) / pool.length) * 2;
}

/** What each rule takes off recovery, so the biggest problem can be listed first. */
type Deduction = { points: number; finding: Finding };

/** Points off for a muscle exactly at its recovery limit; ramps from 0 at the top of its range. */
const LIMIT_POINTS = 1.5;
const PAST_LIMIT_POINTS_PER_SET = 0.25;
const MAX_LOAD_POINTS = 3;
/** Priorities get the extra work on purpose, so it costs them less. */
const LAGGING_RELIEF = 2 / 3;
/** Below this a rule isn't worth telling anyone about, so it doesn't cost points either. */
const MIN_POINTS = 0.1;

/** 0 at the top of the muscle's range, 1 at its recovery limit, above 1 past it. */
export function loadPastRange(row: RegionBreakdown): number {
  return Math.max(0, (row.effectiveSets - row.targetHigh) / Math.max(row.mrv - row.targetHigh, 1));
}

function weeklyLoad(regions: RegionBreakdown[]): Deduction[] {
  return regions.flatMap((row) => {
    const past = loadPastRange(row);
    const over = Math.max(0, row.effectiveSets - row.mrv);
    const raw = Math.min(MAX_LOAD_POINTS, LIMIT_POINTS * Math.min(past, 1) + PAST_LIMIT_POINTS_PER_SET * over);
    const points = raw * (row.priority === "lagging" ? LAGGING_RELIEF : 1);
    if (points < MIN_POINTS) return [];
    const plural = regionVerb(row.region) === "are";
    const title =
      over > 0
        ? `${row.label} ${plural ? "are" : "is"} past recoverable volume`
        : past >= 0.5
          ? `${row.label} ${plural ? "are" : "is"} close to ${plural ? "their" : "its"} recovery limit`
          : `${row.label} ${plural ? "are" : "is"} above ${plural ? "their" : "its"} useful range`;
    return [
      {
        points,
        finding: {
          id: `recovery-${over > 0 ? "mrv" : "load"}-${row.region}`,
          metric: "recovery" as const,
          severity: past >= 0.5 ? ("warn" as const) : ("info" as const),
          region: row.region,
          title,
          detail: `${row.effectiveSets} effective sets a week. The useful range is ${row.targetLow}–${row.targetHigh}, and about ${row.mrv} is what most people recover from.`,
          suggestedChange: `Cut ${row.label.toLowerCase()} toward ${row.targetHigh} sets and keep the hard ones.`,
        },
      },
    ];
  });
}

/** Ramps from 24 working sets in a session; 30 costs half a point. */
function longSessions(sessions: { dayId: string; title: string; workingSets: number }[]): Deduction[] {
  return sessions.flatMap((session) => {
    const points = Math.min(1, ((session.workingSets - 24) / 6) * 0.5);
    if (points < MIN_POINTS) return [];
    return [
      {
        points,
        finding: {
          id: `recovery-session-${session.dayId}`,
          metric: "recovery" as const,
          severity: session.workingSets > 30 ? ("warn" as const) : ("info" as const),
          title: `${session.title} is a long session`,
          detail: `${session.workingSets} working sets in one day, so the last exercises get your most tired sets.`,
          suggestedChange: "Move isolation work to another day or drop redundant sets.",
        },
      },
    ];
  });
}

function scoreRecovery(
  input: ScoreInput,
  regions: RegionBreakdown[],
): { score: number; findings: Finding[]; notes: string[] } {
  const notes: string[] = [];
  const analysis = analyzeVolume(input.split, input.lagMap);
  const deductions: Deduction[] = [
    ...weeklyLoad(regions),
    ...longSessions(analysis.sessionWorkingSets),
    ...incompleteRecovery(input, regions),
    ...overreach(input, regions),
    ...volumeSpikes(input, regions),
  ];

  // Ramps from 110 working sets a week; 140 costs a point.
  const systemic = Math.min(1.5, (analysis.weeklyWorkingSets - 110) / 30);
  if (systemic >= MIN_POINTS) {
    deductions.push({
      points: systemic,
      finding: {
        id: "recovery-systemic",
        metric: "recovery",
        severity: systemic >= 1 ? "warn" : "info",
        title: "Your weekly set count is high overall",
        detail: `${Math.round(analysis.weeklyWorkingSets)} working sets a week.`,
        suggestedChange: "Trim maintenance regions first, not lagging ones.",
      },
    });
  }

  const flexorLoad = regions
    .filter((row) => REGION_META[row.region].group === "arm_flexors")
    .reduce((sum, row) => sum + row.effectiveSets, 0);
  if (flexorLoad > 28) {
    deductions.push({
      points: 0.75,
      finding: {
        id: "recovery-elbows",
        metric: "recovery",
        severity: "info",
        title: "Curls, pulls and forearm work add up",
        detail: `Biceps, brachialis and forearms get ${round1(flexorLoad)} effective sets a week between them, all of it through the elbows.`,
        suggestedChange: "Keep hammers if arms are lagging from the front, but drop a redundant supinated curl.",
      },
    });
  }

  const frontDelts = regions.find((row) => row.region === "delt_front");
  if (frontDelts && frontDelts.effectiveSets > frontDelts.mrv) {
    notes.push("Front delts often blow up from chest + pressing even without isolation.");
  }

  const total = deductions.reduce((sum, item) => sum + item.points, 0);
  if (deductions.length === 0) {
    notes.push("Volume and spacing look recoverable relative to this split.");
  }
  return {
    score: round1(clamp(10 - total, 0, 10)),
    findings: [...deductions].sort((a, b) => b.points - a.points).map((item) => item.finding),
    notes,
  };
}

/** Back-to-back pairs that happen at least every other week count against recovery. */
const BACK_TO_BACK_MIN_PER_WEEK = 0.5;

const WEEKDAY = /\b(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|day|sday|nesday|rsday|urday)?\b/i;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** 0–6 when a routine is named after its day, like "Tue - Arms". */
function weekdayOf(title: string): number | null {
  const match = WEEKDAY.exec(title);
  return match ? WEEKDAYS.indexOf(match[1].toLowerCase()) : null;
}

/** Consecutive weekdays, Saturday into Sunday included, or null unless every routine names its day. */
function weekdayPairs(days: RoutineDay[]): [RoutineDay, RoutineDay][] | null {
  const named = days.map((day) => ({ day, weekday: weekdayOf(day.title) }));
  if (named.length === 0 || named.some((item) => item.weekday === null)) return null;
  return named.flatMap((from) =>
    named
      .filter((to) => to.weekday === (from.weekday! + 1) % 7)
      .map((to): [RoutineDay, RoutineDay] => [from.day, to.day]),
  );
}

/**
 * Pairs of days trained on consecutive dates. From logs these are real
 * calendar pairs; from routines it's the weekday in their names, else the
 * routine order in Hevy.
 */
export function backToBackPairs(split: ScoreInput["split"]): [RoutineDay, RoutineDay][] {
  const days = split.days.filter((day) => perWeekOf(day) > 0);
  if (split.backToBack) {
    const byId = new Map(days.map((day) => [day.id, day]));
    return split.backToBack
      .filter((pair) => pair.perWeek >= BACK_TO_BACK_MIN_PER_WEEK)
      .flatMap((pair) => {
        const from = byId.get(pair.fromDayId);
        const to = byId.get(pair.toDayId);
        return from && to ? [[from, to] as [RoutineDay, RoutineDay]] : [];
      });
  }
  const named = weekdayPairs(days);
  if (named) return named;
  const pairs: [RoutineDay, RoutineDay][] = [];
  for (let i = 0; i < days.length - 1; i += 1) pairs.push([days[i], days[i + 1]]);
  return pairs;
}

export function primarySetsOn(day: RoutineDay, region: RegionId): number {
  let sets = 0;
  for (const item of day.exercises) {
    const exercise = getExercise(item.exerciseId);
    const count = item.sets.filter((set) => set.type !== "warmup").length;
    for (const stim of exercise.stimulus) {
      if (stim.region === region && stim.role === "primary") sets += count;
    }
  }
  return sets;
}

/** Going in at least this recovered costs nothing. */
const READY_ENOUGH = 0.85;
const READINESS_POINTS = 2.5;
/** Full-body or upper days on consecutive dates overlap in many muscles; don't let that be the whole score. */
const MAX_READINESS_POINTS = 4;

/** Muscles trained directly the day after another session tired them, per back-to-back pair. */
export function recoveryConflicts(split: ScoreInput["split"]): Readiness[] {
  return backToBackPairs(split)
    .flatMap(([from, to]) => readinessBetween(from, to, REGION_IDS))
    .filter((item) => (READY_ENOUGH - item.ready) * READINESS_POINTS >= MIN_POINTS);
}

function incompleteRecovery(input: ScoreInput, regions: RegionBreakdown[]): Deduction[] {
  const often = input.split.source === "logged" ? "You often log" : "Your routines put";
  const conflicts = recoveryConflicts(input.split);
  const total = conflicts.reduce((sum, item) => sum + (READY_ENOUGH - item.ready) * READINESS_POINTS, 0);
  const scale = total > MAX_READINESS_POINTS ? MAX_READINESS_POINTS / total : 1;
  return conflicts.map((item) => {
    const { region, from, to, before, ready } = item;
    const name = regions.find((row) => row.region === region)?.label ?? regionLabel(region);
    const plural = regionVerb(region) === "are";
    const drivers = before.drivers.slice(0, 2).map((driver) => driver.name).join(" and ");
    const repeat = from.id === to.id;
    return {
      points: (READY_ENOUGH - ready) * READINESS_POINTS * scale,
      finding: {
        id: `recovery-consecutive-${region}-${from.id}-${to.id}`,
        metric: "recovery" as const,
        severity: ready < 0.65 ? ("warn" as const) : ("info" as const),
        region,
        title:
          before.direct >= 2
            ? `${name} ${plural ? "are" : "is"} trained on back-to-back days`
            : `${name} ${plural ? "go" : "goes"} into ${to.title} still tired`,
        detail: `${often} ${repeat ? `${from.title} two days in a row` : `${to.title} the day after ${from.title}`}. ${drivers} already ${before.drivers.length > 1 ? "work" : "works"} ${name.toLowerCase()}, so ${plural ? "they're" : "it's"} only about ${Math.round(ready * 100)}% recovered.`,
        suggestedChange: "Put a rest or an unrelated session between those days.",
      },
    };
  });
}

/** Logged exercises that train a region as a primary mover. */
function loggedExercisesFor(history: HistorySet[], region: RegionId): string[] {
  const ids = new Set(history.map((set) => set.exerciseId));
  return [...ids].filter((id) =>
    tryGetExercise(id)?.stimulus.some((stim) => stim.region === region && stim.role === "primary"),
  );
}

/**
 * The clearest overtraining signal logs can show: a muscle trained past its
 * useful range while the lifts that train it go backwards.
 */
function overreach(input: ScoreInput, regions: RegionBreakdown[]): Deduction[] {
  const history = input.history ?? [];
  const deductions: Deduction[] = [];
  if (history.length === 0) return deductions;
  for (const row of regions) {
    if (row.effectiveSets <= row.targetHigh) continue;
    const trends = loggedExercisesFor(history, row.region)
      .map((id) => ({ id, trend: exerciseTrend(history, id) }))
      .filter((item) => item.trend && item.trend.sessions >= 3);
    const down = trends.filter((item) => item.trend!.direction === "down");
    if (down.length === 0 || down.length * 2 < trends.length) continue;
    const worst = down.sort((a, b) => a.trend!.change - b.trend!.change)[0];
    const name = getExercise(worst.id).name;
    deductions.push({ points: row.priority === "lagging" ? 0.75 : 1, finding: {
      id: `recovery-overreach-${row.region}`,
      metric: "recovery",
      severity: "warn",
      region: row.region,
      title: `${row.label} ${regionVerb(row.region) === "are" ? "look" : "looks"} overworked`,
      detail: `${row.effectiveSets} effective sets a week, above the ${row.targetLow}–${row.targetHigh} range, and ${describeTrend(name, worst.trend!).replace(/^[^:]+: /, `${name} is `)}`,
      suggestedChange: `Cut ${row.label.toLowerCase()} toward ${row.targetHigh} sets a week and let ${name} recover.`,
    } });
  }
  return deductions;
}

const SPIKE_RATIO = 1.5;
const SPIKE_MIN_EXTRA = 6;

/** Last logged week against the weekly average: a sudden jump is harder to recover from than steady volume. */
function volumeSpikes(input: ScoreInput, regions: RegionBreakdown[]): Deduction[] {
  const deductions: Deduction[] = [];
  const history = input.history ?? [];
  const latest = history.reduce((max, set) => (set.date > max ? set.date : max), "");
  if (!latest) return deductions;
  const end = Date.parse(`${latest.slice(0, 10)}T00:00:00Z`);
  const dayIndex = (date: string) => Math.round((end - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  const weeks = LOGGED_WINDOW_DAYS / 7;
  const lastWeek = new Map<RegionId, number>();
  const window = new Map<RegionId, number>();
  for (const set of history) {
    if (set.type === "warmup") continue;
    const ago = dayIndex(set.date);
    if (ago < 0 || ago >= LOGGED_WINDOW_DAYS) continue;
    for (const stim of tryGetExercise(set.exerciseId)?.stimulus ?? []) {
      window.set(stim.region, (window.get(stim.region) ?? 0) + stim.weight);
      if (ago < 7) lastWeek.set(stim.region, (lastWeek.get(stim.region) ?? 0) + stim.weight);
    }
  }
  for (const row of regions) {
    const recent = lastWeek.get(row.region) ?? 0;
    const average = (window.get(row.region) ?? 0) / weeks;
    if (recent < average * SPIKE_RATIO || recent - average < SPIKE_MIN_EXTRA || recent <= row.targetHigh) continue;
    deductions.push({ points: 0.5, finding: {
      id: `recovery-spike-${row.region}`,
      metric: "recovery",
      severity: "info",
      region: row.region,
      title: `${row.label} jumped to ${round1(recent)} sets last week`,
      detail: `Your weekly average is ${round1(average)}. The week ending ${formatDay(latest)} was a big step up.`,
      suggestedChange: "Build volume up a few sets a week instead of all at once.",
    } });
  }
  return deductions;
}

export const OVERALL_WEIGHTS = { coverage: 0.4, growth: 0.35, recovery: 0.25 } as const;
/** The overall can't sit more than this far above the weakest metric. */
export const OVERALL_FLOOR_MARGIN = 3;

export function gradeSplit(input: ScoreInput): Grade {
  const regions = buildBreakdown(input);
  const coverage = scoreCoverage(input, regions);
  const growth = scoreGrowth(input, regions);
  const recovery = scoreRecovery(input, regions);

  const raw =
    OVERALL_WEIGHTS.coverage * coverage.score +
    OVERALL_WEIGHTS.growth * growth.score +
    OVERALL_WEIGHTS.recovery * recovery.score;
  const floorCap = Math.min(coverage.score, growth.score, recovery.score) + OVERALL_FLOOR_MARGIN;
  const overall = round1(clamp(Math.min(raw, floorCap), 0, 10));

  return {
    coverage: { score: coverage.score, notes: coverage.notes, parts: coverage.parts },
    growth: { score: growth.score, notes: growth.notes, parts: growth.parts },
    recovery: { score: recovery.score, notes: recovery.notes },
    overall,
    regions,
    findings: [...coverage.findings, ...growth.findings, ...recovery.findings],
    flags: {
      usedHistory: Boolean(input.history && input.history.length > 0),
      growthCappedWithoutHistory: growth.capped,
    },
  };
}

/** More routines than this can't be one week, so they're probably more than one program. */
const MAX_WEEKLY_ROUTINES = 7;

/**
 * Recovery if you did every saved routine once a week, set for set. Kept apart
 * from the grade, which only reads what you logged. Null when the routines
 * don't add up to one week of training.
 */
export function savedSplitRecovery(
  routines: ScoreInput["split"],
  logged: ScoreInput["split"],
  lagMap: ScoreInput["lagMap"],
): { score: number; findings: Finding[]; days: number; sets: number } | null {
  const days = routines.days.filter((day) => day.exercises.length > 0).map((day) => ({ ...day, perWeek: 1 }));
  if (days.length === 0 || days.length > MAX_WEEKLY_ROUTINES) return null;
  const split = {
    ...routines,
    days,
    source: "routines" as const,
    // Without weekday names the order is unknown, so only count days you've really done back to back.
    backToBack: weekdayPairs(days) ? undefined : (logged.backToBack ?? []),
  };
  const { recovery, findings } = gradeSplit({ split, lagMap });
  return {
    score: recovery.score,
    findings: findings.filter((finding) => finding.metric === "recovery"),
    days: days.length,
    sets: days.reduce(
      (sum, day) =>
        sum + day.exercises.reduce((total, item) => total + item.sets.filter((set) => set.type !== "warmup").length, 0),
      0,
    ),
  };
}
