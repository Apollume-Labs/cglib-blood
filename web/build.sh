#!/bin/sh
# Builds dist/calibrate.html, one file that works without a server or a network.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
blood build cglib_web --target wasm32-unknown-unknown --emit cdylib -o dist/cglib.wasm
python3 - <<'PY'
import base64, html, os, shutil
page = open("web/page.html", encoding="utf-8").read()
code = base64.b64encode(open("dist/cglib.wasm", "rb").read()).decode()
assert page.count("@WASM@") == 1 and page.count("@LICENSES@") == 1
# The page contains parts of Blood, whose licenses ask for these notices.
blood = os.path.dirname(os.path.realpath(shutil.which("blood")))
notices = [open("LICENSE", encoding="utf-8").read(), "Blood, parts of which are inside this page"]
notices += [open(f"{blood}/{name}", encoding="utf-8").read() for name in ("LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt")]
page = page.replace("@LICENSES@", html.escape("\n\n".join(notices)))
open("dist/calibrate.html", "w", encoding="utf-8").write(page.replace("@WASM@", code))
PY
ls -l dist/calibrate.html
