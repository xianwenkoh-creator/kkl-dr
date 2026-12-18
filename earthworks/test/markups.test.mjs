// Markups on a received PDF (someone's measured lines and areas, drawn as PDF annotations on top of the drawing) are not
// the drawing: a pick must land on the drawing's own line work. A synthetic sheet (no client drawing): a wall drawn as
// its outline, a measurement polyline laid along it with its own appearance, a measured line with no appearance
// (pdf.js draws one), a link and AutoCAD's SHX text comment.
import { test } from "node:test"; import assert from "node:assert/strict";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageGeometry, pageMarkups } from "../pdfgeom.js";
import { buildIndex, pathNear, runFrom } from "../measure.js";

function sheet() {
  const content = "0 0 0 RG 1 w 100 200 m 500 200 l 500 205 l 100 205 l h S";   // the wall: 400 x 5 pt outline
  const ap = "1 0 0 RG 2 w 100 202.5 m 300 202.5 l 500 202.5 l S";               // the markup's appearance, along the wall
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Annots [5 0 R 6 0 R 7 0 R 8 0 R] >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Annot /Subtype /PolyLine /T (QS) /Contents (35.28 m) /C [1 0 0] /Vertices [100 202.5 300 202.5 500 202.5] /Rect [98 200 502 205] /AP << /N 9 0 R >> >>",
    "<< /Type /Annot /Subtype /Line /T (QS) /Contents (12.50 m) /C [1 0 0] /L [100 300 213.5 300] /Rect [98 298 216 302] >>",
    "<< /Type /Annot /Subtype /Link /Rect [10 10 50 20] /A << /S /URI /URI (http://example.com) >> >>",
    "<< /Type /Annot /Subtype /Square /Border [0 0 0] /F 64 /T (AutoCAD SHX Text) /Contents (WALL) /Rect [100 210 130 220] >>",
    `<< /Type /XObject /Subtype /Form /BBox [98 200 502 205] /Length ${ap.length} >>\nstream\n${ap}\nendstream`,
  ];
  let out = "%PDF-1.7\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out); out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
const doc = await pdfjs.getDocument({ data: sheet(), verbosity: 0 }).promise; const page = await doc.getPage(1);
const red = g => g.paths.filter(p => p.pen.rgb === "#ff0000");

test("markups are left out of the line work, and listed", async () => {
  const geom = await pageGeometry(page, pdfjs.OPS), all = await pageGeometry(page, pdfjs.OPS, { markups: true });
  assert.equal(red(geom).length, 0, "no markup lines in the drawing's geometry");
  assert.ok(red(all).length >= 1, "with markups asked for, they are there");
  assert.equal(geom.paths.filter(p => p.closed && p.pen.rgb === "#000000").length, 1, "the wall outline is read");
  const m = await pageMarkups(page);
  assert.deepEqual(m.map(a => [a.type, a.text]), [["PolyLine", "35.28 m"], ["Line", "12.50 m"]], "links and SHX text comments are not markups");
  assert.deepEqual(m[0].rect, [98, 200, 502, 205]);
});

test("a pick on a wall with a markup laid along it takes the wall", async () => {
  const geom = await pageGeometry(page, pdfjs.OPS), idx = buildIndex(geom.paths);
  const pi = pathNear(idx, 300, 202.6, 6); assert.ok(pi >= 0); assert.equal(idx.paths[pi].pen.rgb, "#000000");
  const r = runFrom(idx, pi); assert.ok(Math.abs(r.length - 400) < 0.01, `centre line of the outline: ${r.length}`); assert.ok(r.strip);
  const all = await pageGeometry(page, pdfjs.OPS, { markups: true }), ia = buildIndex(all.paths);   // what happened before: the markup was nearest
  assert.equal(ia.paths[pathNear(ia, 300, 202.6, 6)].pen.rgb, "#ff0000");
});
