// node --test — a guess dot stays put while it is on screen and is held at the edge of the view when it is not.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const line = page.split(/\r?\n/).find((l) => l.startsWith("const floatDot="));
const floatDot = new Function(line + "return floatDot")();

test("a floating guess gets a line toward its place and an arrow toward the airport", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ attrs: {}, on: null, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} } });
  const m = { p: { x: 450, y: 50, ax: 50, ay: 50 }, g: el(), line: el(), arrow: el(), text: el() };
  placeMarks([m], [0, 0, 200, 100], 1);
  assert.equal(m.g.attrs.transform, "translate(168 50) scale(1)");
  assert.equal(m.line.attrs.x2, 32); // reaches the edge, on the guess's side
  assert.equal(m.arrow.attrs.transform, "rotate(-90)"); // points back at the airport
});

test("guess dots float at the edge and snap back", () => {
  assert.deepEqual(floatDot(50, 50, [0, 0, 100, 100], 10, 10), { x: 50, y: 50, off: false });
  assert.deepEqual(floatDot(450, 50, [0, 0, 100, 100], 10, 10), { x: 90, y: 50, off: true });
  assert.deepEqual(floatDot(450, -350, [0, 0, 100, 100], 10, 10), { x: 90, y: 10, off: true });
  assert.deepEqual(floatDot(300, -40, [-500, -500, 500, 500], 10, 10), { x: 300, y: -40, off: false });
});

test("the pull-out after a miss never moves the Google map, so it can't load anything from Google", () => {
  const src = page.slice(page.indexOf("function missTour("), page.indexOf("let dotsOn="));
  assert.ok(src.includes("lookSvg("));
  assert.ok(!/setZoom|setCenter|moveCamera|panTo|fitBounds|setOptions|setMapTypeId|new google/.test(src));
});

test("our map lines up with the satellite map, and the pull-out keeps every guess on it", () => {
  const line = (start) => page.split(/\r?\n/).find((l) => l.startsWith(start));
  const [merc, mercPath, lookBox, outZoom] = new Function(["const merc=", "const WK=", "const mercPath=", "const lookBox=", "const outZoom="].map(line).join("\n") + "\nreturn [merc, mercPath, lookBox, outZoom]")();
  const D = { w: 240, h: 144, lon0: -125, lon1: -66.5, lat0: 24.5, lat1: 49.5 }, air = [43, -88];
  const grid = (air[1] - D.lon0) / (D.lon1 - D.lon0) * D.w + " " + (D.lat1 - air[0]) / (D.lat1 - D.lat0) * D.h;
  const [x, y] = mercPath("M" + grid + "Z", D).slice(1, -1).split(" ").map(Number), v = lookBox(merc(...air), 13, 776, 432);
  assert.ok(Math.abs((x - v[0]) / v[2] * 776 - 388) < 4 && Math.abs((y - v[1]) / v[3] * 432 - 216) < 4); // the airport is dead center, as on Google's
  const pts = [[47.4, -122.3], [25.8, -80.3]], z = outZoom(air, pts, 776, 432, 90), a = merc(...air);
  for (const p of pts) { const m = merc(...p); assert.ok(Math.abs(m[0] - a[0]) * 256 * 2 ** z <= 298 + 1e-6 && Math.abs(m[1] - a[1]) * 256 * 2 ** z <= 126 + 1e-6); }
});

test("the line runs straight back from the arrow, away from the airport", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} } });
  const m = { p: { x: -900, y: 300, ax: 700, ay: 100 }, g: el(), line: el(), arrow: el(), text: el() };
  placeMarks([m], [0, 0, 800, 400], 1);
  const [, x, y] = m.g.attrs.transform.match(/translate\((\S+) (\S+)\)/).map(Number);
  const away = Math.atan2(y - 100, x - 700), line = Math.atan2(m.line.attrs.y2, m.line.attrs.x2);
  const arrow = (parseFloat(m.arrow.attrs.transform.slice(7)) - 90) * Math.PI / 180;
  assert.ok(Math.abs(Math.cos(line - away) - 1) < 1e-9);
  assert.ok(Math.abs(Math.cos(arrow - line) + 1) < 1e-9);
});

test("with the airport off screen, the line still comes in from the guess's side", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} } });
  const m = { p: { x: -90000, y: 1500, ax: 450, ay: 700 }, g: el(), line: el(), arrow: el(), text: el() }; // airport below the view, guess far west
  placeMarks([m], [0, 0, 800, 400], 1);
  assert.ok(Math.abs(parseFloat(m.g.attrs.transform.slice(10)) - 32) < 1e-6, m.g.attrs.transform);
  assert.ok(m.line.attrs.x2 < 0 && Math.abs(m.line.attrs.y2) < 2); // runs out to the left edge
});

test("an arrow the airport has fallen behind becomes a dot on the side, and moves are eased", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ attrs: {}, on: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: null });
  const g = el(); g.classList = { toggle: (c, v) => { g.on[c] = v; } };
  const m = { p: { x: -90000, y: 200, ax: 400, ay: 200 }, g, line: el(), arrow: el(), text: el() };
  const at = () => Math.round(parseFloat(g.attrs.transform.slice(10)) * 1e6) / 1e6;
  placeMarks([m], [0, 0, 800, 400], 1);
  assert.deepEqual([g.on.off, g.on.dot, at()], [true, false, 32]);
  m.p = { ...m.p, ax: -300 }; // panned until the airport is off the guess's side
  assert.equal(placeMarks([m], [0, 0, 800, 400], 1, 0.5), true);
  assert.deepEqual([g.on.off, g.on.dot, at()], [false, true, 23]); // half way from 32 to 14
  for (let i = 0; i < 40; i++) placeMarks([m], [0, 0, 800, 400], 1, 0.5);
  assert.ok(Math.abs(at() - 14) < 1, String(at()));
});

test("name tags never overlap each other, even for guesses that land together", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ setAttribute() {}, classList: { toggle() {} } });
  const mark = (x, y, label) => ({ p: { x, y, ax: 400, ay: 200, label }, g: el(), line: el(), arrow: el(), text: el() });
  for (const pts of [[[-9000, 180], [-9000, 260], [-9000, 200], [-9000, 215]], [[300, 100], [302, 101], [305, 99], [300, 104]]]) {
    const marks = pts.map(([x, y], i) => mark(x, y, ["KLAX 1232 mi", "KSFO", "KSJC 1500 mi", "KOAK"][i]));
    placeMarks(marks, [0, 0, 800, 400], 1.8);
    for (const [i, a] of marks.entries()) {
      assert.ok(a.tag[0] >= -1e-6 && a.tag[2] <= 800 + 1e-6 && a.tag[1] >= -1e-6 && a.tag[3] <= 400 + 1e-6);
      for (const b of marks.slice(i + 1)) assert.ok(a.tag[2] <= b.tag[0] || b.tag[2] <= a.tag[0] || a.tag[3] <= b.tag[1] || b.tag[3] <= a.tag[1], a.p.label + " over " + b.p.label);
    }
  }
});

test("crowded guesses keep their map order: the northern one stays on top", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const placeMarks = new Function(src + "return placeMarks")();
  const el = () => ({ setAttribute() {}, classList: { toggle() {} } });
  const mark = (x, y, label, ay) => ({ p: { x, y, ax: 400, ay, label }, g: el(), line: el(), arrow: el(), text: el() });
  for (const ay of [60, 200, 340]) for (const flip of [false, true]) for (const x of [-9000, 9800]) {
    const sfo = mark(x, ay - 150, "KSFO", ay), lax = mark(x, ay + 150, "KLAX 1232 mi", ay);
    placeMarks(flip ? [lax, sfo] : [sfo, lax], [0, 0, 800, 400], 1.8);
    assert.ok(sfo.was.y < lax.was.y, "arrows " + [ay, flip, x]);
    assert.ok(sfo.tag[1] < lax.tag[1], "tags " + [ay, flip, x]);
  }
});

test("SFO sits above LAX on the side of the map wherever the view is around an airport to the east", () => {
  const src = page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map"));
  const [placeMarks, merc] = new Function(src + page.split(/\r?\n/).find((l) => l.startsWith("const merc=")) + "return [placeMarks, merc]")();
  const el = () => ({ setAttribute() {}, classList: { toggle() {} } });
  const air = merc(39.998, -82.892), scale = 256 * 2 ** 15;
  for (const ax of [-300, 20, 400, 780, 1100]) for (const ay of [-200, 30, 200, 380, 600]) for (const flip of [false, true]) {
    const at = (lat, lon, label) => { const m = merc(lat, lon); return { p: { x: ax + (m[0] - air[0]) * scale, y: ay + (m[1] - air[1]) * scale, ax, ay, label }, g: el(), line: el(), arrow: el(), text: el() }; };
    const sfo = at(37.619, -122.375, "KSFO"), lax = at(33.942, -118.408, "KLAX");
    placeMarks(flip ? [lax, sfo] : [sfo, lax], [0, 0, 776, 432], 1.8);
    assert.ok(sfo.was.y <= lax.was.y, [ax, ay, flip, sfo.was.y, lax.was.y].join(" "));
  }
});

test("letters typed anywhere are for the code box; shortcuts and other fields keep theirs", () => {
  const forCodeBox = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const forCodeBox=")) + "return forCodeBox")();
  const body = { closest: () => null }, field = { closest: () => ({}) };
  assert.equal(forCodeBox({ key: "k", target: body }), true);
  for (const e of [{ key: "c", ctrlKey: true, target: body }, { key: "Enter", target: body }, { key: " ", target: body }, { key: "k", target: field }, { key: "k", defaultPrevented: true, target: body }]) assert.equal(forCodeBox(e), false);
});

test("only misses beyond 100 miles of the airport take the pull-out to our own map", () => {
  const line = (start) => page.split(/\r?\n/).find((l) => l.startsWith(start));
  const worthALook = new Function(["const miles=", "const CLOSE_MI=", "const worthALook="].map(line).join("\n") + "\nreturn worthALook")();
  const lax = [33.942, -118.408], ont = [34.056, -117.601], sfo = [37.619, -122.375];
  assert.equal(worthALook(lax, []), false);
  assert.equal(worthALook(lax, [ont]), false);
  assert.equal(worthALook(lax, [ont, sfo]), true);
});

test("the water file covers the coasts and the Great Lakes", () => {
  const w = JSON.parse(readFileSync(new URL("../water.json", import.meta.url), "utf8"));
  const inside = (rings, lon, lat) => rings.reduce((n, r) => n + r.reduce((c, [x, y], i) => { const [a, b] = r[(i || r.length) - 1]; return (y > lat) != (b > lat) && lon < (a - x) * (lat - y) / (b - y) + x ? c + 1 : c; }, 0), 0) % 2 == 1;
  assert.ok(inside(w.land, -98, 39) && inside(w.land, -106, 55) && inside(w.land, -102, 23)); // Kansas, Canada, Mexico are land
  assert.ok(!inside(w.land, -70, 35) && !inside(w.land, -90, 25) && !inside(w.land, -130, 40)); // Atlantic, Gulf, Pacific are not
  assert.ok(inside(w.lakes, -87, 44) && !inside(w.lakes, -98, 39)); // Lake Michigan
});

test("a streak is airports solved in a row, on whichever guess", () => {
  const line = (start) => page.split(/\r?\n/).find((l) => l.startsWith(start));
  const [runAt, bestRun] = new Function("S", "const TRIES=4;" + line("const runAt=") + "\n" + line("const bestRun=") + "\nreturn [runAt, bestRun]")({ scores: [4, 1, 2, 0, 3] });
  assert.deepEqual([runAt(2), runAt(3), runAt(4), bestRun()], [3, 0, 1, 3]);
});

test("a state outline converts back to latitude and longitude", () => {
  const stateRings = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const stateRings=")) + "return stateRings")();
  const D = { w: 240, h: 144, lon0: -125, lon1: -66.5, lat0: 24.5, lat1: 49.5, states: { XX: "M0 0L240 0L240 144ZM120 72L121 72L121 73Z" } };
  const rings = stateRings("XX", D);
  assert.equal(rings.length, 2);
  assert.deepEqual(rings[0][2], { lat: 24.5, lng: -66.5 });
  assert.deepEqual(stateRings("AK", D), []);
});

test("later clues: the city after the 2nd miss, the airport name after the 3rd", () => {
  const clueLines = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const clueLines=")) + "return clueLines")();
  const t = ["KLGB", "Long Beach", "CA", 0, 0, 14, "Long Beach Airport"];
  assert.deepEqual([0, 1, 2, 3].map((f) => clueLines(t, f)), [[], [], ["Long Beach, CA"], ["Long Beach, CA", "Long Beach Airport"]]);
  assert.deepEqual(clueLines(t, 1, "California"), ["California"]); // asked for with the Clue button
  assert.deepEqual(clueLines(t, 2, "California"), ["Long Beach, CA"]);
});

test("a miss never steps the map out; it only unlocks zooming out by hand", () => {
  const line = page.split(/\r?\n/).find((l) => l.startsWith("const roundMap="));
  const roundMap = new Function("setMap", line + "return roundMap")((t, zoom, min) => [zoom, min]);
  assert.deepEqual([0, 1, 2].map((f) => roundMap([0, 0, 0, 0, 0, 14], f)), [[14, 13], [14, 10], [14, 10]]);
});

test("the answer box comes back from the final guess without an old shake", () => {
  const line = page.split(/\r?\n/).find((l) => l.startsWith("const hideCH="));
  const removed = [], el = { classList: { remove: (c) => removed.push(c) } };
  new Function("$", "CH", line + "\nhideCH()")(() => el, {});
  assert.deepEqual(removed, ["bad"]);
});

test("the airport dot fades in as the view pulls out", () => {
  const hereFade = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const hereFade=")) + "return hereFade")();
  assert.deepEqual([14, 13.25, 12.5, 5].map((z) => hereFade(14, z)), [0, 0.5, 1, 1]);
});

test("an airport already guessed this round is recognised", () => {
  const saidBefore = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const saidBefore=")) + "return saidBefore")();
  const g = ["KSEA cold\u219190 2400 mi", "skip", "KBOS"];
  assert.deepEqual(["KSEA", "KBOS", "KSE", "KJFK"].map((c) => saidBefore(g, c)), [true, true, false, false]);
  assert.equal(saidBefore(undefined, "KSEA"), false);
});


test("flying back, the satellite patch is feathered, and solid by full size", () => {
  const backMask = new Function(page.split(/\r?\n/).find((l) => l.startsWith("const backMask=")) + "return backMask")();
  const stops = (s) => backMask(s).match(/#000 ([\d.]+)%,transparent ([\d.]+)%/).slice(1).map(Number);
  assert.ok(stops(1)[0] >= 142, backMask(1)); // a corner is 141% of the way out
  const [solid, gone] = stops(0.25);
  assert.ok(solid < 70 && gone > solid && gone < 142, backMask(0.25));
});

test("a name tag never covers its own arrow", () => {
  const placeMarks = new Function(page.slice(page.indexOf("const floatDot="), page.indexOf("// The same guesses on the satellite map")) + "return placeMarks")();
  const el = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} } });
  for (const [x, y] of [[100, 100], [400, 100], [700, 100], [100, 200], [700, 200], [100, 330], [400, 330], [700, 330], [400, 30], [400, 385], [20, 200], [785, 200], [-500, 200], [900, 900]]) {
    const m = { p: { x, y, ax: 400, ay: 200, label: "KSEA 679 mi" }, g: el(), line: el(), arrow: el(), text: el() };
    placeMarks([m], [0, 0, 800, 400], 1.8);
    const [, gx, gy] = m.g.attrs.transform.match(/translate\((\S+) (\S+)\)/).map(Number), turn = +m.arrow.attrs.transform.match(/-?[\d.]+(e-?\d+)?/)[0] * Math.PI / 180;
    for (const f of [6, 10, 14, 17]) { const px = gx + Math.sin(turn) * f * 1.8, py = gy - Math.cos(turn) * f * 1.8, [x0, y0, x1, y1] = m.tag; assert.ok(!(px > x0 && px < x1 && py > y0 && py < y1), `tag on arrow at ${x},${y}`); }
  }
});

test("the latest miss decides which map the pull-out uses", () => {
  const src = page.slice(page.indexOf("function missTour("), page.indexOf("let dotsOn="));
  assert.ok(src.includes("near(pts.at(-1)))return closeLook(t,pts.filter(near))"));
});

test("the arrows wait for the pull-out to finish, and stay for the way back", () => {
  const src = page.slice(page.indexOf("function lookRun("), page.indexOf("// A state's outline"));
  let next, held;
  const run = new Function("matchMedia", "requestAnimationFrame", "cancelAnimationFrame", "endTour", "let arrowsHeld=true;" + src + "return frame=>lookRun((k,back)=>frame(arrowsHeld))")(() => ({ matches: false }), (f) => (next = f), () => {}, () => {});
  run((h) => (held = h));
  const at = (ms) => (next(ms), held);
  assert.deepEqual([0, 800, 1599, 1600, 3000, 4500].map(at), [true, true, true, false, false, false]);
});
