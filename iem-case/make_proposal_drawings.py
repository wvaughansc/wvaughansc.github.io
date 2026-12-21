#!/usr/bin/env python3
"""
make_proposal_drawings.py - drawings for the reshaped IEM case insert (Dec 21).

Drawings ONLY. This script does not build or write any STL file.
It writes three PNG files next to this script:

    drawing_proposal_top.png      top view of the insert + where it sits on the floor
    drawing_proposal_section.png  sections through the insert sitting in the case
    drawing_proposal_case.png     Will's caliper readings and what they set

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
    fig.text(0.035, 0.016, "RESHAPED after Will's caliper readings (Dec 21): rim 71, floor 56, flat floor 42, plain end    |    "
             "iem-case / iem_case.py    |    units: millimetres", fontsize=7.3, color=MUTED)


def badge(fig):
    fig.text(0.965, 0.970, "RESHAPED", fontsize=12, fontweight="bold", color="white", ha="right", va="top",
             bbox=dict(fc=PLACE, ec=PLACE, boxstyle="round,pad=0.35"))


def note_box(ax, lines, title=None, fc="#eef4fb", ec=DIM, tc=INK, fs=7.6):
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
        ax.text(0.02, y, ln, transform=ax.transAxes, fontsize=fs, color=tc, va="top")
        y -= step


def draw_case_walls(ax, span, lean, cd, wall=3.0, bottom=-12.0):
    """Leaning left and right walls of the case: `span` wide at the floor, `lean` per side at the rim."""
    ax.add_patch(Polygon([(-wall, bottom), (0, bottom), (0, 0), (-lean, cd), (-lean - wall, cd)],
                         closed=True, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax.add_patch(Polygon([(span + wall, bottom), (span, bottom), (span, 0), (span + lean, cd), (span + lean + wall, cd)],
                         closed=True, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))


# ===========================================================================
# Sheet 1: top view of the insert + where it sits on the case floor
# ===========================================================================
def sheet_top():
    W, L, R, H = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_CORNER_R, P.INSERT_HEIGHT
    clr = P.CLEARANCE_PER_SIDE
    FLW, RIM, LEAN = P.CASE_WIDTH_FLOOR, P.CASE_WIDTH_RIM, P.CASE_WALL_LEAN
    FCR, FLL, CRL = P.CASE_FLOOR_CORNER_R, P.CASE_FLOOR_LENGTH, P.CASE_RECESS_LENGTH
    PX, PY = P.POCKET_X, P.POCKET_Y
    open_len = FLL - W - clr

    fig = plt.figure(figsize=(10.4, 9.0), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "RESHAPED  -  IEM INSERT, TOP VIEW",
           f"Fit on the case floor: {L:.1f} mm across (hinge to clasp) x {W:.1f} mm along the case x {H:.0f} mm high. "
           f"Floor {FLW:.0f} wide: {clr:g} mm play each side. Pockets 34 x 23, R10, through-holes.")
    badge(fig)

    ax = fig.add_axes([0.03, 0.215, 0.70, 0.69])
    ax.set_aspect("equal")
    ax.axis("off")

    # view: horizontal = local y (across the case, hinge side left, clasp side right)
    #       vertical   = local x (0 at the bottom = channel / open side, W at the top = end wall)
    # ghost: case floor at the plain end (56 wide, corner R7); the open floor runs on below the view
    rrect(ax, -clr, W + clr - FLL, L + 2 * clr, FLL, FCR, fc="#f3f5f7", ec=CASE, lw=1.0, zorder=0.5)
    # rim outline at z = 24 (dashed): 71 wide, the walls lean 7.5 per side above the floor
    rim_x = W + clr + LEAN
    ax.plot([-clr - LEAN, L + clr + LEAN], [rim_x, rim_x], color=CASE, lw=0.8, ls=(0, (5, 3)), zorder=0.6)
    for yy in (-clr - LEAN, L + clr + LEAN):
        ax.plot([yy, yy], [-20.0, rim_x], color=CASE, lw=0.8, ls=(0, (5, 3)), zorder=0.6)

    # insert body
    rrect(ax, 0, 0, L, W, R, fc=FILL, ec=FILL_EDGE, lw=1.6, zorder=2)

    # lip band + channel band at the bottom of the view (local x = 0 side = open part of the case)
    ax.add_patch(Rectangle((0, 0), L, P.X_LIP_END, fc=LIP, ec="none", zorder=2.3))
    ax.add_patch(Rectangle((0, P.X_LIP_END), L, P.CHANNEL_WIDTH, fc=CHAN, ec="none", zorder=2.3))
    ax.plot([0, L], [P.X_LIP_END, P.X_LIP_END], color=INK, lw=0.9, zorder=2.6)
    ax.plot([0, L], [P.X_LAND_LEFT, P.X_LAND_LEFT], color=INK, lw=0.9, zorder=2.6)
    for ry in (P.CHANNEL_RAMP_LEN, L - P.CHANNEL_RAMP_LEN):
        ax.plot([ry, ry], [P.X_LIP_END, P.X_LAND_LEFT], color=INK, lw=0.7, ls=(0, (3, 2)), zorder=2.6)
    ax.text(L / 2, 0.5 * (P.X_LIP_END + P.X_LAND_LEFT),
            f"open-top cable channel  {P.CHANNEL_WIDTH:.1f} wide, {P.CHANNEL_DEPTH:.1f} deep  (ramps {P.CHANNEL_RAMP_LEN:.0f} at both ends)",
            ha="center", va="center", fontsize=7.4, color=INK, zorder=5)
    ax.text(L - 2.0, 0.5 * P.X_LIP_END, f"low lip {P.LIP_WIDTH:.1f}", ha="right", va="center", fontsize=6.6,
            color=INK, zorder=5)

    # through pockets (white holes) + finger notches merged in
    c = P.POCKET_CHAMFER
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0 - c, P.X_POCKET_L - c, (y1 - y0) + 2 * c, PX + 2 * c,
              P.POCKET_CORNER_R + c, fc=HOLE, ec=HOLE_EDGE, lw=1.6, zorder=4)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b - c, P.POCKET_CX - a - c, 2 * (b + c), 2 * (a + c), rr + c,
              fc=HOLE, ec=HOLE_EDGE, lw=1.6, zorder=4.2)
    # merge joins with white, then re-stroke clean outlines
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0, P.X_POCKET_L, y1 - y0, PX, P.POCKET_CORNER_R, fc=HOLE, ec="none", zorder=4.1)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b, P.POCKET_CX - a, 2 * b, 2 * a, rr, fc=HOLE, ec="none", zorder=4.15)
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, y0, P.X_POCKET_L, y1 - y0, PX, P.POCKET_CORNER_R, fc="none", ec=HOLE_EDGE, lw=1.5, zorder=4.4)
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ncy - b, P.POCKET_CX - a, 2 * b, 2 * a, rr, fc="none", ec=HOLE_EDGE, lw=1.5, zorder=4.4)

    for i, (y0, y1) in enumerate(zip(P.POCKET_Y0, P.POCKET_Y1)):
        cx = 0.5 * (y0 + y1) + (-2.2 if i == 0 else 2.2)   # keep clear of the notch
        ax.text(cx, P.POCKET_CX + 4.2, f"POCKET {i + 1}\nTHROUGH-HOLE",
                ha="center", va="center", fontsize=8.0, color=HOLE_EDGE, fontweight="bold", linespacing=1.35, zorder=5)
        ax.text(cx, P.POCKET_CX - 7.5, f"{PX:.0f} x {PY:.0f} mm, R{P.POCKET_CORNER_R:.0f}",
                ha="center", va="center", fontsize=7.2, color=HOLE_EDGE, zorder=5)

    # ---- dimensions ----
    # across the case: chain + summary + overall, stacked above the rim outline
    chain = [0.0, P.POCKET_Y0[0], P.POCKET_Y1[0], P.POCKET_Y0[1], P.POCKET_Y1[1], L]
    for k in range(len(chain) - 1):
        dh(ax, chain[k], chain[k + 1], rim_x + 4.0, f"{chain[k + 1] - chain[k]:.1f}", ext_from=rim_x + 0.6, fs=7.4)
    ax.text(L / 2, rim_x + 9.2,
            f"across the case (hinge to clasp): end wall {P.END_WALL:g} + pocket {PY:.0f} + land {P.MID_LAND:.1f} + pocket {PY:.0f} + end wall {P.END_WALL:g} = {L:.1f}  "
            f"in a {FLW:.0f} floor ({clr:g} play each side)", ha="center", va="bottom", fontsize=7.8, color=DIM)
    dh(ax, 0, L, rim_x + 15.0, f"{L:.1f}  overall across the case", ext_from=rim_x + 11.3, fs=8.6)

    # along the case (left): chain + overall + summary
    xs = [0.0, P.X_LIP_END, P.X_LAND_LEFT, P.X_POCKET_L, P.X_POCKET_R, W]
    for k in range(len(xs) - 1):
        dv(ax, xs[k], xs[k + 1], -4.0, f"{xs[k + 1] - xs[k]:.1f}", ext_from=0, fs=7.4, off=1.2)
    dv(ax, 0, W, -11.0, f"{W:.1f}  overall along the case", ext_from=0, fs=8.6, off=1.2)
    ax.text(-18.0, W / 2, "along the case: lip + channel + land + pocket 34 + wall",
            rotation=90, ha="center", va="center", fontsize=7.6, color=DIM)

    ax.text(L / 2, -20.0,
            f"solid = case floor at the plain end (R{FCR:g});  dashed = rim outline ({RIM:.0f} wide, z = {P.CASE_DEPTH:.0f})",
            ha="center", va="top", fontsize=7.0, color=CASE)

    ax.set_xlim(-23, L + 17)
    ax.set_ylim(-42, rim_x + 21)

    # ---- locator panel: the whole case floor with the insert in place ----
    axr = fig.add_axes([0.755, 0.215, 0.235, 0.69])
    axr.set_aspect("equal")
    axr.axis("off")
    axr.set_xlim(-11, FLW + 11)
    axr.set_ylim(FLL + 13, -12)                     # plain end at the top
    axr.text(FLW / 2, -10.5, "WHERE IT SITS  (case floor)", ha="center", va="bottom",
             fontsize=8.6, fontweight="bold", color=INK)
    rrect(axr, -LEAN, -LEAN, RIM, CRL, 10.0, fc="none", ec=CASE, lw=0.8, ls=(0, (4, 3)), zorder=1)
    rrect(axr, 0, 0, FLW, FLL, FCR, fc="#f3f5f7", ec=CASE, lw=1.2, zorder=1.5)
    rrect(axr, clr, clr, L, W, R, fc="#dbe6f5", ec=DIM, lw=1.2, zorder=2)
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(axr, clr + y0, clr + (W - P.X_POCKET_R), y1 - y0, PX, P.POCKET_CORNER_R,
              fc=HOLE, ec=HOLE_EDGE, lw=0.8, zorder=3)
    axr.text(FLW / 2, -2.5, "PLAIN END WALL (no rib)", ha="center", va="bottom", fontsize=6.8,
             color=CASE, fontweight="bold")
    axr.text(-LEAN - 3.0, FLL / 2, "HINGE SIDE", rotation=90, ha="center", va="center", fontsize=6.8,
             color=CASE, fontweight="bold")
    axr.text(FLW + LEAN + 3.0, FLL / 2, "CLASP SIDE", rotation=-90, ha="center", va="center", fontsize=6.8,
             color=CASE, fontweight="bold")
    axr.text(FLW / 2, clr + W + 1.0, f"insert {L:.0f} x {W:.0f}", ha="center", va="top", fontsize=6.8,
             color=DIM, fontweight="bold")
    axr.text(FLW / 2, clr + W + 16.0, f"open floor\nabout {open_len:.0f} mm\nfor the coiled cable",
             ha="center", va="center", fontsize=7.0, color=CASE, fontweight="bold", linespacing=1.3)
    axr.text(FLW / 2, FLL + 1.5, f"floor {FLW:.0f} x ~{FLL:.0f}\n(length not measured)",
             ha="center", va="top", fontsize=6.2, color=CASE, linespacing=1.3)

    # bottom note box
    axn = fig.add_axes([0.03, 0.045, 0.93, 0.145])
    note_box(axn, [
        f"FIT: the insert sits on the case FLOOR at the plain end. Floor {FLW:.1f} wide, insert {L:.1f} -> {clr:g} mm play each side. At the rim ({RIM:.1f}, walls lean {LEAN:g} per side): {0.5 * (RIM - L):g} mm play each side.",
        f"CORNERS: floor corners are cut (flat floor at the end wall {P.CASE_FLOOR_FLAT_END:.1f} -> corner R{FCR:g}). Insert end {L:.1f} with R{R:g} corners (flat {L - 2 * R:.1f}), {clr:g} mm off the floor end wall: {clr:g} mm play all round the corner.",
        f"POCKETS: {PX:.0f} x {PY:.0f} mm, R{P.POCKET_CORNER_R:.0f}, unchanged, now through-holes. {PX:.0f} mm along the case length, {PY:.0f} mm across. Finger notch: {P.NOTCH_WIDTH:.0f} wide, {P.NOTCH_OVERLAP:.0f} into the pocket, {P.NOTCH_LAND_DEPTH:g} into the land, {P.NOTCH_CY[1] - P.NOTCH_CY[0] - 2 * P._NOTCH_HALF:g} mm web.",
        f"CHANNEL: {P.CHANNEL_WIDTH:.1f} wide, {P.CHANNEL_DEPTH:.1f} deep, open on top, on the open-case side; low lip {P.LIP_WIDTH:.1f} wide, {P.LIP_RETAIN:.1f} high. Height {H:.0f} mm = {P.LID_CLEARANCE:.0f} mm below the {P.CASE_DEPTH:.0f} mm rim, so the lid closes.",
        f"ALONG THE CASE: insert {W:.1f} mm; about {open_len:.1f} mm of floor is left for the coiled cable. Inside length NOT measured (photo looks {CRL:.0f}..115 at the rim; {CRL:.0f} used here only).",
    ], title="NOTES", fs=7.0)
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
    FLW, RIM, LEAN = P.CASE_WIDTH_FLOOR, P.CASE_WIDTH_RIM, P.CASE_WALL_LEAN
    FLL, CRL, CD = P.CASE_FLOOR_LENGTH, P.CASE_RECESS_LENGTH, P.CASE_DEPTH
    clr = P.CLEARANCE_PER_SIDE
    wall = 3.0

    fig = plt.figure(figsize=(10.4, 9.6), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "RESHAPED  -  SECTIONS: INSERT SITTING IN THE CASE",
           f"Case: {RIM:.0f} wide at the rim, {FLW:.0f} at the floor (walls lean {LEAN:g} per side), about {CD:.0f} deep to the rim, curved floor. "
           f"Insert: {L:.1f} x {W:.1f} x {H:.0f} mm on the floor, {clr:g} mm play each side.")
    badge(fig)

    # ---------------- A-A: across the case width ----------------
    ax = fig.add_axes([0.04, 0.51, 0.93, 0.39])
    ax.set_aspect("equal")
    ax.axis("off")
    ax.text(-14, CD + 10.2,
            "SECTION A-A  -  across the case width: hinge side (left) to clasp side (right), through both pockets",
            fontsize=9.4, fontweight="bold", color=INK, ha="left", va="bottom")

    draw_case_walls(ax, FLW, LEAN, CD, wall)
    ax.plot([-LEAN, FLW + LEAN], [CD, CD], color=CASE, lw=1.3, ls=(0, (5, 3)), zorder=2)
    ax.text(FLW + LEAN + wall + 1.0, CD, "rim / lid line\n(z = 24)", ha="left", va="center", fontsize=7.6,
            color=CASE, fontweight="bold")

    # curved floor example (bowl: deepest in the middle)
    u = np.linspace(0, FLW, 300)
    zf = floor_bowl(u, FLW, FLOOR_RISE_W)
    ax.add_patch(Polygon(np.column_stack([np.r_[0, u, FLW], np.r_[-12, zf, -12]]), closed=True,
                         fc=FLOOR, ec="none", zorder=1.5))
    ax.plot(u, zf, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax.text(FLW / 2, -8.3, "case floor is CURVED: deepest in the middle (example shape; real depth not measured)",
            ha="center", va="center", fontsize=7.6, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
            bbox=dict(fc=FLOOR, ec="none", pad=0.5))
    ax.annotate("", xy=(FLW / 2, zf[150]), xytext=(FLW / 2, 0),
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
    dh(ax, -LEAN, FLW + LEAN, CD + 5.0, f"case opening at the rim {RIM:.0f}   (walls lean {LEAN:g} per side)",
       ext_from=CD, fs=7.8, color=CASE)
    dh(ax, 0, FLW, -10.4, f"case floor {FLW:.0f}   |   insert {L:.1f}  ({clr:g} play each side)", ext_from=-12, fs=8.2, below=True)
    dv(ax, 0, H, FLW + LEAN + wall + 8.0, f"insert {H:.0f}", ext_from=clr + L, fs=8.0, left=False)
    dv(ax, H, CD, FLW + LEAN + wall + 15.5, f"{P.LID_CLEARANCE:.0f} below rim\n(lid closes)", ext_from=clr + L, fs=7.2,
       left=False, color=CASE)
    dv(ax, -FLOOR_RISE_W, CD, -wall - 3.0, f"{CD:.0f} rim to floor\n(at the edge)", ext_from=0, fs=7.4, left=True)

    ax.set_xlim(-wall - 17, FLW + LEAN + wall + 30)
    ax.set_ylim(-12.5, CD + 10.5)

    # ---------------- B-B: along the case length ----------------
    ax2 = fig.add_axes([0.04, 0.075, 0.93, 0.39])
    ax2.set_aspect("equal")
    ax2.axis("off")
    ax2.text(-14, CD + 19.0,
             "SECTION B-B  -  along the case length: plain end wall -> insert (channel on the open side) -> open floor for the cable",
             fontsize=9.4, fontweight="bold", color=INK, ha="left", va="bottom")

    ax2.add_patch(Polygon([(-wall, -12), (0, -12), (0, 0), (-LEAN, CD), (-LEAN - wall, CD)],
                          closed=True, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.add_patch(Polygon([(FLL + wall, -12), (FLL, -12), (FLL, 0), (FLL + LEAN, CD), (FLL + LEAN + wall, CD)],
                          closed=True, fc="#dfe4ea", ec=CASE, lw=1.2, hatch="///", zorder=1))
    ax2.plot([-LEAN, FLL + LEAN], [CD, CD], color=CASE, lw=1.2, ls=(0, (5, 3)), zorder=2)
    ul = np.linspace(0, FLL, 400)
    zfl = floor_bowl(ul, FLL, FLOOR_RISE_L)
    ax2.add_patch(Polygon(np.column_stack([np.r_[0, ul, FLL], np.r_[-12, zfl, -12]]), closed=True,
                          fc=FLOOR, ec="none", zorder=1.5))
    ax2.plot(ul, zfl, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax2.text(FLL * 0.68, -8.3, "curved floor (example)", ha="center", va="center",
             fontsize=7.6, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
             bbox=dict(fc=FLOOR, ec="none", pad=0.5))

    # insert along the case, cut through the pocket centre line
    lx = np.linspace(0.0, W, 2000)
    ycut = 0.5 * (P.POCKET_Y0[0] + P.POCKET_Y1[0])
    top = P.top_height(lx, np.full_like(lx, ycut))
    yc = clr + (W - lx)            # local x -> case y (channel at the open side, right)
    ax2.add_patch(Polygon(np.column_stack([np.r_[yc, yc[::-1]], np.r_[top, np.zeros_like(top)]]),
                          closed=True, fc=FILL, ec="none", zorder=3))
    ax2.plot(yc, top, color=INK, lw=1.5, zorder=4)
    for xe in (clr, clr + W):
        ax2.plot([xe, xe], [0, H], color=INK, lw=1.5, zorder=4)

    ax2.text(-LEAN - wall - 1.5, 12.0, "PLAIN\nEND\nWALL\n(y = 0)", ha="right", va="center", fontsize=7.6, color=CASE,
             fontweight="bold")
    ax2.text(clr + 20.0, 11.5, f"POCKET {P.POCKET_X:.0f} along case\nTHROUGH-HOLE\n(no floor)", ha="center", va="center",
             fontsize=7.4, color=HOLE_EDGE, fontweight="bold", linespacing=1.35, zorder=6)
    leader(ax2, (clr + W - P.CHANNEL_WIDTH * 0.5, P.CHANNEL_DEPTH + 1.0), (clr + W + 8.5, 20.0),
           f"channel {P.CHANNEL_WIDTH:.0f} wide, {P.CHANNEL_DEPTH:.0f} deep, open top\n"
           f"low lip {P.LIP_WIDTH:.1f} wide x {P.LIP_RETAIN:.1f} high",
           color=DIM, fs=6.9)
    ax2.text(FLL - 2.0, 8.0,
             f"open floor: about {FLL - clr - W:.1f} mm for the\n"
             f"coiled cable (floor length from ~{CRL:.0f} at\n"
             f"the rim - inside length NOT measured)",
             ha="right", va="center", fontsize=7.2, color=CASE)
    dh(ax2, clr, clr + W, -10.4, f"{W:.1f}  insert along the case", ext_from=-12, fs=8.0, below=True)
    dh(ax2, 0, FLL, CD + 6.0, f"case floor length ~{FLL:.1f}  (from the rim length estimate {CRL:.0f} - please measure)",
       ext_from=CD, fs=7.6, color=CASE)
    dh(ax2, -LEAN, FLL + LEAN, CD + 12.5, f"inside length at the rim ~{CRL:.0f}  (photo estimate, NOT measured)",
       ext_from=CD, fs=7.6, color=PLACE)
    dv(ax2, 0, H, clr + W + 2.0, f"{H:.0f} high", ext_from=clr + W, fs=7.6, left=False, off=1.0)
    ax2.text(clr + W + 1.0, CD + 1.0, f"{P.LID_CLEARANCE:.0f} mm below the rim (lid gap)",
             ha="left", va="bottom", fontsize=6.8, color=CASE)

    ax2.set_xlim(-wall - 17, FLL + LEAN + wall + 34)
    ax2.set_ylim(-12.5, CD + 20.0)

    fig.savefig(os.path.join(HERE, "drawing_proposal_section.png"), dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote drawing_proposal_section.png")


# ===========================================================================
# Sheet 3: caliper readings and what they set
# ===========================================================================
def sheet_case():
    W, L, R, H = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_CORNER_R, P.INSERT_HEIGHT
    FLW, RIM, LEAN = P.CASE_WIDTH_FLOOR, P.CASE_WIDTH_RIM, P.CASE_WALL_LEAN
    FCR, FLAT = P.CASE_FLOOR_CORNER_R, P.CASE_FLOOR_FLAT_END
    FLL, CRL, CD = P.CASE_FLOOR_LENGTH, P.CASE_RECESS_LENGTH, P.CASE_DEPTH
    clr = P.CLEARANCE_PER_SIDE
    PX = P.POCKET_X

    fig = plt.figure(figsize=(10.4, 9.2), dpi=DPI)
    fig.patch.set_facecolor("white")
    header(fig,
           "RESHAPED  -  WILL'S CALIPER READINGS AND WHAT THEY SET",
           "Readings (Dec 21): inside width 71 at the rim, 56 at the floor; flat floor along an end wall 42; plain end. "
           "The walls lean, so the insert is sized to the FLOOR, not to the rim.")
    badge(fig)

    # ---------------- A: top view of the open case ----------------
    ax = fig.add_axes([0.04, 0.36, 0.42, 0.53])
    ax.set_aspect("equal")
    ax.axis("off")
    ax.set_xlim(-18, FLW + LEAN + 30)
    ax.set_ylim(FLL + 14, -25)                      # plain end at the top
    ax.text(0.0, 1.015, "A.  OPEN CASE, VIEW FROM ABOVE", transform=ax.transAxes, fontsize=9.4,
            fontweight="bold", color=INK, ha="left", va="bottom")
    # rim outline (dashed, 71 wide at z = 24) and floor outline (56 wide, corner R7)
    rrect(ax, -LEAN, -LEAN, RIM, CRL, 10.0, fc="#f3f5f7", ec=CASE, lw=1.1, ls=(0, (5, 3)), zorder=1.5)
    rrect(ax, 0, 0, FLW, FLL, FCR, fc="#fbfcfd", ec=CASE, lw=1.4, zorder=2)
    for k, inset in enumerate((4.0, 12.0, 20.0)):
        rrect(ax, inset, inset * 1.3, FLW - 2 * inset, FLL - 2.6 * inset, FCR + 3.0 - k * 1.5,
              fc="none", ec=FLOOR_EDGE, lw=0.8, ls=(0, (4, 3)), zorder=2.5, alpha=0.7)
    ax.text(FLW / 2, 68.0, "case floor is curved:\ndeepest in the middle",
            ha="center", va="center", fontsize=7.4, color=FLOOR_EDGE, fontweight="bold", zorder=3,
            bbox=dict(fc="#fbfcfd", ec="none", pad=0.5))
    # insert on the floor at the plain end
    rrect(ax, clr, clr, L, W, R, fc="#dbe6f5", ec=DIM, lw=1.3, zorder=3)
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        rrect(ax, clr + y0, clr + (W - P.X_POCKET_R), y1 - y0, PX, P.POCKET_CORNER_R,
              fc="#fbfcfd", ec=DIM, lw=0.8, ls=(0, (3, 2)), zorder=3.5)
    ax.text(FLW / 2, clr + W + 5.0, f"insert on the floor: {L:.1f} x {W:.1f}", ha="center", va="top",
            fontsize=7.2, color=DIM, fontweight="bold", zorder=4)
    ax.text(-LEAN - 5.0, FLL / 2, "HINGE SIDE (spine)", rotation=90, ha="center", va="center", fontsize=7.2,
            color=CASE, fontweight="bold")
    ax.text(FLW + LEAN + 5.0, FLL / 2, "CLASP SIDE", rotation=-90, ha="center", va="center", fontsize=7.2,
            color=CASE, fontweight="bold")
    ax.text(FLW / 2, -3.6, "PLAIN END (no rib) - insert goes here", ha="center", va="center",
            fontsize=7.0, color=PLACE, fontweight="bold",
            bbox=dict(fc="white", ec="none", pad=0.4, alpha=0.9), zorder=5)
    # readings
    dh(ax, FCR, FLW - FCR, -11.5, f"FLAT FLOOR AT THE END WALL  {FLAT:.0f}  (reading 3) -> floor corner R{FCR:g}",
       ext_from=0, fs=7.6, color=PLACE)
    dh(ax, -LEAN, FLW + LEAN, -20.5, f"RIM WIDTH  {RIM:.0f}  (reading 1, hinge to clasp)", ext_from=-LEAN, fs=7.6,
       color=PLACE)
    dh(ax, 0, FLW, FLL + 8.0, f"FLOOR WIDTH {FLW:.0f}  (reading 2, hinge to clasp)", ext_from=FLL, fs=7.6, below=True,
       color=PLACE)
    dv(ax, 0, FLL, FLW + LEAN + 9.0, f"FLOOR LENGTH ~{FLL:.0f}  (not measured)", ext_from=FLW, fs=7.4, left=False,
       color=CASE)
    dv(ax, -LEAN, FLL - LEAN, FLW + LEAN + 20.0, f"INSIDE LENGTH ~{CRL:.0f} AT THE RIM  (not measured)",
       ext_from=FLW + LEAN, fs=7.4, left=False, color=PLACE)

    # ---------------- B: side cut across the width with the leaning walls ----------------
    ax2 = fig.add_axes([0.50, 0.37, 0.47, 0.52])
    ax2.set_aspect("equal")
    ax2.axis("off")
    draw_case_walls(ax2, FLW, LEAN, CD, 2.5)
    ax2.plot([-LEAN, FLW + LEAN], [CD, CD], color=CASE, lw=1.4, zorder=2)
    u = np.linspace(0, FLW, 300)
    zf = floor_bowl(u, FLW, FLOOR_RISE_W)
    ax2.add_patch(Polygon(np.column_stack([np.r_[0, u, FLW], np.r_[-12, zf, -12]]), closed=True,
                          fc=FLOOR, ec="none", zorder=1.5))
    ax2.plot(u, zf, color=FLOOR_EDGE, lw=2.0, zorder=2.2)
    ax2.plot([0, FLW], [0, 0], color=FLOOR_EDGE, lw=0.8, ls=(0, (2, 2)), zorder=2.2)
    ax2.text(FLW / 2, -8.0, "curved floor (example shape, NOT measured)\nthe deepest point is in the middle",
             ha="center", va="center", fontsize=7.2, color=FLOOR_EDGE, fontweight="bold", zorder=2.5,
             bbox=dict(fc=FLOOR, ec="none", pad=0.5))
    ax2.add_patch(Rectangle((-LEAN + 2.0, CD + 0.2), RIM - 4.0, 2.2, fc="#c9d1da", ec=INK, lw=0.9, zorder=4))
    ax2.add_patch(Rectangle((2.0, 1.0), 2.2, CD - 0.8, fc="#c9d1da", ec=INK, lw=0.9, zorder=4))
    ax2.text(FLW / 2, CD + 3.0, "caliper beam resting on the rim", ha="center", va="bottom", fontsize=7.2, color=INK)
    ax2.text(8.6, 9.0, "jaw near the\nfloor edge", ha="left", va="center", fontsize=6.8, color=INK)
    dh(ax2, -LEAN, FLW + LEAN, CD + 7.0, f"opening at the rim {RIM:.0f}  (reading 1)", ext_from=CD, fs=7.8,
       color=PLACE)
    dh(ax2, 0, FLW, CD + 13.0, f"floor width {FLW:.0f}  (reading 2)", ext_from=0, fs=7.8, color=PLACE)
    dv(ax2, 0, CD, -LEAN - 2.5 - 6.0, f"~{CD:.0f} rim to floor\n(edge; older reading)", ext_from=0, fs=7.4, left=True,
       off=1.2, color=PLACE)
    ax2.annotate("", xy=(FLW / 2, zf[150]), xytext=(FLW / 2, CD),
                 arrowprops=dict(arrowstyle="<|-|>", color=FLOOR_EDGE, lw=1.0, ls=(0, (4, 2)), mutation_scale=8))
    ax2.text(FLW / 2 + 2.0, 14.5, f"deepest point: MORE than {CD:.0f} mm?\nplease measure here",
             ha="left", va="center", fontsize=7.2, color=FLOOR_EDGE, fontweight="bold",
             bbox=dict(fc="white", ec="none", pad=0.4, alpha=0.9), zorder=6)
    ax2.set_xlim(-LEAN - 26, FLW + LEAN + 14)
    ax2.set_ylim(-14, CD + 20)
    ax2.text(0.0, 1.015, "B.  SIDE CUT ACROSS THE WIDTH: THE WALLS LEAN", transform=ax2.transAxes, fontsize=9.4,
             fontweight="bold", color=INK, ha="left", va="bottom")

    # ---------------- C: what the readings set ----------------
    ax3 = fig.add_axes([0.04, 0.055, 0.93, 0.255])
    note_box(ax3, [
        f"1.  Inside width at the RIM: {RIM:.0f}.  The walls lean in, so the rim is NOT where the insert fits. It sets only the play at the top ({0.5 * (RIM - L):g} mm each side).",
        f"2.  Inside width at the FLOOR: {FLW:.0f}  ->  the insert is {L:.1f} across ( {FLW:.0f} - 2 x {clr:g} play ). It sits on the floor and spans the full floor width, hinge side to clasp side.",
        f"3.  Flat floor along one end wall: {FLAT:.0f}  ->  floor corner radius ( {FLW:.0f} - {FLAT:.0f} ) / 2 = {FCR:g}. Insert end {L:.1f} with R{R:g} corners (flat {L - 2 * R:.1f}), {clr:g} mm off the end wall: {clr:g} mm play.",
        f"4.  End used: the PLAIN end (no rib).  Insert {W:.1f} along the case; the two pockets are unchanged {PX:.0f} x 23 mm, R10, now turned so the {PX:.0f} mm side runs along the case length.",
        f"5.  Not measured yet: inside length along the case (photo looks ~{CRL:.0f}..115 at the rim; {CRL:.0f} used for drawings only) and the depth of the curved floor (example only).",
    ], title="C.  WHAT EACH READING SETS", tc=INK, fs=7.0)

    fig.savefig(os.path.join(HERE, "drawing_proposal_case.png"), dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote drawing_proposal_case.png")


if __name__ == "__main__":
    P._check_parameters()
    sheet_top()
    sheet_section()
    sheet_case()
