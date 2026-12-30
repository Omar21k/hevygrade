import type { PhysiqueBalance } from "@/physique/balance";
import type { PhysiqueAssessment } from "@/physique/types";
import type { Recommendation } from "@/report/view";
import {
  catalogEntries,
  describeTrend,
  exerciseTrend,
  getExercise,
  isSkipped,
  perWeekOf,
  recoveryConflicts,
  type Grade,
  type HistorySet,
  type LagMap,
  type Split,
} from "@/scoring";

/**
 * The one-pager the rules write for Claude: what you logged, how each muscle
 * measures up, and the changes the rules would make. Days, exercises and
 * drafts get short ids so Claude can point at them exactly.
 */
export type Brief = {
  /** Training facts only. Goes with the photos, before there's a photo read. */
  training: string;
  /** Facts, photo read, rules and draft suggestions. Goes to the review. */
  full: string;
  /** Changes when anything on the page does, so an old review is never applied to new facts. */
  key: string;
  days: Record<string, string>;
  exercises: Record<string, string>;
  drafts: Record<string, Recommendation>;
};

/** Routine and exercise names are typed by people; keep each on one short line. */
function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 80);
}

function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

const RULES = `HOW THE RULES WORK
- One hard set counts 1 for the main muscle and a fraction for helpers. "Sets" below are those weekly totals.
- Each muscle has a useful weekly range and a recovery limit. A priority muscle's range is raised by about 4 sets.
- Priority comes from the photos (clearly behind, or trailing this person's own average) or from a goal they set.
- The rules pick changes that raise the scores most. They know nothing about why a muscle lags, which exercise suits this person, or whether a stalled lift needs a different stimulus rather than more sets.
- The rules treat everyone with the same numbers the same way. Exercise order doesn't affect the scores.`;

export function buildBrief(input: {
  split: Split;
  grade: Grade;
  lagMap: LagMap;
  overrides: LagMap;
  history: HistorySet[];
  assessment?: PhysiqueAssessment;
  balance: PhysiqueBalance | null;
  recommendations: Recommendation[];
}): Brief {
  const { split, grade, lagMap, overrides, history, assessment, balance, recommendations } = input;
  const days: Brief["days"] = {};
  const exercises: Brief["exercises"] = {};
  const drafts: Brief["drafts"] = {};
  const aliasOf = new Map<string, string>();
  const active = split.days.filter((day) => !isSkipped(day));

  const training: string[] = [
    split.source === "logged"
      ? `LOGGED TRAINING (average of the last ${Math.round(split.weeks ?? 6)} weeks, exercises in the order they are done)`
      : "SAVED ROUTINES (no logged workouts yet, so each is assumed once a week)",
  ];
  active.forEach((day, dayIndex) => {
    const dayAlias = `D${dayIndex + 1}`;
    days[dayAlias] = day.id;
    training.push(`${dayAlias} "${clean(day.title)}", ${perWeekOf(day).toFixed(1)}x a week`);
    day.exercises.forEach((item, position) => {
      const def = getExercise(item.exerciseId);
      let alias = aliasOf.get(def.id);
      if (!alias) {
        alias = `E${aliasOf.size + 1}`;
        aliasOf.set(def.id, alias);
        exercises[alias] = def.id;
      }
      const sets = item.sets.filter((set) => set.type !== "warmup").length;
      const muscles = def.stimulus.map((stim) => `${stim.region} ${stim.weight}`).join(", ");
      const trend = exerciseTrend(history, def.id);
      const move = trend ? describeTrend("", trend).replace(/^: /, "") : "too few sessions for a trend.";
      training.push(
        `  ${position + 1}. ${alias} ${clean(def.name)}: ${sets} sets${trend?.reps ? ` of ${trend.reps}` : ""} [${muscles}] Trend: ${move}`,
      );
    });
  });
  const stopped = split.days.filter(isSkipped).map((day) => clean(day.title));
  if (stopped.length > 0) training.push(`Saved but not done lately: ${stopped.join(", ")}`);

  const weekly = ["WEEKLY SETS PER MUSCLE (sets | useful range | recovery limit | days a week)"];
  for (const row of grade.regions) {
    const reading = assessment?.developments.find((item) => item.region === row.region);
    const seen = reading
      ? ` | photos ${reading.development.toFixed(1)}/5 (confidence ${reading.confidence.toFixed(1)})${reading.note ? `: ${clean(reading.note)}` : ""}`
      : "";
    const priority = lagMap[row.region];
    const label =
      priority === undefined
        ? ""
        : ` | ${{ lagging: "PRIORITY", maintain: "maintain", overdeveloped: "low priority" }[priority]}, ${overrides[row.region] ? "set by them" : "from photos"}`;
    weekly.push(
      `${row.region} (${row.label}): ${row.effectiveSets} | ${row.targetLow}-${row.targetHigh} | ${row.mrv} | ${row.frequency}${row.hasPrimary ? "" : " | no direct exercise"}${label}${seen}`,
    );
  }

  const recovery = [`RECOVERY (${grade.recovery.score}/10)`];
  for (const finding of grade.findings.filter((item) => item.metric === "recovery")) {
    recovery.push(`- ${clean(finding.title)}. ${finding.detail.replace(/\s+/g, " ")}`);
  }
  for (const item of recoveryConflicts(split)) {
    recovery.push(
      `- ${clean(item.from.title)} then ${clean(item.to.title)} the next day: ${item.region} about ${Math.round(item.ready * 100)}% recovered, tired mostly by ${item.before.drivers
        .slice(0, 3)
        .map((driver) => clean(driver.name))
        .join(", ")}.`,
    );
  }
  if (recovery.length === 1) recovery.push("- Nothing flagged.");

  const facts = [training.join("\n"), weekly.join("\n"), recovery.join("\n")];

  const photos = assessment
    ? [
        "PHOTO READ",
        balance
          ? `Average development ${balance.average}/5. Scores and notes are in the muscle table; 3 is in line with the rest of this body.`
          : "Scores and notes are in the muscle table; 3 is in line with the rest of this body.",
        ...assessment.blindSpots.slice(0, 4).map((spot) => `- Can't judge: ${clean(spot)}`),
      ].join("\n")
    : "PHOTO READ\nNo photos. Judge from the logs and any goals they set. Never say or imply how a muscle looks.";

  const suggestions = ["DRAFT SUGGESTIONS FROM THE RULES"];
  recommendations.forEach((rec, index) => {
    const alias = `S${index + 1}`;
    drafts[alias] = rec;
    const { coverage, growth, recovery: rest } = rec.impact;
    suggestions.push(
      `${alias} [${rec.region ?? "general"}] ${clean(rec.headline)}. ${rec.action}. Estimated coverage ${coverage}, growth ${growth}, recovery ${rest}.`,
    );
  });
  if (recommendations.length === 0) suggestions.push("None. The rules found nothing worth changing.");

  const known = new Set(Object.values(exercises));
  const library = [
    "EXERCISES YOU MAY ADD OR SWAP IN (besides the E ids above)",
    ...catalogEntries()
      .filter((def) => !known.has(def.id))
      .map((def) => `${def.id}: ${def.name} [${def.stimulus.map((stim) => `${stim.region} ${stim.weight}`).join(", ")}]`),
  ];

  const scores = `SCORES: coverage ${grade.coverage.score}, growth ${grade.growth.score}, recovery ${grade.recovery.score}`;
  const full = [RULES, ...facts, photos, scores, suggestions.join("\n"), library.join("\n")].join("\n\n");
  return { training: facts.join("\n\n"), full, key: fingerprint(full), days, exercises, drafts };
}
