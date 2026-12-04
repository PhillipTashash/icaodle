// node server.js — zero dependencies. Serves the page, daily airport sets, and score stats.
const http = require("http"), fs = require("fs");
const SHARES = process.env.SHARES_DIR || "shares", REPORTS = process.env.REPORTS_FILE || "reports.jsonl", FEEDBACK = process.env.FEEDBACK_FILE || "feedback.jsonl", FILE = process.env.DATA_FILE || "data.json", MODES = ["easy", "medium", "hard"], PER = 5;
try { for (const l of fs.readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m) process.env[m[1]] ??= m[2]; } } catch {}
const AIR = JSON.parse(fs.readFileSync("airports.json"));
// Duel trivia (while you wait): trivia.json is a list of [question, correct answer, three wrong answers, Wikipedia article about the answer]. Each waiting duel gets 6 random ones,
// with the answer positions shuffled; the answer key stays on the server and is only revealed to a player question by question, as they answer.
// Study tips: learn.json maps an airport code to a few "how to recognise it" notes (runway layout, nearby water or mountains, roads, terminal shape). Only the Normal airports have them.
let LEARN = {}; try { LEARN = JSON.parse(fs.readFileSync("learn.json", "utf8")); } catch {}
let TRIVIA = []; try { TRIVIA = JSON.parse(fs.readFileSync("trivia.json", "utf8")); } catch {}
const TQ = 6;
function newTrivia() {
  if (TRIVIA.length < TQ) return null;
  const pool = TRIVIA.slice(), qs = [];
  while (qs.length < TQ) {
    const [q, c, x, y, z, w] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0], o = [c, x, y, z];
    for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } // Fisher–Yates
    qs.push({ q, o, a: o.indexOf(c), w });
  }
  return { id: Math.random().toString(36).slice(2, 8), qs, ans: Object.create(null), due: 0, final: null, again: new Set() };
}
// Who can play this duel's trivia: pages that show it (not phones), plus anyone who has answered.
const triviaPlayers = r => Object.entries(r.players).filter(([k, q]) => q.tvOk || (r.trivia.ans[k] || []).some(v => v != null));
const triviaDone = (t, k) => t.qs.every((_, i) => (t.ans[k] || [])[i] != null);
// Play again is open once the winner is locked, or when there is nobody to compete with (so a lone player is never stuck).
const voteOpen = (r, can) => !!r.trivia.final || (can.length < 2 && can.some(([k]) => triviaDone(r.trivia, k)));
// The winner is locked when everyone who can play has finished, or TV_MS after the first one finished (with at least two able to play), whichever comes first.
// Only those who finished by then can win, it takes two of them and at least one right answer, and it never changes afterwards.
// Then half of the trivia players (rounded up) voting to play again deals new questions.
const TV_MS = 60 * 1000;
function triviaTick(r, now) {
  const t = r.trivia; if (!t) return;
  const can = triviaPlayers(r), fin = can.filter(([k]) => triviaDone(t, k));
  if (!t.final) {
    if (!t.due && can.length > 1 && fin.length) t.due = now + TV_MS;
    if ((can.length > 1 && fin.length === can.length) || (t.due && now >= t.due)) {
      const score = k => t.qs.filter((x, i) => t.ans[k][i] === x.a).length, top = Math.max(0, ...fin.map(([k]) => score(k)));
      const best = fin.length > 1 && top > 0 ? fin.filter(([k]) => score(k) === top) : [];
      t.final = { in: new Set(fin.map(([k]) => k)), win: new Set(best.map(([k]) => k)), names: best.map(([, q]) => q.name) };
    }
  }
  if (voteOpen(r, can)) { const yes = can.filter(([k]) => t.again.has(k)).length; if (yes && yes >= Math.ceil(can.length / 2)) r.trivia = newTrivia(); }
}
// A trivia answer, or a vote for new trivia. r = a duel in its waiting room.
function triviaAct(r, p, now) {
  if (!r.trivia) return;
  if (p.action === "trivia" && Number.isInteger(p.q) && p.q >= 0 && p.q < TQ && Number.isInteger(p.choice) && p.choice >= 0 && p.choice < 4) {
    const mine = (r.trivia.ans[p.id] ||= Array(TQ).fill(null)); if (mine[p.q] == null) { mine[p.q] = p.choice; r.act = now; } // one answer per question, no changing it
  }
  if (p.action === "again" && p.tv === r.trivia.id && voteOpen(r, triviaPlayers(r))) { // a vote for new trivia (for the set the page is showing, so a slow press can't count toward the next one)
    if (p.value) r.trivia.again.add(p.id); else r.trivia.again.delete(p.id); r.act = now;
  }
}
// What one player may see of the trivia: the questions (once), their own answers with the key for those, and everyone's right/wrong only after they have finished all of them.
// The locked winner's name goes to everyone, also phones and players who never answered.
function triviaFor(r, id, tv) {
  const t = r.trivia; if (!t) return undefined;
  const mine = t.ans[id] || [], f = t.final, mark = k => ({ in: !!f && f.in.has(k), win: !!f && f.win.has(k) });
  const out = { id: t.id, mine: t.qs.map((x, i) => mine[i] == null ? null : { c: mine[i], a: x.a }), final: !!f, due: !f && t.due ? Math.max(0, t.due - Date.now()) : null, me: mark(id) };
  if (tv !== t.id) out.qs = t.qs.map(x => ({ q: x.q, o: x.o, w: x.w }));
  if (triviaDone(t, id)) out.others = Object.entries(r.players).filter(([k]) => k !== id).map(([k, q]) => ({ name: q.name, ...mark(k), res: t.qs.map((x, i) => { const v = (t.ans[k] || [])[i]; return v == null ? null : v === x.a ? 1 : 0; }), pick: t.qs.map((x, i) => (t.ans[k] || [])[i] ?? null) })); // pick = the option each one chose
  if (f && f.names.length) out.win = f.names;
  const can = triviaPlayers(r);
  out.again = { open: voteOpen(r, can), yes: can.filter(([k]) => t.again.has(k)).length, need: Math.max(1, Math.ceil(can.length / 2)), mine: t.again.has(id) };
  return out;
}
const ALL = new Map(Object.values(AIR).flat().map(a => [a[0], a]));
// States with at least PER airports can be played as practice games.
const STATES = Object.entries([...ALL.values()].reduce((c, a) => (c[a[2]] = (c[a[2]] || 0) + 1, c), {})).filter(([, n]) => n >= PER).map(([st]) => st).sort();
// The City and state game: any airport in the same city and state is a right answer. altsOf(a) = the other airports there, as [code, lat, lon, name].
const cityKey = a => a[1] + "|" + a[2], ALTS = new Map();
for (const a of ALL.values()) { if (!ALTS.has(cityKey(a))) ALTS.set(cityKey(a), []); ALTS.get(cityKey(a)).push(a); }
const altsOf = a => ALTS.get(cityKey(a)).filter(x => x[0] !== a[0]).map(x => [x[0], x[3], x[4], x[6]]);
const ORDER = { easy: ["easy", "medium", "hard"], medium: ["medium", "hard", "easy"], hard: ["hard", "medium", "easy"] };
let db = { sets: {}, used: {}, scores: {}, right: {} }; try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, "utf8").replaceAll('"KPBI"', '"KDJT"')) }; } catch {} // Palm Beach was renamed: days saved under the old code follow it
// db.sets["day:mode"] = 5 airports; db.used[mode] = icaos already served (no repeats until the pool runs out); db.scores["day:mode"] = {playerId: total}
// A bug or a failed disk write must never take the server down: log it and keep serving (a request that hit it just times out).
process.on("uncaughtException", e => console.error("uncaught:", e)); process.on("unhandledRejection", e => console.error("unhandled:", e));
const day = () => Math.floor(Date.now() / 864e5), save = () => { try { fs.writeFileSync(FILE, JSON.stringify(db)); } catch (e) { console.error("save failed:", e.message); } };
// The tunnel always connects to this port from loopback, whatever the real visitor's address; a request that reaches this port some other way (an exposed
// port, a misconfigured route) is not coming through the tunnel at all, loopback or not.
const LOOPBACK = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/;
// Loopback only, and not through the tunnel: the tunnel connects from this machine too, but adds these headers.
// Also refused: any proxy header, a Host that is not localhost (DNS rebinding: a hostile site pointing its own name at 127.0.0.1), and a browser request that
// comes from another site (a hostile page POSTing to localhost, or reading the answer). Scripts like curl send no Origin and still work.
const isLocal = req => { const h = req.headers;
  return LOOPBACK.test(req.socket.remoteAddress) && !h["cf-connecting-ip"] && !h["x-forwarded-for"] && !h["x-forwarded-host"] && !h["forwarded"] && !h["x-real-ip"] && !h["cf-ray"]
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h.host || "") && (!h.origin || h.origin.toLowerCase() === "http://" + h.host.toLowerCase()) && !/cross-site|same-site/.test(h["sec-fetch-site"] || ""); };

function ensure(d) {
  let changed = db.first == null; // only write the file when something new was made (this runs on every /api/today request)
  db.first ??= d; // the archive starts the day this database was first started
  for (const m of MODES) {
    if (db.sets[d + ":" + m]) continue;
    let pool = AIR[m].filter(a => !(db.used[m] || []).includes(a[0]));
    if (pool.length < PER) { db.used[m] = []; pool = AIR[m].slice(); } // pool exhausted: start over (a copy: splice below must not eat the airport list itself)
    const pick = [];
    while (pick.length < PER) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    db.sets[d + ":" + m] = pick;
    (db.used[m] ||= []).push(...pick.map(a => a[0])); changed = true;
  }
  if (changed) save();
}
// Archive: players can open any day from db.first (the day this database was started) up to today. A day nobody has opened yet gets a stable
// set from a seeded shuffle, stored so it never changes; today's sets come from ensure() above.
const validDay = d => Number.isInteger(d) && d <= day() && d >= db.first;
function setFor(d, m) {
  const k = d + ":" + m;
  if (!db.sets[k]) {
    let a = ((d * 2654435761) + MODES.indexOf(m) * 40503) >>> 0;
    const rand = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pool = AIR[m].slice(), pick = [];
    while (pick.length < PER) pick.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    db.sets[k] = pick; save();
  }
  return db.sets[k].map(a => ALL.get(a[0]) || a);
}
// Daily loop: generate tomorrow's sets at each UTC midnight. ensure() on startup + per request also covers downtime.
(function tick() { ensure(day()); setTimeout(tick, (day() + 1) * 864e5 - Date.now() + 1000); })();

// dist = how many players got each total; avg / avgRight = mean points / mean rounds solved
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const counts = k => { const dist = {}, s = Object.values(db.scores[k] || {}); for (const t of s) dist[t] = (dist[t] || 0) + 1; return { dist, n: s.length, avg: mean(s), avgRight: mean(Object.values(db.right[k] || {})) }; };
// Background chart: one FAA airport diagram from ./charts (see build-charts.py), picked by day, and never one of today's airports.
function chartOfTheDay() {
  const files = fs.existsSync("charts") ? fs.readdirSync("charts").filter(f => f.endsWith(".jpg")).sort() : [];
  const todays = new Set(MODES.flatMap(m => (db.sets[day() + ":" + m] || []).map(a => a[0])));
  for (let i = 0; i < files.length; i++) { const f = files[(((day() * 2654435761) >>> 0) + i) % files.length]; if (!todays.has(f.slice(0, -4))) return f; }
  return null;
}
// ZIP code -> coordinates, from the free zippopotam.us lookup (no key); answers are kept in memory since a ZIP never moves.
const dist = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 3959 * 2 * Math.asin(Math.sqrt(h)); };
// A random game: 5 airports in a state ("ALL" = anywhere) from the chosen difficulty first, topped up from the others; never two from one city. Each carries its same-city alternates.
// Clues for the City and state game. nearMajor(a): the closest major (Normal-tier) airport and which way this one lies from it, e.g. ["KSYR","Syracuse",46,"SW"].
// DOT: every airport projected onto a small grid, as one SVG path of dots, so the page can draw the country from the airports themselves (no map tiles) and mark the answer.
const RAD = Math.PI / 180, COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const bearing = (a, b, c, d) => { const y = Math.sin((d - b) * RAD) * Math.cos(c * RAD), x = Math.cos(a * RAD) * Math.sin(c * RAD) - Math.sin(a * RAD) * Math.cos(c * RAD) * Math.cos((d - b) * RAD); return (Math.atan2(y, x) / RAD + 360) % 360; };
function nearMajor(a) {
  let best = null;
  for (const m of AIR.easy) { if (m[0] === a[0]) continue; const d = dist(a[3], a[4], m[3], m[4]); if (!best || d < best[0]) best = [d, m]; }
  const [d, m] = best; return [m[0], m[1], Math.round(d), COMPASS[Math.round(bearing(m[3], m[4], a[3], a[4]) / 45) % 8]];
}
const DOT = { w: 240, h: 144, lon0: -125, lon1: -66.5, lat0: 24.5, lat1: 49.5 };
DOT.d = [...new Set([...ALL.values()].filter(a => a[3] >= DOT.lat0 && a[3] <= DOT.lat1 && a[4] >= DOT.lon0 && a[4] <= DOT.lon1)
  .map(a => Math.round((a[4] - DOT.lon0) / (DOT.lon1 - DOT.lon0) * DOT.w) + " " + Math.round((DOT.lat1 - a[3]) / (DOT.lat1 - DOT.lat0) * DOT.h)))].map(p => "M" + p + "h0").join("");
const dotProj = ([lon, lat]) => ((lon - DOT.lon0) / (DOT.lon1 - DOT.lon0) * DOT.w).toFixed(1) + " " + ((DOT.lat1 - lat) / (DOT.lat1 - DOT.lat0) * DOT.h).toFixed(1);
// DOT.states: each lower-48 state (plus DC) as its own closed SVG path (state-shapes.json, made by build-state-shapes.js), so the 1v1 duel's locator
// map can fill in just the one the mystery airport is in. Joined together they are also the border lines on the round maps.
try { DOT.states = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync("state-shapes.json", "utf8"))).map(([code, rings]) => [code, rings.map(r => "M" + r.map(dotProj).join("L") + "Z").join("")])); } catch { DOT.states = {}; }
// DOT.land and DOT.lakes: the land around the country and its large lakes (water.json, made by build-water.js), same grid, so the maps can paint water blue.
try { const w = JSON.parse(fs.readFileSync("water.json", "utf8")); for (const k of ["land", "lakes"]) DOT[k] = w[k].map(r => "M" + r.map(dotProj).join("L") + "Z").join(""); } catch { /* no file: the maps stay plain */ }
// The airports a custom game can pick from in a state: the chosen difficulty's own airports there, plus the next difficulty's only if there are fewer than five.
const tiersOf = mode => mode === "all" ? [["easy", "medium", "hard"].flatMap(t => AIR[t])] : ORDER[mode].map(t => AIR[t]); // "all": every difficulty together, no preference
const candidates = (mode, st) => { const out = []; for (const list of tiersOf(mode)) { out.push(...list.filter(a => a[2] === st)); if (out.length >= PER) break; } return out; };
function randomSet(mode, st) {
  const pick = [], seen = new Set();
  for (const list of tiersOf(mode)) { const pool = list.filter(a => st === "ALL" || a[2] === st); while (pick.length < PER && pool.length) { const a = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (!seen.has(cityKey(a))) { seen.add(cityKey(a)); pick.push(a); } } }
  return pick.map(a => [...a, altsOf(a), nearMajor(a)]);
}
// Duels are kept in memory only (a restart ends open games).
const MAX_ROOMS = 300;
let FIND = null; // search table for /api/find, built on first use
const normFind = t => String(t ?? "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/ +/g, " ").trim(); // lower case, apostrophes dropped, other punctuation = a space
const FIND_ALIAS = { ohare: "KORD", laguardia: "KLGA", seatac: "KSEA", mccarran: "KLAS", idlewild: "KJFK", liberty: "KEWR", dulles: "KIAD", reagan: "KDCA", hartsfield: "KATL", kennedy: "KJFK", logan: "KBOS" }; // famous names (spaces removed) the airport's official name doesn't spell the same way
// A Custom Game in one state with some airports switched off: five at random from the rest, one per city (fewer if few are left).
function stateSet(mode, st, off) {
  const pool = candidates(mode, st).filter(a => !off.includes(a[0])), pick = [], seen = new Set();
  while (pick.length < PER && pool.length) { const a = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (!seen.has(cityKey(a))) { seen.add(cityKey(a)); pick.push(a); } }
  return pick.map(a => [...a, altsOf(a), nearMajor(a)]);
}
// Everything a player types or sends is untrusted. Names: letters and numbers only (any alphabet), 12 characters.
const NAME_BAD = new RegExp("[" + [[0, 31], [127, 159], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2069], [0xfeff, 0xfeff]].map(([x, y]) => String.fromCharCode(x) + "-" + String.fromCharCode(y)).join("") + "<>]", "g"); // kept out of share titles and feedback: control, zero-width, line/paragraph separators, direction overrides, BOM, angle brackets
const cleanName = t => [...String(t ?? "").normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "")].slice(0, 12).join("");
const validId = t => typeof t === "string" && /^[\w-]{1,64}$/.test(t); // player ids are random UUIDs; "__proto__" still passes, which is safe because duel players and trivia answers are null-prototype objects and scores are only written when the id is not already "in" the object
// A small rate limit per client address (behind a tunnel the real address is in a header): at most N requests a minute per route.
const hits = new Map();
// capped: used only as a rate-limit bucket key, never trusted for anything else. The proxy headers are honored only when the connection really is the
// tunnel's own loopback hop (see LOOPBACK above) -- otherwise this port was reached some other way, and the headers are just more attacker-supplied text
// that would let one visitor claim a fresh "address" on every request and dodge every limiter below.
const clientIp = req => { const real = String(req.socket.remoteAddress || "");
  if (!LOOPBACK.test(real) && process.env.TRUST_PROXY !== "1") return real.slice(0, 64); // TRUST_PROXY=1: only the tunnel can reach this port (Docker's forwarding hides that it is loopback), so its header may be believed
  return String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || real).split(",")[0].trim().slice(0, 64); };
function limited(req, route, max) {
  const now = Date.now(), k = route + "|" + clientIp(req); let h = hits.get(k);
  if (!h || now - h.t > 60000) {
    if (hits.size > 20000) { for (const [x, v] of hits) if (now - v.t > 60000) hits.delete(x); if (hits.size > 20000) hits.clear(); } // drop only expired windows first, so a flood of fake addresses can't wipe everyone else's counters
    hits.set(k, h = { t: now, n: 0 });
  }
  return ++h.n > max;
}
const roomCode = () => { for (;;) { const c = Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.random() * 24 | 0]).join(""); if (!duels.has(c)) return c; } };
// A host-typed airport list: an array of at most 100 airport codes, every one of which must be a real airport we know (anything else is dropped, never stored). Returns undefined for no list.
const cleanList = l => { if (!Array.isArray(l)) return undefined; const out = []; for (const x of l.slice(0, 100)) { const c = typeof x === "string" ? x.trim().toUpperCase() : ""; if (/^[A-Z0-9]{3,4}$/.test(c) && ALL.has(c) && !out.includes(c)) out.push(c); } return out.length ? out : undefined; };
// ==== Duels: up to DUEL_MAX players race to name the same airport. ====
// The host starts it once there are 2 or more. DUEL_ROUNDS rounds; each lasts up to DUEL_RMS and ends early once everyone still playing has named it.
// A right answer is worth DUEL_PTS, falling evenly to 0 as the round's time runs out; the most points after the last round wins.
// Guesses are unlimited, one per DUEL_GAP per player. The others see your wrong guesses as you make them (code and hot/cold; your own also get
// direction and distance), and that you got it and for how many points, but never which code was right until the round is over.
// Clues: a locator map, where at DUEL_STATE_AT the state is named and the page fills it in, at DUEL_CITY_AT the city and five airports around it (the answer
// and its four nearest neighbours, which the page zooms to and labels by name, never by code, since the code hint would give it away), and at DUEL_NAME_AT the airport's full name
// is given, uncensored, with its dot; and the code itself, shown one letter at a time (DUEL_LETTERS: when each of its four letters appears).
// The server checks every guess and the answer never leaves it before the round ends. Abuse guards: the guess cooldown (no brute force, no flooding
// everyone's screen); only real airport codes are accepted or shown (the visible guesses can't spell messages); the map's position is nudged by a few
// hundred meters (an exact-coordinate lookup finds nothing); a player who stops checking in for DUEL_GONE drops out of the round (they keep their
// points and can come back); only DUEL_MAX can join, and nobody joins a game in progress. Duels never touch the daily scores or stats.
// Ceiling: the satellite picture itself shows the place, so a scripted browser could still look the airport up from the map. Nothing short of not
// showing the map stops that.
const duels = new Map(), DUEL_MAX = 5, DUEL_ROUNDS = 5, DUEL_PTS = 1000, DUEL_RMS = 60000, DUEL_STATE_AT = 10000, DUEL_CITY_AT = 30000, DUEL_NAME_AT = 45000, DUEL_LETTERS = [0, 20000, 35000, 50000], DUEL_REACTS = 5, DUEL_GAP = 3000, DUEL_PAUSE = 4200, DUEL_CD = 3000, QZ_N = 3, QZ_LEAD = 4500, QZ_MS = 10000, QZ_SHOW = 3500, QZ_TOP = 9500, QZ_TIE = 2000, DUEL_GONE = 20000, DUEL_HOST_GONE = 60000, DUEL_BYE = 8000, DUEL_IDLE = 15 * 60000;
const duelPlaying = d => d.order.filter(k => !d.players[k].gone);
// A shorter airport name for the duel's map labels: "Buffalo Niagara International Airport" -> "Buffalo Niagara Intl".
const shortName = n => String(n).replace(/\bInternational\b/g, "Intl").replace(/\bRegional\b/g, "Rgnl").replace(/\bMunicipal\b/g, "Muni").replace(/\bMemorial\b/g, "Mem.").replace(/\bCounty\b/g, "Co.")
  .replace(/\bAir Force Base\b/g, "AFB").replace(/\bExecutive\b/g, "Exec").replace(/\s*\bAirport\b/g, "").replace(/\s+/g, " ").trim();
function duelRound(d, now) {
  let pool = AIR.easy.filter(a => !d.used.has(a[0])); if (!pool.length) { d.used.clear(); pool = AIR.easy.slice(); }
  const a = pool[Math.floor(Math.random() * pool.length)], j = () => (Math.random() * 2 - 1) * 0.004; // about +-400 m: still well inside the map's view
  const near = [a, ...[...ALL.values()].filter(x => x[0] !== a[0]).map(x => [dist(a[3], a[4], x[3], x[4]), x]).sort((x, y) => x[0] - y[0]).slice(0, 4).map(x => x[1])].map(x => [x[3], x[4], shortName(x[6])]);
  for (let i = near.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [near[i], near[k]] = [near[k], near[i]]; } // shuffled: the answer isn't always first
  d.used.add(a[0]); Object.assign(d, { phase: "round", t: now, n: d.n + 1, a, near, jit: [a[3] + j(), a[4] + j()], g: [], solved: Object.create(null), el: null });
}
// The final standings are taken once, as the game ends: someone leaving afterwards must not reshuffle them or crown somebody else.
function duelOver(d, now) {
  const board = d.order.map(k => { const q = d.players[k]; return { id: k, name: q.name, c: q.c, total: q.total, per: Array.from({ length: DUEL_ROUNDS }, (_, i) => (q.per || [])[i] ?? 0), gone: !!q.gone }; }).sort((x, y) => y.total - x.total);
  Object.assign(d, { phase: "over", t: now, board });
}
function duelEndRound(d, now, el) { // the round's points go on each player's record (0 for a miss), then a pause to show the answer
  for (const k of d.order) (d.players[k].per ||= [])[d.n - 1] = d.solved[k] || 0;
  Object.assign(d, { phase: "pause", t: now, el });
}
// The opening quiz: every game starts with QZ_N trivia questions, one at a time and timed, the same for everyone. The most right answers wins the
// a sabotage (kept, and stacked with any others, until it is used) (a tie goes to the faster right answers; nobody wins it with none right). QZ_LEAD is the run-up to the first ("Trivia time!", then 3, 2, 1).
function quizNew(bank, skip, now) {
  const pool = bank.filter(x => !skip.has(x[0])), qs = []; // not the ones the waiting room just asked
  while (qs.length < QZ_N && pool.length) {
    const [q, ...o] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0].slice(0, 5), right = o[0];
    for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    qs.push({ q, o, a: o.indexOf(right) });
  }
  return qs.length ? { qs, i: 0, t: now + QZ_LEAD, shown: 0, ans: Object.create(null) } : null;
}
const quizScore = (z, k) => (z.ans[k] || []).reduce((s, v, i) => (v && v.c === z.qs[i].a ? { n: s.n + 1, ms: s.ms + v.ms } : s), { n: 0, ms: 0 });
function quizAnswer(d, id, p, now) {
  const z = d.quiz; if (d.phase !== "quiz" || z.shown || p.q !== z.i || now < z.t || now - z.t >= QZ_MS || !Number.isInteger(p.choice) || p.choice < 0 || p.choice > 3) return;
  (z.ans[id] ||= [])[z.i] ||= { c: p.choice, ms: now - z.t }; d.act = now; // one answer per question, no changing it
}
// A question closes when its time is up or everyone still in has answered; the answer shows for QZ_SHOW, then the next one. After the last, the
// results (a podium, timed by the page) show for QZ_TOP, then the countdown.
const quizRank = d => duelPlaying(d).map(k => ({ k, ...quizScore(d.quiz, k) })).sort((x, y) => y.n - x.n || x.ms - y.ms);
function quizTick(d, now) {
  const z = d.quiz, ps = duelPlaying(d);
  if (z.done) { if (now - z.done >= QZ_TOP + (z.tie ? QZ_TIE : 0)) Object.assign(d, { phase: "cd", t: now, quiz: null }); return; }
  if (!z.shown) { if (now - z.t >= QZ_MS || (ps.length && ps.every(k => z.ans[k]?.[z.i]))) z.shown = now; return; }
  if (now - z.shown < QZ_SHOW) return;
  if (z.i + 1 < z.qs.length) { Object.assign(z, { i: z.i + 1, t: now, shown: 0 }); return; }
  const [best, next] = quizRank(d);
  z.tie = !!best?.n && next?.n === best.n; // level on right answers: the page takes longer to show who was faster
  if (best?.n) { const q = d.players[best.k]; q.sab = (q.sab || 0) + 1; z.won = best.k; }
  z.done = now;
}
// What one player sees of the quiz: the key only once the question has closed, and who got it only then.
function quizView(d, id, now) {
  const z = d.quiz, x = z.qs[z.i], mine = z.ans[id]?.[z.i];
  return { i: z.i, n: z.qs.length, q: x.q, o: x.o, ms: QZ_MS, ready: now >= z.t, mine: mine ? mine.c : null, score: quizScore({ qs: z.qs.slice(0, z.shown ? z.i + 1 : z.i), ans: { [id]: (z.ans[id] || []).slice(0, z.shown ? z.i + 1 : z.i) } }, id).n,
    answered: duelPlaying(d).filter(k => z.ans[k]?.[z.i]).length, of: duelPlaying(d).length,
    ...(z.shown ? { a: x.a, picks: d.order.filter(k => !d.players[k].gone).map(k => ({ name: d.players[k].name, c: d.players[k].c, me: k === id, pick: z.ans[k]?.[z.i]?.c ?? null })) } : {}),
    ...(z.done ? { top: quizRank(d).map(({ k, n, ms }) => ({ name: d.players[k].name, c: d.players[k].c, me: k === id, n, ms, sab: k === z.won })) } : {}) };
}
// A sabotage (clouds over their whole screen), won at the opening quiz and sent once, to everyone else, during a round. One cloud at a time.
function sabAct(d, id, now) {
  const me = d.players[id];
  if (!me.sab) return "You don't have a sabotage.";
  if (d.phase !== "round") return "Save it for a round.";
  if (!d.order.some(k => k !== id && !d.players[k].gone && d.solved[k] == null)) return "Everyone else already got this one.";
  if (d.fx?.some(x => now - x.at < 6000)) return "Wait for the clouds to clear.";
  me.sab--; d.act = now;
  (d.fx ||= []).push({ n: d.fxN = (d.fxN || 0) + 1, by: id, from: me.name, at: now }); d.fx.splice(0, d.fx.length - 10);
  return null;
}
function duelTick(d) {
  const now = Date.now(), live = ["quiz", "cd", "round", "pause"].includes(d.phase);
  for (const k of d.order.slice()) if (now - d.players[k].seen > DUEL_GONE) { // stopped checking in (closed the page, lost the connection)
    if (live) d.players[k].gone = true; // in a game: out of the rounds, but still on the board
    else if (k !== d.host) { delete d.players[k]; d.order = d.order.filter(x => x !== k); }
  }
  const host = d.players[d.host];
  if (host && (now - host.seen > DUEL_HOST_GONE || host.bye && now - host.bye > DUEL_BYE)) d.closed ||= now; // the host's page closed and didn't come back (a reload does), or the host went silent (longer than others get, so switching apps to send the code is safe)
  if (live && !duelPlaying(d).length) duelOver(d, now); // everybody left
  if (d.phase === "wait") triviaTick(d, now); // trivia while the duel waits to start
  if (d.phase === "quiz") quizTick(d, now);
  if (d.phase === "cd" && now - d.t >= DUEL_CD) duelRound(d, now);
  if (d.phase === "round") {
    const el = now - d.t, ps = duelPlaying(d);
    if (el >= DUEL_RMS) duelEndRound(d, now, DUEL_RMS);
    else if (ps.length && ps.every(k => d.solved[k] != null)) duelEndRound(d, now, el); // everyone still in has it
  }
  if (d.phase === "pause" && now - d.t >= DUEL_PAUSE) { if (d.n >= DUEL_ROUNDS) duelOver(d, now); else duelRound(d, now); }
}
// What one player sees. The answer (and its true position) only once the round is over; others' right guesses never, only that they got it.
function duelView(d, id) {
  const now = Date.now(), me = d.players[id], inRound = d.a && (d.phase === "round" || d.phase === "pause"), open = d.phase === "pause" || d.phase === "over";
  const out = { duel: true, code: d.code, phase: d.phase, n: d.n, rounds: DUEL_ROUNDS, max: DUEL_MAX, pts: DUEL_PTS, rms: DUEL_RMS, stateAt: DUEL_STATE_AT, cityAt: DUEL_CITY_AT, nameAt: DUEL_NAME_AT, letters: DUEL_LETTERS, host: d.host === id,
    left: d.phase === "quiz" ? (d.quiz.shown ? 0 : now < d.quiz.t ? d.quiz.t - now : QZ_MS - (now - d.quiz.t)) : d.phase === "cd" ? DUEL_CD - (now - d.t) : d.phase === "round" ? DUEL_RMS - (now - d.t) : d.phase === "pause" ? DUEL_PAUSE - (now - d.t) : null,
    me: { name: me.name, c: me.c, sab: me.sab || 0, total: me.total, wait: Math.max(0, me.last + DUEL_GAP - now), solved: inRound ? d.solved[id] ?? null : null },
    players: d.order.map(k => { const q = d.players[k];
      return { name: q.name, c: q.c, total: q.total, sab: q.sab || 0, me: k === id, host: k === d.host, online: now - q.seen < 6000 && !q.gone, gone: !!q.gone, solved: inRound ? d.solved[k] ?? null : null,
        guesses: !inRound ? [] : k === id ? d.g.filter(x => x.who === k).map(({ code, ok, heat, deg, mi, lat, lon }) => ({ code, ok, heat, deg, mi, lat, lon })) : d.g.filter(x => x.who === k && !x.ok).map(({ code, heat, deg, lat, lon }) => ({ code, heat, deg, lat, lon })) }; }) };
  if (d.a && (inRound || d.phase === "over")) {
    const el = d.phase === "round" ? now - d.t : d.el ?? DUEL_RMS, a = d.a;
    out.round = { lat: open ? a[3] : d.jit[0], lon: open ? a[4] : d.jit[1], z: a[5], el, state: el >= DUEL_STATE_AT || open ? a[2] : null, city: el >= DUEL_CITY_AT || open ? a[1] : null, near: el >= DUEL_CITY_AT || open ? d.near : null, name: el >= DUEL_NAME_AT || open ? a[6] : null,
      hint: [...a[0]].map((ch, i) => open || el >= DUEL_LETTERS[i] ? ch : "_").join("") };
    if (open) out.reveal = { code: a[0], city: a[1], st: a[2], name: a[6], all: d.order.map(k => ({ name: d.players[k].name, c: d.players[k].c, me: k === id, pts: d.solved[k] || 0, missed: d.g.filter(x => x.who === k && !x.ok).map(x => x.code) })), got: d.order.filter(k => d.solved[k] != null).map(k => ({ name: d.players[k].name, c: d.players[k].c, pts: d.solved[k], me: k === id })).sort((x, y) => y.pts - x.pts) };
  }
  if (d.phase === "wait") out.trivia = triviaFor(d, id, me.tv);
  if (d.phase === "quiz") out.quiz = quizView(d, id, now);
  out.fx = (d.fx || []).filter(x => x.by !== id && d.phase === "round" && now - x.at < 6000).map(({ n, from }) => ({ n, from }));
  out.reacts = (d.rx || []).filter(x => now - x.at < 6000).map(({ n, c, e }) => ({ n, c, e }));
  if (d.phase === "over") out.board = d.board.map(({ id: k, ...row }) => ({ ...row, me: k === id }));
  return out;
}
const zips = new Map();
async function zipPoint(zip) {
  if (zips.has(zip)) return zips.get(zip);
  if (!/^\d{5}$/.test(zip)) return null; // the only thing that is ever put in the outside address: exactly five digits, to the one fixed host
  const r = await fetch("https://api.zippopotam.us/us/" + zip, { signal: AbortSignal.timeout(5000), redirect: "error" }); // never follow a redirect to another host
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("lookup failed");
  const pl = (await r.json()).places[0], p = { lat: +pl.latitude, lon: +pl.longitude };
  if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)) throw new Error("bad lookup answer"); // also catches NaN
  if (zips.size >= 20000) zips.delete(zips.keys().next().value); // the cache never grows past 20,000 ZIPs (oldest goes first)
  zips.set(zip, p); return p;
}
// Static files: the page, its stylesheet, the game audio module, and the uisfx player (a self-contained ES module).
const STATIC = { "/style.css": "style.css", "/sfx.js": "sfx.mjs", "/vendor/uisfx.js": "node_modules/uisfx/dist/index.js",
  // the game's icon: browser tab (SVG, plus a 32 px PNG for Safari), iPhone/iPad home screen, and the install manifest
  "/icon.svg": "icons/icon.svg", "/icon-32.png": "icons/icon-32.png", "/apple-touch-icon.png": "icons/apple-touch-icon.png", "/icon-192.png": "icons/icon-192.png", "/icon-512.png": "icons/icon-512.png", "/site.webmanifest": "icons/site.webmanifest" };
// Cache busting: the page asks for /style.css?v=<hash of the files>, so after an update every visitor (and Cloudflare) sees a new address and fetches the new file.
const VERSION = require("crypto").createHash("md5").update(["style.css", "sfx.mjs", "node_modules/uisfx/dist/index.js"].map(f => fs.readFileSync(f)).join("")).digest("hex").slice(0, 10);
const APP_VERSION = JSON.parse(fs.readFileSync("package.json", "utf8")).version; // shown in the page footer: bump "version" in package.json when you release
const page = () => fs.readFileSync("index.html", "utf8").replace("__VERSION__", APP_VERSION).replace(/(\/style\.css|\/sfx\.js|\/vendor\/uisfx\.js)(?=["'])/g, "$1?v=" + VERSION);
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", jpg: "image/jpeg", svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json" };
// The page, stylesheet and scripts are sent with no-cache so browsers and Cloudflare re-check them, so an update shows up right away instead of after a stale copy expires.
// A file that is missing on disk answers 404 instead of crashing the server.
// Text goes out gzipped (about a third of the size) to any browser that accepts it. ponytail: compressed on every request; keep the result per file if CPU ever shows up.
const send = (res, headers, body) => { const gz = /\bgzip\b/.test(res.req.headers["accept-encoding"] || ""); res.writeHead(200, { ...headers, vary: "accept-encoding", ...(gz && { "content-encoding": "gzip" }) }); res.end(gz ? require("zlib").gzipSync(body) : body); };
const PACKED = new Map(); // compressed copies, redone only when the file changes (the game's own files, about 5 MB in all)
function packed(f, br) {
  const k = (br ? "br " : "gz ") + f, at = fs.statSync(f).mtimeMs; let e = PACKED.get(k);
  if (!e || e.at !== at) { const zlib = require("zlib"), raw = fs.readFileSync(f); if (PACKED.size > 200) PACKED.clear(); PACKED.set(k, e = { at, body: br ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }) : zlib.gzipSync(raw) }); }
  return e.body;
}
// Text and the .wav sounds (which shrink by about half, with nothing lost) go out compressed; mp3, ogg and pictures are compressed already.
const serve = (res, f, cache = "no-cache") => {
  const type = TYPES[f.split(".").pop()] || "application/octet-stream", headers = { "content-type": type, "cache-control": cache }, accepts = res.req.headers["accept-encoding"] || "";
  const enc = !/^text|svg|json|wav|manifest/.test(type) ? "" : /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : "";
  let body; try { body = enc ? packed(f, enc === "br") : fs.readFileSync(f); } catch { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
  res.writeHead(200, { ...headers, vary: "accept-encoding", ...(enc && { "content-encoding": enc }) }); res.end(body);
};
// Every 30 seconds: duels tidy themselves; empty ones, and ones nobody has done anything in for 15 minutes, are deleted.
setInterval(() => { const now = Date.now(); for (const [k, d] of duels) { duelTick(d); if (!d.order.length || now - d.act > DUEL_IDLE || now - d.closed > 30000) duels.delete(k); } }, 30000).unref();
// An unexpected throw in a handler (sync, in a promise, or in a request-body callback) answers 500 instead of leaving the request hanging; it is still logged.
const fail = (res, e) => { console.error("request failed:", e); try { if (!res.headersSent) { res.writeHead(500, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"error":"server error"}'); } else res.end(); } catch {} };
const safe = (res, fn) => async (...a) => { try { await fn(...a); } catch (e) { fail(res, e); } };
const server = http.createServer({ maxHeaderSize: 8192, connectionsCheckingInterval: 2000 },(req, res) => { try { handle(req, res); } catch (e) { fail(res, e); } }).on("error", e => { console.error("server error:", e); process.exit(1); }); // the crash guard above would hide a failed start (port in use): a dead server must exit so Docker restarts it
// Slow-client limits (slowloris): the whole request head within 10 s, the whole request within 30 s, idle keep-alive connections closed after 5 s, and a cap on connections.
Object.assign(server, { headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 65000, maxConnections: 1000 }); server.maxRequestsPerSocket = 200; // keepAliveTimeout is above the tunnel's idle time (Node's 5 s default makes a reused tunnel connection fail with a 502); headersTimeout stays short for slowloris, and an idle kept-alive connection is not affected by it (tested)
server.listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
function handle(req, res) {
  res.setHeader("x-content-type-options", "nosniff"); res.setHeader("referrer-policy", "strict-origin-when-cross-origin"); // (not "same-origin": that sends Google Maps no Referer, which breaks a key restricted by referrer)
  res.setHeader("content-security-policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"); // no framing, no <base> tricks, no plugins
  res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"); res.setHeader("cross-origin-opener-policy", "same-origin"); res.setHeader("x-frame-options", "DENY");
  if (req.headers["x-forwarded-proto"] === "https") res.setHeader("strict-transport-security", "max-age=15552000"); // only when it arrived over https (through the tunnel)
  let u; try { u = new URL(req.url, "http://x"); } catch { res.writeHead(400); return res.end(); } // a malformed address (e.g. "//") must not throw
  const tooMany = () => { res.writeHead(429, { "content-type": "application/json", "cache-control": "no-store", "retry-after": "30" }); res.end('{"error":"Slow down a little."}'); };
  if (!(req.method === "POST" && u.pathname === "/api/duel") && limited(req, "all", 900)) return tooMany(); // one address: 900 requests a minute in all, so no route can be used to hammer the server (duel requests are counted below, once we know who sent them)
  // A browser tells us when a request comes from another website. Nothing here is meant to be called that way, so a cross-site POST (a form or fetch on someone else's page) is refused.
  if (req.method === "POST" && req.headers["sec-fetch-site"] === "cross-site") { res.writeHead(403, { "content-type": "application/json", "cache-control": "no-store" }); return res.end('{"error":"forbidden"}'); }
  const mode = u.searchParams.get("mode"), json = (o, s = 200) => (res.writeHead(s, { "content-type": "application/json", "cache-control": "no-store" }), res.end(JSON.stringify(o)));
  if (req.method === "GET" && u.pathname === "/") { // the page gets the full Content-Security-Policy: only its own script (marked with a fresh random nonce each time) and what that script loads (Google Maps) may run
    const n = require("crypto").randomBytes(16).toString("base64"), g = "https://*.googleapis.com https://*.gstatic.com https://*.google.com";
    res.setHeader("content-security-policy", ["default-src 'self'", `script-src 'nonce-${n}' 'strict-dynamic'`, "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", `img-src 'self' data: blob: ${g} https://*.ggpht.com`,
      "font-src 'self' https://fonts.gstatic.com data:", `connect-src 'self' ${g}`, "worker-src blob:", "frame-src 'none'", "media-src 'self' blob: data:", "manifest-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'"].join("; "));
    return send(res, { "content-type": "text/html", "cache-control": "no-cache" }, page().replace("<script>", `<script nonce="${n}">`));
  }
  if (req.method === "GET" && STATIC[u.pathname]) return serve(res, STATIC[u.pathname], u.searchParams.get("v") === VERSION ? "public, max-age=31536000, immutable" : undefined); // an address carrying this build's hash never changes, so browsers keep it
  if (req.method === "GET" && u.pathname === "/chart.jpg") { // today's faint background chart
    const f = chartOfTheDay();
    return f ? (res.setHeader("cache-control", "max-age=600"), serve(res, "charts/" + f)) : json({ error: "no charts" }, 404);
  }
  if (req.method === "GET" && u.pathname === "/api/sounds") return json(fs.existsSync("sounds") ? fs.readdirSync("sounds").filter(f => /\.(mp3|wav|ogg)$/.test(f)) : []); // which of your sound files exist (so the page never probes for missing ones)
  if (req.method === "GET" && /^\/sounds\/[\w.-]+\.(mp3|wav|ogg)$/.test(u.pathname)) // sound effects you drop in ./sounds
    return fs.existsSync("." + u.pathname) ? serve(res, "." + u.pathname, "public, max-age=86400") : json({ error: "not found" }, 404);
  if (req.method === "GET" && u.pathname === "/api/config") { // the Maps key is meant for this page (restrict it by referrer in Google Cloud); a browser does not hand it to another website's script
    if (req.headers["sec-fetch-site"] === "cross-site") return json({ error: "forbidden" }, 403);
    return json({ key: process.env.GOOGLE_MAPS_KEY || "" });
  }
  if (req.method === "GET" && u.pathname === "/api/lookup") { // coords of any known airport, for hot/cold distance
    const a = ALL.get((u.searchParams.get("code") || "").toUpperCase()); return json(a ? { lat: a[3], lon: a[4] } : {});
  }
  if (req.method === "GET" && u.pathname === "/api/decoys") { // last-guess multiple choice: 3 other airports that start with the same letter as the answer (after the K)
    const c = (u.searchParams.get("code") || "").toUpperCase(), tier = Object.keys(AIR).find(t => AIR[t].some(a => a[0] === c));
    if (!tier) return json({ error: "bad request" }, 400);
    // Every option starts with the same letter after the K (the "Starts with" clue): own tier first, then any tier, then anything, so there are always four options.
    const skip = new Set(String(u.searchParams.get("skip") || "").toUpperCase().split(",")); // other right answers (same city) are never decoys
    const same = l => l.filter(a => a[0] !== c && !skip.has(a[0]) && a[0][1] === c[1]).map(a => a[0]), out = [];
    for (const pool of [same(AIR[tier]), same([...ALL.values()]), [...ALL.keys()].filter(k => k !== c && !skip.has(k))]) while (out.length < 3 && pool.length) { const x = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (!out.includes(x)) out.push(x); }
    return json(out);
  }
  if (req.method === "GET" && u.pathname === "/api/near") { // "Airports near me": up to PER random airports within N miles of a US ZIP code (any difficulty)
    const zip = u.searchParams.get("zip") || "", miles = +u.searchParams.get("miles");
    if (limited(req, "near", 30)) return json({ error: "Slow down a little." }, 429); // each new ZIP is an outside lookup
    if (!/^\d{5}$/.test(zip) || ![25, 50, 100, 250, 500].includes(miles)) return json({ error: "Enter a 5-digit ZIP code." }, 400);
    return zipPoint(zip).then(p => {
      if (!p) return json({ error: "Couldn't find that ZIP code." }, 404);
      const inside = [...ALL.values()].filter(a => dist(p.lat, p.lon, a[3], a[4]) <= miles), off = new Set(String(u.searchParams.get("off") || "").split(",")), near = inside.filter(a => !off.has(a[0])), pick = [];
      const none = { error: `No airports within ${miles} miles of ${zip}. Try a bigger distance.` };
      if (u.searchParams.has("all")) return json(inside.length ? { lat: p.lat, lon: p.lon, list: inside.map(a => [a[0], a[3], a[4], a[1], a[2]]) } : none); // the popup's map and airport picker
      while (pick.length < PER && near.length) pick.push(near.splice(Math.floor(Math.random() * near.length), 1)[0]);
      json(pick.length ? { day: day(), airports: pick } : none);
    }).catch(() => json({ error: "Couldn't look that ZIP up right now. Try again." }, 502));
  }
  if (req.method === "GET" && u.pathname === "/api/airports") { // the airports a custom game can pick in a state at a difficulty (?state=TX&mode=easy), for the Custom Game popup's list: [[code, lat, lon, city, state], ...]
    const st = u.searchParams.get("state"), m = u.searchParams.get("mode") || "easy";
    if (!STATES.includes(st) || !(MODES.includes(m) || m === "all")) return json({ error: "bad request" }, 400);
    return json(candidates(m, st).map(a => [a[0], a[3], a[4], a[1], a[2]]));
  }
  if (req.method === "GET" && u.pathname === "/api/list") { // single-player "Custom List": ?codes=KORD,KMDW,... -> five of those at random (or fewer): { day, airports }
    if (limited(req, "list", 60)) return json({ error: "Slow down a little." }, 429);
    const list = cleanList(String(u.searchParams.get("codes") || "").slice(0, 800).split(","));
    if (!list) return json({ error: "Add at least one airport." }, 400);
    const pool = list.map(c => ALL.get(c)), pick = [];
    while (pick.length < PER && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return json({ day: day(), airports: pick.map(a => [...a, altsOf(a), nearMajor(a)]) });
  }
  if (req.method === "GET" && u.pathname === "/api/find") { // airport search for the Custom List: ?q=chicago (top 5 matches) or ?codes=KORD,KMDW (look those up): [[code, city, state, name], ...]
    if (limited(req, "find", 150)) return json({ error: "Slow down a little." }, 429);
    const row = a => [a[0], a[1], a[2], a[6], a[3], a[4]]; // the last two put it on the Custom List's map
    if (u.searchParams.has("codes")) return json(String(u.searchParams.get("codes")).slice(0, 800).toUpperCase().split(",").slice(0, 100).map(c => /^[A-Z0-9]{3,4}$/.test(c) && (ALL.has(c) ? c : ALL.has("K" + c) && c.length === 3 ? "K" + c : "")).filter(Boolean).map(c => row(ALL.get(c)))); // a pasted "ORD" is read as KORD when only the K form exists
    const q = normFind(u.searchParams.get("q")).slice(0, 30).trim(), qk = q.replace(/ /g, ""); // apostrophes and punctuation never break a match ("o'hare" = "ohare")
    if (!q) return json([]);
    if (!FIND) { const tier = new Map(), famous = new Set(Object.values(FIND_ALIAS)); // the famous airports (O'Hare, JFK...) come first of all ["easy", "medium", "hard"].forEach((t, i) => AIR[t].forEach(a => tier.has(a[0]) || tier.set(a[0], i)));
      FIND = [...ALL.values()].map(a => ({ a, t: famous.has(a[0]) ? -1 : tier.get(a[0]) ?? 3, code: a[0].toLowerCase(), bare: a[0].slice(1).toLowerCase(), city: normFind(a[1]), name: normFind(a[6]), st: a[2].toLowerCase() })); }
    // Best match first; among equal matches the well-known airports (Normal, then Hard, then Extra Hard) come before small ones, so "chicago" gives O'Hare before Aurora.
    const score = f => f.code === q || f.bare === q || FIND_ALIAS[qk] === f.a[0] ? 0 : f.code.startsWith(q) || f.bare.startsWith(q) ? 1 : f.city === q ? 1.5 : f.city.startsWith(q) ? 2 : f.city.includes(q) || f.name.includes(q) ? 3 : (q.length === 2 && f.st === q) ? 4 : 9;
    return json(FIND.map(f => [score(f), f]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0] || x[1].t - y[1].t || (x[1].code < y[1].code ? -1 : 1)).slice(0, 5).map(x => row(x[1].a)));
  }
  if (req.method === "GET" && u.pathname === "/api/dots") return send(res, { "content-type": "application/json", "cache-control": "max-age=86400" }, JSON.stringify(DOT)); // the locator-map dots (never changes)
  if (req.method === "GET" && u.pathname === "/api/learn") { // ?codes=KATL,KJFK -> { KATL: [tips], ... } for the ones we have notes on (asked for after a game, so no spoilers)
    const out = {}; for (const c of String(u.searchParams.get("codes") || "").toUpperCase().split(",").slice(0, 10)) if (/^[A-Z0-9]{3,4}$/.test(c) && LEARN[c]) out[c] = LEARN[c];
    return json(out);
  }
  if (req.method === "GET" && u.pathname === "/api/states") return json(STATES);
  if (req.method === "GET" && u.pathname === "/api/archive") return json({ first: db.first }); // the earliest day players can go back to
  if (req.method === "GET" && u.pathname === "/api/state") { // practice game: 5 random airports in a state, from the chosen difficulty first, topped up from the others
    const st = u.searchParams.get("state");
    if (!(MODES.includes(mode) || mode === "all") || (st !== "ALL" && !STATES.includes(st))) return json({ error: "bad request" }, 400); // "ALL" = any state; mode "all" = every difficulty mixed (the Custom Game's "All")
    const off = String(u.searchParams.get("off") || "").split(",").filter(Boolean); // airports switched off in the Custom Game popup
    return json({ day: day(), airports: off.length && st !== "ALL" ? stateSet(mode, st, off) : randomSet(mode, st) });
  }
  if (req.method === "GET" && u.pathname === "/api/today") {
    if (!MODES.includes(mode)) return json({ error: "bad mode" }, 400);
    const d = u.searchParams.has("day") ? +u.searchParams.get("day") : day(); // ?day=N (a UTC day number) opens an earlier day from the archive
    if (!validDay(d)) return json({ error: "day out of range" }, 400);
    ensure(day()); return json({ day: d, airports: setFor(d, mode) });
  }
  if (req.method === "POST" && u.pathname === "/api/duel") { // action: create {name} | join {code, name} | sync {code} | start {code} (host) | guess {code, g} | react {code, e: [..]} | trivia {q, choice} | quiz {q, choice} | again {tv, value} | leave {code} | bye {code} (the page is closing) | sabotage
    let b = ""; req.on("data", c => (b += c, b.length > 1e3 && req.destroy()));
    return req.on("end", safe(res, () => {
      let p; try { p = JSON.parse(b); } catch { return json({ error: "bad json" }, 400); }
      const seat = p && typeof p === "object" && validId(p.id) ? String(p.code || "").toUpperCase().slice(0, 4) : "";
      // A seated player is limited by seat (a page sends about 90 a minute, plus reactions), so a school or office sharing one address can run several games.
      // Everyone else (creating, joining, guessing codes, junk) is limited by address.
      if (seat && duels.get(seat)?.players[p.id] ? limited({ socket: { remoteAddress: "seat " + seat + " " + p.id }, headers: {} }, "seat", 300) : limited(req, "duel", 800)) return tooMany();
      if (!p || typeof p !== "object" || !validId(p.id)) return json({ error: "bad request" }, 400);
      const now = Date.now(), name = cleanName(p.name), id = p.id; let d, code = String(p.code || "").toUpperCase().slice(0, 4);
      if (p.action === "create") {
        if (limited(req, "roomnew", 20)) return json({ error: "Slow down a little." }, 429); // shared with lobbies: one address can't fill the slots
        if (!name) return json({ error: "Enter your name." }, 400);
        if (duels.size >= MAX_ROOMS) return json({ error: "Too many games right now. Try again in a bit." }, 503);
        code = roomCode(); duels.set(code, d = { code, at: now, act: now, players: Object.create(null), order: [], host: id, phase: "wait", t: now, n: 0, a: null, g: [], solved: Object.create(null), used: new Set(), trivia: newTrivia() });
      } else if (!(d = duels.get(code))) return json({ error: "That duel is over." }, 404);
      duelTick(d);
      const closed = () => json({ error: "The host left, so the duel closed." }, 404); // kept a little while so everyone is told why
      if (d.closed && p.action !== "leave") return closed();
      if (p.action === "bye") { if (id in d.players) d.players[id].bye = now; return json({ ok: true }); }
      if (p.action === "leave") {
        if (id === d.host) d.closed ||= now; // the host leaving closes the lobby
        else if (id in d.players) { d.act = now; delete d.players[id]; d.order = d.order.filter(k => k !== id); duelTick(d); }
        return json({ left: true });
      }
      let me = d.players[id];
      if (!me) {
        if (p.action !== "create" && p.action !== "join") return json({ error: "You're not in that duel." }, 410);
        if (!name) return json({ error: "Enter your name." }, 400);
        if (d.order.length >= DUEL_MAX) return json({ error: "That duel is full." }, 409);
        if (d.phase !== "wait" && d.phase !== "over") return json({ error: "That duel already started." }, 409);
        me = d.players[id] = { name, c: [0, 1, 2, 3, 4].find(n => !d.order.some(k => d.players[k].c === n)) ?? 0, total: 0, per: [], last: 0, seen: now }; d.order.push(id); d.act = now;
      }
      me.seen = now; me.gone = false; me.bye = 0; me.tv = typeof p.tv === "string" ? p.tv.slice(0, 16) : ""; // the trivia set this page already has
      if (typeof p.tvOk === "boolean") me.tvOk = p.tvOk;
      if (d.phase === "wait") triviaAct(d, p, now);
      if (p.action === "quiz") quizAnswer(d, id, p, now);
      if (p.action === "sabotage") { const err = sabAct(d, id, now); if (err) return json({ error: err, view: duelView(d, id) }, 409); }
      if (p.action === "start") { // the host starts a game (also a new one after the last ended): everyone's points go back to 0
        if (d.host !== id) return json({ error: "Only the host can start." }, 403);
        if (d.phase !== "wait" && d.phase !== "over") return json({ error: "Already playing." }, 409);
        for (const k of d.order.slice()) if (d.players[k].gone) { delete d.players[k]; d.order = d.order.filter(x => x !== k); }
        if (d.order.length < 2) return json({ error: "You need at least 2 players.", view: duelView(d, id) }, 409);
        for (const k of d.order) Object.assign(d.players[k], { total: 0, per: [], last: 0 }); // unused sabotages carry over to the next game
        const quiz = quizNew(TRIVIA, new Set(d.trivia?.qs.map(x => x.q)), now);
        Object.assign(d, { quiz, phase: quiz ? "quiz" : "cd", t: now, n: 0, a: null, g: [], solved: Object.create(null), act: now });
      }
      if (p.action === "react") { // quick emoji over your icon on everyone's screen, as many as you like: a page sends its taps in batches, one of DUEL_REACTS each
        const es = Array.isArray(p.e) ? p.e : [p.e];
        if (!es.length || es.length > 30 || !es.every(e => Number.isInteger(e) && e >= 0 && e < 2 * DUEL_REACTS) /* the upper half: that emoji held until it popped */) return json({ error: "bad reaction" }, 400);
        for (const e of es) (d.rx ||= []).push({ n: d.rxn = (d.rxn || 0) + 1, c: me.c, e, at: now });
        d.rx.splice(0, d.rx.length - 99); // never more than 99 on the go: the oldest are dropped
      }
      if (p.action === "guess") {
        if (d.phase !== "round") return json({ error: "Not right now.", view: duelView(d, id) }, 409);
        if (d.solved[id] != null) return json({ error: "You already got this one.", view: duelView(d, id) }, 409);
        if (now - me.last < DUEL_GAP) return json({ error: "Locked", wait: me.last + DUEL_GAP - now }, 429); // checked first, so a quick second try always shows the lock
        let g = String(p.g || "").trim().toUpperCase(); if (g.length === 3) g = "K" + g;
        if (!/^K[A-Z]{3}$/.test(g)) return json({ error: "Type an airport code, like KLAX or LAX." }, 400);
        if (!ALL.has(g)) return json({ error: g + " isn't an airport we know." }, 400); // not counted, not shown, no wait
        if (d.g.some(x => x.who === id && x.code === g)) return json({ error: "You already tried " + g + "." }, 400);
        me.last = now; d.act = now;
        const a = d.a, b2 = ALL.get(g);
        if (g === a[0]) { const pts = Math.max(1, Math.round(DUEL_PTS * (1 - (now - d.t) / DUEL_RMS))); d.solved[id] = pts; me.total += pts; d.g.push({ who: id, code: g, ok: true }); }
        else { const mi = dist(b2[3], b2[4], a[3], a[4]); d.g.push({ who: id, code: g, ok: false, heat: mi <= 500 ? "hot" : "cold", deg: Math.round(bearing(b2[3], b2[4], a[3], a[4])) % 360, mi: Math.round(mi), lat: b2[3], lon: b2[4] }); } // lat/lon: where the guessed airport is (for the page's mini map), never the answer
      }
      duelTick(d);
      json(duelView(d, id));
    }));
  }
  // Player feedback after a daily or friend game: one JSON object per line in feedback.jsonl (override the path with FEEDBACK_FILE), e.g.
  // {"t":"2026-11-22T10:00:00.000Z","kind":"daily","day":20779,"mode":"hard","rating":"meh","airports":["KABC"]}
  // rating = fun | meh | hard; airports = the ones the player said bothered them (empty for "fun"). Read it straight from the file,
  // or from GET /api/feedback (all lines as a JSON array; only from this computer, never through a tunnel or proxy).
  if (req.method === "POST" && u.pathname === "/api/feedback") {
    if (limited(req, "feedback", 20)) return json({ error: "Slow down a little." }, 429);
    let b = ""; req.on("data", c => (b += c, b.length > 1e3 && req.destroy()));
    return req.on("end", safe(res, () => {
      let p; try { p = JSON.parse(b); } catch { return json({ error: "bad json" }, 400); }
      if (!p || typeof p !== "object") return json({ error: "invalid" }, 400); // a body of "null" would throw below
      if (fs.existsSync(FEEDBACK) && fs.statSync(FEEDBACK).size > 5e6) return json({ error: "invalid" }, 503); // the file stops growing at 5 MB
      const ok = ["daily", "friend"].includes(p.kind) && Number.isInteger(p.day) && p.day >= 0 && p.day < 1e6 && MODES.includes(p.mode) && ["fun", "meh", "hard"].includes(p.rating)
        && Array.isArray(p.airports) && p.airports.length <= PER && p.airports.every(c => ALL.has(c));
      if (!ok) return json({ error: "invalid" }, 400);
      fs.appendFile(FEEDBACK, JSON.stringify({ t: new Date().toISOString(), kind: p.kind, day: p.day, mode: p.mode, rating: p.rating, airports: p.airports }) + "\n", () => {});
      json({ ok: true });
    }));
  }
  if (req.method === "GET" && u.pathname === "/api/feedback") {
    if (!isLocal(req)) return json({ error: "forbidden" }, 403);
    let rows = []; try { rows = fs.readFileSync(FEEDBACK, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch {}
    return json(rows);
  }
  // Share links: the page uploads its result picture (a PNG, 400 KB at most) and gets a short link, /s/<id>. That page carries Open Graph tags, which is what
  // makes Discord, X and others show a card (title, text and the score picture) when the link is pasted. People who open the link are sent to the game.
  // Files live in SHARES_DIR; only the newest 2000 are kept. The title is cleaned, the picture must really be a PNG, and each address gets 10 shares a minute.
  if (req.method === "POST" && u.pathname === "/api/share") {
    if (limited(req, "share", 10)) return json({ error: "Slow down a little." }, 429);
    let b = ""; req.on("data", c => (b += c, b.length > 6e5 && req.destroy()));
    return req.on("end", safe(res, () => {
      let p; try { p = JSON.parse(b); } catch { return json({ error: "bad json" }, 400); }
      if (!p || typeof p !== "object") return json({ error: "invalid" }, 400);
      const png = Buffer.from(String(p?.png || ""), "base64"), score = Math.floor(+p.score), of = Math.floor(+p.of);
      if (png.length < 100 || png.length > 4e5 || png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || !(score >= 0 && of > 0 && score <= of && of <= 99)) return json({ error: "invalid" }, 400);
      const title = [...String(p.title ?? "").replace(NAME_BAD, " ").replace(/\s+/g, " ").trim()].slice(0, 40).join("") || "Game", id = require("crypto").randomBytes(5).toString("hex");
      try {
        fs.mkdirSync(SHARES, { recursive: true });
        fs.writeFileSync(SHARES + "/" + id + ".png", png); fs.writeFileSync(SHARES + "/" + id + ".json", JSON.stringify({ title, score, of }));
        const old = fs.readdirSync(SHARES).filter(f => f.endsWith(".png")).map(f => [f, fs.statSync(SHARES + "/" + f).mtimeMs]).sort((x, y) => y[1] - x[1]).slice(2000);
        for (const [f] of old) { fs.rmSync(SHARES + "/" + f, { force: true }); fs.rmSync(SHARES + "/" + f.replace(".png", ".json"), { force: true }); }
      } catch { return json({ error: "Couldn't save that." }, 500); }
      json({ id });
    }));
  }
  const sh = req.method === "GET" && /^\/s\/([0-9a-f]{10})(\.png)?$/.exec(u.pathname);
  if (sh) {
    if (sh[2]) return serve(res, SHARES + "/" + sh[1] + ".png", "public, max-age=86400");
    let m; try { m = JSON.parse(fs.readFileSync(SHARES + "/" + sh[1] + ".json", "utf8")); } catch { res.writeHead(302, { location: "/" }); return res.end(); }
    const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || "") ? req.headers.host : "localhost", proto = req.headers["x-forwarded-proto"] === "https" || !/^(localhost|127\.)/.test(host) ? "https" : "http", base = proto + "://" + host,
      esc = t => String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";"), ttl = "ICAOdle · " + m.title, desc = "I scored a " + m.score + "/" + m.of + ". Think you can beat it? Try your attempt!";
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
    return res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(ttl)}</title><meta http-equiv="refresh" content="0;url=/">
<meta property="og:type" content="website"><meta property="og:site_name" content="ICAOdle"><meta property="og:title" content="${esc(ttl)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${base}/s/${sh[1]}"><meta property="og:image" content="${base}/s/${sh[1]}.png"><meta property="og:image:width" content="1080"><meta property="og:image:height" content="1080">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(ttl)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${base}/s/${sh[1]}.png">
<meta name="theme-color" content="#ffb81c"></head><body><a href="/">Play ICAOdle</a></body></html>`);
  }
  // "Report incorrect info": players can flag a wrong study note. One JSON object per line in reports.jsonl (REPORTS_FILE), e.g.
  // {"t":"2026-11-23T10:00:00.000Z","kind":"study","code":"KCHS","text":"The ramp is on the west side"}
  // The text is cleaned (no control, invisible or direction-changing characters, no angle brackets, one line, 500 characters), the airport must be a real one,
  // the file stops growing at 5 MB, and each address gets 10 reports a minute. Read it from the file or from GET /api/reports (this computer only).
  if (req.method === "POST" && u.pathname === "/api/report") {
    if (limited(req, "report", 10)) return json({ error: "Slow down a little." }, 429);
    let b = ""; req.on("data", c => (b += c, b.length > 4e3 && req.destroy()));
    return req.on("end", safe(res, () => {
      let p; try { p = JSON.parse(b); } catch { return json({ error: "bad json" }, 400); }
      if (!p || typeof p !== "object") return json({ error: "invalid" }, 400);
      const text = [...String(p.text ?? "").replace(NAME_BAD, " ").replace(/\s+/g, " ").trim()].slice(0, 500).join(""), code = String(p.code || "").toUpperCase();
      if (text.length < 5) return json({ error: "Please write a little more." }, 400);
      if (code && !ALL.has(code)) return json({ error: "invalid" }, 400);
      try { if (fs.statSync(REPORTS).size > 5e6) return json({ error: "Reports are full for now. Thank you!" }, 503); } catch {}
      fs.appendFile(REPORTS, JSON.stringify({ t: new Date().toISOString(), kind: "study", code, text }) + "\n", () => {});
      json({ ok: true });
    }));
  }
  if (req.method === "GET" && u.pathname === "/api/reports") {
    if (!isLocal(req)) return json({ error: "forbidden" }, 403);
    let rows = []; try { rows = fs.readFileSync(REPORTS, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch {}
    return json(rows); // no CORS header: another website's script must not be able to read this
  }
  if (req.method === "POST" && u.pathname === "/api/reset") { // dev only: loopback clients can wipe all score stats
    if (!isLocal(req)) return json({ error: "forbidden" }, 403); // through the tunnel the client looks like loopback too, so the proxy headers must be checked here as well
    db.scores = {}; db.right = {}; save(); return json({ ok: true });
  }
  if (req.method === "POST" && u.pathname === "/api/score") {
    if (limited(req, "score", 30)) return json({ error: "Slow down a little." }, 429);
    let b = ""; req.on("data", c => (b += c, b.length > 1e3 && req.destroy()));
    return req.on("end", safe(res, () => {
      let p; try { p = JSON.parse(b); } catch { return json({ error: "bad json" }, 400); }
      if (!p || typeof p !== "object") return json({ error: "invalid" }, 400);
      const ok = Number.isInteger(p.score) && p.score >= 0 && p.score <= 20 && validId(p.id) && /^(easy|medium|hard)(-city)?$/.test(p.mode) && validDay(p.day) && (p.right === undefined || (Number.isInteger(p.right) && p.right >= 0 && p.right <= PER));
      if (!ok) return json({ error: "invalid" }, 400);
      const k = p.day + ":" + p.mode, d = (db.scores[k] ||= {});
      if (!(p.id in d) && Object.keys(d).length < 50000) { d[p.id] = p.score; if (p.right !== undefined) (db.right[k] ||= {})[p.id] = p.right; save(); } // first submission per player per day+mode wins; at most 50,000 players per day and mode, so the saved file and its rewrite stay small
      json(counts(k));
    }));
  }
  json({ error: "not found" }, 404);
}
// ponytail: JSON file + sync write, one process. Swap for SQLite/Redis if traffic outgrows it. Player id is client-generated, so not cheat-proof; answers are sent to the client.
