#!/bin/sh
# sh tools/plate/encode.sh <render dir> [clip...]   turns rendered frames into the files the app serves
dir=$1; shift
public="$(dirname "$0")/../../public"
for clip in "${@:-coverage}"; do
  frames="$dir/$clip"
  # The landing clips are bigger pictures on the first page people load, so they are squeezed harder.
  # Lone specks go first: they flicker, and squeezing turns them into blotches.
  case $clip in
    table*)
      out="$public/landing" clean= crf=25 frames="$dir/$clip-clean"
      python3 "$(dirname "$0")/despeckle.py" "$dir/$clip" "$frames" || exit 1 ;;
    *) out="$public/reveal" clean=hqdn3d=1.2:1:2:2, crf=21 ;;
  esac
  mkdir -p "$out"
  ffmpeg -y -loglevel error -framerate 30 -i "$frames/%04d.png" \
    -vf "${clean}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
    -c:v libx264 -preset slow -crf $crf -pix_fmt yuv420p -color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -an -movflags +faststart "$out/$clip.mp4"
done
