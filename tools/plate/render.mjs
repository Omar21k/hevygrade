// Renders the score-reveal clips in headless Chrome (WebGL path tracer, no dependencies).
//   node tools/plate/render.mjs <out dir> <clip> [samples] [t1,t2,...]
// Finished frames are skipped, so an interrupted render carries on where it stopped.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { clips } from "./clips.mts";
const [out, name, samples = "40", times] = process.argv.slice(2), N = +samples, FPS = 30, SHUTTER = 0.22;
const clip = clips[name], [W, H] = (clip.size || [960, 600]).map((v) => Math.round(v * (+process.env.SCALE || 1))), port = 9400 + (process.pid % 500), dir = resolve(out, name);
mkdirSync(dir, { recursive: true });
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--use-angle=metal", "--enable-gpu", "--allow-file-access-from-files", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "plate-"))}`, "file://" + resolve(import.meta.dirname, "renderer.html")], { stdio: "ignore" });
try {
  let tab;
  for (let i = 0; i < 60 && !tab; i++) { await new Promise((r) => setTimeout(r, 250)); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.includes("renderer.html")); } catch {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting[d.id]?.(d); };
  const evaluate = (expression) => new Promise((r) => { waiting[++id] = r; ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  await new Promise((r) => setTimeout(r, 500));
  const count = Math.max(1, Math.round(clip.seconds * FPS)), list = times ? times.split(",").map((t) => Math.round(+t * FPS)) : [...Array(count).keys()];
  const start = Date.now();
  for (const frame of list) {
    const file = join(dir, `${String(frame).padStart(4, "0")}.png`);
    if (existsSync(file)) continue;
    const step = SHUTTER / FPS / N / 2; // each sample covers its slice of the time the shutter is open
    const states = Array.from({ length: N }, (_, i) => {
      const t = Math.max(0, (frame + (((i * 0.618034) % 1) - 0.5) * SHUTTER) / FPS), state = clip.at(t), before = clip.at(Math.max(0, t - step)), after = clip.at(t + step);
      state.plates.forEach((plate, k) => (plate.v = plate.p.map((_, axis) => after.plates[k].p[axis] - before.plates[k].p[axis])));
      state.seed = frame; // otherwise the grain sits still while the picture moves under it
      return state;
    });
    const r = await evaluate(`shot(${JSON.stringify(states)},${W},${H})`), png = r.result?.result?.value;
    if (!png) throw new Error(JSON.stringify(r).slice(0, 1200));
    writeFileSync(file, Buffer.from(png.split(",")[1], "base64"));
  }
  console.log(name, list.length, "frames", ((Date.now() - start) / 1000).toFixed(1) + "s");
} finally { chrome.kill(); }
