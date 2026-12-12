// Multiplayer browser harness: real Microsoft Edge (headless) driven over the DevTools protocol, no packages to install.
// Every player gets its own browser context (separate cookies, localStorage, sessionStorage and locks), like separate browser profiles.
// The game server is started from APP_DIR (default: the repository) on a spare port, with throw-away data files.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const APP_DIR = path.resolve(process.env.APP_DIR || ROOT);
const EDGE = process.env.BROWSER_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// The Maps key is read from the repository's .env and handed to the server as an environment variable. It is never printed or saved.
function mapsKey() { try { return fs.readFileSync(path.join(ROOT, ".env"), "utf8").match(/^\s*GOOGLE_MAPS_KEY\s*=\s*(.*?)\s*$/m)?.[1] || ""; } catch { return ""; } }

export async function startServer(port = 4100 + Math.floor(Math.random() * 800), env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icaodle-audit-")), log = [];
  const run = () => new Promise((ok, bad) => {
    const p = spawn(process.execPath, ["server.js"], { cwd: APP_DIR, env: { ...process.env, GOOGLE_MAPS_KEY: mapsKey(), PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), FEEDBACK_FILE: path.join(tmp, "feedback.jsonl"), REPORTS_FILE: path.join(tmp, "reports.jsonl"), SHARES_DIR: path.join(tmp, "shares"), ...env } });
    p.stdout.on("data", d => { log.push(String(d)); if (String(d).includes("localhost")) ok(p); });
    p.stderr.on("data", d => log.push(String(d)));
    p.on("exit", c => bad(new Error("server exited " + c + " " + log.join(""))));
  });
  let proc = await run();
  const base = `http://127.0.0.1:${port}`; // 127.0.0.1, not "localhost": the page's developer panel stays hidden
  return {
    base, log, port,
    async stop() { proc.removeAllListeners("exit"); if (proc.exitCode === null && proc.signalCode === null) { const gone = new Promise(r => proc.once("exit", r)); proc.kill(); await gone; } },
    async restart() { await this.stop(); proc = await run(); },
    cleanup() { fs.rmSync(tmp, { recursive: true, force: true }); },
    // a raw API call, as a script (not the page) would make it
    async api(body, headers = {}) { const r = await fetch(base + "/api/duel", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, ...j }; },
  };
}

export async function startBrowser() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icaodle-edge-"));
  const proc = spawn(EDGE, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + dir, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", ...(process.env.BROWSER_ARGS?.split(" ") || []), "about:blank"], { stdio: "ignore" });
  const portFile = path.join(dir, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  await sleep(100);
  const [port, wsPath] = fs.readFileSync(portFile, "utf8").split("\n");
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let seq = 0; const waiting = new Map(), listeners = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.bad(new Error(w.method + ": " + m.error.message)) : w.ok(m.result); }
    else listeners.get(m.sessionId)?.(m.method, m.params);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { waiting.set(++seq, { ok, bad, method }); ws.send(JSON.stringify({ id: seq, method, params, sessionId })); });
  const version = (await send("Browser.getVersion")).product;

  async function player(label, { width = 1280, height = 800, mobile = false } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const cdp = (m, p) => send(m, p, sessionId);
    const errors = [], requests = new Map();
    listeners.set(sessionId, (method, p) => {
      if (method === "Runtime.exceptionThrown") errors.push("exception: " + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).split("\n")[0]);
      if (method === "Runtime.consoleAPICalled" && p.type === "error") errors.push("console: " + p.args.map(a => a.value ?? a.description).join(" ").slice(0, 200));
      if (method === "Network.requestWillBeSent") requests.set(p.requestId, { url: p.request.url.replace(/key=[^&]+/g, "key=REDACTED"), at: p.timestamp, bytes: 0 });
      if (method === "Network.loadingFinished") { const r = requests.get(p.requestId); if (r) r.bytes = p.encodedDataLength; }
    });
    for (const d of ["Page", "Runtime", "Network"]) await cdp(d + ".enable");
    const P = {
      label, errors, requests, cdp,
      async size(w, h, m = false) { await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: m }); await cdp("Emulation.setTouchEmulationEnabled", { enabled: m }); },
      async eval(expression) { const r = await cdp("Runtime.evaluate", { expression: `(async()=>{return (${expression})})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(label + " eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; },
      async goto(url) { await cdp("Page.navigate", { url }); await sleep(150); await this.until("document.readyState=='complete'", 15000); },
      async reload() { await cdp("Page.reload"); await sleep(300); await this.until("document.readyState=='complete'", 15000); },
      async until(expr, ms = 10000) { const end = Date.now() + ms; let last; for (;;) { try { const v = await this.eval(expr); if (v) return v; } catch (e) { last = e; } if (Date.now() > end) throw new Error(`${label}: timed out waiting for ${expr}${last ? " (" + last.message.split("\n")[0] + ")" : ""}`); await sleep(80); } },
      // a real mouse (or finger) click in the middle of the element: it fails if something else is covering it
      async click(sel) {
        const pt = await this.until(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e||e.disabled||!e.getClientRects().length)return null;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,t=document.elementFromPoint(x,y);return t&&(t===e||e.contains(t))?{x,y}:null})()`, 8000);
        for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: pt.x, y: pt.y, button: "left", clickCount: 1 });
      },
      async type(sel, text) { await this.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select&&e.select()})()`); await cdp("Input.insertText", { text }); },
      async key(key, code = key, vk = 0, modifiers = 0) { for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) }); },
      async network({ offline = false, latency = 0 } = {}) { await cdp("Network.emulateNetworkConditions", { offline, latency, downloadThroughput: -1, uploadThroughput: -1 }); },
      async shot(file) { fs.mkdirSync(path.dirname(file), { recursive: true }); const { data } = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82 }); fs.writeFileSync(file, Buffer.from(data, "base64")); },
      async close() { await send("Target.disposeBrowserContext", { browserContextId }); listeners.delete(sessionId); },
    };
    await P.size(width, height, mobile);
    return P;
  }
  return { version, player, send, async close() { try { await send("Browser.close"); } catch {} ws.close(); await new Promise(r => proc.exitCode === null && proc.signalCode === null ? proc.once("exit", r) : r()); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} } };
}

// ---- Steps every duel test needs, done the way a player does them (clicking and typing).
export async function hostDuel(P, base, name = "Hana") {
  await P.goto(base + "/");
  await P.click("#duelBtn"); await P.type("#vsName", name); await P.click("#vsCreate");
  return P.until("DUD&&DUD.phase=='wait'&&DUD.code", 10000);
}
export async function joinDuel(P, base, code, name = "Gus") {
  await P.goto(base + "/");
  await P.type("#vsCode", code); await P.click("#vsJoin"); await P.type("#askName", name); await P.click("#askJoin");
  await P.until("DUD&&DUD.code", 10000);
}
// The opening quiz: every player presses the first answer of each question as it opens.
export const passQuiz = async P => { await P.until("DUD&&DUD.phase!='wait'&&DUD.phase!='over'", 12000); await P.eval("window.QZT||(window.QZT=setInterval(()=>{const b=document.querySelector('#qzOpts button:not(:disabled)');b&&b.click()},200)),1"); };
export const startRound = async (host, ...others) => { await host.until("DUD.players.length>=" + (others.length + 1)); await host.click("#duStart"); for (const p of [host, ...others]) await passQuiz(p); for (const p of [host, ...others]) await p.until("DUD&&DUD.phase=='round'", 45000); };
// The test asks the page for the answer the only way a player could: it can't. Instead it reads the satellite position it was given and finds that airport in the game's own list.
const AIRPORTS = Object.values(JSON.parse(fs.readFileSync(path.join(APP_DIR, "airports.json")))).flat();
export const answerFor = view => AIRPORTS.reduce((best, a) => { const d = Math.hypot(a[3] - view.lat, a[4] - view.lon); return d < best[0] ? [d, a[0]] : best; }, [1e9, ""])[1];
export const wrongFor = (code, n = 0) => ["KLAX", "KSEA", "KMIA", "KBOS", "KDEN", "KPHX"].filter(c => c !== code)[n];
export async function guess(P, code) { await P.type("#duG", code); await P.click("#duGo"); }
