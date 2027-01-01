# Plate clips

The score reveal plays short clips of an iron plate. They are rendered here, ahead of time, with a small
path tracer that runs in headless Chrome. The score colors and number are not in the footage: the app draws
them live (`PlateReveal.tsx`, `overallPaint.ts`).

- `clips.mts`: the camera and plate moves, in seconds. The overall clip's moves live in
  `src/components/report/plateMotion.ts`, because the app uses the same numbers to paint the rims.
- `renderer.html`: the plate, bar, floor and light.

Needs Node 24+, Chrome and ffmpeg.

```sh
node tools/plate/render.mjs out coverage 36              # every frame (finished ones are skipped)
node tools/plate/render.mjs out coverage 16 0.5,1.3,2.4  # a few moments, to check a change
sh tools/plate/encode.sh out coverage                    # out/coverage/*.png -> public/reveal/coverage.mp4
```

`enamel` is one still (the rim in white paint). Save it as `public/reveal/enamel.webp`.
If you change `plateMotion.ts`, render `overall` again or the colors will slide off the rims.
