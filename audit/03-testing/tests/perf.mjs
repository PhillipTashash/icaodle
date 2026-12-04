// Performance measurements, the same way for both copies of the game, on this machine against a local server (no real network in the way).
//   node audit/03-testing/tests/perf.mjs before|after      (APP_DIR=<folder> to measure another copy)
// Run it with nothing else busy. Google's own files are listed separately: the game doesn't control them.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { ROOT, startServer, startBrowser, hostDuel, joinDuel, startRound, sleep } from "./harness.mjs";

const tag = process.argv[2] || "after", server = await startServer(), browser = await startBrowser(), out = { when: new Date().toISOString(), browser: browser.version, node: process.version };
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const raw = (p, enc) => new Promise((ok, bad) => { const t = performance.now(); http.get(server.base + p, { headers: { "accept-encoding": enc } }, r => { let n = 0; r.on("data", d => n += d.length); r.on("end", () => ok({ ms: performance.now() - t, bytes: n, encoding: r.headers["content-encoding"] || "none" })); }).on("error", bad); });

// 1. what each of the game's own files costs on the wire, and how long the server takes to answer (median of 40, after a warm-up)
const enc = "gzip, deflate, br", sounds = (await (await fetch(server.base + "/api/sounds")).json()).map(f => "/sounds/" + f);
out.files = {};
for (const p of ["/", "/style.css", "/sfx.js", "/vendor/uisfx.js", "/api/dots", "/api/states"]) {
  await raw(p, enc); const runs = []; for (let i = 0; i < 40; i++) runs.push(await raw(p, enc));
  out.files[p] = { bytes: runs[0].bytes, encoding: runs[0].encoding, medianMs: +median(runs.map(r => r.ms)).toFixed(2) };
}
let total = 0, ms = 0; for (const p of sounds) { const r = await raw(p, enc); total += r.bytes; ms += r.ms; }
out.sounds = { files: sounds.length, bytes: total, serverMsAll: +ms.toFixed(0) };

// 2. first load of the menu in a clean browser (5 loads, medians)
const loads = [];
for (let i = 0; i < 5; i++) {
  const P = await browser.player("load"); await P.cdp("Network.setCacheDisabled", { cacheDisabled: true }); await P.goto(server.base + "/"); await sleep(1200);
  loads.push(await P.eval("(()=>{const n=performance.getEntriesByType('navigation')[0],r=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin)),f=performance.getEntriesByName('first-contentful-paint')[0];return{domReady:n.domContentLoadedEventEnd,load:n.loadEventEnd,fcp:f&&f.startTime,requests:r.length+1,bytes:r.reduce((a,e)=>a+e.encodedBodySize,n.encodedBodySize)}})()"));
  await P.close();
}
out.menuLoad = Object.fromEntries(Object.keys(loads[0]).map(k => [k, +median(loads.map(l => l[k])).toFixed(1)]));

// 3. a duel: what the first click downloads (sounds), and 20 s of one player's traffic during a round
const A = await browser.player("host"), B = await browser.player("guest");
const code = await hostDuel(A, server.base); await joinDuel(B, server.base, code); await startRound(A, B); await sleep(4000);
const mine = () => [...A.requests.values()].filter(r => r.url.startsWith(server.base));
out.soundBytesDownloaded = mine().filter(r => r.url.includes("/sounds/")).reduce((a, r) => a + r.bytes, 0);
const n0 = mine().filter(r => r.url.endsWith("/api/duel")).length; await A.cdp("Performance.enable"); const m0 = Object.fromEntries((await A.cdp("Performance.getMetrics")).metrics.map(m => [m.name, m.value])); await sleep(20000);
const polls = mine().filter(r => r.url.endsWith("/api/duel")).slice(n0), m1 = Object.fromEntries((await A.cdp("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
out.round20s = { checkIns: polls.length, bytes: polls.reduce((a, r) => a + r.bytes, 0), mainThreadBusySec: +(m1.TaskDuration - m0.TaskDuration).toFixed(2), scriptSec: +(m1.ScriptDuration - m0.ScriptDuration).toFixed(2), layouts: m1.LayoutCount - m0.LayoutCount, jsHeapMB: +(m1.JSHeapUsedSize / 1048576).toFixed(1) };
fs.writeFileSync(path.join(ROOT, "audit/05-performance", `measurements-${tag}.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
await browser.close(); await server.stop(); server.cleanup(); process.exit(0);
