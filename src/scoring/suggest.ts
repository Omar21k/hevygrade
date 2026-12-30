import { catalogEntries, getExercise, tryGetExercise } from "./catalog";
import { exerciseTrend } from "./trends";
import { LOW_AESTHETIC_PRIORITY_REGIONS, REGION_META, regionVerb, type RegionId } from "./regions";
import { ACTIVE_ROUTINE_WEEKS, isRoutineDay, isSkipped, perWeekOf } from "./logged";
import { backToBackPairs, gradeSplit, loadPastRange, primarySetsOn, recoveryConflicts } from "./score";
import type {
  ExerciseDef,
  Grade,
  PlannedSet,
  RegionBreakdown,
  ScoreInput,
  Split,
} from "./types";

export type ScoreSnapshot = {
  coverage: number;
  growth: number;
  recovery: number;
  overall: number;
};

export type SuggestionKind = "add" | "swap" | "add_sets" | "cut_sets" | "move" | "reorder" | "resume";

/** A routine edit that can be re-applied to the original split in any combination. */
export type PlannedChange =
  | { op: "add"; dayId: string; exerciseId: string; sets: number }
  | { op: "add_sets"; dayId: string; exerciseId: string; sets: number }
  | { op: "swap"; dayId: string; fromId: string; toId: string; sets: number }
  | { op: "cut_sets"; dayId: string; exerciseId: string; sets: number }
  | { op: "move"; fromDayId: string; toDayId: string; exerciseId: string }
  /** Same work, different order: do this exercise before another one that day. */
  | { op: "reorder"; dayId: string; exerciseId: string; beforeId: string }
  /** Do a routine you've stopped doing this many times a week again. */
  | { op: "resume"; dayId: string; perWeek: number };

export type ExerciseSlot = {
  name: string;
  sets: number;
  /** Rep target, e.g. "8–10". Filled in from your logs by the report. */
  reps?: string;
};

type CandidateDetail = {
  kind: SuggestionKind;
  key: string;
  title: string;
  dayTitle: string;
  region?: RegionId;
  reason: string;
  change: PlannedChange;
  current?: ExerciseSlot;
  suggested?: ExerciseSlot;
  /** Destination day for a move. */
  toDayTitle?: string;
  /** Protects recovery, so it's shown even when another muscle is the focus. */
  forRecovery?: boolean;
  /** For a reorder: the day's exercises before and after. */
  order?: { from: string[]; to: string[] };
  /** For a resume: what the routine has in it. */
  resume?: { exercises: string[] };
};

export type Suggestion = Omit<CandidateDetail, "key"> & {
  id: string;
  before: ScoreSnapshot;
  after: ScoreSnapshot;
};

export type Plan = {
  steps: Suggestion[];
  start: ScoreSnapshot;
  end: ScoreSnapshot;
};

type Candidate = CandidateDetail & { split: Split };

const MAX_STEPS = 5;
const MIN_GAIN = 0.08;
/** No single change may cost any metric more than this, whoever proposed it. */
export const MAX_METRIC_DROP = 0.8;
const METRIC_KEYS = ["coverage", "growth", "recovery"] as const;
/** Small tie-breaks so a swap or extra sets beat adding a whole new movement at equal gain. */
const KIND_COST: Record<SuggestionKind, number> = {
  add_sets: 0,
  swap: 0,
  cut_sets: 0,
  move: 0.02,
  add: 0.04,
  // Never in the greedy plan; see orderSuggestions.
  reorder: 0,
  // Never in the greedy plan; see resumeSuggestions.
  resume: 0,
};

export function snapshot(grade: Grade): ScoreSnapshot {
  return {
    coverage: grade.coverage.score,
    growth: grade.growth.score,
    recovery: grade.recovery.score,
    overall: grade.overall,
  };
}

/**
 * No split scores 10/10/10, and chasing one metric usually costs another.
 * Reward the overall, lift the weakest metric, and penalise a lopsided spread.
 */
export function balanceScore(scores: ScoreSnapshot): number {
  const values = [scores.coverage, scores.growth, scores.recovery];
  const min = Math.min(...values);
  const max = Math.max(...values);
  return scores.overall + 0.5 * min - 0.2 * (max - min);
}

function normalSets(count: number): PlannedSet[] {
  return Array.from({ length: count }, () => ({ type: "normal" as const }));
}

function workingCount(sets: PlannedSet[]): number {
  return sets.filter((set) => set.type !== "warmup").length;
}

function applyChange(split: Split, change: PlannedChange): void {
  if (change.op === "move") {
    const from = split.days.find((day) => day.id === change.fromDayId);
    const to = split.days.find((day) => day.id === change.toDayId);
    const index = from?.exercises.findIndex((item) => item.exerciseId === change.exerciseId) ?? -1;
    if (!from || !to || index < 0) return;
    const [moved] = from.exercises.splice(index, 1);
    to.exercises.push(moved);
    return;
  }
  const day = split.days.find((candidate) => candidate.id === change.dayId);
  if (!day) return;
  if (change.op === "resume") {
    day.perWeek = Math.max(perWeekOf(day), change.perWeek);
    return;
  }
  if (change.op === "reorder") {
    const from = day.exercises.findIndex((item) => item.exerciseId === change.exerciseId);
    if (from < 0 || !day.exercises.some((item) => item.exerciseId === change.beforeId)) return;
    const [moved] = day.exercises.splice(from, 1);
    day.exercises.splice(day.exercises.findIndex((item) => item.exerciseId === change.beforeId), 0, moved);
    return;
  }
  if (change.op === "add") {
    if (day.exercises.some((item) => item.exerciseId === change.exerciseId)) return;
    day.exercises.push({ exerciseId: change.exerciseId, sets: normalSets(change.sets) });
    return;
  }
  const targetId = change.op === "swap" ? change.fromId : change.exerciseId;
  const index = day.exercises.findIndex((item) => item.exerciseId === targetId);
  if (index < 0) return;
  const item = day.exercises[index];
  if (change.op === "swap") {
    day.exercises[index] = { exerciseId: change.toId, sets: normalSets(change.sets) };
  } else if (change.op === "add_sets") {
    item.sets.push(...normalSets(change.sets));
  } else {
    for (let removed = 0; removed < change.sets; removed += 1) {
      const lastWorking = item.sets.map((set) => set.type).lastIndexOf("normal");
      item.sets.splice(lastWorking >= 0 ? lastWorking : item.sets.length - 1, 1);
    }
  }
}

/**
 * Applies changes to a copy of the split. A change whose target is already gone
 * (for example, swapped by an earlier change) is skipped rather than guessed at.
 */
export function applyChanges(split: Split, changes: PlannedChange[]): Split {
  const next = structuredClone(split);
  for (const change of changes) applyChange(next, change);
  return next;
}

function candidate(split: Split, detail: CandidateDetail): Candidate {
  return { ...detail, split: applyChanges(split, [detail.change]) };
}

function primaryRegion(def: ExerciseDef): RegionId | undefined {
  return def.stimulus
    .filter((stim) => stim.role === "primary")
    .sort((a, b) => b.weight - a.weight)[0]?.region;
}

const FATIGUE_RANK: Record<ExerciseDef["fatigue"], number> = { low: 0, moderate: 1, high: 2 };

function optionsFor(region: RegionId): ExerciseDef[] {
  return catalogEntries()
    .filter((def) => !def.reviewOnly && primaryRegion(def) === region)
    .sort((a, b) => FATIGUE_RANK[a.fatigue] - FATIGUE_RANK[b.fatigue])
    .slice(0, 2);
}

function label(region: RegionId): string {
  return REGION_META[region].label;
}

function lower(region: RegionId): string {
  return label(region).toLowerCase();
}

function needReason(row: RegionBreakdown): string {
  const name = label(row.region);
  const verb = regionVerb(row.region);
  const range = `${row.targetLow}–${row.targetHigh}`;
  if (row.priority === "lagging" && !row.hasPrimary) {
    return `${name} ${verb} a priority, and nothing you've done lately trains ${verb === "are" ? "them" : "it"} directly.`;
  }
  if (row.priority === "lagging") {
    return `${name} ${verb} a priority and ${verb === "are" ? "get" : "gets"} ${row.effectiveSets} effective sets a week. The target for a priority is about ${range}.`;
  }
  return `${name} ${verb === "are" ? "get" : "gets"} ${row.effectiveSets} effective sets a week, under the ${range} range.`;
}

function targetRegions(grade: Grade): RegionBreakdown[] {
  return grade.regions
    .filter((row) => {
      if (row.priority === "overdeveloped") return false;
      if (LOW_AESTHETIC_PRIORITY_REGIONS.includes(row.region) && row.priority !== "lagging") return false;
      if (row.priority === "lagging") return row.effectiveSets < row.targetHigh || !row.hasPrimary;
      return row.coverageScore < 6.5;
    })
    .sort((a, b) => {
      const lagA = a.priority === "lagging" ? 0 : 1;
      const lagB = b.priority === "lagging" ? 0 : 1;
      return lagA - lagB || a.coverageScore - b.coverageScore;
    })
    .slice(0, 4);
}

/** Above its range while the lifts that train it go backwards. */
function isOverreached(grade: Grade, region: RegionId): boolean {
  return grade.findings.some((finding) => finding.id === `recovery-overreach-${region}`);
}

/** Past the limit, or above range and getting weaker: cutting back isn't optional advice. */
export function needsCut(grade: Grade, row: RegionBreakdown): boolean {
  return row.effectiveSets > row.mrv || isOverreached(grade, row.region);
}

function surplusRegions(grade: Grade): RegionBreakdown[] {
  return grade.regions.filter(
    (row) =>
      needsCut(grade, row) ||
      loadPastRange(row) >= 0.5 ||
      (row.priority === "overdeveloped" && row.effectiveSets > row.targetHigh),
  );
}

function primarySetsOnDay(split: Split, dayIndex: number, region: RegionId): number {
  return primarySetsOn(split.days[dayIndex], region);
}

function dayGroups(split: Split, dayIndex: number): Set<string> {
  const groups = new Set<string>();
  for (const item of split.days[dayIndex].exercises) {
    const primary = primaryRegion(getExercise(item.exerciseId));
    if (primary) groups.add(REGION_META[primary].group);
  }
  return groups;
}

const RELATED_GROUPS: Record<string, string[]> = {
  chest: ["delts", "arms"],
  back: ["arm_flexors"],
  delts: ["chest", "back"],
  arm_flexors: ["back"],
  arms: ["chest", "delts"],
  legs: ["core"],
  core: ["legs"],
};

/**
 * New movements go on a day that already trains that muscle group, then on a
 * day that trains a related one (curls on pull day), and only then anywhere.
 */
function hostsGroup(split: Split, dayIndex: number, region: RegionId): boolean {
  const group = REGION_META[region].group;
  for (const allowed of [[group], RELATED_GROUPS[group] ?? []]) {
    const hosts = split.days
      .map((_, index) => index)
      .filter((index) => !isSkipped(split.days[index]))
      .filter((index) => allowed.some((name) => dayGroups(split, index).has(name)));
    if (hosts.length > 0) return hosts.includes(dayIndex);
  }
  return true;
}

function dayHas(split: Split, dayIndex: number, exerciseId: string): boolean {
  return split.days[dayIndex].exercises.some((item) => item.exerciseId === exerciseId);
}

/**
 * A saved routine you haven't done lately that already trains what's behind.
 * Often the fix is just following your own split.
 */
function resumeCandidates(split: Split, targets: RegionBreakdown[]): Candidate[] {
  if (split.source !== "logged") return [];
  return split.days.flatMap((day) => {
    if (!isSkipped(day) || !isRoutineDay(day)) return [];
    const hits = targets.filter((row) => primarySetsOn(day, row.region) > 0);
    if (hits.length === 0) return [];
    const names = [...new Set(day.exercises.map((item) => getExercise(item.exerciseId).name))];
    const shown = hits.slice(0, 2);
    const regions = shown.map((row) => lower(row.region));
    const regionText = regions.length > 1 ? `${regions[0]} and ${regions[1]}` : regions[0];
    // Name the movements that train those muscles, one per muscle where possible.
    const relevant = [
      ...new Set(
        shown.flatMap((row) =>
          day.exercises
            .map((item) => getExercise(item.exerciseId))
            .filter((def) => primaryRegion(def) === row.region)
            .slice(0, 1)
            .map((def) => def.name),
        ),
      ),
    ];
    const sets = day.exercises.reduce((sum, item) => sum + workingCount(item.sets), 0);
    return [
      candidate(split, {
        kind: "resume",
        key: `resume:${day.id}`,
        title: `Get back to ${day.title} once a week`,
        dayTitle: day.title,
        region: hits[0].region,
        reason: `${needReason(hits[0])} You haven't logged ${day.title} in the last ${ACTIVE_ROUTINE_WEEKS} weeks, and it already has ${(relevant.length > 0 ? relevant : names.slice(0, 2)).join(" and ")} for ${regionText}. Following your own split closes this gap before anything new.`,
        change: { op: "resume", dayId: day.id, perWeek: 1 },
        suggested: { name: day.title, sets },
        resume: { exercises: names },
      }),
    ];
  });
}

function candidates(split: Split, grade: Grade): Candidate[] {
  const out: Candidate[] = [];
  const targets = targetRegions(grade);
  const targetSet = new Set(targets.map((row) => row.region));

  split.days.forEach((day, dayIndex) => {
    // Edits go on days you actually train; a dropped routine is offered as a resume instead.
    if (isSkipped(day)) return;
    day.exercises.forEach((item) => {
      const def = getExercise(item.exerciseId);
      const primary = primaryRegion(def);
      const count = workingCount(item.sets);

      if (primary && targetSet.has(primary)) {
        const row = targets.find((target) => target.region === primary)!;
        out.push(
          candidate(split, {
            kind: "add_sets",
            key: `${day.id}:${item.exerciseId}`,
            title: `Add 2 sets of ${def.name} on ${day.title}`,
            dayTitle: day.title,
            region: primary,
            reason: `${needReason(row)} You already do ${def.name}, so this is the cheapest fix.`,
            change: { op: "add_sets", dayId: day.id, exerciseId: item.exerciseId, sets: 2 },
            current: { name: def.name, sets: count },
            suggested: { name: def.name, sets: count + 2 },
          }),
        );
      }

      // A swap takes this exercise's sets away from its own muscle, so only offer it
      // when that muscle has sets to spare: not a priority, and still on target after.
      const own = primary ? grade.regions.find((r) => r.region === primary) : undefined;
      const spare =
        own !== undefined &&
        own.priority !== "lagging" &&
        !targetSet.has(own.region) &&
        own.effectiveSets - count * perWeekOf(day) >= own.targetLow;

      if (primary && spare) {
        for (const row of targets) {
          if (row.region === primary) continue;
          if (REGION_META[row.region].group !== REGION_META[primary].group) continue;
          for (const option of optionsFor(row.region)) {
            if (Math.abs(FATIGUE_RANK[option.fatigue] - FATIGUE_RANK[def.fatigue]) > 1) continue;
            if (dayHas(split, dayIndex, option.id)) continue;
            const sets = Math.max(count, 2);
            out.push(
              candidate(split, {
                kind: "swap",
                key: `${day.id}:${item.exerciseId}`,
                title: `Swap ${def.name} for ${option.name} on ${day.title}`,
                dayTitle: day.title,
                region: row.region,
                reason: `${needReason(row)} ${def.name} is hitting ${lower(primary)} instead. Same ${count} sets, same session length, aimed at the part that's behind.`,
                change: { op: "swap", dayId: day.id, fromId: item.exerciseId, toId: option.id, sets },
                current: { name: def.name, sets: count },
                suggested: { name: option.name, sets },
              }),
            );
          }
        }
      }
    });

    for (const row of targets) {
      if (primarySetsOnDay(split, dayIndex, row.region) > 0) continue;
      if (!hostsGroup(split, dayIndex, row.region)) continue;
      for (const option of optionsFor(row.region)) {
        if (dayHas(split, dayIndex, option.id)) continue;
        out.push(
          candidate(split, {
            kind: "add",
            key: `${day.id}:${option.id}`,
            title: `Add ${option.name} (3 sets) to ${day.title}`,
            dayTitle: day.title,
            region: row.region,
            reason: needReason(row),
            change: { op: "add", dayId: day.id, exerciseId: option.id, sets: 3 },
            suggested: { name: option.name, sets: 3 },
          }),
        );
      }
    }
  });

  for (const row of surplusRegions(grade)) {
    split.days.forEach((day) => {
      if (isSkipped(day)) return;
      day.exercises.forEach((item) => {
        const def = getExercise(item.exerciseId);
        if (primaryRegion(def) !== row.region) return;
        const count = workingCount(item.sets);
        if (count < 3) return;
        // Back toward the top of the range, but never more than half of one exercise at once.
        const surplus = Math.ceil((row.effectiveSets - row.targetHigh) / perWeekOf(day));
        const cut = Math.max(1, Math.min(surplus, count - 2, Math.floor(count / 2)));
        const gets = `${label(row.region)} ${regionVerb(row.region) === "are" ? "get" : "gets"} ${row.effectiveSets} effective sets a week`;
        const why =
          row.effectiveSets > row.mrv
            ? `${gets}, past what you can recover from (about ${row.mrv}).`
            : isOverreached(grade, row.region)
              ? `${gets}, above the ${row.targetLow}–${row.targetHigh} range, and the lifts that train ${regionVerb(row.region) === "are" ? "them" : "it"} are getting weaker.`
              : row.priority !== "overdeveloped"
                ? `${gets}, close to the most you can recover from (about ${row.mrv}).`
            : `${label(row.region)} already ${regionVerb(row.region) === "are" ? "look" : "looks"} ahead of the rest of your physique, so these sets are better spent elsewhere.`;
        out.push(
          candidate(split, {
            kind: "cut_sets",
            key: `${day.id}:${item.exerciseId}`,
            title: `Cut ${def.name} on ${day.title} from ${count} to ${count - cut} sets`,
            dayTitle: day.title,
            region: row.region,
            reason: why,
            change: { op: "cut_sets", dayId: day.id, exerciseId: item.exerciseId, sets: cut },
            forRecovery: true,
            current: { name: def.name, sets: count },
            suggested: { name: def.name, sets: count - cut },
          }),
        );
      });
    });
  }

  const pairs = backToBackPairs(split);
  const adjacent = (x: string, y: string) =>
    x === y || pairs.some(([from, to]) => (from.id === x && to.id === y) || (from.id === y && to.id === x));
  for (const { region, from: a, to: b, before, ready } of recoveryConflicts(split)) {
    const recovered = `about ${Math.round(ready * 100)}% recovered`;
    const plural = regionVerb(region) === "are";
    // Same back or chest work from an exercise that leaves this muscle fresher for tomorrow.
    a.exercises.forEach((item) => {
      const def = getExercise(item.exerciseId);
      const primary = primaryRegion(def);
      const load = def.stimulus.find((stim) => stim.region === region);
      if (!primary || !load || load.role === "primary" || load.weight < 0.4 || a.id === b.id) return;
      const easier = catalogEntries()
        .filter((option) => primaryRegion(option) === primary && !a.exercises.some((other) => other.exerciseId === option.id))
        .map((option) => ({ option, weight: option.stimulus.find((stim) => stim.region === region)?.weight ?? 0 }))
        // A row stays a row: only trade within movements that still use the muscle a little.
        .filter(({ weight }) => weight > 0 && weight <= load.weight - 0.15)
        .sort((x, y) => x.weight - y.weight)[0]?.option;
      if (!easier) return;
      const count = workingCount(item.sets);
      out.push(
        candidate(split, {
          kind: "swap",
          key: `${a.id}:${item.exerciseId}`,
          title: `Swap ${def.name} for ${easier.name} on ${a.title}`,
          dayTitle: a.title,
          region,
          reason: `${b.title} comes the day after ${a.title}, and ${lower(region)} ${plural ? "go" : "goes"} in ${recovered}. ${def.name} works ${plural ? "them" : "it"} harder than ${easier.name}, which trains the same ${lower(primary)}.`,
          change: { op: "swap", dayId: a.id, fromId: item.exerciseId, toId: easier.id, sets: count },
          forRecovery: true,
          current: { name: def.name, sets: count },
          suggested: { name: easier.name, sets: count },
        }),
      );
    });

    if (before.direct < 2) continue;
    b.exercises.forEach((item) => {
      const def = getExercise(item.exerciseId);
      if (primaryRegion(def) !== region) return;
      const count = workingCount(item.sets);
      split.days.forEach((target) => {
        if (isSkipped(target) || adjacent(target.id, b.id) || target.id === a.id) return;
        out.push(
          candidate(split, {
            kind: "move",
            key: `${b.id}:${item.exerciseId}`,
            title: `Move ${def.name} from ${b.title} to ${target.title}`,
            dayTitle: b.title,
            toDayTitle: target.title,
            region,
            reason:
              a.id === b.id
                ? `You often do ${b.title} two days running, so ${lower(region)} ${plural ? "are" : "is"} only ${recovered} the second time.`
                : `${a.title} and ${b.title} both train ${lower(region)} on back-to-back days, so ${plural ? "they're" : "it's"} only ${recovered} for ${b.title}.`,
            change: { op: "move", fromDayId: b.id, toDayId: target.id, exerciseId: item.exerciseId },
            forRecovery: true,
            current: { name: def.name, sets: count },
            suggested: { name: def.name, sets: count },
          }),
        );
      });
    });
  }

  return out;
}

/**
 * Greedy plan: apply the single change that best improves the balance score,
 * re-grade, repeat. Stops when the next change isn't worth it, so the plan
 * lands on this lifter's best middle ground rather than maxing one metric.
 */
export function buildPlan(input: ScoreInput, maxSteps = MAX_STEPS): Plan {
  let split = structuredClone(input.split);
  let grade = gradeSplit({ ...input, split });
  const start = snapshot(grade);
  const steps: Suggestion[] = [];
  const touched = new Set<string>();
  // One growth change per muscle per day; stacking a second reads as redundant.
  const aimed = new Set<string>();
  const aimKey = (candidate: Candidate) =>
    candidate.kind === "add" || candidate.kind === "swap" || candidate.kind === "add_sets"
      ? `${candidate.dayTitle}:${candidate.region}`
      : undefined;

  const evaluate = (option: Candidate): { candidate: Candidate; grade: Grade; gain: number } | null => {
    const before = snapshot(grade);
    const aim = aimKey(option);
    if (touched.has(option.key) || (aim && aimed.has(aim))) return null;
    const nextGrade = gradeSplit({ ...input, split: option.split });
    const after = snapshot(nextGrade);
    if (METRIC_KEYS.some((metric) => before[metric] - after[metric] > MAX_METRIC_DROP)) return null;
    return { candidate: option, grade: nextGrade, gain: balanceScore(after) - balanceScore(before) - KIND_COST[option.kind] };
  };
  const bestOf = (options: Candidate[], minGain: number) =>
    options
      .flatMap((option) => evaluate(option) ?? [])
      .filter((item) => item.gain >= minGain)
      .reduce<ReturnType<typeof evaluate>>((best, item) => (!best || item.gain > best.gain ? item : best), null);
  const take = (best: NonNullable<ReturnType<typeof evaluate>>) => {
    const before = snapshot(grade);
    touched.add(best.candidate.key);
    const aim = aimKey(best.candidate);
    if (aim) aimed.add(aim);
    split = best.candidate.split;
    grade = best.grade;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { key, split: _applied, ...detail } = best.candidate;
    steps.push({ ...detail, id: `${best.candidate.kind}-${key}-${steps.length}`, before, after: snapshot(grade) });
  };

  // Past the limit comes first, so a bigger gain elsewhere can't crowd out "do less".
  for (const row of grade.regions.filter((item) => needsCut(grade, item))) {
    if (steps.length >= maxSteps) break;
    const cut = bestOf(
      candidates(split, grade).filter((option) => option.kind === "cut_sets" && option.region === row.region),
      0.001,
    );
    if (cut) take(cut);
  }
  while (steps.length < maxSteps) {
    const best = bestOf(candidates(split, grade), MIN_GAIN);
    if (!best) break;
    take(best);
  }

  return { steps, start, end: snapshot(grade) };
}

/**
 * Saved routines you haven't done lately that train what's behind. Kept out
 * of the plan: the plan only changes days your logs show you train, so every
 * step is grounded in what you actually do. Each is scored on its own against
 * your current training.
 */
export function resumeSuggestions(input: ScoreInput): Suggestion[] {
  const grade = gradeSplit(input);
  const before = snapshot(grade);
  return resumeCandidates(input.split, targetRegions(grade)).flatMap((option) => {
    const after = snapshot(gradeSplit({ ...input, split: option.split }));
    if (balanceScore(after) - balanceScore(before) < MIN_GAIN) return [];
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { key, split: _applied, ...detail } = option;
    return [{ ...detail, id: `resume-${key}`, before, after }];
  });
}

/** An isolation lift for a muscle a heavy compound relies on would weaken the compound if it went first. */
function wouldPreFatigue(moved: ExerciseDef, compound: ExerciseDef, region: RegionId): boolean {
  if (compound.fatigue !== "high" || moved.fatigue === "high") return false;
  return compound.stimulus.some((stim) => stim.region === region && stim.weight >= 0.3);
}

/** Sessions without a new best before a lift counts as stuck, the same bar describeTrend uses. */
const STUCK_SESSIONS = 3;

function hasStuckLift(input: ScoreInput, region: RegionId): boolean {
  return input.split.days.some((day) =>
    day.exercises.some((item) => {
      if (primaryRegion(getExercise(item.exerciseId)) !== region) return false;
      const trend = exerciseTrend(input.history ?? [], item.exerciseId);
      return trend !== null && trend.direction !== "up" && trend.sessionsSinceBest >= STUCK_SESSIONS;
    }),
  );
}

/**
 * Whatever goes first gets your freshest sets, so a muscle that's behind
 * shouldn't wait behind one that isn't. Same work, so the scores don't move
 * and these stay out of the greedy plan.
 */
export function orderSuggestions(input: ScoreInput): Suggestion[] {
  const grade = gradeSplit(input);
  const scores = snapshot(grade);
  const priorities = grade.regions.filter((row) => row.priority === "lagging");
  // With no priority set, most muscles are a bit short, so only a lift that isn't moving earns an earlier spot.
  const rows =
    priorities.length > 0
      ? priorities
      : grade.regions
          .filter((row) => row.effectiveSets <= row.targetHigh && hasStuckLift(input, row.region))
          .sort((a, b) => a.coverageScore - b.coverageScore);
  const behind = new Set(rows.map((row) => row.region));
  return rows.flatMap((row) =>
    input.split.days.flatMap((day): Suggestion[] => {
      if (isSkipped(day)) return [];
      const defs = day.exercises.map((item) => getExercise(item.exerciseId));
      const index = defs.findIndex((def) => primaryRegion(def) === row.region);
      if (index < 1) return [];
      let to = index;
      while (to > 0) {
        const previous = defs[to - 1];
        const other = primaryRegion(previous);
        if ((other && behind.has(other)) || wouldPreFatigue(defs[index], previous, row.region)) break;
        to -= 1;
      }
      if (to === index) return [];
      const change: PlannedChange = { op: "reorder", dayId: day.id, exerciseId: defs[index].id, beforeId: defs[to].id };
      const described = describeChange(input.split, change);
      if (!described) return [];
      const are = regionVerb(row.region) === "are";
      return [
        {
          ...described,
          id: `reorder-${day.id}:${defs[index].id}`,
          region: row.region,
          reason: `${label(row.region)} ${are ? "are" : "is"} ${row.priority === "lagging" ? "a priority" : "not getting stronger"}, but on ${day.title} ${are ? "they come" : "it comes"} after ${defs[to].name}. Whatever goes first gets your freshest sets.`,
          before: scores,
          after: scores,
        },
      ];
    }),
  );
}

export type DescribedChange = Omit<CandidateDetail, "key" | "reason">;

/**
 * Puts a change into words against the split it applies to, or null when it
 * can't be applied: the exercise isn't on that day, the day isn't one you
 * train, or it would do nothing. Every proposal from Claude goes through this.
 */
export function describeChange(split: Split, change: PlannedChange): DescribedChange | null {
  const dayId = change.op === "move" ? change.fromDayId : change.dayId;
  const day = split.days.find((item) => item.id === dayId);
  if (!day || change.op === "resume" || isSkipped(day)) return null;
  const slotOf = (id: string) => day.exercises.find((item) => item.exerciseId === id);
  const base = { dayTitle: day.title, change };

  if (change.op === "add" || change.op === "swap") {
    const id = change.op === "add" ? change.exerciseId : change.toId;
    const def = tryGetExercise(id);
    if (!def || slotOf(id) || !inSetRange(change.sets)) return null;
    const suggested = { name: def.name, sets: change.sets };
    if (change.op === "add") {
      return { ...base, kind: "add", title: `Add ${def.name} (${change.sets} sets) to ${day.title}`, region: primaryRegion(def), suggested };
    }
    const from = slotOf(change.fromId);
    if (!from) return null;
    const name = getExercise(change.fromId).name;
    return {
      ...base,
      kind: "swap",
      title: `Swap ${name} for ${def.name} on ${day.title}`,
      region: primaryRegion(def),
      current: { name, sets: workingCount(from.sets) },
      suggested,
    };
  }

  const item = slotOf(change.exerciseId);
  if (!item) return null;
  const def = getExercise(change.exerciseId);
  const count = workingCount(item.sets);
  const current = { name: def.name, sets: count };
  const region = primaryRegion(def);

  if (change.op === "move") {
    const to = split.days.find((other) => other.id === change.toDayId);
    if (!to || to.id === day.id || isSkipped(to) || to.exercises.some((other) => other.exerciseId === def.id)) return null;
    return {
      ...base,
      kind: "move",
      title: `Move ${def.name} from ${day.title} to ${to.title}`,
      toDayTitle: to.title,
      region,
      current,
      suggested: current,
    };
  }
  if (change.op === "reorder") {
    const names = (days: Split) =>
      days.days.find((other) => other.id === day.id)!.exercises.map((other) => getExercise(other.exerciseId).name);
    const at = (id: string) => day.exercises.findIndex((other) => other.exerciseId === id);
    if (at(change.beforeId) < 0 || at(change.exerciseId) <= at(change.beforeId)) return null;
    return {
      ...base,
      kind: "reorder",
      title:
        at(change.beforeId) === 0
          ? `Start ${day.title} with ${def.name}`
          : `Do ${def.name} before ${getExercise(change.beforeId).name} on ${day.title}`,
      region,
      order: { from: names(split), to: names(applyChanges(split, [change])) },
    };
  }

  const next = change.op === "add_sets" ? count + change.sets : count - change.sets;
  if (!Number.isInteger(change.sets) || change.sets < 1 || next < 1) return null;
  if (change.op === "add_sets" && !inSetRange(next)) return null;
  return {
    ...base,
    kind: change.op,
    title:
      change.op === "add_sets"
        ? `Add ${change.sets} set${change.sets === 1 ? "" : "s"} of ${def.name} on ${day.title}`
        : `Cut ${def.name} on ${day.title} from ${count} to ${next} sets`,
    region,
    forRecovery: change.op === "cut_sets" || undefined,
    current,
    suggested: { name: def.name, sets: next },
  };
}

const MAX_SETS_PER_EXERCISE = 8;

function inSetRange(sets: number): boolean {
  return Number.isInteger(sets) && sets >= 1 && sets <= MAX_SETS_PER_EXERCISE;
}
