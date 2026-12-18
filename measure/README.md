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
   The tool starts from the scale written beside the word "Scale" (the title block), not the first 1:n it
   finds: drainage plans are full of gradients written the same way (`GR 1:250`, `G=1:400`,
   `600 WIDE DRAIN-1:300`), and those are left out. If the title block gives a sheet size (`1:750 @ A1`) and
   the PDF page is another size (printed to A3), it says so: set the scale by two clicks.
3. **Item** — section, item, BQ reference, unit (m3, m2, m, nr, t), width, depth or thickness, factor,
   working space and side slope. Depth can be typed as a build-up (`1.5+0.15+0.05`) or taken from two
   levels on the sheet (top − bottom + extra); the build-up stays a formula in Excel. Items used
   before are kept as buttons.
4. **Measure**
   - **Pick shape** — click inside an outline. On a CAD or Revit PDF the tool uses the drawing's own
     line work, so nothing is traced: a rectangle comes in as L x W, anything else as area and
     perimeter. A long thin outline (a wall drawn as its outline) comes in as its centre line x its
     width. With "all identical shapes" ticked, one click finds every copy on the sheet,
     including rotated or mirrored ones and CAD blocks, and enters the count.
     A section drawn as separate lines, with no closed outline, is taken as the region those lines
     enclose round the click (lines of other pens, such as the ground line or dimensions, are ignored);
     so is one sitting inside a frame drawn round a group of sections. Hold the mouse still to see it.
   - **Pick run** — click a drawn line. The tool follows the joined lines of the same pen and stops
     at a branch: drains, kerbs, pipes, hoarding. A wall drawn as its outline is taken along its
     centre line (the working shows both sides and the width).
   - **Markups** — measured lines and areas someone else drew on the PDF (Bluebeam, Acrobat), clouds
     and stamps stay on screen but are never picked or measured: the sheet status counts them, with
     their own text (`38.50 m`) on hover, so their take-off does not slip into yours.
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

## Drains, culverts, retaining walls, sheet piling and sumps

These are taken the way a QS squares them: the typical section times the length, stretch by stretch, with the
depth taken from the levels at each end. The **Drains & walls** tab holds the section types:

| Type | H (changes along the run) | Rows it makes, per stretch |
|---|---|---|
| RC U-drain, cast in situ | top of drain − invert | excavation (working space, slope), blinding, base, walls, rebar, formwork to walls and base edges |
| Precast U-drain | top of unit − invert | excavation, bedding, supply and lay (m) |
| RC box culvert | internal height | excavation (with fill over), blinding, base, walls, top slab, rebar, formwork to walls, soffit and edges |
| RC cantilever retaining wall | top of wall − top of base | base excavation, blinding, base, stem, rebar, formwork, waterproofing, granular layer, fill over heel, subsoil pipe, weepholes |
| Sheet pile wall (ERSS) | excavation depth retained | sheet piles m² (depth + embedment + cut-off) |
| Sump / catchpit / chamber | cover level − top of base, each | pit excavation, blinding, base, walls (centre line), rebar, formwork, cover |

- **Typical section…** shows the dimensions (internal width, wall and base thickness, blinding, working space, side
  slope, rebar kg/m³) and the parts. Each part is a short formula in those names and H (`B+2*t`, `4*H`,
  `ceil(len/sw)`). Set them from the drawing's typical section, or save a copy as a new type for another drain size.
- A run comes from a line on the drawing (**Found on sheet → section…**), a length row in the dims list (**⤳**), or
  a typed length. Split it into stretches at each sump or change of fall. For each end, type H, or the two levels
  (cover and invert), or press **Pick levels** and click them on the drawing. Splitting a stretch puts the halfway
  depth at the split.
- Each stretch is squared over its length with the depth varying in a straight line (Simpson's rule, exact for the
  walls and the trench; the side-slope wedge is taken on the average depth as on the office's earthwork sheets).
  Excavation is banded for pricing by the stretch's average depth.
- The rows go into the dims list with the stretch and its depths as the remark and the build-up as the working.
  They are rebuilt whenever the run or its type changes, so change dimensions in the tab, not in the list.
- Backfill and disposal follow from the excavation rows as before. For a retaining wall the structure below ground
  is the base, blinding and the stem up to front ground, so the soil back over the toe and heel counts as backfill.
- **From long section** (on a run) reads the stretches off a long-section table: click one number in the top row, one
  in the bottom row and one in the chainage row. Every column becomes a stretch end; the rows' own titles are shown,
  the horizontal scale is checked against the chainages, a chainage written out of place is flagged and corrected
  from where it stands, a missing level is interpolated, and From/To limit the chainages taken. When the run was
  measured on plan and the chainages add up to more than 0.5% less or more (the chainage runs along the road beside
  the wall, say), the stretches are fitted to the plan length with their levels unchanged; untick to keep the
  chainage lengths. The run card says which page and chainages the stretches came from and any notes to check.
- A cantilever wall's bottom row can be the **toe** (underside of base) instead of the top of base: then
  H = top of wall − toe − base thickness. The long-section reader ticks this when the row is titled TOE.
- Rebar is an allowance in kg/m³ per element until there is a bar bending schedule; the tool does not produce a BBS.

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
- **Pick shape needs the shape closed in one pen**, as one outline or as separate lines that meet. Lines that stop
  short by more than about 0.35 pt, or a section whose walls and slab are drawn in different pens, are not closed:
  trace them. A section drawn as two touching rectangles (wall and slab) comes in one rectangle at a time.
- **Levels for drains** are read from text (`CL 103.300`, `IL 102.100`, `TW 104.500`), or from a long-section table
  with From long section. Levels drawn as graphics must be typed.
- **Found on sheet** groups outlines by pen and shape. Hatching, title blocks and frames can appear
  too (tick the box to see everything; untick to keep to marked items and noted lines). A line type
  is one pen: if two drain sizes share a pen, take them with Pick run instead.
- **How CAD prints line work**: Civil 3D and AutoCAD often print a thick polyline as filled triangles and a
  dashed line as separate dashes. The tool reads a filled strip as a line along its middle and joins dashes
  across their gaps, so line lengths and Pick run follow the drafted line. Legend samples (the same short
  sample of each line type set out in a column) are left out of the totals. Line types told apart only by
  their tick marks (French drain Type 1, 2a, 3a on the same base line) come out as one line type: split
  them with Pick run.
- **Sheets printed from MicroStation** can have no text at all (the lettering is drawn as lines): no scale,
  labels or levels can be read. Set the scale by two clicks on the bar scale and type the levels.
- **Tag count** counts text. A tag that also appears in a schedule or legend is counted there too;
  alt-click a marker to drop it.
- **Levels in sections and profiles** are often drawn as graphics, not text, and cannot be picked;
  type them.
- Bulk cut and fill from a topographical survey is a different job: use `earthworks/`.

## Checks

`earthworks/measure.js` holds the geometry and arithmetic; `earthworks/pricing.js` the rate reading, matching and quotation lines. `npm test` in `earthworks/` runs it against
`sample_drainage.pdf` (a synthetic external drainage and retaining wall plan: RC drain sump to sump with cover and
invert levels, a precast branch, sumps with a schedule, a wall with top-of-wall and base levels; `test/sample_drainage.test.mjs`
takes it off and checks the hand figures, `test/sections.test.mjs` checks each section type), and
`sample_takeoff.pdf`, a synthetic A1 foundation and external works plan with known quantities
(pile caps batched in one path, rotated, and as a block; an L-shaped basement; a branching drain; a
detail view at a second scale), against the open-cut hand figures above, the found-on-sheet scan (every cap group, manholes, both drain runs and a cap removed from the plan being flagged), and (`test/pricing.test.mjs`) against pasted quotation sheets, depth bands, rate matching and the worked-out backfill and disposal.
Synthetic sheets written in the tests cover the rest: walls drawn as outlines read as strips (`test/linework.test.mjs`),
a long-section table with a chainage written out of place, a step, a missing level and a toe row
(`test/longsection.test.mjs`), an H-shaped wall section drawn as separate lines crossed by a ground line and a
dimension (`test/region.test.mjs`), and measurement markups laid over a wall (`test/markups.test.mjs`).
