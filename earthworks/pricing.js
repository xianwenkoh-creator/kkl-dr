// Pricing a take-off: a rate library, matching measured items to rates, and the quotation lines.
// Pure functions, no DOM. Used by measure/index.html; tested in test/pricing.test.mjs.
import { rowQty, cutParts, openCut } from "./measure.js";

const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;

/** Units as written in BQs and rate lists, to the tool's own: m3, m2, m, nr, t, item; anything else lower-cased as is (load, hour, day). */
export function normUnit(u) {
  const s = String(u ?? "").trim().toLowerCase().replace(/\s+/g, "").replace(/\.$/, "");
  if (/^(m3|m³|m\^3|cu\.?m|cum|cbm|cubicm(etre|eter)s?)$/.test(s)) return "m3";
  if (/^(m2|m²|m\^2|sq\.?m|sqm|sm|squarem(etre|eter)s?)$/.test(s)) return "m2";
  if (/^(m|lm|l\.m|rm|r\.m|m(etre|eter)s?|run|linm)$/.test(s)) return "m";
  if (/^(nr|no|nos|no\.|each|ea|pcs|pc|number)$/.test(s)) return "nr";
  if (/^(t|ton|tons|tonne|tonnes|mt)$/.test(s)) return "t";
  if (/^(item|ls|l\.s|l\.s\.|lumpsum|sum|lot)$/.test(s)) return "item";
  return s;
}

/**
 * A depth band written in a rate's description: "n.e. 1.5m deep", "not exceeding 1.5 m deep", "1.5 - 3.0m deep",
 * "exceeding 1.5m n.e. 3.0m deep", "over 3m deep". Only when the description talks about depth. Returns {lo, hi} in m, or null.
 */
export function depthBand(desc) {
  const s = String(desc ?? "").toLowerCase(); if (!/\bdeep\b|\bdepth\b/.test(s)) return null;
  const N = "(\\d+(?:\\.\\d+)?)\\s*m(?![a-z])";
  const ne = s.match(new RegExp(`(?:n\\.?\\s?e\\.?|not\\s+exceeding|not\\s+more\\s+than|up\\s+to|max(?:imum)?|≤|<=)\\s*${N}`));
  const ex = s.match(new RegExp(`(?<!not\\s)(?:exceeding|over|more\\s+than|above|>)\\s*${N}`));
  if (ne || ex) return { lo: ex ? +ex[1] : 0, hi: ne ? +ne[1] : Infinity };
  const rg = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:m\\s*)?(?:-|–|to)\\s*${N}`));
  return rg && +rg[2] > +rg[1] ? { lo: +rg[1], hi: +rg[2] } : null;
}
export const bandLabel = b => !b ? "" : b.lo <= 0 ? `n.e. ${b.hi} m deep` : b.hi === Infinity ? `over ${b.lo} m deep` : `${b.lo}–${b.hi} m deep`;
const inBand = (b, d) => d != null && (b.lo <= 0 ? d <= b.hi + 1e-9 : d > b.lo + 1e-9 && d <= b.hi + 1e-9);

const STOP = new Set("the and for with to of in on at from all including incl by as per any etc not exceeding deep depth nos item items mm thk thick work works make good supply lay provide allow allowance complete rate".split(" "));
/** Words that carry meaning in a BQ description: lower case, no numbers, no short or filler words. */
export function words(text) {
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(w => w.length >= 3 && !/^\d/.test(w) && !STOP.has(w));
}
const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)) || (a.length >= 4 && b.length >= 4 && (a === b + "s" || b === a + "s"));

/** Read a rate list pasted from Excel (tab separated) or a CSV. Finds the header (Description ... Rate) when there is one. */
export function parseRates(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim());
  const tab = lines.some(l => l.includes("\t"));
  const split = l => { if (tab) return l.split("\t").map(c => c.trim()); const out = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ",") { out.push(cur.trim()); cur = ""; } else cur += ch; }
    out.push(cur.trim()); return out; };
  const grid = lines.map(split); let col = null, start = 0;
  for (let i = 0; i < Math.min(grid.length, 40); i++) { const h = grid[i].map(c => c.toLowerCase());
    const d = h.findIndex(c => /desc/.test(c)), r = h.findIndex(c => /\brate\b/.test(c) && !/amount/.test(c));
    if (d >= 0 && r >= 0) { col = { code: h.findIndex(c => /^(item|code|ref|s\/?n|no\.?|bq ?ref)\b/.test(c)), desc: d, unit: h.findIndex(c => /^unit/.test(c)), rate: r }; start = i + 1; break; } }
  if (!col) { const w = Math.max(...grid.map(g => g.length)); col = w >= 4 ? { code: 0, desc: 1, unit: 2, rate: 3 } : { code: -1, desc: 0, unit: 1, rate: 2 }; }
  const out = [];
  for (const g of grid.slice(start)) { const rate = parseFloat(String(g[col.rate] ?? "").replace(/[^\d.\-]/g, "")); const desc = (g[col.desc] || "").trim();
    if (!desc || !isFinite(rate) || !/\d/.test(String(g[col.rate]))) continue;
    out.push({ id: "r" + (out.length + 1), code: col.code >= 0 ? (g[col.code] || "").trim() : "", desc, unit: normUnit(col.unit >= 0 ? g[col.unit] : ""), rate }); }
  return out;
}

/** Prepare a rate list for matching: words, weights (rarer words count more) and depth bands. */
export function rateIndex(rates) {
  const list = (rates || []).filter(r => r && r.desc && isFinite(+r.rate)).map(r => ({ ...r, unit: normUnit(r.unit), w: [...new Set(words(r.desc))], band: depthBand(r.desc) }));
  const df = new Map(); for (const r of list) for (const w of r.w) df.set(w, (df.get(w) || 0) + 1);
  const idf = w => Math.log(1 + (list.length + 1) / ((df.get(w) || 0) + 0.5));
  return { list, idf };
}

/**
 * Best rate for a measured item: same unit, most shared words (rarer words weigh more), and when the rate is for a
 * depth band the item's depth must fall in it. Returns {best, score, others} — best null when nothing shares a word.
 */
export function matchRate(item, index) {
  const unit = normUnit(item.unit), d = num(item.depth), mine = [...new Set(words(item.text))]; const scored = [];
  for (const r of index.list) {
    if (r.unit !== unit) continue; if (r.band && d != null && !inBand(r.band, d)) continue;
    let hit = 0, miss = 0; for (const w of r.w) { const wt = index.idf(w); if (mine.some(m => same(m, w))) hit += wt; else miss += wt; }
    if (hit <= 0) continue; const score = hit - 0.15 * miss + (r.band && d != null ? 0.05 : 0) - (r.band && d == null ? 0.5 : 0);
    scored.push({ r, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return { best: scored[0] ? scored[0].r : null, score: scored[0] ? scored[0].score : 0, others: scored.slice(1, 6).map(s => s.r) };
}

/** Excavation rows that feed the earthwork build-up (and backfill, disposal, formation): m3, not deductions, with a plan and depth. */
export function isEarthworkRow(r) {
  return r.unit === "m3" && !r.deduct && !!cutParts(r) && (!!(num(r.ws) || num(r.slope)) || /excav|trench|\bpit\b|open cut|bulk/i.test(`${r.section || ""} ${r.item || ""}`));
}

/**
 * Backfill, disposal and formation worked out from the excavation rows, exactly as the Earthwork sheet squares them.
 * The structure volume is the net hole, unless the row says otherwise (sv: a retaining wall base sits low in a wider dig)
 * (bank volumes; a factor typed on a row is not applied here). fill: "reuse" | "import".
 */
export function earthworkTotals(rows, fill = "reuse") {
  const ew = rows.filter(isEarthworkRow); let total = 0, net = 0, formation = 0;
  for (const r of ew) { const p = cutParts(r), oc = openCut(r), nos = num(r.nos) ?? 1; total += p.total; net += num(r.sv) ?? p.net; formation += nos * oc.plan; }
  const backfill = total - net; return { rows: ew, total, net, backfill, disposal: fill === "import" ? total : total - backfill, formation };
}

export const ROUND = { up: q => Math.ceil(q - 1e-9), nearest: q => Math.round(q), "2dp": q => Math.round(q * 100) / 100 };
const DERIVED = {
  backfill: fill => ({ text: fill === "import" ? "Backfill with imported material, compacted in layers" : "Backfill with excavated material, compacted in layers", unit: "m3" }),
  disposal: () => ({ text: "Disposal of surplus excavated material off site", unit: "m3" }),
  formation: () => ({ text: "Trim, level and compact formation to excavations", unit: "m2" }),
};

/**
 * Quotation lines from the dims rows and a rate list.
 * opts: { derive: {backfill, disposal, formation}, fill: "reuse"|"import", round: "up"|"nearest"|"2dp", over: {key: {rateId?, rate?}} }
 * A line is { key, section, desc, unit, qtyRaw, qty, rate, amount, rateRef, auto, others, rows: [ids], derived, incomplete, remarks }.
 * Measured rows are grouped by section + item + unit and, where the matched rate is for a depth band, by band.
 */
export function buildQuote(rows, rates, opts = {}) {
  const index = rateIndex(rates), round = ROUND[opts.round || "up"] || ROUND.up, over = opts.over || {}, fill = opts.fill || "reuse"; const groups = new Map();
  for (const r of rows) {
    const m = matchRate({ text: `${r.section || ""} ${r.item || ""}`, unit: r.unit, depth: r.unit === "m3" ? r.D : null }, index), band = m.best && m.best.band;
    const key = ["row", r.section || "", r.item || "", r.unit || "", band ? bandLabel(band) : ""].join("|");
    const g = groups.get(key) || { key, section: r.section || "", base: r.item || "", desc: (r.item || "") + (band ? ", " + bandLabel(band) : ""), unit: r.unit, rows: [], qtyRaw: 0, incomplete: 0, m, derived: null };
    const q = rowQty(r); if (q == null) g.incomplete++; else g.qtyRaw += q; g.rows.push(r.id); groups.set(key, g);
  }
  // one block per section, in the order sections were first measured; lines keep their order within a section
  const secOrder = [...new Set([...groups.values()].map(g => g.section))]; const lines = [...groups.values()].sort((a, b) => secOrder.indexOf(a.section) - secOrder.indexOf(b.section));
  const d = opts.derive || {}; const et = earthworkTotals(rows, fill);
  if (et.rows.length) for (const kind of ["backfill", "disposal", "formation"]) { if (!d[kind]) continue; const qtyRaw = et[kind]; if (!(qtyRaw > 1e-9)) continue;
    const t = DERIVED[kind](fill); lines.push({ key: "derived|" + kind, section: "Earthworks (worked out from the excavation)", desc: t.text, unit: t.unit, rows: et.rows.map(r => r.id), qtyRaw, incomplete: 0, derived: kind, m: matchRate({ text: t.text, unit: t.unit }, index) }); }
  let total = 0, unpriced = 0;
  for (const L of lines) {
    const o = over[L.key] || {}; const byId = id => index.list.find(r => r.id === id); let ref = L.m.best;
    if (o.rateId === null) ref = null; else if (o.rateId) ref = byId(o.rateId) || ref;
    if (!L.derived && ref && ref !== L.m.best) L.desc = L.base + (ref.band ? ", " + bandLabel(ref.band) : ""); delete L.base;
    L.auto = L.m.best ? L.m.best.id : null; L.others = [L.m.best, ...L.m.others].filter(Boolean); L.rateRef = ref; delete L.m;
    L.rate = num(o.rate) ?? (ref ? +ref.rate : null); L.manual = num(o.rate) != null;
    L.qty = L.rows.length && L.qtyRaw === 0 && L.incomplete === L.rows.length ? null : round(L.qtyRaw);
    L.amount = L.rate != null && L.qty != null ? Math.round(L.qty * L.rate * 100) / 100 : null; if (L.amount != null) total += L.amount; else unpriced++;
    const rem = []; if (L.rate == null) rem.push("NO RATE: price manually"); else if (L.manual) rem.push("rate typed in"); else if (ref && ref.code) rem.push(`rate ${ref.code}`);
    if (L.incomplete) rem.push(`${L.incomplete} dims row(s) incomplete, not included`); if (L.derived) rem.push(L.derived === "disposal" ? (fill === "import" ? "= total excavation (backfill imported)" : "= excavation less backfill reused") : L.derived === "backfill" ? "= excavation less volume taken by the structure" : "= net plan area of the excavations");
    L.remarks = rem.join("; ");
  }
  return { lines, total: Math.round(total * 100) / 100, unpriced, earthwork: et };
}

/** Made-up rates for trying the tool on the sample sheet. Not KKL's rates. */
export const EXAMPLE_RATES = [
  ["E1", "Excavate for pile caps and pits, n.e. 1.5 m deep", "m3", 18], ["E2", "Excavate for pile caps and pits, 1.5 - 3.0 m deep", "m3", 24],
  ["E3", "Bulk excavation for basement", "m3", 15], ["E4", "Trench excavation for drains", "m3", 20], ["E5", "Backfill with excavated material, compacted in layers", "m3", 9],
  ["E6", "Backfill with imported material, compacted in layers", "m3", 28], ["E7", "Disposal of surplus excavated material off site", "m3", 22], ["E8", "Trim, level and compact formation", "m2", 1.5],
  ["D1", "600 x 600 U-drain", "m", 95], ["D2", "Manhole 1200 dia", "nr", 1800], ["C1", "Lean concrete 50 thk blinding", "m2", 9], ["P1", "Hardcore 150 thk", "m3", 45],
].map(([code, desc, unit, rate], i) => ({ id: "x" + (i + 1), code, desc, unit, rate, example: true }));
