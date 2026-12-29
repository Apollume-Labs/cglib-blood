#!/bin/sh
# Builds dist/calibrate.html, one file that works without a server or a network.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
blood build cglib_web --target wasm32-unknown-unknown --emit cdylib -o dist/cglib.wasm
python3 - <<'PY'
import base64
page = open("web/page.html", encoding="utf-8").read()
code = base64.b64encode(open("dist/cglib.wasm", "rb").read()).decode()
assert page.count("@WASM@") == 1
open("dist/calibrate.html", "w", encoding="utf-8").write(page.replace("@WASM@", code))
PY
ls -l dist/calibrate.html
