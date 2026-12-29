// Fails when the results for OpenCV's 26 sample photos get worse. It needs nothing but Node.
// Usage: node scripts/check_photos.cjs TOOL PHOTOS
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const [tool, photos] = process.argv.slice(2).map(p => path.resolve(p));
// The results of version 0.1.0. With the same corners, OpenCV 5.1.0 computes the same numbers.
const expected = {
  left: { fx: 533.176, fy: 533.254, cx: 341.860, cy: 233.881, k1: -0.2833, rms: 0.1781 },
  right: { fx: 537.298, fy: 536.845, cx: 326.936, cy: 249.161, k1: -0.2956, rms: 0.1804 },
};
// How far a value may move. The uncertainty of the camera itself is about 0.4 pixels.
const allowed = { fx: 0.2, fy: 0.2, cx: 0.2, cy: 0.2, k1: 0.002 };
let bad = 0;
for (const [side, want] of Object.entries(expected)) {
  const files = fs.readdirSync(photos).filter(f => f.startsWith(side) && f.endsWith(".jpg")).sort().map(f => path.join(photos, f));
  const got = JSON.parse(execFileSync(tool, ["9", "6", "1", ...files], { encoding: "utf8" }));
  const problems = Object.keys(allowed).filter(k => !(Math.abs(got[k] - want[k]) <= allowed[k])).map(k => `${k} is ${got[k]}, expected ${want[k]}`);
  if (files.length !== 13 || got.views.length !== 13) problems.push(`board found in ${got.views.length} of ${files.length} photos, expected 13 of 13`);
  if (!(got.rms <= want.rms + 0.005)) problems.push(`error is ${got.rms} pixels, expected ${want.rms}`);
  console.log(`${side}: ${got.views.length} boards, error ${got.rms.toFixed(4)}, fx ${got.fx.toFixed(3)}, cx ${got.cx.toFixed(3)}`, problems.length ? "WORSE" : "ok");
  problems.forEach(p => console.error("  " + p));
  bad += problems.length;
}
process.exitCode = bad ? 1 : 0;
