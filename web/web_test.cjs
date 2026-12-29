// Calls the WebAssembly functions with extreme sizes. Each must answer with a number and never crash.
const fs = require("fs"), path = require("path"), assert = require("assert");
const m = new WebAssembly.Module(fs.readFileSync(path.resolve(__dirname, "../dist/cglib.wasm")));
const fresh = () => { const e = new WebAssembly.Instance(m, {}).exports; if (e.__wasm_call_ctors) e.__wasm_call_ctors(); return e; };
const BIG = 0xffffffff, e = fresh(), a = e.blood_alloc(4096, 16) >>> 0, b = e.blood_alloc(4096, 16) >>> 0;
const sizes = [0, 1, 3, 20, 64, 65, 16384, BIG];
for (const w of sizes) for (const h of sizes) for (const c of sizes) {
  assert(e.cglib_find(a, 1600, w, h, c, 3, b, 18) > 0);
  assert(e.cglib_find(a, 1600, 20, 20, w, h, b, 18) > 0);
  assert(e.cglib_solve(a, 54, w, h, 1, c, 480, 3, 1, b, 22) > 0);
  assert(e.cglib_solve(a, 54, 3, 3, 1, 640, 480, c, 1, b, 22) > 0);
}
for (const v of [0, NaN, Infinity, 1e308, -1]) {
  new Float64Array(e.memory.buffer, a, 9).fill(v);
  assert.strictEqual(e.cglib_straighten(a, 9, b, 1600, 20, 20, b + 1600, 1600), 0);
}
// Endless squares are the slowest picture. The answer must come in reasonable time.
let worst = 0;
for (const [W, H, s] of [[1000, 1000, 13], [1000, 1000, 14], [1000, 1000, 16], [1920, 1080, 24]]) {
  const f = fresh(), p = f.blood_alloc(W * H * 4, 16) >>> 0, o = f.blood_alloc(1024, 16) >>> 0, px = new Uint8Array(f.memory.buffer, p, W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.fill((Math.floor(x / s) + Math.floor(y / s)) % 2 ? 230 : 20, (y * W + x) * 4, (y * W + x) * 4 + 4);
  const t = Date.now();
  f.cglib_find(p, W * H * 4, W, H, 9, 6, o, 108);
  worst = Math.max(worst, Date.now() - t);
}
assert(worst < 3000, `slowest picture took ${worst} ms`);
console.log("ok, slowest picture", worst, "ms");
