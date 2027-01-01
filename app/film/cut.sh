#!/usr/bin/env bash
# Joins what film/film.ts wrote into one video and one picture.
#
#   film/cut.sh [folder]        needs ffmpeg
set -euo pipefail
cd "${1:-film/out}"

still() { echo -framerate 30 -loop 1 -t "$2" -i "$1"; }
# shellcheck disable=SC2046
ffmpeg -hide_banner -loglevel warning -y \
  -f concat -safe 0 -i pages.txt -f concat -safe 0 -i lines.txt \
  $(still first.png 5) $(still last.png 6) \
  -filter_complex "
    [0:v]fps=30,scale=1920:960,setsar=1[page];
    [1:v]fps=30,scale=1920:120,setsar=1[line];
    [page][line]vstack=shortest=1,fade=in:0:12[middle];
    [2:v]setsar=1,fade=out:138:12[first];
    [3:v]setsar=1,fade=in:0:12[last];
    [first][middle][last]concat=n=3:v=1,format=yuv420p[film]" \
  -map "[film]" -c:v libx264 -preset slow -crf 23 -movflags +faststart handpenny.mp4
ffprobe -v error -show_entries format=duration,size -of default=nw=1 handpenny.mp4
