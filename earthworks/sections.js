// Typical-section take-off: drains, culverts, retaining walls, sheet piling (by the metre, depth changing along the run)
// and sumps / catchpits / chambers (each, at its own depth). A section type is the typical detail written as parts, each part
// a dims row whose L, W, D, nos are short formulas in the section's dimensions and H (the depth or height that changes).
// A run is cut into stretches between levels; each stretch gives one dims row per part, squared with the average over the
// stretch (Simpson's rule, exact for the straight and quadratic terms a section has). No AI, no network: plain arithmetic.

const FN = { min: Math.min, max: Math.max, ceil: Math.ceil, floor: Math.floor, round: Math.round, abs: Math.abs, sqrt: Math.sqrt };
/** Evaluate a short formula: numbers, names from vars, + - * / ^, brackets, min max ceil floor round abs sqrt. Throws on anything else. */
export function evalExpr(src, vars = {}) {
  const s = String(src ?? "").replace(/\s+/g, "").replace(/×/g, "*"); let i = 0;
  if (!s) throw new Error("empty formula");
  const fail = m => { throw new Error(`${m} in “${src}”`); };
  const atom = () => {
    if (s[i] === "(") { i++; const v = sum(); if (s[i] !== ")") fail("missing )"); i++; return v; }
    if (s[i] === "-") { i++; return -pow(); } if (s[i] === "+") { i++; return pow(); }
    let m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (m) { i += m[0].length; return +m[0]; }
    m = /^[A-Za-z_]\w*/.exec(s.slice(i)); if (!m) fail("unexpected " + (s[i] ?? "end"));
    i += m[0].length; const name = m[0];
    if (s[i] === "(") { const f = FN[name]; if (!f) fail(`unknown function ${name}`); i++; const args = [sum()]; while (s[i] === ",") { i++; args.push(sum()); } if (s[i] !== ")") fail("missing )"); i++; return f(...args); }
    if (!(name in vars) || !Number.isFinite(+vars[name])) fail(`unknown dimension ${name}`); return +vars[name];
  };
  const pow = () => { const b = atom(); if (s[i] === "^") { i++; return b ** pow(); } return b; };
  const term = () => { let v = pow(); while (s[i] === "*" || s[i] === "/") { const op = s[i++], w = pow(); v = op === "*" ? v * w : v / w; } return v; };
  const sum = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const op = s[i++], w = term(); v = op === "+" ? v + w : v - w; } return v; };
  const v = sum(); if (i !== s.length) fail("unexpected " + s[i]); if (!Number.isFinite(v)) fail("not a number"); return v;
}
/** Names a formula uses (to check a section type). */
export function exprNames(src) { return [...String(src ?? "").matchAll(/[A-Za-z_]\w*(?!\s*\()/g)].map(m => m[0]).filter(n => !(n in FN)); }

const P = (k, label, v) => ({ k, label, v });
/**
 * Built-in section types. Dimensions are typical starting values only: set them from the drawing's typical section.
 * part: { item, unit, L?, W?, D?, nos?, cut?, sv?, rebar?, once? }
 *   run types: L defaults to the stretch length (len); W, D may use H. cut: excavation (gets working space and side slope,
 *   and feeds backfill and disposal); sv: structure volume per metre below ground when it is not simply W x D (retaining walls).
 *   rebar: name of a kg/m3 dimension: adds a reinforcement row (t) on the same dims. once: counted once per run (weepholes).
 *   A part that comes to nothing (a dimension set to 0: no haunches, no hardcore) gives no row. nos on an m part times the length.
 *   each types: one set of rows per chamber depth; L, W, D are per chamber.
 * H from the two levels is top − bottom (T − B); a type with bottomToe also takes the toe level (underside of base) as its
 * bottom level, for a run that says so (run.lv = "toe"), and works H out by HlvToe (T − B − tb: the base comes off).
 */
export const SECTION_TYPES = [
  { id: "drain-cis", name: "RC U-drain, cast in situ", kind: "run", section: "Drainage", H: "internal depth (top of wall to invert)", top: "Top of drain", bottom: "Invert",
    params: [P("B", "Internal width", 0.6), P("t", "Wall thickness", 0.15), P("tb", "Base thickness", 0.15), P("bl", "Blinding thickness", 0.05), P("ws", "Working space each side", 0.3), P("s", "Side slope 1:", 0), P("kb", "Rebar in base, kg/m³", 90), P("kw", "Rebar in walls, kg/m³", 110)],
    parts: [
      { item: "Excavate for drain", unit: "m3", cut: true, W: "B+2*t", D: "H+tb+bl" },
      { item: "Lean concrete blinding under drain", unit: "m3", W: "B+2*t", D: "bl" },
      { item: "Concrete to drain base", unit: "m3", W: "B+2*t", D: "tb", rebar: "kb" },
      { item: "Concrete to drain walls", unit: "m3", W: "2*t", D: "H", rebar: "kw" },
      { item: "Formwork to drain walls (both faces)", unit: "m2", W: "4*H" },
      { item: "Formwork to edges of drain base", unit: "m2", W: "2*tb" },
    ] },
  { id: "drain-pc", name: "Precast U-drain", kind: "run", section: "Drainage", H: "internal depth (top of unit to invert)", top: "Top of drain", bottom: "Invert",
    params: [P("Wo", "Outside width of unit", 0.9), P("tu", "Base thickness of unit", 0.15), P("bed", "Lean concrete bedding", 0.1), P("ws", "Working space each side", 0.3), P("s", "Side slope 1:", 0)],
    parts: [
      { item: "Excavate for precast drain", unit: "m3", cut: true, W: "Wo", D: "H+tu+bed" },
      { item: "Lean concrete bedding to precast drain", unit: "m3", W: "Wo", D: "bed" },
      { item: "Supply and lay precast U-drain", unit: "m" },
    ] },
  { id: "culvert", name: "RC box culvert", kind: "run", section: "Drainage", H: "internal height", top: "Soffit", bottom: "Invert",
    params: [P("B", "Internal width", 1.5), P("t", "Wall thickness", 0.25), P("ts", "Top slab thickness", 0.25), P("tb", "Base thickness", 0.25), P("hh", "Haunch size (0 = none)", 0.15), P("nh", "Haunches: 2 top, 4 top and bottom", 4), P("bt", "Mass concrete benching in invert (0 = none)", 0), P("ch", "Invert channel, 1 = yes", 0), P("hc", "Hardcore under blinding (0 = none)", 0), P("cov", "Fill over top slab", 0.5), P("bl", "Blinding thickness", 0.075), P("ws", "Working space each side", 0.6), P("s", "Side slope 1:", 0), P("kc", "Rebar, kg/m³", 130)],
    parts: [
      { item: "Excavate for culvert", unit: "m3", cut: true, W: "B+2*t", D: "cov+ts+H+tb+bl+hc" },
      { item: "Hardcore under culvert", unit: "m3", W: "B+2*t", D: "hc" },
      { item: "Lean concrete blinding under culvert", unit: "m3", W: "B+2*t", D: "bl" },
      { item: "Concrete to culvert base", unit: "m3", W: "B+2*t", D: "tb", rebar: "kc" },
      { item: "Concrete to culvert walls", unit: "m3", W: "2*t", D: "H", rebar: "kc" },
      { item: "Concrete to culvert top slab", unit: "m3", W: "B+2*t", D: "ts", rebar: "kc" },
      { item: "Concrete to culvert haunches", unit: "m3", W: "nh*hh", D: "hh/2", rebar: "kc" },
      { item: "Mass concrete benching to culvert invert", unit: "m3", W: "B", D: "bt" },
      { item: "Formwork to culvert walls (both faces)", unit: "m2", W: "4*H-nh*hh" },
      { item: "Formwork to soffit of top slab", unit: "m2", W: "B-min(nh,2)*hh" },
      { item: "Formwork to culvert haunches", unit: "m2", W: "nh*hh*sqrt(2)" },
      { item: "Formwork to edges of base and top slab", unit: "m2", W: "2*(tb+ts)" },
      { item: "Invert channel to culvert", unit: "m", nos: "ch" },
    ] },
  { id: "rw-cant", name: "RC cantilever retaining wall", kind: "run", section: "Retaining wall", H: "stem height (top of base to top of wall)", top: "Top of wall", bottom: "Top of base",
    bottomToe: "Toe (underside of base)", HlvToe: "T-B-tb",
    params: [P("Bw", "Base width", 2.0), P("tb", "Base thickness", 0.35), P("ts", "Stem thickness", 0.25), P("heel", "Heel (behind stem)", 1.2), P("cov", "Ground over base in front", 0.5), P("bl", "Blinding thickness", 0.075), P("ws", "Working space each side", 0.6), P("s", "Side slope 1:", 0), P("g", "Granular drainage layer width", 0.3), P("sw", "Weephole spacing", 1.5), P("kb", "Rebar in base, kg/m³", 100), P("kw", "Rebar in stem, kg/m³", 120)],
    parts: [
      { item: "Excavate for retaining wall base", unit: "m3", cut: true, W: "Bw", D: "cov+tb+bl", sv: "Bw*(tb+bl)+ts*cov" },
      { item: "Lean concrete blinding under wall base", unit: "m3", W: "Bw", D: "bl" },
      { item: "Concrete to retaining wall base", unit: "m3", W: "Bw", D: "tb", rebar: "kb" },
      { item: "Concrete to retaining wall stem", unit: "m3", W: "ts", D: "H", rebar: "kw" },
      { item: "Formwork to wall stem (both faces)", unit: "m2", W: "2*H" },
      { item: "Formwork to edges of wall base", unit: "m2", W: "2*tb" },
      { item: "Waterproofing to back of stem", unit: "m2", W: "H-cov" },
      { item: "Granular drainage layer behind stem", unit: "m3", W: "g", D: "H-cov" },
      { item: "Filling behind wall over heel", unit: "m3", W: "heel-g", D: "H-cov" },
      { item: "Subsoil drain pipe behind wall", unit: "m" },
      { item: "Weepholes", unit: "nr", nos: "ceil(len/sw)", once: true },
    ] },
  { id: "sheetpile", name: "Sheet pile wall (ERSS)", kind: "run", section: "ERSS", H: "excavation depth retained", top: "Ground", bottom: "Formation",
    params: [P("emb", "Embedment below formation", 3.0), P("cut", "Pile cut-off above ground", 0.5)],
    parts: [{ item: "Sheet piles: supply, drive and extract", unit: "m2", W: "H+emb+cut" }] },
  { id: "sump", name: "Sump / catchpit / chamber, cast in situ", kind: "each", section: "Drainage", H: "internal depth (cover level to top of base)", top: "Cover level", bottom: "Top of base",
    params: [P("Li", "Internal length", 0.9), P("Wi", "Internal width", 0.9), P("t", "Wall thickness", 0.2), P("tb", "Base thickness", 0.2), P("bl", "Blinding thickness", 0.075), P("ws", "Working space all round", 0.3), P("s", "Side slope 1:", 0), P("kc", "Rebar, kg/m³", 110)],
    parts: [
      { item: "Excavate for sumps and chambers", unit: "m3", cut: true, L: "Li+2*t", W: "Wi+2*t", D: "H+tb+bl" },
      { item: "Lean concrete blinding under sumps and chambers", unit: "m3", L: "Li+2*t", W: "Wi+2*t", D: "bl" },
      { item: "Concrete to sump and chamber bases", unit: "m3", L: "Li+2*t", W: "Wi+2*t", D: "tb", rebar: "kc" },
      { item: "Concrete to sump and chamber walls", unit: "m3", L: "2*(Li+Wi+2*t)", W: "t", D: "H", rebar: "kc" },
      { item: "Formwork to sump and chamber walls (both faces)", unit: "m2", L: "2*(Li+Wi)+2*(Li+Wi+4*t)", W: "H" },
      { item: "Formwork to edges of sump and chamber bases", unit: "m2", L: "2*(Li+Wi+4*t)", W: "tb" },
      { item: "Cover / grating to sumps and chambers", unit: "nr", nos: "1" },
    ] },
];
export const typeById = (types, id) => (types || SECTION_TYPES).find(t => t.id === id) || SECTION_TYPES.find(t => t.id === id) || null;

const r3 = v => Math.round(v * 1000) / 1000, r4 = v => Math.round(v * 10000) / 10000;
const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;
/** H of a stretch end: typed H, else top level − bottom level. null when neither is given. */
export function endH(h, top, bottom) { const H = num(h); if (H != null) return H; const a = num(top), b = num(bottom); return a != null && b != null ? r4(a - b) : null; }
/** What the bottom level of a run (or set of chambers) is: the type's bottom, or its toe when the run takes toe levels. */
export const bottomOf = (type, run) => (run && run.lv === "toe" && type && type.bottomToe) || (type && type.bottom) || "";
/** H of a stretch end for a type and run: typed H, else from the two levels (top − bottom, or by HlvToe for toe levels). */
export function levelsH(type, run, h, top, bottom) {
  const H = num(h); if (H != null) return H; const a = num(top), b = num(bottom); if (a == null || b == null) return null;
  if (!(run && run.lv === "toe" && type && type.HlvToe)) return r4(a - b);
  const vars = { T: a, B: b }; for (const p of type.params) vars[p.k] = +p.v; return r4(evalExpr(type.HlvToe, vars));
}
/** Check a section type: every formula must evaluate with its dimensions (and H, len). Returns a list of problems. */
export function checkType(type) {
  const vars = { H: 1, len: 10 }; for (const p of type.params) vars[p.k] = num(p.v) ?? NaN; const out = [];
  for (const p of type.params) if (num(p.v) == null) out.push(`${p.label}: not a number`);
  for (const part of type.parts) for (const f of ["L", "W", "D", "nos", "sv"]) if (part[f] != null && part[f] !== "") { try { evalExpr(part[f], vars); } catch (e) { out.push(`${part.item}, ${f}: ${e.message}`); } }
  if (type.HlvToe) { try { evalExpr(type.HlvToe, { ...vars, T: 10, B: 5 }); } catch (e) { out.push(`H from the toe level: ${e.message}`); } }
  return out;
}
const simpson = (f, a, b) => (f(a) + 4 * f((a + b) / 2) + f(b)) / 6;
/**
 * Dims rows for a run: { ref, len (whole run), stretches: [{len, h1, h2, top1, bot1, top2, bot2, note}] }.
 * Each stretch gives one row per part: L = stretch length; W and D the stretch averages (Simpson), so L x W x D is the
 * exact volume for a straight change of depth (the side-slope wedge is taken on the average depth, as the QS sheets do).
 * Returns { rows, problems }. Rows carry run: ref and the build-up in working.
 */
export function runRows(type, run) {
  const rows = [], problems = [], base = {}; for (const p of type.params) base[p.k] = +p.v;
  const ws = +base.ws || 0, sl = +base.s || 0, tot = (run.stretches || []).reduce((a, s) => a + (num(s.len) || 0), 0);
  if (type.kind !== "run") return { rows, problems: ["not a run type"] };
  (run.stretches || []).forEach((st, k) => {
    let h1, h2; const len = num(st.len), label = `${run.ref || "run"} ${st.note || `stretch ${k + 1}`}`;
    try { h1 = levelsH(type, run, st.h1, st.top1, st.bot1); h2 = levelsH(type, run, st.h2, st.top2, st.bot2) ?? h1; } catch (e) { problems.push(`${label}: ${e.message}`); return; }
    if (!len || len <= 0) { problems.push(`${label}: no length`); return; } if (h1 == null) { problems.push(`${label}: no ${type.H} (type it, or the two levels)`); return; }
    const at = H => ({ ...base, H, len }); const ev = (e, H) => evalExpr(e, at(H)); const mean = e => simpson(H => ev(e, H), h1, h2);
    const toe = run.lv === "toe" && type.HlvToe && (num(st.h1) == null || num(st.h2) == null) ? `, H = ${type.top.toLowerCase()} − toe − base` : "";
    const hTxt = (h1 === h2 ? `H ${r3(h1)}` : `H ${r3(h1)} → ${r3(h2)}, average ${r3((h1 + h2) / 2)}`) + toe;
    for (const part of type.parts) {
      if (part.once) continue;
      try {
        const row = { item: part.item, unit: part.unit, section: type.section, desc: `${label}: ${hTxt}`, run: run.id, basis: "WORKED OUT", L: r3(len), W: "", D: "", nos: "", meas: "len" };
        if (part.unit === "m2" || part.unit === "m3") {
          if (part.unit === "m3") { const D = mean(part.D), V = simpson(H => ev(part.W, H) * ev(part.D, H), h1, h2); row.D = r4(D); row.W = r4(D ? V / D : ev(part.W, h1)); }
          else row.W = r4(mean(part.W));
        }
        if (part.unit === "nr") row.nos = part.nos ? Math.ceil(ev(part.nos, (h1 + h2) / 2) - 1e-9) : 1;
        if (part.unit === "m" && part.nos) row.nos = r4(ev(part.nos, (h1 + h2) / 2));
        if ((part.unit === "m3" && !(Math.abs(row.W * row.D) > 1e-9)) || (part.unit === "m2" && !(Math.abs(row.W) > 1e-9)) || ((part.unit === "nr" || part.unit === "m") && row.nos !== "" && !(Math.abs(row.nos) > 1e-9))) continue; // comes to nothing
        if (part.cut) { row.ws = ws || ""; row.slope = sl || ""; if (part.sv) row.sv = r3(len * mean(part.sv)); }
        row.working = `${type.name} × ${r3(len)} m (${hTxt}): ${part.unit === "m3" ? `W = ${part.W}, D = ${part.D}` : part.unit === "m2" ? `${part.W} per m` : part.unit === "m" ? "length" : `nos = ${part.nos}`}${part.cut && (ws || sl) ? `; working space ${ws} each side${sl ? `, slope 1:${sl} on the average depth` : ""}` : ""}${part.sv ? `; structure below ground ${part.sv} per m` : ""}`;
        rows.push(row);
        if (part.rebar && part.unit === "m3") { const kg = +base[part.rebar]; if (kg > 0) rows.push({ ...row, item: part.item.replace(/^Concrete/i, "Reinforcement"), unit: "t", factor: r4(kg / 1000), working: `${row.working}; reinforcement at ${kg} kg/m³ (allowance until the BBS)`, ws: "", slope: "", sv: undefined }); }
      } catch (e) { problems.push(`${label}, ${part.item}: ${e.message}`); }
    }
  });
  for (const part of type.parts) if (part.once) { try { const n = Math.ceil(evalExpr(part.nos || "1", { ...base, len: tot, H: 0 }) - 1e-9); rows.push({ item: part.item, unit: "nr", section: type.section, desc: `${run.ref || "run"}: ${r3(tot)} m`, run: run.id, basis: "WORKED OUT", nos: n, L: "", W: "", D: "", working: `${type.name}: nos = ${part.nos} over ${r3(tot)} m` }); } catch (e) { problems.push(`${part.item}: ${e.message}`); } }
  return { rows, problems };
}
/** Dims rows for chambers: { ref, items: [{ref, nos, h, top, bot}] }; chambers at the same depth share a row. */
export function eachRows(type, inst) {
  const rows = [], problems = [], base = {}; for (const p of type.params) base[p.k] = +p.v; const ws = +base.ws || 0, sl = +base.s || 0;
  const groups = new Map();
  for (const it of inst.items || []) { let h; try { h = levelsH(type, inst, it.h, it.top, it.bot); } catch (e) { problems.push(`${it.ref || inst.ref}: ${e.message}`); continue; } const n = num(it.nos) ?? 1; if (h == null) { problems.push(`${it.ref || inst.ref}: no ${type.H}`); continue; } const g = groups.get(h) || { h, nos: 0, refs: [] }; g.nos += n; if (it.ref) g.refs.push(it.ref); groups.set(h, g); }
  for (const g of groups.values()) { const vars = { ...base, H: g.h, len: 0 }, ev = e => evalExpr(e, vars), who = `${inst.ref || type.name}${g.refs.length ? " " + g.refs.join(", ") : ""}: H ${r3(g.h)}`;
    for (const part of type.parts) { try {
      const row = { item: part.item, unit: part.unit, section: type.section, desc: who, run: inst.id, basis: "WORKED OUT", nos: g.nos, L: "", W: "", D: "", meas: part.cut ? "rect" : undefined };
      if (part.unit === "nr") row.nos = g.nos * (part.nos ? ev(part.nos) : 1); else { row.L = r3(ev(part.L)); if (part.unit !== "m") row.W = r4(ev(part.W)); if (part.unit === "m3") row.D = r4(ev(part.D)); }
      if (part.unit === "nr" ? !(Math.abs(row.nos) > 1e-9) : !(Math.abs(row.L * (part.unit === "m" ? 1 : row.W) * (part.unit === "m3" ? row.D : 1)) > 1e-9)) continue; // comes to nothing
      if (part.cut) { row.ws = ws || ""; row.slope = sl || ""; if (part.sv) row.sv = r3(g.nos * ev(part.sv)); }
      row.working = `${type.name}, ${g.nos} nos at H ${r3(g.h)}: ${["L", "W", "D"].filter(f => part[f]).map(f => `${f} = ${part[f]}`).join(", ") || (part.unit === "nr" ? "count" : "")}${part.cut && (ws || sl) ? `; working space ${ws} all round${sl ? `, slope 1:${sl}` : ""}` : ""}`;
      rows.push(row);
      if (part.rebar && part.unit === "m3") { const kg = +base[part.rebar]; if (kg > 0) rows.push({ ...row, item: part.item.replace(/^Concrete/i, "Reinforcement"), unit: "t", factor: r4(kg / 1000), working: `${row.working}; reinforcement at ${kg} kg/m³ (allowance until the BBS)`, ws: "", slope: "", meas: undefined }); }
    } catch (e) { problems.push(`${who}, ${part.item}: ${e.message}`); } } }
  return { rows, problems };
}
