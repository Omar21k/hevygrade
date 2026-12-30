import type { HevyPayload } from "@/hevy/session";
import { withGripDetail } from "@/hevy/stimulus";
import { loggedSplit, registerExercises, type Split } from "@/scoring";

/**
 * The split you actually train, from your logs. Hevy exercise ids only
 * resolve after their definitions are registered, so that happens here first.
 */
export function trainedSplit(hevy: HevyPayload): Split {
  registerExercises((hevy.exercises ?? []).map(withGripDetail));
  const split = loggedSplit(hevy.split, hevy.history, hevy.sessions);
  // Today's routines may not have existed back then, so don't suggest "getting back" to them.
  return hevy.testPeriod ? { ...split, days: split.days.filter((day) => (day.perWeek ?? 0) > 0) } : split;
}
