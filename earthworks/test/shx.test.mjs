// AutoCAD SHX text: lettering drawn as strokes, the strings in 'AutoCAD SHX Text' comments. A synthetic sheet is written
// here (no client drawing): stroked level labels at several angles, '+' survey markers at the start or the end of a
// label, one label with no marker, dashes of another colour through a label box, and a reviewer's circle.
import { test } from "node:test"; import assert from "node:assert/strict";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTextItems, pageGeometry, isShxAnnotation } from "../pdfgeom.js";
import { parseSpotLevels, clusterMarkers, associateMarkers, georeferenceFromGrid } from "../engine.js";

// a tiny stroke font in a 0.6 x 1 cell: polylines (closed when the first point repeats at the end)
const TL = [0, 1], TR = [0.6, 1], ML = [0, 0.5], MR = [0.6, 0.5], BL = [0, 0], BR = [0.6, 0];
const FONT = {
  "0": [[BL, BR, TR, TL, BL]], "1": [[[0.15, 0.85], [0.3, 1], [0.3, 0]]], "2": [[TL, TR, MR, ML, BL, BR]], "3": [[TL, TR, BR, BL], [ML, MR]],
  "4": [[TL, ML, MR], [TR, BR]], "5": [[TR, TL, ML, MR, BR, BL]], "6": [[TR, TL, BL, BR, MR, ML]], "7": [[TL, TR, BR]], "8": [[TL, TR, BR, BL, TL], [ML, MR]],
  "9": [[MR, ML, TL, TR, BR, BL]], ".": [[[0.1, 0.05], [0.15, 0], [0.2, 0.05], [0.15, 0.1], [0.1, 0.05]]],
};
const ADV = { ".": 0.4 };
/** Strokes of a string in its own frame (baseline along x, height h), and the end of its advance. */
function letter(str, h) {
  const out = []; let x = 0;
  for (const ch of str) { for (const pl of FONT[ch] || []) out.push(pl.map(([u, v]) => [x + u * h, v * h])); x += (ADV[ch] ?? 0.8) * h; }
  return { strokes: out, advance: x - 0.2 * h };
}
const rot = (o, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ([u, v]) => [o[0] + u * c - v * s, o[1] + u * s + v * c]; };

const H = 5;
const LABELS = [   // origin = start of the baseline; marker: where the '+' is, in the label's frame
  { str: "102.56", o: [100, 300], deg: 0, rgb: [0.25, 1, 0], marker: "start" },
  { str: "101.90", o: [200, 300], deg: 30, rgb: [0.25, 1, 0], marker: "start" },
  { str: "103.12", o: [330, 300], deg: 180, rgb: [0.25, 1, 0], marker: "start" },
  { str: "99.03", o: [450, 200], deg: 100, rgb: [0.15, 0.58, 0], marker: "start" },
  { str: "100.47", o: [100, 200], deg: 0, rgb: [0.46, 0.46, 0.46], marker: null },
  { str: "102.19", o: [200, 150], deg: 0, rgb: [0.25, 1, 0], marker: "end" },
  { str: "98.388", o: [300, 120], deg: -45, rgb: [0, 0.43, 0.87], marker: "start" },
];
const hex = rgb => "#" + rgb.map(c => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
function sheet() {
  const ops = ["0.72 w"], annots = [], truth = [];
  for (const L of LABELS) {
    const { strokes, advance } = letter(L.str, H), T = rot(L.o, L.deg);
    ops.push(`${L.rgb.join(" ")} RG`);
    for (const pl of strokes) ops.push(pl.map((p, i) => { const [x, y] = T(p); return `${x.toFixed(3)} ${y.toFixed(3)} ${i ? "l" : "m"}`; }).join(" ") + " S");
    let mk = null;
    if (L.marker) { const c = L.marker === "start" ? [-0.6 * H, 0.5 * H] : [advance + 0.6 * H, 0.5 * H]; mk = T(c);
      for (const [a, b] of [[[c[0] - 2, c[1]], [c[0] + 2, c[1]]], [[c[0], c[1] - 2], [c[0], c[1] + 2]]]) { const [x1, y1] = T(a), [x2, y2] = T(b); ops.push(`${x1.toFixed(3)} ${y1.toFixed(3)} m ${x2.toFixed(3)} ${y2.toFixed(3)} l S`); } }
    // the comment's box: the text box padded as AutoCAD pads it, axis-aligned, rounded outwards
    const pad = [[-0.1 * H, -0.6 * H], [advance + 0.45 * H, -0.6 * H], [advance + 0.45 * H, 1.45 * H], [-0.1 * H, 1.45 * H]].map(T);
    const xs = pad.map(p => p[0]), ys = pad.map(p => p[1]); const rect = [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys)), Math.ceil(Math.max(...xs)), Math.ceil(Math.max(...ys))];
    annots.push(`<< /Type /Annot /Subtype /Square /Border [0 0 0] /F 64 /T (AutoCAD SHX Text) /Contents (${L.str}) /Rect [${rect[2]} ${rect[1]} ${rect[0]} ${rect[3]}] >>`);   // x reversed, as AutoCAD writes it
    const pts = strokes.flat(), s0 = Math.min(...pts.map(p => p[0])), s1 = Math.max(...pts.map(p => p[0])), t0 = Math.min(...pts.map(p => p[1])), t1 = Math.max(...pts.map(p => p[1]));
    truth.push({ ...L, origin: T([s0, t0]), width: s1 - s0, height: t1 - t0, marker: mk, rect, color: hex(L.rgb) });
  }
  // black dashes through the top of the first label's box (a fence line): not lettering
  ops.push("0 0 0 RG"); for (let x = 98; x < 128; x += 3) ops.push(`${x} 306.6 m ${x + 2} 306.6 l S`);
  // a reviewer's circle round a level: a comment, but not SHX text
  annots.push(`<< /Type /Annot /Subtype /Circle /T (Reviewer) /Contents (100.99) /C [1 0 0] /Rect [90 290 140 315] >>`);
  return { pdf: writePdf(ops.join("\n"), annots), truth };
}
function writePdf(content, annots) {
  const objs = [];
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  const first = 5; objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Annots [${annots.map((_, i) => `${first + i} 0 R`).join(" ")}] >>`);
  objs.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
  for (const a of annots) objs.push(a);
  let out = "%PDF-1.7\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out); out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
const angDiff = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return Math.abs(d); };

const { pdf, truth } = sheet();
const doc = await pdfjs.getDocument({ data: pdf, verbosity: 0 }).promise; const page = await doc.getPage(1);
const geom = await pageGeometry(page, pdfjs.OPS); const items = await pageTextItems(page, geom);

test("SHX comments become text items placed from their strokes", () => {
  const shx = items.filter(i => i.shx);
  assert.equal(shx.length, LABELS.length, "one item per SHX comment, the reviewer's circle is not text");
  for (const t of truth) {
    const it = shx.find(i => i.str === t.str); assert.ok(it, t.str);
    assert.ok(angDiff(it.angle, t.deg) < 0.5, `${t.str}: angle ${it.angle} vs ${t.deg}`);   // 180 and 100 degrees: the decimal point gives the side of the baseline
    assert.ok(Math.hypot(it.x - t.origin[0], it.y - t.origin[1]) < 0.15, `${t.str}: origin ${it.x},${it.y} vs ${t.origin}`);
    assert.ok(Math.abs(it.width - t.width) < 0.15 && Math.abs(it.height - t.height) < 0.15, `${t.str}: size ${it.width} x ${it.height}`);
    assert.equal(it.color, t.color, `${t.str}: colour of its strokes`);
  }
});

test("a '+' at the start or the end of a label is its point; a label without one has none", () => {
  for (const t of truth) {
    const it = items.find(i => i.shx && i.str === t.str);
    if (!t.marker) { assert.equal(it.point, undefined, t.str); continue; }
    assert.ok(it.point && Math.hypot(it.point.x - t.marker[0], it.point.y - t.marker[1]) < 0.05, `${t.str}: point ${JSON.stringify(it.point)} vs ${t.marker}`);
  }
});

test("letter strokes are taken out of the markers, the crosses are kept", () => {
  const inBox = m => truth.some(t => m.x >= t.rect[0] && m.x <= t.rect[2] && m.y >= t.rect[1] && m.y <= t.rect[3]);
  const crosses = truth.filter(t => t.marker).map(t => t.marker);
  const stray = geom.markers.filter(m => inBox(m) && !crosses.some(c => Math.hypot(c[0] - m.x, c[1] - m.y) < 1));
  assert.deepEqual(stray, [], "no letter stroke left as a marker");
  for (const c of crosses) assert.ok(geom.markers.some(m => Math.hypot(c[0] - m.x, c[1] - m.y) < 0.05), "cross kept " + c);
  assert.ok(geom.rawMarkers.length > geom.markers.length);
});

test("spot levels from SHX text keep their colour and their own '+'", () => {
  const raw = parseSpotLevels(items, { min: -50, max: 200 }); const lv = associateMarkers(raw, clusterMarkers(geom.markers));
  assert.equal(lv.length, LABELS.length);
  for (const t of truth) {
    const l = lv.find(x => x.raw === t.str); assert.ok(l, t.str); assert.equal(l.color, t.color);
    if (t.marker) { assert.equal(l.source, "marker"); assert.ok(Math.hypot(l.px - t.marker[0], l.py - t.marker[1]) < 0.05, t.str); }
  }
  const grey = lv.find(x => x.raw === "100.47"); assert.ok(Math.hypot(grey.px - truth[4].origin[0], grey.py - truth[4].origin[1]) < 3, "no marker: placed at the label");
});

test("without the geometry the comments are still read, flat, for searching", async () => {
  const flat = (await pageTextItems(page)).filter(i => i.shx); assert.equal(flat.length, LABELS.length);
  assert.ok(flat.every(i => typeof i.str === "string" && i.width > 0 && i.point === undefined));
  assert.equal(isShxAnnotation({ titleObj: { str: "Reviewer" }, rect: [0, 0, 1, 1] }), false);
});

test("a coordinate grid drawn turned to the sheet is fitted from its edge labels", () => {
  // 1:500, grid turned 33 degrees, lines every 20 m; labels sit on their lines, 2.5 pt to one side, written along them
  const mPerPt = 25.4 / 72 / 1000 * 500, th = 33 * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), o = [300, 200], E0 = 21000, N0 = 31000;
  const fromWorld = (E, N) => { const u = (E - E0) / mPerPt, v = (N - N0) / mPerPt; return [o[0] + u * c + v * s, o[1] - u * s + v * c]; };   // world turned -33 degrees on the sheet
  const items = []; const h = 4, w = 30;
  const label = (str, p, dir) => { const a = Math.atan2(dir[1], dir[0]), ux = Math.cos(a), uy = Math.sin(a); const cx = p[0] - uy * 2.5, cy = p[1] + ux * 2.5;   // centre 2.5 pt off the line
    items.push({ str, x: cx - ux * w / 2 + uy * h / 2, y: cy - uy * w / 2 - ux * h / 2, width: w, height: h, size: h, angle: a * 180 / Math.PI }); };
  for (let k = 0; k <= 4; k++) { const E = E0 + 20 * k, a = fromWorld(E, N0 - 30), b = fromWorld(E, N0 + 90); label(`E ${E}`, a, [b[0] - a[0], b[1] - a[1]]); label(`E ${E}`, b, [b[0] - a[0], b[1] - a[1]]); }
  for (let k = 0; k <= 3; k++) { const N = N0 + 20 * k, a = fromWorld(E0 - 30, N), b = fromWorld(E0 + 110, N); label(`N ${N}`, a, [b[0] - a[0], b[1] - a[1]]); label(`N ${N}`, b, [b[0] - a[0], b[1] - a[1]]); }
  items.push({ str: "SCALE 1:500", x: 500, y: 30, width: 40, height: 3, size: 3, angle: 0 });
  const g = georeferenceFromGrid(items, []);
  assert.ok(g.ok && g.rotated, JSON.stringify({ ok: g.ok, reason: g.reason }));
  assert.ok(Math.abs(g.mPerPt / mPerPt - 1) < 1e-6, "scale " + g.mPerPt);
  assert.ok(Math.abs(Math.abs(g.rotationDeg) - 33) < 1e-4, "rotation " + g.rotationDeg);
  const p = fromWorld(21041.5, 31028.25), w0 = g.toWorld(p[0], p[1]);
  assert.ok(Math.hypot(w0.X - 21041.5, w0.Y - 31028.25) < 2.5 * Math.SQRT2 * mPerPt + 1e-6, "a point lands within the labels' offset");   // 2.5 pt off the E lines and the N lines moves the origin only
  const back = g.fromWorld(w0.X, w0.Y); assert.ok(Math.hypot(back.x - p[0], back.y - p[1]) < 1e-9);
  // a coordinate from a boundary table on the same sheet does not fit the grid and is dropped
  const withTable = georeferenceFromGrid([...items, { str: "E 29999.125", x: 480, y: 60, width: 40, height: 3, size: 3, angle: 0 }], []);
  assert.ok(withTable.ok && withTable.dropped === 1 && Math.abs(withTable.mPerPt / mPerPt - 1) < 1e-6, JSON.stringify({ ok: withTable.ok, dropped: withTable.dropped }));
  // labels that fit no one grid are refused, not used
  const junk = items.slice(0, 8).map((it, i) => ({ ...it, str: (i % 2 ? "N " : "E ") + (30000 + 977 * i * i) }));
  assert.equal(georeferenceFromGrid(junk, []).ok, false);
});
