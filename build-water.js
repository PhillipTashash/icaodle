// One-off: makes water.json, the land around the US and its large lakes, so the maps can paint water blue. Run `node build-water.js` to rebuild it,
// or `node build-water.js <folder>` to read land-50m.json and lakes.geojson from a folder instead of the network.
// Sources (both Natural Earth, public domain): world-atlas land at 1:50m, and Natural Earth's 1:50m lakes.
const fs = require("fs"), path = require("path"), { simplify, ringOf } = require("./build-simplify");
const LAND = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-50m.json";
const LAKES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson";
const BOX = [-180, -60, 0, 84]; // west, south, east, north: further than the pull-out can ever show

// Cuts a ring down to the box, one side at a time (Sutherland-Hodgman).
function clip(ring) {
  for (const [axis, limit, sign] of [[0, BOX[0], 1], [1, BOX[1], 1], [0, BOX[2], -1], [1, BOX[3], -1]]) {
    const out = [], inside = p => (p[axis] - limit) * sign >= 0;
    ring.forEach((p, i) => {
      const q = ring[(i + ring.length - 1) % ring.length];
      if (inside(p) != inside(q)) { const k = (limit - q[axis]) / (p[axis] - q[axis]); out.push([q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k]); }
      if (inside(p)) out.push(p);
    });
    ring = out;
  }
  return ring;
}

// Clipped, simplified and rounded; rings smaller than minArea (their bounding box, in square degrees) are dropped.
function tidy(rings, minArea) {
  return rings.map(r => clip(r.slice(0, -1))).filter(r => {
    if (r.length < 3) return false;
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) >= minArea;
  }).map(r => { const s = simplify(r); return [...s, s[0]].map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]); }).filter(r => r.length > 3);
}

const rings = g => g.type === "Polygon" ? g.coordinates : g.coordinates.flat();

(async () => {
  const dir = process.argv[2];
  const read = async (url, file) => dir ? JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) : (await fetch(url)).json();
  const topo = await read(LAND, "land-50m.json"), lakes = await read(LAKES, "lakes.geojson");
  const ring = ringOf(topo);
  const land = topo.objects.land.geometries.flatMap(g => (g.type === "Polygon" ? g.arcs : g.arcs.flat()).map(ring));
  const out = { land: tidy(land, 0.05), lakes: tidy(lakes.features.flatMap(f => rings(f.geometry)), 0.1) };
  fs.writeFileSync("water.json", JSON.stringify(out));
  console.log(out.land.length + " land rings, " + out.lakes.length + " lake rings, " + Math.round(fs.statSync("water.json").size / 1024) + " KB");
})();
