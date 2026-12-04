// node --test — no box on the page may invite browser autofill, and every textbox tells password managers to leave it alone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("textboxes and dropdowns switch off autofill and password managers", () => {
  const boxes = [...page.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((m) => m[0]).filter((t) => !/type="(?:file|range)"/.test(t));
  assert.ok(boxes.length > 10, "found the page's boxes");
  for (const tag of boxes) {
    assert.deepEqual(tag.match(/autocomplete="[^"]*"/g), ['autocomplete="off"'], tag);
    if (tag.startsWith("<select")) continue;
    for (const a of ['type="text"', "data-1p-ignore", 'data-lpignore="true"', "data-bwignore", 'data-protonpass-ignore="true"', 'data-form-type="other"']) assert.ok(tag.includes(a), a + " missing: " + tag);
  }
});
