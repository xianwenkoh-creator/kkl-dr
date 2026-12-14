#!/usr/bin/env python3
"""Synthetic foundation and external works plan with known quantities, for the general take-off tool.

Mimics what a subcontract tender drawing gives a QS: an A1 sheet at 1:200 with pile caps of three types (tagged
PC1..PC3, sizes in a schedule), a basement outline with levels, a U-drain run drawn as many short lines with a
branch, manholes drawn as circles, a pavement area, and a detail at 1:50. Built to exercise what CAD-exported PDFs
really do: many rectangles batched in ONE path, a block placed as a form XObject with rotation, curves.

Outputs (same folder): sample_takeoff.pdf, sample_takeoff.truth.json
"""
import json, math, os
SCALE = 200; PT_TO_M = 25.4 / 72 / 1000 * SCALE          # 0.070556 m per pt
W, H = 2383.94, 1683.78                                  # A1 landscape
def pt(X, Y): return (150 + X / PT_TO_M, 250 + Y / PT_TO_M)   # metres from the plan origin -> page points
def rect_pts(cx, cy, L, Wd, rot=0.0):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); out = []
    for dx, dy in [(-L/2, -Wd/2), (L/2, -Wd/2), (L/2, Wd/2), (-L/2, Wd/2)]: out.append(pt(cx + dx*c - dy*s, cy + dx*s + dy*c))
    return out
def esc(s): return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
ops = []
def rgb(r, g, b): ops.append(f"{r} {g} {b} RG")
def width(w): ops.append(f"{w} w")
def dash(on=None): ops.append(f"[{on}] 0 d" if on else "[] 0 d")
def line(a, b): ops.append(f"{a[0]:.2f} {a[1]:.2f} m {b[0]:.2f} {b[1]:.2f} l S")
def poly(pts, close=True): ops.append(" ".join(f"{x:.2f} {y:.2f} {'m' if i == 0 else 'l'}" for i, (x, y) in enumerate(pts)) + (" h S" if close else " S"))
def text(x, y, s, size=7, rot=0):
    if rot: c, s_ = math.cos(math.radians(rot)), math.sin(math.radians(rot)); ops.append(f"BT /F1 {size} Tf {c:.4f} {s_:.4f} {-s_:.4f} {c:.4f} {x:.2f} {y:.2f} Tm ({esc(s)}) Tj ET")
    else: ops.append(f"BT /F1 {size} Tf {x:.2f} {y:.2f} Td ({esc(s)}) Tj ET")
def circle(c, r):
    k = 0.5523 * r; x, y = c
    ops.append(f"{x+r:.2f} {y:.2f} m {x+r:.2f} {y+k:.2f} {x+k:.2f} {y+r:.2f} {x:.2f} {y+r:.2f} c {x-k:.2f} {y+r:.2f} {x-r:.2f} {y+k:.2f} {x-r:.2f} {y:.2f} c {x-r:.2f} {y-k:.2f} {x-k:.2f} {y-r:.2f} {x:.2f} {y-r:.2f} c {x+k:.2f} {y-r:.2f} {x+r:.2f} {y-k:.2f} {x+r:.2f} {y:.2f} c h S")

truth = {"scale": SCALE, "pt_to_m": PT_TO_M, "items": {}}
# frame and title block
rgb(0, 0, 0); width(1.5); poly([(30, 30), (W-30, 30), (W-30, H-30), (30, H-30)])
width(0.8); line((W-560, 30), (W-560, 230)); line((W-560, 230), (W-30, 230))
for y, s, sz in [(206, "PROPOSED 5-STOREY WAREHOUSE (SAMPLE)", 9), (188, "PILE CAP LAYOUT AND EXTERNAL WORKS PLAN", 9), (170, "DRAWING NO. S-101   REV B", 7), (152, "SCALE 1:200 @ A1", 7), (134, "SAMPLE SHEET FOR SOFTWARE TESTING ONLY", 7)]: text(W-550, y, s, sz)

# ---- basement outline (L-shape) with levels ----
B = [(10, 10), (70, 10), (70, 40), (45, 40), (45, 60), (10, 60)]
rgb(0.8, 0.1, 0.1); width(1.2); poly([pt(*q) for q in B])
rgb(0, 0, 0); text(*pt(14, 55), "BASEMENT B1  SSL 98.500", 7); text(*pt(14, 52.5), "EXISTING GROUND LEVEL 103.200", 6)
a = 0
for i in range(len(B)): x1, y1 = B[i]; x2, y2 = B[(i+1) % len(B)]; a += x1*y2 - x2*y1
truth["items"]["basement"] = {"area_m2": abs(a)/2, "perimeter_m": sum(math.dist(B[i], B[(i+1) % len(B)]) for i in range(len(B))), "ssl": 98.5, "egl": 103.2}

# ---- pile caps: PC1 batched in one path (12 no), PC2 as separate paths with some rotated (8 no), PC3 as a form XObject (4 no, one at 45 deg) ----
PC = {"PC1": (1.5, 1.5, 1.0), "PC2": (2.4, 1.5, 1.2), "PC3": (3.0, 3.0, 1.5)}
pc1 = [(16 + 9*i, 16 + 12*j) for i in range(4) for j in range(3)]
rgb(0, 0, 0.75); width(0.7)
ops.append(" ".join(" ".join(f"{x:.2f} {y:.2f} {'m' if k == 0 else 'l'}" for k, (x, y) in enumerate(rect_pts(cx, cy, 1.5, 1.5))) + " h" for cx, cy in pc1) + " S")
pc2 = [(52, 16, 0), (61, 16, 90), (52, 28, 0), (61, 28, 90), (20.5, 52, 0), (29.5, 52, 90), (38.5, 52, 0), (16, 46, 90)]
for cx, cy, rot in pc2: poly(rect_pts(cx, cy, 2.4, 1.5, rot))
pc3 = [(56, 22, 0), (65, 34, 0), (25, 34, 45), (34, 22, 0)]
for cx, cy, rot in pc3:
    x, y = pt(cx, cy); c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); k = 1 / PT_TO_M      # block drawn in metres, scaled on insert
    ops.append(f"q {c*k:.5f} {s*k:.5f} {-s*k:.5f} {c*k:.5f} {x:.2f} {y:.2f} cm /PC3 Do Q")
rgb(0, 0, 0)
for (cx, cy) in pc1: text(*pt(cx + 0.9, cy + 0.9), "PC1", 5)
for (cx, cy, _) in pc2: text(*pt(cx + 1.4, cy + 1.0), "PC2", 5)
for (cx, cy, _) in pc3: text(*pt(cx + 1.8, cy + 1.8), "PC3", 5)
for name, n in [("PC1", len(pc1)), ("PC2", len(pc2)), ("PC3", len(pc3))]: L, Wd, T = PC[name]; truth["items"][name] = {"count": n, "L": L, "W": Wd, "T": T, "area_each_m2": L*Wd}
# schedule
sx, sy = 1500, 1500
text(sx, sy, "PILE CAP SCHEDULE", 9); text(sx, sy-16, "MARK   SIZE (L x W x T) mm   COL (TOP OF CAP)   NOS", 7)
for k, (name, (L, Wd, T)) in enumerate(PC.items()): text(sx, sy-32-14*k, f"{name}   {int(L*1000)} x {int(Wd*1000)} x {int(T*1000)}   SSL -{0.3+0.1*k:.3f}   {truth['items'][name]['count']}", 7)
text(sx, sy-90, "NOTE: 50 THK LEAN CONCRETE BELOW ALL PILE CAPS. WORKING SPACE 300 ALL ROUND.", 6)

# ---- U-drain: main run drawn as 9 short lines (unambiguous chain), with a T-branch of 3 lines ----
main = [(5, 5), (30, 5), (55, 5), (78, 5), (78, 25), (78, 45), (78, 66), (50, 66), (25, 66), (5, 66)]
branch = [(78, 45), (88, 45), (98, 45), (98, 30)]
rgb(0, 0.5, 0.2); width(0.9); dash("6 3")
for i in range(len(main)-1): line(pt(*main[i]), pt(*main[i+1]))
rgb(0.5, 0.3, 0); 
for i in range(len(branch)-1): line(pt(*branch[i]), pt(*branch[i+1]))
dash(); rgb(0, 0, 0)
text(*pt(32, 3.2), "600 x 600 U-DRAIN (D1)", 6); text(*pt(86, 46), "450 x 450 U-DRAIN (D2)", 6)
truth["items"]["drain_D1"] = {"length_m": sum(math.dist(main[i], main[i+1]) for i in range(len(main)-1)), "segments": len(main)-1}
truth["items"]["drain_D2"] = {"length_m": sum(math.dist(branch[i], branch[i+1]) for i in range(len(branch)-1)), "segments": len(branch)-1}

# ---- manholes: circles (4 bezier curves each), 5 no, 1.2 m dia ----
mh = [(5, 5), (78, 5), (78, 66), (5, 66), (98, 30)]
rgb(0.4, 0, 0.5); width(0.8)
for c in mh: circle(pt(*c), 0.6 / PT_TO_M)
rgb(0, 0, 0)
for i, c in enumerate(mh): text(*pt(c[0] + 1, c[1] + 1), f"MH{i+1}", 6)
truth["items"]["manhole"] = {"count": len(mh), "dia_m": 1.2, "area_each_m2": math.pi * 0.36}

# ---- pavement area (trapezium) hatched boundary in its own pen ----
PV = [(84, 8), (108, 8), (108, 24), (90, 24)]
rgb(0.3, 0.3, 0.3); width(0.5); poly([pt(*q) for q in PV]); rgb(0, 0, 0); text(*pt(92, 15), "DRIVEWAY: 150 THK HARDCORE", 6)
a = 0
for i in range(len(PV)): x1, y1 = PV[i]; x2, y2 = PV[(i+1) % len(PV)]; a += x1*y2 - x2*y1
truth["items"]["pavement"] = {"area_m2": abs(a)/2, "thk_m": 0.15}

# ---- decoys: grid lines with bubbles, dimension, north arrow, a detail viewport at 1:50 ----
rgb(0.6, 0.6, 0.6); width(0.3); dash("10 3 2 3")
for i, gx in enumerate([10, 25, 40, 55, 70]): line(pt(gx, 0), pt(gx, 72)); 
dash(); rgb(0, 0, 0)
for i, gx in enumerate([10, 25, 40, 55, 70]): text(pt(gx, 73)[0]-3, pt(gx, 73)[1], chr(65+i), 8)
text(*pt(30, 8), "15000", 5); text(*pt(1, 68), "N", 9)
dx, dy = 1500, 700; width(0.8); poly([(dx, dy), (dx+500, dy), (dx+500, dy+400), (dx, dy+400)])
text(dx+10, dy+380, "DETAIL A - TYPICAL PILE CAP SECTION", 8); text(dx+10, dy+366, "SCALE 1:50", 7)
k50 = 1 / (25.4/72/1000*50); width(0.7); poly([(dx+80, dy+120), (dx+80+3.0*k50, dy+120), (dx+80+3.0*k50, dy+120+1.5*k50), (dx+80, dy+120+1.5*k50)])
text(dx+90, dy+100, "3000", 6); text(dx+80+3.0*k50+6, dy+150, "1500", 6); text(dx+90, dy+90, "50 LEAN CONCRETE", 6)
truth["detail_scale"] = 50

# ---- write PDF with a form XObject for PC3 ----
content = "\n".join(ops).encode("latin-1")
xo = "0 0 0.75 RG 0.01 w -1.5 -1.5 m 1.5 -1.5 l 1.5 1.5 l -1.5 1.5 l h S".encode()          # a 3.0 x 3.0 m square in block units (metres)
objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /XObject << /PC3 6 0 R >> >> >>".encode(),
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Type /XObject /Subtype /Form /BBox [-2 -2 2 2] /Length " + str(len(xo)).encode() + b" >>\nstream\n" + xo + b"\nendstream"]
out = b"%PDF-1.4\n"; offs = []
for i, o in enumerate(objs, 1): offs.append(len(out)); out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
x = len(out); out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
for o in offs: out += f"{o:010d} 00000 n \n".encode()
out += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n".encode()
here = os.path.dirname(os.path.abspath(__file__)); open(os.path.join(here, "sample_takeoff.pdf"), "wb").write(out)
truth["points"] = {"pc1_first": list(pt(*pc1[0])), "pc2_first": list(pt(pc2[0][0], pc2[0][1])), "pc3_first": list(pt(pc3[0][0], pc3[0][1])), "pc3_rot45": list(pt(pc3[2][0], pc3[2][1])), "basement_inside": list(pt(15, 30)), "pavement_inside": list(pt(100, 12)),
                   "drain_D1_mid": list(pt(42, 5)), "drain_D2_mid": list(pt(93, 45)), "mh_first": list(pt(*mh[0])), "detail_inside": [dx+120, dy+150]}
json.dump(truth, open(os.path.join(here, "sample_takeoff.truth.json"), "w"), indent=1); print(json.dumps(truth["items"], indent=1))
