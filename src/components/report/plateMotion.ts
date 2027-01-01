/**
 * Where the plates and camera are in the "overall" clip, second by second. The clip is rendered from
 * this (tools/plate) and the app projects the live score colors onto it with the same numbers.
 * World: the bar runs along z, plates face +z and have a radius of 1.
 */
export type Vec3 = [number, number, number];

export const CLIP_W = 960;
export const CLIP_H = 600;
export const FOV_DEG = 16.2;
export const CAMERA_DISTANCE = 9;
/** Half a plate's thickness at the rim. */
export const RIM_HALF = 0.092;
/** Painted part of the rim. */
export const RIM_INNER = 0.845;
export const SLEEVE_RADIUS = 0.111;

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** CSS-style cubic bezier, so each move is one continuous curve. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const at = (a: number, b: number, s: number) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < x) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

/** One even swing: the side view gets its moment, and the last bit eases in. */
export const swing = bezier(0.6, 0, 0.4, 1);

export function orbit(azimuthDeg: number, elevationDeg: number, distance: number, target: Vec3): Vec3 {
  const a = (azimuthDeg * Math.PI) / 180;
  const e = (elevationDeg * Math.PI) / 180;
  return [
    target[0] + Math.sin(a) * Math.cos(e) * distance,
    target[1] + Math.sin(e) * distance,
    target[2] + Math.cos(a) * Math.cos(e) * distance,
  ];
}

export const OVERALL_SECONDS = 3.9;
export const OVERALL_SLEEVE_END = 1.8;
/** How far apart the plates start, on top of where they end up. */
const SPREAD = 0.5;

/** Loaded like a real bar, heaviest first: coverage is the 45 lb plate, growth the 35, recovery the 25. */
export const OVERALL_SIZES = [1, 0.8, 0.62];

export type OverallPlate = { /** Center along the bar. */ z: number; size: number };
export type OverallPose = { eye: Vec3; at: Vec3; /** Back to front. */ plates: OverallPlate[] };

export function overallPose(time: number): OverallPose {
  const turn = swing(clamp01(time / 3.3));
  const close = swing(clamp01((time - 0.5) / 2.5));
  const at: Vec3 = [0, 0, 0.5 * (1 - turn)];
  // The big plate sits at z = 0, where its rim lines up with the live ring.
  let touching = 0;
  const plates = OVERALL_SIZES.map((size, i) => {
    if (i > 0) touching += 0.093 * (OVERALL_SIZES[i - 1] + size);
    return { z: touching + SPREAD * i * (1 - close), size };
  });
  return {
    eye: orbit(52 * (1 - turn), 8 * (1 - turn), CAMERA_DISTANCE, at),
    at,
    plates,
  };
}

/** World to clip pixels (CLIP_W × CLIP_H). */
export function projector(eye: Vec3, at: Vec3): (point: Vec3) => [number, number] {
  const normalize = (v: Vec3): Vec3 => {
    const length = Math.hypot(...v);
    return [v[0] / length, v[1] / length, v[2] / length];
  };
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const forward = normalize([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const scale = CLIP_H / 2 / Math.tan((FOV_DEG * Math.PI) / 360);
  return (point) => {
    const d: Vec3 = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
    const depth = dot(d, forward);
    return [CLIP_W / 2 + (dot(d, right) / depth) * scale, CLIP_H / 2 - (dot(d, up) / depth) * scale];
  };
}
