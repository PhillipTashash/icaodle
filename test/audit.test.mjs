// Regression tests for defects found in the December 2026 audit (see audit/02-code-review/CODE_REVIEW.md).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import http from "node:http";

const page = fs.readFileSync("index.html", "utf8");

test("the page script compiles", () => {
  new Function(page.slice(page.indexOf("<script>") + 8, page.lastIndexOf("</script>")));
});

test("player ids don't depend on randomUUID, which is missing over plain http on a network address", () => {
  assert.ok(!page.includes("crypto.randomUUID"));
  const newId = new Function("crypto", page.split(/\r?\n/).find((l) => l.startsWith("const newId=")) + "\nreturn newId")({ getRandomValues: (a) => crypto.getRandomValues(a) });
  assert.match(newId(), /^[0-9a-f]{32}$/);
  assert.notEqual(newId(), newId());
});

test("an older reply arriving late is ignored", () => {
  const start = page.split(/\r?\n/).find((l) => l.startsWith("function duShow(d){"));
  assert.match(start, /^function duShow\(d\)\{if\(d\.seq<DUGOT\)return;/);
});

test("server: long guesses, shared addresses, a trusted proxy and compression", async (t) => {
  const port = 5000 + (process.pid % 900), data = path.join(os.tmpdir(), `icaodle-audit-test-${process.pid}.json`);
  const server = spawn(process.execPath, ["server.js"], { env: { ...process.env, PORT: String(port), DATA_FILE: data } });
  t.after(() => { server.kill(); fs.rmSync(data, { force: true }); });
  await new Promise((ok, bad) => { server.stdout.on("data", (d) => String(d).includes("localhost") && ok()); server.on("exit", bad); });
  const post = async (o, headers = {}) => { const r = await fetch(`http://127.0.0.1:${port}/api/duel`, { method: "POST", headers, body: JSON.stringify(o) }); return { status: r.status, ...(await r.json()) }; };
  const shared = { "cf-connecting-ip": "203.0.113.7" };
  const a = await post({ action: "create", id: "a", name: "Ann" }, shared);
  await post({ action: "join", id: "b", name: "Bo", code: a.code }, shared);
  // a game starts with the quiz: both answer every question, which brings the first round
  for (let v = await post({ action: "start", id: "a", code: a.code }, shared); v.phase !== "round"; v = await post({ action: "sync", id: "a", code: a.code }, shared)) {
    if (v.quiz?.ready && v.quiz.mine == null) for (const id of ["a", "b"]) await post({ action: "quiz", id, code: a.code, q: v.quiz.i, choice: 0 }, shared);
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal((await post({ action: "guess", id: "a", code: a.code, g: "KLAXZZZZ" }, shared)).error, "Type an airport code, like KLAX or LAX.");
  // strangers from one address run out; players already seated in a duel don't
  let refused = 0;
  for (let i = 0; i < 820; i++) if ((await post({ action: "sync", id: "nobody", code: "ZZZZ" }, shared)).status === 429) refused++;
  assert.ok(refused > 0);
  assert.equal((await post({ action: "sync", id: "b", code: a.code }, shared)).status, 200);
  // but a seat has a ceiling of its own
  let seat = 0;
  for (let i = 0; i < 320; i++) if ((await post({ action: "sync", id: "b", code: a.code }, shared)).status === 429) seat++;
  assert.ok(seat > 0);
  const raw = (p, enc) => new Promise((ok) => http.get(`http://127.0.0.1:${port}${p}`, { headers: { "accept-encoding": enc } }, (r) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => ok({ headers: r.headers, body: Buffer.concat(c) })); }));
  const file = fs.readFileSync("sounds/countdown.wav"), br = await raw("/sounds/countdown.wav", "br, gzip"), gz = await raw("/sounds/countdown.wav", "gzip"), plain = await raw("/sounds/countdown.wav", "identity");
  assert.equal(br.headers["content-encoding"], "br");
  assert.ok(zlib.brotliDecompressSync(br.body).equals(file) && zlib.gunzipSync(gz.body).equals(file) && plain.body.equals(file)); // the sound itself is unchanged
  assert.ok(br.body.length < file.length);
});
