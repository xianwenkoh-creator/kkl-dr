import { test } from "node:test"; import assert from "node:assert/strict";
import { normUnit, depthBand, bandLabel, words, parseRates, rateIndex, matchRate, isEarthworkRow, earthworkTotals, buildQuote, EXAMPLE_RATES } from "../pricing.js";

test("units as written in BQs", () => {
  for (const [a, b] of [["m3", "m3"], ["M³", "m3"], ["cu.m", "m3"], ["sq.m", "m2"], ["m²", "m2"], ["LM", "m"], ["m", "m"], ["nos", "nr"], ["No.", "nr"], ["each", "nr"], ["Tonne", "t"], ["L.S.", "item"], ["Item", "item"], ["Load", "load"]]) assert.equal(normUnit(a), b, a);
});

test("depth bands in rate descriptions", () => {
  assert.deepEqual(depthBand("Excavate for pile caps n.e. 1.5m deep"), { lo: 0, hi: 1.5 });
  assert.deepEqual(depthBand("Localised open-cut excavation not exceeding 1.5 m deep"), { lo: 0, hi: 1.5 });
  assert.deepEqual(depthBand("Excavation 1.5-3.0m deep"), { lo: 1.5, hi: 3 });
  assert.deepEqual(depthBand("Excavation 1.5m to 3.0m depth"), { lo: 1.5, hi: 3 });
  assert.deepEqual(depthBand("exceeding 1.5m n.e. 3.0m deep"), { lo: 1.5, hi: 3 });
  assert.deepEqual(depthBand("Excavation over 3m deep"), { lo: 3, hi: Infinity });
  assert.equal(depthBand("600 x 600 U-drain 1.5-3.0m"), null, "no depth word, no band");
  assert.equal(bandLabel({ lo: 0, hi: 1.5 }), "n.e. 1.5 m deep"); assert.equal(bandLabel({ lo: 3, hi: Infinity }), "over 3 m deep");
  assert.deepEqual(words("Excavate for 12 nos pile caps, n.e. 1.5m deep"), ["excavate", "pile", "caps"]);
});

test("rates pasted from a quotation sheet, with headings and blank lines", () => {
  const paste = ["QUOTATION", "Item\tDescription\tUnit\tQuantity\tRate (S$)\tAmount (S$)\tRemarks", "\tEARTHWORKS\t\t\t\t\t",
    "1\tSite clearance\tm2\t6,837\t1.20\t8,204.40\t", "2\tExcavate n.e. 1.5m deep\tm3\t1,200\t$18.50\t22,200.00\t", "3\tDisposal off site\tcu.m\t1,200\t22\t\t", "\tSub-total\t\t\t\t30,404.40\t"].join("\n");
  const r = parseRates(paste); assert.equal(r.length, 3);
  assert.deepEqual(r.map(x => [x.code, x.desc, x.unit, x.rate]), [["1", "Site clearance", "m2", 1.2], ["2", "Excavate n.e. 1.5m deep", "m3", 18.5], ["3", "Disposal off site", "m3", 22]]);
  const csv = parseRates('Code,Description,Unit,Rate\nE1,"Backfill, compacted",m3,9\nE2,Manhole 1200 dia,nr,"1,800"\n'); assert.deepEqual(csv.map(x => [x.desc, x.unit, x.rate]), [["Backfill, compacted", "m3", 9], ["Manhole 1200 dia", "nr", 1800]]);
  assert.deepEqual(parseRates("Hardcore 150 thk\tm3\t45").map(x => [x.desc, x.rate]), [["Hardcore 150 thk", 45]], "no header: description, unit, rate");
});

test("matching: same unit, shared words, depth band from the row's own depth", () => {
  const ix = rateIndex(EXAMPLE_RATES); const m = (text, unit, depth) => { const b = matchRate({ text, unit, depth }, ix).best; return b && b.code; };
  assert.equal(m("Excavation Excavate for pile caps PC1", "m3", 1.2), "E1");
  assert.equal(m("Excavation Excavate for pile caps PC1", "m3", 2.4), "E2");
  assert.equal(m("Excavation Basement bulk excavation", "m3", 5.05), "E3");
  assert.equal(m("Excavation Trench excavation for D1", "m3", 1.0), "E4");
  assert.equal(m("Drains 600 x 600 U-drain D1", "m"), "D1");
  assert.equal(m("Drains Manholes 1200 dia", "nr"), "D2");
  assert.equal(m("Concrete Lean concrete 50 thk under PC3", "m2"), "C1");
  assert.equal(m("Pavement Hardcore 150 thk to driveway", "m3"), "P1");
  assert.equal(m("Drains 600 x 600 U-drain D1", "m2"), null, "wrong unit never matches");
  assert.equal(m("Painting to walls", "m2"), null, "nothing in common, no rate");
});

const rows = [
  { id: 1, section: "Excavation", item: "Excavate for pile caps PC1", unit: "m3", nos: 12, L: 1.5, W: 1.5, D: 1.2, ws: 0.3 },
  { id: 2, section: "Excavation", item: "Excavate for pile caps PC1", unit: "m3", nos: 4, L: 3, W: 3, D: 2.0, ws: 0.3, slope: 1 },
  { id: 3, section: "Excavation", item: "Basement bulk excavation", unit: "m3", area: 2500, P: 220, D: 5.05 },
  { id: 4, section: "Drains", item: "600 x 600 U-drain D1", unit: "m", L: 207 },
  { id: 5, section: "Drains", item: "Manholes 1200 dia", unit: "nr", nos: 5 },
  { id: 6, section: "Finishes", item: "Painting to walls", unit: "m2", area: 100 },
  { id: 7, section: "Drains", item: "600 x 600 U-drain D1", unit: "m", L: "" },
];

test("earthwork totals: backfill = excavation less the hole the structure takes; disposal by fill source", () => {
  assert.deepEqual(rows.filter(isEarthworkRow).map(r => r.id), [1, 2, 3]);
  const e = earthworkTotals(rows), pit1 = 12 * (2.1 * 2.1 * 1.2), net1 = 12 * 1.5 * 1.5 * 1.2, net2 = 4 * 9 * 2, bulk = 2500 * 5.05;
  assert.ok(Math.abs(e.net - (net1 + net2 + bulk)) < 1e-6); assert.ok(e.total > pit1 + bulk); assert.ok(Math.abs(e.backfill - (e.total - e.net)) < 1e-9);
  assert.ok(Math.abs(e.disposal - e.net) < 1e-9); assert.ok(Math.abs(earthworkTotals(rows, "import").disposal - e.total) < 1e-9);
  assert.ok(Math.abs(e.formation - (12 * 2.25 + 4 * 9 + 2500)) < 1e-9);
});

test("quotation: grouped by item and depth band, rounded up, priced, gaps flagged", () => {
  const q = buildQuote(rows, EXAMPLE_RATES, { derive: { backfill: true, disposal: true, formation: true } }); const L = Object.fromEntries(q.lines.map(l => [l.desc, l]));
  assert.ok(L["Excavate for pile caps PC1, n.e. 1.5 m deep"] && L["Excavate for pile caps PC1, 1.5–3 m deep"], "split by band: " + Object.keys(L).join(" / "));
  const a = L["Excavate for pile caps PC1, n.e. 1.5 m deep"]; assert.equal(a.qty, Math.ceil(12 * 2.1 * 2.1 * 1.2)); assert.equal(a.rate, 18); assert.equal(a.amount, a.qty * 18); assert.deepEqual(a.rows, [1]);
  const drain = L["600 x 600 U-drain D1"]; assert.equal(drain.qty, 207); assert.equal(drain.incomplete, 1); assert.match(drain.remarks, /1 dims row\(s\) incomplete/);
  const paint = L["Painting to walls"]; assert.equal(paint.rate, null); assert.equal(paint.amount, null); assert.match(paint.remarks, /NO RATE/);
  const bf = q.lines.find(l => l.derived === "backfill"), dp = q.lines.find(l => l.derived === "disposal"), fm = q.lines.find(l => l.derived === "formation");
  assert.equal(bf.rateRef.code, "E5"); assert.equal(dp.rateRef.code, "E7"); assert.equal(fm.rateRef.code, "E8"); assert.equal(dp.qty, Math.ceil(earthworkTotals(rows).disposal - 1e-9));
  assert.equal(q.unpriced, 1); assert.ok(Math.abs(q.total - q.lines.reduce((s, l) => s + (l.amount || 0), 0)) < 1e-6);
  // the QS overrides: another rate, a typed rate, or no rate
  const q2 = buildQuote(rows, EXAMPLE_RATES, { over: { [a.key]: { rateId: "x2" }, [paint.key]: { rate: 4.5 }, [drain.key]: { rateId: null } }, round: "2dp" });
  const L2 = Object.fromEntries(q2.lines.map(l => [l.key, l])); assert.equal(L2[a.key].rate, 24); assert.equal(L2[a.key].desc, "Excavate for pile caps PC1, 1.5–3 m deep", "description follows the rate chosen"); assert.equal(L2[paint.key].rate, 4.5); assert.match(L2[paint.key].remarks, /typed/); assert.equal(L2[drain.key].rate, null);
  assert.equal(L2[a.key].qty, Math.round(12 * 2.1 * 2.1 * 1.2 * 100) / 100); assert.equal(q2.lines.filter(l => l.derived).length, 0, "derived lines only when asked");
  assert.equal(buildQuote(rows, EXAMPLE_RATES, { derive: { disposal: true }, fill: "import" }).lines.find(l => l.derived).qty, Math.ceil(earthworkTotals(rows, "import").disposal - 1e-9));
});

test("quotation lines come in one block per section", async () => {
  const mixed = [{ id: 1, section: "Excavation", item: "Trench excavation", unit: "m3", L: 10, W: 1, D: 1 }, { id: 2, section: "Drains", item: "600 x 600 U-drain D1", unit: "m", L: 10 },
    { id: 3, section: "Excavation", item: "Basement bulk excavation", unit: "m3", area: 100, P: 40, D: 3 }, { id: 4, section: "Drains", item: "Manhole 1200 dia", unit: "nr", nos: 2 }];
  assert.deepEqual(buildQuote(mixed, EXAMPLE_RATES).lines.map(l => l.section), ["Excavation", "Excavation", "Drains", "Drains"]);
});
