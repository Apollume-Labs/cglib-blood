#!/usr/bin/env bash
# Builds the files of a release into dist/release, with their SHA-256 sums.
# Usage: scripts/build_release.sh VERSION PHOTOS    (needs Linux x86-64, musl-dev, lld, Python 3 and Node)
#
# The tool is linked with musl and built for every x86-64 processor, so it runs on any Linux distribution.
# A normal build needs a processor with AVX2 and the glibc of the machine that built it.
set -euo pipefail
version=${1:?usage: scripts/build_release.sh VERSION PHOTOS}
photos=$(realpath "${2:?usage: scripts/build_release.sh VERSION PHOTOS}")
cd "$(dirname "$0")/.."
for file in cglib cli web; do
  grep -qF "version: \"$version\"" "$file/package.blood" || { echo "$file/package.blood does not say version $version" >&2; exit 1; }
done
grep -qE "^## ${version//./\\.} - [0-9]{4}-[0-9]{2}-[0-9]{2}$" CHANGELOG.md || { echo "CHANGELOG.md has no part with a date for $version" >&2; exit 1; }

out=dist/release
tool=$out/cglib-tool-$version-linux-x86_64
rm -rf "$out"
mkdir -p "$out"
web/build.sh
node web/web_test.cjs
cp dist/calibrate.html "$out/"
BLOOD_CPU=x86-64 blood build cglib_cli.main --target x86_64-unknown-linux-musl -o "$tool"
node scripts/check_photos.cjs "$tool" "$photos"

blood_folder=$(dirname "$(realpath "$(command -v blood)")")
{
  echo "CGLib for Blood"; echo; cat LICENSE
  printf '\n\nBlood, parts of which are inside the page and the tool\n\n'; cat "$blood_folder/LICENSE" "$blood_folder/THIRD-PARTY-NOTICES.md"
  printf '\n\nUnicode data\n\n'; cat "$blood_folder/UNICODE-LICENSE.txt"
  printf '\n\nmusl, which is inside the Linux tool\n\n'; cat /usr/share/doc/musl-dev/copyright
} > "$out/LICENSES.txt"

cd "$out"
sha256sum calibrate.html cglib-tool-* LICENSES.txt | tee SHA256SUMS.txt
