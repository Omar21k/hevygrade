#!/bin/sh
# sh tools/plate/encode.sh <render dir> [clip...]   turns rendered frames into the files the app serves
dir=$1; shift
out="$(dirname "$0")/../../public/reveal"; mkdir -p "$out"
for clip in "${@:-coverage}"; do
  ffmpeg -y -loglevel error -framerate 30 -i "$dir/$clip/%04d.png" \
    -vf "hqdn3d=1.2:1:2:2,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
    -c:v libx264 -preset slow -crf 21 -pix_fmt yuv420p -color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -an -movflags +faststart "$out/$clip.mp4"
done
