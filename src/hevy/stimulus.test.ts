import { describe, expect, it } from "vitest";
import { exerciseDefFromHevy, matchCatalogExercise } from "./stimulus";

describe("Hevy exercise mapping", () => {
  it("maps hammer curls to brachialis even when Hevy tags them as biceps", () => {
    const def = exerciseDefFromHevy(
      {
        id: "HAMMER1",
        title: "Hammer Curl (Dumbbell)",
        primary_muscle_group: "biceps",
        secondary_muscle_groups: ["forearms"],
      },
      "Hammer Curl (Dumbbell)",
      "HAMMER1",
    );
    expect(def.stimulus.some((row) => row.region === "brachialis" && row.role === "primary")).toBe(
      true,
    );
  });

  it("maps incline bench to upper chest, not generic chest", () => {
    const def = exerciseDefFromHevy(
      {
        id: "INC1",
        title: "Incline Bench Press (Dumbbell)",
        primary_muscle_group: "chest",
      },
      "Incline Bench Press (Dumbbell)",
      "INC1",
    );
    expect(def.stimulus.some((row) => row.region === "chest_upper" && row.role === "primary")).toBe(
      true,
    );
  });

  it("reuses catalog stimulus when the Hevy title matches a known lift", () => {
    const matched = matchCatalogExercise("Bench Press (Barbell)");
    expect(matched?.id).toBe("barbell_bench_press");
  });
});

describe("biceps work on pulls", () => {
  const biceps = (title: string) =>
    exerciseDefFromHevy({ id: "t", title, primary_muscle_group: "upper_back" }, title, "t").stimulus.find((row) => row.region === "biceps")?.weight ?? 0;

  it("depends on grip and support, read from the Hevy title", () => {
    expect(biceps("Bent Over Row (Barbell)")).toBeGreaterThan(biceps("Seated Cable Row - V Grip (Cable)"));
    expect(biceps("Seated Cable Row - V Grip (Cable)")).toBeGreaterThan(biceps("Iso-Lateral Row (Machine)"));
    expect(biceps("Chin Up")).toBeGreaterThan(biceps("Lat Pulldown (Cable)"));
    expect(biceps("Straight Arm Lat Pulldown (Cable)")).toBe(0);
  });
});

describe("names that mention another muscle", () => {
  const regions = (title: string, primary: string, secondary: string[] = []) => {
    const def = exerciseDefFromHevy({ id: "t", title, primary_muscle_group: primary, secondary_muscle_groups: secondary }, title, "t");
    const ids = def.stimulus.map((row) => row.region);
    expect(new Set(ids).size, `${title} lists a muscle twice`).toBe(ids.length);
    return Object.fromEntries(def.stimulus.map((row) => [row.region, row.weight]));
  };

  it("doesn't read Iso-Lateral as a lateral raise", () => {
    const row = regions("Iso-Lateral High Row (Machine)", "lats", ["biceps", "upper_back", "forearms"]);
    expect(row).toMatchObject({ lats: 1, biceps: 0.25 });
    expect(row.delt_side).toBeUndefined();
    expect(regions("Iso-Lateral Chest Press (Machine)", "chest").delt_side).toBeUndefined();
    expect(regions("Lateral Raise (Machine)", "shoulders").delt_side).toBe(1);
  });

  it("doesn't read wrist or leg curls as biceps work", () => {
    expect(regions("Seated Palms Up Wrist Curl", "forearms")).toEqual({ forearms: 1 });
    expect(regions("Nordic Hamstrings Curls", "hamstrings").biceps).toBeUndefined();
    expect(regions("Drag Curl", "biceps").biceps).toBe(1);
    expect(regions("Cross Body Hammer Curl", "biceps").brachialis).toBe(1);
  });

  it("keeps rows and arm work off the chest and front delts", () => {
    expect(regions("Chest Supported Incline Row (Dumbbell)", "upper_back").chest_upper).toBeUndefined();
    expect(regions("Overhead Curl (Cable)", "biceps").delt_front).toBeUndefined();
    expect(regions("Single Arm Overhead Rope Press", "triceps").delt_front).toBeUndefined();
  });
});
