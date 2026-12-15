import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTextItems, pageGeometry } from "../pdfgeom.js";
import { buildIndex, snap, shapeAt, pathNear, runFrom, similarShapes, orientedSize, rowQty, rowFormula, abstract, parseSizeText, scalesOnSheet } from "../measure.js";
const here = path.dirname(fileURLToPath(import.meta.url)); const dir = path.join(here, "..");
const truth = JSON.parse(fs.readFileSync(path.join(dir, "sample_takeoff.truth.json"), "utf8")); const T = truth.items, P = truth.points, k = truth.pt_to_m;
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, "sample_takeoff.pdf"))), standardFontDataUrl: path.join(dir, "node_modules/pdfjs-dist/standard_fonts/") }).promise;
const page = await doc.getPage(1); const items = await pageTextItems(page); const geom = await pageGeometry(page, pdfjs.OPS); const idx = buildIndex(geom.paths);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("click inside a shape takes its outline: basement and pavement areas, perimeter", () => {
  const b = shapeAt(idx, ...P.basement_inside, { minArea: 5000 }); assert.ok(b >= 0); close(geom.paths[b].area * k * k, T.basement.area_m2, 0.5, "basement area"); close(geom.paths[b].length * k, T.basement.perimeter_m, 0.05, "basement perimeter");
  const p = shapeAt(idx, ...P.pavement_inside); close(geom.paths[p].area * k * k, T.pavement.area_m2, 0.05, "pavement area");
});
test("pile caps: one click finds every identical cap, batched in one path, rotated, or placed as a block", () => {
  for (const [name, pt] of [["PC1", P.pc1_first], ["PC2", P.pc2_first], ["PC3", P.pc3_first]]) {
    const ref = shapeAt(idx, ...pt, { maxArea: 5000 }); assert.ok(ref >= 0, name + " not found at its centre"); const all = similarShapes(idx, ref);
    assert.equal(all.length, T[name].count, `${name} count`); const s = orientedSize(geom.paths[ref].pts); close(s.L * k, T[name].L, 0.01, name + " L"); close(s.W * k, T[name].W, 0.01, name + " W"); close(geom.paths[ref].area * k * k, T[name].area_each_m2, 0.01, name + " area");
  }
  const r45 = shapeAt(idx, ...P.pc3_rot45, { maxArea: 5000 }); const s = orientedSize(geom.paths[r45].pts); close(s.L * k, 3.0, 0.01, "rotated block reads 3.0"); assert.equal(similarShapes(idx, r45).length, 4);
});
test("drain runs: one click on a line follows the joined segments of that pen and stops at a branch", () => {
  const d1 = pathNear(idx, ...P.drain_D1_mid, 6); assert.ok(d1 >= 0); const r1 = runFrom(idx, d1); assert.equal(r1.paths.length, T.drain_D1.segments); close(r1.length * k, T.drain_D1.length_m, 0.05, "D1 length");
  const d2 = pathNear(idx, ...P.drain_D2_mid, 6); const r2 = runFrom(idx, d2); assert.equal(r2.paths.length, T.drain_D2.segments); close(r2.length * k, T.drain_D2.length_m, 0.05, "D2 length");
});
test("manholes drawn as circles: counted, area close to the true circle", () => {
  const m = shapeAt(idx, ...P.mh_first, { maxArea: 2000 }); assert.ok(m >= 0); const all = similarShapes(idx, m); assert.equal(all.length, T.manhole.count); close(geom.paths[m].area * k * k, T.manhole.area_each_m2, T.manhole.area_each_m2 * 0.02, "circle area from flattened curves");
});
test("snap goes to drawing vertices; two scales on the sheet are both reported", () => {
  const c = geom.paths[shapeAt(idx, ...P.pc1_first, { maxArea: 5000 })].pts[0]; const s = snap(idx, c[0] + 2.5, c[1] - 1.8, 6); assert.equal(s.kind, "vertex"); close(s.x, c[0], 1e-6, "snap x"); close(s.y, c[1], 1e-6, "snap y");
  assert.equal(snap(idx, 5, 5, 3).kind, "free");
  const sc = scalesOnSheet(items); assert.deepEqual(sc.distinct, [50, 200]);
});
test("dims rows square the way a QS does, and export as live Excel formulas", () => {
  assert.equal(rowQty({ unit: "nr", nos: 12 }), 12); assert.equal(rowQty({ unit: "m", L: 207 }), 207); assert.equal(rowQty({ unit: "m", nos: 2, L: 10, factor: 1.1 }), 22);
  assert.equal(rowQty({ unit: "m2", area: 2500 }), 2500); assert.equal(rowQty({ unit: "m2", nos: 12, L: 1.5, W: 1.5 }), 27);
  close(rowQty({ unit: "m3", nos: 12, L: 2.1, W: 2.1, D: 1.05 }), 55.566, 1e-9, "pile cap excavation with working space"); assert.equal(rowQty({ unit: "m3", area: 2500, D: 4.7, deduct: true }), -11750);
  assert.equal(rowQty({ unit: "m3", L: 3, W: 2 }), null, "depth missing = incomplete, not zero");
  const cols = { nos: "D", L: "E", W: "F", D: "G", area: "H", factor: "I" };
  assert.equal(rowFormula({ unit: "m3" }, cols, 7), '=IF(D7="",1,D7)*IF(H7<>"",H7,E7*F7)*G7*IF(I7="",1,I7)'); assert.equal(rowFormula({ unit: "m", deduct: true }, cols, 9), '=-IF(D9="",1,D9)*E9*IF(I9="",1,I9)');
  const ab = abstract([{ section: "Excavation", item: "Pile cap PC1", unit: "m3", nos: 12, L: 2.1, W: 2.1, D: 1.05 }, { section: "Excavation", item: "Pile cap PC1", unit: "m3", nos: 1, L: 1, W: 1 }, { section: "Drains", item: "D1", unit: "m", L: 207 }]);
  assert.equal(ab.length, 2); assert.equal(ab[0].incomplete, 1); close(ab[0].qty, 55.566, 1e-9, "abstract total"); assert.equal(ab[1].qty, 207);
  assert.deepEqual(parseSizeText("1500 x 1500 x 1000").dims, [1.5, 1.5, 1.0]); assert.deepEqual(parseSizeText("600x600 U-DRAIN").dims, [0.6, 0.6]); assert.deepEqual(parseSizeText("2.4m x 1.5m").dims, [2.4, 1.5]); assert.deepEqual(parseSizeText("Ø450 pipe").dims, [0.45]); assert.equal(parseSizeText("PC1"), null);
});

test("typed dimensions: plain numbers and QS build-ups", async () => {
  const { calcCell } = await import("../measure.js");
  assert.deepEqual(calcCell("1.85"), { value: 1.85, expr: null });
  assert.deepEqual(calcCell("1.5+0.3+0.05"), { value: 1.85, expr: "1.5+0.3+0.05" });
  assert.deepEqual(calcCell("=(103.2-98.5)+0.35"), { value: 5.05, expr: "(103.2-98.5)+0.35" });
  assert.deepEqual(calcCell("2 x 3.6"), { value: 7.2, expr: "2*3.6" });
  assert.equal(calcCell("0.6+2×0.3").value, 1.2);
  assert.equal(calcCell("-0.5").expr, null);
  for (const bad of ["", "abc", "1.5+", "(2+3", "1/0", "alert(1)", "2**3", "1..2"]) assert.equal(calcCell(bad), null, bad);
});

test("open cut: net + working-space strip + slope wedge, as on the QS earthwork sheet", async () => {
  const { openCut, cutParts, rowQty, rowFormula } = await import("../measure.js");
  // a 1.6 x 1.6 pit 1.70 deep, 0.5 m working space, sides at 1:1.5 (hand figures: 4.35 / 7.14 / 44.65 / 56.14)
  const pit = { unit: "m3", nos: 1, L: 1.6, W: 1.6, D: 1.7, ws: 0.5, slope: 1.5, meas: "rect" }; const p = cutParts(pit);
  assert.ok(Math.abs(p.net - 4.352) < 1e-9); assert.ok(Math.abs(p.wsVol - 7.14) < 1e-9); assert.ok(Math.abs(p.slopeVol - 44.6505) < 1e-9); assert.ok(Math.abs(rowQty(pit) - 56.1425) < 1e-9);
  // 35 caps 4.3 x 3.1, 1.30 deep, 0.5 m working space, 1:1 (606.52 / 382.20 / 709.80)
  const caps = cutParts({ unit: "m3", nos: 35, L: 4.3, W: 3.1, D: 1.3, ws: 0.5, slope: 1, meas: "rect" });
  assert.ok(Math.abs(caps.net - 606.515) < 1e-6); assert.ok(Math.abs(caps.wsVol - 382.2) < 1e-6); assert.ok(Math.abs(caps.slopeVol - 709.8) < 1e-6);
  // working space alone is the same as enlarging the rectangle all round
  assert.ok(Math.abs(rowQty({ unit: "m3", nos: 12, L: 1.5, W: 1.5, D: 1.05, ws: 0.3 }) - 12 * 2.1 * 2.1 * 1.05) < 1e-9);
  // an irregular outline uses its measured perimeter; without one the row is incomplete
  assert.equal(rowQty({ unit: "m3", area: 39.42, D: 1.14, ws: 0.5, meas: "area" }), null);
  const irr = cutParts({ unit: "m3", area: 39.42, P: 30.27, D: 1.14, ws: 0.5, slope: 1.5, meas: "area" }); assert.ok(Math.abs(irr.wsVol - (30.27 + 2) * 0.5 * 1.14) < 1e-9);
  // a trench measured as a length: both sides, ends ignored
  const tr = cutParts({ unit: "m3", L: 40, W: 1.2, D: 1.5, ws: 0.5, slope: 1, meas: "len" }); assert.ok(Math.abs(tr.net - 72) < 1e-9); assert.ok(Math.abs(tr.wsVol - 60) < 1e-9); assert.ok(Math.abs(tr.slopeVol - 0.5 * 1.5 * 40 * 3) < 1e-9);
  assert.ok(Math.abs(rowQty({ unit: "m2", L: 4, W: 3, ws: 0.5 }) - 20) < 1e-9); assert.equal(openCut({ L: 4 }), null);
  const cols = { nos: "G", L: "H", W: "I", D: "J", area: "K", factor: "L", P: "T", ws: "U", slope: "V" };
  assert.equal(rowFormula(pit, cols, 5), '=IF(G5="",1,G5)*(IF(K5<>"",K5,H5*I5)*J5+(IF(T5<>"",T5,(H5+I5)*2)+4*U5)*U5*J5+0.5*J5*(IF(T5<>"",T5,(H5+I5)*2)+4*U5+4*(J5*V5+U5))*J5*V5)*IF(L5="",1,L5)');
  assert.equal(rowFormula({ unit: "m3", L: 2, W: 2, D: 1 }, cols, 5), '=IF(G5="",1,G5)*IF(K5<>"",K5,H5*I5)*J5*IF(L5="",1,L5)');
});

test("find items: one scan lists the repeated outlines with their marks and sizes, the drain runs, and checks counts", async () => {
  const { findItems, tagOf, scheduleRows } = await import("../measure.js");
  assert.deepEqual(tagOf(" pc12 "), { tag: "PC12", prefix: "PC" }); assert.equal(tagOf("S-101"), null); assert.equal(tagOf("15000"), null); assert.equal(tagOf("BASEMENT"), null);
  assert.deepEqual(scheduleRows(items).map(r => [r.tag, r.nos, r.size]), [["PC1", 12, [1.5, 1.5, 1]], ["PC2", 8, [2.4, 1.5, 1.2]], ["PC3", 4, [3, 3, 1.5]]]);
  const f = findItems(idx, items); const by = l => f.shapes.find(s => s.label === l);
  for (const name of ["PC1", "PC2", "PC3"]) { const s = by(name); assert.ok(s, name); assert.equal(s.count, T[name].count, name + " count"); assert.equal(s.shape, "rect"); close(s.L * k, T[name].L, 0.01, name + " L"); close(s.W * k, T[name].W, 0.01, name + " W"); assert.deepEqual(s.checks, [], name + " checks"); assert.equal(s.schedule.nos, T[name].count); }
  const mh = f.shapes.find(s => s.prefix === "MH"); assert.equal(mh.count, 5); assert.equal(mh.shape, "circle"); assert.deepEqual(mh.names, ["MH1", "MH2", "MH3", "MH4", "MH5"]); close(mh.L * k, 1.2, 0.005, "manhole dia");
  assert.ok(f.shapes.some(s => Math.abs(s.area * k * k - T.basement.area_m2) < 0.5 && !s.label), "basement listed as a single outline, not labelled with a cap mark");
  const d1 = f.lines.find(l => l.tag === "D1"), d2 = f.lines.find(l => l.tag === "D2"); close(d1.length * k, T.drain_D1.length_m, 0.05, "D1 total"); close(d2.length * k, T.drain_D2.length_m, 0.05, "D2 total"); assert.deepEqual(d1.size.dims, [0.6, 0.6]);
  assert.equal(f.tags.find(t => t.tag === "PC1").count, 12, "schedule row not counted as a plan label");
  // a cap missing from the plan is flagged against both the labels and the schedule
  const pc1 = by("PC1"); const drop = pc1.members[3]; const paths2 = geom.paths.filter((_, i) => i !== drop); const g = findItems(buildIndex(paths2), items).shapes.find(s => s.label === "PC1");
  assert.equal(g.count, 11); assert.ok(g.checks.some(c => /12 PC1 labels on the sheet but 11/.test(c)), g.checks.join("; ")); assert.ok(g.checks.some(c => /schedule says 12 nos, 11 found/.test(c)));
});
