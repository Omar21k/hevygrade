import {
  CLIP_H,
  CLIP_W,
  clamp01,
  overallPose,
  OVERALL_SECONDS,
  OVERALL_SLEEVE_END,
  projector,
  RIM_HALF,
  RIM_INNER,
  SLEEVE_RADIUS,
  type Vec3,
} from "./plateMotion";

export type PlatePaint = { score: number; color: string };

/** What an unfilled block is multiplied by: the clip's white paint becomes dark iron. */
const EMPTY = "#45484b";
/** The three scores drain away as the plates line up, ready for the overall to fill. */
const DRAIN_FROM = OVERALL_SECONDS - 0.5;
const DRAIN_SECONDS = 0.45;
const ARC_STEPS = 6;

function onPlate(blocks: number, radius: number, z: number): Vec3 {
  const angle = (blocks / 10) * 2 * Math.PI;
  return [Math.sin(angle) * radius, Math.cos(angle) * radius, z];
}

/**
 * Colors the white rims in the "overall" clip with the real scores. The canvas sits on the clip with
 * multiply blending, so the light and shadow in the footage stay.
 */
export function paintOverall(ctx: CanvasRenderingContext2D, time: number, paints: PlatePaint[]) {
  const pose = overallPose(time);
  const project = projector(pose.eye, pose.at);
  const left = 1 - clamp01((time - DRAIN_FROM) / DRAIN_SECONDS);

  const trace = (points: Vec3[]) => {
    ctx.beginPath();
    for (const point of points) ctx.lineTo(...project(point));
    ctx.closePath();
  };
  const circle = (radius: number, z: number) => trace(Array.from({ length: 72 }, (_, i) => onPlate(i / 7.2, radius, z)));
  const erase = (draw: () => void) => {
    ctx.globalCompositeOperation = "destination-out";
    draw();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  };
  const eraseTube = (radius: number, from: number, to: number) => {
    for (let i = 0; i <= 12; i++) erase(() => circle(radius, from + ((to - from) * i) / 12));
  };
  const strip = (from: number, to: number, a: [number, number], b: [number, number], color: string) => {
    const along = Array.from({ length: ARC_STEPS + 1 }, (_, i) => from + ((to - from) * i) / ARC_STEPS);
    trace([...along.map((at) => onPlate(at, ...a)), ...along.reverse().map((at) => onPlate(at, ...b))]);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.fill();
    ctx.stroke();
  };

  ctx.clearRect(0, 0, CLIP_W, CLIP_H);
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  pose.plates.forEach(({ z, size }, index) => {
    const filled = paints[index].score * left;
    const half = RIM_HALF * size;
    const face = z + half;
    const blocks = Array.from({ length: 10 }, (_, i) => i).flatMap((i): [number, number, string][] => {
      const end = Math.min(i + 1, Math.max(i, filled));
      const parts: [number, number, string][] = [];
      if (end < i + 1) parts.push([end, i + 1, EMPTY]);
      if (end > i) parts.push([i, end, paints[index].color]);
      return parts;
    });
    // This plate hides the ones behind it.
    // Its edges are rounded, so erase a touch less at the faces or unpainted white shows through.
    eraseTube(0.994 * size, z - half + 0.03 * size, face - 0.03 * size);
    eraseTube(0.97 * size, z - half, face);
    for (const [from, to, color] of blocks) strip(from, to, [size, z], [size, face], color);
    erase(() => circle(0.985 * size, face));
    for (const [from, to, color] of blocks) strip(from, to, [RIM_INNER * size, face], [size, face], color);
    eraseTube(SLEEVE_RADIUS, face, OVERALL_SLEEVE_END);
  });
}
