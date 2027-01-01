#!/bin/sh
# sh tools/plate/encode.sh <render dir> [clip...]   turns rendered frames into the files the app serves
dir=$1; shift
public="$(dirname "$0")/../../public"
for clip in "${@:-coverage}"; do
  # The landing clips are bigger pictures on the first page people load, so they are squeezed harder.
  case $clip in
    table*) out="$public/landing" clean=2:1.5:5:5 crf=28 ;;
    *) out="$public/reveal" clean=1.2:1:2:2 crf=21 ;;
  esac
  mkdir -p "$out"
  ffmpeg -y -loglevel error -framerate 30 -i "$dir/$clip/%04d.png" \
    -vf "hqdn3d=$clean,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
    -c:v libx264 -preset slow -crf $crf -pix_fmt yuv420p -color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -an -movflags +faststart "$out/$clip.mp4"
done
