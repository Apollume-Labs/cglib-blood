// Drives dist/calibrate.html through the WebDriver protocol, so the same checks run in every browser engine.
// Usage: node web/engines_test.cjs ENGINE PHOTO_FOLDER OUTPUT_FOLDER
// ENGINE is firefox (needs geckodriver), webkit (WebKitGTK, needs WebKitWebDriver), safari (macOS, run
// "safaridriver --enable" once) or chromium (needs chromedriver).
// BROWSER_BINARY names the browser and WEBDRIVER the driver program when they are not in the usual place.
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), assert = require("assert"), http = require("http"), net = require("net");

const ENGINES = {
  firefox: { driver: "geckodriver", args: p => ["--port", p, "--websocket-port", p + 1], caps: (bin, out) => ({ "moz:firefoxOptions": { ...(bin && { binary: bin }), args: ["-headless"], prefs: { "browser.download.folderList": 2, "browser.download.dir": out, "browser.download.useDownloadDir": true, "browser.download.alwaysOpenPanel": false } } }) },
  webkit: { driver: "WebKitWebDriver", args: p => [`--port=${p}`], caps: bin => ({ "webkitgtk:browserOptions": { binary: bin || "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", args: ["--automation"] } }) },
  safari: { driver: "safaridriver", args: p => ["-p", p], caps: () => ({ browserName: "safari" }) },
  chromium: { driver: "chromedriver", args: p => [`--port=${p}`], caps: (bin, out) => ({ "goog:chromeOptions": { ...(bin && { binary: bin }), args: ["--headless=new", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])], prefs: { "download.default_directory": out, "download.prompt_for_download": false } } }) },
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

async function open(engine, out) {
  const e = ENGINES[engine], port = await freePort();
  const driver = spawn(process.env.WEBDRIVER || e.driver, e.args(port).map(String), { stdio: "ignore" });
  const send = (method, url, body) => new Promise((yes, no) => {
    const text = body ? JSON.stringify(body) : "";
    const r = http.request({ host: "127.0.0.1", port, method, path: url, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) } }, a => {
      const parts = [];
      a.on("data", d => parts.push(d)).on("end", () => {
        const { value } = JSON.parse(Buffer.concat(parts));
        if (value && value.error) no(new Error(`${value.error}: ${value.message}`)); else yes(value);
      });
    });
    r.on("error", no).end(text);
  });
  let up = false;
  driver.on("error", x => { console.error(String(x)); process.exit(1); });
  for (let i = 0; i < 50 && !up; i++) up = await send("GET", "/status").then(() => true, () => wait(100));
  const s = await send("POST", "/session", { capabilities: { alwaysMatch: e.caps(process.env.BROWSER_BINARY, out) } }).catch(x => { driver.kill(); throw x; });
  const at = `/session/${s.sessionId}`;
  await send("POST", at + "/timeouts", { script: 120000 });
  const b = {
    name: `${s.capabilities.browserName} ${s.capabilities.browserVersion}`, capabilities: s.capabilities,
    send: (method, url, body) => send(method, at + url, body),
    go: url => b.send("POST", "/url", { url }),
    // Runs a function in the page and waits for its promise.
    run: (f, ...args) => b.send("POST", "/execute/async", { script: `const done = arguments[arguments.length - 1]; Promise.resolve((${f})(...arguments)).then(v => done({ v }), e => done({ e: String(e) }));`, args }).then(r => { if (r.e) throw new Error(r.e); return r.v; }),
    find: async css => Object.values(await b.send("POST", "/element", { using: "css selector", value: css }))[0],
    choose: async files => b.send("POST", `/element/${await b.find("#files")}/value`, { text: files.join("\n") }),
    click: async css => b.send("POST", `/element/${await b.find(css)}/click`, {}),
    keys: (...keys) => b.send("POST", "/actions", { actions: [{ type: "key", id: "keys", actions: keys.flatMap(value => [{ type: "keyDown", value }, { type: "keyUp", value }]) }] }),
    status: () => b.run(() => document.querySelector("#status").textContent),
    until: async (f, ms = 60000, ...args) => {
      for (const end = Date.now() + ms; ;) {
        if (await b.run(f, ...args)) return;
        if (Date.now() > end) throw new Error(`waited too long for ${f}, status: ${await b.status()}`);
        await wait(50);
      }
    },
    statusIs: (text, ms) => b.until(t => document.querySelector("#status").textContent.includes(t), ms, text),
    picture: async file => fs.writeFileSync(file, Buffer.from(await b.send("GET", "/screenshot"), "base64")),
    size: (width, height) => b.send("POST", "/window/rect", { width, height }),
    close: async () => { await b.send("DELETE", "").catch(() => {}); driver.kill(); },
  };
  return b;
}

const table = () => [...document.querySelectorAll("#values tr")].map(r => [...r.children].map(c => c.textContent).join(" "));
const finished = () => !document.querySelector("#result").hidden && document.querySelector("#straight").width > 300;

async function check(b, photos, out) {
  const files = fs.readdirSync(photos).filter(f => /^left.*\.jpg$/.test(f)).sort().map(f => path.join(photos, f));
  await b.go("file://" + path.resolve(__dirname, "../dist/calibrate.html"));
  await b.run(() => {
    window.problems = [];
    addEventListener("error", e => problems.push(String(e.message)));
    addEventListener("unhandledrejection", e => problems.push(String(e.reason)));
    // Keeps the text of every saved file, because not every driver can say where a download went.
    window.savedTexts = [];
    const make = URL.createObjectURL;
    URL.createObjectURL = blob => { savedTexts.push(blob.text()); return make.call(URL, blob); };
  });
  const junk = path.join(out, "not-a-photo.jpg");
  fs.writeFileSync(junk, "hello");
  await b.choose([files[0], files[1], junk]);
  await b.statusIs("Board found in 2 of 3");
  assert(await b.run(() => document.querySelector("#result").hidden));

  const t = Date.now();
  await b.choose(files);
  await b.until(finished);
  console.log("photos", files.length, "time", Date.now() - t, "ms", await b.status());
  const plain = await b.run(table);
  console.log(plain.join("\n"));
  await b.click("#json");
  await wait(500); // a download bar can move the page under the next click
  await b.click("#yaml");
  const [json, yaml] = await b.run(() => Promise.all(savedTexts));
  const saved = JSON.parse(json), { fx, cx, k1 } = saved.camera;
  assert(saved.width === 640 && saved.photos.length === files.length && Math.abs(fx - 533.2) < 1 && Math.abs(k1 + 0.283) < 0.02);
  assert(yaml.includes(`data: [ ${fx}, 0., ${cx},`));

  // Another board size finds nothing, and the old result goes away.
  const cols = n => b.run(v => { const c = document.querySelector("#cols"); c.value = v; c.dispatchEvent(new Event("change", { bubbles: true })); }, n);
  await cols(8);
  await b.statusIs("No board found in any photo");
  assert(await b.run(() => document.querySelector("#result").hidden));
  // A new board size during a run starts again, and only the new run is shown.
  await cols(9);
  await b.statusIs("Reading photo");
  await cols(8);
  await cols(9);
  await b.until(finished);
  assert.deepStrictEqual(await b.run(table), plain);
  assert.strictEqual(await b.run(() => document.querySelectorAll("#photos li").length), files.length);

  // The page may not reach the network even when it tries.
  let visits = 0;
  const server = http.createServer((q, a) => { visits++; a.setHeader("Access-Control-Allow-Origin", "*"); a.end("x"); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const refused = await b.run(async url => {
    const no = [await fetch(url).then(() => false, () => true)];
    no.push(await new Promise(r => { const i = new Image(); i.onload = () => r(false); i.onerror = () => r(true); i.src = url; }));
    const code = `fetch(${JSON.stringify(url)}).then(() => postMessage(false), () => postMessage(true))`;
    no.push(await new Promise(r => { const w = new Worker(URL.createObjectURL(new Blob([code]))); w.onmessage = e => r(e.data); w.onerror = () => r(true); }));
    try { navigator.sendBeacon(url, "x"); } catch { /* refused */ }
    return no;
  }, `http://127.0.0.1:${server.address().port}/`);
  await wait(300);
  server.close();
  assert.deepStrictEqual([refused, visits], [[true, true, true], 0]);

  // Photos with a mark that says "turn me" give the same numbers as the same photos without it.
  const mark = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000300000000000000", "hex");
  const marked = files.map((f, i) => {
    const bytes = fs.readFileSync(f), to = path.join(out, "marked-" + path.basename(f));
    mark[28] = i % 2 ? 3 : 6;
    fs.writeFileSync(to, i % 3 ? Buffer.concat([bytes.subarray(0, 2), mark, bytes.subarray(2)]) : bytes);
    return to;
  });
  await b.choose(marked);
  await b.until(finished);
  assert.deepStrictEqual(await b.run(table), plain);
  // Photos of 20 megapixels are made smaller inside, and the numbers are still those of the full size.
  await b.run(() => document.querySelector("#files").addEventListener("change", e => { window.chosen = [...e.target.files]; }, { capture: true, once: true }));
  await b.choose(files.slice(0, 4));
  await b.until(finished);
  const focal = async () => +(await b.run(table))[0].split(" ")[1], one = await focal();
  await b.run(async () => {
    const input = document.querySelector("#files"), bring = new DataTransfer();
    for (const file of window.chosen) {
      const c = new OffscreenCanvas(5120, 3840);
      c.getContext("2d").drawImage(await createImageBitmap(file), 0, 0, 5120, 3840);
      bring.items.add(new File([await c.convertToBlob({ type: "image/jpeg", quality: 0.9 })], file.name));
    }
    input.files = bring.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await b.until(finished);
  assert(/5120 x 3840/.test(await b.run(() => document.querySelector("#summary").textContent)));
  assert(Math.abs(await focal() / 8 - one) < 5, "a large photo gives another camera");
  // The same photo again and again is no calibration.
  await b.choose([files[0], files[0], files[0]]);
  await b.statusIs("Board found in 1 of 3");
  assert.deepStrictEqual(await b.run(() => problems), []);
  return plain;
}

module.exports = { open, check, table, finished, wait };
if (require.main === module) (async () => {
  const [engine, ...folders] = process.argv.slice(2), [photos, out] = folders.map(p => path.resolve(p));
  if (!ENGINES[engine] || !out) { console.error("Usage: node web/engines_test.cjs firefox|webkit|safari|chromium PHOTO_FOLDER OUTPUT_FOLDER"); process.exit(2); }
  const b = await open(engine, out);
  try { console.log(b.name); await check(b, photos, out); console.log("ok"); } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
