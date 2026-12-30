import type { HistorySet } from "@/scoring";

/** A past stretch graded as if it had just ended. For testing only. */
export type TestPeriod = {
  /** First and last day, YYYY-MM-DD. */
  from: string;
  to: string;
  /** Workouts in each week, oldest first. */
  perWeek: number[];
};

const DAY_MS = 86_400_000;
const WEEKS = 6;
const DAYS = WEEKS * 7;

function toDay(date: string): number {
  return Math.floor(Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / DAY_MS);
}

function toDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The steadiest six weeks before the latest six: fewest weeks off, then the
 * best worst week, then the most workouts, then the most recent. Null when
 * there are no logs that old.
 */
export function steadiestPeriod(history: HistorySet[]): TestPeriod | null {
  const workouts = new Map<string, number>();
  for (const set of history) {
    const day = toDay(set.date);
    if (day > 0) workouts.set(set.workoutId ?? set.date.slice(0, 10), day);
  }
  const days = [...workouts.values()].sort((a, b) => a - b);
  const latest = days[days.length - 1];
  let best: { rank: number[]; period: TestPeriod } | null = null;
  for (const end of new Set(days)) {
    if (end > latest - DAYS) break;
    const start = end - DAYS + 1;
    const perWeek = Array.from({ length: WEEKS }, () => 0);
    for (const day of days) if (day >= start && day <= end) perWeek[Math.floor((day - start) / 7)] += 1;
    const rank = [perWeek.filter(Boolean).length, Math.min(...perWeek), perWeek.reduce((sum, count) => sum + count, 0), end];
    const current = best;
    const differs = current ? rank.findIndex((value, index) => value !== current.rank[index]) : 0;
    if (!current || (differs >= 0 && rank[differs] > current.rank[differs])) {
      best = { rank, period: { from: toDate(start), to: toDate(end), perWeek } };
    }
  }
  return best?.period ?? null;
}
