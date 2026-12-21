#!/usr/bin/env python3
"""
make_proposal_drawings.py - PROPOSAL drawings for the smaller IEM case insert.

Drawings ONLY. This script does not build or write any STL file.
It writes three PNG files next to this script:

    drawing_proposal_top.png      top view of the insert with all sizes
    drawing_proposal_section.png  sections through the insert sitting in the case
    drawing_proposal_case.png     the caliper readings and assumptions

All values come from the PARAMETERS block in iem_case.py.
"""

import os
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyBboxPatch, Polygon, Rectangle  # noqa: E402
import numpy as np  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import iem_case as P  # noqa: E402

INK = "#1d2733"
MUTED = "#5b6875"
DIM = "#0b5cad"
PLACE = "#b3261e"
FILL = "#d7dfe9"
FILL_EDGE = "#1d2733"
HOLE = "#ffffff"
HOLE_EDGE = "#0b3d91"
CASE = "#6f7b88"
FLOOR = "#ecdcc0"
FLOOR_EDGE = "#8a6a3a"
CHAN = "#cfe6f5"
LIP = "#b9d3e6"
DPI = 170

FLOOR_RISE_W = 5.0   # example depth of the curved floor across the case (not measured)
FLOOR_RISE_L = 5.0   # example depth of the curved floor along the case (not measured)


def rrect(ax, x0, y0, w, h, r, **kw):
    r = min(r, w / 2.0, h / 2.0)
    p = FancyBboxPatch((x0 + r, y0 + r), w - 2 * r, h - 2 * r,
                       boxstyle=f"round,pad={r},rounding_size={r}", **kw)
    ax.add_patch(p)
    return p


def dh(ax, x1, x2, y, text, ext_from=None, color=DIM, fs=8.0, below=False, bold=True, above=1.5):
    ax.annotate("", xy=(x1, y), xytext=(x2, y),
                arrowprops=dict(arrowstyle="<|-|>", color=color, lw=0.9, shrinkA=0, shrinkB=0, mutation_scale=8))
    if ext_from is not None:
        s = -1.0 if y < ext_from else 1.0
        for x in (x1, x2):
            ax.plot([x, x], [ext_from + s * 0.6, y + s * 1.4], color=color, lw=0.5, ls=(0, (3, 2)), zorder=2)
    ax.text(0.5 * (x1 + x2), y + (-above if below else above), text, ha="center",
            va="top" if below else "bottom", fontsize=fs, color=color,
            fontweight="bold" if bold else "normal",
            bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.9), zorder=12)


def dv(ax, y1, y2, x, text, ext_from=None, color=DIM, fs=8.0, left=True, bold=True, off=1.5):
    ax.annotate("", xy=(x, y1), xytext=(x, y2),
                arrowprops=dict(arrowstyle="<|-|>", color=color, lw=0.9, shrinkA=0, shrinkB=0, mutation_scale=8))
    if ext_from is not None:
        s = -1.0 if x < ext_from else 1.0
        for y in (y1, y2):
            ax.plot([ext_from + s * 0.6, x + s * 1.4], [y, y], color=color, lw=0.5, ls=(0, (3, 2)), zorder=2)
    ax.text(x + (-off if left else off), 0.5 * (y1 + y2), text, ha="right" if left else "left",
            va="center", rotation=90, fontsize=fs, color=color,
            fontweight="bold" if bold else "normal",
            bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.9), zorder=12)


def leader(ax, xy, xytext, text, color=INK, fs=7.7, ha="left", bold=False):
    ax.annotate(text, xy=xy, xytext=xytext, fontsize=fs, color=color, ha=ha, va="center",
                fontweight="bold" if bold else "normal", linespacing=1.35, zorder=13,
                arrowprops=dict(arrowstyle="-", color=color, lw=0.7, shrinkA=1, shrinkB=1),
                bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.92))


def header(fig, title, sub):
    fig.text(0.035, 0.970, title, fontsize=14.5, fontweight="bold", color=INK, va="top")
    fig.text(0.035, 0.929, sub, fontsize=8.4, color=MUTED, va="top")
    fig.text(0.035, 0.016, "PROPOSAL - drawings only, no STL built yet - waiting for Will's approval    |    "
             "iem-case / iem_case.py    |    units: millimetres", fontsize=7.3, color=MUTED)


def prop_badge(fig):
    fig.text(0.965, 0.970, "PROPOSAL", fontsize=12, fontweight="bold", color="white", ha="right", va="top",
             bbox=dict(fc=PLACE, ec=PLACE, boxstyle="round,pad=0.35"))


def note_box(ax, lines, title=None, fc="#eef4fb", ec=DIM, tc=INK):
    ax.axis("off")
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.add_patch(FancyBboxPatch((0.004, 0.02), 0.992, 0.96, boxstyle="round,pad=0,rounding_size=0.02",
                                fc=fc, ec=ec, lw=1.0, transform=ax.transAxes, clip_on=False))
    y = 0.90
    if title:
        ax.text(0.02, y, title, transform=ax.transAxes, fontsize=8.8, fontweight="bold", color=tc, va="top")
        y -= 0.20
    step = min(0.135, (y - 0.05) / max(len(lines), 1))
    for ln in lines:
        ax.text(0.02, y, ln, transform=ax.transAxes, fontsize=7.6, color=tc, va="top")
        y -= step


# ===========================================================================
# Sheet 1: top view of the insert
# ===========================================================================
def sheet_top():
    W, L, R, H = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_CORNER_R, P.INSERT_HEIGHT
    clr = P.CLEARANCE_PER_SIDE

    fig = plt.figure(figsize=(10.4, 9.0), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "PROPOSAL  -  IEM INSERT, TOP VIEW",
           f"New fit: {L:.1f} x {W:.1f} x {H:.0f} mm (was 83.5 x 38 x 26). Pockets are now THROUGH-HOLES (no floor). "
           "Pocket outline and finger notches unchanged.")
    prop_badge(fig)

    ax = fig.add_axes([0.04, 0.215, 0.93, 0.68])
    ax.set_aspect("equal")
    ax.axis("off")

    # view: horizontal = local y (across the case, hinge side left, clasp side right)
    #       vertical   = local x (0 at the bottom = channel / open side, W at the top = end wall)
    # ghost case: play each side, end wall band at the top
    ax.add_patch(Rectangle((-clr, -clr), L + 2 * clr, W + 2 * clr, fc="#f3f5f7",
                           ec=CASE, lw=1.0, ls=(0, (5, 3)), zorder=0.5))
    ax.add_patch(Rectangle((-clr, W + clr), L + 2 * clr, 5.0, fc="#e5e9ee", ec=CASE, lw=1.0, zorder=0.4))
    ax.text(L / 2, W + clr + 2.5, "END WALL of the case  (hinge side = left, clasp side = right)",
            ha="center", va="center", fontsize=7.6, color=CASE, fontweight="bold", zorder=0.6)

    # insert body
    rrect(ax, 0, 0, L, W, R, fc=FILL, ec=FILL_EDGE, lw=1.6, zorder=2)

    # lip band + channel band at the bottom of the view (local x = 0 side)
    ax.add_patch(Rectangle((0, 0), L, P.X_LIP_END, fc=LIP, ec="none", zorder=2.3))
    ax.add_patch(Rectangle((0, P.X_LIP_END), L, P.CHANNEL_WIDTH, fc=CHAN, ec="none", zorder=2.3))
    ax.plot([0, L], [P.X_LIP_END, P.X_LIP_END], color=INK, lw=0.9, zorder=2.6)
    ax.plot([0, L], [P.X_LAND_LEFT, P.X_LAND_LEFT], color=INK, lw=0.9, zorder=2.6)
    for ry in (P.CHANNEL_RAMP_LEN, L - P.CHANNEL_RAMP_LEN):
        ax.plot([ry, ry], [P.X_LIP_END, P.X_LAND_LEFT], color=INK, lw=0.7, ls=(0, (3, 2)), zorder=2.6)
    ax.text(L / 2, 0.5 * (P.X_LIP_END + P.X_LAND_LEFT),
            f"open-top cable channel  {P.CHANNEL_WIDTH:.1f} wide, {P.CHANNEL_DEPTH:.1f} deep  (cable drops in from above; ramps {P.CHANNEL_RAMP_LEN:.0f} at both ends)",
            ha="center", va="center", fontsize=7.6, color=INK, zorder=5)
    ax.text(2.0, 0.5 * P.X_LIP_END, f"low lip {P.LIP_WIDTH:.1f}", ha="left", va="center", fontsize=6.6, color=INK, zorder=5)

    # through pockets (white holes) + finger notches merged in
    c = P.POCKET_CHAMFER
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0 - c, P.X_POCKET_L - c, (y1 - y0) + 2 * c, P.POCKET_WIDTH + 2 * c,
              P.POCKET_CORNER_R + c, fc=HOLE, ec=HOLE_EDGE, lw=1.6, zorder=4)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b - c, P.POCKET_CX - a - c, 2 * (b + c), 2 * (a + c), rr + c,
              fc=HOLE, ec=HOLE_EDGE, lw=1.6, zorder=4.2)
    # merge joins with white, then re-stroke clean outlines
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0, P.X_POCKET_L, y1 - y0, P.POCKET_WIDTH, P.POCKET_CORNER_R,
              fc=HOLE, ec="none", zorder=4.1)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b, P.POCKET_CX - a, 2 * b, 2 * a, rr, fc=HOLE, ec="none", zorder=4.15)
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0, P.X_POCKET_L, y1 - y0, P.POCKET_WIDTH, P.POCKET_CORNER_R,
              fc="none", ec=HOLE_EDGE, lw=1.5, zorder=4.4)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b, P.POCKET_CX - a, 2 * b, 2 * a, rr, fc="none", ec=HOLE_EDGE, lw=1.5, zorder=4.4)

    for i, (y0, y1) in enumerate(zip(P.POCKET_Y0, P.POCKET_Y1)):
        cx = 0.5 * (y0 + y1)
        ax.text(cx, P.POCKET_CX + 2.2, f"POCKET {i + 1}\nTHROUGH-HOLE\n(open at the bottom,\nno floor)",
                ha="center", va="center", fontsize=8.2, color=HOLE_EDGE, fontweight="bold", linespacing=1.35, zorder=5)
        ax.text(cx, P.POCKET_CX - 8.2, f"{P.POCKET_LENGTH:.0f} x {P.POCKET_WIDTH:.0f} mm\nR{P.POCKET_CORNER_R:.0f} corners",
                ha="center", va="center", fontsize=7.8, color=HOLE_EDGE, zorder=5)

    # ---- dimensions ----
    # across: chain + layout + overall, stacked above the end wall band
    chain = [0.0, P.POCKET_Y0[0], P.POCKET_Y1[0], P.POCKET_Y0[1], P.POCKET_Y1[1], L]
    for k in range(len(chain) - 1):
        dh(ax, chain[k], chain[k + 1], W + 9.5, f"{chain[k + 1] - chain[k]:.1f}", ext_from=W + clr + 3.0, fs=7.4)
    ax.text(L / 2, W + 14.2,
            f"across the case: end wall {P.END_WALL:g} + pocket {P.POCKET_LENGTH:.0f} + land {P.MID_LAND:.1f} + pocket {P.POCKET_LENGTH:.0f} + end wall {P.END_WALL:g} = {L:.1f}",
            ha="center", va="bottom", fontsize=7.8, color=DIM)
    dh(ax, 0, L, W + 19.0, f"{L:.1f}  overall (hinge side to clasp side)", ext_from=W + 14.0, fs=8.6)

    # along the case (left): chain + overall + summary
    xs = [0.0, P.X_LIP_END, P.X_LAND_LEFT, P.X_POCKET_L, P.X_POCKET_R, W]
    for k in range(len(xs) - 1):
        dv(ax, xs[k], xs[k + 1], -4.0, f"{xs[k + 1] - xs[k]:.1f}", ext_from=0, fs=7.4, off=1.2)
    dv(ax, 0, W, -11.5, f"{W:.1f}  overall (along the case)", ext_from=0, fs=8.6, off=1.2)
    ax.text(-18.0, W / 2, "along the case: lip + channel + land + pocket + wall",
            rotation=90, ha="center", va="center", fontsize=7.6, color=DIM)

    # pocket length below the left pocket
    dh(ax, P.POCKET_Y0[0], P.POCKET_Y1[0], -10.5, f"{P.POCKET_LENGTH:.0f}  pocket length",
       ext_from=-clr, fs=7.8, below=True, color=HOLE_EDGE)
    # short notes
    ax.text(L / 2, -clr - 2.2,
            f"OPEN PART of the case  ->  coiled cable, silica packet, small items (about {P.CASE_RECESS_LENGTH - W - clr:.1f} mm left at this end)",
            ha="center", va="top", fontsize=7.6, color=CASE, fontweight="bold")
    ax.text(L / 2, -clr - 8.0,
            f"{clr:g} mm play to the case wall all round  |  notch: {P.NOTCH_WIDTH:.0f} wide, {P.NOTCH_OVERLAP:.0f} into the pocket, {P.NOTCH_LAND_DEPTH:g} into the land, "
            f"{P.NOTCH_CY[1] - P.NOTCH_CY[0] - 2 * P._NOTCH_HALF:g} mm web stays between the two notches",
            ha="center", va="top", fontsize=7.3, color=INK)
    ax.text(L / 2, -clr - 13.0,
            f"pocket top edge: {P.POCKET_CHAMFER} chamfer (no sharp edge)  |  outer corner R{R:.0f}  |  "
            f"pocket corner R{P.POCKET_CORNER_R:.0f} (same as before)",
            ha="center", va="top", fontsize=7.3, color=INK)

    ax.set_xlim(-23, L + 14)
    ax.set_ylim(-clr - 20.0, W + 25.0)

    # bottom note box
    axn = fig.add_axes([0.04, 0.055, 0.93, 0.135])
    note_box(axn, [
        f"WHY OPEN AT THE BOTTOM: the case floor is curved. Pockets have no floor, so the floor curve has room. Insert is {H:.0f} mm tall, {P.LID_CLEARANCE:.0f} mm below the ~{P.CASE_DEPTH:.0f} mm rim, so the lid closes.",
        f"OUTER SIZE: {L:.1f} across (case inside ~{P.CASE_RECESS_WIDTH:.0f} minus {clr:g} play each side) x {W:.1f} along the case x {H:.0f} high. Pockets {P.POCKET_LENGTH:.0f} x {P.POCKET_WIDTH:.0f} mm, R{P.POCKET_CORNER_R:.0f}, unchanged, through-holes.",
        f"FINGER NOTCH: same {P.NOTCH_WIDTH:.0f} mm width and {P.NOTCH_OVERLAP:.0f} mm reach into the pocket; it reaches {P.NOTCH_LAND_DEPTH:g} mm into the land now. {P.NOTCH_CY[1] - P.NOTCH_CY[0] - 2 * P._NOTCH_HALF:g} mm solid web stays between the two notches.",
        "Slightly undersized on purpose (a little play is OK). Still fits a 78 mm inside (1.0 mm play each side). PROPOSAL only - the STL comes after approval.",
    ], title="NOTES")
    fig.savefig(os.path.join(HERE, "drawing_proposal_top.png"), dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote drawing_proposal_top.png")


# ===========================================================================
# Sheet 2: sections through the insert sitting in the case
# ===========================================================================
def floor_bowl(u, span, rise):
    """Example curved floor: 0 at the walls, dips DOWN by `rise` in the middle."""
    return -rise * (1.0 - ((2.0 * u / span - 1.0) ** 2))


def sheet_section():
    W, L, H = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_HEIGHT
    CRw, CRl, CD = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH, P.CASE_DEPTH
    clr = P.CLEARANCE_PER_SIDE
    wall = 3.0

    fig = plt.figure(figsize=(10.4, 9.6), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "PROPOSAL  -  SECTIONS: INSERT SITTING IN THE CASE",
           f"Case: ~24 mm deep to the rim, ~79 mm across the opening, floor curved (deepest in the middle). "
           f"Insert: {L:.1f} x {W:.1f} x {H:.0f} mm, {clr:g} mm play each side, through-pockets.")
    prop_badge(fig)

    # ---------------- A-A: across the case width ----------------
    ax = fig.add_axes([0.04, 0.51, 0.93, 0.39])
    ax.set_aspect("equal")
    ax.axis("off")
    ax.text(-14, CD + 10.2, "SECTION A-A  -  across the case width, through both pockets (hinge side left, clasp side right)",
            fontsize=9.4, fontweight="bold", color=INK, ha="left", va="bottom")

    for xw in (-wall, CRw):
        ax.add_patch(Rectangle((xw, -12), wall, CD + 12, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax.plot([0, CRw], [CD, CD], color=CASE, lw=1.3, ls=(0, (5, 3)), zorder=2)
    ax.text(CRw + wall + 1.0, CD, "rim / lid line\n(z = 24)", ha="left", va="center", fontsize=7.6,
            color=CASE, fontweight="bold")

    # curved floor example (bowl: deepest in the middle)
    u = np.linspace(0, CRw, 300)
    zf = floor_bowl(u, CRw, FLOOR_RISE_W)
    ax.add_patch(Polygon(np.column_stack([np.r_[0, u, CRw], np.r_[-12, zf, -12]]), closed=True,
                         fc=FLOOR, ec="none", zorder=1.5))
    ax.plot(u, zf, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax.text(CRw / 2, -8.3, "case floor is CURVED: deepest in the middle (example shape; real depth not measured)",
            ha="center", va="center", fontsize=7.6, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
            bbox=dict(fc=FLOOR, ec="none", pad=0.5))
    ax.annotate("", xy=(CRw / 2, zf[150]), xytext=(CRw / 2, 0),
                arrowprops=dict(arrowstyle="<|-|>", color=FLOOR_EDGE, lw=0.9, mutation_scale=7, shrinkA=0, shrinkB=0),
                zorder=3)

    # insert: posts = end walls + web between the notches (pockets go through)
    posts = [(0.0, P.END_WALL), (P.POCKET_Y1[0] + P.NOTCH_LAND_DEPTH, P.POCKET_Y0[1] - P.NOTCH_LAND_DEPTH),
             (L - P.END_WALL, L)]
    for (a, b) in posts:
        ax.add_patch(Rectangle((clr + a, 0), b - a, H, fc=FILL, ec=INK, lw=1.4, zorder=3))
    # hole spans
    holes = [(P.END_WALL, P.POCKET_Y1[0] + P.NOTCH_LAND_DEPTH),
             (P.POCKET_Y0[1] - P.NOTCH_LAND_DEPTH, L - P.END_WALL)]
    for (a, b) in holes:
        xc = clr + 0.5 * (a + b)
        ax.text(xc, 12.5, "THROUGH-HOLE", ha="center", va="center", fontsize=7.8, color=HOLE_EDGE,
                fontweight="bold", zorder=6)
        ax.text(xc, 7.8, "pocket open\nall the way through\n(no floor)", ha="center", va="center",
                fontsize=7.0, color=HOLE_EDGE, zorder=6, linespacing=1.3)
        ax.annotate("", xy=(clr + a, 18.6), xytext=(clr + b, 18.6),
                    arrowprops=dict(arrowstyle="<|-|>", color=HOLE_EDGE, lw=0.7, mutation_scale=6, shrinkA=0, shrinkB=0),
                    zorder=6)

    # dimensions
    dh(ax, 0, CRw, CD + 5.0, f"case opening {CRw:.0f}   (caliper reading 78 - 80)", ext_from=CD, fs=7.8, color=CASE)
    dh(ax, clr, clr + L, -10.4, f"insert {L:.1f}   ({clr:g} play each side)", ext_from=-12, fs=8.2, below=True)
    dv(ax, 0, H, CRw + wall + 8.0, f"insert {H:.0f}", ext_from=clr + L, fs=8.0, left=False)
    dv(ax, H, CD, CRw + wall + 15.5, f"{P.LID_CLEARANCE:.0f} below rim\n(lid closes)", ext_from=clr + L, fs=7.2,
       left=False, color=CASE)
    dv(ax, -FLOOR_RISE_W, CD, -wall - 3.0, f"{CD:.0f} rim to floor\n(at the edge)", ext_from=0, fs=7.4, left=True)

    ax.set_xlim(-wall - 17, CRw + wall + 30)
    ax.set_ylim(-12.5, CD + 10.5)

    # ---------------- B-B: along the case length ----------------
    ax2 = fig.add_axes([0.04, 0.075, 0.93, 0.39])
    ax2.set_aspect("equal")
    ax2.axis("off")
    ax2.text(-14, CD + 12.0,
             "SECTION B-B  -  along the case length: end wall -> insert (channel on the open side) -> open cable area",
             fontsize=9.4, fontweight="bold", color=INK, ha="left", va="bottom")

    ax2.add_patch(Rectangle((-wall, -12), wall, CD + 12, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.add_patch(Rectangle((CRl, -12), wall, CD + 12, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.plot([0, CRl], [CD, CD], color=CASE, lw=1.2, ls=(0, (5, 3)), zorder=2)
    ul = np.linspace(0, CRl, 400)
    zfl = floor_bowl(ul, CRl, FLOOR_RISE_L)
    ax2.add_patch(Polygon(np.column_stack([np.r_[0, ul, CRl], np.r_[-12, zfl, -12]]), closed=True,
                          fc=FLOOR, ec="none", zorder=1.5))
    ax2.plot(ul, zfl, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax2.text(CRl * 0.63, -8.3, "curved floor (example)", ha="center", va="center",
             fontsize=7.6, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
             bbox=dict(fc=FLOOR, ec="none", pad=0.5))

    # insert along the length, cut through the pocket centre line (local y = 19.5)
    lx = np.linspace(0.0, W, 2000)
    ycut = 0.5 * (P.POCKET_Y0[0] + P.POCKET_Y1[0])
    top = P.top_height(lx, np.full_like(lx, ycut))
    yc = clr + (W - lx)            # local x -> case y (channel at the open side, right)
    ax2.add_patch(Polygon(np.column_stack([np.r_[yc, yc[::-1]], np.r_[top, np.zeros_like(top)]]),
                          closed=True, fc=FILL, ec="none", zorder=3))
    ax2.plot(yc, top, color=INK, lw=1.5, zorder=4)
    for xe in (clr, clr + W):
        ax2.plot([xe, xe], [0, H], color=INK, lw=1.5, zorder=4)

    ax2.text(-wall - 1.4, 12.0, "END\nWALL\n(y = 0)", ha="right", va="center", fontsize=7.6, color=CASE,
             fontweight="bold")
    ax2.text(clr + 14.5, 9.0, f"POCKET {P.POCKET_WIDTH:.0f} along case\nTHROUGH-HOLE\n(no floor)", ha="center", va="center",
             fontsize=7.4, color=HOLE_EDGE, fontweight="bold", linespacing=1.35, zorder=6)
    leader(ax2, (clr + W - P.CHANNEL_WIDTH * 0.5, P.CHANNEL_DEPTH + 1.0), (clr + W + 8.5, 20.0),
           f"channel {P.CHANNEL_WIDTH:.0f} wide, {P.CHANNEL_DEPTH:.0f} deep, open top\n"
           f"low lip {P.LIP_WIDTH:.1f} wide x {P.LIP_RETAIN:.1f} high",
           color=DIM, fs=6.9)
    ax2.text(CRl - 2.0, 8.0,
             f"open part: about {CRl - clr - W:.1f} mm for the\n"
             f"coiled cable (assumes {CRl:.0f} mm\ninside length - not measured)",
             ha="right", va="center", fontsize=7.2, color=CASE)
    dh(ax2, clr, clr + W, -10.4, f"{W:.1f}  insert along the case", ext_from=-12, fs=8.0, below=True)
    dh(ax2, 0, CRl, CD + 9.0, f"case length {CRl:.0f}  (assumed - please measure)", ext_from=CD, fs=7.6, color=CASE)
    dv(ax2, 0, H, clr + W + 2.0, f"{H:.0f} high", ext_from=clr + W, fs=7.6, left=False, off=1.0)
    ax2.text(clr + W + 1.0, CD + 1.0, f"{P.LID_CLEARANCE:.0f} mm below the rim (lid gap)",
             ha="left", va="bottom", fontsize=6.8, color=CASE)

    ax2.set_xlim(-wall - 17, CRl + wall + 34)
    ax2.set_ylim(-12.5, CD + 14.0)

    fig.savefig(os.path.join(HERE, "drawing_proposal_section.png"), dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote drawing_proposal_section.png")


# ===========================================================================
# Sheet 3: caliper readings and assumptions
# ===========================================================================
def sheet_case():
    CRw, CRl, CD = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH, P.CASE_DEPTH
    W, L, H = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_HEIGHT
    clr = P.CLEARANCE_PER_SIDE

    fig = plt.figure(figsize=(10.4, 9.2), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "PROPOSAL  -  CASE READINGS I USED (PLEASE CHECK WITH CALIPERS)",
           "From your two caliper photos: about 24 mm deep inside, and 78 - 80 mm across the opening. "
           "Please check these match what you measured.")
    prop_badge(fig)

    # ---------------- A: top view of the open case ----------------
    ax = fig.add_axes([0.04, 0.36, 0.44, 0.53])
    ax.set_aspect("equal")
    ax.axis("off")
    wall = 3.0
    rrect(ax, -wall, -wall, CRw + 2 * wall, CRl + 2 * wall, 10.0, fc="#e8ecf0", ec=CASE, lw=1.4, zorder=1)
    rrect(ax, 0, 0, CRw, CRl, P.CASE_RECESS_CORNER_R, fc="#fbfcfd", ec=CASE, lw=1.2, zorder=2)
    for k, inset in enumerate((4.0, 12.0, 20.0, 28.0)):
        rrect(ax, inset, inset * 1.2, CRw - 2 * inset, CRl - 2.4 * inset, 14.0 - k * 2.0,
              fc="none", ec=FLOOR_EDGE, lw=0.8, ls=(0, (4, 3)), zorder=2.5, alpha=0.75)
    ax.text(CRw / 2, CRl * 0.60, "case floor is curved:\nlowest (deepest) in the middle",
            ha="center", va="center", fontsize=7.6, color=FLOOR_EDGE, fontweight="bold", zorder=3,
            bbox=dict(fc="#fbfcfd", ec="none", pad=0.5))
    rrect(ax, clr, clr, L, W, P.INSERT_CORNER_R, fc="#dbe6f5", ec=DIM, lw=1.2, ls=(0, (4, 2)), zorder=3)
    ax.text(CRw / 2, clr + W / 2, f"insert (proposal)\n{L:.1f} x {W:.1f}", ha="center", va="center",
            fontsize=7.2, color=DIM, fontweight="bold", zorder=3.5)
    ax.text(-wall - 4.0, CRl / 2, "HINGE SIDE (spine)", rotation=90, ha="center", va="center", fontsize=7.2,
            color=CASE, fontweight="bold")
    ax.text(CRw + wall + 4.0, CRl / 2, "CLASP SIDE", rotation=-90, ha="center", va="center", fontsize=7.2,
            color=CASE, fontweight="bold")
    # reading across the opening
    dh(ax, -wall, CRw + wall, CRl + 11.0, "caliper reading 78 - 80 mm across the opening\n(outside jaws on the rim)",
       ext_from=CRl + wall, fs=7.8, color=PLACE, above=1.2)
    for x0 in (-wall - 1.8, CRw + wall - 3.6):
        ax.add_patch(Rectangle((x0, CRl + 2.2), 5.4, 4.0, fc="#c9d1da", ec=INK, lw=0.8, zorder=4))
    ax.text(CRw / 2, CRl + 8.7, "caliper jaws on the rim", fontsize=6.4, color=INK, ha="center", va="bottom")
    # length reading unknown
    dh(ax, 0, CRl, -wall - 5.0, "inside length 100 mm?  NOT measured - please check",
       ext_from=-wall, fs=7.4, below=True, color=CASE)
    ax.set_xlim(-19, CRw + 19)
    ax.set_ylim(-16, CRl + 25)
    ax.text(-19, CRl + 23.5, "A.  OPEN CASE, VIEW FROM ABOVE", fontsize=9.4, fontweight="bold",
            color=INK, ha="left", va="bottom")

    # ---------------- B: side cut with depth reading ----------------
    ax2 = fig.add_axes([0.52, 0.37, 0.46, 0.52])
    ax2.set_aspect("equal")
    ax2.axis("off")
    wallh = 2.5
    ax2.add_patch(Rectangle((-wallh, -12), wallh, CD + 12, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.add_patch(Rectangle((CRw, -12), wallh, CD + 12, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.plot([-wallh, CRw + wallh], [CD, CD], color=CASE, lw=1.4, zorder=2)
    u = np.linspace(0, CRw, 300)
    zf = floor_bowl(u, CRw, FLOOR_RISE_W)
    ax2.add_patch(Polygon(np.column_stack([np.r_[0, u, CRw], np.r_[-12, zf, -12]]), closed=True,
                          fc=FLOOR, ec="none", zorder=1.5))
    ax2.plot(u, zf, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax2.plot([0, CRw], [0, 0], color=FLOOR_EDGE, lw=0.8, ls=(0, (2, 2)), zorder=2.2)
    ax2.text(CRw / 2, -8.0, "curved floor (example shape, NOT measured)\nthe deepest point is in the middle",
             ha="center", va="center", fontsize=7.2, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
             bbox=dict(fc=FLOOR, ec="none", pad=0.5))
    ax2.add_patch(Rectangle((2.0, CD + 0.2), CRw - 4.0, 2.2, fc="#c9d1da", ec=INK, lw=0.9, zorder=4))
    ax2.add_patch(Rectangle((5.0, 1.0), 2.2, CD - 0.8, fc="#c9d1da", ec=INK, lw=0.9, zorder=4))
    ax2.text(CRw / 2, CD + 3.0, "caliper beam resting on the rim", ha="center", va="bottom", fontsize=7.2, color=INK)
    ax2.text(8.6, 9.0, "jaw near the\nfloor edge", ha="left", va="center", fontsize=6.8, color=INK)
    dv(ax2, 0, CD, 18.0, f"~{CD:.0f} mm reading\n(rim to near bottom)", ext_from=0, fs=7.4, left=False,
       off=1.2, color=PLACE)
    ax2.annotate("", xy=(CRw / 2, zf[150]), xytext=(CRw / 2, CD),
                 arrowprops=dict(arrowstyle="<|-|>", color=FLOOR_EDGE, lw=1.0, ls=(0, (4, 2)), mutation_scale=8))
    ax2.text(CRw / 2 + 2.0, 14.5, f"deepest point: MORE than {CD:.0f} mm?\nplease measure here",
             ha="left", va="center", fontsize=7.2, color=FLOOR_EDGE, fontweight="bold",
             bbox=dict(fc="white", ec="none", pad=0.4, alpha=0.9), zorder=6)
    ax2.set_xlim(-4, CRw + 24)
    ax2.set_ylim(-14, CD + 16)
    ax2.text(-4, CD + 15.0, "B.  CASE DEPTH READING (SIDE CUT)", fontsize=9.4, fontweight="bold",
             color=INK, ha="left", va="bottom")

    # ---------------- C: assumptions ----------------
    ax3 = fig.add_axes([0.04, 0.055, 0.93, 0.245])
    note_box(ax3, [
        f"1.  Inside width at the rim: the 78 - 80 mm reading  ->  I used {CRw:.0f} mm.  With {clr:g} mm play each side the insert is {L:.1f} mm wide (slightly undersized).",
        f"     It still fits a 78 mm inside (1.0 mm play each side). If the inside is 80 mm, the play is {0.5 * (80.0 - L):g} mm each side.",
        f"2.  Inside depth: about 24 mm reading  ->  the insert is {H:.0f} mm tall, {P.LID_CLEARANCE:.0f} mm below the rim.  The pockets are through-holes,",
        "     so the floor curve only has to stay below the rim. Please measure the DEEPEST point (middle) to confirm there is room.",
        f"3.  Inside length along the case: {CRl:.0f} mm is still the old guess (NOT measured).  It sets the open cable area: about {CRl - W - clr:.1f} mm",
        "     with the insert in place. Please measure end wall to end wall, and the inside corner radius (8 mm assumed).",
        f"4.  Pockets: {P.POCKET_LENGTH:.0f} x {P.POCKET_WIDTH:.0f} mm, R{P.POCKET_CORNER_R:.0f}, through-holes (no floor), finger notches unchanged - you said the pockets are fine. NOT changed here.",
    ], title="C.  WHAT I ASSUMED, AND WHAT TO CHECK WITH CALIPERS", tc=INK)

    fig.savefig(os.path.join(HERE, "drawing_proposal_case.png"), dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote drawing_proposal_case.png")


if __name__ == "__main__":
    P._check_parameters()
    sheet_top()
    sheet_section()
    sheet_case()
