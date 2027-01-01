// The moves, one function per clip: time in seconds -> what the renderer draws.
import { bezier, clamp01, orbit, overallPose, OVERALL_SECONDS, OVERALL_SLEEVE_END, swing, type Vec3 } from "../../src/components/report/plateMotion.ts";

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const mix3 = (a: Vec3, b: Vec3, u: number): Vec3 => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
const soft = bezier(0.4, 0, 0.3, 1);
const KEY = { p: [-3.2, 3.4, 3.2] as Vec3, w: 1.5, h: 1.5, i: 10 };
const WHITE = [0.92, 0.92, 0.92];

/** Slides in fast, then stops dead with a tiny knock back. */
function slide(time: number, start: number, seconds: number, from: number, to: number) {
  const u = (time - start) / seconds;
  if (u < 1) return mix(from, to, Math.max(0, u) ** 0.92);
  const after = time - start - seconds;
  return to + 0.035 * Math.exp(-after * 16) * Math.abs(Math.sin(after * 26));
}
/** The bar dips as weight lands on it. */
function dip(time: number, landed: number, size: number) {
  const after = time - landed;
  return after <= 0 ? 0 : -size * Math.exp(-after * 6.5) * Math.sin(after * 24);
}
const shift = (v: Vec3, y: number): Vec3 => [v[0], v[1] - y, v[2]];

function coverage(t: number) {
  const turn = swing(clamp01(t / 3.15));
  const light = soft(clamp01((t - 0.55) / 1.0));
  const along = mix(1.3, -1.5, soft(clamp01((t - 0.05) / 0.85)));
  const at: Vec3 = [0, 0, mix(0.3, 0, turn)];
  const y = dip(t, 1.3, 0.03);
  const cut = soft(clamp01((t - 3.0) / 0.45));
  return {
    eye: shift(orbit(mix(72, 0, turn), mix(6, 0, turn), 9 * (5.6 / 9) ** (1 - soft(clamp01(t / 1.9))), at), y),
    at: shift(at, y),
    plates: [{ p: [0, 0, slide(t, 0.45, 0.85, 3.6, 0)] }],
    sleeve: 0.62, split: cut, enamel: cut, val: [0],
    // A small light runs down the bar, then opens up into the key light.
    L: { p: mix3([0.9, 4.2, along], KEY.p, light), to: mix3([0, 0, along], [0, 0, 0], light), w: mix(0.42, KEY.w, light), h: mix(0.3, KEY.h, light), i: mix(26, KEY.i, light) * soft(clamp01(t / 0.3)) },
  };
}

const growthClip = (sizes: number[]) => (t: number) => {
  const turn = swing(clamp01(t / 3.15));
  const at: Vec3 = [0, 0, mix(0.35, 0, turn)];
  const lands = [0.85, 1.1, 1.35, 1.6, 1.88];
  // Small one against the collar, each bigger one in front; the last ends at z = 0.
  const z = sizes.map(() => 0);
  for (let i = sizes.length - 2; i >= 0; i--) z[i] = z[i + 1] - 0.093 * (sizes[i] + sizes[i + 1]);
  const y = lands.reduce((sum, time, i) => sum + dip(t, time, 0.018 * sizes[i]), 0);
  const cut = soft(clamp01((t - 3.0) / 0.45));
  return {
    eye: shift(orbit(mix(62, 0, turn), mix(9, 0, turn), 9, at), y),
    at: shift(at, y),
    plates: sizes.map((s, i) => ({ p: [0, 0, slide(t, lands[i] - 1.6, 1.6, 5, z[i])], s })).reverse(),
    sleeve: 0.62, collar: z[0] + 0.093 * (1 - sizes[0]), split: cut, enamel: cut, val: [0],
    L: { ...KEY, i: KEY.i * soft(clamp01(t / 0.4)) },
  };
};

function recovery(t: number) {
  const settle = clamp01((t - 0.0) / 2.65);
  const tilt = ((32 * Math.PI) / 180) * (1 - settle) ** 0.85;
  // It goes round fast at first, then slower. The face itself barely turns, like a real dropped plate.
  const turns = (time: number) => { const u = clamp01(time / 2.65); return 2 * Math.PI * (4.1 * u - 1.5 * u * u); };
  let spin = 0;
  for (let i = 0, n = 200; i < n; i++) {
    const a = mix(t, 2.65, i / n), b = mix(t, 2.65, (i + 1) / n);
    if (t < 2.65) spin += (turns(b) - turns(a)) * (1 - Math.cos(((32 * Math.PI) / 180) * (1 - clamp01((a + b) / 5.3)) ** 0.85));
  }
  const phi = turns(t) + 0.6;
  const n: Vec3 = [Math.sin(tilt) * Math.cos(phi), Math.cos(tilt), Math.sin(tilt) * Math.sin(phi)];
  // Tilt the "top of the lettering" direction along with the face.
  const u0: Vec3 = [Math.sin(spin), 0, -Math.cos(spin)];
  const k = -(u0[0] * n[0] + u0[2] * n[2]) / (1 + n[1]);
  const up: Vec3 = [u0[0] + k * n[0], k * (1 + n[1]), u0[2] + k * n[2]];
  const look = swing(clamp01(t / 3.1));
  const e = (mix(33, 90, look) * Math.PI) / 180;
  const at: Vec3 = [0, mix(0.42, 0.095, look), 0];
  const cut = soft(clamp01((t - 3.0) / 0.45));
  return {
    eye: [0, at[1] + Math.sin(e) * 9, Math.cos(e) * 9], at, up: [0, 0, -1],
    plates: [{ p: [0, 0.003 + Math.sin(tilt) * 0.985 + Math.cos(tilt) * 0.092, 0], n, up }],
    bar: false, floor: 1 - soft(clamp01((t - 2.2) / 0.9)), split: cut, enamel: cut, val: [0],
    L: { p: [-3.2, 3.2, -3.4], to: [0, 0, 0], w: 1.5, h: 1.5, i: mix(5.5, KEY.i, look) * soft(clamp01(t / 0.35)) },
  };
}

function overall(t: number) {
  const pose = overallPose(t);
  return {
    eye: pose.eye, at: pose.at,
    plates: pose.plates.map(({ z, size }) => ({ p: [0, 0, z], s: size })).reverse(),
    sleeve: OVERALL_SLEEVE_END, collar: 0, split: 1, enamel: 1, val: [10, 10, 10], paint: [WHITE, WHITE, WHITE],
    L: { ...KEY, i: KEY.i * soft(clamp01(t / 0.45)) },
  };
}

export const clips: Record<string, { seconds: number; at: (t: number) => object }> = {
  coverage: { seconds: 3.5, at: coverage },
  "growth-up": { seconds: 3.5, at: growthClip([0.46, 0.6, 0.74, 0.87, 1]) },
  "growth-flat": { seconds: 3.5, at: growthClip([1, 1, 1, 1, 1]) },
  recovery: { seconds: 3.5, at: recovery },
  overall: { seconds: OVERALL_SECONDS, at: overall },
  // One still: the rim in white paint. The app tints it with the score's color.
  enamel: { seconds: 0, at: () => ({ ...coverage(3.5), val: [10], paint: [WHITE] }) },
};
