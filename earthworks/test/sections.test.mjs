import { test } from "node:test"; import assert from "node:assert/strict";
import { evalExpr, SECTION_TYPES, typeById, runRows, eachRows, checkType, endH } from "../sections.js";
import { rowQty } from "../measure.js";
import { earthworkTotals, buildQuote, parseRates } from "../pricing.js";
const close = (a, b, msg, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const q = (rows, item) => rows.filter(r => r.item === item).reduce((a, r) => a + rowQty(r), 0);

test("formulas: arithmetic over the section's dimensions, nothing else", () => {
  close(evalExpr("B+2*t", { B: 0.6, t: 0.15 }), 0.9, "plus and times"); close(evalExpr("(1+2)*3-4/2", {}), 7, "brackets");
  close(evalExpr("ceil(len/sw)", { len: 30, sw: 1.5 }), 20, "weepholes"); close(evalExpr("max(H-cov,0)^2", { H: 3, cov: 0.5 }), 6.25, "power");
  for (const bad of ["", "B+", "alert(1)", "constructor", "x", "2**3", "B;1"]) assert.throws(() => evalExpr(bad, { B: 1 }), bad);
  for (const t of SECTION_TYPES) assert.deepEqual(checkType(t), [], t.name);
  assert.equal(endH("", 103.2, 101.75), 1.45); assert.equal(endH(1.2, 103.2, 101.75), 1.2); assert.equal(endH("", "", 101.75), null);
});

test("cast-in-situ U-drain: one stretch, depth 1.0 to 1.4, hand figures", () => {
  const t = typeById(null, "drain-cis"); const { rows, problems } = runRows(t, { id: 7, ref: "D1", stretches: [{ len: 20, h1: 1.0, h2: 1.4 }] }); assert.deepEqual(problems, []);
  // excavation: W 0.9 (0.6 + 2 x 0.15), average depth 1.2 + 0.15 + 0.05 = 1.40; net 25.2 + working space 20 x 2 x 0.3 x 1.4 = 16.8
  close(q(rows, "Excavate for drain"), 42.0, "excavation"); close(q(rows, "Lean concrete blinding under drain"), 0.9, "blinding");
  close(q(rows, "Concrete to drain base"), 2.7, "base"); close(q(rows, "Concrete to drain walls"), 7.2, "walls (20 x 0.3 x 1.2)");
  close(q(rows, "Reinforcement to drain base"), 0.243, "rebar base 2.7 x 90 kg"); close(q(rows, "Reinforcement to drain walls"), 0.792, "rebar walls 7.2 x 110 kg");
  close(q(rows, "Formwork to drain walls (both faces)"), 96, "formwork 20 x 4 x 1.2"); close(q(rows, "Formwork to edges of drain base"), 6, "edges");
  const ew = earthworkTotals(rows); close(ew.total, 42, "earthwork total"); close(ew.backfill, 16.8, "backfill round the drain"); close(ew.disposal, 25.2, "disposal = the drain's own volume");
  assert.ok(rows.every(r => r.run === 7 && r.section === "Drainage"));
});

test("levels instead of H, several stretches, and the slope wedge on the average depth", () => {
  const t = JSON.parse(JSON.stringify(typeById(null, "drain-cis"))); t.params.find(p => p.k === "s").v = 1;
  const run = { id: 1, ref: "D2", stretches: [{ len: 10, top1: 103.0, bot1: 102.0, top2: 103.0, bot2: 101.8 }, { len: 15, h1: 1.2, h2: 1.2, note: "MH2–MH3" }, { len: 5 }] };
  const { rows, problems } = runRows(t, run); assert.equal(problems.length, 1, "third stretch has no depth"); assert.match(problems[0], /stretch 3/);
  const ex = rows.filter(r => r.item === "Excavate for drain"); assert.equal(ex.length, 2); close(ex[0].D, 1.3, "average depth from levels (1.0..1.2 + 0.2)");
  // trench with slope 1:1: L x D x (W + 2 ws + s D) = 10 x 1.3 x (0.9 + 0.6 + 1.3)
  close(rowQty(ex[0]), 10 * 1.3 * (0.9 + 0.6 + 1.3), "sloped trench"); assert.match(ex[1].desc, /MH2–MH3/);
});

test("retaining wall: base dig, stem, waterproofing, drainage, fill over heel, weepholes; backfill knows the wall is low in the dig", () => {
  const t = typeById(null, "rw-cant"); const { rows, problems } = runRows(t, { id: 3, ref: "RW1", stretches: [{ len: 12, h1: 3 }, { len: 18, h1: 3 }] }); assert.deepEqual(problems, []);
  close(q(rows, "Excavate for retaining wall base"), 88.8, "excavation 30 x (2 + 1.2) x 0.925");
  close(q(rows, "Concrete to retaining wall stem"), 22.5, "stem 30 x 0.25 x 3"); close(q(rows, "Concrete to retaining wall base"), 21, "base 30 x 2 x 0.35");
  close(q(rows, "Formwork to wall stem (both faces)"), 180, "stem formwork"); close(q(rows, "Waterproofing to back of stem"), 75, "waterproofing above front ground");
  close(q(rows, "Filling behind wall over heel"), 30 * 0.9 * 2.5, "fill over heel"); assert.equal(q(rows, "Weepholes"), 20); close(q(rows, "Subsoil drain pipe behind wall"), 30, "subsoil");
  const ew = earthworkTotals(rows); close(ew.disposal, 30 * (2 * 0.425 + 0.25 * 0.5), "disposal = structure below ground only"); close(ew.backfill, 88.8 - 29.25, "backfill includes the soil back over toe and heel");
});

test("sumps at their own depths; rows price like any other", () => {
  const t = typeById(null, "sump"); const { rows } = eachRows(t, { id: 9, ref: "SP", items: [{ ref: "SP1", h: 1.5 }, { ref: "SP2", h: 1.5 }, { ref: "SP3", top: 103.4, bot: 101.4 }] });
  const ex = rows.filter(r => r.item === "Excavate for sumps and chambers"); assert.equal(ex.length, 2); assert.equal(ex[0].nos, 2); assert.match(ex[0].desc, /SP1, SP2/);
  // 1.3 x 1.3 outside, D 1.775, working space 0.3: (1.69 + (5.2 + 1.2) x 0.3) x 1.775 each
  close(rowQty(ex[0]), 2 * (1.69 + 6.4 * 0.3) * 1.775, "pit with working space");
  close(q(rows, "Concrete to sump and chamber walls"), 2 * 0.2 * 1.5 * 4.4 + 0.2 * 2 * 4.4, "walls on the centre line"); assert.equal(q(rows, "Cover / grating to sumps and chambers"), 3);
  const rates = parseRates("Description\tUnit\tRate\nExcavate for sumps n.e. 1.5m deep\tm3\t30\nExcavate for sumps 1.5-3.0m deep\tm3\t40\nConcrete grade 30\tm3\t180");
  const qt = buildQuote(rows, rates, { derive: {} }); const bands = qt.lines.filter(l => /Excavat/i.test(l.desc)).map(l => l.rate).sort(); assert.deepEqual(bands, [40], "both depths fall in 1.5-3.0 (1.775 and 2.275): one line");
});
