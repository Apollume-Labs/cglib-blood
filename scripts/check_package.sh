#!/usr/bin/env bash
# Adds the library to a new project through git, the way other people do it, and runs that project.
# It uses the last commit, not changes that are not committed.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export BLOOD_PKG_CACHE=$work/cache
git clone -q --bare "$repo" "$work/cglib.git"
git -C "$work/cglib.git" tag -f check HEAD > /dev/null

mkdir "$work/app"
cd "$work/app"
printf 'Package {\n    name: "app"\n    entry: "app.main"\n}\n' > package.blood
cat > main.blood <<'EOF'
namespace app

pub fn main() -> u8 needs { std.sys.Stdio } {
    let board = cglib.Board { cols: 9, rows: 6, square: 25.0 }
    let gray: Vec<u8> = []
    for _ in 0..(640 * 480) { gray.push(128) }
    let answer = match try cglib.find_corners(gray, 640, 480, board) {
        .Ok(_) => "found"
        .Err(e) => "$e"
    }
    std.sys.Stdio.eprintln(answer)
    if answer == "Error.BoardNotFound" { 0 } else { 1 }
}
EOF
blood pkg add "file://$work/cglib.git" --tag check --path cglib
blood check
blood run

# The program in the README must compile and run too. Without photos it asks for them.
sed -n '/^namespace app$/,/^```$/p' "$repo/README.md" | sed '$d' > main.blood
blood pkg add image
blood check
answer=$(blood run 2>&1) && exit 1
[[ $answer == *"At least 3 photos"* ]]
blood build app.main -o app
[[ -z ${PHOTOS:-} ]] || ./app "$PHOTOS"/left*.jpg
