"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clamp01, swing } from "../report/plateMotion";
import { GO_SECONDS, goCoversAt, goHole, LENS_X, TABLE_H, TABLE_W } from "./tableMotion";

const TO = "/connect";
/** Let the page's own clip load first. */
const LOAD_AFTER_MS = 1200;
/** Whatever goes wrong, you still get to the next page. */
const GIVE_UP_MS = 8000;
const ASPECT = TABLE_W / TABLE_H;

let open: ((picture: DOMRect) => boolean) | null = null;
/** Once per page load: it's a nice surprise the first time and a delay after that. */
let used = false;

/**
 * Fly through the plate to the connect page. `picture` is where the resting picture is on screen.
 * Returns false when it can't play, and the link should just work as a link.
 */
export function goThroughPlate(picture: DOMRect): boolean {
  return open?.(picture) ?? false;
}

/**
 * Lives in the root layout so the footage keeps playing while the page underneath changes. Once the plate
 * covers the screen we change pages, then open the hole in the iron onto the new one.
 */
export function PlateDoor() {
  const router = useRouter();
  const pathname = usePathname();
  const [flying, setFlying] = useState(false);
  const [load, setLoad] = useState(false);
  const arrived = useRef(false);
  const frame = useRef(0);
  const coverRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const home = pathname === "/";

  useEffect(() => {
    arrived.current = pathname === TO;
  }, [pathname]);

  useEffect(() => {
    if (!home || used) return;
    const wait = window.setTimeout(() => setLoad(true), LOAD_AFTER_MS);
    return () => window.clearTimeout(wait);
  }, [home]);

  const start = useCallback(
    (picture: DOMRect) => {
      const cover = coverRef.current;
      const video = videoRef.current;
      if (used || !cover || !video || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return false;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
      used = true;

      const began = performance.now();
      let pushed = false;
      let stopped = false;
      const push = () => {
        if (!pushed) router.push(TO);
        pushed = true;
      };
      const finish = () => {
        stopped = true;
        cancelAnimationFrame(frame.current);
        push();
        setFlying(false);
      };

      const draw = () => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const time = video.currentTime;
        // From where the picture rests to filling the screen, centered on the plate.
        const move = swing(clamp01(time / 0.6));
        const tall = Math.max(picture.height, height, width / 2 / (LENS_X * ASPECT));
        const size = picture.height + (tall - picture.height) * move;
        const fromX = picture.left + picture.width * LENS_X;
        const fromY = picture.top + picture.height / 2;
        const x = fromX + (width / 2 - fromX) * move;
        const y = fromY + (height / 2 - fromY) * move;
        video.style.height = `${size}px`;
        video.style.transform = `translate(${x - size * ASPECT * LENS_X}px, ${y - size / 2}px)`;

        const covered = goCoversAt(Math.hypot(width, height) / size);
        const past = time >= covered;
        // Until then only the light parts are drawn, so the page shows around the plate.
        cover.style.mixBlendMode = past ? "normal" : "lighten";
        if (past) {
          push();
          if (arrived.current) {
            const hole = (goHole(time) * size) / 2;
            const shade = `rgb(0 0 0 / ${1 - clamp01((time - covered) / 0.07)})`;
            const mask = `radial-gradient(circle at ${x}px ${y}px, ${shade} ${hole * 0.95}px, #000 ${hole * 1.02}px)`;
            cover.style.maskImage = mask;
            cover.style.webkitMaskImage = mask;
          }
        }
        // The next page isn't there yet: hold on the iron instead of opening onto the old one.
        if (past && !arrived.current) video.pause();
        else if (video.paused && !video.ended) void video.play().catch(finish);
      };
      const tick = () => {
        if (stopped) return;
        draw();
        if (video.ended || video.currentTime >= GO_SECONDS - 0.01 || performance.now() - began > GIVE_UP_MS) finish();
        else frame.current = requestAnimationFrame(tick);
      };

      video.currentTime = 0;
      draw();
      setFlying(true);
      frame.current = requestAnimationFrame(tick);
      return true;
    },
    [router],
  );

  useEffect(() => {
    open = start;
    return () => {
      open = null;
    };
  }, [start]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  if (!flying && !(home && load)) return null;
  return (
    <div ref={coverRef} aria-hidden className={`fixed inset-0 z-50 overflow-hidden ${flying ? "" : "invisible"}`}>
      <video
        ref={videoRef}
        className="absolute left-0 top-0 w-auto max-w-none"
        style={{ aspectRatio: `${TABLE_W} / ${TABLE_H}` }}
        src="/landing/table-go.mp4"
        width={TABLE_W}
        height={TABLE_H}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        tabIndex={-1}
      />
    </div>
  );
}
