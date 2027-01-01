/**
 * Shared by the landing clips (tools/plate) and the app. The app places the footage and opens the hole
 * in the plate with the same numbers the clips are rendered from.
 */
import { bezier, clamp01 } from "../report/plateMotion.ts";

export const TABLE_W = 1440;
export const TABLE_H = 900;
/** The camera looks at this point of the frame, not its middle: there is extra picture on the right for wide screens. */
export const LENS_X = 0.4;
/** Tangent of half the vertical field of view. */
export const TABLE_TAN = 0.18726;

/** The line types while the camera pulls back from the bar to the table. */
export const INTRO_SECONDS = 2.8;
/** The top plate flies at you and you go through its hole. */
export const GO_SECONDS = 1;

/** Camera to the plate on the table, in plate radiuses, before and after the fly-through. */
export const GO_FROM = 18.85;
const GO_TO = 0.12;
const HOLE_RADIUS = 0.116;
const HALF_THICKNESS = 0.09;
const rush = (u: number) => u ** 2;

export function goDistance(time: number): number {
  return GO_FROM * (GO_TO / GO_FROM) ** rush(clamp01(time / GO_SECONDS));
}

/** When the plate covers this much around the center of the picture (in half heights), nothing behind it shows. */
export function goCoversAt(reach: number): number {
  const distance = 0.97 / (reach * TABLE_TAN);
  return GO_SECONDS * Math.sqrt(Math.log(distance / GO_FROM) / Math.log(GO_TO / GO_FROM));
}

/** What you can see through: the far end of the hole, in half heights of the picture. */
export function goHole(time: number): number {
  return HOLE_RADIUS / (goDistance(time) + HALF_THICKNESS) / TABLE_TAN;
}

/** One continuous pull-back that coasts to a stop. */
export const pullBack = bezier(0.45, 0, 0.25, 1);
