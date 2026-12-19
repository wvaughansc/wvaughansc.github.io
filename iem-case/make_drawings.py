#!/usr/bin/env python3
"""
make_drawings.py - dimensioned drawings for the IEM case insert (all sizes in mm).

Writes two PNG files next to this script:
    drawing_top_view.png   top view with dimensions, placement in the case, fit-test plate
    drawing_section.png    cross-section A-A and lengthwise section B-B with depths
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
DIM = "#0b5cad"
PLACE = "#b3261e"
FILL = "#e9eef3"
FILL_IN = "#d5dde6"
CASE = "#6f7b88"
DPI = 130


def rrect(ax, x0, y0, w, h, r, **kw):
    p = FancyBboxPatch((x0 + r, y0 + r), w - 2 * r, h - 2 * r,
                       boxstyle=f"round,pad={r},rounding_size={r}", **kw)
    ax.add_patch(p)
    return p


def wline(ax, x, y, c=INK, lw=0.9, **kw):
    ax.plot(x, y, color=c, lw=lw, solid_capstyle="round", **kw)


def dim_h(ax, x1, x2, y, text, ext=None, color=DIM, fs=7.2, above=True, bold=False):
    ax.annotate("", xy=(x1, y), xytext=(x2, y),
                arrowprops=dict(arrowstyle="<|-|>", color=color, lw=0.8, shrinkA=0, shrinkB=0, mutation_scale=7))
    if ext is not None:
        for x in (x1, x2):
            ax.plot([x, x], [ext, y + (1.0 if above else -1.0) * (1 if y > ext else -1)], color=color, lw=0.45,
                    ls=(0, (3, 2)))
    dy = 1.4 if above else -1.4
    ax.text(0.5 * (x1 + x2), y + dy, text, ha="center", va="bottom" if above else "top", fontsize=fs,
            color=color, fontweight="bold" if bold else "normal",
            bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.88))


def dim_v(ax, y1, y2, x, text, ext=None, color=DIM, fs=7.2, left=True, bold=False):
    ax.annotate("", xy=(x, y1), xytext=(x, y2),
                arrowprops=dict(arrowstyle="<|-|>", color=color, lw=0.8, shrinkA=0, shrinkB=0, mutation_scale=7))
    if ext is not None:
        for y in (y1, y2):
            ax.plot([ext, x], [y, y], color=color, lw=0.45, ls=(0, (3, 2)))
    dx = -1.2 if left else 1.2
    ax.text(x + dx, 0.5 * (y1 + y2), text, ha="right" if left else "left", va="center", fontsize=fs,
            color=color, rotation=90, fontweight="bold" if bold else "normal",
            bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.88))


def leader(ax, xy, xytext, text, color=DIM, fs=7.0, ha="left", va="center", bold=False, ls="-"):
    ax.annotate(text, xy=xy, xytext=xytext, fontsize=fs, color=color, ha=ha, va=va,
                fontweight="bold" if bold else "normal", linespacing=1.35,
                arrowprops=dict(arrowstyle="-", color=color, lw=0.7, shrinkA=1, shrinkB=1, ls=ls),
                bbox=dict(fc="white", ec="none", pad=0.6, alpha=0.9))


def titled(ax, title, sub=None):
    ax.set_title(title, loc="left", fontsize=10.5, fontweight="bold", color=INK, pad=24 if sub else 10)
    if sub:
        ax.text(0.0, 1.006, sub, transform=ax.transAxes, fontsize=6.9, color=CASE, va="bottom")


# ---------------------------------------------------------------------------
# pocket / channel outline helpers (plan view)
# ---------------------------------------------------------------------------

def draw_insert_plan(ax, ox=0.0, oy=0.0, ghost_case=True, tiny=False):
    W, L, R = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_CORNER_R
    c = P.POCKET_CHAMFER
    rf = P.POCKET_FLOOR_FILLET

    if ghost_case:
        CRw, CRl, CRr = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH, P.CASE_RECESS_CORNER_R
        rx0 = ox - (CRw - P.CLEARANCE_PER_SIDE - W)
        ry0 = oy - P.CLEARANCE_PER_SIDE
        rrect(ax, rx0, ry0, CRw, CRl, CRr, fc="#f5f6f8", ec=CASE, lw=1.0, ls=(0, (5, 3)), zorder=1)
        ax.text(rx0 + 0.5 * (CRw - P.CLEARANCE_PER_SIDE - W) - 3.0, oy + 0.5 * L,
                "OPEN LEFT AREA\ncoiled cable, silica packet,\nsmall accessories",
                ha="center", va="center", fontsize=6.6, color=CASE, linespacing=1.5)

    # insert body
    rrect(ax, ox, oy, W, L, R, fc=FILL, ec=INK, lw=1.4, zorder=3)
    # channel band
    xl = ox + P.X_LIP_END
    xland = ox + P.X_LAND_LEFT
    ax.add_patch(Rectangle((ox, oy), P.X_LIP_END, L, fc="#dfe6ee", ec="none", zorder=3.2))
    ax.add_patch(Rectangle((xl, oy), P.CHANNEL_WIDTH, L, fc=FILL_IN, ec="none", zorder=3.2))
    wline(ax, [xl, xl], [oy, oy + L], c=INK, lw=0.8, zorder=4)
    wline(ax, [xland, xland], [oy, oy + L], c=INK, lw=0.8, zorder=4)
    fx0 = ox + P.X_LIP_END + P.CHANNEL_SLOPE_W + P.CHANNEL_BOTTOM_R
    fx1 = ox + P.X_LAND_LEFT - P.CHANNEL_SLOPE_W - P.CHANNEL_BOTTOM_R
    wline(ax, [fx0, fx0], [oy, oy + L], c=INK, lw=0.5, ls=(0, (2, 2)), zorder=4)
    wline(ax, [fx1, fx1], [oy, oy + L], c=INK, lw=0.5, ls=(0, (2, 2)), zorder=4)
    for yy in (oy + P.CHANNEL_RAMP_LEN, oy + L - P.CHANNEL_RAMP_LEN):
        wline(ax, [ox + P.X_LIP_END, xland], [yy, yy], c=INK, lw=0.6, ls=(0, (3, 2)), zorder=4)

    # pockets (top opening = pocket grown by the chamfer) and their floors
    for (y0, y1) in zip(P.POCKET_Y0, P.POCKET_Y1):
        cy = oy + 0.5 * (y0 + y1)
        rrect(ax, ox + P.X_POCKET_L - c, cy - 0.5 * P.POCKET_LENGTH - c,
              P.POCKET_WIDTH + 2 * c, P.POCKET_LENGTH + 2 * c, P.POCKET_CORNER_R + c,
              fc=FILL_IN, ec=INK, lw=1.1, zorder=5)
        rrect(ax, ox + P.X_POCKET_L + rf, cy - 0.5 * P.POCKET_LENGTH + rf,
              P.POCKET_WIDTH - 2 * rf, P.POCKET_LENGTH - 2 * rf, P.POCKET_CORNER_R - rf,
              fc="#c3cedb", ec=INK, lw=0.5, ls=(0, (2.5, 2)), zorder=5.2)
    # finger notches: drawn over the pockets so the merged opening reads as one shape
    for ncy in P.NOTCH_CY:
        a, b, rr = 0.5 * P.NOTCH_WIDTH, P._NOTCH_HALF, P._NOTCH_R
        rrect(ax, ox + P.POCKET_CX - a - c, oy + ncy - b - c, 2 * (a + c), 2 * (b + c), rr + c,
              fc=FILL_IN, ec=INK, lw=1.1, zorder=5.5)
        rrect(ax, ox + P.POCKET_CX - a + rf, oy + ncy - b + rf, 2 * (a - rf), 2 * (b - rf),
              max(rr - rf, 0.6), fc="#c3cedb", ec=INK, lw=0.5, ls=(0, (2.5, 2)), zorder=5.6)


def top_view():
    W, L, R = P.INSERT_WIDTH, P.INSERT_LENGTH, P.INSERT_CORNER_R
    fig = plt.figure(figsize=(8.6, 11.6), dpi=DPI)
    fig.patch.set_facecolor("white")
    gs = fig.add_gridspec(2, 2, height_ratios=[1.78, 1.0], width_ratios=[1.0, 1.08],
                          left=0.03, right=0.975, top=0.945, bottom=0.035, hspace=0.13, wspace=0.06)

    # ================= PANEL A: insert detail =================
    ax = fig.add_subplot(gs[0, :])
    ax.set_facecolor("white")
    draw_insert_plan(ax, ghost_case=False)
    ax.set_aspect("equal")
    ax.set_xlim(-10, 95)
    ax.set_ylim(-27, 113)
    ax.axis("off")
    titled(ax, "A.  INSERT - TOP VIEW   (all dimensions in mm)",
           "y runs along the length of the case. Top of the drawing = y 97.5 = hinge end of the case. "
           "Left edge = cable channel side.")

    # overall + along the length (left)
    dim_v(ax, 0, L, -5.0, f"{L:.1f}  overall length", ext=0.0, bold=True)
    dim_h(ax, 0, W, L + 4.5, f"{W:.1f}  overall width", ext=L, fs=7.8, bold=True)
    # along the length (right)
    dim_v(ax, P.POCKET_Y0[0], P.POCKET_Y1[0], W + 4.5, f"{P.POCKET_LENGTH:.0f}  pocket length (PLACEHOLDER)", ext=W)
    dim_v(ax, P.POCKET_Y0[1], P.POCKET_Y1[1], W + 4.5, f"{P.POCKET_LENGTH:.0f}  pocket length (PLACEHOLDER)", ext=W)
    dim_v(ax, 0, P.POCKET_Y0[0], W + 11.0, f"{P.END_WALL:.1f}", ext=W, fs=6.4, left=False)
    dim_v(ax, P.POCKET_Y1[0], P.POCKET_Y0[1], W + 11.0, f"{P.MID_LAND:.1f}  land", ext=W, fs=6.4, left=False)
    dim_v(ax, P.POCKET_Y1[1], L, W + 11.0, f"{P.END_WALL:.1f}", ext=W, fs=6.4, left=False)
    dim_v(ax, 0, L, W + 20.5, f"{L:.1f}  insert length", fs=6.8, bold=True)

    # widths across (bottom)
    yb, yb2 = -6.0, -11.8
    dim_h(ax, 0, P.X_LIP_END, yb, f"{P.LIP_WIDTH:.1f}", ext=0, fs=6.0, above=False)
    dim_h(ax, P.X_LIP_END, P.X_LAND_LEFT, yb2, f"{P.CHANNEL_WIDTH:.1f}  channel", ext=0, fs=6.6, above=False)
    dim_h(ax, P.X_LAND_LEFT, P.X_POCKET_L, yb, f"{P.LAND_CHANNEL_POCKET:.1f}", ext=0, fs=6.0, above=False)
    dim_h(ax, P.X_POCKET_L, P.X_POCKET_R, yb2, f"{P.POCKET_WIDTH:.1f}  pocket width (PLACEHOLDER)", ext=0, fs=6.6,
          color=PLACE)
    dim_h(ax, P.X_POCKET_R, W, yb, f"{P.WALL_RIGHT:.1f}", ext=0, fs=6.0, above=False)
    ax.text(W / 2 - 6.0, yb2 - 5.8,
            f"lip {P.LIP_WIDTH}  +  channel {P.CHANNEL_WIDTH}  +  land {P.LAND_CHANNEL_POCKET}  +  pocket {P.POCKET_WIDTH}"
            f"  +  wall {P.WALL_RIGHT}  =  {W}",
            ha="center", va="top", fontsize=6.6, color=DIM)

    # leaders - left column
    leader(ax, (0.9, 0.9), (-7.0, 8.0), f"outer corner R{R:.0f}\n(in plan)", ha="right", fs=6.6)
    leader(ax, (P.X_LIP_END, 30.0), (-7.0, 25.0),
           f"low lip on the left edge:\n{P.LIP_WIDTH} wide, top at z {P.INSERT_HEIGHT - P.CHANNEL_DEPTH + P.LIP_RETAIN:.1f}\n"
           f"({P.LIP_RETAIN} above the channel floor).\nCable lifts out to the left.", ha="right", fs=6.5)
    leader(ax, (6.1, 12.5), (-7.0, 47.0),
           "open-top cable channel:\ncable drops in from above;\nno tunnel, never a closed hole", ha="right", fs=6.5)
    leader(ax, (6.1, L - P.CHANNEL_RAMP_LEN / 2), (-7.0, 92.0),
           f"rounded ramp, {P.CHANNEL_RAMP_LEN:.0f} long,\nat both ends of the channel", ha="right", fs=6.5)
    # leaders - right column
    leader(ax, (P.POCKET_CX + 0.5 * P.NOTCH_WIDTH, P.NOTCH_CY[0]), (54.0, 52.0),
           f"finger notch at the inner end of each pocket:\n{P.NOTCH_WIDTH:.0f} wide, reaches {P.NOTCH_LAND_DEPTH:.0f} into the land and\n"
           f"{P.NOTCH_OVERLAP:.0f} back into the pocket, full depth.\n"
           f"{(P.NOTCH_CY[1] - P.NOTCH_CY[0]) - 2 * P._NOTCH_HALF:.1f} solid web stays between the two notches.", fs=6.5)
    leader(ax, (P.X_POCKET_R - 2.0, 0.5 * (P.POCKET_Y0[0] + P.POCKET_Y1[0]) + 9.0), (54.0, 34.0),
           f"POCKET (PLACEHOLDER, not measured yet):\n{P.POCKET_LENGTH:.0f} x {P.POCKET_WIDTH:.0f} x {P.POCKET_DEPTH:.0f} deep, corner R{P.POCKET_CORNER_R:.0f}.\n"
           f"Dashed line = pocket floor (rounded\nR{P.POCKET_FLOOR_FILLET:g} where the wall meets the floor).", fs=6.6, color=PLACE)
    leader(ax, (P.X_POCKET_R, 0.5 * (P.POCKET_Y0[1] + P.POCKET_Y1[1]) + 6.0), (54.0, 78.0),
           f"{P.POCKET_CHAMFER} chamfer all round the pocket top edge\n(no sharp corner to scratch the shells)", fs=6.5)
    leader(ax, (P.X_POCKET_L + P.POCKET_CORNER_R * 0.3, P.POCKET_Y0[1] + P.POCKET_CORNER_R * 0.3), (54.0, 20.5),
           f"pocket corner R{P.POCKET_CORNER_R:.0f}\n(PLACEHOLDER)", fs=6.5, color=PLACE)
    leader(ax, (P.X_POCKET_R + P.WALL_RIGHT * 0.5, 86.0), (54.0, 96.0),
           f"insert sits on the RIGHT side of the\nrecess, {P.CLEARANCE_PER_SIDE} mm from the rim\nall round, so it lifts out easily.", fs=6.5)

    # placeholder banner (bottom left, free space)
    ax.text(-9.5, -25.5,
            "PLACEHOLDER: pocket length, width, depth and corner radius are NOT measured from Will's IEMs yet.\n"
            "Print fit_test.stl first and use the opening that fits, then change the numbers in iem_case.py.",
            ha="left", va="bottom", fontsize=7.0, color=PLACE, fontweight="bold",
            bbox=dict(fc="#fdecea", ec=PLACE, lw=0.9, boxstyle="round,pad=0.45"))

    # ================= PANEL B: placement in the case =================
    axb = fig.add_subplot(gs[1, 0])
    axb.set_facecolor("white")
    draw_insert_plan(axb, ghost_case=True, tiny=True)
    axb.set_aspect("equal")
    axb.set_xlim(-53, 45)
    axb.set_ylim(-6, 124)
    axb.axis("off")
    titled(axb, "B.  PLACEMENT IN THE CASE - TOP VIEW",
           "hinge at the top; insert on the right side, running lengthwise")
    axb.text(39.25, 104.5, f"recess {P.CASE_RECESS_WIDTH:.0f} wide x {P.CASE_RECESS_LENGTH:.0f} long (measured approx.)",
             fontsize=6.0, color=CASE, ha="right", va="bottom")
    axb.annotate("", xy=(-46.75, 103.4), xytext=(39.25, 103.4),
                 arrowprops=dict(arrowstyle="<|-|>", color=CASE, lw=0.7, mutation_scale=6))
    axb.annotate("", xy=(-4.2, 114.0), xytext=(39.25, 114.0),
                 arrowprops=dict(arrowstyle="->", color=CASE, lw=0.9))
    axb.text(-6.0, 114.0, "HINGE END", fontsize=6.6, color=CASE, ha="right", va="center", fontweight="bold")
    axb.annotate("", xy=(-42.0, 16.0), xytext=(-17.0, 16.0),
                 arrowprops=dict(arrowstyle="->", color=DIM, lw=0.7, ls=(0, (3, 2))))
    axb.text(-18.0, 18.5, f"gap {P.CLEARANCE_PER_SIDE} mm to the rim\n(each side)", fontsize=6.2, color=DIM, ha="left", va="bottom")

    # ================= PANEL C: fit-test plate =================
    axc = fig.add_subplot(gs[1, 1])
    axc.set_facecolor("white")
    info = P.fit_test_info()
    pw, pl, th = info["plate"]
    rrect(axc, 0, 0, pw, pl, 6.0, fc=FILL, ec=INK, lw=1.3)
    for o in info["openings"]:
        a, b, rr = o["length"] / 2.0, o["width"] / 2.0, o["corner_r"]
        rrect(axc, o["cx"] - a, o["cy"] - b, 2 * a, 2 * b, rr, fc="white", ec=INK, lw=1.1)
        col = PLACE if o["label"] == 2 else INK
        axc.text(o["cx"], o["cy"] + 1.0, f"{o['label']}", ha="center", va="center", fontsize=11,
                 fontweight="bold", color=col)
        axc.text(o["cx"], o["cy"] - 4.8, f"{o['length']:.0f} x {o['width']:.0f}  R{o['corner_r']:.0f}",
                 ha="center", va="center", fontsize=6.8, color=col)
    for hx, hy in info["label_holes"]:
        axc.add_patch(plt.Circle((hx, hy), P.FIT_LABEL_HOLE_D / 2.0, fc="white", ec=INK, lw=0.8))
    axc.set_aspect("equal")
    axc.set_xlim(-4, pw + 4)
    axc.set_ylim(-22, pl + 22)
    axc.axis("off")
    titled(axc, "C.  FIT-TEST PLATE  (fit_test.stl, print first)",
           f"{pw:.0f} x {pl:.0f} x {th:.0f} thick plate, through-openings, counts of small holes = size 1 to 4")
    axc.text(-2.0, pl + 6.0,
             f"Opening 2 ({P.FIT_SIZES[1][1]:.0f} x {P.FIT_SIZES[1][2]:.0f} R{P.FIT_SIZES[1][3]:.0f}, red) is the size used in the insert.\n"
             "Drop each monitor in (cable still plugged in). Use the smallest opening that the\n"
             "monitor drops into and lifts out of easily.",
             fontsize=6.3, color=DIM, va="bottom", linespacing=1.45)
    axc.text(-2.0, -3.0, "Then put that size into iem_case.py, run it again and slice the new iem_insert.stl.",
             fontsize=6.3, color=INK, va="top")

    fig.text(0.03, 0.010, "iem-case / iem_case.py    -    units: millimetres    -    generated by make_drawings.py",
             fontsize=6.3, color=CASE)
    out = os.path.join(HERE, "drawing_top_view.png")
    fig.savefig(out, dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote", out, round(os.path.getsize(out) / 1024, 1), "kB")


# ---------------------------------------------------------------------------
# section drawing
# ---------------------------------------------------------------------------

def cross_section_polygon(y_cut=22.5):
    ys = np.linspace(0.0, P.INSERT_WIDTH, 4000)
    z = P.top_height(ys, np.full_like(ys, y_cut))
    return np.array(list(ys) + [P.INSERT_WIDTH, 0.0]), np.array(list(z) + [0.0, 0.0])


def length_section_polygon(x_cut=None):
    if x_cut is None:
        x_cut = P.POCKET_CX
    ys = np.linspace(0.0, P.INSERT_LENGTH, 6000)
    z = P.top_height(np.full_like(ys, x_cut), ys)
    return np.array(list(ys) + [P.INSERT_LENGTH, 0.0]), np.array(list(z) + [0.0, 0.0])


def section_view():
    W, L = P.INSERT_WIDTH, P.INSERT_LENGTH
    H = P.INSERT_HEIGHT
    zf = H - P.POCKET_DEPTH
    zc = H - P.CHANNEL_DEPTH
    zlip = zc + P.LIP_RETAIN

    fig = plt.figure(figsize=(8.6, 9.0), dpi=DPI)
    fig.patch.set_facecolor("white")
    gs = fig.add_gridspec(2, 1, height_ratios=[1.0, 1.05], left=0.05, right=0.98, top=0.92, bottom=0.045, hspace=0.14)

    # ---------------- Section A-A (across the width) ----------------
    ax = fig.add_subplot(gs[0])
    ax.set_facecolor("white")
    xs, zs = cross_section_polygon()
    ax.add_patch(Polygon(np.column_stack([xs, zs]), closed=True, fc="#cfd8e2", ec=INK, lw=1.5, zorder=3))
    xr = W + P.CLEARANCE_PER_SIDE
    ax.plot([-12, xr + 3.0], [0, 0], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax.add_patch(Polygon([[xr, 0], [xr + 3.0, 0], [xr + 3.0, P.CASE_DEPTH], [xr, P.CASE_DEPTH]], closed=True,
                         fc="#eceff2", ec=CASE, lw=1.0, ls=(0, (5, 3)), zorder=1))
    ax.plot([-12, -3.0], [P.CASE_DEPTH, P.CASE_DEPTH], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax.plot([W + 1.0, xr + 9.0], [P.CASE_DEPTH, P.CASE_DEPTH], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax.text(-12.0, P.CASE_DEPTH + 0.7, "lid, z = 30 (ghost)", fontsize=6.3, color=CASE, va="bottom")
    ax.text(-12.0, 0.9, "recess floor, z = 0 = print bed", fontsize=6.5, color=CASE, va="bottom")
    ax.text(-11.8, 19.0, "open\nside\n(ghost)", fontsize=6.0, color=CASE, va="center", ha="left", linespacing=1.35)

    # vertical dimensions
    dim_v(ax, 0, H, -2.6, f"{H:.0f}  total height", fs=7.2, bold=True)
    dim_v(ax, zf, H, W + 4.4, f"{P.POCKET_DEPTH:.0f}  pocket depth", fs=6.8, left=False)
    dim_v(ax, 0, zf, W + 4.4, f"{zf:.0f}  floor", fs=6.6, left=False)
    dim_v(ax, H, P.CASE_DEPTH, xr + 13.0, f"{P.LID_CLEARANCE:.0f}  lid clearance", fs=6.6, left=False)
    dim_v(ax, 0, P.CASE_DEPTH, xr + 20.5, f"{P.CASE_DEPTH:.0f}  case depth", fs=6.6, left=False)
    # horizontal dimensions above the part
    yd1, yd2 = H + 3.6, H + 9.4
    for xv, top in ((0.0, zlip), (P.X_LIP_END, zlip), (P.X_LAND_LEFT, H), (P.X_POCKET_L, H), (P.X_POCKET_R, H), (W, H)):
        ax.plot([xv, xv], [top + 0.3, yd2 + 1.0], color=DIM, lw=0.45, ls=(0, (3, 2)), zorder=4)
    dim_h(ax, 0, P.X_LIP_END, yd1, f"{P.LIP_WIDTH:.1f}", fs=6.0)
    dim_h(ax, P.X_LIP_END, P.X_LAND_LEFT, yd2, f"{P.CHANNEL_WIDTH:.1f}  channel", fs=6.8, bold=True)
    dim_h(ax, P.X_LAND_LEFT, P.X_POCKET_L, yd1, f"{P.LAND_CHANNEL_POCKET:.1f}", fs=6.0)
    dim_h(ax, P.X_POCKET_L, P.X_POCKET_R, yd2, f"{P.POCKET_WIDTH:.1f}  pocket (PLACEHOLDER)", fs=6.8, bold=True, color=PLACE)
    dim_h(ax, P.X_POCKET_R, W, yd1, f"{P.WALL_RIGHT:.1f}", fs=6.0)
    # leaders
    leader(ax, (P.X_LIP_END + 2.6, zc + 0.9), (P.X_POCKET_L - 0.5, zc - 5.6),
           f"channel: {P.CHANNEL_WIDTH:.0f} wide, {P.CHANNEL_DEPTH:.0f} below the top,\n"
           f"bottom radius R{P.CHANNEL_BOTTOM_R:.1f}, sides sloped {P.CHANNEL_SLOPE_W}\n(no support needed).\n"
           f"low lip: {P.LIP_WIDTH} wide, {P.LIP_RETAIN} above the floor (z {zlip:.1f}).", fs=6.3)
    leader(ax, (P.X_POCKET_L + 0.5, H - 0.25), (P.X_POCKET_L + 9.0, H + 17.5),
           f"{P.POCKET_CHAMFER} chamfer on the pocket top edge", fs=6.4)
    leader(ax, (P.X_POCKET_L + P.POCKET_FLOOR_FILLET * 0.35, zf + 1.4), (P.X_POCKET_R - 12.0, zf - 5.2),
           f"R{P.POCKET_FLOOR_FILLET:g} rounded floor corner,\nflat floor at z {zf:.0f}", fs=6.3, ha="left")
    leader(ax, (P.X_POCKET_R + P.WALL_RIGHT * 0.5, 2.5), (xr + 7.0, -6.0),
           "flat bottom on the bed", fs=6.3)
    ax.set_aspect("equal")
    ax.set_xlim(-14, 76)
    ax.set_ylim(-9, 48)
    ax.axis("off")
    titled(ax, "SECTION A-A  -  across the insert at y = 22.5 (middle of pocket 1)",
           "shows the cable channel, pocket depth, floor thickness and lid clearance. All dimensions in mm.")

    # ---------------- Section B-B (along the length) ----------------
    ax2 = fig.add_subplot(gs[1])
    ax2.set_facecolor("white")
    ys, zs = length_section_polygon()
    ax2.add_patch(Polygon(np.column_stack([ys, zs]), closed=True, fc="#cfd8e2", ec=INK, lw=1.5, zorder=3))
    ax2.plot([-6, L + 6], [0, 0], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax2.plot([-6, -1.5], [P.CASE_DEPTH, P.CASE_DEPTH], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax2.plot([L + 6.0, L + 11.0], [P.CASE_DEPTH, P.CASE_DEPTH], color=CASE, lw=1.0, ls=(0, (5, 3)), zorder=2)
    ax2.text(-6.0, P.CASE_DEPTH + 0.9, "lid / top of rim at z = 30 (ghost)", fontsize=6.5, color=CASE, va="bottom")
    ax2.text(-5.5, 0.9, "recess floor, z = 0", fontsize=6.5, color=CASE, va="bottom")
    # channel floor ghost
    yg = np.linspace(0, L, 500)
    zg = P.top_height(np.full_like(yg, P.X_LIP_END + 0.5 * P.CHANNEL_WIDTH), yg)
    ax2.plot(yg, zg, color="#2e7d32", lw=1.1, ls=(0, (1.5, 2.5)), zorder=4)
    ax2.text(52.0, zc + 0.8, f"dot line: channel floor profile (ramps {P.CHANNEL_RAMP_LEN:.0f} long at both ends; the channel is "
                             f"not in this cut)", fontsize=6.3, color="#2e7d32", ha="center", va="bottom",
             bbox=dict(fc="white", ec="none", pad=0.5, alpha=0.85))

    # dimensions above
    yd1, yd2, yd3 = H + 3.4, H + 8.4, H + 13.6
    for yv in (0.0, P.POCKET_Y0[0], P.POCKET_Y1[0], P.POCKET_Y0[1], P.POCKET_Y1[1], L):
        ax2.plot([yv, yv], [H + 0.3, yd3 + 1.0], color=DIM, lw=0.45, ls=(0, (3, 2)), zorder=4)
    dim_h(ax2, 0, P.POCKET_Y0[0], yd1, f"{P.END_WALL:.1f}", fs=6.0)
    dim_h(ax2, P.POCKET_Y1[0], P.POCKET_Y0[1], yd1, f"{P.MID_LAND:.1f}  land", fs=6.4)
    dim_h(ax2, P.POCKET_Y1[1], L, yd1, f"{P.END_WALL:.1f}", fs=6.0)
    dim_h(ax2, P.POCKET_Y0[0], P.POCKET_Y1[0], yd2, f"{P.POCKET_LENGTH:.0f}  pocket length  (PLACEHOLDER)", fs=6.8, bold=True, color=PLACE)
    dim_h(ax2, P.POCKET_Y0[1], P.POCKET_Y1[1], yd2, f"{P.POCKET_LENGTH:.0f}  pocket length  (PLACEHOLDER)", fs=6.8, bold=True, color=PLACE)
    dim_h(ax2, 0, L, yd3, f"{L:.1f}  overall length  (= recess length {P.CASE_RECESS_LENGTH:.0f} - 2 x {P.CLEARANCE_PER_SIDE})", fs=7.2, bold=True)
    # vertical dimensions
    dim_v(ax2, 0, zf, -3.2, f"{zf:.0f}  floor", fs=6.6)
    dim_v(ax2, zf, H, -3.2, f"{P.POCKET_DEPTH:.0f}  pocket depth", fs=6.6)
    dim_v(ax2, 0, H, -11.0, f"{H:.0f}", fs=7.2, bold=True)
    dim_v(ax2, H, P.CASE_DEPTH, L + 3.5, f"{P.LID_CLEARANCE:.0f}  lid clearance", fs=6.4, left=False)
    dim_v(ax2, 0, P.CASE_DEPTH, L + 11.0, f"{P.CASE_DEPTH:.0f}  case depth", fs=6.4, left=False)

    # labels inside the cut
    ax2.text(0.5 * (P.POCKET_Y0[0] + P.NOTCH_CY[0] - P._NOTCH_HALF) - 2.0, zf + 2.2,
             "pocket 1\nfloor at z " + f"{zf:.0f}", ha="center", va="bottom", fontsize=6.8, color=INK, linespacing=1.3)
    ax2.text(0.5 * (P.NOTCH_CY[1] + P._NOTCH_HALF + P.POCKET_Y1[1]) + 2.0, zf + 2.2,
             "pocket 2\n(mirror of pocket 1)\nfloor at z " + f"{zf:.0f}", ha="center", va="bottom", fontsize=6.8, color=INK, linespacing=1.3)
    leader(ax2, (P.NOTCH_CY[0] + 0.6, zf + 1.0), (P.NOTCH_CY[0] + 16.0, H + 1.2),
           f"finger notch: {P.NOTCH_LAND_DEPTH:.0f} into the land,\n{P.NOTCH_OVERLAP} back into the pocket, same depth as the pocket",
           fs=6.0, color=INK)
    ax2.set_aspect("equal")
    ax2.set_xlim(-16, 130)
    ax2.set_ylim(-9, 50)
    ax2.axis("off")
    titled(ax2, "SECTION B-B  -  lengthwise at x = 24.3 (through both pockets), looking from the cable side",
           "pocket 2 and its finger notch are the MIRROR IMAGE of pocket 1 (mirrored about the centre line of the insert).")

    fig.text(0.05, 0.010, "iem-case / iem_case.py    -    units: millimetres    -    pocket sizes are PLACEHOLDERS    -    generated by make_drawings.py",
             fontsize=6.3, color=CASE)
    out = os.path.join(HERE, "drawing_section.png")
    fig.savefig(out, dpi=DPI, facecolor="white")
    plt.close(fig)
    print("wrote", out, round(os.path.getsize(out) / 1024, 1), "kB")


if __name__ == "__main__":
    top_view()
    section_view()
