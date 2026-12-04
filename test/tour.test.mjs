// node --test — every control the first-open tutorials point at has to exist on the page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("tutorial steps point at real controls", () => {
  const tours = page.slice(page.indexOf("const TOURS={"), page.indexOf("function tour("));
  const ids = [...tours.matchAll(/\["#(\w+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 12);
  for (const id of ids) assert.ok(page.includes(`id="${id}"`), id);
});

test("sample game steps point at real controls", () => {
  const steps = page.slice(page.indexOf("const SAMPLE=["), page.indexOf("function sampleGuide("));
  const ids = [...steps.matchAll(/at:"#(\w+)/g)].map((m) => m[1]);
  assert.equal(ids.length, 4);
  for (const id of ids) assert.ok(page.includes(`id="${id}"`), id);
});

test("sample game reads the first miss back from the guess list", () => {
  const src = page.slice(page.indexOf("const firstMiss="), page.indexOf("const SAMPLE=["));
  const firstMiss = new Function("S", src + "return firstMiss")({ guesses: ["KATL cold↑332"] });
  assert.deepEqual(firstMiss(), { code: "KATL", heat: "cold", deg: 332 });
});

test("tutorial chips draw the key, the code and the direction", () => {
  const src = page.slice(page.indexOf("function rich("), page.indexOf("const SAMPLE=["));
  const document = { createElement: () => ({ style: {}, kids: [], setAttribute() {}, append(...k) { this.kids.push(...k); }, set textContent(v) { this.kids = [v]; }, get textContent() { return this.kids.map((k) => k.textContent ?? k).join(""); } }) };
  const rich = new Function("document", "COMPASS", src + "return rich")(document, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
  const out = rich("Go {dir:270} of {code:KATL}, press {key:Enter}, {hot}");
  assert.deepEqual(out.filter((p) => typeof p != "string").map((p) => [p.className, p.textContent]), [["ref dir", "↑W"], ["ref code", "KATL"], ["ref key", "⏎ Enter"], ["ref hot", "hot"]]);
});
