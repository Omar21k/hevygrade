import { describe, expect, it } from "vitest";
import type { HistorySet } from "@/scoring";
import { steadiestPeriod } from "./testPeriod";

const START = Date.UTC(2026, 0, 5);
/** `weeks[i]` workouts in week i, on consecutive days. */
const logs = (weeks: number[]): HistorySet[] =>
  weeks.flatMap((count, week) =>
    Array.from({ length: count }, (_, day) => ({
      date: new Date(START + (week * 7 + day) * 86_400_000).toISOString().slice(0, 10),
      exerciseId: "squat",
      reps: 5,
      type: "normal" as const,
      workoutId: `${week}-${day}`,
    })),
  );

describe("steadiestPeriod", () => {
  it("prefers steady weeks over a busier stretch with weeks off", () => {
    const period = steadiestPeriod(logs([6, 0, 6, 6, 6, 6, 0, 4, 4, 4, 4, 4, 4, 0, 1, 0, 3, 0, 1, 1]))!;
    expect(period.perWeek.every((count) => count > 0)).toBe(true);
    expect(period.from >= "2026-02-16").toBe(true);
  });

  it("never picks the latest six weeks, and gives up on a short history", () => {
    const history = logs([3, 3, 3, 3, 3, 3, 0, 5, 5, 5, 5, 5, 5]);
    expect(steadiestPeriod(history)!.to < "2026-02-23").toBe(true);
    expect(steadiestPeriod(logs([4, 4, 4]))).toBeNull();
    expect(steadiestPeriod([])).toBeNull();
  });
});
