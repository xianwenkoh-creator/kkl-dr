// pdf.js helpers shared by the browser app and the node tests: text items and small-path markers in page user space.
/**
 * Text items {str, x, y, width, height, size, angle (degrees)} with x,y the start of the baseline. Text that AutoCAD drew
 * as strokes in an SHX font comes from its 'AutoCAD SHX Text' comments (see shxTextItems) and carries shx: true, the
 * colour of its strokes and, where a '+' survey marker sits at one end, the marker as point {x, y}. Pass the page's
 * geometry (pageGeometry) to place that text from its strokes; its markers are then cleaned of the letter strokes.
 */
export async function pageTextItems(page, geom) {
  const tc = await page.getTextContent();
  const items = joinFragments(tc.items.filter(i => typeof i.str === "string").map(i => { const [a, b, , , e, f] = i.transform; return { str: i.str, x: e, y: f, width: i.width, height: i.height, size: Math.hypot(a, b), angle: Math.atan2(b, a) * 180 / Math.PI }; }));
  let annots = []; try { annots = await page.getAnnotations(); } catch (e) { annots = []; }
  if (annots.some(isShxAnnotation)) {
    const r = shxTextItems(annots, geom); items.push(...r.items);
    if (geom) { geom.rawMarkers = geom.rawMarkers || geom.markers; geom.markers = r.markers; geom.crosses = r.crosses; }
  }
  return items;
}

/**
 * Some plot drivers (MicroStation among them) write a number glyph by glyph: '23.415' up a long-section table comes out as
 * '1', '6', '.', '037', each its own item. Items on one baseline (same angle, same line across it) whose ends touch or
 * overlap are joined into one, in reading order. Only short pieces (three characters or fewer each) join: whole labels that
 * happen to touch ('13.05' against '13.06' on a survey) stay apart, and separate words keep the gap of a space between them.
 */
export function joinFragments(items) {
  const out = [], groups = new Map();                                  // [original index, item]: the result keeps the PDF's reading order
  items.forEach((it, i) => { if (!(it.str && it.str.trim())) { out.push([i, it]); return; } const a = Math.round((it.angle || 0) * 2) / 2; (groups.get(a) || groups.set(a, []).get(a)).push([i, it]); });
  for (const [ang, g] of groups) {
    const r = ang * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r);
    const P = g.map(([i, it]) => ({ i, it, s: it.x * ux + it.y * uy, t: -it.x * uy + it.y * ux, w: Math.max(0, it.width || 0), z: it.size || 1 })).sort((a, b) => a.t - b.t || a.s - b.s);
    const lines = []; for (const q of P) { const L = lines[lines.length - 1]; if (L && Math.abs(q.t - L.t) <= 0.3 * Math.min(q.z, L.z)) L.q.push(q); else lines.push({ t: q.t, z: q.z, q: [q] }); }
    for (const L of lines) {
      L.q.sort((a, b) => a.s - b.s); let cur = null;
      const flush = () => { if (!cur) return; out.push([cur.i, cur.n === 1 ? cur.first.it : { ...cur.first.it, str: cur.str, width: cur.end - cur.first.s, size: cur.size, joined: cur.n }]); cur = null; };
      for (const q of L.q) {
        const gap = cur ? q.s - cur.end : Infinity, z = cur ? Math.min(cur.size, q.z) : q.z;
        if (cur && gap <= 0.12 * z && gap >= -0.6 * z && cur.last <= 3 && q.it.str.trim().length <= 3) { cur.str += q.it.str; cur.end = Math.max(cur.end, q.s + q.w); cur.n++; cur.i = Math.min(cur.i, q.i); cur.last = q.it.str.trim().length; if (/\d/.test(q.it.str)) cur.size = Math.min(cur.size, q.z); continue; }
        flush(); cur = { first: q, i: q.i, str: q.it.str, end: q.s + q.w, n: 1, size: q.z, last: q.it.str.trim().length };
      }
      flush();
    }
  }
  return out.sort((a, b) => a[0] - b[0]).map(e => e[1]);
}

/**
 * The markups on a page: PDF annotations a person added on top of the drawing (Bluebeam or Acrobat measurements,
 * clouds, notes, stamps), not links, form fields, pop-ups or AutoCAD's SHX text comments.
 * Returns [{type, text, rect:[x0,y0,x1,y1]}]; text is the markup's own contents (a measurement such as '38.50 m').
 */
export async function pageMarkups(page) {
  let annots = []; try { annots = await page.getAnnotations(); } catch (e) { return []; }
  return annots.filter(a => a && !/^(Link|Popup|Widget)$/.test(a.subtype || "") && !isShxAnnotation(a))
    .map(a => { const r = (a.rect || [0, 0, 0, 0]).map(Number); return { type: a.subtype || "", text: String(a.contentsObj?.str ?? a.contents ?? "").replace(/\s+/g, " ").trim(), rect: [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])] }; });
}

// ---------------- AutoCAD SHX text ----------------
/** The comments AutoCAD adds for text in SHX fonts ('Include SHX text as comments'): the string in Contents, the box as Rect. */
export function isShxAnnotation(a) { const t = a?.titleObj?.str ?? a?.title ?? ""; return /SHX\s*Text/i.test(String(t)) && Array.isArray(a?.rect) && a.rect.length === 4; }
/** '+' survey markers: two short straight strokes of about the same length crossing at right angles at their middles. */
export function findCrosses(paths, opts = {}) {
  const minL = opts.minL ?? 1.5, maxL = opts.maxL ?? 12, C = 4, grid = new Map(), segs = [];
  for (const p of paths) { if (p.pts.length !== 2 || p.closed) continue; const [a, b] = p.pts; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L >= minL && L <= maxL)) continue;
    const s = { p, L, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, dx: (b[0] - a[0]) / L, dy: (b[1] - a[1]) / L }; segs.push(s); const k = Math.floor(s.mx / C) + "," + Math.floor(s.my / C); (grid.get(k) || grid.set(k, []).get(k)).push(s); }
  const used = new Set(), out = [];
  for (const s of segs) {
    if (used.has(s)) continue; let best = null, bd = Infinity; const i0 = Math.floor(s.mx / C), j0 = Math.floor(s.my / C);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const t of grid.get(i + "," + j) || []) {
      if (t === s || used.has(t) || Math.abs(s.dx * t.dx + s.dy * t.dy) > 0.15) continue; const r = t.L / s.L; if (r > 1.6 || r < 1 / 1.6) continue;
      const d = Math.hypot(s.mx - t.mx, s.my - t.my); if (d <= Math.max(0.8, 0.15 * Math.min(s.L, t.L)) && d < bd) { best = t; bd = d; } }
    if (best) { used.add(s); used.add(best); out.push({ x: (s.mx + best.mx) / 2, y: (s.my + best.my) / 2, size: (s.L + best.L) / 2, rgb: s.p.pen?.rgb || "", paths: [s.p, best.p] }); }
  }
  return out;
}
/**
 * AutoCAD draws text in SHX fonts as strokes, so getTextContent finds none of it, and adds each string as a comment
 * titled 'AutoCAD SHX Text' whose Rect is the axis-aligned box of the lettering. This turns those comments into text
 * items shaped like pageTextItems': the strokes inside each box in the colour that has most of them give the angle (the
 * axis along which the lettering is lowest), a decimal point gives the side the baseline is on (so which end the text
 * starts from; otherwise the text is taken to read left to right or upwards, as CAD text is written), and the box of
 * the strokes gives the start, length and height. A '+' marker (findCrosses) at either end of a label becomes its point,
 * each marker going to the nearest label end, a start before an end. Without geometry the box is used, read flat.
 * Returns {items, markers, crosses}: markers are geom.markers without the letter strokes, plus the crosses.
 */
export function shxTextItems(annots, geom) {
  const boxes = [];
  for (const a of annots) { if (!isShxAnnotation(a)) continue; const str = String(a.contentsObj?.str ?? a.contents ?? "").replace(/\s+/g, " ").trim(); if (!str) continue;
    const r = a.rect.map(Number); boxes.push({ str, x0: Math.min(r[0], r[2]), y0: Math.min(r[1], r[3]), x1: Math.max(r[0], r[2]), y1: Math.max(r[1], r[3]) }); }
  const flat = b => { const w = b.x1 - b.x0, h = b.y1 - b.y0, tall = h > w * 1.3 && b.str.length > 2; return tall ? { str: b.str, x: b.x1, y: b.y0, width: h, height: w, size: w, angle: 90, shx: true } : { str: b.str, x: b.x0, y: b.y0, width: w, height: h, size: h, angle: 0, shx: true }; };
  if (!geom || !boxes.length) return { items: boxes.map(flat), markers: geom ? geom.rawMarkers || geom.markers : [], crosses: [] };
  const crosses = findCrosses(geom.paths), crossPaths = new Set(crosses.flatMap(c => c.paths));
  const C = 8, grid = new Map(), key = (i, j) => i + "," + j;
  for (const p of geom.paths) { if (crossPaths.has(p)) continue; const b = p.bbox; if (Math.max(b.x1 - b.x0, b.y1 - b.y0) > 60) continue; const k = key(Math.floor((b.x0 + b.x1) / 2 / C), Math.floor((b.y0 + b.y1) / 2 / C)); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
  const items = boxes.map(bx => {
    const tol = 0.6, inBox = [];
    for (let i = Math.floor((bx.x0 - tol) / C); i <= Math.floor((bx.x1 + tol) / C); i++) for (let j = Math.floor((bx.y0 - tol) / C); j <= Math.floor((bx.y1 + tol) / C); j++)
      for (const p of grid.get(key(i, j)) || []) { const b = p.bbox; if (b.x0 >= bx.x0 - tol && b.x1 <= bx.x1 + tol && b.y0 >= bx.y0 - tol && b.y1 <= bx.y1 + tol) inBox.push(p); }
    // the lettering is the colour whose strokes are centred in the box and fill it (linework passing through is not)
    const byRgb = new Map(); for (const p of inBox) { const c = p.pen?.rgb || "", b = p.bbox; const g = byRgb.get(c) || byRgb.set(c, { n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }).get(c); g.n++; g.x0 = Math.min(g.x0, b.x0); g.y0 = Math.min(g.y0, b.y0); g.x1 = Math.max(g.x1, b.x1); g.y1 = Math.max(g.y1, b.y1); }
    const W = Math.max(bx.x1 - bx.x0, 1e-6), H = Math.max(bx.y1 - bx.y0, 1e-6); let color = "", best = Infinity;
    for (const [c, g] of byRgb) { const off = Math.hypot(((g.x0 + g.x1) - (bx.x0 + bx.x1)) / 2 / W, ((g.y0 + g.y1) - (bx.y0 + bx.y1)) / 2 / H), fill = Math.max((g.x1 - g.x0) / W, (g.y1 - g.y0) / H);
      const sc = off - 0.5 * Math.min(fill, 1) + (g.n < 2 ? 1 : 0); if (sc < best) { best = sc; color = c; } }
    const strokes = inBox.filter(p => (p.pen?.rgb || "") === color), pts = strokes.flatMap(p => p.pts);
    if (pts.length < 6 || bx.str.replace(/\s/g, "").length < 3) return { ...flat(bx), color: color || undefined };
    let cx = 0, cy = 0; for (const q of pts) { cx += q[0]; cy += q[1]; } cx /= pts.length; cy /= pts.length;
    let xx = 0, xy = 0, yy = 0; for (const q of pts) { const dx = q[0] - cx, dy = q[1] - cy; xx += dx * dx; xy += dx * dy; yy += dy * dy; }
    const extent = th => { const ux = Math.cos(th), uy = Math.sin(th); let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity; for (const q of pts) { const dx = q[0] - cx, dy = q[1] - cy, s = dx * ux + dy * uy, t = -dx * uy + dy * ux; if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t; } return { ux, uy, s0, s1, t0, t1 }; };
    let th = 0.5 * Math.atan2(2 * xy, xx - yy), e = extent(th);
    for (let k = -24; k <= 24; k++) { const f = extent(th + k * Math.PI / 720); if (f.t1 - f.t0 < e.t1 - e.t0 - 1e-9) e = f; }   // refine: the baseline is the axis the lettering is lowest across
    let { ux, uy, s0, s1, t0, t1 } = e; const ht = t1 - t0;
    if (s1 - s0 < ht * 1.05) return { ...flat(bx), color: color || undefined };    // too short to have a direction
    let flip = null;
    if (/[.,]/.test(bx.str) && !/[:;=]/.test(bx.str)) {                             // a decimal point sits on the baseline
      let dot = null, dd = Infinity; for (const p of strokes) { const b = p.bbox, d = Math.max(b.x1 - b.x0, b.y1 - b.y0); if (d <= 0.3 * ht && d < dd) { dot = p; dd = d; } }
      if (dot) { const b = dot.bbox, dx = (b.x0 + b.x1) / 2 - cx, dy = (b.y0 + b.y1) / 2 - cy, t = -dx * uy + dy * ux, tm = (t0 + t1) / 2; if (Math.abs(t - tm) >= 0.2 * ht) flip = t > tm; }
    }
    if (flip === null) flip = ux < -0.0175 || (Math.abs(ux) <= 0.0175 && uy < 0);
    if (flip) { ux = -ux; uy = -uy; [s0, s1, t0, t1] = [-s1, -s0, -t1, -t0]; }
    return { str: bx.str, x: cx + ux * s0 - uy * t0, y: cy + uy * s0 + ux * t0, width: s1 - s0, height: ht, size: ht, angle: Math.atan2(uy, ux) * 180 / Math.PI, shx: true, color: color || undefined };
  });
  // the '+' at either end of a label is the point it refers to: nearest label end first, a start before an end
  const CG = 16, cgrid = new Map(); crosses.forEach((c, ci) => { const k = key(Math.floor(c.x / CG), Math.floor(c.y / CG)); (cgrid.get(k) || cgrid.set(k, []).get(k)).push(ci); });
  const cand = [];
  items.forEach((it, ii) => {
    const h = it.height || 0; if (!(h > 0)) return; const a = it.angle * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), R = Math.max(3, 1.3 * h);
    const S = [it.x - uy * h / 2, it.y + ux * h / 2], E = [S[0] + ux * it.width, S[1] + uy * it.width];
    for (const [P, atEnd] of [[S, false], [E, true]]) { const i0 = Math.floor(P[0] / CG), j0 = Math.floor(P[1] / CG);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const ci of cgrid.get(key(i, j)) || []) {
        const c = crosses[ci], d = Math.hypot(c.x - P[0], c.y - P[1]), same = c.rgb === it.color; if (d > R || (atEnd && !same)) continue;   // a marker at the far end must be the label's colour
        cand.push({ ii, ci, d: d + (atEnd ? 0.25 * h : 0) + (same ? 0 : 0.5 * h) }); } }
  });
  cand.sort((p, q) => p.d - q.d); const tookI = new Set(), tookC = new Set();
  for (const c of cand) { if (tookI.has(c.ii) || tookC.has(c.ci)) continue; tookI.add(c.ii); tookC.add(c.ci); items[c.ii].point = { x: crosses[c.ci].x, y: crosses[c.ci].y }; }
  // markers without the letter strokes: drop small-path centres inside the text boxes, add the crosses
  const BG = 16, bgrid = new Map(); boxes.forEach(b => { for (let i = Math.floor(b.x0 / BG); i <= Math.floor(b.x1 / BG); i++) for (let j = Math.floor(b.y0 / BG); j <= Math.floor(b.y1 / BG); j++) { const k = key(i, j); (bgrid.get(k) || bgrid.set(k, []).get(k)).push(b); } });
  const inText = m => (bgrid.get(key(Math.floor(m.x / BG), Math.floor(m.y / BG))) || []).some(b => m.x >= b.x0 - 0.5 && m.x <= b.x1 + 0.5 && m.y >= b.y0 - 0.5 && m.y <= b.y1 + 0.5);
  const markers = (geom.rawMarkers || geom.markers).filter(m => !inText(m)).concat(crosses.map(c => ({ x: c.x, y: c.y })));
  return { items, markers, crosses: crosses.map(({ paths, ...c }) => c) };
}
/**
 * Walk the operator list. Returns {markers:[{x,y}], lines:[{x1,y1,x2,y2}], paths:[...], pens:{key:{...}}}.
 * markers are centres of small paths (<= maxSize pt). paths carry every vector subpath with its pen (stroke colour,
 * line width in pt, dashed or solid), whether it is closed and how it was painted, so outlines drawn in one pen can
 * be picked out the way DXF layers are. A PDF path that holds several subpaths (CAD exporters batch many polylines
 * into one path) is split into one entry per subpath; curves are flattened; form XObjects (CAD blocks) are followed
 * with their own transform.
 */
export async function pageGeometry(page, OPS, opts = {}) {
  const maxSize = opts.maxSize ?? 8, minSize = opts.minSize ?? 0.5, CURVE_STEPS = opts.curveSteps ?? 8;
  // Markups (PDF annotations: someone's measured lines and areas, review clouds, stamps) are not the drawing: their
  // appearances are left out unless opts.markups, so a pick never lands on another party's take-off. 0 is pdf.js's
  // AnnotationMode.DISABLE. They still show on the rendered page; see pageMarkups.
  const ops = await page.getOperatorList(opts.markups ? {} : { annotationMode: 0 }); let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; const markers = [], lines = [], paths = [], pens = {};
  let rgb = "#000000", width = 1, dashed = false; const penStack = [];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
  const hex = v => { const a = Array.isArray(v) ? v : Object.values(v || {}); if (a.length < 3) return "#000000"; const m = Math.max(...a.slice(0, 3)) <= 1 ? 255 : 1; return "#" + a.slice(0, 3).map(c => Math.round(c * m).toString(16).padStart(2, "0")).join(""); };
  const PAINT = { [OPS.stroke]: "stroke", [OPS.closeStroke]: "stroke", [OPS.fill]: "fill", [OPS.eoFill]: "fill", [OPS.fillStroke]: "fillStroke", [OPS.eoFillStroke]: "fillStroke", [OPS.closeFillStroke]: "fillStroke", [OPS.closeEOFillStroke]: "fillStroke", [OPS.endPath]: "none" };
  const CLOSERS = new Set([OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const bezier = (p0, c1, c2, p3, out) => { for (let s = 1; s <= CURVE_STEPS; s++) { const t = s / CURVE_STEPS, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]]); } };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], args = ops.argsArray[i];
    if (fn === OPS.save) { stack.push(ctm); penStack.push([rgb, width, dashed]); } else if (fn === OPS.restore) { ctm = stack.pop() || ctm; [rgb, width, dashed] = penStack.pop() || [rgb, width, dashed]; } else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); penStack.push([rgb, width, dashed]); if (Array.isArray(args?.[0]) && args[0].length === 6) ctm = mul(ctm, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) { ctm = stack.pop() || ctm; [rgb, width, dashed] = penStack.pop() || [rgb, width, dashed]; }
    else if (fn === OPS.setStrokeRGBColor) rgb = hex(args); else if (fn === OPS.setLineWidth) width = +args[0]; else if (fn === OPS.setDash) { const d = Array.isArray(args[0]) ? args[0] : []; dashed = d.length > 0 && d.some(v => v > 0); }
    else if (fn === OPS.constructPath) {
      const [pops, coords] = Array.isArray(args[0]) ? [args[0], args[1]] : [[], []]; let k = 0; const subs = []; let cur = null;
      const begin = () => { cur = { pts: [], closed: false }; subs.push(cur); };
      for (const op of pops) {
        if (op === OPS.moveTo) { begin(); cur.pts.push(ap(coords[k], coords[k + 1])); k += 2; }
        else if (op === OPS.lineTo) { if (!cur) begin(); cur.pts.push(ap(coords[k], coords[k + 1])); k += 2; }
        else if (op === OPS.curveTo) { if (!cur) begin(); const p0 = cur.pts[cur.pts.length - 1] || ap(coords[k], coords[k + 1]); bezier(p0, ap(coords[k], coords[k + 1]), ap(coords[k + 2], coords[k + 3]), ap(coords[k + 4], coords[k + 5]), cur.pts); k += 6; }
        else if (op === OPS.curveTo2) { if (!cur) begin(); const p0 = cur.pts[cur.pts.length - 1] || ap(coords[k], coords[k + 1]); bezier(p0, p0, ap(coords[k], coords[k + 1]), ap(coords[k + 2], coords[k + 3]), cur.pts); k += 4; }
        else if (op === OPS.curveTo3) { if (!cur) begin(); const p0 = cur.pts[cur.pts.length - 1] || ap(coords[k], coords[k + 1]); const p3 = ap(coords[k + 2], coords[k + 3]); bezier(p0, ap(coords[k], coords[k + 1]), p3, p3, cur.pts); k += 4; }
        else if (op === OPS.rectangle) { const [x, y, w, h] = coords.slice(k, k + 4); subs.push({ pts: [ap(x, y), ap(x + w, y), ap(x + w, y + h), ap(x, y + h)], closed: true }); cur = null; k += 4; }
        else if (op === OPS.closePath) { if (cur) cur.closed = true; }
      }
      const all = subs.flatMap(sp => sp.pts); if (!all.length) continue;
      const axs = all.map(p => p[0]), ays = all.map(p => p[1]); const aw = Math.max(...axs) - Math.min(...axs), ah = Math.max(...ays) - Math.min(...ays);
      if (Math.max(aw, ah) <= maxSize && Math.max(aw, ah) >= minSize) markers.push({ x: (Math.min(...axs) + Math.max(...axs)) / 2, y: (Math.min(...ays) + Math.max(...ays)) / 2 });
      const next = ops.fnArray[i + 1]; const painted = PAINT[next] ?? "stroke";
      const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) || 1; const wpt = +(width * scale).toFixed(2); const key = `${rgb}/${wpt}/${dashed ? "dash" : "solid"}`;
      subs.forEach((sp, si) => {
        const pts = sp.pts; if (!pts.length) return;
        const ends = pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.01;
        const closed = sp.closed || ends || (si === subs.length - 1 && CLOSERS.has(next)); if (ends) pts.pop();
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0, a2 = 0;
        for (let q = 0; q < pts.length; q++) { const p1 = pts[q]; if (p1[0] < x0) x0 = p1[0]; if (p1[0] > x1) x1 = p1[0]; if (p1[1] < y0) y0 = p1[1]; if (p1[1] > y1) y1 = p1[1]; const p2 = pts[(q + 1) % pts.length]; if (q < pts.length - 1 || closed) len += Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); a2 += p1[0] * p2[1] - p2[0] * p1[1]; }
        if (pts.length === 2 && Math.max(x1 - x0, y1 - y0) > 100) lines.push({ x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1] });
        if (painted === "none") return;
        paths.push({ pts, closed, area: closed && pts.length > 2 ? Math.abs(a2) / 2 : 0, length: len, bbox: { x0, y0, x1, y1 }, pen: { key, rgb, width: wpt, dashed }, painted });
        const pen = pens[key] || (pens[key] = { key, rgb, width: wpt, dashed, count: 0, closed: 0 }); pen.count++; if (closed && pts.length > 2) pen.closed++;
      });
    }
  }
  return { markers, lines, paths, pens };
}
