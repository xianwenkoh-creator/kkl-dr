// pdf.js helpers shared by the browser app and the node tests: text items and small-path markers in page user space.
export async function pageTextItems(page) {
  const tc = await page.getTextContent();
  return tc.items.filter(i => typeof i.str === "string").map(i => { const [a, b, , , e, f] = i.transform; return { str: i.str, x: e, y: f, width: i.width, height: i.height, size: Math.hypot(a, b), angle: Math.atan2(b, a) * 180 / Math.PI }; });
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
  const ops = await page.getOperatorList(); let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; const markers = [], lines = [], paths = [], pens = {};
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
