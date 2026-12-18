// Laying a design sheet over the survey: level-matched alignment, two-point alignment, the sample sheets.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { alignByLevels, similarityFromPoints, applySimilarity, invertSimilarity, parseSpotLevels, clusterMarkers, associateMarkers } from "../engine.js";

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// A survey of n levels on a jittered grid over a gently sloping site, values to 2 decimals.
function survey(n, r, { x0 = 100, y0 = 100, step = 24, lo = 15, slope = 0.004 } = {}) {
  const out = [], side = Math.ceil(Math.sqrt(n));
  for (let k = 0; k < n; k++) { const px = x0 + (k % side) * step + (r() - 0.5) * 10, py = y0 + Math.floor(k / side) * step + (r() - 0.5) * 10; out.push({ value: Math.round((lo + slope * px + 0.002 * py + r() * 0.3) * 100) / 100, decimals: 2, px, py }); }
  return out;
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("a plan drawn over the survey at another scale, turned and shifted, is laid back on it", () => {
  const r = rng(11); const base = survey(400, r);
  const truth = { m: [0.6 * Math.cos(100.3 * Math.PI / 180), 0.6 * Math.sin(100.3 * Math.PI / 180)], t: [1806.6, 360.5] };   // base = m·plan + t
  const inv = invertSimilarity(truth);
  const plan = [];
  base.forEach((l, i) => { if (i % 10 < 6) { const q = applySimilarity(inv, l.px, l.py); plan.push({ value: l.value, decimals: 2, px: q.x + (r() - 0.5) * 0.6, py: q.y + (r() - 0.5) * 0.6 }); } });   // 60% of the survey as an xref
  for (let k = 0; k < 150; k++) plan.push({ value: Math.round((14 + r() * 4) * 100) / 100, decimals: 2, px: r() * 2000, py: r() * 1400 });                  // the plan's own levels
  const a = alignByLevels(base, plan);
  assert.ok(a.ok, a.reason); close(a.scale, 0.6, 0.002, "scale"); close(a.rotationDeg, 100.3, 0.1, "turn");
  assert.ok(a.matches >= 230 && a.matches <= 245, "matches " + a.matches); assert.ok(a.rmsPt < 0.6, "rms " + a.rmsPt);
  const p = applySimilarity(a, 500, 300), q = applySimilarity(truth, 500, 300); close(Math.hypot(p.x - q.x, p.y - q.y), 0, 0.5, "a far point lands");
});

test("a flat site with few distinct values still aligns, and an unrelated flat site is refused", () => {
  const r = rng(5); const flat = { lo: 16.4, slope: 0, step: 22 };
  const base = survey(500, r, flat); const shift = { m: [1, 0], t: [-37.5, 52.25] };
  const plan = base.filter((_, i) => i % 3).map(l => { const q = applySimilarity(invertSimilarity(shift), l.px, l.py); return { ...l, px: q.x, py: q.y }; });
  const a = alignByLevels(base, plan); assert.ok(a.ok, a.reason); close(a.t[0], -37.5, 0.2, "shift x"); close(a.t[1], 52.25, 0.2, "shift y"); close(a.scale, 1, 0.001, "scale");
  const other = survey(500, rng(99), flat);                                                         // same kind of site, different ground
  const b = alignByLevels(base, other); assert.equal(b.ok, false, "unrelated sheets must not be laid over each other (" + b.matches + ")");
});

test("too few levels in common: a clear reason, no transform", () => {
  const base = survey(50, rng(3)); const plan = base.slice(0, 5).map(l => ({ ...l }));
  const a = alignByLevels(base, plan); assert.equal(a.ok, false); assert.match(a.reason, /only 5 levels on this sheet share a value with the base/);
  assert.match(alignByLevels(base, [{ value: 99.99, decimals: 2, px: 0, py: 0 }]).reason, /no level on this sheet shares a value/);
});

test("two points clicked on each sheet give the same similarity, and it inverts", () => {
  const s = similarityFromPoints({ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 500, y: 400 }, { x: 500, y: 520 });
  assert.ok(s.ok); close(s.scale, 1.2, 1e-9, "scale"); close(s.rotationDeg, 90, 1e-9, "turn");
  const p = applySimilarity(s, 110, 20); close(p.x, 500, 1e-9, "x"); close(p.y, 520, 1e-9, "y");
  const back = applySimilarity(invertSimilarity(s), 500, 520); close(back.x, 110, 1e-9, "inverse x"); close(back.y, 20, 1e-9, "inverse y");
  assert.equal(similarityFromPoints({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 5, y: 5 }).ok, false);
});

test("sample sheets: the design plan (1:600, turned 12°, survey as xref) is laid on the 1:500 topo", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs"); const { pageGeometry, pageTextItems } = await import("../pdfgeom.js");
  const read = async f => { const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(new URL("../" + f, import.meta.url))), verbosity: 0 }).promise; const page = await doc.getPage(1);
    const geom = await pageGeometry(page, pdfjs.OPS); const items = await pageTextItems(page, geom); return associateMarkers(parseSpotLevels(items, { min: -50, max: 200 }), clusterMarkers(geom.markers)); };
  const truth = JSON.parse(fs.readFileSync(new URL("../sample_topo.truth.json", import.meta.url))).design_to_topo;
  const a = alignByLevels(await read("sample_topo.pdf"), await read("sample_design.pdf"));
  assert.ok(a.ok, a.reason); close(a.scale, Math.hypot(...truth.m), 0.002, "scale 600/500"); close(a.rotationDeg, Math.atan2(truth.m[1], truth.m[0]) * 180 / Math.PI, 0.1, "turn");
  assert.ok(a.matches >= truth.xref_levels * 0.9, `matches ${a.matches} of ${truth.xref_levels}`);
  for (const [x, y] of [[300, 300], [700, 500]]) { const p = applySimilarity(a, x, y), q = applySimilarity(truth, x, y); close(Math.hypot(p.x - q.x, p.y - q.y), 0, 1, "design point " + x + "," + y); }
});
