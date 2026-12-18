# KKL DR tools
Internal daily-report site-capture tools. index.html = DR Capture, verify.html = Engineer Verify.

The SKYTOPIA Site Safety CMS moved to its own repo:
https://github.com/xianwenkoh-creator/skytopia-safety
(app: https://xianwenkoh-creator.github.io/skytopia-safety/)

## KKL Document AI (prototype)
`ai/index.html` — a civils.ai-style document workbench in the same single-file style: load
tender/project PDFs, text or CSV files, then run one of five agents — Ask, Check, Extract,
Compare, Takeoff assist. Answers cite pages; a click opens the cited page. Extract, Compare
and Takeoff assist return tables with CSV download. Each run shows tokens and an estimated
cost, and a "Mark checked" step stamps initials before export (same idea as DR Verify).

- Bring your own Anthropic API key (Settings; stored only in that browser). For shared use,
  the Phase 1 service in the blueprint keeps the key on a server.
- Limits per run: 600 pages and about 30 MB of documents. Scanned drawings without a text
  layer are read visually but cannot be page-cited. Measured lengths/areas/volumes are out of
  scope on purpose (counts and schedule reads only).
- Page previews use pdf.js from cdnjs; everything else is in the one file.

## Takeoff engine spikes
`takeoff/` — synthetic drawing with ground truth and three measurement spikes (PyMuPDF, pdf.js,
raster/OpenCV) that back the takeoff system plan. See `takeoff/README.md` for results.

## KKL Earthworks (cut and fill from PDF)
`earthworks/index.html` — the QS's bulk-excavation method as a tool, for both kinds of drawing set.
From a topographical survey it reads the spot levels and snaps each to its marker, reads the E/N grid
(or the declared scale, or a two-click calibration), lets the QS draw excavation zones and set each
zone's final excavation level (typed, picked off the sheet, from the levels found on the design PDF,
or derived from a slab level less deductions), then computes cut and fill per zone by depth band.
From an excavation layout plan with formation platforms (an ERSS plan and its sections) it reads the
levels written to datum (`-12.00m SHD`) and the gradients on the sheet, takes the slope rules and
berms from the sections, and builds the excavated surface as the lowest of every platform and its
batter, giving the cut per platform, on the slopes, by depth band and by construction stage. On a vector PDF the
closed outlines drawn in the toe-line pen become the platforms with their labels, no tracing; a DXF
gives the same from its layers;
surveyed boundary coordinates can be pasted; a measurement schedule (the QS's dims list) drives the
tracing. The architect's plan is laid over the survey on the spot levels both sheets carry (or by two
points), so the zones are traced over the building footprint. Colour overlay for checking, CSV export and a checked-by stamp. `earthworks/engine.js` holds the arithmetic
and is tested with `npm test` against two synthetic sheets with independent truth volumes (see
`earthworks/README.md`).

## KKL Take-off (measure off the PDF)
`measure/index.html` — the general measuring tool for the QS who works straight off the PDF: set the
scale, name the item, then click. A click inside an outline takes its L x W or area from the
drawing's own line work and can find every identical outline on the sheet; a click on a line follows
the run; corners can be traced with snap on scanned sheets; tags can be counted. Each sheet is
scanned when it opens and a "Found on sheet" list shows the repeated outlines with their marks and
sizes, the line types with total lengths, and the labels, checked against the schedule, each ready to
take with one click; keyboard shortcuts and undo keep the hands on the drawing. Drains, culverts,
retaining walls, sheet piling and sumps are taken as typical section × length, stretch by stretch, with
the depth from the cover/invert or wall levels picked off the sheet; each gives excavation, blinding,
concrete, formwork, rebar allowance and the extras (weepholes, waterproofing, subsoil drain) as dims rows. Each measurement is a
row in a dims list (nos, L, W, D, working space, slope, area, factor) that the QS can edit. Open-cut
rows are squared as net + working-space strip + slope wedge, the way the office's earthwork sheets
do it. Output is an Excel workbook (QS-check register, dims with live formulas, earthwork sheet with
backfill and disposal, abstract, drawing list) and the marked-up sheet. A Rates tab takes the rate
list (pasted, or read from a past quotation) and a Quotation tab prices the take-off: each item is
matched to a rate, excavation is split by depth band, backfill and disposal are worked out from the
excavation, and the QS can switch or type any rate. The quotation goes to Excel in the office layout
with quantities linked to the dims. Rates never leave the browser. See `measure/README.md`.

## Takeoff system plan
- `research/takeoff-system-plan.md` — the plan for reducing QS effort on takeoffs: a calculation
  engine over four measured primitives, capture of the QSs' existing workbooks and markups, staged
  hand-over to the machine with statistical gates, and a first-90-days schedule.
  `research/takeoff.html` is the same as one page.
- Supporting evidence: `takeoff-research-digest.md` (seven research topics), `takeoff-designs.json`
  (five designs), `takeoff-judgements.json` (three judges), `takeoff-verification.json` (three
  sceptics on fourteen claims), `takeoff-open-questions.md` (what only KKL can answer).

## Research
- `research/civils-ai-study.md` — what civils.ai is, sells, charges and (inferred) how it works.
- `research/kkl-ai-blueprint.md` — use cases ranked for KKL, build/buy, the five agents,
  architecture by phase, cost model, confidentiality rules, 12-week pilot plan.
- `research/blueprint.html` — the same, as one shareable page.
