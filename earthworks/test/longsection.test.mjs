// A long section's table read into a wall's stretches (found testing on real retaining-wall drawings). Synthetic table only:
// numbers written up the sheet, a chainage written wrongly, close chainages nudged apart, a step, a level left out.
import { test } from "node:test"; import assert from "node:assert/strict";
import { readLongSection, levelNum, chainageNum, textCentre } from "../measure.js";
import { typeById, runRows, levelsH, bottomOf } from "../sections.js";
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const X = ch => 300 + (ch - 50) / 0.0882;                    // the section's horizontal scale: 0.0882 m per pt (1:250)
const up = (str, cx, cy) => { const w = 5 * str.length; return { str, x: cx + 5, y: cy - w / 2, width: w, height: 10, size: 10, angle: 90 }; }; // centred on (cx, cy)
const flat = (str, x, y) => ({ str, x, y, width: 6 * str.length, height: 10, size: 10, angle: 0 });
// columns: [chainage written, x of the column, top of wall, toe]; 64.5 and 65 are written apart so they fit; 70 is written "60.000"
const COLS = [["40.000", X(40), null, null], ["50.000", X(50), "16.000", "12.000"], ["60.000", X(60), "15.500", "11.800"], ["64.500", X(64.5) - 3, "15.300", "11.700"], ["65.000", X(65) + 5, "15.200", "11.700"],
  ["60.000", X(70), "15.000", "11.600"], ["80.000", X(80) - 6, "14.500", "11.400"], ["80.000", X(80) + 6, "14.000", "11.400"], ["90.000", X(90), "13.800", null], ["100.000", X(100), "13.500", "11.000"]];
function sheet() {
  const items = [flat("PROP. TOP LEVEL OF", 10, 805), flat("RETAINING WALL (m)", 10, 791), flat("PROP. TOE LEVEL (m)", 10, 746), flat("CHAINAGE (m)", 10, 596), flat("EXISTING GROUND (m)", 10, 676)];
  for (const [ch, x, top, toe] of COLS) { items.push(up(ch, x, 600)); if (top) items.push(up(top, x, 800)); if (toe) items.push(up(toe, x, 750)); items.push(up("10.000", x, 680)); }
  items.push(up("99.999", X(103), 800));                       // a stray number in the top row, under no chainage
  return items;
}
const pick = (items, str, y) => items.find(it => it.str === str && Math.abs(textCentre(it)[1] - y) < 1);

test("cells read as levels and chainages", () => {
  assert.equal(levelNum("+21.375"), 21.375); assert.equal(levelNum("RL 18.040"), 18.04); assert.equal(levelNum("12.4m"), 12.4); assert.equal(levelNum("TOE"), null);
  assert.equal(chainageNum("35.250"), 35.25); assert.equal(chainageNum("CH 120"), 120); assert.equal(chainageNum("0+035.250"), 35.25); assert.equal(chainageNum("1+250"), 1250); assert.equal(chainageNum("A1"), null);
});

test("a long section's table becomes the run's stretches: slips, steps and gaps handled and reported", () => {
  const items = sheet(), res = readLongSection(items, { top: pick(items, "15.000", 800), bot: pick(items, "11.400", 750), ch: pick(items, "100.000", 600) });
  assert.deepEqual(res.problems, []);
  assert.equal(res.labels.top, "PROP. TOP LEVEL OF RETAINING WALL (m)"); assert.equal(res.labels.bot, "PROP. TOE LEVEL (m)"); assert.equal(res.labels.ch, "CHAINAGE (m)");
  close(res.mPerPt, 0.0882, 1e-6, "horizontal scale");
  assert.equal(res.from, 50); assert.equal(res.to, 100); close(res.length, 50, 1e-9, "50 to 100");
  assert.deepEqual(res.stretches.map(s => s.note), ["ch 50.000–60.000", "ch 60.000–64.500", "ch 64.500–65.000", "ch 65.000–70.000", "ch 70.000–80.000", "ch 80.000–90.000", "ch 90.000–100.000"]);
  const s4 = res.stretches[3]; assert.deepEqual([s4.top1, s4.bot1, s4.top2, s4.bot2], [15.2, 11.7, 15, 11.6]);
  const s5 = res.stretches[4], s6 = res.stretches[5]; assert.equal(s5.top2, 14.5, "the step: the stretch before ends on the left column"); assert.equal(s6.top1, 14, "and the next starts on the right one");
  assert.equal(s6.bot2, 11.2, "toe at ch 90 by straight line between 80 and 100");
  const notes = res.notes.join(" | ");
  assert.match(notes, /chainage written 60\.000 does not fit its place on the section: taken as 70\.000/);
  assert.doesNotMatch(notes, /written 6[45]\.\d+ does not fit/, "chainages nudged apart so the text fits are not slips");
  assert.match(notes, /bottom level at ch 90\.000 not written: 11\.200 by straight line between ch 80\.000 and 100\.000/);
  assert.match(notes, /1 number in the top row stands under no chainage: left out/);
  assert.equal(res.rows.top.length, 10); assert.equal(res.rows.ch.length, 10);
  const part = readLongSection(items, { top: pick(items, "15.000", 800), bot: pick(items, "11.400", 750), ch: pick(items, "100.000", 600) }, { from: 60, to: 80 });
  assert.equal(part.from, 60); assert.equal(part.to, 80); close(part.length, 20, 1e-9, "a range of chainages");
});

test("a cantilever wall can take the toe (underside of base) as its bottom level: H = top − toe − base", () => {
  const t = typeById(null, "rw-cant"), tb = +t.params.find(p => p.k === "tb").v;
  assert.equal(levelsH(t, {}, "", 21.375, 18.025), 3.35); assert.equal(levelsH(t, { lv: "toe" }, "", 21.375, 18.04), Math.round((3.335 - tb) * 1e4) / 1e4);
  assert.equal(levelsH(t, { lv: "toe" }, 2.5, 21.375, 18.04), 2.5, "typed H wins"); assert.equal(bottomOf(t, { lv: "toe" }), "Toe (underside of base)"); assert.equal(bottomOf(t, {}), "Top of base");
  assert.equal(levelsH(typeById(null, "drain-cis"), { lv: "toe" }, "", 103.2, 101.75), 1.45, "types without a toe option ignore it");
  const items = sheet(), res = readLongSection(items, { top: pick(items, "15.000", 800), bot: pick(items, "11.400", 750), ch: pick(items, "100.000", 600) });
  const run = { id: 7, ref: "RW2", lv: "toe", stretches: res.stretches }, { rows, problems } = runRows(t, run); assert.deepEqual(problems, []);
  // stem concrete = ts x the integral of (top − toe − tb) along the run (straight lines between columns)
  let want = 0; for (const s of res.stretches) want += s.len * ((s.top1 - s.bot1 - tb) + (s.top2 - s.bot2 - tb)) / 2;
  const ts = +t.params.find(p => p.k === "ts").v, stem = rows.filter(r => r.item === "Concrete to retaining wall stem").reduce((a, r) => a + r.L * r.W * r.D, 0);
  close(stem, ts * want, 1e-6, "stem concrete from the long section"); assert.match(rows[0].desc, /H = top of wall − toe − base/);
});

test("stretches fitted to the length measured on plan keep their levels", async () => {
  const { fitStretches } = await import("../measure.js");
  const st = [{ note: "ch 35.250–40.000", len: 4.75, top1: "12.1" }, { note: "ch 40–70", len: 30 }, { note: "ch 70–150.410", len: 80.41 }];
  const out = fitStretches(st, 116.9); const sum = out.reduce((a, x) => a + x.len, 0);
  assert.ok(Math.abs(sum - 116.9) < 1e-9, `adds up to the plan length: ${sum}`);
  assert.equal(out[0].len, +(4.75 * 116.9 / 115.16).toFixed(3)); assert.equal(out[0].top1, "12.1"); assert.equal(out[0].note, "ch 35.250–40.000");
  assert.equal(st[0].len, 4.75, "the input is left alone");
  assert.deepEqual(fitStretches(st, 0).map(x => x.len), [4.75, 30, 80.41], "nothing to fit to: unchanged");
});
