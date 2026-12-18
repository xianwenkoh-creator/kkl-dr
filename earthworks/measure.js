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
/**
 * The region round a point that the drawing's separate lines enclose: a section drawn as loose lines, not one closed
 * outline. The pen is the one that most of 16 rays from the point meet first (a solid pen); that pen's lines are split
 * where they cross or touch, ends closer than tol are joined, and the face holding the point is walked round, keeping
 * it on the left. Lines of other pens (ground lines, dimensions, hatching) are ignored. The search grows through opts.R
 * until the face lies inside it, so no line that could cut it is missed. Returns {pts, area, pen, lines} or null when
 * the point is not enclosed. opts: {R: [150, 400, 800], tol: 0.35, maxArea, maxSegs: 40000}.
 */
export function regionAt(index, x, y, opts = {}) {
  const Rs = opts.R ?? [150, 400, 800], tol = opts.tol ?? 0.35, maxArea = opts.maxArea ?? Infinity, maxSegs = opts.maxSegs ?? 40000;
  const segsOf = p => { const n = p.pts.length, out = []; for (let i = 0; i < n - 1 + (p.closed ? 1 : 0); i++) { const a = p.pts[i], b = p.pts[(i + 1) % n]; if (a[0] !== b[0] || a[1] !== b[1]) out.push([a, b]); } return out; };
  for (const R of Rs) {
    const near = [...index.near(x, y, R)].map(pi => index.paths[pi]).filter(p => p.painted !== "fill" && p.pts.length > 1);
    // which pen encloses the point: the first line met by rays in 16 directions
    const votes = new Map();
    for (let k = 0; k < 16; k++) { const dx = Math.cos(k * Math.PI / 8), dy = Math.sin(k * Math.PI / 8); let best = null;
      for (const p of near) for (const [a, b] of segsOf(p)) { const ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
        const t = ((a[0] - x) * ey - (a[1] - y) * ex) / den, u = ((a[0] - x) * dy - (a[1] - y) * dx) / den; if (t > 0 && t <= R && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, p }; }
      if (best && !best.p.pen.dashed) votes.set(best.p.pen.key, (votes.get(best.p.pen.key) || 0) + 1); }
    if (!votes.size) continue;
    // that pen's lines, clipped to the search window (a face is only taken when it lies inside the window)
    const pen = [...votes].sort((a, b) => b[1] - a[1])[0][0], segs = [], w0 = x - R - 2 * tol, w1 = x + R + 2 * tol, h0 = y - R - 2 * tol, h1 = y + R + 2 * tol;
    const clip = (a, b) => { let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
      for (const [pp, q] of [[-dx, a[0] - w0], [dx, w1 - a[0]], [-dy, a[1] - h0], [dy, h1 - a[1]]]) { if (pp === 0) { if (q < 0) return null; continue; } const r = q / pp; if (pp < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
      return t0 === 0 && t1 === 1 ? [a, b] : [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]]; };
    for (const p of near) if (p.pen.key === pen) for (const [a, b] of segsOf(p)) { const c = clip(a, b); if (c) segs.push(c); }
    if (segs.length > maxSegs) return null;
    // split where lines cross, or where an end lies on another line (T-junctions, overlaps). Candidate pairs share a grid
    // cell: each line is sampled every half cell and put in the 3 x 3 cells round each sample, so lines that meet share one.
    const C = Math.max(4, R / 25), cells = new Map(), cuts = segs.map(() => [0, 1]), seen = new Set(), N = segs.length;
    segs.forEach(([a, b], i) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / (C / 2))), mine = new Set();
      for (let k = 0; k <= n; k++) { const cx = Math.floor((a[0] + (b[0] - a[0]) * k / n) / C), cy = Math.floor((a[1] + (b[1] - a[1]) * k / n) / C);
        for (let ii = cx - 1; ii <= cx + 1; ii++) for (let jj = cy - 1; jj <= cy + 1; jj++) { const key = ii + "," + jj; if (mine.has(key)) continue; mine.add(key); (cells.get(key) || cells.set(key, []).get(key)).push(i); } } });
    const onSeg = (p, a, b, L) => { const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L); if (t < -tol / L || t > 1 + tol / L) return null; const qx = a[0] + t * (b[0] - a[0]), qy = a[1] + t * (b[1] - a[1]); return Math.hypot(p[0] - qx, p[1] - qy) <= tol ? Math.max(0, Math.min(1, t)) : null; };
    for (const list of cells.values()) for (let m = 0; m < list.length; m++) { const i = list[m];
      for (let q = m + 1; q < list.length; q++) { const j = list[q], lo = Math.min(i, j), hi = Math.max(i, j), pk = lo * N + hi; if (seen.has(pk)) continue; seen.add(pk);
        const [a, b] = segs[lo], [c, d] = segs[hi], rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx, Li = Math.hypot(rx, ry), Lj = Math.hypot(sx, sy);
        if (Math.abs(den) > 1e-9 * Li * Lj) { const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
          if (t >= -tol / Li && t <= 1 + tol / Li && u >= -tol / Lj && u <= 1 + tol / Lj) { cuts[lo].push(Math.max(0, Math.min(1, t))); cuts[hi].push(Math.max(0, Math.min(1, u))); } }
        for (const p of [c, d]) { const t = onSeg(p, a, b, Li); if (t != null) cuts[lo].push(t); }
        for (const p of [a, b]) { const t = onSeg(p, c, d, Lj); if (t != null) cuts[hi].push(t); } } }
    // the graph: points joined within tol, edges between consecutive cuts
    const nodes = [], ng = new Map(), adj = [], edges = new Set();
    const nodeAt = (px, py) => { const i0 = Math.floor(px / tol), j0 = Math.floor(py / tol); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const k of ng.get(i + "," + j) || []) if (Math.hypot(nodes[k][0] - px, nodes[k][1] - py) <= tol) return k;
      const k = nodes.length; nodes.push([px, py]); adj.push([]); const key = i0 + "," + j0; (ng.get(key) || ng.set(key, []).get(key)).push(k); return k; };
    segs.forEach(([a, b], i) => { const ts = [...new Set(cuts[i])].sort((p, q) => p - q); let prev = -1;
      for (const t of ts) { const k = nodeAt(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])); if (prev >= 0 && prev !== k) { const e = prev < k ? prev + "-" + k : k + "-" + prev; if (!edges.has(e)) { edges.add(e); adj[prev].push(k); adj[k].push(prev); } } prev = k; } });
    // the nearest edge to the right of the point, taken upwards (the point on its left), then round the face
    let start = null; for (const e of edges) { const [u, v] = e.split("-").map(Number), A = nodes[u], B = nodes[v]; if ((A[1] > y) === (B[1] > y)) continue; const cx = A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1]); if (cx > x && (!start || cx < start.cx)) start = { cx, u: A[1] < B[1] ? u : v, v: A[1] < B[1] ? v : u }; }
    if (!start) continue;
    const ang = (a, b) => Math.atan2(nodes[b][1] - nodes[a][1], nodes[b][0] - nodes[a][0]); let u = start.u, v = start.v; const ring = [u], cap = 4 * edges.size + 8;
    for (let n = 0; n < cap; n++) { ring.push(v); const back = ang(v, u); let best = -1, bd = Infinity;
      for (const w of adj[v]) { let d = back - ang(v, w); while (d <= 1e-12) d += 2 * Math.PI; if (w === u) d = 2 * Math.PI + 1; if (d < bd) { bd = d; best = w; } }
      u = v; v = best; if (u === start.u && v === start.v) break; }
    if (ring.length < 4 || ring[ring.length - 1] !== start.u) continue;
    // tidy: drop spikes (lines that end inside the face) and points in the middle of straight runs
    let pts = ring.slice(0, -1).map(k => nodes[k]);
    for (let changed = true; changed && pts.length > 2;) { changed = false;
      for (let i = 0; i < pts.length && pts.length > 2; i++) { const n = pts.length, p = pts[(i + n - 1) % n], q = pts[i], r = pts[(i + 1) % n];
        const ux = q[0] - p[0], uy = q[1] - p[1], vx = r[0] - q[0], vy = r[1] - q[1];
        if ((!ux && !uy) || Math.abs(ux * vy - uy * vx) <= 1e-7 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) { pts.splice(i, 1); changed = true; i--; } } }   // a repeat, straight on, or doubling back
    if (pts.length < 3) continue;
    let sa = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; sa += p[0] * q[1] - q[0] * p[1]; } sa /= 2;
    if (!(sa > 0) || !inRing(x, y, pts)) continue;   // the point is outside every face these lines close
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    if (Math.min(...xs) < x - R + tol || Math.max(...xs) > x + R - tol || Math.min(...ys) < y - R + tol || Math.max(...ys) > y + R - tol) continue;   // may reach lines not searched: look wider
    if (sa > maxArea) return null;
    return { pts: pts.map(p => [p[0], p[1]]), area: sa, pen, lines: segs.length };
  }
  return null;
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
 * returns them as one polyline. Filled strips count as lines (their centre line) and a dashed line is followed across
 * its gaps (see lineWork); a long thin closed outline (a wall drawn as its outline) counts by its centre line (see stripOf).
 * Returns {paths:[indices], pieces, pts:[[x,y]], length, gaps, outlines: how many outlines read as strips, strip: {L, W, sides, ends} when
 * the run is one such outline}.
 */
export function runFrom(index, start, joinTol = 1.5) {
  const P = index.paths, s = P[start]; if (!s) return { paths: [], pieces: 0, pts: [], length: 0, gaps: 0, outlines: 0 };
  const lw = lineWork(index), k0 = lw.byPath.get(start);
  if (k0 == null) { const st = s.closed ? stripOf(s.pts) : null; // a closed outline too wide for the line work: still a strip when it is long and thin
    return st ? { paths: [start], pieces: 1, pts: st.line, length: st.L, gaps: 0, outlines: 1, strip: { L: st.L, W: st.W, sides: st.sides, ends: st.ends } } : { paths: [start], pieces: 1, pts: s.pts.slice(), length: s.length ?? polylineLength(s.pts, s.closed), gaps: 0, outlines: 0 }; }
  const Q = lw.pieces, pen = Q[k0].pen.key, gapMax = Math.max(joinTol, lw.pens.get(pen)?.gapMax ?? joinTol), used = new Set([k0]); let pts = Q[k0].pts.slice(), length = Q[k0].length, gaps = 0;
  const extend = atEnd => {
    for (;;) {
      const tip = atEnd ? pts[pts.length - 1] : pts[0], out = dirOut(pts, atEnd ? 1 : 0), best = new Map();
      for (const pi of index.near(tip[0], tip[1], gapMax)) { const k = lw.byPath.get(pi); if (k == null || used.has(k)) continue; const q = Q[k]; if (q.pen.key !== pen) continue;
        for (const e of [0, 1]) { const p = e ? q.pts[q.pts.length - 1] : q.pts[0], g = dist(p, tip); if (g > gapMax || (best.has(k) && best.get(k).g <= g)) continue; const o = dirOut(q.pts, e);
          best.set(k, { k, rev: e === 1, g, inl: g <= 0.3 || ((p[0] - tip[0]) * out[0] + (p[1] - tip[1]) * out[1] >= 0.9 * g && o[0] * out[0] + o[1] * out[1] <= -0.8) }); } }
      // one line touching the tip: take it; several: the one in line, if only one is; none: the nearest in line across a gap, if clearly nearest
      const all = [...best.values()], touch = all.filter(c => c.g <= joinTol), inl = touch.filter(c => c.inl); let c;
      if (touch.length === 1) c = touch[0]; else if (touch.length > 1) { if (inl.length !== 1) return; c = inl[0]; }
      else { const o = all.filter(c => c.inl).sort((a, b) => a.g - b.g); if (!o.length || (o.length > 1 && o[1].g < 1.25 * o[0].g)) return; c = o[0]; }
      used.add(c.k); let add = Q[c.k].pts.slice(); if (c.rev) add.reverse(); if (c.g <= joinTol) add = add.slice(1); else gaps += c.g; length += Q[c.k].length + (c.g <= joinTol ? 0 : c.g);
      pts = atEnd ? pts.concat(add) : add.reverse().concat(pts);
    }
  };
  extend(true); extend(false);
  const ol = [...used].filter(k => Q[k].outline), one = used.size === 1 && ol.length === 1 ? Q[ol[0]] : null;
  return { paths: [...used].flatMap(k => Q[k].paths), pieces: used.size, pts, length, gaps, outlines: ol.length, strip: one ? { L: one.length, W: one.width, sides: one.outline.sides, ends: one.outline.ends } : null };
}
// ---------- line work as drawn: CAD prints a thick polyline as a filled strip, and a dashed line as separate dashes ----------
const vkey = p => Math.round(p[0] * 50) + "," + Math.round(p[1] * 50);
/** Long axis of an outline through the middle of its smallest bounding box: {a, b, L, W}. */
function axisOf(pts) { let best = null; const n = pts.length;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], L = dist(a, b); if (L < 1e-9) continue; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) best = { A, ux, uy, u0, u1, v0, v1 }; }
  if (!best) return null; const { ux, uy, u0, u1, v0, v1 } = best, at = (u, v) => [u * ux - v * uy, u * uy + v * ux];
  return u1 - u0 >= v1 - v0 ? { a: at(u0, (v0 + v1) / 2), b: at(u1, (v0 + v1) / 2), L: u1 - u0, W: v1 - v0 } : { a: at((u0 + u1) / 2, v0), b: at((u0 + u1) / 2, v1), L: v1 - v0, W: u1 - u0 };
}
/** Unit direction pointing out of a polyline at its start (end 0) or end (end 1), taken over its last point or so. */
function dirOut(pts, end) { const n = pts.length, tip = end ? pts[n - 1] : pts[0]; let i = end ? n - 2 : 1, q = pts[Math.max(0, Math.min(n - 1, i))];
  while (dist(q, tip) < 1 && (end ? i > 0 : i < n - 1)) { i += end ? -1 : 1; q = pts[i]; }
  const L = dist(q, tip) || 1; return [(tip[0] - q[0]) / L, (tip[1] - q[1]) / L]; }
/**
 * Line work rebuilt from how CAD prints it. A thick polyline comes out as a filled strip (a thin filled outline, or filled
 * triangles two per segment) and a dashed line as separate dashes, so a pen's length is not the sum of its paths' lengths.
 * Every open line, thin filled outline, thin outline drawn with a pen (stripOf) and strip of filled triangles becomes a piece
 * with a centre line; the pieces of a pen
 * are joined across the gaps between dashes (ends in line with each other, no further apart than the gap the pen keeps
 * repeating); legend samples (straight samples of the same length for three or more pens, set out in a column) are kept
 * apart. Cached on the index. opts: {maxW: widest strip taken as a line, pt (6)}.
 * Returns { pieces: [{pen, pts, length, width, paths, kind: "line"|"strip", outline?: {sides, ends} for a pen-drawn outline}], byPath: Map(path -> piece),
 *   chains: [{pen, pieces, length, gaps, legend}], pens: Map(pen key -> {pen, length, drawn, gaps, legend, pieces, chains, gapMax, paths, legendPaths, lines}) }.
 *   length = drawn + gaps, legend samples left out; lines are the pieces' centre lines.
 */
export function lineWork(index, opts = {}) {
  if (index._lw && !opts.fresh) return index._lw;
  const P = index.paths, maxW = opts.maxW ?? 6, pieces = [], byPath = new Map();
  const add = (pen, pts, width, paths, kind, length) => { const k = pieces.length; pieces.push({ pen, pts, length: length ?? polylineLength(pts), width, paths, kind }); for (const pi of paths) byPath.set(pi, k); };
  const filled = p => p.closed && p.painted && p.painted !== "stroke" && p.area > 0;
  P.forEach((p, pi) => { if (!p.closed && p.pts.length >= 2 && (p.length ?? polylineLength(p.pts)) > 0) add(p.pen, p.pts, 0, [pi], "line"); });
  // filled triangles sharing edges: walk each strip through the middles of the shared edges, capped at the middle of each end
  const tri = []; P.forEach((p, pi) => { if (filled(p) && p.pts.length === 3) tri.push(pi); });
  const nb = tri.map(() => []), edges = new Map();
  tri.forEach((pi, k) => { const p = P[pi]; for (let e = 0; e < 3; e++) { const a = vkey(p.pts[e]), b = vkey(p.pts[(e + 1) % 3]), key = p.pen.key + "|" + (a < b ? a + "|" + b : b + "|" + a); const l = edges.get(key); if (l) l.push([k, e]); else edges.set(key, [[k, e]]); } });
  for (const l of edges.values()) if (l.length === 2) { nb[l[0][0]].push({ k: l[1][0], e: l[0][1] }); nb[l[1][0]].push({ k: l[0][0], e: l[1][1] }); }
  const mid = (k, e) => { const q = P[tri[k]].pts; return [(q[e][0] + q[(e + 1) % 3][0]) / 2, (q[e][1] + q[(e + 1) % 3][1]) / 2]; };
  const cap = (k, e) => { const q = P[tri[k]].pts, v = q[(e + 2) % 3], s0 = q[e], s1 = q[(e + 1) % 3], o = dist(v, s0) <= dist(v, s1) ? s0 : s1; return [(v[0] + o[0]) / 2, (v[1] + o[1]) / 2]; };
  const seen = new Uint8Array(tri.length);
  for (let s = 0; s < tri.length; s++) { if (seen[s]) continue;
    const comp = [s]; seen[s] = 1; for (let i = 0; i < comp.length; i++) for (const n of nb[comp[i]]) if (!seen[n.k]) { seen[n.k] = 1; comp.push(n.k); }
    const pen = P[tri[s]].pen, area = comp.reduce((a, k) => a + P[tri[k]].area, 0), paths = comp.map(k => tri[k]);
    if (comp.length === 1) { const ax = axisOf(P[tri[s]].pts); if (ax && ax.W <= maxW && ax.L >= 4 * ax.W) add(pen, [ax.a, ax.b], 2 * area / ax.L, paths, "strip"); continue; }
    const start = comp.find(k => nb[k].length === 1) ?? s, order = [start], via = [], inWalk = new Set([start]);
    for (let cur = start; ;) { const nx = nb[cur].find(n => !inWalk.has(n.k)); if (!nx) break; via.push(nx.e); inWalk.add(nx.k); order.push(nx.k); cur = nx.k; }
    if (order.length < 0.9 * comp.length) continue; // a hatch or a solid fill, not a strip
    const last = order[order.length - 1], back = nb[last].find(n => n.k === order[order.length - 2]).e;
    const pts = [cap(order[0], via[0]), ...via.map((e, i) => mid(order[i], e)), cap(last, back)], L = polylineLength(pts), W = L > 0 ? area / L : Infinity;
    if (W <= maxW && L >= 2 * W) add(pen, pts, W, paths, "strip");
  }
  // other thin filled outlines: one per dash, or a thick polyline's outline (length from area and perimeter: L + W = P / 2, L W = A),
  // read along its middle when it has kinks (see stripOf)
  P.forEach((p, pi) => { if (!filled(p) || p.pts.length < 4) return; const s = p.pts.length > 4 ? stripOf(p.pts, { maxW, ratio: 3 }) : null; if (s) { add(p.pen, s.line, s.W, [pi], "strip", s.L); return; }
    const half = polylineLength(p.pts, true) / 2, disc = half * half - 4 * p.area; if (disc <= 0) return; const W = (half - Math.sqrt(disc)) / 2, L = p.area / W;
    let ax; if (W <= maxW && L >= 3 * W && (ax = axisOf(p.pts))) add(p.pen, [ax.a, ax.b], W, [pi], "strip", p.pts.length === 4 ? ax.L : L); });
  // thin outlines drawn with a pen (a wall or kerb drawn as its outline) count by their centre line; an outline drawn twice over,
  // once; shorter than 10 pt they are mostly letters drawn as outlines and are left out
  const outlines = new Map();
  P.forEach((p, pi) => { if (!p.closed || filled(p) || p.pts.length < 4 || byPath.has(pi)) return;
    const key = p.pen.key + "|" + p.pts.length + "|" + [p.bbox.x0, p.bbox.y0, p.bbox.x1, p.bbox.y1].map(x => Math.round(x * 10)).join(","), k = outlines.get(key);
    if (k != null) { pieces[k].paths.push(pi); byPath.set(pi, k); return; }
    const s = stripOf(p.pts, { maxW, minL: 10 }); if (!s || s.L < 10) return; outlines.set(key, pieces.length); add(p.pen, s.line, s.W, [pi], "strip", s.L); pieces[pieces.length - 1].outline = { sides: s.sides, ends: s.ends }; });
  // dashes: join each end to the end of another piece of the same pen in line with it, across the gap that pen keeps repeating
  const penId = new Map(), ends = []; pieces.forEach((q, k) => { if (q.pts.length < 2) return; let id = penId.get(q.pen.key); if (id == null) penId.set(q.pen.key, id = penId.size);
    const a = q.pts[0], b = q.pts[q.pts.length - 1], oa = dirOut(q.pts, 0), ob = dirOut(q.pts, 1); ends.push({ k, id, x: a[0], y: a[1], ox: oa[0], oy: oa[1] }, { k, id, x: b[0], y: b[1], ox: ob[0], oy: ob[1] }); });
  // ends of each pen in two grids: fine cells for the many ends that touch another, coarse ones for the search out to C
  const C = 10, levels = [{ c: 0.5, R: 3 }, { c: 2, R: Math.ceil(C / 2) }].map(L => ({ ...L, grids: [...penId.keys()].map(() => new Map()) }));
  for (const L of levels) ends.forEach((E, j) => { const g = L.grids[E.id], k = Math.floor(E.x / L.c) * 1e6 + Math.floor(E.y / L.c), l = g.get(k); if (l) l.push(j); else g.set(k, [j]); });
  // in line: F lies ahead of E within ~25 degrees and points back at it (and the same seen from F); touching ends always are
  const inLine = (E, F, g) => g <= 0.3 || ((F.x - E.x) * E.ox + (F.y - E.y) * E.oy >= 0.9 * g && F.ox * E.ox + F.oy * E.oy <= -0.8 && (E.x - F.x) * F.ox + (E.y - F.y) * F.oy >= 0.9 * g);
  // each end's nearest end in line with it, within C, searched ring by ring out from its own cell (dense hatching stays cheap);
  // two ends that are each other's nearest, no further apart than the pen's gap, join
  const near = new Int32Array(ends.length).fill(-1), nearest = new Float64Array(ends.length).fill(Infinity);
  ends.forEach((E, j) => { let best = Infinity, bi = -1;
    for (const { c, R, grids } of levels) { const g = grids[E.id], cx = Math.floor(E.x / c), cy = Math.floor(E.y / c); // ring r holds nothing nearer than (r - 1) c
      for (let r = 0; r <= R && best > (r - 1) * c; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const l = g.get((cx + a) * 1e6 + cy + b); if (!l) continue;
        for (const i of l) { if (i === j) continue; const F = ends[i]; if (F.k === E.k) continue; const dx = F.x - E.x, dy = F.y - E.y, d2 = dx * dx + dy * dy; if (d2 > C * C) continue;
          const gap = Math.sqrt(d2); if (gap > best || (gap === best && i > bi) || !inLine(E, F, gap)) continue; best = gap; bi = i; } }
      if (best <= R * c) break; } // the fine rings take in every end within R c: the nearest is found
    nearest[j] = best; near[j] = bi; });
  const pens = new Map(), penOf = key => { let e = pens.get(key); if (!e) pens.set(key, e = { gaps: [], gapMax: 1.5 }); return e; };
  ends.forEach((E, j) => { if (nearest[j] < Infinity) penOf(pieces[E.k].pen.key).gaps.push(nearest[j]); });
  for (const e of pens.values()) { e.gaps.sort((a, b) => a - b); e.gapMax = Math.max(1.5, Math.min(10, 1.6 * (e.gaps[Math.floor(e.gaps.length / 2)] || 0))); e.gaps = null; }
  const used = new Uint8Array(ends.length), par = pieces.map((_, k) => k), gapAt = new Map(), root = k => { while (par[k] !== k) k = par[k] = par[par[k]]; return k; };
  ends.forEach((E, j) => { const i = near[j]; if (i <= j || near[i] !== j || nearest[j] > pens.get(pieces[E.k].pen.key).gapMax) return; used[j] = used[i] = 1; const a = root(E.k), b = root(ends[i].k); if (a !== b) par[a] = b; gapAt.set(j, nearest[j]); });
  const byRoot = new Map(); pieces.forEach((q, k) => { const r = root(k); let c = byRoot.get(r); if (!c) byRoot.set(r, c = { pen: q.pen, pieces: [], length: 0, gaps: 0, free: [], legend: false }); c.pieces.push(k); c.length += q.length; });
  ends.forEach((E, j) => { const c = byRoot.get(root(E.k)); if (!used[j]) c.free.push([E.x, E.y]); else if (gapAt.has(j)) { c.gaps += gapAt.get(j); c.length += gapAt.get(j); } });
  const chains = [...byRoot.values()];
  // legend samples: straight, 8 to 250 pt, the same length and direction as samples of two or more other pens, starts in a column
  const straight = chains.filter(c => c.free.length === 2 && c.length >= 8 && c.length <= 250 && dist(c.free[0], c.free[1]) >= 0.98 * c.length).map(c => {
    let d = [(c.free[1][0] - c.free[0][0]) / dist(c.free[0], c.free[1]), (c.free[1][1] - c.free[0][1]) / dist(c.free[0], c.free[1])]; if (d[0] < -1e-9 || (Math.abs(d[0]) <= 1e-9 && d[1] < 0)) d = [-d[0], -d[1]];
    const s0 = c.free[0][0] * d[0] + c.free[0][1] * d[1] <= c.free[1][0] * d[0] + c.free[1][1] * d[1] ? c.free[0] : c.free[1]; return { c, d, s: s0 }; }).sort((a, b) => a.c.length - b.c.length);
  straight.forEach((x, i) => { const others = new Set();
    for (const j of [-1, 1]) for (let k = i + j, n = 0; k >= 0 && k < straight.length && n < 300 && others.size < 2 && Math.abs(straight[k].c.length / x.c.length - 1) <= 0.03; k += j, n++) { const y = straight[k]; if (y.c.pen.key === x.c.pen.key) continue;
      if (Math.abs(x.d[0] * y.d[0] + x.d[1] * y.d[1]) < 0.9994) continue; const w = [y.s[0] - x.s[0], y.s[1] - x.s[1]], along = Math.abs(w[0] * x.d[0] + w[1] * x.d[1]), across = Math.abs(w[0] * x.d[1] - w[1] * x.d[0]);
      if (along <= 0.05 * x.c.length && across <= Math.min(15 * x.c.length, 800)) others.add(y.c.pen.key); }
    if (others.size >= 2) x.c.legend = true; });
  const out = new Map();
  for (const c of chains) { let e = out.get(c.pen.key); if (!e) out.set(c.pen.key, e = { pen: c.pen, length: 0, drawn: 0, gaps: 0, legend: 0, pieces: 0, chains: 0, gapMax: pens.get(c.pen.key)?.gapMax ?? 1.5, paths: [], legendPaths: [], lines: [] });
    const ps = c.pieces.flatMap(k => pieces[k].paths); if (c.legend) { e.legend += c.length; e.legendPaths.push(...ps); continue; }
    e.length += c.length; e.gaps += c.gaps; e.drawn += c.length - c.gaps; e.pieces += c.pieces.length; e.chains++; e.paths.push(...ps); for (const k of c.pieces) e.lines.push(pieces[k].pts); }
  return (index._lw = { pieces, byPath, chains, pens: out });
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
/**
 * A thin closed outline read as a strip: a wall, kerb or drain drawn as its outline, kinks and all. The ends are where the
 * outline turns back on itself: one to three short edges (so a skewed or notched end still counts) with the sides either
 * side of them running opposite ways. The sides are the two chains between the ends. L is the centre-line length, the
 * mean of the two sides (exact for a strip of even width with mitred corners, measured to the middle of each end); W is
 * area / L; line is the centre line (the sides averaged point for point, from the middle of one end to the other).
 * opts: {maxW (Infinity), ratio (4): L at least ratio x W, minL: skip outlines clearly shorter}. Null when the outline is not a strip.
 * Returns {L, W, A, P, sides: [s1, s2], ends: [e1, e2], line}.
 */
export function stripOf(pts, opts = {}) {
  const v = []; for (const p of pts) if (!v.length || dist(p, v[v.length - 1]) > 1e-6) v.push(p);
  while (v.length > 1 && dist(v[0], v[v.length - 1]) <= 1e-6) v.pop();
  const n = v.length; if (n < 4) return null;
  const A = ringArea(v), P = polylineLength(v, true), half = P / 2, disc = half * half - 4 * A; if (!(A > 0) || disc <= 0) return null;
  const W0 = (half - Math.sqrt(disc)) / 2; if (W0 > (opts.maxW ?? Infinity) || A / W0 < (opts.ratio ?? 4) * W0 || A / W0 < 0.9 * (opts.minL ?? 0)) return null;
  const at = i => v[((i % n) + n) % n], len = i => dist(at(i), at(i + 1));
  const away = (k, step) => { const o = at(k); let j = k; for (let g = 0; g < n - 1; g++) { j += step; if (dist(at(j), o) >= W0 / 2) break; } const q = at(j), d = dist(q, o) || 1; return [(o[0] - q[0]) / d, (o[1] - q[1]) / d]; };
  // candidate ends: edges i .. i+m-1 (m = 1 to 3), together no longer than 4 W, the outline arriving and leaving opposite ways
  const cand = [];
  for (let i = 0; i < n; i++) { let l = 0; for (let m = 1; m <= 3 && m <= n - 3; m++) { l += len(i + m - 1); if (l > 4 * W0) break;
    const a = away(i, -1), b = away(i + m, 1); if (a[0] * b[0] + a[1] * b[1] >= 0.7) { cand.push({ i, m, l }); break; } } } // a: arriving direction; b: pointing back from the departure
  if (cand.length < 2 || cand.length > 40) return null;
  const steps = (s, e) => (((e - s) % n) + n) % n, chain = (s, e) => { const out = [at(s)]; for (let k = s; steps(k, e) > 0; k++) out.push(at(k + 1)); return out; };
  const resample = (c, m) => { const cum = [0]; for (let k = 1; k < c.length; k++) cum.push(cum[k - 1] + dist(c[k - 1], c[k])); const T = cum[cum.length - 1], out = []; let s = 0;
    for (let q = 0; q <= m; q++) { const t = T * q / m; while (s < c.length - 2 && cum[s + 1] < t) s++; const d = cum[s + 1] - cum[s], f = d > 0 ? Math.min(1, Math.max(0, (t - cum[s]) / d)) : 0; out.push([c[s][0] + (c[s + 1][0] - c[s][0]) * f, c[s][1] + (c[s + 1][1] - c[s][1]) * f]); }
    return out; };
  // the pair of ends whose sides run alongside each other, W apart, best
  let best = null;
  for (let x = 0; x < cand.length; x++) for (let y = x + 1; y < cand.length; y++) { const a = cand[x], b = cand[y];
    const e1 = steps(a.i + a.m, b.i), e2 = steps(b.i + b.m, a.i); if (e1 < 1 || e2 < 1 || a.m + b.m + e1 + e2 !== n) continue;
    const s1 = chain(a.i + a.m, b.i), s2 = chain(b.i + b.m, a.i).reverse(), r1 = resample(s1, 64), r2 = resample(s2, 64); let err = 0;
    for (let q = 1; q < 64; q++) err += Math.abs(dist(r1[q], r2[q]) - W0); err /= 63;
    if (!best || err < best.err) best = { err, a, b, s1, s2 }; }
  if (!best || best.err > W0) return null;
  const { a, b, s1, s2 } = best, l1 = polylineLength(s1), l2 = polylineLength(s2), L = (l1 + l2) / 2, m = Math.min(4000, Math.max(32, 2 * n));
  const r1 = resample(s1, m), r2 = resample(s2, m), line = r1.map((q, k) => [(q[0] + r2[k][0]) / 2, (q[1] + r2[k][1]) / 2]);
  return { L, W: A / L, A, P, sides: [l1, l2], ends: [a.l, b.l], line };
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
/** Scales a drawing is normally drawn at (1:n). A ratio outside this list on a plan is far more often a gradient. */
export const STANDARD_SCALES = [5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 10000, 20000];
/**
 * Every scale written on the sheet ('1:100', 'SCALE 1 : 200'), with where it is written; several mean several viewports.
 * Drainage plans also carry gradients written the same way ('GR 1:250', 'G=1:400', 'DRAIN-1:450', '@ 1:350'): those, and
 * ratios that are not a usual drawing scale, go to gradients unless the word SCALE is in the text or written beside it
 * (the title block). Returns { all, distinct, counts, gradients, best, labelled, paper }: best is the scale to start from
 * (the one beside SCALE, else the only or most common one), paper the sheet size written beside it ('A1'), if any.
 */
export function scalesOnSheet(items) {
  const out = [], gradients = [], STD = new Set(STANDARD_SCALES), sz = it => Math.max(it.size || 0, it.height || 0, 2);
  const labels = items.filter(it => /\bSCALE\b/i.test(it.str || "")).map(it => ({ it, c: textCentre(it) }));
  for (const it of items) { const s = String(it.str || ""), re = /\b1\s*:\s*(\d{1,5})(?!\d|\.\d)/g; let m;
    while ((m = re.exec(s))) { const n = +m[1]; if (n < 5 || n > 20000) continue;
      const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length), named = /\bSCALE\b/i.test(s);
      const cue = /(?:\bGR(?:AD(?:IENT)?)?|\bG|\bFALLS?|\bSLOPES?|\bAT|@|=|[A-Z0-9]-)\.?\s*$/i.test(before) || /^\s*(?:FALL|GRAD|SLOPE)/i.test(after);
      const o = { scale: n, x: it.x, y: it.y, text: s.trim(), size: sz(it), label: named, c: textCentre(it) };
      if (!named && (cue || !STD.has(n))) gradients.push(o); else out.push(o); } }
  // a ratio written beside the word SCALE (title block, viewport title) is the drawing scale; each label takes the nearest one
  for (const l of labels) { let best = null; for (const o of out.concat(gradients)) { const d = Math.hypot(o.c[0] - l.c[0], o.c[1] - l.c[1]); if (d <= Math.max(60, 10 * sz(l.it)) && (!best || d < best.d)) best = { d, o }; }
    if (best && !best.o.label) { best.o.label = true; const g = gradients.indexOf(best.o); if (g >= 0) { gradients.splice(g, 1); out.push(best.o); } } }
  const counts = {}; for (const o of out) counts[o.scale] = (counts[o.scale] || 0) + 1; const distinct = Object.keys(counts).map(Number).sort((a, b) => a - b);
  const lab = out.filter(o => o.label), pool = lab.length ? lab : out, lc = {}; for (const o of pool) lc[o.scale] = (lc[o.scale] || 0) + 1;
  const paperBy = o => { const pm = /(?:@|\bAT)\s*(A[0-4])\b/i.exec(o.text); if (pm) return pm[1].toUpperCase(); if (!o.label) return null;
    for (const it of items) { if (!/^\s*A[0-4]\s*$/i.test(it.str || "")) continue; const c = textCentre(it); if (Math.hypot(c[0] - o.c[0], c[1] - o.c[1]) <= Math.max(80, 14 * o.size)) return it.str.trim().toUpperCase(); } return null; };
  const pp = {}; for (const o of pool) if (pp[o.scale] == null) pp[o.scale] = paperBy(o);
  // the title block's scale (written with the sheet size) first, then the one written most often, then the smallest scale (the plan, not a detail)
  const ranked = Object.keys(lc).map(Number).sort((a, b) => (pp[b] ? 1 : 0) - (pp[a] ? 1 : 0) || lc[b] - lc[a] || b - a);
  const best = ranked.length && (lab.length || ranked.length === 1 || lc[ranked[0]] > lc[ranked[1]]) ? ranked[0] : null; // no clear winner: the QS picks
  const paper = best ? pp[best] ?? null : null;
  return { all: out.map(({ c, ...o }) => o), distinct, counts, gradients: gradients.map(({ c, ...o }) => o), best, labelled: lab.length > 0, paper };
}
/** ISO A size of a page (points, either way round), or null. */
export function paperSize(w, h) { const a = Math.min(w, h), b = Math.max(w, h); for (const [n, x, y] of [["A0", 2384, 3370], ["A1", 1684, 2384], ["A2", 1191, 1684], ["A3", 842, 1191], ["A4", 595, 842]]) if (Math.abs(a / x - 1) < 0.03 && Math.abs(b / y - 1) < 0.03) return n; return null; }

// ---------- find items: scan a sheet once and list what is on it ----------
/** Mark-like labels on drawings: PC1, MH12, SP3A, D1. Returns {tag, prefix} or null. */
export function tagOf(str) { const s = String(str || "").trim().toUpperCase(); const m = /^([A-Z]{1,4})(\d{1,3}[A-Z]?)$/.exec(s); return m ? { tag: s, prefix: m[1] } : null; }
/** Middle of a text item (PDF user space; the item's x, y is the start of its baseline). */
export function textCentre(it) { const a = (it.angle || 0) * Math.PI / 180, w = it.width || 0, h = it.height || it.size || 0; return [it.x + Math.cos(a) * w / 2 - Math.sin(a) * h / 2, it.y + Math.sin(a) * w / 2 + Math.cos(a) * h / 2]; } // angle in degrees, as pageTextItems gives it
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
/** A level as written in a table cell: '21.375', '+21.375', 'RL 21.375', '21.375m'. Null for anything else. */
export function levelNum(str) { const m = /^(?:RL\.?\s*)?\+?(-?\d+(?:\.\d+)?)\s*m?$/i.exec(String(str ?? "").trim()); return m ? +m[1] : null; }
/** A chainage as written: '35.250', 'CH 35.250', '0+035.250' (km + m). Null for anything else. */
export function chainageNum(str) { const s = String(str ?? "").trim().replace(/^CH\.?\s*/i, ""); let m = /^(\d+)\+(\d+(?:\.\d+)?)$/.exec(s); if (m) return +m[1] * 1000 + +m[2]; m = /^\d+(?:\.\d+)?$/.exec(s); return m ? +s : null; }
/**
 * Stretches lengthened or shortened in proportion so that they add up to target (m), levels unchanged: for a long section
 * whose chainage runs along another line (a road's centre line beside the wall, a drain's setting-out line) while the
 * run's own length was measured on plan. Lengths to 3 decimals; the last stretch takes the rounding.
 */
export function fitStretches(stretches, target) {
  const tot = stretches.reduce((a, x) => a + (+x.len || 0), 0); if (!(tot > 0) || !(target > 0)) return stretches.map(x => ({ ...x }));
  const f = target / tot; let run = 0;
  return stretches.map((x, i) => { const len = i === stretches.length - 1 ? +(target - run).toFixed(3) : +((+x.len || 0) * f).toFixed(3); run += len; return { ...x, len }; });
}
/**
 * A long section's table read into the stretches of a run. The table's rows run across the sheet and each column is one
 * chainage. picks: {top, bot, ch}: one number the QS clicked in each wanted row (text items). Every number in those rows
 * is read and set under the chainage column it stands over. The chainages are checked against the horizontal scale of the
 * section (where each column stands): one more than 1.5 text heights out of its place is a slip of the pen, taken from its
 * place and reported; two columns side by side at one chainage are a step. Columns with only one of the two levels get the other by straight-line
 * interpolation (reported); columns with neither are left out. The run goes from the first to the last column holding both
 * levels, or opts.from to opts.to (chainages). Returns {columns: [{ch, x, top, bot, written?}], stretches: [{note, len,
 * top1, bot1, top2, bot2, h1, h2}], length, from, to, mPerPt (horizontal), labels: {top, bot, ch} (the rows' own words),
 * notes: [], problems: [], rows: {top, bot, ch}: the text items read}.
 */
export function readLongSection(items, picks, opts = {}) {
  const notes = [], problems = [], f3 = v => (Math.round(v * 1000) / 1000).toFixed(3);
  const angOf = it => ((Math.round(it.angle || 0) % 360) + 360) % 360, near = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) <= 1;
  const rowOf = (p, parse) => { if (!p) return []; const c0 = textCentre(p), a0 = angOf(p), tol = Math.max(0.75 * (p.size || 10), 4), out = [];
    for (const it of items) { if (!near(angOf(it), a0)) continue; const v = parse(it.str); if (v == null) continue; const c = textCentre(it); if (Math.abs(c[1] - c0[1]) <= tol) out.push({ it, v, x: c[0], y: c[1], z: it.size || 10 }); }
    out.sort((a, b) => a.x - b.x); return out.filter((q, i) => !(i && Math.abs(q.x - out[i - 1].x) < 0.5 && q.v === out[i - 1].v)); }; // text drawn twice counts once
  const labelOf = row => { if (!row.length) return ""; const y = row.reduce((a, q) => a + q.y, 0) / row.length, z = row[0].z, x0 = row[0].x;
    return items.filter(it => /[A-Za-z]{2,}/.test(it.str || "") && textCentre(it)[0] < x0 && Math.abs(textCentre(it)[1] - y) <= 2 * z).sort((a, b) => b.y - a.y || a.x - b.x).map(it => it.str.trim()).join(" "); };
  const tops = rowOf(picks.top, levelNum), bots = rowOf(picks.bot, levelNum), chs = rowOf(picks.ch, chainageNum);
  const labels = { top: labelOf(tops), bot: labelOf(bots), ch: labelOf(chs) }, rows = { top: tops.map(q => q.it), bot: bots.map(q => q.it), ch: chs.map(q => q.it) };
  if (chs.length < 2) return { columns: [], stretches: [], length: 0, from: null, to: null, mPerPt: null, labels, notes, problems: ["fewer than two chainages in the row clicked"], rows };
  // the horizontal scale: chainage = a + b x through the columns (median of the slopes between them, so a slip cannot steer it)
  const sl = []; for (let i = 0; i < chs.length; i++) for (let j = i + 1; j < chs.length; j++) { const dx = chs[j].x - chs[i].x; if (Math.abs(dx) >= 20) sl.push((chs[j].v - chs[i].v) / dx); }
  const med = a => { const s = a.slice().sort((p, q) => p - q), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const b = med(sl), a = med(chs.map(q => q.v - b * q.x)), cols = chs.map(q => ({ ch: q.v, x: q.x, top: null, bot: null }));
  if (chs.length >= 3 && Number.isFinite(b) && b !== 0) {
    // close chainages are written a little apart so the text fits: up to 1.5 text heights out of place is not a slip
    const z = chs[0].z, tol = Math.max(0.02, 1.5 * z * Math.abs(b)), off = cols.filter((c, i) => Math.abs(c.ch - (a + b * c.x)) > tol && !cols.some((d, j) => j !== i && Math.abs(j - i) === 1 && d.ch === c.ch && Math.abs(d.x - c.x) <= 4 * z));
    if (off.length > 0.3 * cols.length) notes.push(`the chainages do not follow one horizontal scale (${off.length} of ${cols.length} off it): taken as written`);
    else for (const c of off) { c.written = c.ch; c.ch = Math.round((a + b * c.x) * 1000) / 1000; notes.push(`chainage written ${f3(c.written)} does not fit its place on the section: taken as ${f3(c.ch)} from where it stands (check the drawing)`); }
  }
  // the levels, each under the chainage column it stands over (one level per column per row)
  const gaps = cols.slice(1).map((c, i) => Math.abs(c.x - cols[i].x)).filter(g => g > 0.5), tolX = Math.max(1.5, Math.min(0.45 * (gaps.length ? Math.min(...gaps) : 20), 0.75 * chs[0].z));
  for (const [row, key, what] of [[tops, "top", "top"], [bots, "bot", "bottom"]]) { let lost = 0;
    for (const q of row) { let best = null; for (const c of cols) { const d = Math.abs(c.x - q.x); if (d <= tolX && (!best || d < best.d)) best = { c, d }; }
      if (!best) { lost++; continue; } const c = best.c; if (c[key] != null && c["_d" + key] <= best.d) { lost++; continue; } if (c[key] != null) lost++; c[key] = q.v; c["_d" + key] = best.d; }
    if (lost) notes.push(`${lost} number${lost > 1 ? "s" : ""} in the ${what} row stand${lost > 1 ? "" : "s"} under no chainage: left out`); }
  const dir = b < 0 ? -1 : 1; cols.sort((p, q) => p.ch - q.ch || dir * (p.x - q.x));
  let use = cols.filter(c => (opts.from == null || c.ch >= opts.from - 1e-9) && (opts.to == null || c.ch <= opts.to + 1e-9));
  const i0 = use.findIndex(c => c.top != null && c.bot != null), i1 = use.length - 1 - use.slice().reverse().findIndex(c => c.top != null && c.bot != null);
  if (i0 < 0) return { columns: cols, stretches: [], length: 0, from: null, to: null, mPerPt: Number.isFinite(b) ? Math.abs(b) : null, labels, notes, problems: ["no column holds both levels"], rows };
  use = use.slice(i0, i1 + 1).filter(c => c.top != null || c.bot != null);
  for (const key of ["top", "bot"]) use.forEach((c, i) => { if (c[key] != null) return; let p = i - 1, n = i + 1; while (use[p][key] == null) p--; while (use[n][key] == null) n++;
    const P = use[p], N = use[n], t = N.ch > P.ch ? (c.ch - P.ch) / (N.ch - P.ch) : 0; c[key] = Math.round((P[key] + t * (N[key] - P[key])) * 1000) / 1000; c["i" + key] = true;
    notes.push(`${key === "top" ? "top" : "bottom"} level at ch ${f3(c.ch)} not written: ${f3(c[key])} by straight line between ch ${f3(P.ch)} and ${f3(N.ch)}`); });
  const stretches = []; for (let i = 0; i + 1 < use.length; i++) { const c = use[i], d = use[i + 1], len = Math.round((d.ch - c.ch) * 1000) / 1000; if (!(len > 0)) continue;
    stretches.push({ note: `ch ${f3(c.ch)}–${f3(d.ch)}`, len, top1: c.top, bot1: c.bot, top2: d.top, bot2: d.bot, h1: "", h2: "" }); }
  for (const c of cols) { delete c._dtop; delete c._dbot; }
  const length = Math.round(stretches.reduce((s, x) => s + x.len, 0) * 1000) / 1000;
  return { columns: cols, stretches, length, from: use[0].ch, to: use[use.length - 1].ch, mPerPt: Number.isFinite(b) ? Math.abs(b) : null, labels, notes, problems, rows };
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
  const lw = lineWork(index);
  P.forEach((p, pi) => {
    if (!p.closed || p.pts.length < 3 || p.area < minArea || p.area > maxArea) return; if (lw.pieces[lw.byPath.get(pi)]?.kind === "strip") return;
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
  // 2. line work by pen (filled strips read as lines, dashes joined across their gaps, legend samples apart), with the nearest note
  const pens = new Map(); for (const [key, e] of lw.pens) if (e.length >= 1) pens.set(key, { kind: "line", pen: e.pen, paths: e.paths, lines: e.lines, length: e.length, drawn: e.drawn, gaps: e.gaps, legend: e.legend, pieces: e.pieces, note: null });
  items.forEach((it, i) => { const s = String(it.str || "").trim(); if (s.length < 3 || tagOf(s) || !/[A-Za-z]/.test(s) || /^[A-Z]{0,4}\.?\s*[+-]?\d+(\.\d+)?\s*[A-Z]{0,4}$/i.test(s)) return; const c = textCentre(it), r = Math.max(it.size || 0, 4) * 4;
    for (const pi of index.near(c[0], c[1], r + (it.width || 0) / 2)) { const k = lw.byPath.get(pi); if (k == null) continue; const e = pens.get(lw.pieces[k].pen.key); if (!e) continue; const p = P[pi], n = p.pts.length;
      for (let q = 0; q < n - 1 + (p.closed ? 1 : 0); q++) { const d = pointSeg(c[0], c[1], p.pts[q], p.pts[(q + 1) % n]).d - (it.width || 0) / 2; if (d <= r && (!e.note || d < e.note.d)) e.note = { d, text: s, item: i }; } } });
  const lines = [...pens.values()].map(e => ({ ...e, size: e.note ? ((z, t) => z && (z.kind === "box" || /Ø|ø|DIA/i.test(t)) ? z : null)(parseSizeText(e.note.text), e.note.text) : null, note: e.note ? e.note.text : "", tag: e.note ? (/\(([A-Z]{1,4}\d{1,3}[A-Z]?)\)/.exec(e.note.text) || [])[1] || "" : "" })).sort((a, b) => b.length - a.length);
  // 3. labels
  const tagMap = new Map(); for (const l of labels) { let e = tagMap.get(l.tag); if (!e) tagMap.set(l.tag, e = { kind: "tag", tag: l.tag, prefix: l.prefix, count: 0, items: [], onShapes: 0 }); e.count++; e.items.push(l.i); if (usedLabel.has(l.i)) e.onShapes++; }
  for (const [k, t] of tagMap) if (/^A[0-4]$/.test(k) && t.count === 1 && !t.onShapes) tagMap.delete(k); // the sheet size, not a mark
  const tags = [...tagMap.values()].map(t => ({ ...t, schedule: sched.find(r => r.tag === t.tag) || null })).sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));
  return { shapes: shapes.slice(0, limit), lines: lines.slice(0, limit), tags, schedule: sched };
}
