#!/bin/zsh
# Double-click to open Swing Check in your browser. Close this window to stop it.
cd "${0:A:h}" || exit 1
PORT=8321
( sleep 1; open "http://localhost:$PORT/" ) &
exec python3 -m http.server $PORT --bind 127.0.0.1
