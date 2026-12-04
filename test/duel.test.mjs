import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");

test("the duel's final standings do not change when somebody leaves", () => {
  const server = read("server.js"), src = server.slice(server.indexOf("const duels = new Map()"), server.indexOf("const zips = new Map()"));
  const { duelTick, duelView } = new Function(src + "return{duelTick,duelView}")();
  const now = Date.now(), p = (name, total) => ({ name, c: 0, total, last: 0, seen: now });
  const d = { order: ["a", "b"], players: { a: p("Ann", 500), b: p("Bo", 900) }, host: "a", phase: "pause", t: 0, n: 5, g: [], solved: {} };
  duelTick(d);
  assert.equal(d.phase, "over");
  delete d.players.b; d.order = ["a"]; // the winner leaves
  assert.deepEqual(duelView(d, "a").board.map((q) => [q.name, q.total, q.me]), [["Bo", 900, false], ["Ann", 500, true]]);
});

test("a host who vanishes closes the lobby, but not as quickly as others are dropped", () => {
  const server = read("server.js"), src = server.slice(server.indexOf("const duels = new Map()"), server.indexOf("const zips = new Map()"));
  const { duelTick } = new Function("triviaTick", src.replace(/function duelTick/, "function duelTick") + "return{duelTick}")(() => {});
  const lobby = (ago) => ({ order: ["a", "b"], players: { a: { seen: Date.now() - ago }, b: { seen: Date.now() } }, host: "a", phase: "wait", g: [], solved: {} });
  const away = lobby(30000); duelTick(away);
  assert.deepEqual([away.order, !!away.closed], [["a", "b"], false]);
  const gone = lobby(61000); duelTick(gone);
  assert.ok(gone.closed);
  for (const [ago, shut] of [[3000, false], [9000, true]]) { // the page said goodbye: a reload gets a few seconds to come back
    const d = lobby(0); d.players.a.bye = Date.now() - ago; duelTick(d);
    assert.equal(!!d.closed, shut);
  }
});

test("the opening quiz: one at a time, timed, and the best score takes the only sabotage", () => {
  const server = read("server.js"), src = server.slice(server.indexOf("const duels = new Map()"), server.indexOf("const zips = new Map()"));
  const { quizNew, quizAnswer, quizTick, quizView } = new Function(src + "return{quizNew,quizAnswer,quizTick,quizView}")();
  const bank = Array.from({ length: 5 }, (_, i) => ["q" + i, "yes", "no", "nah", "nope", "w"]);
  const quiz = quizNew(bank, new Set(["q0"]), 1000);
  assert.equal(quiz.qs.length, 3); assert.ok(quiz.qs.every(x => x.q !== "q0" && x.o[x.a] === "yes"));
  const p = () => ({ name: "x", c: 0, sab: false }), d = { order: ["a", "b"], players: { a: p(), b: p() }, phase: "quiz", quiz, t: 0 };
  let now = quiz.t;
  for (let i = 0; i < 3; i++) {
    const right = quiz.qs[i].a;
    quizAnswer(d, "a", { q: i, choice: right }, quiz.t - 1); // too early: ignored
    assert.equal(quizView(d, "a", quiz.t).a, undefined); // no key while it is open
    quizAnswer(d, "a", { q: i, choice: right }, now + 2000);
    quizAnswer(d, "a", { q: i, choice: (right + 1) % 4 }, now + 2100); // no changing it
    quizAnswer(d, "b", { q: i, choice: right }, now + 900); // as many right, but faster
    quizTick(d, now + 3000); assert.equal(quizView(d, "a", now + 3000).a, right);
    quizTick(d, now += 7000);
  }
  const end = quizView(d, "a", now);
  assert.deepEqual([d.phase, end.top.map(p => [p.me, p.n, p.sab]), end.picks.length], ["quiz", [[false, 3, true], [true, 3, false]], 2]); // the top three show first
  quizTick(d, now + 9500); assert.equal(d.phase, "quiz"); // a tie gets longer
  quizTick(d, now += 11500);
  assert.deepEqual([d.phase, !!d.players.a.sab, d.players.b.sab], ["cd", false, 1]);
  d.players.b.sab = 1; Object.assign(d, { phase: "quiz", quiz: quizNew(bank, new Set(), now) });
  quizAnswer(d, "b", { q: 0, choice: d.quiz.qs[0].a }, d.quiz.t + 100);
  for (let t = now; d.phase === "quiz"; t += 500) quizTick(d, t);
  assert.equal(d.players.b.sab, 2); // an unused one is kept and the new one stacks on it
  const q2 = { order: ["a"], players: { a: p() }, phase: "quiz", quiz: quizNew(bank, new Set(), 0), t: 0 };
  for (let t = 0; q2.phase === "quiz" && t < 1e5; t += 500) quizTick(q2, t); // nobody answers: it still ends, with no winner
  assert.deepEqual([q2.phase, q2.players.a.sab], ["cd", false]);
});

test("a sabotage is sent once, to everyone else", () => {
  const server = read("server.js"), src = server.slice(server.indexOf("const duels = new Map()"), server.indexOf("const zips = new Map()"));
  const { sabAct } = new Function(src + "return{sabAct}")();
  const d = { order: ["a", "b", "c"], players: { a: { name: "Ann", c: 0, sab: 1 }, b: { name: "Bo", c: 1, sab: 2 }, c: { name: "Cy", c: 2 } }, phase: "round", n: 1, solved: {} };
  assert.match(sabAct(d, "c", 1), /don't have/);
  assert.equal(sabAct(d, "a", 1), null);
  assert.equal(d.fx[0].by, "a");
  assert.match(sabAct(d, "a", 9000), /don't have/); // spent
  assert.match(sabAct(d, "b", 2000), /clouds to clear/);
  assert.match(sabAct({ ...d, solved: { a: 1, c: 1 } }, "b", 9000), /already got/);
  assert.equal(sabAct(d, "b", 9000), null);
  assert.equal(d.players.b.sab, 1); // the second one is kept
});

test("the timer bar's breaks sit where the draining bar's end is when each clue appears", () => {
  const server = read("server.js"), at = (n) => +server.match(new RegExp(n + " = (\\d+)"))[1];
  const marks = read("style.css").split(/\r?\n/).find((l) => l.startsWith("#duClock::after")).match(/[\d.]+(?=% \+ 1px)/g).map(Number);
  const letters = JSON.parse(server.match(/DUEL_LETTERS = (\[[^\]]*\])/)[1]).slice(1); // the first letter (K) is there from the start
  const want = [...["DUEL_NAME_AT", "DUEL_CITY_AT", "DUEL_STATE_AT"].map(at), ...letters].map((t) => +(100 * (1 - t / at("DUEL_RMS"))).toFixed(2)).sort((a, b) => a - b);
  assert.deepEqual(marks, want);
});

test("the trivia leaderboard shares places and puts unfinished players last", () => {
  const tvRank = new Function(read("index.html").split(/\r?\n/).find((l) => l.startsWith("const tvRank=")) + "return tvRank")();
  const rows = tvRank([{ name: "a", in: false, score: 5 }, { name: "b", in: true, score: 2 }, { name: "c", in: true, score: 4 }, { name: "d", in: true, score: 4 }]);
  assert.deepEqual(rows.map((r) => r.name + r.rank), ["c1", "d1", "b3", "a–"]);
});

test("the page says which trivia it is showing, or a vote to play again is ignored", () => {
  const line = read("index.html").split(/\r?\n/).find((l) => l.startsWith("const duPost="));
  let sent; new Function("fetch", "vsId", "DUEL", "TV", "PCQ", "DUSENT", line + ";duPost({action:'again',value:true})")((u, o) => (sent = JSON.parse(o.body), new Promise(() => {})), () => "a", { code: "ABCD" }, { id: "t1" }, { matches: true });
  assert.deepEqual([sent.tv, sent.tvOk], ["t1", true]);
});

test("clue map labels never touch each other, their lines or a ring, however close the airports are", () => {
  const page = read("index.html"), from = page.indexOf("function duPlace("), src = page.slice(page.indexOf("const duWrap="), page.indexOf("let DUNEAR", from));
  const duPlace = new Function("DUF", "DUR", src + "return duPlace")(8.5, 2.6);
  const pts = [["Midway", 120, 70], ["O'Hare", 124, 66], ["Gary Regional", 126, 74], ["Rockford", 112, 64], ["Executive", 121, 62]], wide = (t) => t.length * 5 + 2;
  const out = duPlace(pts, 1, [0, 0, 240, 150], wide);
  assert.ok(out.some((s) => s.line)); // too tight for every label to sit beside its ring
  out.forEach((a, i) => {
    pts.forEach((q) => { const [l, t, r, b] = a.box; assert.ok(Math.hypot(q[1] - Math.max(l, Math.min(q[1], r)), q[2] - Math.max(t, Math.min(q[2], b))) >= 2.6, pts[i][0] + " covers " + q[0]); });
    out.forEach((o, j) => {
      if (i === j) return;
      assert.ok(!(a.box[0] < o.box[2] && a.box[2] > o.box[0] && a.box[1] < o.box[3] && a.box[3] > o.box[1]), pts[i][0] + " overlaps " + pts[j][0]);
      if (a.abs) for (let s = 0; s <= 100; s++) { const x = a.abs[0] + (a.abs[2] - a.abs[0]) * s / 100, y = a.abs[1] + (a.abs[3] - a.abs[1]) * s / 100; assert.ok(!(x > o.box[0] && x < o.box[2] && y > o.box[1] && y < o.box[3]), "line of " + pts[i][0] + " runs through " + pts[j][0]); }
    });
  });
});
