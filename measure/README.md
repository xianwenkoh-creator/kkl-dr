# KKL Take-off — measure off the PDF

`measure/index.html` is a measuring tool for the drawings we receive as PDF. The QS still decides
what to measure and checks every figure; the tool removes the scale rule, the calculator and the
re-typing into Excel.

It runs in the browser. The drawing is opened from the QS's own computer and is never uploaded.

## What it does

1. **Drawing** — open a PDF, pick the page. The drawing number and revision are read from the title
   block and can be corrected.
2. **Scale** — every scale written on the sheet is offered as a button (title blocks often say
   "As indicated" with the real scale under each view). Check or set the scale with two clicks over a
   known dimension. The check is recorded against the sheet and goes into the Excel drawing list.
3. **Item** — section, item, BQ reference, unit (m3, m2, m, nr, t), width, depth or thickness, factor,
   working space and side slope. Depth can be typed as a build-up (`1.5+0.15+0.05`) or taken from two
   levels on the sheet (top − bottom + extra); the build-up stays a formula in Excel. Items used
   before are kept as buttons.
4. **Measure**
   - **Pick shape** — click inside an outline. On a CAD or Revit PDF the tool uses the drawing's own
     line work, so nothing is traced: a rectangle comes in as L x W, anything else as area and
     perimeter. With "all identical shapes" ticked, one click finds every copy on the sheet,
     including rotated or mirrored ones and CAD blocks, and enters the count.
   - **Pick run** — click a drawn line. The tool follows the joined lines of the same pen and stops
     at a branch: drains, kerbs, pipes, hoarding.
   - **Trace area / Trace length** — click the corners, snapping to the drawing's own corners. This
     is the fallback for scanned sheets and for outlines the drawing does not close.
   - **Count** — click each one, or count a tag written on the sheet (`PC2`, `MH*`).
   - **Found on sheet** — when a sheet opens, the tool scans it once and lists what is on it, so the
     QS confirms rather than hunts: repeated outlines with the mark beside them (PC1 × 12,
     1.50 x 1.50), round ones as Ø, line types with their total length and the note next to them
     (`600 x 600 U-DRAIN (D1)` — 207.00 m), and labels that are not on an outline. Schedule rows on
     the sheet (`PC1 | 1500 x 1500 x 1000 | 12`) are read, and a warning shows where the plan and the
     labels or the schedule disagree ("schedule says 12 nos, 11 found on plan"). Click a line to
     light it up on the drawing; **Take as** nr / m² / m³ / m puts it in the dims list with the item
     set in panel 3, or under its mark when no item name is set.
   - **Keys** — `S` pick shape, `R` pick run, `A` trace area, `L` trace length, `C` count, `P` pan,
     `F` found on sheet, `D` dims list, `Enter` finish, `Esc` cancel, `Del` delete the selected row,
     `Ctrl+Z` undo the last add, delete or edit.
5. **Dims list** — one row per measurement: nos, L, W, D, working space, slope, area, factor,
   quantity. Every cell can be edited; a row can be copied to carry the same dims into another item
   (the blinding under the same pile caps). A missing dimension shows the row as incomplete rather
   than as zero. Deductions carry a minus.
6. **Out** — Excel workbook, CSV, the sheet as a marked-up image (each measurement in its item
   colour with its reference), and a project file to carry on later.

## Pricing: from take-off to quotation

Two tabs beside the dims list turn the take-off into a priced quotation.

- **Rates** — load the rate list once: paste rows from Excel (Description, Unit and Rate columns,
  a code column optional), or open a rate list or a past quotation workbook (the sheet with
  Description and Rate columns is found and read; headings and total lines are skipped). Rates are
  kept in the browser and in the saved project file; they are never uploaded. A rate written for a
  depth band (“n.e. 1.5m deep”, “1.5–3.0m deep”, “over 3m deep”) is recognised as such.
- **Quotation** — every item in the dims list becomes a line, matched to a rate of the same unit by
  the words they share (rarer words count more). Excavation rows are split by depth band using each
  row's own depth, so pile caps 1.2 m deep and 2.4 m deep land on different rates without the QS
  sorting them. Backfill, disposal and (optionally) formation trimming are worked out from the
  excavation rows exactly as the Earthwork sheet squares them: backfill = excavation less the volume
  the structure takes; disposal = excavation less backfill reused, or the whole excavation when the
  backfill is imported. Quantities are rounded up to whole units by default, as on our quotations.
- The QS stays in charge of every price: each line shows the rate it matched and can be switched to
  another rate, set to no rate, or given a typed rate. Lines with no rate are marked NO RATE and
  left out of the total. “Copy for Excel” puts the lines on the clipboard to paste into the
  quotation workbook with its cover and T&C.
- The Excel workbook gains a **Quotation** sheet in the office layout
  (`Item | Description | Unit | Quantity | Rate (S$) | Amount (S$) | Remarks`). Each quantity is a
  formula over the Dims rows it comes from (or the Earthwork sheet for backfill, disposal and
  formation), so a change to a dim flows through to the amount.
- “Example rates” loads a made-up list for trying the tool on the sample sheet. They are not KKL's
  rates.

## Open cut, squared the way our earthwork sheets do it

For an excavation row with a working space and/or a side slope, the dims stay net (as drawn) and the
quantity is built from three parts:

| Part | Pit (L x W, or area with perimeter P) | Trench (measured as a length) |
|---|---|---|
| Net | nos x plan area x depth | nos x L x W x depth |
| Working space | nos x (P + 4 ws) x ws x depth | nos x L x 2 ws x depth |
| Slope | nos x 0.5 x depth x (P + 4 ws + 4 (offset + ws)) x offset, offset = depth x slope | nos x 0.5 x depth x L x 2 offset |

Working space alone gives exactly the enlarged rectangle (L + 2 ws)(W + 2 ws). The slope wedge
follows the office convention (corner wedges taken at the full centre-line length), which is slightly
more than the geometric frustum. Checked against hand figures from two existing sheets: a 1.6 x 1.6
pit 1.70 deep with 0.5 m working space at 1:1.5 gives 4.35 + 7.14 + 44.65 = 56.14 m3.

## The Excel workbook

| Sheet | Content |
|---|---|
| Quantities | The take-off register for QS check: ref, section, client item, description, unit, our quantity (linked to Dims), basis (MEASURED / WORKED OUT / ASSUMED / TO CONFIRM), drawing and revision, where on the drawing, how to measure it, our working, mark-up sheet, then blank columns for the checking QS's own quantity, comment, name and date, reply and status |
| Dims | One line per measurement, squared by a live formula, with the drawing, page and scale it was measured at |
| Earthwork | The open-cut rows in the earthwork-sheet layout: nos, area, perimeter, L, W, excavation depth, net volume; working-space centre line, strip, volume; slope offset, top centre line, factor 0.5, volume; structure volume, total excavation, backfill, disposal — all formulas |
| Abstract | Totals by item (SUMIFS over Dims) |
| Quotation | The priced lines in the office layout: quantities linked to Dims or Earthwork, rate, amount, remarks (rate used, NO RATE, incomplete rows), total |
| Drawing list | Each sheet used, its drawing number, the scale used and whether it was checked |

Quantities are bank volumes; no bulking is applied unless the QS types a factor.

## Limits

- **Scanned PDFs** have no line work to pick. Trace and count still work; pick shape, pick run and
  tag count do not.
- **Several scales on one sheet**: the scale applies to the whole page view. Set the scale for the
  view being measured; a scale change offers to re-measure the rows already taken on that sheet.
- **Pick shape needs a closed outline** in one pen. Where a plan is drawn as loose lines, trace it.
- **Found on sheet** groups outlines by pen and shape. Hatching, title blocks and frames can appear
  too (tick the box to see everything; untick to keep to marked items and noted lines). A line type
  is one pen: if two drain sizes share a pen, take them with Pick run instead.
- **Tag count** counts text. A tag that also appears in a schedule or legend is counted there too;
  alt-click a marker to drop it.
- **Levels in sections and profiles** are often drawn as graphics, not text, and cannot be picked;
  type them.
- Bulk cut and fill from a topographical survey is a different job: use `earthworks/`.

## Checks

`earthworks/measure.js` holds the geometry and arithmetic; `earthworks/pricing.js` the rate reading, matching and quotation lines. `npm test` in `earthworks/` runs it against
`sample_takeoff.pdf`, a synthetic A1 foundation and external works plan with known quantities
(pile caps batched in one path, rotated, and as a block; an L-shaped basement; a branching drain; a
detail view at a second scale), against the open-cut hand figures above, the found-on-sheet scan (every cap group, manholes, both drain runs and a cap removed from the plan being flagged), and (`test/pricing.test.mjs`) against pasted quotation sheets, depth bands, rate matching and the worked-out backfill and disposal.
