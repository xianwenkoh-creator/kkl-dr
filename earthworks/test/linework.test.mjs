// Line work as CAD prints it (found testing on real drainage plans): thick polylines come out as filled triangle strips,
// dashed lines as separate dashes, gradients are written like scales, and legends repeat every line type. Synthetic sheets only.
import { test } from "node:test"; import assert from "node:assert/strict";
import { buildIndex, lineWork, runFrom, findItems, scalesOnSheet, paperSize, textCentre, polylineLength, ringArea, stripOf } from "../measure.js";
import { SECTION_TYPES, runRows } from "../sections.js";
import { rowQty } from "../measure.js";
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const pen = (rgb, w = 0) => ({ key: `${rgb}/${w}/solid`, rgb, width: w, dashed: false });
function path(pts, closed, painted, p) {
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
  return { pts, closed, area: closed ? ringArea(pts) : 0, length: polylineLength(pts, closed), bbox: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, pen: p, painted };
}
/** A thick polyline the way Civil 3D prints it: two filled triangles per stretch between the offset lines (mitred corners). */
function strip(L, R, p, out) { for (let i = 0; i + 1 < L.length; i++) { out.push(path([L[i], R[i], L[i + 1]], true, "fill", p)); out.push(path([R[i], R[i + 1], L[i + 1]], true, "fill", p)); } }
const lerp = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
/** Dashes along a straight line, dash d and gap g, clipped at the end; as filled quads (two triangles) or stroked segments. */
function dashes(a, b, d, g, p, out, as = "quads", w = 0.5) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy * w / 2, ny = ux * w / 2; let drawn = 0;
  for (let s = 0; s < L; s += d + g) { const e = Math.min(L, s + d), p0 = [a[0] + ux * s, a[1] + uy * s], p1 = [a[0] + ux * e, a[1] + uy * e]; drawn += e - s;
    if (as === "lines") out.push(path([p0, p1], false, "stroke", p));
    else { const q = [[p0[0] + nx, p0[1] + ny], [p1[0] + nx, p1[1] + ny], [p1[0] - nx, p1[1] - ny], [p0[0] - nx, p0[1] - ny]]; out.push(path([q[0], q[3], q[1]], true, "fill", p)); out.push(path([q[3], q[2], q[1]], true, "fill", p)); } }
  return drawn;
}

test("a thick polyline printed as filled triangles reads as one line along its middle, not as outlines", () => {
  const slot = pen("#8000ff"), paths = [];
  // centre line (100,100) -> (300,100) -> (300,250), 2 pt wide, cut into short stretches the way the exporter does
  const L = [...lerp([100, 101], [299, 101], 5), ...lerp([299, 101], [299, 250], 4).slice(1)], R = [...lerp([100, 99], [301, 99], 5), ...lerp([301, 99], [301, 250], 4).slice(1)];
  strip(L, R, slot, paths); const idx = buildIndex(paths), lw = lineWork(idx), e = lw.pens.get(slot.key);
  close(e.length, 350, 2, "strip length = centre line 200 + 150"); assert.equal(e.pieces, 1, "one piece"); close(lw.pieces[0].width, 2, 0.05, "strip width");
  const f = findItems(idx, []); assert.equal(f.shapes.length, 0, "the strip's triangles are not repeated outlines"); close(f.lines[0].length, 350, 2, "found as a line type");
  const r = runFrom(idx, 3); close(r.length, 350, 2, "one click takes the whole strip"); assert.equal(r.paths.length, paths.length);
});

test("a dashed line printed as separate dashes: the length includes the gaps; one click follows it across them", () => {
  const green = pen("#00a000"), red = pen("#ff0000", 0.36), paths = [];
  const drawnQ = dashes([100, 300], [400, 300], 6, 3, green, paths, "quads"); // filled quads, 300 pt long
  const drawnL = dashes([100, 340], [100, 540], 5, 2.5, red, paths, "lines"); // stroked dashes, 200 pt long
  const idx = buildIndex(paths), lw = lineWork(idx), g = lw.pens.get(green.key), r = lw.pens.get(red.key);
  close(g.drawn, drawnQ, 0.01, "inked length"); close(g.length, 300, 0.01, "with the gaps"); close(g.gaps, 300 - drawnQ, 0.01, "gaps");
  close(r.length, 200, 0.01, "stroked dashes joined"); assert.equal(r.chains, 1);
  const mid = paths.findIndex(p => p.pen === green && p.bbox.x0 > 240); const t = runFrom(idx, mid); close(t.length, 300, 0.01, "trace across the gaps"); close(t.gaps, 300 - drawnQ, 0.01, "gaps on the trace");
  const f = findItems(idx, []); close(f.lines.find(l => l.pen.key === green.key).length, 300, 0.01, "found length includes gaps");
});

test("a branch joining at the tip stops the trace; a line merely passing near it does not", () => {
  const p = pen("#0000ff", 0.36), mk = branch => { const paths = []; dashes([0, 0], [100, 0], 4, 2, p, paths, "lines"); dashes([100, 0], [200, 0], 4, 2, p, paths, "lines"); paths.push(path(branch, false, "stroke", p)); return buildIndex(paths); };
  const at = mk([[100, 0], [100, 60]]); close(runFrom(at, 0).length, 100, 1e-9, "stops at the junction"); assert.ok(lineWork(at).pens.get(p.key).length >= 260 - 1e-9, "totals still count every piece");
  close(runFrom(mk([[102, 1], [102, 60]]), 0).length, 200, 1e-9, "passes a line that starts beside it");
});

test("legend samples (the same straight sample for several line types, in a column) are left out of the totals", () => {
  const pens = ["#ff0000", "#00b800", "#8000ff"].map(c => pen(c)), paths = [];
  pens.forEach((p, i) => { paths.push(path([[500, 500 + 20 * i], [560, 500 + 20 * i]], false, "stroke", p)); paths.push(path([[50, 50 + 30 * i], [50 + 100 * (i + 1), 50 + 30 * i]], false, "stroke", p)); });
  const lw = lineWork(buildIndex(paths)); pens.forEach((p, i) => { const e = lw.pens.get(p.key); close(e.legend, 60, 1e-9, p.rgb + " legend"); close(e.length, 100 * (i + 1), 1e-9, p.rgb + " plan"); });
  // two line types alone, the same length side by side, are drawing, not a legend
  const two = pens.slice(0, 2).map((p, i) => path([[500, 500 + 20 * i], [560, 500 + 20 * i]], false, "stroke", p)); const l2 = lineWork(buildIndex(two));
  for (const p of pens.slice(0, 2)) close(l2.pens.get(p.key).length, 60, 1e-9, "kept");
});

test("scales: gradients written as 1:n are not the scale; the one beside 'Scale' is, with its sheet size", () => {
  const T = (str, x, y, size = 2.5) => ({ str, x, y, width: str.length * size * 0.6, height: size, size, angle: 0 });
  const plan = [T("GR 1:250", 100, 100), T("GR 1:250", 140, 300), T("600 WIDE DRAIN-1:300", 200, 200), T("G=1:400", 260, 120), T("1:350", 300, 300), T("@ 1:200", 320, 90), T("FALL 1:100", 10, 10), T("Scale:", 1500, 60), T("1:750", 1515, 52, 4), T("A1", 1560, 52)];
  const sc = scalesOnSheet(plan); assert.equal(sc.best, 750); assert.ok(sc.labelled); assert.deepEqual(sc.distinct, [750]); assert.equal(sc.paper, "A1"); assert.equal(sc.gradients.length, 7);
  const vp = scalesOnSheet([T("SECTION A-A SCALE 1:20", 50, 50), T("SITE PLAN SCALE 1:200 @ A1", 400, 40)]); assert.equal(vp.best, 200, "the plan, written with the sheet size"); assert.equal(vp.paper, "A1");
  assert.equal(scalesOnSheet([T("1:100", 0, 0), T("1:100", 50, 0), T("1:50", 90, 0)]).best, 100, "most often, when nothing says scale");
  assert.equal(scalesOnSheet([T("1:100", 0, 0), T("1:50", 90, 0)]).best, null, "no clear winner: the QS picks");
  assert.equal(scalesOnSheet([T("SIDE SLOPE 1:2", 0, 0), T("1:1.5", 9, 9)]).all.length, 0, "slopes are not scales");
  assert.equal(paperSize(2384, 1684), "A1"); assert.equal(paperSize(842, 1191), "A3"); assert.equal(paperSize(1000, 700), null);
});

test("text centre: the angle from the PDF is in degrees", () => {
  const c = textCentre({ x: 100, y: 100, width: 40, height: 10, angle: 90 }); close(c[0], 95, 1e-9, "x"); close(c[1], 120, 1e-9, "y");
  const d = textCentre({ x: 0, y: 0, width: 20, height: 4, angle: 0 }); close(d[0], 10, 1e-9, "x0"); close(d[1], 2, 1e-9, "y0");
});

test("box culvert to the standard detail: haunches, hardcore, benching and invert channel, each left out at 0", () => {
  const base = SECTION_TYPES.find(t => t.id === "culvert"), set = v => ({ ...base, params: base.params.map(p => ({ ...p, v: p.k in v ? v[p.k] : p.v })) });
  const run = { id: 1, ref: "C1", stretches: [{ len: 40, h1: 2, h2: 2 }] }, qty = (rows, item) => rows.filter(r => r.item === item).reduce((a, r) => a + rowQty(r), 0);
  const a = runRows(set({ B: 3.2, t: 0.4, ts: 0.4, tb: 0.6, hh: 0.25, nh: 4, hc: 0.15, bt: 0.3, ch: 1 }), run).rows;
  close(qty(a, "Concrete to culvert haunches"), 40 * 4 * 0.25 * 0.25 / 2, 1e-6, "haunches"); close(qty(a, "Hardcore under culvert"), 40 * 4.0 * 0.15, 1e-6, "hardcore");
  close(qty(a, "Mass concrete benching to culvert invert"), 40 * 3.2 * 0.3, 1e-6, "benching"); close(qty(a, "Invert channel to culvert"), 40, 1e-9, "channel");
  close(qty(a, "Formwork to culvert walls (both faces)"), 40 * (4 * 2 - 4 * 0.25), 1e-6, "walls less the haunch legs"); close(qty(a, "Formwork to soffit of top slab"), 40 * (3.2 - 2 * 0.25), 1e-6, "soffit between haunches");
  close(qty(a, "Formwork to culvert haunches"), 40 * 4 * 0.25 * Math.SQRT2, 1e-3, "sloping haunch faces");
  const b = runRows(set({ hh: 0, hc: 0, bt: 0, ch: 0 }), run).rows, items = new Set(b.map(r => r.item));
  for (const gone of ["Concrete to culvert haunches", "Formwork to culvert haunches", "Hardcore under culvert", "Mass concrete benching to culvert invert", "Invert channel to culvert"]) assert.ok(!items.has(gone), gone + " left out");
  close(qty(b, "Formwork to soffit of top slab"), 40 * 1.5, 1e-9, "full soffit with no haunches");
});

// A wall drawn on plan as its outline (found on a retaining-wall layout): one closed outline, kinked, with ends that need not be square.
const Lwall = [[0, -2], [102, -2], [102, 60], [98, 60], [98, 2], [0, 2]];           // centre line (0,0) -> (100,0) -> (100,60), 4 wide
test("a long thin outline reads as a strip: centre line between the middles of its ends, width = area / length", () => {
  const s = stripOf(Lwall); close(s.L, 160, 1e-9, "centre line 100 + 60"); close(s.W, 4, 1e-9, "width"); assert.deepEqual(s.sides.slice().sort((a, b) => a - b), [156, 164]);
  const ends = [s.line[0], s.line[s.line.length - 1]].sort((a, b) => a[0] - b[0]); assert.deepEqual(ends, [[0, 0], [100, 60]]);
  const skew = stripOf([[3, -2], [102, -2], [102, 60], [98, 60], [98, 2], [-3, 2]]); close(skew.L, 160, 1e-9, "skewed end: to the middle of the end"); close(skew.W, 4, 1e-9, "skewed width");
  const notch = stripOf([[3, -2], [40, -2], [40, -1], [44, -1], [44, -2], [102, -2], [102, 60], [98, 60], [98, 2], [-3, 2]]); close(notch.L, 161, 1e-9, "a notch in one face is not an end");
  const U = stripOf([[0, 30], [0, 0], [100, 0], [100, 30], [97, 30], [97, 3], [3, 3], [3, 30]]); close(U.L, 154, 1e-9, "U: 28.5 + 97 + 28.5");
  const late = stripOf([[50, -2], [102, -2], [102, 60], [98, 60], [98, 2], [0, 2], [0, -2]]); close(late.L, 160, 1e-9, "outline starting mid-side");
  close(stripOf([[0, 0], [50, 0], [50, 5], [0, 5]]).L, 50, 1e-9, "rectangle"); assert.equal(stripOf([[0, 0], [10, 0], [10, 10], [0, 10]]), null, "a square is not a strip");
  assert.equal(stripOf(Lwall, { maxW: 3 }), null, "wider than maxW");
});

test("Pick run on a wall drawn as its outline takes the centre line, not the perimeter; outlines end to end join; one drawn twice counts once", () => {
  const wall = pen("#000000", 1), paths = [path(Lwall, true, "stroke", wall)], s = 1.5;  // 4 pt wide: thin enough for the line work
  paths.push(path([[102, 60], [102, 90], [98, 90], [98, 60]], true, "stroke", wall));                  // the next length of wall, sharing the end
  paths.push(path(Lwall.map(q => q.slice()), true, "stroke", wall));                                     // the first outline drawn again
  const idx = buildIndex(paths), r = runFrom(idx, 0); close(r.length, 190, 1e-6, "160 + 30 along the centre line"); assert.equal(r.outlines, 2); assert.equal(r.strip, null);
  const e = lineWork(idx).pens.get(wall.key); close(e.length, 190, 1e-6, "pen total counts the duplicate once"); assert.equal(e.pieces, 2);
  const one = runFrom(buildIndex([path(Lwall, true, "stroke", wall)]), 0); close(one.length, 160, 1e-9, "one outline"); close(one.strip.W, 4, 1e-9, "its width"); close(polylineLength(Lwall, true), 328, 1e-9, "(its perimeter)");
  const wide = Lwall.map(([x, y]) => [x * s * 4, y * s * 4]), w2 = runFrom(buildIndex([path(wide, true, "stroke", wall)]), 0);   // 24 pt wide: not line work, still a strip when picked
  close(w2.length, 160 * 6, 1e-6, "wide outline picked: centre line"); assert.equal(w2.outlines, 1);
});
