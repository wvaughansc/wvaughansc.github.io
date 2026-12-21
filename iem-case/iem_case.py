#!/usr/bin/env python3
"""
iem_case.py - removable insert for Will Vaughan's custom IEM case.

Plain Python + NumPy only (no CAD kernel). It writes a 3D-printable file next
to this script:

    iem_insert.stl   the insert (one piece, flat bottom, no supports)

How to change the model: edit the PARAMETERS block below, run

    python iem_case.py

and slice the new iem_insert.stl.

Design (Dec 21, reshaped to Will's caliper readings): 54.0 x 47.0 x 22.0 mm.
The case inside is 56 mm wide at the floor and 71 mm at the rim (the walls
lean inward from rim to floor). The floor corners are cut 7 mm: the flat floor
along an end wall is 42 mm. The insert sits on the FLOOR outline at the plain
end of the case and spans the full floor width, with 1.0 mm of play each side.
Pockets 34 x 23 mm, R10, through-holes (no floor); each pocket is 34 mm along
the case length and 23 mm across the case width. Finger notches: 14 mm wide,
6 mm into the pocket, 0.5 mm into the land, 2.0 mm web between them.
The fit-test plate is NOT rebuilt here any more; the published fit-test gauge
(iem-case/files/fit_test_gauge.stl) stays as it is.

Coordinates (insert, local): x = along the case length (0 = edge with the
cable channel, x = INSERT_WIDTH = edge at the case end wall), y = across the
case width (hinge side to clasp side, INSERT_LENGTH = 54.0 mm), z = up from
the print bed (z = 0 = flat bottom = recess floor).

Placement in the case: the case opens flat like a book. The hinge is the spine
(case x = 0) and the clasp is on the opposite side (case x = CASE_WIDTH_FLOOR
at the floor). The insert sits at ONE END of the recess (the plain end,
case y = 0) on the floor and spans the full floor width, from the hinge side
to the clasp side. Its pockets face that end wall and the cable channel faces
the open part of the case. See local_to_case().
"""

import os
import struct

import numpy as np

# ============================================================================
# PARAMETERS - change only this block. All values are millimetres.
# ============================================================================

# ---- Case (caliper readings from Will, Dec 21) ------------------------------
# The case inside is a rectangle at the floor. The walls lean inward from the
# rim to the floor, so the floor is narrower than the opening: 56 mm at the
# floor and 71 mm at the rim (hinge side to clasp side). The floor corners are
# cut: the flat floor along an end wall is 42 mm.
CASE_WIDTH_RIM = 71.0        # measured: inside, hinge side to clasp side, at the rim
CASE_WIDTH_FLOOR = 56.0      # measured: inside, hinge side to clasp side, at the floor
CASE_FLOOR_FLAT_END = 42.0   # measured: flat floor along one end wall, between the corner cuts
CASE_FLOOR_CORNER_R = 0.5 * (CASE_WIDTH_FLOOR - CASE_FLOOR_FLAT_END)   # = 7.0, derived
CASE_WALL_LEAN = 0.5 * (CASE_WIDTH_RIM - CASE_WIDTH_FLOOR)             # = 7.5 per side, rim to floor, derived
CASE_RECESS_LENGTH = 110.0   # NOT measured: the photo looks 110..115 at the rim. Drawings only.
CASE_DEPTH = 24.0            # measured ~24 to the floor near the edges (curved floor)
CASE_FLOOR_RISE = 6.0        # EXAMPLE only: how far the curved floor rises in the
                             # middle. Not measured. Pockets are through-holes so
                             # the real floor curve can poke up into them.
CASE_USE_END = "plain end (no rib) - Will's choice"

# ---- Fit of the insert in the recess ---------------------------------------
# The insert sits at the PLAIN END of the recess on the case FLOOR (the floor
# is the narrowest part, because the walls lean outward above it) and spans
# the full floor width, from the hinge side to the clasp side.
# INSERT_LENGTH (derived below) runs across the case; INSERT_WIDTH runs along
# the case length (from the end wall toward the open part of the case).
CLEARANCE_PER_SIDE = 1.0     # play each side vs the 56 floor width (56 - 54 = 2)
INSERT_WIDTH = 47.0          # along the case length; sits at ONE END of the recess
INSERT_CORNER_R = 6.0        # outer corner radius (= floor corner 7.0 - 1.0 play)
INSERT_HEIGHT = 22.0         # top of the insert above the recess floor (under rim)
LID_CLEARANCE = 2.0          # gap from the top of the insert to the lid (24 - 22)

# ---- IEM pockets (outline approved as-is; now THROUGH-holes, no floor) ------
# The pocket outline and finger notches stay as printed before (they fit).
# The pockets go all the way through the insert so the curved case floor can
# poke up into them. No pocket floor.
# The pocket outline is 34 x 23 mm, R10. In this fit the 34 mm side runs ALONG
# the case length and the 23 mm side runs ACROSS the case width.
POCKET_THROUGH = True        # True = open at the bottom (no floor)
POCKET_X = 34.0              # pocket size along the case length (local x)
POCKET_Y = 23.0              # pocket size across the case width (local y)
POCKET_DEPTH = 22.0          # = INSERT_HEIGHT: goes all the way through
POCKET_CORNER_R = 10.0       # unchanged - approved as-is
POCKET_CHAMFER = 0.8         # 45 deg chamfer on the pocket top edge
POCKET_FLOOR_FILLET = 0.0    # no floor corner: the pocket is a through-hole

# ---- Finger notch at the inner end of each pocket --------------------------
NOTCH_WIDTH = 14.0           # cutout width (centred on the pocket)
NOTCH_LAND_DEPTH = 0.5       # into the land (0.5 keeps a 2.0 mm web in the 3.0 land)
NOTCH_OVERLAP = 6.0          # how far it reaches back into the pocket
NOTCH_CORNER_R = 5.0         # rounded end of the cutout

# ---- Layout across the case (y, hinge side to clasp side) ------------------
END_WALL = 2.5               # solid wall at each end of the insert
# The land between the two pockets is calculated, see derived values below.

# ---- Cable channel (open on top, open to the left) --------------------------
CHANNEL_WIDTH = 8.0          # 3 mm braided cable plus slack (8..10)
CHANNEL_DEPTH = 7.0          # (6..8)
CHANNEL_BOTTOM_R = 1.5       # rounded channel bottom corners
CHANNEL_SLOPE_W = 0.75       # sloped channel side walls (print with no support)
LIP_WIDTH = 1.5              # low wall on the left edge of the channel
LIP_RETAIN = 3.5             # lip stands this far above the channel floor
CHANNEL_RAMP_LEN = 10.0      # rounded ramps at both ends of the channel
LAND_CHANNEL_POCKET = 1.5    # top land between the channel and the pockets
WALL_RIGHT = 2.0             # outer wall to the right of the pockets

# ---- Mesh resolution (bigger = smoother and bigger STL file) ----------------
ARC_GRID = 0.4               # grid in the pocket corner zones
COARSE_GRID = 2.0            # grid where the surface is flat
RAMP_STEPS = 8               # steps over each channel ramp

# ============================================================================
# Derived values - do not edit
# ============================================================================

INSERT_LENGTH = CASE_WIDTH_FLOOR - 2.0 * CLEARANCE_PER_SIDE   # spans the FLOOR width
MID_LAND = INSERT_LENGTH - 2.0 * END_WALL - 2.0 * POCKET_Y
CASE_FLOOR_LENGTH = CASE_RECESS_LENGTH - 2.0 * CASE_WALL_LEAN   # floor length, from the rim estimate

# Placement in the case: the case opens flat like a book. The hinge runs
# along one long side (case x = 0, the spine) and the clasp along the other
# long side (case x = CASE_WIDTH_FLOOR at the floor). The insert sits at ONE
# END of the recess (the plain end, case y = 0) on the floor and spans the full
# floor width, from the hinge side to the clasp side. Insert local y runs along
# case x; local x runs along case y, with the pocket outer wall (local
# x = INSERT_WIDTH) next to the end wall and the cable channel (local x = 0)
# facing the open part of the case.
INSERT_END = "plain end of the recess (y = 0), across the full floor width from the hinge side to the clasp side"


def local_to_case(x, y):
    """Insert local plan point (x, y) -> case plan point (case_x, case_y).

    case_x = across the case width (0 = hinge side, CASE_WIDTH_FLOOR = clasp side),
    case_y = along the case length (0 = floor end wall, toward the open part).
    """
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    return CLEARANCE_PER_SIDE + y, CLEARANCE_PER_SIDE + INSERT_WIDTH - x


X_LIP_END = LIP_WIDTH
X_LAND_LEFT = LIP_WIDTH + CHANNEL_WIDTH
X_POCKET_L = LIP_WIDTH + CHANNEL_WIDTH + LAND_CHANNEL_POCKET
X_POCKET_R = X_POCKET_L + POCKET_X
POCKET_CX = 0.5 * (X_POCKET_L + X_POCKET_R)

POCKET_Y0 = (END_WALL, END_WALL + POCKET_Y + MID_LAND)
POCKET_Y1 = (END_WALL + POCKET_Y, END_WALL + POCKET_Y + MID_LAND + POCKET_Y)

_NOTCH_HALF = 0.5 * (NOTCH_OVERLAP + NOTCH_LAND_DEPTH)
_NOTCH_R = min(NOTCH_CORNER_R, _NOTCH_HALF, 0.5 * NOTCH_WIDTH)
NOTCH_CY = (POCKET_Y1[0] - NOTCH_OVERLAP + _NOTCH_HALF,
            POCKET_Y0[1] + NOTCH_OVERLAP - _NOTCH_HALF)

# Rounded rectangles carved out of the top: (cx, cy, half_x, half_y, corner_r)
CARVES = []
for _y0, _y1 in zip(POCKET_Y0, POCKET_Y1):
    CARVES.append((POCKET_CX, 0.5 * (_y0 + _y1), 0.5 * POCKET_X, 0.5 * POCKET_Y, POCKET_CORNER_R))
for _cy in NOTCH_CY:
    CARVES.append((POCKET_CX, _cy, 0.5 * NOTCH_WIDTH, _NOTCH_HALF, _NOTCH_R))

# Channel profile across x: (x, depth below the top surface)
_LIP_DEPTH = INSERT_HEIGHT - (INSERT_HEIGHT - CHANNEL_DEPTH + LIP_RETAIN)
_CH_X = [0.0, X_LIP_END, X_LIP_END + CHANNEL_SLOPE_W]
_CH_D = [_LIP_DEPTH, _LIP_DEPTH, CHANNEL_DEPTH - CHANNEL_BOTTOM_R]
_xb = X_LIP_END + CHANNEL_SLOPE_W                      # bottom of the left slope
_xc = _xb + CHANNEL_BOTTOM_R                           # end of the left arc
for _a in (30.0, 60.0):
    _t = np.radians(_a)
    _CH_X.append(_xc - CHANNEL_BOTTOM_R * np.cos(_t))
    _CH_D.append(CHANNEL_DEPTH - CHANNEL_BOTTOM_R + CHANNEL_BOTTOM_R * np.sin(_t))
_CH_X.append(_xc)
_CH_D.append(CHANNEL_DEPTH)
_xd = X_LAND_LEFT - CHANNEL_SLOPE_W - CHANNEL_BOTTOM_R  # start of the right arc
_CH_X.append(_xd)
_CH_D.append(CHANNEL_DEPTH)
for _a in (60.0, 30.0):
    _t = np.radians(_a)
    _CH_X.append(_xd + CHANNEL_BOTTOM_R * np.cos(_t))
    _CH_D.append(CHANNEL_DEPTH - CHANNEL_BOTTOM_R + CHANNEL_BOTTOM_R * np.sin(_t))
_CH_X += [X_LAND_LEFT - CHANNEL_SLOPE_W, X_LAND_LEFT]
_CH_D += [CHANNEL_DEPTH - CHANNEL_BOTTOM_R, 0.0]
CHANNEL_PROFILE_X = np.array(_CH_X)
CHANNEL_PROFILE_D = np.array(_CH_D)
_RAMP_FRAC = LIP_RETAIN / CHANNEL_DEPTH


def _check_parameters():
    msg = []
    tot = LIP_WIDTH + CHANNEL_WIDTH + LAND_CHANNEL_POCKET + POCKET_X + WALL_RIGHT
    if abs(tot - INSERT_WIDTH) > 1e-6:
        msg.append(f"width parts add up to {tot:.2f}, not INSERT_WIDTH {INSERT_WIDTH:.2f}")
    if abs(2.0 * END_WALL + 2.0 * POCKET_Y + MID_LAND - INSERT_LENGTH) > 1e-6:
        msg.append("length parts do not add up to INSERT_LENGTH")
    if MID_LAND < 3.0:
        msg.append(f"middle land {MID_LAND:.2f} mm is too thin")
    if (NOTCH_CY[1] - NOTCH_CY[0]) - 2.0 * _NOTCH_HALF < 2.0:
        msg.append("the two finger notches nearly touch")
    if not (18.0 <= INSERT_HEIGHT <= CASE_DEPTH - LID_CLEARANCE + 1e-9):
        msg.append("INSERT_HEIGHT must stay in 18 mm .. case depth - lid clearance")
    if INSERT_HEIGHT + LID_CLEARANCE > CASE_DEPTH + 1e-9:
        msg.append("insert + lid clearance is higher than the case depth")
    if LID_CLEARANCE < 2.0:
        msg.append("LID_CLEARANCE below 2 mm is risky")
    if INSERT_LENGTH + 2.0 * CLEARANCE_PER_SIDE > CASE_WIDTH_FLOOR + 1e-9:
        msg.append("insert length does not fit across the case floor width")
    if CASE_WIDTH_FLOOR > CASE_WIDTH_RIM + 1e-9:
        msg.append("CASE_WIDTH_FLOOR must not be larger than CASE_WIDTH_RIM")
    if abs(CASE_WIDTH_RIM - CASE_WIDTH_FLOOR - 2.0 * CASE_WALL_LEAN) > 1e-6:
        msg.append("CASE_WALL_LEAN does not match the rim and floor widths")
    if INSERT_WIDTH + CLEARANCE_PER_SIDE > CASE_FLOOR_LENGTH + 1e-9:
        msg.append("insert width does not fit on the case floor length")
    if CASE_FLOOR_LENGTH - INSERT_WIDTH - CLEARANCE_PER_SIDE < 25.0:
        msg.append("less than 25 mm left on the floor for the coiled cable")
    if INSERT_LENGTH <= 3.0 * INSERT_CORNER_R:
        msg.append("insert length is too small")
    if INSERT_CORNER_R + CLEARANCE_PER_SIDE > CASE_FLOOR_CORNER_R + 1e-9:
        msg.append("insert outer corner radius is larger than the floor corner allows")
    if INSERT_LENGTH - 2.0 * INSERT_CORNER_R > CASE_FLOOR_FLAT_END + 1e-9:
        msg.append("insert end face is wider than the flat floor at the end wall")
    if INSERT_CORNER_R > INSERT_WIDTH / 2 or INSERT_CORNER_R > INSERT_LENGTH / 2:
        msg.append("INSERT_CORNER_R too large")
    if not POCKET_THROUGH:
        msg.append("this script builds the approved through-hole insert only (POCKET_THROUGH = True)")
    if POCKET_THROUGH:
        if abs(POCKET_DEPTH - INSERT_HEIGHT) > 1e-6:
            msg.append("POCKET_DEPTH must equal INSERT_HEIGHT for through-holes")
        if POCKET_FLOOR_FILLET > 1e-6:
            msg.append("POCKET_FLOOR_FILLET must be 0 for through-holes")
    if POCKET_CORNER_R > min(POCKET_X, POCKET_Y) / 2:
        msg.append("POCKET_CORNER_R too large for the pocket")
    if POCKET_CHAMFER <= 0 or POCKET_CHAMFER > 2.0:
        msg.append("POCKET_CHAMFER must be in (0, 2] mm")
    if 2.0 * CHANNEL_BOTTOM_R + 2.0 * CHANNEL_SLOPE_W >= CHANNEL_WIDTH:
        msg.append("channel bottom radius and slopes do not fit the channel width")
    if CHANNEL_DEPTH >= INSERT_HEIGHT - 2.0 or CHANNEL_DEPTH < 2.0:
        msg.append("CHANNEL_DEPTH out of range")
    if LIP_RETAIN <= 0.5 or LIP_RETAIN > CHANNEL_DEPTH:
        msg.append("LIP_RETAIN must be in (0.5, CHANNEL_DEPTH] mm")
    if CHANNEL_RAMP_LEN <= 0 or CHANNEL_RAMP_LEN > INSERT_LENGTH / 2 - 5.0:
        msg.append("CHANNEL_RAMP_LEN out of range")
    if ARC_GRID > 1.0 or ARC_GRID <= 0.05:
        msg.append("ARC_GRID must be in (0.05, 1.0] mm")
    if msg:
        raise ValueError("Bad parameters:\n  - " + "\n  - ".join(msg))


# ============================================================================
# Height functions
# ============================================================================

def inside_dist(x, y, cx, cy, a, b, r):
    """Distance from (x, y) to the edge of a rounded rectangle (>0 inside)."""
    qx = np.abs(x - cx) - (a - r)
    qy = np.abs(y - cy) - (b - r)
    return r - (np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0)) + np.minimum(np.maximum(qx, qy), 0.0))


def carve_depth(u):
    """Depth below the top for one rounded-rectangle cutout (u = inside distance).

    Chamfer for u in [-c, 0], vertical wall just inside u = 0, flat floor
    beyond (the pocket is a through-hole, so the floor is z = 0).
    """
    c, rf, d = POCKET_CHAMFER, POCKET_FLOOR_FILLET, POCKET_DEPTH
    u = np.where(np.abs(u) < 1e-4, 0.0, u)      # nodes snapped onto the edge = wall top
    inner = d - rf + np.sqrt(np.maximum(rf * rf - (rf - u) ** 2, 0.0))
    inner = np.where(u >= rf, d, inner)
    # u <= 0: 45 degree chamfer from 0 (at u = -c) to c (wall top, at u = 0)
    return np.where(u <= 0.0, np.clip(c + u, 0.0, c), inner)


def channel_depth(x, y):
    """Depth below the top of the cable channel (0 outside the channel band)."""
    prof = np.interp(x, CHANNEL_PROFILE_X, CHANNEL_PROFILE_D,
                     left=CHANNEL_PROFILE_D[0], right=0.0)
    prof = np.where(x > X_LAND_LEFT + 1e-9, 0.0, prof)
    t = np.clip(np.minimum(y, INSERT_LENGTH - y) / CHANNEL_RAMP_LEN, 0.0, 1.0)
    f = _RAMP_FRAC + (1.0 - _RAMP_FRAC) * (t * t * (3.0 - 2.0 * t))
    return prof * f


def top_height(x, y):
    """Height (z) of the top surface of the insert at plan position (x, y)."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    depth = channel_depth(x, y)
    for cx, cy, a, b, r in CARVES:
        depth = np.maximum(depth, carve_depth(inside_dist(x, y, cx, cy, a, b, r)))
    return INSERT_HEIGHT - depth


# ============================================================================
# Plan mesh: tensor grid with 4 exact corner blocks, then heightfield surfaces
# ============================================================================

def _stations(lo, hi, forced, dense, coarse):
    """Sorted 1D node positions: forced lines, dense intervals, coarse fill."""
    forced = [float(v) for v in forced if lo - 1e-9 <= v <= hi + 1e-9]
    pts = {round(lo, 4), round(hi, 4)}
    pts.update(round(v, 4) for v in forced)
    n = max(1, int(np.ceil((hi - lo) / coarse)))
    pts.update(round(lo + (hi - lo) * i / n, 4) for i in range(n + 1))
    for a, b, step in dense:
        a, b = max(a, lo), min(b, hi)
        if b - a < 1e-6:
            continue
        m = max(1, int(np.ceil((b - a) / step)))
        pts.update(round(a + (b - a) * i / m, 4) for i in range(m + 1))
    pts = sorted(pts)
    keep = []
    for v in pts:
        near_forced = any(abs(v - f) < 0.12 for f in forced)
        if keep and v - keep[-1] < 0.12 and not near_forced:
            continue
        keep.append(v)
    return np.array(keep)


def rounded_rect_plan(W, L, R, X, Y):
    """Plan mesh of a W x L rectangle with corner radius R.

    Returns (nodes (N,2), quads (M,4), (IB, IA, JB, JA)) where IB/IA/JB/JA are
    the grid indices of the corner-block interfaces. All quads are CCW.
    """
    IB = int(np.argmin(np.abs(X - R)))
    IA = int(np.argmin(np.abs(X - (W - R))))
    JB = int(np.argmin(np.abs(Y - R)))
    JA = int(np.argmin(np.abs(Y - (L - R))))
    for idx, val, arr in ((IB, R, X), (IA, W - R, X), (JB, R, Y), (JA, L - R, Y)):
        if abs(arr[idx] - val) > 1e-6:
            raise ValueError(f"grid has no node at {val}")
    nodes = []
    index = {}

    def nid(p):
        key = (round(float(p[0]), 5), round(float(p[1]), 5))
        if key not in index:
            index[key] = len(nodes)
            nodes.append((float(p[0]), float(p[1])))
        return index[key]

    grid = {}
    for i, x in enumerate(X):
        for j, y in enumerate(Y):
            grid[(i, j)] = nid((x, y))

    quads = []
    # corner blocks: a square grid mapped onto the quarter disc
    for ci in (0, 1):
        for cj in (0, 1):
            ii = list(range(0, IB + 1)) if ci == 0 else list(range(IA, len(X)))
            jj = list(range(0, JB + 1)) if cj == 0 else list(range(JA, len(Y)))
            ccx = R if ci == 0 else W - R
            ccy = R if cj == 0 else L - R
            sx = -1.0 if ci == 0 else 1.0
            sy = -1.0 if cj == 0 else 1.0
            block = {}
            for a, i in enumerate(ii):
                u = abs(X[i] - ccx) / R
                for b, j in enumerate(jj):
                    v = abs(Y[j] - ccy) / R
                    px = ccx + sx * R * u * np.sqrt(max(1.0 - v * v / 2.0, 0.0))
                    py = ccy + sy * R * v * np.sqrt(max(1.0 - u * u / 2.0, 0.0))
                    block[(a, b)] = nid((px, py))
                    grid[(i, j)] = block[(a, b)]
            for a in range(len(ii) - 1):
                for b in range(len(jj) - 1):
                    ids = [block[(a, b)], block[(a + 1, b)], block[(a + 1, b + 1)], block[(a, b + 1)]]
                    cx = np.mean([nodes[p][0] for p in ids])
                    cy = np.mean([nodes[p][1] for p in ids])
                    if inside_dist(cx, cy, W / 2.0, L / 2.0, W / 2.0, L / 2.0, R) > 0.0:
                        quads.append(ids)
    # rectilinear cells that are not inside a corner block
    for i in range(len(X) - 1):
        for j in range(len(Y) - 1):
            if (i < IB or i >= IA) and (j < JB or j >= JA):
                continue
            quads.append([grid[(i, j)], grid[(i + 1, j)], grid[(i + 1, j + 1)], grid[(i, j + 1)]])
    return np.array(nodes), np.array(quads, dtype=np.int64), (IB, IA, JB, JA)


def _snap_to_edges(nodes, quads, carves, reach, push_in=0.0, both_sides=False):
    """Snap grid nodes near a cutout edge onto the edge (exact rounded outline).

    Nodes within `reach` OUTSIDE the edge move onto the edge, and nodes up to
    `push_in` INSIDE the edge move onto a parallel line one step in, so the
    wall is a clean ruled strip between two rings that follow the outline. A
    node is put back when snapping would fold or squash one of its cells.
    """
    orig = nodes.copy()
    p = nodes.copy()
    for cx, cy, a, b, r in carves:
        for rnd in range(2 if push_in > 0 else 1):
            u = inside_dist(p[:, 0], p[:, 1], cx, cy, a, b, r)
            if rnd == 0:
                if both_sides:
                    sel = (u > -reach) & (u < reach) & (np.abs(u) > 1e-9)
                else:
                    sel = (u > -reach) & (u < -1e-9)
                target = 0.0
            else:
                sel = (u > 1e-6) & (u < push_in)
                target = push_in
            if not sel.any():
                continue
            x, y = p[sel, 0], p[sel, 1]
            qx = np.abs(x - cx) - (a - r)
            qy = np.abs(y - cy) - (b - r)
            sx = np.sign(x - cx)
            sy = np.sign(y - cy)
            h = np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0))
            gx = np.where(h > 0, -sx * np.maximum(qx, 0.0) / np.maximum(h, 1e-12), np.where(qx >= qy, -sx, 0.0))
            gy = np.where(h > 0, -sy * np.maximum(qy, 0.0) / np.maximum(h, 1e-12), np.where(qx >= qy, 0.0, -sy))
            step = target - u[sel]
            p[sel, 0] = x + step * gx
            p[sel, 1] = y + step * gy
    for _ in range(8):
        q = p[quads]
        area = 0.0
        for k in range(4):
            a_, b_ = q[:, k], q[:, (k + 1) % 4]
            area = area + a_[:, 0] * b_[:, 1] - b_[:, 0] * a_[:, 1]
        bad = np.unique(quads[area <= 0.0015])
        moved = np.abs(p - orig).max(axis=1) > 1e-9
        revert = bad[moved[bad]]
        if len(revert) == 0:
            break
        p[revert] = orig[revert]
    return p


def quads_to_tris(quads):
    q = np.asarray(quads)
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]], axis=0)


def directed_boundary(tris_idx):
    """Directed boundary edges (a -> b) of a CCW top surface, as an (E,2) array."""
    e = np.vstack([tris_idx[:, [0, 1]], tris_idx[:, [1, 2]], tris_idx[:, [2, 0]]])
    und = np.sort(e, axis=1).astype(np.int64)
    key = und[:, 0] * 10_000_000 + und[:, 1]
    order = np.argsort(key, kind="stable")
    ks = key[order]
    _, first, counts = np.unique(ks, return_index=True, return_counts=True)
    if np.any(counts > 2):
        raise ValueError("edge used more than twice: top surface is not manifold")
    return e[order[first[counts == 1]]]


# ============================================================================
# STL writer and mesh checker
# ============================================================================

def write_binary_stl(path, tris):
    tris = np.asarray(tris, dtype=np.float32).reshape(-1, 3, 3)
    n = tris.shape[0]
    head = b"iem-case binary STL, units mm".ljust(80, b" ")
    with open(path, "wb") as f:
        f.write(head)
        f.write(struct.pack("<I", n))
        rec = np.zeros(n, dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
        v0, v1, v2 = tris[:, 0], tris[:, 1], tris[:, 2]
        fn = np.cross(v1 - v0, v2 - v0)
        ln = np.linalg.norm(fn, axis=1, keepdims=True)
        rec["n"] = np.divide(fn, ln, out=np.zeros_like(fn), where=ln > 1e-20)
        rec["v"] = tris
        f.write(rec.tobytes())


def check_mesh(tris, name):
    """Watertight / orientation / volume check. Raises if the mesh is broken."""
    tris = np.asarray(tris, dtype=float).reshape(-1, 3, 3)
    flat = tris.reshape(-1, 3)
    uniq, inv = np.unique(np.round(flat, 6), axis=0, return_inverse=True)
    tb = inv.reshape(-1, 3)
    edges = np.concatenate([tb[:, [0, 1]], tb[:, [1, 2]], tb[:, [2, 0]]])
    und = np.sort(edges, axis=1).astype(np.int64)
    key = und[:, 0] * 100_000_000 + und[:, 1]
    _, counts = np.unique(key, return_counts=True)
    non_manifold = int(np.sum(counts != 2))
    dkey = edges[:, 0].astype(np.int64) * 100_000_000 + edges[:, 1]
    _, dcounts = np.unique(dkey, return_counts=True)
    bad_dir = int(np.sum(dcounts != 1))
    v0, v1, v2 = tris[:, 0], tris[:, 1], tris[:, 2]
    vol = float(np.sum(np.einsum("ij,ij->i", v0, np.cross(v1, v2))) / 6.0)
    area = float(np.sum(np.linalg.norm(np.cross(v1 - v0, v2 - v0), axis=1)) / 2.0)
    stats = {
        "name": name,
        "triangles": int(tris.shape[0]),
        "vertices": int(len(uniq)),
        "open_or_nonmanifold_edges": non_manifold,
        "inconsistent_edges": bad_dir,
        "volume_cm3": round(vol / 1000.0, 2),
        "surface_cm2": round(area / 100.0, 1),
        "bbox_min": [round(float(v), 2) for v in flat.min(0)],
        "bbox_max": [round(float(v), 2) for v in flat.max(0)],
        "watertight": bool(non_manifold == 0 and bad_dir == 0 and vol > 0),
    }
    if not stats["watertight"]:
        raise ValueError(f"{name}: mesh check failed: {stats}")
    return stats


# ============================================================================
# Insert
# ============================================================================

def _insert_grid():
    W, L, R = INSERT_WIDTH, INSERT_LENGTH, INSERT_CORNER_R
    c, r = POCKET_CHAMFER, POCKET_CORNER_R

    # ---- x stations ---------------------------------------------------------
    fx = list(CHANNEL_PROFILE_X)
    fx += [X_POCKET_L - c, X_POCKET_L, X_POCKET_R, X_POCKET_R + c]
    for cx, cy, a, b, rr in CARVES[2:]:                 # finger notches
        fx += [cx - a - c, cx - a, cx + a, cx + a + c]
    fx += [R, W - R]
    dense_x = [(X_POCKET_L, X_POCKET_L + r, ARC_GRID), (X_POCKET_R - r, X_POCKET_R, ARC_GRID)]
    X = _stations(0.0, W, fx, dense_x, COARSE_GRID)

    # ---- y stations ---------------------------------------------------------
    fy = list(np.linspace(0.0, CHANNEL_RAMP_LEN, RAMP_STEPS + 1))
    fy += list(L - np.linspace(0.0, CHANNEL_RAMP_LEN, RAMP_STEPS + 1))
    fy += [R, L - R]
    dense_y = []
    for y0, y1 in zip(POCKET_Y0, POCKET_Y1):
        fy += [y0 - c, y0, y1, y1 + c]
        dense_y += [(y0, y0 + r, ARC_GRID), (y1 - r, y1, ARC_GRID)]
    for cx, cy, a, b, rr in CARVES[2:]:
        fy += [cy - b - c, cy - b, cy + b, cy + b + c]
        dense_y.append((cy - b - 1.0, cy + b + 1.0, ARC_GRID))
    Y = _stations(0.0, L, fy, dense_y, COARSE_GRID)
    return X, Y


def build_insert_mesh():
    """Through-hole insert mesh: returns (tris (T,3,3) float array, stats dict).

    Nodes inside a pocket/notch outline are open (z = 0, shared with the
    bottom). Cells fully inside are dropped. A sloped strip between the outline
    ring and the first ring inside makes the pocket wall, and the chamfer sits
    on the outline ring at the top.
    """
    _check_parameters()
    W, L, R = INSERT_WIDTH, INSERT_LENGTH, INSERT_CORNER_R
    X, Y = _insert_grid()
    nodes, quads, _ = rounded_rect_plan(W, L, R, X, Y)
    # keep the exact grid for the outer boundary, snap the inner pocket/notch edges
    snapped = _snap_to_edges(nodes, quads, CARVES, 0.55 * ARC_GRID, push_in=ARC_GRID)
    # only snap nodes well inside the footprint (never the outer boundary)
    far_outer = inside_dist(nodes[:, 0], nodes[:, 1], W / 2.0, L / 2.0, W / 2.0, L / 2.0, R) > 2.0 * ARC_GRID
    nodes = np.where(far_outer[:, None], snapped, nodes)

    inside = np.zeros(len(nodes), dtype=bool)
    for cx, cy, a, b, rr in CARVES:
        inside |= inside_dist(nodes[:, 0], nodes[:, 1], cx, cy, a, b, rr) > 1e-4
    solid_node = ~inside
    N = len(nodes)
    # close pinch edges (an edge with two open corners shared by two cells that
    # both have a solid corner) by lifting those corners to the top
    for _ in range(80):
        e = np.vstack([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
        qid = np.tile(np.arange(len(quads)), 4)
        ek = np.sort(e, axis=1).astype(np.int64)
        key = ek[:, 0] * N + ek[:, 1]
        order = np.argsort(key, kind="stable")
        ks = key[order]
        first = np.searchsorted(ks, ks, side="left")
        second = np.searchsorted(ks, ks, side="right")
        pair = second - first == 2
        if not pair.any():
            break
        qa = qid[order][first[pair]]
        qb = qid[order][first[pair] + 1]
        ea, eb = e[order][first[pair]], e[order][first[pair] + 1]
        same = (ea[:, 0] == eb[:, 1]) & (ea[:, 1] == eb[:, 0])
        n1, n2 = eb[same, 0], eb[same, 1]
        qa, qb = qa[same], qb[same]
        bad = (~solid_node[n1] & ~solid_node[n2]
               & solid_node[quads[qa]].any(axis=1) & solid_node[quads[qb]].any(axis=1))
        if not bad.any():
            break
        solid_node[n1[bad]] = True
        solid_node[n2[bad]] = True
    h_all = top_height(nodes[:, 0], nodes[:, 1])
    h = np.where(solid_node, h_all, 0.0)
    # lifted nodes that sit just inside an outline take the height of the solid
    # corners of the cells they belong to (the wall steps in, no knife edge)
    lifted = solid_node & (h_all < 0.5)
    if lifted.any():
        for qi in np.where(lifted[quads].any(axis=1))[0]:
            corners = quads[qi]
            for nid in corners[lifted[corners]]:
                vals = [h_all[c] for c in corners
                        if c != nid and solid_node[c] and not lifted[c]]
                h[nid] = max(vals) if vals else INSERT_HEIGHT
    solid = (h[quads] > 0.0).any(axis=1)
    quads = quads[solid]

    keep_nodes = np.unique(quads)
    hk = h[keep_nodes]
    vtop = np.column_stack([nodes[keep_nodes], hk])
    n_top = len(keep_nodes)
    above = hk > 0.0
    vbot = vtop[above].copy()
    vbot[:, 2] = 0.0
    verts = np.vstack([vtop, vbot])
    remap = -np.ones(len(nodes), dtype=np.int64)
    remap[keep_nodes] = np.arange(n_top)
    bot_id = np.arange(n_top, dtype=np.int64)
    bot_id[above] = n_top + np.arange(int(above.sum()))
    tq = remap[quads]
    bq = bot_id[tq]
    ta = tq[:, [0, 1, 2]]
    tb_ = tq[:, [0, 2, 3]]
    ba = bq[:, [0, 2, 1]]
    bb = bq[:, [0, 3, 2]]                                           # normal -z
    keep_a = (verts[ta[:, 0], 2] > 0) | (verts[ta[:, 1], 2] > 0) | (verts[ta[:, 2], 2] > 0)
    keep_b = (verts[tb_[:, 0], 2] > 0) | (verts[tb_[:, 1], 2] > 0) | (verts[tb_[:, 2], 2] > 0)
    top_idx = np.vstack([ta[keep_a], tb_[keep_b]])
    bot_idx = np.vstack([ba[keep_a], bb[keep_b]])
    bnd = directed_boundary(top_idx)
    all_idx = np.vstack([top_idx, bot_idx])
    wall = []
    for a, b in bnd:
        za, zb = verts[a, 2], verts[b, 2]
        ai, bi = int(bot_id[a]), int(bot_id[b])
        if za > 0.5 and zb > 0.5:               # outer rim
            wall.append([int(a), ai, bi])
            wall.append([int(a), bi, int(b)])
        elif za > 0.5:                          # half wall next to a hole
            wall.append([int(a), ai, int(b)])
        elif zb > 0.5:
            wall.append([int(a), bi, int(b)])
    if wall:
        all_idx = np.vstack([all_idx, np.array(wall, dtype=np.int64)])
    out = verts[all_idx]
    stats = check_mesh(out, "iem_insert")
    stats["grid"] = [len(X), len(Y)]
    stats["through_holes"] = True
    return out, stats


# ============================================================================
# Summary used by the drawing, render and page scripts
# ============================================================================

def insert_summary():
    return {
        "case": {"width_rim": CASE_WIDTH_RIM, "width_floor": CASE_WIDTH_FLOOR,
                 "floor_flat_end_wall": CASE_FLOOR_FLAT_END,
                 "floor_corner_r": round(CASE_FLOOR_CORNER_R, 2),
                 "wall_lean_per_side": round(CASE_WALL_LEAN, 2),
                 "rim_length_estimate": CASE_RECESS_LENGTH,
                 "floor_length_estimate": round(CASE_FLOOR_LENGTH, 2),
                 "depth": CASE_DEPTH, "floor_rise_example": CASE_FLOOR_RISE,
                 "end_used": CASE_USE_END},
        "fit": {"clearance_per_side": CLEARANCE_PER_SIDE, "insert_width_along_case": INSERT_WIDTH,
                "insert_length_across_case": round(INSERT_LENGTH, 2), "insert_corner_r": INSERT_CORNER_R,
                "insert_height": INSERT_HEIGHT, "lid_clearance": LID_CLEARANCE,
                "play_each_side_at_floor": round(0.5 * (CASE_WIDTH_FLOOR - INSERT_LENGTH), 2)},
        "pocket": {"along_case": POCKET_X, "across_case": POCKET_Y, "depth": POCKET_DEPTH,
                   "corner_r": POCKET_CORNER_R, "chamfer": POCKET_CHAMFER,
                   "floor_fillet": POCKET_FLOOR_FILLET, "through_hole": POCKET_THROUGH},
        "placement": {"where": INSERT_END, "insert_at_end_y": CLEARANCE_PER_SIDE,
                      "open_floor_length": round(CASE_FLOOR_LENGTH - INSERT_WIDTH - CLEARANCE_PER_SIDE, 2)},
        "layout": {"end_wall": END_WALL, "mid_land": round(MID_LAND, 2),
                   "pocket_y0": [round(v, 2) for v in POCKET_Y0],
                   "pocket_y1": [round(v, 2) for v in POCKET_Y1],
                   "pocket_x": [round(X_POCKET_L, 2), round(X_POCKET_R, 2)],
                   "pocket_cx": round(POCKET_CX, 2),
                   "notch_width": NOTCH_WIDTH, "notch_land_depth": NOTCH_LAND_DEPTH,
                   "notch_overlap": NOTCH_OVERLAP, "notch_cy": [round(v, 2) for v in NOTCH_CY],
                   "notch_x": [round(POCKET_CX - NOTCH_WIDTH / 2, 2), round(POCKET_CX + NOTCH_WIDTH / 2, 2)],
                   "notch_half": round(_NOTCH_HALF, 2), "notch_r": round(_NOTCH_R, 2),
                   "web_between_notches": round((NOTCH_CY[1] - NOTCH_CY[0]) - 2 * _NOTCH_HALF, 2)},
        "channel": {"width": CHANNEL_WIDTH, "depth": CHANNEL_DEPTH, "bottom_r": CHANNEL_BOTTOM_R,
                    "slope_w": CHANNEL_SLOPE_W, "lip_width": LIP_WIDTH, "lip_retain": LIP_RETAIN,
                    "ramp_len": CHANNEL_RAMP_LEN, "land_to_pockets": LAND_CHANNEL_POCKET,
                    "x_lip_end": round(X_LIP_END, 2), "x_land_left": round(X_LAND_LEFT, 2)},
        "walls": {"right": WALL_RIGHT, "floor": round(INSERT_HEIGHT - POCKET_DEPTH, 2)},
    }


def print_estimate(stats):
    v = stats["volume_cm3"]
    shell = min(v, stats["surface_cm2"] * 0.105)        # ~2.5 walls x 0.42 mm
    infill = max(v - shell, 0.0) * 0.20
    grams = (shell + infill) * 1.24                     # PLA density g/cm3
    return {"volume_cm3": v, "grams": round(grams), "hours_low": round(grams * 0.075, 1),
            "hours_high": round(grams * 0.11, 1)}


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    _check_parameters()
    tris, st = build_insert_mesh()
    p1 = os.path.join(here, "iem_insert.stl")
    write_binary_stl(p1, tris)
    st["file_kb"] = round(os.path.getsize(p1) / 1024.0, 1)
    print("insert:", st)
    print("estimate:", print_estimate(st))


if __name__ == "__main__":
    main()
