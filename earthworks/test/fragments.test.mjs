// Text written glyph by glyph (MicroStation plots) is joined back into whole values; whole labels that touch stay apart.
import { test } from "node:test"; import assert from "node:assert/strict";
import { joinFragments } from "../pdfgeom.js";

const it = (str, x, y, width, angle = 0, size = 5) => ({ str, x, y, width, height: size, size, angle });

test("a number written up the sheet glyph by glyph reads as one value", () => {
  const items = [
    it("PROP. TOP LEVEL OF RW", 20, 400, 80),
    it("2", 100, 200, 2.5, 90), it("3", 100, 202.5, 2.5, 89.99), it(".", 100, 205, 1.2, 90), it("415", 100, 206.2, 7.5, 90),
    it("2", 120, 200, 2.5, 90), it("3", 120, 202.5, 2.5, 90), it(".", 120, 205, 1.2, 90), it("290", 120, 206.2, 7.5, 90),
    it("CHAINAGE", 20, 100, 40),
  ];
  const out = joinFragments(items);
  assert.deepEqual(out.map(o => o.str), ["PROP. TOP LEVEL OF RW", "23.415", "23.290", "CHAINAGE"]);   // reading order kept
  const v = out[1]; assert.equal(v.x, 100); assert.equal(v.y, 200); assert.equal(v.joined, 4); assert.ok(Math.abs(v.width - 13.7) < 1e-9);
});

test("whole labels that touch, words a space apart and separate lines stay apart", () => {
  const items = [
    it("13.05", 300, 100, 12.5), it("13.06", 312.5, 100, 12.5),          // survey levels side by side, ends touching
    it("CH", 10, 10, 5), it("A", 16.5, 10, 2.5),                          // a space between words
    it("1", 50, 50, 2.5), it("2", 52.5, 58, 2.5),                         // touching ends but on different lines
    it("4", 70, 70, 2.5), it("5", 72.5, 70, 2.5, 90),                     // different directions
  ];
  assert.deepEqual(joinFragments(items).map(o => o.str), ["13.05", "13.06", "CH", "A", "1", "2", "4", "5"]);
});

test("blank items pass through untouched and in place", () => {
  const items = [it("9", 0, 0, 2.5), it(" ", 50, 50, 1), it(".", 2.5, 0, 1.2), it("5", 3.7, 0, 2.5)];
  const out = joinFragments(items);
  assert.deepEqual(out.map(o => o.str), ["9.5", " "]);
});
