"use client";

import { useEffect, type RefObject } from "react";
import { TABLE_H, TABLE_W } from "./tableMotion";

/** Show the still picture if the clip hasn't started by now. */
const START_TIMEOUT_MS = 2500;

/**
 * The picture behind the landing line. On wide screens the camera's center stays in the middle of the page,
 * which leaves the left side dark for the words; on narrow ones the table sits at the bottom, under them.
 */
export function TableScene({
  pictureRef,
  videoRef,
  play,
  still,
  rested,
  hidden,
  onReady,
  onRest,
  onFail,
}: {
  pictureRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Start the clip. */
  play: boolean;
  /** Skip the clip and show how it ends. */
  still: boolean;
  /** The clip is over: let the yellow breathe. */
  rested: boolean;
  hidden: boolean;
  onReady: () => void;
  onRest: () => void;
  onFail: () => void;
}) {
  // The video can be ready before React is.
  useEffect(() => {
    if ((videoRef.current?.readyState ?? 0) >= HTMLMediaElement.HAVE_FUTURE_DATA) onReady();
  }, [videoRef, onReady]);

  useEffect(() => {
    const video = videoRef.current;
    if (!play || still || !video) return;
    let active = true;
    video.play().catch((error: unknown) => {
      // React re-running the effect interrupts play(); that isn't the browser refusing it.
      if (active && !(error instanceof DOMException && error.name === "AbortError")) onFail();
    });
    const start = window.setTimeout(() => {
      if (video.currentTime === 0) onFail();
    }, START_TIMEOUT_MS);
    return () => {
      active = false;
      window.clearTimeout(start);
    };
  }, [videoRef, play, still, onFail]);

  const layer = "absolute inset-0 h-full w-full max-w-none";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        ref={pictureRef}
        className={`hg-table absolute ${hidden ? "invisible" : ""}`}
        style={{ aspectRatio: `${TABLE_W} / ${TABLE_H}` }}
      >
        {/* Browsers differ slightly on how dark video black is; the page color always wins over it. */}
        <div className="absolute inset-0 bg-bg" />
        {still ? null : (
          <video
            ref={videoRef}
            className={`${layer} mix-blend-lighten motion-reduce:hidden`}
            src="/landing/table.mp4"
            width={TABLE_W}
            height={TABLE_H}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            tabIndex={-1}
            onCanPlay={onReady}
            onEnded={onRest}
            onError={onFail}
          />
        )}
        {/* Much cleaner and twice the size of the clip, so it takes over as soon as the camera stops. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative, already sized and compressed */}
        <img
          src="/landing/table-rest.webp"
          alt=""
          width={TABLE_W}
          height={TABLE_H}
          fetchPriority="low"
          className={`${layer} transition-opacity duration-700 motion-reduce:opacity-100 motion-reduce:transition-none ${rested || still ? "" : "opacity-0"}`}
        />
        {rested || still ? <div className="hg-breathe absolute inset-0" /> : null}
      </div>
    </div>
  );
}
