#!/usr/bin/env bash
# Monte le film d'introduction : quatre plans, fondus de 0,6 s, muet, 1280x720.
# Usage : tools/film.sh (depuis la racine ; lit refs/, ecrit public/film/)
set -euo pipefail
S="scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720,fps=24,setsar=1,format=yuv420p"
F="[0]trim=0.3:4.1,setpts=PTS-STARTPTS,$S[a];[1]trim=0.3:4.1,setpts=PTS-STARTPTS,$S[b];[2]trim=0.3:4.1,setpts=PTS-STARTPTS,$S[c];[3]trim=0:5,setpts=PTS-STARTPTS,$S[d]
;[a][b]xfade=duration=0.6:offset=3.2[x];[x][c]xfade=duration=0.6:offset=6.4[y];[y][d]xfade=duration=0.6:offset=9.6[v]"
I="-i refs/film-4-maison.mp4 -i refs/film-3-port.mp4 -i refs/film-2-entrepot.mp4 -i refs/film-1-ville.mp4"
ffmpeg -y -loglevel error $I -filter_complex "$F" -map "[v]" -an -c:v libx264 -preset slow -crf 25 -movflags +faststart public/film/intro.mp4
ffmpeg -y -loglevel error -i public/film/intro.mp4 -frames:v 1 -c:v libwebp -quality 78 public/film/debut.webp
ffmpeg -y -loglevel error -sseof -0.2 -i public/film/intro.mp4 -frames:v 1 -c:v libwebp -quality 78 public/film/fin.webp
