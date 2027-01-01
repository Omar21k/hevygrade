# Plate clips

The score reveal plays short clips of an iron plate. They are rendered here, ahead of time, with a small
path tracer that runs in headless Chrome. The score colors and number are not in the footage: the app draws
them live (`PlateReveal.tsx`, `overallPaint.ts`).

- `clips.mts`: the camera and plate moves, in seconds. The overall clip's moves live in
  `src/components/report/plateMotion.ts`, because the app uses the same numbers to paint the rims.
- `renderer.html`: the plate, bar, floor, table and light.

The landing page has two clips of its own, `table` (plays while the line types) and `table-go` (through the plate,
on "Find out"). They go to `public/landing`. `src/components/landing/tableMotion.ts` holds the timing the app shares
with them: change it and render both again, with `SCALE=1.33333` and 40 samples. `table-rest` and `table-low` are stills of the resting picture, with
bright and dim yellow: render them with `SCALE=2` and 400 samples, because people look at them for longest. Save
them as `.webp` next to the clips. `SCALE=0.3` in front of a render makes a quick draft.

Needs Node 24+, Chrome and ffmpeg. The landing clips also need Python 3 with numpy, scipy and Pillow
(`despeckle.py`).

```sh
node tools/plate/render.mjs out coverage 36              # every frame (finished ones are skipped)
node tools/plate/render.mjs out coverage 16 0.5,1.3,2.4  # a few moments, to check a change
sh tools/plate/encode.sh out coverage                    # out/coverage/*.png -> public/reveal/coverage.mp4
```

`enamel` is one still (the rim in white paint). Save it as `public/reveal/enamel.webp`.
If you change `plateMotion.ts`, render `overall` again or the colors will slide off the rims.
