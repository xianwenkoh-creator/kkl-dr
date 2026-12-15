#!/usr/bin/env python3
"""Synthetic external drainage and retaining wall plan with known quantities, for the take-off tool.

What a drainage / earthworks subcontract tender sheet gives the QS: an A1 plan at 1:200 with a cast-in-situ RC U-drain
(D1) running sump to sump, a precast U-drain branch (D2), sumps SP1..SP4 drawn as squares with a schedule, cover and
invert levels written at each sump, an RC retaining wall (RW1) with top-of-wall and top-of-base levels along it,
existing ground spot levels, notes giving the typical sections, and a typical section detail at 1:20. Line work is
drawn the way CAD exports it: runs in several pieces per pen.

Outputs (same folder): sample_drainage.pdf, sample_drainage.truth.json
"""
import json, math, os
SCALE = 200; PT_TO_M = 25.4 / 72 / 1000 * SCALE
W, H = 2383.94, 1683.78
def pt(X, Y): return (150 + X / PT_TO_M, 250 + Y / PT_TO_M)
def esc(s): return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
ops = []
def rgb(r, g, b): ops.append(f"{r} {g} {b} RG")
def width(w): ops.append(f"{w} w")
def dash(on=None): ops.append(f"[{on}] 0 d" if on else "[] 0 d")
def line(a, b): ops.append(f"{a[0]:.2f} {a[1]:.2f} m {b[0]:.2f} {b[1]:.2f} l S")
def poly(pts, close=True): ops.append(" ".join(f"{x:.2f} {y:.2f} {'m' if i == 0 else 'l'}" for i, (x, y) in enumerate(pts)) + (" h S" if close else " S"))
def text(x, y, s, size=7): ops.append(f"BT /F1 {size} Tf {x:.2f} {y:.2f} Td ({esc(s)}) Tj ET")
def square(cx, cy, s): return [pt(cx - s/2, cy - s/2), pt(cx + s/2, cy - s/2), pt(cx + s/2, cy + s/2), pt(cx - s/2, cy + s/2)]
def pieces(a, b, n):   # one straight run drawn as n CAD pieces
    for k in range(n): line(pt(a[0] + (b[0]-a[0])*k/n, a[1] + (b[1]-a[1])*k/n), pt(a[0] + (b[0]-a[0])*(k+1)/n, a[1] + (b[1]-a[1])*(k+1)/n))
truth = {"scale": SCALE, "pt_to_m": PT_TO_M, "items": {}}

rgb(0, 0, 0); width(1.5); poly([(30, 30), (W-30, 30), (W-30, H-30), (30, H-30)])
width(0.8); line((W-560, 30), (W-560, 230)); line((W-560, 230), (W-30, 230))
for y, s, sz in [(206, "PROPOSED FACTORY EXTERNAL WORKS (SAMPLE)", 9), (188, "EXTERNAL DRAINAGE AND RETAINING WALL PLAN", 9), (170, "DRAWING NO. C-201   REV A", 7), (152, "SCALE 1:200 @ A1", 7), (134, "SAMPLE SHEET FOR SOFTWARE TESTING ONLY", 7)]: text(W-550, y, s, sz)
# site boundary
rgb(0.6, 0.6, 0.6); width(0.4); dash("12 3 2 3"); poly([pt(0, 0), pt(110, 0), pt(110, 70), pt(0, 70)]); dash()

# ---- sumps SP1..SP4: 900 x 900 internal, 200 walls -> 1.3 x 1.3 outside; cover and invert levels written beside ----
SP = {"SP1": ((8, 8), 103.300, 102.300), "SP2": ((48, 8), 103.250, 102.100), "SP3": ((88, 8), 103.150, 101.900), "SP4": ((88, 48), 103.000, 101.700)}
rgb(0, 0.3, 0.7); width(0.8)
for name, (c, cl, il) in SP.items(): poly(square(c[0], c[1], 1.3))
rgb(0, 0, 0)
for name, (c, cl, il) in SP.items():
    x, y = pt(c[0] + 1.0, c[1] + 1.0); text(x, y, name, 6); text(x, y - 9, f"CL {cl:.3f}", 5); text(x, y - 17, f"IL {il:.3f}", 5)
truth["items"]["sumps"] = {"count": 4, "outside_m": 1.3, "internal_m": 0.9, "levels": {k: {"CL": v[1], "IL": v[2]} for k, v in SP.items()}}

# ---- D1: RC U-drain 600 wide, sump to sump, each stretch in 3 pieces ----
d1 = ["SP1", "SP2", "SP3", "SP4"]
rgb(0, 0.5, 0.2); width(0.9); dash("6 3")
for a, b in zip(d1, d1[1:]): pieces(SP[a][0], SP[b][0], 3)
dash(); rgb(0, 0, 0); text(*pt(20, 9.5), "600W RC U-DRAIN (D1)", 6)
truth["items"]["drain_D1"] = {"length_m": sum(math.dist(SP[a][0], SP[b][0]) for a, b in zip(d1, d1[1:])), "stretches": [[a, b, math.dist(SP[a][0], SP[b][0])] for a, b in zip(d1, d1[1:])]}

# ---- D2: precast U-drain 450 wide, branch into SP2 from the north, 2 pieces; levels at the head ----
rgb(0.5, 0.3, 0); width(0.9); dash("3 2"); pieces((48, 40), (48, 8), 2); dash(); rgb(0, 0, 0)
text(*pt(49, 30), "450W PRECAST U-DRAIN (D2)", 6); hx, hy = pt(49, 41); text(hx, hy, "CL 103.400", 5); text(hx, hy - 8, "IL 102.550", 5); text(*pt(49.5, 10.5), "IL 102.250", 5)
truth["items"]["drain_D2"] = {"length_m": 32.0, "levels": {"head": {"CL": 103.4, "IL": 102.55}, "SP2": {"IL": 102.25}}}

# ---- RW1: RC cantilever retaining wall along the north, 2 pieces; top of wall / top of base levels at three points ----
rgb(0.6, 0, 0.5); width(2.0); pieces((10, 62), (100, 62), 2); rgb(0, 0, 0)
text(*pt(40, 63.5), "RC RETAINING WALL (RW1)", 6)
RW = [(10, 105.000, 102.000), (55, 104.700, 102.000), (100, 104.500, 102.200)]
for X, tw, tb in RW: x, y = pt(X, 60.5); text(x, y, f"TW {tw:.3f}", 5); text(x, y - 8, f"TB {tb:.3f}", 5)
truth["items"]["wall_RW1"] = {"length_m": 90.0, "levels": [{"x": X, "TW": tw, "TB": tb} for X, tw, tb in RW]}

# ---- existing ground spot levels ----
rgb(0, 0, 0); width(0.5)
for X, Y, v in [(20, 30, 103.45), (60, 30, 103.30), (100, 30, 103.10), (30, 50, 103.80), (75, 55, 104.10)]: x, y = pt(X, Y); line((x - 2, y - 2), (x + 2, y + 2)); line((x - 2, y + 2), (x + 2, y - 2)); text(x + 4, y, f"+{v:.2f}", 5)

# ---- sump schedule and notes ----
sx, sy = 1500, 1500
text(sx, sy, "SUMP SCHEDULE", 9); text(sx, sy - 16, "MARK   INTERNAL SIZE mm   DEPTH   NOS", 7)
for k, name in enumerate(SP): text(sx, sy - 32 - 14 * k, f"{name}   900 x 900   SEE LEVELS   1", 7)
notes = ["NOTES:", "1. D1: 600W RC U-DRAIN, WALLS 150 THK, BASE 150 THK ON 50 THK LEAN CONCRETE. TOP OF DRAIN AT COVER LEVEL.",
         "2. D2: 450W PRECAST U-DRAIN (OUTSIDE 750) ON 100 THK LEAN CONCRETE BEDDING.",
         "3. SUMPS: 200 THK RC WALLS AND BASE ON 75 THK LEAN CONCRETE. GRATING TO ALL SUMPS.",
         "4. RW1: RC CANTILEVER WALL, BASE 2000 x 350, STEM 250, 75 LEAN CONCRETE. WEEPHOLES AT 1500 C/C.",
         "5. WORKING SPACE 300 TO DRAINS AND SUMPS, 600 TO RETAINING WALL. ALL LEVELS IN METRES (SHD)."]
for k, s in enumerate(notes): text(sx, sy - 110 - 12 * k, s, 6)

# ---- typical section of D1 at 1:20 in its own viewport ----
dx, dy = 1500, 650; width(0.8); poly([(dx, dy), (dx + 520, dy), (dx + 520, dy + 420), (dx, dy + 420)])
text(dx + 10, dy + 400, "TYPICAL SECTION D1 - 600W RC U-DRAIN", 8); text(dx + 10, dy + 386, "SCALE 1:20", 7)
k20 = 1 / (25.4 / 72 / 1000 * 20); ox, oy = dx + 140, dy + 80
U = [(0, 0), (0.9, 0), (0.9, 1.2), (0.75, 1.2), (0.75, 0.15), (0.15, 0.15), (0.15, 1.2), (0, 1.2)]
width(0.7); poly([(ox + a * k20, oy + b * k20) for a, b in U])
text(ox + 0.2 * k20, oy - 14, "50 LEAN CONCRETE", 6); text(ox + 0.32 * k20, oy + 0.5 * k20, "600", 6); text(ox + 0.95 * k20, oy + 0.6 * k20, "VARIES", 6)
truth["detail_scale"] = 20

content = "\n".join(ops).encode("latin-1")
objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>".encode(),
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
out = b"%PDF-1.4\n"; offs = []
for i, o in enumerate(objs, 1): offs.append(len(out)); out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
x = len(out); out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
for o in offs: out += f"{o:010d} 00000 n \n".encode()
out += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n".encode()
here = os.path.dirname(os.path.abspath(__file__)); open(os.path.join(here, "sample_drainage.pdf"), "wb").write(out)
truth["points"] = {"d1_mid": list(pt(28, 8)), "d2_mid": list(pt(48, 25)), "rw_mid": list(pt(30, 62)), "sp1": list(pt(8, 8))}
json.dump(truth, open(os.path.join(here, "sample_drainage.truth.json"), "w"), indent=1); print(json.dumps(truth["items"]["drain_D1"]))
