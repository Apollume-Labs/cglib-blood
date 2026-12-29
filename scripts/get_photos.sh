#!/usr/bin/env bash
# Downloads OpenCV's 26 sample photos of a chessboard and checks their SHA-256 sums.
# Usage: scripts/get_photos.sh FOLDER
set -euo pipefail
folder=${1:?usage: scripts/get_photos.sh FOLDER}
sums=$(cd "$(dirname "$0")" && pwd)/photos.sha256
# The commit of OpenCV's tag 5.1.0.
from=https://raw.githubusercontent.com/opencv/opencv/e4f78fbcf1a773fbed69e14500e8b734963eb585/samples/data
mkdir -p "$folder"
cd "$folder"
while read -r _ name; do curl --proto '=https' --retry 3 -fsSL -o "$name" "$from/$name"; done < "$sums"
if command -v sha256sum > /dev/null; then sha256sum -c "$sums"; else shasum -a 256 -c "$sums"; fi
