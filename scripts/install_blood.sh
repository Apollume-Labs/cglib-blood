#!/usr/bin/env bash
# Installs the Blood version of this project from its GitHub release, after a check of the SHA-256 sum.
# Usage: scripts/install_blood.sh FOLDER    (then add the printed folder to PATH)
set -euo pipefail
version=0.0.26
folder=${1:?usage: scripts/install_blood.sh FOLDER}
releases=https://github.com/anomalyco/blood/releases/download/v$version
# The commit of the tag v0.0.26. The Windows installer is read from there.
commit=5e39bf1df33b6f948a10ad29dc8060682bf0233d

case "$(uname -sm)" in
  "Linux x86_64")  file=linux-x86_64.tar.gz   sum=48d8559540831112ae35d5699db990eec5176566eee8e3ac29505fd34e62c1e6 ;;
  "Linux aarch64") file=linux-arm64.tar.gz    sum=5dfb7513c951b806aa32caf6c2bfedefd07e509571634624f5f27062ad219870 ;;
  "Darwin arm64")  file=macos-arm64.tar.gz    sum=d057a989731a975d68da322a5cee546b72dff5a0553ae9a7df0bf3cdbe2bf028 ;;
  MINGW*x86_64)    file=windows-x86_64.zip    sum=99ce754484151e748bb0a02d67c5e2889c25ba56f1b1a805a28bc4d96d3f3cbb ;;
  *) echo "Blood $version has no release for $(uname -sm)" >&2; exit 1 ;;
esac
file=blood-$version-$file

[ ! -e "$folder" ] || { echo "$folder exists already" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Git for Windows has no shasum, and macOS had no sha256sum for a long time.
check() { if command -v sha256sum > /dev/null; then sha256sum -c -; else shasum -a 256 -c -; fi; }
get() { curl --proto '=https' --retry 3 -fsSL -o "$work/$1" "$2"; echo "$3  $work/$1" | check >&2; }

get "$file" "$releases/$file" "$sum"
if [[ $file == *.zip ]]; then
  # The zip needs Blood's own installer, which also restores the exact file times.
  get install.ps1 "https://raw.githubusercontent.com/anomalyco/blood/$commit/tools/install/install.ps1" \
    1c80c4dfb0140b60b75ca2821d3651321e045806b4325b7913be9db40be9d156
  echo "$sum  $file" > "$work/SHA256SUMS.txt"
  pwsh -NoProfile -File "$(cygpath -w "$work/install.ps1")" -ArchivePath "$(cygpath -w "$work/$file")" \
    -ChecksumsPath "$(cygpath -w "$work/SHA256SUMS.txt")" -InstallRoot "$(cygpath -w "$folder")" -NoPathUpdate >&2
  cygpath -w "$folder/bin"
else
  mkdir -p "$folder"
  tar -xzf "$work/$file" -C "$folder"
  echo "$folder"
fi
