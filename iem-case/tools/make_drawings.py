#!/usr/bin/env python3
"""Generate dimensioned, ruler-checkable drawings (PNG, mm coordinates, 1:1)."""
from __future__ import annotations
import json, math
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon, FancyBboxPatch, Rectangle, Circle, FancyArrowPatch

IEM = Path(__file__).resolve().parents[1]
IMAGES = IEM / "images"
IMAGES.mkdir(exist_ok=True)
INFO = json.loads((IEM / "params.json").read_text())
P, D = INFO["params"], INFO["derived"]

INK = "#18222d"
MUTED = "#5a6876"
MAT = "#dbe4ec"
MAT_EDGE = "#1d2b38"
POCKET = "#f7b267"
POCKET_EDGE = "#a85a00"
CHANNEL = "#8ecae6"
CHANNEL_EDGE = "#14607d"
SCOOP = "#fbd9ad"
RED = "#b42318"
LIP = "#c5d8e6"

plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 7, "axes.linewidth": 0.6})


def catmull_closed(points, samples=14):
    pts = [(float(x), float(y)) for x, y in points]
    n = len(pts)
    out = []
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for s in range(samples):
            t = s / samples
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    return np.array(out)


def pocket_outline(i):
    cx = P["pocket_center_x"]
    cy = D["pocket_centers_y"][i]
    sign = -1.0 if P["pocket_mirror"][i] else 1.0
    loc = catmull_closed(P["pocket_control_points"], 14)
    return np.column_stack([cx + sign * loc[:, 0], cy + loc[:, 1]])


def rounded_rect_pts(cx, cy, w, l, r, n=10):
    r = min(r, w / 2, l / 2)
    pts = []
    for (ox, oy, a0) in [(w / 2 - r, l / 2 - r, 0), (-w / 2 + r, l / 2 - r, 90), (-w / 2 + r, -l / 2 + r, 180), (w / 2 - r, -l / 2 + r, 270)]:
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + ox + r * math.cos(a), cy + oy + r * math.sin(a)))
    return np.array(pts)


def stadium_pts(x0, x1, yc, width, n=24):
    r = width / 2
    left = [(x0 + r * math.cos(math.pi * (0.5 + k / n)), yc + r * math.sin(math.pi * (0.5 + k / n))) for k in range(n + 1)]
    right = [(x1 + r * math.cos(math.pi * (-0.5 + k / n)), yc + r * math.sin(math.pi * (-0.5 + k / n))) for k in range(n + 1)]
    return np.array(left + right)


def arrow(ax, x1, y1, x2, y2, color=INK, lw=0.55, ms=5, z=10):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="<|-|>", mutation_scale=ms, lw=lw, color=color, shrinkA=0, shrinkB=0, zorder=z))


def label(ax, text, x, y, **kw):
    kw.setdefault("zorder", 14)
    kw.setdefault("fontsize", 6.0)
    kw.setdefault("color", INK)
    kw.setdefault("bbox", dict(boxstyle="square,pad=0.18", fc="white", ec="none", alpha=0.93))
    ax.text(x, y, text, **kw)


def dim_h(ax, x1, x2, y, text, ext_from=None, color=INK, fs=6.2, tx=None, ty=None, va="bottom", ha="center", lw=0.5, ext=True):
    if ext_from is not None and ext:
        s = 1.0 if y > ext_from else -1.0
        for x in (x1, x2):
            ax.plot([x, x], [ext_from + s * 0.8, y + s * 1.6], color=color, lw=0.38, zorder=6)
    arrow(ax, x1, y, x2, y, color=color, lw=lw)
    if text:
        ax.text(tx if tx is not None else (x1 + x2) / 2, ty if ty is not None else y + 0.9, text,
                ha=ha, va=va, fontsize=fs, color=color, zorder=11,
                bbox=dict(boxstyle="square,pad=0.1", fc="white", ec="none", alpha=0.9))


def dim_v(ax, y1, y2, x, text, ext_from=None, color=INK, fs=6.2, tx=None, ty=None, va="center", ha="left", lw=0.5, ext=True):
    if ext_from is not None and ext:
        s = 1.0 if x > ext_from else -1.0
        for y in (y1, y2):
            ax.plot([ext_from + s * 0.8, x + s * 1.6], [y, y], color=color, lw=0.38, zorder=6)
    arrow(ax, x, y1, x, y2, color=color, lw=lw)
    if text:
        ax.text(tx if tx is not None else x + 1.0, ty if ty is not None else (y1 + y2) / 2, text,
                ha=ha, va=va, fontsize=fs, color=color, rotation=90, zorder=11,
                bbox=dict(boxstyle="square,pad=0.1", fc="white", ec="none", alpha=0.9))


def ruler_bar(ax, x0, y0, length=50, minor=1, major=10, color=INK, fs=5.0, label_text=True):
    ax.add_patch(Rectangle((x0, y0), length, 3.2, fc="#f4f7fa", ec=color, lw=0.6, zorder=8))
    for k in range(0, length + 1, minor):
        h = 3.2 if k % major == 0 else (2.1 if k % 5 == 0 else 1.2)
        ax.plot([x0 + k, x0 + k], [y0, y0 + h], color=color, lw=0.55 if k % major == 0 else 0.35, zorder=9)
        if k % major == 0:
            ax.text(x0 + k, y0 + 4.0, f"{k}", ha="center", va="bottom", fontsize=fs, color=color, zorder=9)
    if label_text:
        ax.text(x0 + length + 4, y0 + 1.6, "mm — ruler check bar (50 mm at 100% print)", ha="left", va="center", fontsize=fs, color=color, zorder=9)


def title_block(ax, W, H, title, subtitle, page="1 / 2"):
    ax.text(11, H - 7.5, title, fontsize=13.0, fontweight="bold", color=INK, va="top", zorder=20)
    ax.text(11, H - 13.2, subtitle, fontsize=7.2, color=MUTED, va="top", zorder=20)
    ax.plot([11, W - 11], [H - 18.6, H - 18.6], color=INK, lw=0.7, zorder=20)
    ax.text(W - 11, H - 7.5, "wvaughansc.github.io/iem-case", fontsize=7.3, color=INK, ha="right", va="top", zorder=20)
    ax.text(W - 11, H - 12.0, f"Sheet {page}  •  Units: mm  •  Source: iem_case.py", fontsize=6.3, color=MUTED, ha="right", va="top", zorder=20)


def new_page(W, H, dpi=200):
    fig = plt.figure(figsize=(W / 25.4, H / 25.4), dpi=dpi)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, W)
    ax.set_ylim(0, H)
    ax.set_aspect("equal")
    ax.axis("off")
    fig.patch.set_facecolor("white")
    return fig, ax


# =============================================================================
# Sheet 1: insert, A4 landscape true size
# =============================================================================
def make_insert_drawing():
    W, H = 297.0, 210.0
    fig, ax = new_page(W, H)
    title_block(ax, W, H,
                "IEM CASE INSERT — PLACEHOLDER FIT PROTOTYPE v1",
                "Top view with hinge at TOP  •  True size 1:1 on A4  •  Print at 100% / Actual size (do not use 'fit to page')",
                "1 / 2")

    # ============ TOP VIEW ============
    ox, oy = 50.0, 69.0
    IW, IL, IH = P["insert_width"], D["insert_length"], P["insert_height"]
    l1, w1 = D["pocket_span_length"], D["pocket_span_width"]

    def T(x, y):
        return (ox + x, oy + y)

    ax.text(ox - 1, 186.6, "TOP VIEW — viewed from above, hinge side at top", fontsize=8.3, fontweight="bold", color=INK, va="bottom")

    # body, low lip strip, channel, pockets, doorways, scoops
    ax.add_patch(FancyBboxPatch(T(0, 0), IW, IL, boxstyle=f"round,pad=0,rounding_size={P['outer_corner_radius']}", fc=MAT, ec=MAT_EDGE, lw=1.0, zorder=2))
    lip = P["channel_left_lip"]
    ax.add_patch(Rectangle(T(0, 0), lip, IL, fc=LIP, ec=CHANNEL_EDGE, lw=0.55, zorder=3))
    ch0, ch1 = D["channel_x0"], D["channel_x1"]
    ax.add_patch(Rectangle(T(ch0, 0), ch1 - ch0, IL, fc=CHANNEL, ec=CHANNEL_EDGE, lw=0.7, zorder=4))
    ax.plot([ox + D["channel_xc"], ox + D["channel_xc"]], [oy - 2, oy + IL + 2], ls=(0, (5, 2, 1.2, 2)), color=CHANNEL_EDGE, lw=0.55, zorder=7)
    for i in range(2):
        pts = pocket_outline(i)
        ax.add_patch(Polygon(np.column_stack([pts[:, 0] + ox, pts[:, 1] + oy]), closed=True, fc=POCKET, ec="none", zorder=5))
    for i in range(2):
        yc = D["pocket_centers_y"][i] + P["connector_slot_y_offset"]
        sp = stadium_pts(D["channel_xc"] - 1.0, P["pocket_center_x"], yc, P["connector_slot_width"])
        ax.add_patch(Polygon(np.column_stack([sp[:, 0] + ox, sp[:, 1] + oy]), closed=True, fc="#d6eef8", ec=CHANNEL_EDGE, lw=0.8, zorder=6))
    for i, direction in ((0, -1.0), (1, 1.0)):
        end = D["pocket_front_extent"] if i == 0 else D["pocket_back_extent"]
        ya = end - direction * P["finger_scoop_inside"]
        yb = end + direction * P["finger_scoop_outside"]
        rp = rounded_rect_pts(P["pocket_center_x"], (ya + yb) / 2, P["finger_scoop_width"], abs(yb - ya), min(3.0, abs(yb - ya) / 2 - 0.01))
        ax.add_patch(Polygon(np.column_stack([rp[:, 0] + ox, rp[:, 1] + oy]), closed=True, fc=SCOOP, ec=POCKET_EDGE, lw=0.7, zorder=6))
    for i in range(2):
        pts = pocket_outline(i)
        ax.plot(pts[:, 0] + ox, pts[:, 1] + oy, color=POCKET_EDGE, lw=0.85, zorder=7)
        cx, cy = ox + P["pocket_center_x"], oy + D["pocket_centers_y"][i]
        ax.plot([cx - 3, cx + 3], [cy, cy], color="#6b3a00", lw=0.4, zorder=8)
        ax.plot([cx, cx], [cy - 3, cy + 3], color="#6b3a00", lw=0.4, zorder=8)
        ax.text(cx, cy + 9.2, ["POCKET 1 (front)\nmirrored placeholder", "POCKET 2 (back)\nmirrored placeholder"][i],
                ha="center", va="center", fontsize=6.3, color="#5b3000", fontweight="bold", zorder=9, linespacing=1.15)

    # left note (left margin is free)
    label(ax, "LEFT EDGE\nlow 12 mm wall. Cable can lift out\nhere to the open left compartment.", 10.5, oy + 93, ha="left", va="center", fontsize=6.0, color=CHANNEL_EDGE)
    ax.annotate("", xy=(ox + 0.8, oy + 88), xytext=(40.5, oy + 90), arrowprops=dict(arrowstyle="-|>", lw=0.6, color=CHANNEL_EDGE, shrinkA=0, shrinkB=0), zorder=12)

    # orientation arrows (right gap)
    label(ax, "HINGE SIDE (BACK)\n↑ top of view", 108, oy + IL - 5.0, ha="left", va="center", fontsize=6.1, fontweight="bold")
    ax.annotate("", xy=(ox + IW / 2, oy + IL + 0.3), xytext=(107.0, oy + IL - 5.0), arrowprops=dict(arrowstyle="-|>", lw=0.65, color=INK, shrinkA=0, shrinkB=0), zorder=12)
    label(ax, "FRONT (door side)\n↓ bottom of view", 10.5, oy - 12.0, ha="left", va="center", fontsize=6.1, fontweight="bold")
    ax.annotate("", xy=(ox + 1.0, oy + 1.5), xytext=(35.0, oy - 10.5), arrowprops=dict(arrowstyle="-|>", lw=0.65, color=INK, shrinkA=0, shrinkB=0), zorder=12)

    # right-side chain of length dimensions + overall length
    chain_x = 97.0
    ys = [0, D["pocket_front_extent"], D["pocket_front_extent"] + l1, D["pocket_back_extent"] - l1, D["pocket_back_extent"], IL]
    ax.plot([ox + IW + 2.5, ox + IW + 2.5], [oy, oy + IL], color=MUTED, lw=0.35, zorder=5)
    for (ya, yb, txt, col) in [(ys[0], ys[1], "12", INK), (ys[1], ys[2], f"{l1:.1f}", POCKET_EDGE), (ys[2], ys[3], f"{D['pocket_gap']:.1f}", INK),
                                (ys[3], ys[4], f"{l1:.1f}", POCKET_EDGE), (ys[4], ys[5], "12", INK)]:
        dim_v(ax, oy + ya, oy + yb, chain_x, txt, ext_from=ox + IW, color=col, fs=5.8, tx=chain_x + 1.1, ha="left")
    dim_v(ax, oy, oy + IL, 112.0, f"{IL:.1f} overall length", ext_from=ox + IW, fs=6.2, tx=113.1, ha="left")

    # bottom dimensions: lip, channel, wall, pocket width, overall width
    y_dim = oy + 2.6
    dim_h(ax, ox, ox + lip, oy - 4.6, f"{lip:.1f}", ext_from=oy, color=CHANNEL_EDGE, fs=5.7, ty=oy - 5.5, va="top")
    dim_h(ax, ox + ch0, ox + ch1, oy - 4.6, f"{P['channel_width']:.1f}", ext_from=oy, color=CHANNEL_EDGE, fs=5.7, ty=oy - 5.5, va="top")
    dim_h(ax, ox + ch1, ox + D["pocket_envelope_x"][0], y_dim, f"{D['pocket_envelope_x'][0] - ch1:.1f}", ext_from=oy + 12, color=MUTED, fs=5.3, ty=y_dim + 0.8)
    dim_h(ax, ox + D["pocket_envelope_x"][0], ox + D["pocket_envelope_x"][1], y_dim, f"{w1:.1f} pocket width (placeholder)", ext_from=oy + 12, color=POCKET_EDGE, fs=5.8, ty=y_dim + 0.8)
    dim_h(ax, ox, ox + IW, oy - 12.5, f"{IW:.1f} overall width", ext_from=oy, fs=6.2, ty=oy - 13.4, va="top")

    # annotations in the right gap
    label(ax, "finger scoop\n12 wide × 6 deep", 122, oy + 101.5, ha="left", va="center", fontsize=5.8, color="#8a4a00")
    ax.annotate("", xy=(ox + P["pocket_center_x"] + 8.5, oy + 101.5), xytext=(121.5, oy + 101.5), arrowprops=dict(arrowstyle="-|>", lw=0.55, color="#8a4a00", shrinkA=0, shrinkB=0), zorder=12)
    sy = D["pocket_centers_y"][1] + P["connector_slot_y_offset"]
    label(ax, "open-top connector\ndoorway 4.6 wide\n(one per pocket)", 124, oy + 76, ha="left", va="center", fontsize=5.8, color=CHANNEL_EDGE)
    ax.annotate("", xy=(ox + 22.0, oy + sy + 2.4), xytext=(123.5, oy + 77.5), arrowprops=dict(arrowstyle="-|>", lw=0.55, color=CHANNEL_EDGE, shrinkA=0, shrinkB=0, connectionstyle="arc3,rad=0.12"), zorder=12)
    label(ax, "OPEN-TOP CABLE CHANNEL\n7.0 wide × 8.0 deep\nrounded bottom R3.5\nopen at both ends", 124, oy + 45, ha="left", va="center", fontsize=5.9, color=CHANNEL_EDGE, fontweight="bold")
    ax.annotate("", xy=(ox + ch1 + 0.5, oy + 67), xytext=(123.5, oy + 46), arrowprops=dict(arrowstyle="-|>", lw=0.55, color=CHANNEL_EDGE, shrinkA=0, shrinkB=0, connectionstyle="arc3,rad=-0.15"), zorder=12)
    label(ax, "RIGHT: sits near the\nright wall of the case", 124, oy + 16, ha="left", va="center", fontsize=5.8, color=MUTED)
    ax.annotate("", xy=(ox + IW + 0.8, oy + 20), xytext=(123.5, oy + 17.5), arrowprops=dict(arrowstyle="-|>", lw=0.55, color=MUTED, shrinkA=0, shrinkB=0), zorder=12)
    label(ax, "R6 outer corners (4×)", 100.5, oy - 19.0, ha="left", va="center", fontsize=5.8, color=MUTED)
    ax.annotate("", xy=(ox + IW - 1.4, oy + 1.2), xytext=(100.0, oy - 18.2), arrowprops=dict(arrowstyle="-|>", lw=0.55, color=MUTED, shrinkA=0, shrinkB=0), zorder=12)

    # section markers
    ax_x = ox + P["pocket_center_x"]
    for (y0, y1) in ((oy - 6.0, oy - 0.8), (oy + IL + 0.8, oy + IL + 6.0)):
        ax.plot([ax_x, ax_x], [y0, y1], color=RED, lw=0.9, ls=(0, (4, 2)), zorder=13)
    ax.text(ax_x - 1.0, oy - 6.2, "A", color=RED, fontsize=8.2, fontweight="bold", ha="right", va="center", zorder=14)
    ax.text(ax_x - 1.0, oy + IL + 6.0, "A", color=RED, fontsize=8.2, fontweight="bold", ha="right", va="center", zorder=14)
    b_y = oy + D["pocket_centers_y"][0] + 12.0
    for (x0, x1) in ((ox - 4.6, ox - 0.7), (ox + IW + 0.7, ox + IW + 4.6)):
        ax.plot([x0, x1], [b_y, b_y], color=RED, lw=0.9, ls=(0, (4, 2)), zorder=13)
    ax.text(ox - 4.8, b_y + 2.2, "B", color=RED, fontsize=8.2, fontweight="bold", ha="right", va="bottom", zorder=14)
    ax.text(ox + IW + 4.8, b_y + 2.2, "B", color=RED, fontsize=8.2, fontweight="bold", ha="left", va="bottom", zorder=14)

    # ============ SECTION A-A (right, true size) ============
    sx, sz0 = 166.0, 46.0
    ax.text(sx, 82.5, "SECTION A-A  (lengthwise through both pocket centres, true size 1:1)", fontsize=8.2, fontweight="bold", color=INK, va="bottom")
    ax.text(sx, 78.4, "Cut at x = 25.9 mm. Flat bottom at z = 0. Red cut line in the top view.", fontsize=6.0, color=MUTED, va="bottom")
    ax.add_patch(Rectangle((sx, sz0), IL, IH, fc=MAT, ec="none", zorder=2))
    ax.add_patch(Rectangle((sx, sz0), IL, IH, fc="none", ec=MAT_EDGE, lw=0.65, hatch="////", zorder=4))
    for (ylo, yhi) in ((D["pocket_front_extent"], D["pocket_front_extent"] + l1), (D["pocket_back_extent"] - l1, D["pocket_back_extent"])):
        ax.add_patch(Rectangle((sx + ylo, sz0 + D["pocket_floor_z"]), yhi - ylo, P["pocket_depth"], fc=POCKET, ec=POCKET_EDGE, lw=0.7, zorder=5))
        ax.text(sx + (ylo + yhi) / 2, sz0 + D["pocket_floor_z"] + P["pocket_depth"] / 2 + 1.0, "IEM POCKET\nplaceholder", ha="center", va="center", fontsize=5.6, color="#5b3000", zorder=6)
    for (ya, yb) in ((D["pocket_front_extent"] - P["finger_scoop_inside"], D["pocket_front_extent"] + P["finger_scoop_outside"]),
                     (D["pocket_back_extent"] - P["finger_scoop_outside"], D["pocket_back_extent"] + P["finger_scoop_inside"])):
        ax.add_patch(Rectangle((sx + ya, sz0 + IH - P["finger_scoop_depth"]), yb - ya, P["finger_scoop_depth"], fc=SCOOP, ec=POCKET_EDGE, lw=0.6, zorder=6))
    ax.plot([sx, sx + IL], [sz0, sz0], color=MAT_EDGE, lw=0.85, zorder=7)
    ax.plot([sx, sx], [sz0, sz0 + IH], color=MAT_EDGE, lw=0.85, zorder=7)
    ax.plot([sx + IL, sx + IL], [sz0, sz0 + IH], color=MAT_EDGE, lw=0.85, zorder=7)
    for (ya, yb) in ((0, D["pocket_front_extent"] - P["finger_scoop_inside"]),
                     (D["pocket_front_extent"] + P["finger_scoop_outside"], D["pocket_back_extent"] - P["finger_scoop_outside"]),
                     (D["pocket_back_extent"] + P["finger_scoop_inside"], IL)):
        ax.plot([sx + ya, sx + yb], [sz0 + IH, sz0 + IH], color=MAT_EDGE, lw=0.85, zorder=7)
    # vertical dims to the left of section A-A
    dim_v(ax, sz0, sz0 + IH, sx - 8.0, f"{IH:.1f} overall height", ext_from=sx, fs=6.0, tx=sx - 9.1, ha="right")
    dim_v(ax, sz0, sz0 + D["pocket_floor_z"], sx - 21.0, f"{D['pocket_floor_z']:.1f} floor", ext_from=sx, fs=5.9, tx=sx - 22.1, ha="right")
    dim_v(ax, sz0 + D["pocket_floor_z"], sz0 + IH, sx - 35.0, f"{P['pocket_depth']:.1f} pocket depth", ext_from=sx, fs=6.0, tx=sx - 36.1, ha="right", color=POCKET_EDGE)
    dim_v(ax, sz0 + IH - P["finger_scoop_depth"], sz0 + IH, sx + IL + 4.5, f"{P['finger_scoop_depth']:.1f} scoop", ext_from=sx + IL, fs=5.6, tx=sx + IL + 5.6, color="#8a4a00")
    dim_h(ax, sx, sx + IL, sz0 - 7.5, f"{IL:.1f} overall length", ext_from=sz0, fs=6.3, va="top", ty=sz0 - 8.4)
    ax.text(sx + 0.5, sz0 + IH + 2.0, "Front end", ha="left", va="bottom", fontsize=5.8, color=MUTED)
    ax.text(sx + IL - 0.5, sz0 + IH + 2.0, "Hinge end", ha="right", va="bottom", fontsize=5.8, color=MUTED)
    ax.text(sx, 29.2, "A-A shows: 22.0 tall, 6.0 floor, two 16.0 deep pockets, 6.0 deep finger scoops at the free ends.\nThe 7.0 wide rounded channel is not in this cut — see Section B-B.",
            fontsize=5.8, color=MUTED, ha="left", va="top", linespacing=1.35)

    # ============ SECTION B-B (right/upper, enlarged 1.8x) ============
    bx, bz0, S = 184.0, 112.0, 1.8
    ax.text(bx, 171.5, "SECTION B-B  (across the front pocket, 1.8× enlarged)", fontsize=8.2, fontweight="bold", color=INK, va="bottom")
    ax.text(bx, 167.4, "Cut at y = 44.2 mm, between the connector doorway and the pocket centre.", fontsize=6.0, color=MUTED, va="bottom")
    label(ax, "Low 12 mm wall lets the cable lift out to the left.\nDoorways (not in this cut) join each pocket to the channel at pocket centre.", bx, 160.6, ha="left", va="top", fontsize=5.8, color=CHANNEL_EDGE, bbox=None)

    def B(x, z):
        return (bx + x * S, bz0 + z * S)

    px0, px1 = D["pocket_envelope_x"]
    ch_x0, ch_x1 = D["channel_x0"], D["channel_x1"]
    zc_bot, r = D["channel_bottom_z"], D["channel_radius"]
    zc = zc_bot + r
    n = 28
    semic = [(D["channel_xc"] + r * math.cos(math.pi * (1 - k / n)), zc - r * math.sin(math.pi * k / n)) for k in range(n + 1)]
    mat_pts = [(0, 0), (0, P["low_left_wall_height"]), (ch_x0, P["low_left_wall_height"])] + semic + \
              [(ch_x1, IH), (px0, IH), (px0, D["pocket_floor_z"]), (px1, D["pocket_floor_z"]), (px1, IH), (IW, IH), (IW, 0)]
    ax.add_patch(Polygon([B(x, z) for x, z in mat_pts], closed=True, fc=MAT, ec="none", zorder=2))
    ax.add_patch(Polygon([B(x, z) for x, z in mat_pts], closed=True, fc="none", ec=MAT_EDGE, lw=1.0, hatch="////", zorder=4))
    chan_poly = [(ch_x0, IH), (ch_x0, zc)] + semic + [(ch_x1, IH)]
    ax.add_patch(Polygon([B(x, z) for x, z in chan_poly], closed=True, fc=CHANNEL, ec=CHANNEL_EDGE, lw=0.8, alpha=0.8, zorder=5))
    ax.add_patch(Polygon([B(px0, D["pocket_floor_z"]), B(px1, D["pocket_floor_z"]), B(px1, IH), B(px0, IH)], closed=True, fc=POCKET, ec=POCKET_EDGE, lw=0.8, zorder=5))
    ax.plot([B(x, z)[0] for x, z in [(ch_x0, IH), (ch_x0, zc)] + semic + [(ch_x1, zc), (ch_x1, IH)]],
            [B(x, z)[1] for x, z in [(ch_x0, IH), (ch_x0, zc)] + semic + [(ch_x1, zc), (ch_x1, IH)]], color=CHANNEL_EDGE, lw=0.9, zorder=6)
    ax.text(*B(D["channel_xc"], 20.5), "cable", ha="center", va="center", fontsize=5.5, color=CHANNEL_EDGE, fontweight="bold", zorder=8)
    ax.text(*B(D["channel_xc"], 18.9), "R3.5", ha="center", va="center", fontsize=5.2, color=CHANNEL_EDGE, zorder=8)
    ax.text(*B((px0 + px1) / 2, 14.8), "IEM POCKET — PLACEHOLDER", ha="center", va="center", fontsize=6.2, color="#5b3000", fontweight="bold", zorder=8)
    ax.text(*B((px0 + px1) / 2, 12.0), f"about {w1:.1f} × {l1:.1f} mm across, {P['pocket_depth']:.1f} deep", ha="center", va="center", fontsize=5.8, color="#5b3000", zorder=8)

    ex = bx + IW * S
    dim_v(ax, bz0, bz0 + IH * S, ex + 8.0, f"{IH:.1f}", ext_from=ex, fs=6.2, tx=ex + 9.1)
    dim_v(ax, bz0, bz0 + D["pocket_floor_z"] * S, ex + 21.0, f"{D['pocket_floor_z']:.1f} floor", ext_from=ex, fs=6.0, tx=ex + 22.1)
    dim_v(ax, bz0 + D["pocket_floor_z"] * S, bz0 + IH * S, ex + 33.2, f"{P['pocket_depth']:.1f} deep", ext_from=ex, fs=6.0, tx=ex + 34.3, color=POCKET_EDGE)
    dim_v(ax, bz0, bz0 + P["low_left_wall_height"] * S, bx - 8.0, f"{P['low_left_wall_height']:.1f} low wall", ext_from=bx, fs=6.0, tx=bx - 9.1, ha="right", color=CHANNEL_EDGE)
    dim_v(ax, bz0 + zc_bot * S, bz0 + IH * S, bx - 23.0, f"{P['channel_depth']:.1f} channel", ext_from=bx, fs=6.0, tx=bx - 24.1, ha="right", color=CHANNEL_EDGE)
    dim_h(ax, bx, bx + ch_x0 * S, bz0 - 7.5, f"{P['channel_left_lip']:.1f}", ext_from=bz0, fs=5.8, va="top", ty=bz0 - 8.4, color=CHANNEL_EDGE)
    dim_h(ax, bx + ch_x0 * S, bx + ch_x1 * S, bz0 - 7.5, f"{P['channel_width']:.1f}", ext_from=bz0, fs=5.8, va="top", ty=bz0 - 8.4, color=CHANNEL_EDGE)
    dim_h(ax, bx + ch_x1 * S, bx + px0 * S, bz0 - 7.5, f"{px0 - ch_x1:.1f}", ext_from=bz0, fs=5.6, va="top", ty=bz0 - 8.4, color=MUTED)
    dim_h(ax, bx + px0 * S, bx + px1 * S, bz0 - 7.5, f"{w1:.1f} pocket width", ext_from=bz0, fs=5.8, va="top", ty=bz0 - 8.4, color=POCKET_EDGE)
    dim_h(ax, bx + px1 * S, bx + IW * S, bz0 - 7.5, f"{IW - px1:.1f}", ext_from=bz0, fs=5.6, va="top", ty=bz0 - 8.4, color=MUTED)
    dim_h(ax, bx, bx + IW * S, bz0 - 20.0, f"{IW:.1f} overall width", ext_from=bz0, fs=6.2, va="top", ty=bz0 - 20.9)

    # ============ notes & ruler ============
    ax.add_patch(FancyBboxPatch((11, 8.5), 146.5, 25.0, boxstyle="round,pad=0,rounding_size=2.0", fc="#fff4e5", ec="#c47a1a", lw=0.7, zorder=3))
    ax.text(14.5, 31.0, "PLACEHOLDER — POCKETS ARE NOT FINAL", fontsize=7.5, fontweight="bold", color="#8a3d00", va="top")
    ax.text(14.5, 26.8,
            "The two pockets are guesses: about 25.6 × 40.2 mm across, 16.0 mm deep, with a mirrored\n"
            "ear-side bulge (pocket 2 is the mirror of pocket 1). They are roomy on purpose. Print\n"
            "fit_test_gauge.stl first, try the real IEMs, and measure them (photos next to a ruler)\n"
            "before this insert is final. Every size can be changed in the PARAMS block of iem_case.py.",
            fontsize=6.0, color="#5b3000", va="top", linespacing=1.42)
    ax.text(166.0, 23.6,
            "Case interior assumed (preliminary tape measure): 114.3 × 88.9 × 31.75 mm.\n"
            "Clearance 1.5 mm per side. Insert top is 22.0 mm above the case floor; the lid clearance\n"
            "parameter is 2.5 mm, and 9.75 mm of empty height stays above the insert.",
            fontsize=5.7, color=MUTED, va="top", ha="left", linespacing=1.4)
    ruler_bar(ax, 166.0, 9.0, 50, fs=5.0)

    fig.savefig(IMAGES / "drawing_insert.png", dpi=200, facecolor="white")
    plt.close(fig)
    print("wrote", IMAGES / "drawing_insert.png")


# =============================================================================
# Sheet 2: fit-test gauge, A4 portrait true size
# =============================================================================
def make_gauge_drawing():
    W, H = 210.0, 297.0
    fig, ax = new_page(W, H)
    title_block(ax, W, H,
                "FIT-TEST GAUGE — PRINT THIS FIRST",
                "PLACEHOLDER pocket test plate  •  True size 1:1 on A4  •  Print at 100% / Actual size",
                "2 / 2")
    S, T = P["gauge_size"], P["gauge_thickness"]
    cx0, cy0 = W / 2, 152.0
    ax.text(11, H - 24.5, "Six rounded test openings. Try each IEM in the openings until you find one that drops in easily and lifts out without force.",
            fontsize=6.9, color=INK, va="top")
    ax.add_patch(FancyBboxPatch((cx0 - S / 2, cy0 - S / 2), S, S, boxstyle=f"round,pad=0,rounding_size={P['gauge_corner_radius']}", fc=MAT, ec=MAT_EDGE, lw=1.0, zorder=2))
    for (px, py, w, l, r, count) in P["gauge_pockets"]:
        X, Y = cx0 + px, cy0 + py
        pts = rounded_rect_pts(X, Y, w, l, r, 12)
        ax.add_patch(Polygon(pts, closed=True, fc=POCKET if count == 3 else "#f9d3a3", ec=POCKET_EDGE, lw=0.95 if count == 3 else 0.8, zorder=4))
        ax.text(X, Y + 1.8, f"{w:.0f} × {l:.0f}", ha="center", va="center", fontsize=7.6, fontweight="bold", color="#5b3000", zorder=6)
        ax.text(X, Y - 2.8, f"R{r:.0f}" + ("  ← insert placeholder" if count == 3 else ""), ha="center", va="center", fontsize=5.6, color="#5b3000", zorder=6)
        yp = Y - l / 2 - 9.0
        xs = X - (count - 1) * 2.5
        for k in range(count):
            ax.add_patch(Circle((xs + k * 5.0, yp), P["gauge_pip_radius"], fc=MAT_EDGE, ec=MAT_EDGE, lw=0.5, zorder=6))
        ax.text(xs + (count - 1) * 5.0 + 4.5, yp, f"opening {count}", ha="left", va="center", fontsize=5.8, color=MUTED, zorder=6)
    ax.text(cx0 - S / 2, cy0 - S / 2 - 6.2, "Raised dots under each opening give its number (1–6, left to right, bottom row first). The insert's current placeholder footprint is opening 3.",
            ha="left", va="top", fontsize=5.9, color=MUTED)

    ax.add_patch(FancyBboxPatch((11, 13.0), 188, 24.5, boxstyle="round,pad=0,rounding_size=2.0", fc="#fff4e5", ec="#c47a1a", lw=0.7, zorder=3))
    ax.text(14.5, 34.2, "HOW TO USE IT", fontsize=7.5, fontweight="bold", color="#8a3d00", va="top")
    ax.text(14.5, 30.2,
            "1. Print flat, as oriented, with no supports. Plate: 184 × 184 × 12 mm; openings are 8 mm deep.\n"
            "2. Rest one IEM in each opening. You want an easy drop-in with a little side room (1–2 mm all round)\n"
            "    and enough room to pinch it out. Do not force it. The shell will sit proud: this only checks the footprint.\n"
            "3. Write down the opening number that feels best (or the one that is closest), and measure the real IEM.",
            fontsize=6.3, color="#5b3000", va="top", linespacing=1.45)
    ruler_bar(ax, 20.0, 3.0, 50, fs=5.0, label_text=False)
    ax.text(75, 4.6, "ruler check: this bar is 50 mm when printed at 100%", fontsize=5.7, color=MUTED, va="center")
    ax.text(W - 11, 4.6, "Gauge 184 × 184 mm fits the Ender-3 V3 KE 220 × 220 mm bed.", fontsize=5.7, color=MUTED, va="center", ha="right")

    fig.savefig(IMAGES / "drawing_gauge.png", dpi=200, facecolor="white")
    plt.close(fig)
    print("wrote", IMAGES / "drawing_gauge.png")


if __name__ == "__main__":
    make_insert_drawing()
    make_gauge_drawing()
