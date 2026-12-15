import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTextItems, pageGeometry } from "../pdfgeom.js";
import { parseSpotLevels } from "../engine.js";
import { buildIndex, findItems, rowQty } from "../measure.js";
import { typeById, runRows, eachRows } from "../sections.js";
import { earthworkTotals } from "../pricing.js";
const here = path.dirname(fileURLToPath(import.meta.url)); const dir = path.join(here, "..");
const truth = JSON.parse(fs.readFileSync(path.join(dir, "sample_drainage.truth.json"), "utf8")); const T = truth.items, k = truth.pt_to_m;
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, "sample_drainage.pdf"))), standardFontDataUrl: path.join(dir, "node_modules/pdfjs-dist/standard_fonts/") }).promise;
const page = await doc.getPage(1); const items = await pageTextItems(page); const geom = await pageGeometry(page, pdfjs.OPS); const idx = buildIndex(geom.paths);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const q = (rows, item) => rows.filter(r => r.item === item).reduce((a, r) => a + rowQty(r), 0);

test("drainage sheet: the scan finds the sumps, both drains and the wall with their labels", () => {
  const f = findItems(idx, items); const sp = f.shapes.find(s => s.prefix === "SP"); assert.equal(sp.count, 4); close(sp.L * k, 1.3, 0.01, "sump outside");
  const by = t => f.lines.find(l => l.tag === t); close(by("D1").length * k, T.drain_D1.length_m, 0.05, "D1"); close(by("D2").length * k, T.drain_D2.length_m, 0.05, "D2"); close(by("RW1").length * k, T.wall_RW1.length_m, 0.05, "RW1");
  assert.equal(by("D1").size, null, "(D1) is a mark, not a 1 m diameter");
});
test("cover, invert, top-of-wall and base levels can be picked when IL is allowed", () => {
  const lv = parseSpotLevels(items, { min: -60, max: 300, excludePrefixes: ["CH", "E", "N", "DIM", "D", "H"] }).map(l => l.value);
  for (const v of [103.3, 102.3, 101.7, 105, 102.2, 103.45]) assert.ok(lv.includes(v), "level " + v);
});
test("D1 sump to sump from the levels on the sheet, the wall from its levels, sumps at their depths: hand figures", () => {
  const L = T.sumps.levels, st = T.drain_D1.stretches.map(([a, b, len]) => ({ len, top1: L[a].CL, bot1: L[a].IL, top2: L[b].CL, bot2: L[b].IL, note: `${a}–${b}` }));
  const { rows, problems } = runRows(typeById(null, "drain-cis"), { id: 1, ref: "D1", stretches: st }); assert.deepEqual(problems, []);
  // depths 1.00→1.15, 1.15→1.25, 1.25→1.30; +0.20 base and blinding; width 0.9 + 2 x 0.3 working space
  close(q(rows, "Excavate for drain"), 40 * 1.5 * (1.275 + 1.4 + 1.475), 1e-6, "D1 excavation 249.0");
  close(q(rows, "Concrete to drain walls"), 40 * 0.3 * (1.075 + 1.2 + 1.275), 1e-6, "D1 walls 42.6"); close(q(rows, "Formwork to drain walls (both faces)"), 40 * 4 * 3.55, 1e-6, "D1 formwork 568");
  const rw = T.wall_RW1.levels; const w = runRows(typeById(null, "rw-cant"), { id: 2, ref: "RW1", stretches: [{ len: 45, top1: rw[0].TW, bot1: rw[0].TB, top2: rw[1].TW, bot2: rw[1].TB }, { len: 45, top1: rw[1].TW, bot1: rw[1].TB, top2: rw[2].TW, bot2: rw[2].TB }] });
  close(q(w.rows, "Concrete to retaining wall stem"), 0.25 * 45 * (2.85 + 2.5), 1e-6, "stem"); assert.equal(q(w.rows, "Weepholes"), 60);
  const s = eachRows(typeById(null, "sump"), { id: 3, items: Object.entries(L).map(([ref, v]) => ({ ref, top: v.CL, bot: v.IL })) }); assert.equal(q(s.rows, "Cover / grating to sumps and chambers"), 4);
  const ew = earthworkTotals([...rows, ...w.rows, ...s.rows]); assert.ok(ew.backfill > 0 && ew.disposal > 0); close(ew.backfill + ew.disposal, ew.total, 1e-9, "balance");
});
