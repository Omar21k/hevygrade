import { registerExercises } from "@/scoring/catalog";
import type { ExerciseDef, HistorySet, LoggedSession, PlannedSet, Split } from "@/scoring/types";
import { exerciseDefFromHevy } from "./stimulus";
import type { HevyExerciseTemplate, HevyRoutine, HevySet, HevyWorkout } from "./types";

function setType(raw: string | undefined): PlannedSet["type"] {
  if (raw === "warmup") return "warmup";
  if (raw === "failure") return "failure";
  if (raw === "dropset" || raw === "drop_set") return "dropset";
  return "normal";
}

function mapSets(sets: HevySet[] | undefined): PlannedSet[] {
  return (sets ?? []).map((set) => ({ type: setType(set.type) }));
}

export function routinesToSplit(
  routines: HevyRoutine[],
  templates: HevyExerciseTemplate[],
): { split: Split; unmatched: string[]; exercises: ExerciseDef[] } {
  const byId = new Map(templates.map((template) => [template.id, template]));
  const defs: ExerciseDef[] = [];
  const unmatched: string[] = [];

  const days = routines
    .filter((routine) => (routine.exercises ?? []).length > 0)
    .map((routine) => {
      const exercises = (routine.exercises ?? []).flatMap((exercise) => {
        const templateId = exercise.exercise_template_id;
        const title = exercise.title ?? "";
        if (!templateId) {
          unmatched.push(title || "untitled");
          return [];
        }
        const template = byId.get(templateId);
        defs.push(exerciseDefFromHevy(template, title || template?.title || templateId, templateId));
        return [
          {
            exerciseId: templateId,
            sets: mapSets(exercise.sets),
          },
        ];
      });
      return {
        id: routine.id,
        title: routine.title.trim(),
        exercises,
      };
    })
    .filter((day) => day.exercises.length > 0);

  registerExercises(defs);

  return {
    split: {
      title: "Hevy routines",
      cycleDays: 7,
      days,
    },
    unmatched: [...new Set(unmatched)],
    exercises: defs,
  };
}

/**
 * The calendar day a workout happened on where you are. Hevy sends UTC times,
 * so without the time zone an evening session in the US lands on the next day
 * and back-to-back days get lost.
 */
export function workoutDate(workout: HevyWorkout, timeZone?: string): string {
  const time = workout.start_time ?? workout.end_time ?? "";
  const at = new Date(time);
  if (!timeZone || !/T.*(Z|[+-]\d\d:?\d\d)$/.test(time) || Number.isNaN(at.getTime())) return time.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    // Unknown time zone name.
    return time.slice(0, 10);
  }
}

export function workoutsToHistory(workouts: HevyWorkout[], timeZone?: string): HistorySet[] {
  const history: HistorySet[] = [];
  for (const workout of workouts) {
    const date = workoutDate(workout, timeZone);
    for (const exercise of workout.exercises ?? []) {
      const exerciseId = exercise.exercise_template_id;
      if (!exerciseId) continue;
      for (const set of exercise.sets ?? []) {
        history.push({
          date: date || "1970-01-01",
          exerciseId,
          weightKg: set.weight_kg ?? undefined,
          reps: set.reps ?? undefined,
          type: setType(set.type),
          workoutId: workout.id,
        });
      }
    }
  }
  return history;
}

/** Title, date and routine link for each workout, so logged sets can be grouped into sessions. */
export function workoutsToSessions(workouts: HevyWorkout[], timeZone?: string): LoggedSession[] {
  return workouts.flatMap((workout) => {
    const date = workoutDate(workout, timeZone);
    if (!date) return [];
    return [
      {
        id: workout.id,
        date,
        title: (workout.title ?? "").trim(),
        ...(workout.routine_id ? { routineId: workout.routine_id } : {}),
      },
    ];
  });
}

/**
 * Stimulus defs for exercises you logged that aren't in any routine, so
 * scoring can read every logged set. Registers them like routine exercises.
 */
export function loggedExerciseDefs(
  workouts: HevyWorkout[],
  templates: HevyExerciseTemplate[],
  known: ExerciseDef[],
): ExerciseDef[] {
  const byId = new Map(templates.map((template) => [template.id, template]));
  const seen = new Set(known.map((def) => def.id));
  const defs: ExerciseDef[] = [];
  for (const workout of workouts) {
    for (const exercise of workout.exercises ?? []) {
      const templateId = exercise.exercise_template_id;
      if (!templateId || seen.has(templateId)) continue;
      seen.add(templateId);
      const template = byId.get(templateId);
      defs.push(exerciseDefFromHevy(template, exercise.title || template?.title || templateId, templateId));
    }
  }
  registerExercises(defs);
  return defs;
}
