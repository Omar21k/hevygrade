import { describe, expect, it } from "vitest";
import type { HevyPayload } from "@/hevy/session";
import type { LagMap, Split } from "@/scoring";
import { buildReport, overviewSubline } from "@/report/view";
import { parseReview, type PlanReview, type ReviewChange, type ReviewMove } from "./review";

const sets = (count: number) => Array.from({ length: count }, () => ({ type: "normal" as const }));
const split: Split = {
  title: "Test",
  cycleDays: 7,
  source: "logged",
  weeks: 6,
  backToBack: [],
  days: [
    { id: "uuid-pull", title: "Pull", perWeek: 2, exercises: [{ exerciseId: "barbell_row", sets: sets(4) }, { exerciseId: "barbell_curl", sets: sets(8) }] },
    { id: "uuid-arms", title: "Arms", perWeek: 1, exercises: [{ exerciseId: "preacher_curl", sets: sets(3) }, { exerciseId: "tricep_pushdown", sets: sets(4) }] },
  ],
};
const hevy: HevyPayload = { user: { name: "Private Person" }, split, exercises: [], history: [], unmatched: [], days: [], workoutCount: 0 };
const overrides: LagMap = { triceps: "lagging" };

const report = (review?: PlanReview) => {
  const base = buildReport({ hevy, split, lagMap: overrides, physique: null, overrides });
  return review
    ? buildReport({ hevy, split, lagMap: overrides, physique: null, overrides, review: { key: base.brief.key, review } })
    : base;
};
const aliasOf = (id: string) => Object.entries({ ...report().brief.exercises, ...report().brief.days }).find(([, value]) => value === id)![0];
const change = (partial: Partial<ReviewChange>): ReviewChange => ({ op: "add", day: "", exercise: "", other: "", toDay: "", sets: 0, ...partial });
const move = (partial: Partial<ReviewMove>): ReviewMove => ({
  draft: "",
  muscle: "triceps",
  headline: "Triceps: start arm day with pushdowns",
  why: "They come after curls.",
  tradeOff: "",
  changes: [],
  ...partial,
});
const reorder = move({
  changes: [change({ op: "reorder", day: aliasOf("uuid-arms"), exercise: aliasOf("tricep_pushdown"), other: aliasOf("preacher_curl") })],
});

describe("the one-pager", () => {
  it("has the facts and drafts Claude needs, and no name or real ids", () => {
    const { full } = report().brief;
    expect(full).toContain('"Arms", 1.0x a week');
    expect(full).toMatch(/triceps \(Triceps\): .*PRIORITY, set by them/);
    expect(full).toMatch(/S1 \[/);
    expect(full).toMatch(/No photos/);
    expect(full).not.toMatch(/Private Person|uuid-/);
  });
});

describe("Claude's review", () => {
  it("uses Claude's words for a valid move and code's words for the change", () => {
    const { recommendations, reviewStatus } = report({ summary: "Triceps lag.", moves: [reorder], dropped: [] });
    expect(reviewStatus).toMatchObject({ state: "reviewed", summary: "Triceps lag." });
    const rec = recommendations.find((item) => item.kind === "reorder")!;
    expect(rec.headline).toBe("Triceps: start arm day with pushdowns");
    expect(rec.action).toBe("Start Arms with Tricep Pushdown");
  });

  it("keeps the cut for a muscle past its limit when Claude leaves it out", () => {
    const { recommendations } = report({ summary: "", moves: [reorder], dropped: [{ draft: "S1", reason: "Not needed" }] });
    expect(recommendations[0]).toMatchObject({ kind: "cut_sets", region: "biceps", origin: "rules" });
  });

  it("puts the original cut back when Claude's version of it isn't possible", () => {
    const tooFar = move({
      draft: "S1",
      muscle: "biceps",
      headline: "Biceps: drop curls",
      changes: [change({ op: "cut_sets", day: aliasOf("uuid-pull"), exercise: aliasOf("barbell_curl"), sets: 8 })],
    });
    const { recommendations, reviewStatus } = report({ summary: "", moves: [tooFar, reorder], dropped: [] });
    expect(recommendations.filter((rec) => rec.kind === "cut_sets")).toMatchObject([{ region: "biceps", origin: "rules" }]);
    expect(reviewStatus.state === "reviewed" && reviewStatus.rejected[0].reason).toMatch(/original suggestion is shown/);
  });

  it("still asks for a cut when a row swap only eases the overload a little", () => {
    const easier = move({
      muscle: "biceps",
      headline: "Biceps: easier rows",
      changes: [change({ op: "swap", day: aliasOf("uuid-pull"), exercise: aliasOf("barbell_row"), other: "chest_supported_row", sets: 4 })],
    });
    const { recommendations } = report({ summary: "", moves: [easier], dropped: [] });
    expect(recommendations.map((rec) => rec.kind)).toEqual(["cut_sets", "swap"]);
  });

  it("rejects moves that don't match the split or break a limit, and says why", () => {
    const day = aliasOf("uuid-arms");
    const bad = [
      move({ headline: "Ghost day", changes: [change({ day: "D9", exercise: "skull_crusher", sets: 3 })] }),
      move({ headline: "Ghost lift", changes: [change({ day, exercise: "moon_press", sets: 3 })] }),
      move({ headline: "Absurd", changes: [change({ day, exercise: "skull_crusher", sets: 40 })] }),
      move({ headline: "More curls", muscle: "biceps", changes: [change({ day, exercise: "incline_dumbbell_curl", sets: 4 })] }),
      move({ headline: "Swap in skull crushers", changes: [change({ day, exercise: "skull_crusher", sets: 3 })] }),
      move({ headline: "Fewer pushdowns", changes: [change({ op: "cut_sets", day, exercise: aliasOf("tricep_pushdown"), sets: 2 })] }),
    ];
    const { reviewStatus, recommendations } = report({ summary: "", moves: [...bad, reorder], dropped: [] });
    expect(reviewStatus.state === "reviewed" && reviewStatus.rejected.map((item) => item.headline)).toEqual(bad.map((item) => item.headline));
    expect(recommendations.some((rec) => bad.some((item) => item.headline === rec.headline))).toBe(false);
  });

  it("opens the overview with the first move when nothing is marked a priority", () => {
    const plain = buildReport({ hevy, split, lagMap: {}, physique: null, overrides: {} });
    const cut = plain.recommendations.filter((rec) => rec.kind === "cut_sets");
    expect(overviewSubline(plain.regions, cut)).toMatch(/easing off your biceps, which get more work/);
  });

  it("falls back to the rules when nothing survives or the facts changed since", () => {
    const rules = report().recommendations.map((rec) => rec.id);
    const empty = report({ summary: "Nope", moves: [], dropped: [] });
    expect(empty.reviewStatus.state).toBe("rules");
    expect(empty.recommendations.map((rec) => rec.id)).toEqual(rules);
    const stale = buildReport({ hevy, split, lagMap: {}, physique: null, overrides: {}, review: { key: report().brief.key, review: { summary: "Old", moves: [reorder], dropped: [] } } });
    expect(stale.reviewStatus.state).toBe("rules");
  });

  it("ignores junk fields in the answer", () => {
    const parsed = parseReview(JSON.stringify({ summary: 4, moves: [null, { headline: "x", changes: [{ op: "delete_all" }] }], dropped: "no" }));
    expect(parsed).toMatchObject({ summary: "", dropped: [], moves: [{ headline: "x", changes: [] }] });
  });
});
