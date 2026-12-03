// One-off: makes county-shapes.json, the counties of each lower-48 state (plus DC), for the clue map. Run `node build-counties.js` to rebuild it, or
// `node build-counties.js counties-10m.json` to use a copy you already have. Source: us-atlas (US Census Bureau cartographic boundaries, public domain).
const fs = require("fs");
const FIPS = { "01": "AL", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY" };

(async () => {
  const src = process.argv[2];
  const topo = src ? JSON.parse(fs.readFileSync(src, "utf8")) : await (await fetch("https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/counties-10m.json")).json();
  const t = topo.transform, arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * t.scale[0] + t.translate[0], (y += dy) * t.scale[1] + t.translate[1]]); });
  // A ring is a cycle of (possibly reversed, ~i) arc indices that share endpoints.
  const ring = idxs => { const pts = []; for (const i of idxs) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts.push(...(pts.length ? a.slice(1) : a)); } return pts.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]); };
  const out = {};
  for (const g of topo.objects.counties.geometries) {
    const code = FIPS[g.id.slice(0, 2)]; if (!code || !g.arcs) continue; // Alaska, Hawaii and the territories are left out
    const rings = g.type === "MultiPolygon" ? g.arcs.flatMap(poly => poly.map(ring)) : g.arcs.map(ring);
    (out[code] ||= []).push([g.properties.name, rings]);
  }
  fs.writeFileSync("county-shapes.json", JSON.stringify(out));
  console.log(Object.keys(out).length + " states, " + Object.values(out).reduce((s, c) => s + c.length, 0) + " counties, " + Math.round(fs.statSync("county-shapes.json").size / 1024) + " KB");
})();
