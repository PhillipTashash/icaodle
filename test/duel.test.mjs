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

test("the trivia leaderboard shares places and puts unfinished players last", () => {
  const tvRank = new Function(read("index.html").split(/\r?\n/).find((l) => l.startsWith("const tvRank=")) + "return tvRank")();
  const rows = tvRank([{ name: "a", in: false, score: 5 }, { name: "b", in: true, score: 2 }, { name: "c", in: true, score: 4 }, { name: "d", in: true, score: 4 }]);
  assert.deepEqual(rows.map((r) => r.name + r.rank), ["c1", "d1", "b3", "a–"]);
});

test("the page says which trivia it is showing, or a vote to play again is ignored", () => {
  const line = read("index.html").split(/\r?\n/).find((l) => l.startsWith("const duPost="));
  let sent; new Function("fetch", "vsId", "DUEL", "TV", "PCQ", line + ";duPost({action:'again',value:true})")((u, o) => (sent = JSON.parse(o.body), new Promise(() => {})), () => "a", { code: "ABCD" }, { id: "t1" }, { matches: true });
  assert.deepEqual([sent.tv, sent.tvOk], ["t1", true]);
});
