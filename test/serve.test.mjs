import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("text is sent gzipped, and only this build's hashed addresses are kept for good", async (t) => {
  const port = 3000 + 1000 + (process.pid % 1000);
  const data = path.join(os.tmpdir(), `icaodle-test-${process.pid}.json`), day = Math.floor(Date.now() / 864e5);
  fs.writeFileSync(data, JSON.stringify({ first: day, sets: { [`${day}:easy`]: Array(5).fill(["KPBI"]) } }));
  const server = spawn(process.execPath, ["server.js"], { env: { ...process.env, PORT: String(port), DATA_FILE: data } });
  t.after(() => { server.kill(); fs.rmSync(data, { force: true }); });
  await new Promise((ok, bad) => { server.stdout.on("data", (d) => String(d).includes("localhost") && ok()); server.on("exit", bad); });
  const get = (path, enc = "gzip") => fetch(`http://localhost:${port}${path}`, { headers: { "accept-encoding": enc } });
  const saved = (await (await get(`/api/today?mode=easy&day=${day}`)).json()).airports;
  assert.equal(saved[0][0], "KDJT"); // a day saved before the rename
  const duel = async (o) => (await fetch(`http://localhost:${port}/api/duel`, { method: "POST", body: JSON.stringify({ tvOk: true, ...o }) })).json();
  const a = await duel({ action: "create", id: "a", name: "Ann" }), join = await duel({ action: "join", id: "b", name: "Bo", code: a.code });
  assert.equal(join.trivia.qs.length, 6); // a waiting duel has trivia
  const answered = await duel({ action: "trivia", id: "a", code: a.code, q: 0, choice: 1, tv: a.trivia.id });
  assert.equal(answered.trivia.mine[0].c, 1);
  assert.equal(answered.trivia.qs, undefined); // the questions are only sent once
  for (let i = 0; i < 4; i++) await duel({ action: "react", id: "a", code: a.code, e: Array(30).fill(1) }); // back to back, no waiting
  assert.equal((await duel({ action: "sync", id: "b", code: a.code })).reacts.length, 99); // the oldest are dropped
  assert.equal((await duel({ action: "react", id: "a", code: a.code, e: [9] })).reacts.at(-1).e, 9); // a popped emoji
  assert.equal((await duel({ action: "react", id: "a", code: a.code, e: [10] })).error, "bad reaction");
  assert.equal((await duel({ action: "plane", id: "a", code: a.code, planes: [[0.5, 0.25, 7]] })).planes, undefined); // a duel has no planes
  assert.equal((await fetch(`http://localhost:${port}/api/room`, { method: "POST", body: "{}" })).status, 404); // the old lobby is gone
  await duel({ action: "join", id: "e", name: "Em", code: a.code });
  assert.equal((await get("/api/state?state=TX&mode=easy&off=KDFW")).status, 200); // a Custom Game with an airport switched off
  assert.equal((await duel({ action: "start", id: "a", code: a.code })).trivia, undefined); // none once it starts
  const h = await duel({ action: "create", id: "h", name: "Hal" });
  await duel({ action: "join", id: "j", name: "Jo", code: h.code });
  await duel({ action: "leave", id: "h", code: h.code });
  assert.match((await duel({ action: "sync", id: "j", code: h.code })).error, /host left/); // the host leaving closes the lobby
  const odd = await duel({ action: "create", id: "n", name: "Zoë <b> 7_!" });
  assert.equal(odd.me.name, "Zoëb7"); // letters and numbers only
  assert.equal((await fetch(`http://localhost:${port}/api/report`, { method: "POST", body: JSON.stringify({ text: "<<<<<<ab" }) })).status, 400); // report text is still cleaned (too short once the brackets go, so nothing is written)
  const page = await get("/");
  assert.equal(page.headers.get("content-encoding"), "gzip");
  const css = (await page.text()).match(/\/style\.css\?v=\w+/)[0];
  assert.match((await get(css)).headers.get("cache-control"), /immutable/);
  assert.equal((await get("/style.css?v=old")).headers.get("cache-control"), "no-cache");
  assert.equal((await get("/api/dots")).headers.get("content-encoding"), "gzip");
  assert.equal((await get("/", "identity")).headers.get("content-encoding"), null);
  assert.equal((await get("/icon-32.png")).headers.get("content-encoding"), null);
});
