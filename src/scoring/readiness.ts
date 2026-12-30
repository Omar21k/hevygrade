import { getExercise } from "./catalog";
import type { RegionId } from "./regions";
import type { ExerciseDef, RoutineDay } from "./types";

/** Heavy compounds leave more fatigue behind per set than isolation work. */
const FATIGUE_COST: Record<ExerciseDef["fatigue"], number> = { low: 0.9, moderate: 1, high: 1.2 };
/** Hard sets in one session that count as fully fatiguing a muscle. */
const FULL_DOSE = 8;
/** Share of that fatigue still there the next day. Two days on is treated as recovered. */
const NEXT_DAY_CARRY = 0.6;
/** Small muscles that tolerate daily work, so next-day overlap isn't worth flagging. */
const RECOVERS_FAST = new Set<RegionId>(["forearms", "calves", "abs"]);
/** Direct sets the next day before incomplete recovery matters. */
const MIN_DIRECT_SETS = 2;

export type Dose = {
  /** Fatigue in hard-set equivalents: sets × how much the exercise works the muscle × how taxing it is. */
  total: number;
  /** Direct sets, where the muscle is the main mover. */
  direct: number;
  /** Exercises behind it, biggest share first. */
  drivers: { exerciseId: string; name: string; share: number }[];
};

/** How hard one session hits a muscle, counting indirect work: rows and pulldowns tire biceps too. */
export function doseOn(day: RoutineDay, region: RegionId): Dose {
  let total = 0;
  let direct = 0;
  const drivers: Dose["drivers"] = [];
  for (const item of day.exercises) {
    const def = getExercise(item.exerciseId);
    const sets = item.sets.filter((set) => set.type !== "warmup").length;
    for (const stim of def.stimulus) {
      if (stim.region !== region) continue;
      const share = sets * stim.weight * FATIGUE_COST[def.fatigue];
      total += share;
      if (stim.role === "primary") direct += sets;
      if (share > 0) drivers.push({ exerciseId: def.id, name: def.name, share });
    }
  }
  return { total, direct, drivers: drivers.sort((a, b) => b.share - a.share) };
}

export type Readiness = {
  region: RegionId;
  from: RoutineDay;
  to: RoutineDay;
  /** Estimated share recovered going into `to`, 0–1. */
  ready: number;
  before: Dose;
};

/** Muscles that `to` trains directly the day after `from` tired them, least recovered first. */
export function readinessBetween(from: RoutineDay, to: RoutineDay, regions: readonly RegionId[]): Readiness[] {
  return regions
    .flatMap((region): Readiness[] => {
      if (RECOVERS_FAST.has(region) || doseOn(to, region).direct < MIN_DIRECT_SETS) return [];
      const before = doseOn(from, region);
      if (before.total <= 0) return [];
      return [{ region, from, to, before, ready: 1 - NEXT_DAY_CARRY * Math.min(1, before.total / FULL_DOSE) }];
    })
    .sort((a, b) => a.ready - b.ready);
}
