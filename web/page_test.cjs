// Drives dist/calibrate.html in a real browser. Usage: node web/page_test.cjs PHOTO_FOLDER OUTPUT_FOLDER
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
let current;
(async () => {
  const [photos, out] = process.argv.slice(2).map(p => path.resolve(p));
  const files = fs.readdirSync(photos).filter(f => /^left.*\.jpg$/.test(f)).sort().map(f => path.join(photos, f));
  const browser = await chromium.launch();
  const page = await browser.newPage({ acceptDownloads: true });
  current = page;
  const problems = [], requests = [];
  page.on("pageerror", e => problems.push(String(e)));
  page.on("console", m => m.type() === "error" && problems.push(m.text()));
  page.on("request", r => /^(file|blob|data):/.test(r.url()) || requests.push(r.url()));
  await page.goto("file://" + path.resolve(__dirname, "../dist/calibrate.html"));

  const junk = path.join(out, "not-a-photo.jpg");
  fs.writeFileSync(junk, "hello");
  await page.setInputFiles("#files", [files[0], files[1], junk]);
  await page.waitForFunction(() => /Board found in 2 of 3/.test(document.querySelector("#status").textContent));
  assert(await page.isHidden("#result"));

  const t = Date.now();
  await page.setInputFiles("#files", files);
  await page.waitForSelector("#result:not([hidden])", { timeout: 60000 });
  console.log("photos", files.length, "time", Date.now() - t, "ms");
  console.log(await page.textContent("#status"), await page.textContent("#summary"));
  await page.waitForFunction(() => document.querySelector("#straight").width > 300 && document.querySelector("#straight").height > 200);
  for (const [button, name] of [["#json", "camera.json"], ["#yaml", "camera.yml"]]) {
    const [d] = await Promise.all([page.waitForEvent("download"), page.click(button)]);
    await d.saveAs(path.join(out, name));
  }
  const saved = JSON.parse(fs.readFileSync(path.join(out, "camera.json"), "utf8"));
  assert(saved.width === 640 && saved.photos.length === files.length && Math.abs(saved.camera.fx - 533.2) < 1 && Math.abs(saved.camera.k1 + 0.283) < 0.02);
  assert(fs.readFileSync(path.join(out, "camera.yml"), "utf8").includes(`data: [ ${saved.camera.fx}, 0., ${saved.camera.cx},`));
  await page.screenshot({ path: path.join(out, "page.png"), fullPage: true });
  await page.setViewportSize({ width: 375, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page is wider than a phone");

  // Another board size finds nothing, and the old result goes away.
  await page.fill("#cols", "8");
  await page.dispatchEvent("#cols", "change");
  await page.waitForFunction(() => /Board found in 0 of 13/.test(document.querySelector("#status").textContent));
  assert(await page.isHidden("#result"));
  // The page may not reach the network even when it tries.
  assert(await page.evaluate(() => fetch("https://example.com").then(() => false, () => true)));
  assert.deepStrictEqual(requests, []);
  // Photos with a mark that says "turn me" give the same numbers as the same photos without it.
  const mark = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000300000000000000", "hex");
  const marked = files.map((f, i) => {
    const b = fs.readFileSync(f), to = path.join(out, "marked-" + path.basename(f));
    mark[28] = i % 2 ? 3 : 6;
    fs.writeFileSync(to, i % 3 ? Buffer.concat([b.subarray(0, 2), mark, b.subarray(2)]) : b);
    return to;
  });
  page.setDefaultTimeout(8000);
  const table = () => page.textContent("#values");
  await page.fill("#cols", "9");
  await page.setInputFiles("#files", files);
  await page.waitForSelector("#result:not([hidden])");
  await page.waitForFunction(() => /0 of/.test(document.querySelector("#status").textContent) === false);
  const plain = await table();
  await page.setInputFiles("#files", marked);
  await page.waitForSelector("#result:not([hidden])");
  assert.strictEqual(await table(), plain);
  // The same photo again and again is no calibration.
  await page.setInputFiles("#files", [files[0], files[0], files[0]]);
  await page.waitForFunction(() => /tilted in at least 3/.test(document.querySelector("#status").textContent));
  assert.deepStrictEqual(problems.filter(p => !p.includes("example.com")), []);
  console.log("ok");
  await browser.close();
})().catch(async e => { console.error(e, await current?.textContent("#status")); process.exit(1); });
