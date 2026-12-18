// A section drawn as separate lines (no closed outline): Pick shape takes the region they enclose round the click.
// Synthetic H-shaped wall section (two walls tied by a slab partway up, one wall deeper), a road line across the trough,
// a dashed ground line and a dimension line through it in other pens, and a road line stopping 0.2 pt short of the wall.
import { test } from "node:test"; import assert from "node:assert/strict";
import { buildIndex, regionAt, ringArea, inRing } from "../measure.js";

const pen = (rgb, width, dashed = false) => ({ key: `${rgb}/${width}/${dashed ? "dash" : "solid"}`, rgb, width, dashed });
const A = pen("#000000", 1), G = pen("#808080", 0.5, true), D = pen("#000000", 0.25);
const line = (pts, p) => { const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); return { pts, closed: false, pen: p, painted: "stroke", bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } }; };
const O = [200, 300], T = ([x, y]) => [O[0] + x, O[1] + y];
const L = (a, b, p = A) => line([T(a), T(b)], p);
const paths = [
  L([0, 0], [0, 100]), L([0, 0], [10, 0]), L([0, 100], [10, 100]), L([10, 0], [10, 40]), L([10, 50], [10, 100]),             // left wall
  L([100, -20], [100, 100]), L([90, -20], [100, -20]), L([90, 100], [100, 100]), L([90, -20], [90, 40]), L([90, 50], [90, 100]), // right wall, 20 deeper
  L([10, 50], [90, 50]), L([10, 40], [90, 40]),                                                                                 // slab
  L([10.2, 80], [90, 80]),                                                                                                       // road, 0.2 short of the left wall
  line([T([-30, 60]), T([130, 30])], G),                                                                                         // ground line through it all
  L([0, -30], [100, -30], D), L([0, -33], [0, -27], D), L([100, -33], [100, -27], D),                                            // a dimension below
];
const idx = buildIndex(paths);

test("click in a wall: the whole H-shaped section, walls and slab", () => {
  const r = regionAt(idx, ...T([5, 20])); assert.ok(r, "found");
  assert.ok(Math.abs(r.area - 3000) < 0.01, `area ${r.area}`); assert.equal(r.pen, A.key); assert.equal(r.pts.length, 12, "12 corners, no spikes or mid-points");
  assert.ok(Math.abs(ringArea(r.pts) - 3000) < 0.01); assert.ok(inRing(...T([95, -10]), r.pts), "the deeper wall is in"); assert.ok(!inRing(...T([50, 60]), r.pts), "the fill above the slab is not");
  assert.deepEqual(regionAt(idx, ...T([50, 45])).area.toFixed(3), r.area.toFixed(3), "a click in the slab gives the same region");
});

test("click in the fill between slab and road: that face; above the road the trough is open", () => {
  const f = regionAt(idx, ...T([50, 65])); assert.ok(f); assert.ok(Math.abs(f.area - 2400) < 4, `fill area ${f.area}`);
  assert.equal(regionAt(idx, ...T([50, 90])), null, "open at the top: not enclosed");
  assert.equal(regionAt(idx, ...T([-20, 120])), null, "outside everything");
  assert.equal(regionAt(idx, ...T([50, 65]), { maxArea: 1000 }), null, "bigger than maxArea");
});

test("a closed square drawn as four loose lines, and a line ending inside it", () => {
  const q = [line([[0, 0], [50, 0]], A), line([[50, 0], [50, 50]], A), line([[50, 50], [0, 50]], A), line([[0, 50], [0, 0]], A), line([[25, 0], [25, 20]], A)];
  const r = regionAt(buildIndex(q), 10, 30); assert.ok(r); assert.ok(Math.abs(r.area - 2500) < 1e-6, `area ${r.area}`); assert.equal(r.pts.length, 4, "the stub is not a corner");
});
