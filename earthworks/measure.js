// KKL take-off measuring core: picking geometry off a drawing's own line work and turning it into dims rows.
// Pure functions, no DOM. Coordinates are page points unless a function says metres. Used by takeoff.html and tests.

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function polylineLength(pts, closed = false) { let s = 0; for (let i = 0; i + 1 < pts.length; i++) s += dist(pts[i], pts[i + 1]); if (closed && pts.length > 2) s += dist(pts[pts.length - 1], pts[0]); return s; }
export function ringArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
export function inRing(x, y, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export function centroid(pts) { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; }
function pointSeg(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0; const px = a[0] + dx * t, py = a[1] + dy * t; return { d: Math.hypot(x - px, y - py), x: px, y: py, t }; }

/** Grid index over path vertices and segments for snapping and picking. cell in points. */
export function buildIndex(paths, cell = 40) {
  const grid = new Map(); const key = (cx, cy) => cx + "," + cy;
  paths.forEach((p, pi) => { const b = p.bbox; for (let cx = Math.floor(b.x0 / cell); cx <= Math.floor(b.x1 / cell); cx++) for (let cy = Math.floor(b.y0 / cell); cy <= Math.floor(b.y1 / cell); cy++) { const k = key(cx, cy); (grid.get(k) || grid.set(k, []).get(k)).push(pi); } });
  const near = (x, y, r) => { const out = new Set(); for (let cx = Math.floor((x - r) / cell); cx <= Math.floor((x + r) / cell); cx++) for (let cy = Math.floor((y - r) / cell); cy <= Math.floor((y + r) / cell); cy++) for (const pi of grid.get(key(cx, cy)) || []) out.add(pi); return out; };
  return { paths, near, cell };
}
/** Snap a point to the nearest drawing vertex within tol, else the nearest point on a line within tol, else itself. */
export function snap(index, x, y, tol = 6) {
  let best = null;
  for (const pi of index.near(x, y, tol)) { const p = index.paths[pi]; for (const v of p.pts) { const d = Math.hypot(v[0] - x, v[1] - y); if (d <= tol && (!best || d < best.d)) best = { d, x: v[0], y: v[1], kind: "vertex", path: pi }; } }
  if (best) return best;
  for (const pi of index.near(x, y, tol)) { const p = index.paths[pi]; const n = p.pts.length; for (let i = 0; i < n - 1 + (p.closed ? 1 : 0); i++) { const s = pointSeg(x, y, p.pts[i], p.pts[(i + 1) % n]); if (s.d <= tol && (!best || s.d < best.d)) best = { d: s.d, x: s.x, y: s.y, kind: "edge", path: pi }; } }
  return best || { d: 0, x, y, kind: "free", path: -1 };
}
/** Smallest closed outline that contains the point (click inside a shape to take it). opts: {minArea, maxArea, pen}. */
export function shapeAt(index, x, y, opts = {}) {
  const minArea = opts.minArea ?? 4, maxArea = opts.maxArea ?? Infinity; let best = -1;
  for (const pi of index.near(x, y, 0.01)) { const p = index.paths[pi]; if (!p.closed || p.pts.length < 3 || p.area < minArea || p.area > maxArea) continue; if (opts.pen && p.pen.key !== opts.pen) continue; const b = p.bbox; if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue; if (inRing(x, y, p.pts) && (best < 0 || p.area < index.paths[best].area)) best = pi; }
  return best;
}
/** Nearest path to the point within tol (for picking a drawn line). Returns path index or -1. */
export function pathNear(index, x, y, tol = 6, opts = {}) {
  let best = -1, bd = tol;
  for (const pi of index.near(x, y, tol)) { const p = index.paths[pi]; if (opts.pen && p.pen.key !== opts.pen) continue; const n = p.pts.length; for (let i = 0; i < n - 1 + (p.closed ? 1 : 0); i++) { const s = pointSeg(x, y, p.pts[i], p.pts[(i + 1) % n]); if (s.d <= bd) { bd = s.d; best = pi; } } }
  return best;
}
/**
 * A run: starting from one drawn line, follow lines of the same pen that join end to end (within joinTol) while the
 * junction is unambiguous (exactly one continuation). CAD drains and kerbs are drawn as many short segments; this
 * returns them as one polyline. Returns {paths:[indices], pts:[[x,y]], length}.
 */
export function runFrom(index, start, joinTol = 1.5) {
  const P = index.paths; const s = P[start]; if (!s || s.closed) return { paths: start >= 0 && s ? [start] : [], pts: s ? s.pts.slice() : [], length: s ? s.length ?? polylineLength(s.pts, s.closed) : 0 };
  const used = new Set([start]); let pts = s.pts.slice();
  const extend = atEnd => {
    for (;;) {
      const tip = atEnd ? pts[pts.length - 1] : pts[0]; const cands = [];
      for (const pi of index.near(tip[0], tip[1], joinTol)) { if (used.has(pi)) continue; const q = P[pi]; if (q.closed || q.pen.key !== s.pen.key || q.pts.length < 2) continue; const d0 = dist(q.pts[0], tip), d1 = dist(q.pts[q.pts.length - 1], tip); if (d0 <= joinTol) cands.push({ pi, rev: false }); else if (d1 <= joinTol) cands.push({ pi, rev: true }); }
      if (cands.length !== 1) return;
      const c = cands[0]; used.add(c.pi); let add = P[c.pi].pts.slice(); if (c.rev) add.reverse(); add = add.slice(1);
      pts = atEnd ? pts.concat(add) : add.reverse().concat(pts);
    }
  };
  extend(true); extend(false);
  return { paths: [...used], pts, length: polylineLength(pts) };
}
/** Rotation-independent signature of a closed outline: vertex count, area, perimeter and sorted side lengths. */
export function shapeSignature(p) { const n = p.pts.length; const sides = []; for (let i = 0; i < n; i++) sides.push(dist(p.pts[i], p.pts[(i + 1) % n])); sides.sort((a, b) => a - b); return { n, area: p.area, perim: sides.reduce((a, b) => a + b, 0), sides }; }
/**
 * Every closed outline on the sheet that matches the reference shape: same pen (unless anyPen), same vertex count,
 * area, perimeter and side lengths within tol (fraction). Rotated and mirrored copies match. Returns path indices,
 * the reference included. Nested duplicates (the same outline drawn twice) are returned once.
 */
export function similarShapes(index, ref, opts = {}) {
  const tol = opts.tol ?? 0.02; const R = index.paths[ref]; if (!R || !R.closed) return []; const S = shapeSignature(R); const out = [];
  const close = (a, b) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-9) + 0.05;
  index.paths.forEach((p, pi) => {
    if (!p.closed || p.pts.length !== S.n) return; if (!opts.anyPen && p.pen.key !== R.pen.key) return; if (!close(p.area, S.area)) return;
    const s = shapeSignature(p); if (!close(s.perim, S.perim)) return; for (let i = 0; i < S.n; i++) if (!close(s.sides[i], S.sides[i])) return;
    const c = centroid(p.pts); if (out.some(o => { const d = centroid(index.paths[o].pts); return Math.hypot(d[0] - c[0], d[1] - c[1]) < 0.5; })) return;
    out.push(pi);
  });
  return out;
}
/** Bounding dimensions of an outline along its longest side (so a rotated rectangle still reads L x W). Page points. */
export function orientedSize(pts) {
  let best = null; const n = pts.length;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; const L = dist(a, b); if (L < 1e-9) continue; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) best = { A, L: Math.max(u1 - u0, v1 - v0), W: Math.min(u1 - u0, v1 - v0) }; }
  return best ? { L: best.L, W: best.W } : { L: 0, W: 0 };
}

// ---------------- dims rows: the QS's timesing x dimension x squaring ----------------
export const UNITS = ["nr", "m", "m2", "m3", "t", "item"];
const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;
/**
 * Open-cut build-up for a pit or trench, the way KKL's earthwork sheets square it: the net hole, a working-space strip round it,
 * and a side-slope wedge outside that. row: {nos, L, W, area, P, D, ws, slope, meas}; ws = working space each side (m),
 * slope = horizontal run per 1 vertical (1.5 for 1:1.5), P = measured perimeter for an outline that is not L x W.
 *   pit    : strip centre line = P + 4 ws; strip area = that x ws; slope offset = D x slope;
 *            wedge centre line = strip centre line + 4 (offset + ws); wedge plan = that x offset; wedge volume = 0.5 x D x wedge plan
 *   trench : (row measured as a length) both sides, ends ignored: strip = L x 2 ws; wedge plan = L x 2 offset
 * Returns per-one figures {trench, plan, P, strip, offset, wedge} or null when a needed dimension is missing.
 */
export function openCut(row) {
  const L = num(row.L), W = num(row.W), A = num(row.area), D = num(row.D) ?? 0, ws = num(row.ws) || 0, s = num(row.slope) || 0, trench = row.meas === "len";
  const plan = A != null ? A : (L != null && W != null ? L * W : null); if (plan == null) return null;
  const P = trench ? L : (num(row.P) ?? (A == null ? 2 * (L + W) : null)); if (P == null) return null;
  const offset = D * s, strip = trench ? P * 2 * ws : (P + 4 * ws) * ws, wedge = trench ? P * 2 * offset : (P + 4 * ws + 4 * (offset + ws)) * offset;
  return { trench, plan, P, strip, offset, wedge };
}
const cut = row => (num(row.ws) || num(row.slope)) ? true : false;
/**
 * Quantity of one dims row, the way a QS squares it. row: {nos, L, W, D, area, factor, unit, deduct} and, for open cut, {ws, slope, P}.
 *   nr  : nos x factor                         m  : nos x L x factor
 *   m2  : nos x (area or L x W) x factor       m3 : nos x (area or L x W) x D x factor   (t: as m3, factor = density)
 * With working space: m2 adds the strip; m3 adds strip x D and, with a slope, the wedge (see openCut).
 * Blank nos and factor count as 1. A missing dimension the unit needs gives null (incomplete row). deduct flips the sign.
 */
export function rowQty(row) {
  const nos = num(row.nos) ?? 1, f = num(row.factor) ?? 1, L = num(row.L), W = num(row.W), D = num(row.D), A = num(row.area); let q;
  const plan = A != null ? A : (L != null && W != null ? L * W : null), oc = cut(row) && (row.unit === "m2" || row.unit === "m3") ? openCut(row) : undefined;
  switch (row.unit) {
    case "nr": case "item": q = nos * f; break;
    case "m": q = L == null ? null : nos * L * f; break;
    case "m2": q = plan == null || oc === null ? null : nos * (plan + (oc ? oc.strip : 0)) * f; break;
    case "m3": q = plan == null || D == null || oc === null ? null : nos * (plan * D + (oc ? oc.strip * D + 0.5 * D * oc.wedge : 0)) * f; break;
    case "t": q = plan == null || D == null ? null : nos * plan * D * f; break;
    default: q = null;
  }
  return q == null ? null : (row.deduct ? -q : q);
}
/** Net, working-space and slope volumes of an m3 row (before factor and sign), for showing the build-up; null when incomplete. */
export function cutParts(row) {
  const nos = num(row.nos) ?? 1, D = num(row.D), oc = openCut(row); if (oc == null || D == null) return null;
  const net = nos * oc.plan * D, wsVol = nos * oc.strip * D, slopeVol = nos * 0.5 * D * oc.wedge; return { net, wsVol, slopeVol, total: net + wsVol + slopeVol };
}
/**
 * The same quantity as an Excel formula over a row's cells; cols maps field -> column letter, r is the row number.
 * Open-cut rows also need cols.P, cols.ws and cols.slope.
 */
export function rowFormula(row, cols, r) {
  const c = k => cols[k] + r; const one = k => `IF(${c(k)}="",1,${c(k)})`; const plan = `IF(${c("area")}<>"",${c("area")},${c("L")}*${c("W")})`; const sign = row.deduct ? "-" : "";
  const oc = cut(row) && cols.ws && cols.slope && cols.P && (row.unit === "m2" || row.unit === "m3");
  const per = row.meas === "len" ? c("L") : `IF(${c("P")}<>"",${c("P")},(${c("L")}+${c("W")})*2)`;
  const strip = row.meas === "len" ? `${per}*2*${c("ws")}` : `(${per}+4*${c("ws")})*${c("ws")}`, off = `${c("D")}*${c("slope")}`;
  const wedge = row.meas === "len" ? `${per}*2*${off}` : `(${per}+4*${c("ws")}+4*(${off}+${c("ws")}))*${off}`;
  switch (row.unit) {
    case "nr": case "item": return `=${sign}${one("nos")}*${one("factor")}`;
    case "m": return `=${sign}${one("nos")}*${c("L")}*${one("factor")}`;
    case "m2": return oc ? `=${sign}${one("nos")}*(${plan}+${strip})*${one("factor")}` : `=${sign}${one("nos")}*${plan}*${one("factor")}`;
    case "m3": if (oc) return `=${sign}${one("nos")}*(${plan}*${c("D")}+${strip}*${c("D")}+0.5*${c("D")}*${wedge})*${one("factor")}`; // falls through
    case "t": return `=${sign}${one("nos")}*${plan}*${c("D")}*${one("factor")}`;
    default: return "";
  }
}
/**
 * A typed dimension: a number, or the simple arithmetic a QS uses to build one up ("1.5+0.3+0.05", "2 x 3.6", "(103.2-98.5)+0.35").
 * Returns { value, expr } where expr is the build-up (null for a plain number), or null when the text is not arithmetic.
 */
export function calcCell(text) {
  const s = String(text ?? "").trim().replace(/^=/, "").replace(/[x×]/gi, "*").replace(/\s+/g, "");
  if (!s || !/^[\d.+\-*/()]+$/.test(s)) return null;
  let i = 0;
  const factor = () => { if (s[i] === "-") { i++; return -factor(); } if (s[i] === "+") { i++; return factor(); } if (s[i] === "(") { i++; const v = sum(); if (s[i] !== ")") throw 0; i++; return v; } const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0]; };
  const term = () => { let v = factor(); while (s[i] === "*" || s[i] === "/") { const op = s[i++], w = factor(); v = op === "*" ? v * w : v / w; } return v; };
  const sum = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const op = s[i++], w = term(); v = op === "+" ? v + w : v - w; } return v; };
  let v; try { v = sum(); } catch (e) { return null; }
  if (i !== s.length || !Number.isFinite(v)) return null;
  return { value: Math.round(v * 1e6) / 1e6, expr: /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? null : s };
}
/** Totals by item: [{item, unit, qty, rows, incomplete}] in first-seen order. An item is section + description + unit. */
export function abstract(rows) {
  const map = new Map();
  for (const r of rows) { const key = [r.section || "", r.item || "", r.unit || ""].join("\u0001"); const e = map.get(key) || { section: r.section || "", item: r.item || "", unit: r.unit || "", qty: 0, rows: 0, incomplete: 0 }; const q = rowQty(r); if (q == null) e.incomplete++; else e.qty += q; e.rows++; map.set(key, e); }
  return [...map.values()];
}
/** Sizes written on drawings and schedules: '600x600', '1200 x 900 x 600', '2.0m x 1.5m', 'Ø450', '300 DIA'. mm unless a unit says m. Returns metres. */
export function parseSizeText(str) {
  const s = String(str || ""); const m = /(\d+(?:\.\d+)?)\s*(mm|m)?\s*[xX×]\s*(\d+(?:\.\d+)?)\s*(mm|m)?(?:\s*[xX×]\s*(\d+(?:\.\d+)?)\s*(mm|m)?)?/.exec(s);
  const toM = (v, u, hint) => { v = +v; const unit = u || hint; if (unit === "m") return v; if (unit === "mm") return v / 1000; return v >= 50 ? v / 1000 : v; };
  if (m) { const hint = m[2] || m[4] || m[6] || null; const dims = [toM(m[1], m[2], hint), toM(m[3], m[4], hint)]; if (m[5]) dims.push(toM(m[5], m[6], hint)); return { kind: "box", dims }; }
  const d = /(?:Ø|ø|DIA\.?\s*|\bD)(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:mm\s*)?(?:Ø|ø|DIA\b)/i.exec(s); if (d) { const v = +(d[1] || d[2]); return { kind: "dia", dims: [v >= 50 ? v / 1000 : v] }; }
  return null;
}
/** Every scale written on the sheet ('1:100', 'SCALE 1 : 200'), with where it is written; several mean several viewports. */
export function scalesOnSheet(items) {
  const out = []; for (const it of items) { const re = /\b1\s*:\s*(\d{2,5})\b/g; let m; while ((m = re.exec(it.str || ""))) { const n = +m[1]; if (n >= 10 && n <= 20000) out.push({ scale: n, x: it.x, y: it.y, text: it.str.trim() }); } }
  const counts = {}; for (const o of out) counts[o.scale] = (counts[o.scale] || 0) + 1; return { all: out, distinct: Object.keys(counts).map(Number).sort((a, b) => a - b), counts };
}

// ---------- find items: scan a sheet once and list what is on it ----------
/** Mark-like labels on drawings: PC1, MH12, SP3A, D1. Returns {tag, prefix} or null. */
export function tagOf(str) { const s = String(str || "").trim().toUpperCase(); const m = /^([A-Z]{1,4})(\d{1,3}[A-Z]?)$/.exec(s); return m ? { tag: s, prefix: m[1] } : null; }
/** Middle of a text item (PDF user space; the item's x, y is the start of its baseline). */
export function textCentre(it) { const a = it.angle || 0, w = it.width || 0, h = it.height || it.size || 0; return [it.x + Math.cos(a) * w / 2 - Math.sin(a) * h / 2, it.y + Math.sin(a) * w / 2 + Math.cos(a) * h / 2]; }
/**
 * Schedule rows: a mark followed on the same line by a size and/or a number of nos ('PC1 | 1500 x 1500 x 1000 | SSL -0.300 | 12').
 * Returns [{tag, item (index of the mark's text), size: [m...] | null, nos | null, cells: [text]}].
 */
export function scheduleRows(items) {
  const out = []; const cells = items.map((it, i) => ({ i, it, c: textCentre(it), s: String(it.str || "").trim() })).filter(t => t.s);
  for (const t of cells) {
    const tg = tagOf(t.s); if (!tg) continue; const h = Math.max(t.it.size || 0, t.it.height || 0, 4);
    const row = cells.filter(o => o !== t && Math.abs(o.c[1] - t.c[1]) < 0.6 * h && o.c[0] > t.c[0] && o.c[0] - t.c[0] < 60 * h).sort((a, b) => a.c[0] - b.c[0]);
    if (!row.length || row.some(o => tagOf(o.s)?.prefix === tg.prefix)) continue;
    const sz = row.map(o => parseSizeText(o.s)).find(p => p && p.dims.length >= 2) || null; const last = row[row.length - 1].s; const nos = /^\d{1,3}$/.test(last) && +last > 0 ? +last : null;
    if (sz || (nos != null && row.length >= 2)) out.push({ tag: tg.tag, item: t.i, size: sz ? sz.dims : null, nos, cells: row.map(o => o.s) });
  }
  return out;
}
/**
 * Everything worth taking off a sheet, found in one pass, for the QS to confirm rather than hunt for:
 *  shapes — closed outlines grouped into identical copies (same pen, same shape, any rotation), with the label next to
 *           them (PC1, MH3), their size, and checks against the labels and the schedule;
 *  lines  — line work grouped by pen (colour / weight / dashed), with total length and the nearest note (e.g. '600 x 600 U-DRAIN');
 *  tags   — every label on the sheet with how many times it appears outside the schedule.
 * All lengths in page points; multiply by the sheet scale. opts: {minArea (pt², default 4), maxArea, tol (0.02), limit (60)}.
 */
export function findItems(index, items = [], opts = {}) {
  const P = index.paths, tol = opts.tol ?? 0.02, minArea = opts.minArea ?? 4, maxArea = opts.maxArea ?? Infinity, limit = opts.limit ?? 60;
  const close = (a, b) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-9) + 0.05;
  const sched = scheduleRows(items), schedItem = new Set(sched.map(s => s.item));
  const labels = []; items.forEach((it, i) => { const tg = tagOf(it.str); if (tg && !schedItem.has(i)) labels.push({ i, ...tg, c: textCentre(it), h: Math.max(it.size || 0, it.height || 0, 4) }); });
  // 1. identical closed outlines
  const buckets = new Map(), groups = [];
  P.forEach((p, pi) => {
    if (!p.closed || p.pts.length < 3 || p.area < minArea || p.area > maxArea) return;
    const key = p.pen.key + "|" + p.pts.length; let list = buckets.get(key); if (!list) buckets.set(key, list = []);
    const s = shapeSignature(p); let g = list.find(g => close(g.sig.area, s.area) && close(g.sig.perim, s.perim) && g.sig.sides.every((v, i) => close(v, s.sides[i])));
    if (!g) { g = { sig: s, ref: pi, pen: p.pen, members: [], cents: [] }; list.push(g); groups.push(g); }
    const c = centroid(p.pts); if (g.cents.some(d => Math.hypot(d[0] - c[0], d[1] - c[1]) < 0.5)) return; g.members.push(pi); g.cents.push(c);
  });
  // label each copy: every mark goes to the copy whose centre is nearest, if it sits inside it or just beside it
  const sizeOf = new Map(groups.map(g => [g, orientedSize(P[g.ref].pts)])); const memberOf = new Map(); groups.forEach(g => g.members.forEach((pi, k) => memberOf.set(pi, { g, c: g.cents[k] })));
  const owner = new Map(), usedLabel = new Map();
  for (const l of labels) { let best = null;
    for (const pi of index.near(l.c[0], l.c[1], 40 + 2 * l.h)) { const m = memberOf.get(pi); if (!m) continue; const o = sizeOf.get(m.g), reach = o.L / 2 + 0.5 * o.W + 6 + l.h; const d = Math.hypot(l.c[0] - m.c[0], l.c[1] - m.c[1]); if (d <= reach && (!best || d < best.d)) best = { d, pi }; }
    if (best && best.d < (owner.get(best.pi)?.d ?? Infinity)) owner.set(best.pi, { d: best.d, l }); }
  const shapes = groups.map(g => {
    const R = P[g.ref], o = sizeOf.get(g);
    const tags = g.members.map(pi => owner.get(pi)?.l || null);
    const counts = {}; for (const t of tags) if (t) counts[t.prefix] = (counts[t.prefix] || 0) + 1;
    const prefix = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null; const names = [...new Set(tags.filter(t => t && t.prefix === prefix).map(t => t.tag))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const n = R.pts.length, area = R.area; const shape = n === 4 && Math.abs(o.L * o.W - area) <= 0.01 * area ? "rect" : n >= 12 && Math.abs(area - Math.PI * o.L * o.L / 4) <= 0.04 * area && o.L - o.W <= 0.04 * o.L ? "circle" : "outline";
    const dia = shape === "circle" ? 2 * Math.max(...R.pts.map(q => dist(q, centroid(R.pts)))) : 0; // vertices sit on the circle; across flats reads short
    return { kind: "shape", ref: g.ref, members: g.members, count: g.members.length, pen: g.pen, shape, L: dia || o.L, W: dia || o.W, area, perim: g.sig.perim, prefix, names, label: names.length === 1 ? names[0] : names.length ? `${prefix} (${names[0]}–${names[names.length - 1]})` : "", tagged: tags.filter(t => t && t.prefix === prefix).length, labelItems: tags.map(t => t ? t.i : -1), checks: [] };
  });
  // checks: labels on the sheet, and the schedule, against the outlines found
  for (const s of shapes) {
    if (!s.prefix) continue; for (const i of s.labelItems) if (i >= 0) usedLabel.set(i, (usedLabel.get(i) || 0) + 1);
    const onSheet = labels.filter(l => s.names.length === 1 ? l.tag === s.names[0] : l.prefix === s.prefix).length;
    if (s.count > 1 && s.tagged < s.count) s.checks.push(`${s.count - s.tagged} of ${s.count} have no ${s.prefix} label beside them`);
    if (onSheet !== s.tagged && s.names.length === 1) s.checks.push(`${onSheet} ${s.label} labels on the sheet but ${s.tagged} labelled outlines — check for one drawn differently or missing`);
    const row = s.names.length === 1 ? sched.find(r => r.tag === s.names[0]) : null;
    if (row) { s.schedule = row; if (row.nos != null && row.nos !== s.count) s.checks.push(`schedule says ${row.nos} nos, ${s.count} found on plan`); }
  }
  shapes.sort((a, b) => (b.prefix ? 1 : 0) - (a.prefix ? 1 : 0) || b.count - a.count || b.area - a.area);
  // 2. line work by pen, with the nearest note
  const pens = new Map();
  P.forEach((p, pi) => { if (p.closed || p.pts.length < 2) return; const len = p.length || polylineLength(p.pts); if (len < 1) return; let e = pens.get(p.pen.key); if (!e) pens.set(p.pen.key, e = { kind: "line", pen: p.pen, paths: [], length: 0, note: null }); e.paths.push(pi); e.length += len; });
  items.forEach((it, i) => { const s = String(it.str || "").trim(); if (s.length < 3 || tagOf(s) || !/[A-Za-z]/.test(s) || /^[A-Z]{0,4}\.?\s*[+-]?\d+(\.\d+)?\s*[A-Z]{0,4}$/i.test(s)) return; const c = textCentre(it), r = Math.max(it.size || 0, 4) * 4; for (const pi of index.near(c[0], c[1], r + (it.width || 0) / 2)) { const p = P[pi]; if (p.closed) continue; const e = pens.get(p.pen.key); if (!e) continue; for (let k = 0; k + 1 < p.pts.length; k++) { const d = pointSeg(c[0], c[1], p.pts[k], p.pts[k + 1]).d - (it.width || 0) / 2; if (d <= r && (!e.note || d < e.note.d)) e.note = { d, text: s, item: i }; } } });
  const lines = [...pens.values()].map(e => ({ ...e, size: e.note ? ((z, t) => z && (z.kind === "box" || /Ø|ø|DIA/i.test(t)) ? z : null)(parseSizeText(e.note.text), e.note.text) : null, note: e.note ? e.note.text : "", tag: e.note ? (/\(([A-Z]{1,4}\d{1,3}[A-Z]?)\)/.exec(e.note.text) || [])[1] || "" : "" })).sort((a, b) => b.length - a.length);
  // 3. labels
  const tagMap = new Map(); for (const l of labels) { let e = tagMap.get(l.tag); if (!e) tagMap.set(l.tag, e = { kind: "tag", tag: l.tag, prefix: l.prefix, count: 0, items: [], onShapes: 0 }); e.count++; e.items.push(l.i); if (usedLabel.has(l.i)) e.onShapes++; }
  const tags = [...tagMap.values()].map(t => ({ ...t, schedule: sched.find(r => r.tag === t.tag) || null })).sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));
  return { shapes: shapes.slice(0, limit), lines: lines.slice(0, limit), tags, schedule: sched };
}
