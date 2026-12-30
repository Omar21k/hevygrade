import { describe, expect, it } from "vitest";
import { gradeSplit, recoveryConflicts, savedSplitRecovery } from "./score";
import { buildPlan, orderSuggestions } from "./suggest";
import type { HistorySet, Split } from "./types";
import { loggedSplit } from "./logged";

type Item = [exerciseId: string, sets: number];

function day(id: string, items: Item[], perWeek = 1) {
  return {
    id,
    title: id,
    perWeek,
    exercises: items.map(([exerciseId, sets]) => ({
      exerciseId,
      sets: Array.from({ length: sets }, () => ({ type: "normal" as const })),
    })),
  };
}

function split(days: ReturnType<typeof day>[], pairs: [string, string][] = []): Split {
  return {
    title: "Test",
    cycleDays: 7,
    days,
    source: "logged",
    weeks: 6,
    backToBack: pairs.map(([fromDayId, toDayId]) => ({ fromDayId, toDayId, perWeek: 1 })),
  };
}

const recovery = (input: Split) => gradeSplit({ split: input, lagMap: {} }).recovery.score;

describe("recovery", () => {
  it("falls step by step as biceps climb from their range to past their limit", () => {
    const scores = [12, 16, 18, 20, 24].map((sets) => recovery(split([day("Arms", [["barbell_curl", sets / 2]], 2)])));
    expect(scores[0]).toBe(10);
    for (let index = 1; index < scores.length; index += 1) expect(scores[index]).toBeLessThan(scores[index - 1]);
  });

  it("costs more to train arms the day after barbell rows than after supported rows", () => {
    const arms = day("Arms", [["barbell_curl", 4]]);
    const after = (row: string) => split([day("Pull", [[row, 5], ["lat_pulldown", 3]]), arms], [["Pull", "Arms"]]);
    const ready = (row: string) => recoveryConflicts(after(row)).find((item) => item.region === "biceps")?.ready ?? 1;
    expect(ready("barbell_row")).toBeLessThan(ready("chest_supported_row"));
    expect(recovery(after("barbell_row"))).toBeLessThan(recovery(after("chest_supported_row")));
    // With a rest day between them there's nothing to flag.
    expect(recoveryConflicts(split([day("Pull", [["barbell_row", 5]]), arms]))).toEqual([]);
  });

  it("names the exercise that did it", () => {
    const input = split([day("Pull", [["barbell_row", 6]]), day("Arms", [["barbell_curl", 4]])], [["Pull", "Arms"]]);
    const finding = gradeSplit({ split: input, lagMap: {} }).findings.find((item) => item.region === "biceps" && item.metric === "recovery");
    expect(finding?.title).toBe("Biceps go into Arms still tired");
    expect(finding?.detail).toMatch(/Barbell Row/);
  });
});

describe("doing less", () => {
  it("cuts a muscle past its limit first, back toward its range", () => {
    const input = split([day("Pull", [["barbell_row", 4], ["barbell_curl", 8]], 2), day("Arms", [["preacher_curl", 5]])]);
    const plan = buildPlan({ split: input, lagMap: { lats: "lagging" } });
    expect(plan.steps[0]).toMatchObject({ kind: "cut_sets", region: "biceps", forRecovery: true });
    expect(plan.steps[0].current!.sets - plan.steps[0].suggested!.sets).toBeGreaterThan(1);
  });
});

describe("exercise order", () => {
  const arms = day("Arms", [["barbell_curl", 3], ["tricep_pushdown", 3]]);

  it("starts arm day with triceps when triceps are the weak spot, and leaves it alone when biceps are", () => {
    const weakTriceps = orderSuggestions({ split: split([arms]), lagMap: { triceps: "lagging" } });
    expect(weakTriceps[0]).toMatchObject({ title: "Start Arms with Tricep Pushdown", kind: "reorder" });
    expect(weakTriceps[0].order!.to[0]).toBe("Tricep Pushdown");
    expect(orderSuggestions({ split: split([arms]), lagMap: { biceps: "lagging" } })).toEqual([]);
  });

  it("with no priority, only moves a lift that has stopped improving", () => {
    const log = (stuck: boolean): HistorySet[] =>
      Array.from({ length: 10 }, (_, week) => ({
        date: new Date(Date.UTC(2026, 9, 1 + week * 7)).toISOString().slice(0, 10),
        exerciseId: "tricep_pushdown",
        reps: 10,
        weightKg: stuck ? 20 : 20 + week * 2,
        type: "normal" as const,
      }));
    const order = (stuck: boolean) => orderSuggestions({ split: split([arms]), lagMap: {}, history: log(stuck) });
    expect(order(true)[0]?.title).toBe("Start Arms with Tricep Pushdown");
    expect(order(false)).toEqual([]);
  });

  it("never puts triceps isolation ahead of a bench press", () => {
    const push = day("Push", [["barbell_bench_press", 4], ["tricep_pushdown", 3]]);
    expect(orderSuggestions({ split: split([push]), lagMap: { triceps: "lagging" } })).toEqual([]);
  });

  it("reads the order from what you logged, not the saved routine", () => {
    const saved = { ...split([arms]), source: undefined };
    const history: HistorySet[] = ["2026-12-01", "2026-12-08"].flatMap((date) =>
      ["tricep_pushdown", "barbell_curl"].map((exerciseId) => ({ date, exerciseId, reps: 10, weightKg: 20, type: "normal" as const })),
    );
    expect(loggedSplit(saved, history).days[0].exercises.map((item) => item.exerciseId)).toEqual(["tricep_pushdown", "barbell_curl"]);
  });
});

describe("rotated exercises", () => {
  it("keeps the session's set count when you swap between rows", () => {
    const rows = ["barbell_row", "seated_cable_row", "chest_supported_row"];
    const history: HistorySet[] = rows.flatMap((exerciseId, week) =>
      Array.from({ length: 3 }, (_, index) => ({
        date: `2026-12-0${week + 1}`,
        exerciseId,
        reps: 8 + index,
        type: "normal" as const,
        workoutId: `w${week}`,
      })),
    );
    const meta = rows.map((_, week) => ({ id: `w${week}`, date: `2026-12-0${week + 1}`, title: "Pull" }));
    const [pull] = loggedSplit(split([]), history, meta).days;
    expect(pull.exercises.reduce((sum, item) => sum + item.sets.length, 0)).toBe(3);
  });
});

describe("the full saved split", () => {
  const saved = (titles: string[]): Split => ({
    ...split(titles.map((title, index) => day(title, index % 2 ? [["barbell_row", 6], ["barbell_curl", 4]] : [["barbell_curl", 6]]))),
    source: undefined,
    backToBack: undefined,
  });
  const logged = split([day("Fri - Arms", [["barbell_curl", 2]])]);

  it("reads the calendar from weekday names, whatever order Hevy lists them in", () => {
    const back = (titles: string[]) =>
      savedSplitRecovery(saved(titles), logged, {})!.findings.filter((item) => item.id.startsWith("recovery-consecutive"));
    // Pull (odd) sits the day before arms in the first, and four days before in the second.
    expect(back(["Friday Arms", "Thurs - Pull"]).map((item) => item.id)).toEqual(["recovery-consecutive-biceps-Thurs - Pull-Friday Arms"]);
    expect(back(["Friday Arms", "Mon - Pull"])).toEqual([]);
    expect(back(["Arms", "Pull"])).toEqual([]);
  });

  it("scores the routines as written, not what was logged", () => {
    const plan = savedSplitRecovery(saved(["Mon", "Tue", "Thu", "Fri"]), logged, {})!;
    expect(plan.days).toBe(4);
    expect(plan.score).toBeLessThan(recovery(logged));
    expect(savedSplitRecovery(saved(Array.from({ length: 8 }, (_, index) => `Day ${index}`)), logged, {})).toBeNull();
  });
});
