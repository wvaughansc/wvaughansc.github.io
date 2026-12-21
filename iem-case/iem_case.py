#!/usr/bin/env python3
"""
iem_case.py - removable insert for Will Vaughan's custom IEM case.

Plain Python + NumPy only (no CAD kernel). It writes two 3D-printable files
next to this script:

    iem_insert.stl   the insert (one piece, flat bottom, no supports)
    fit_test.stl     flat plate with 4 labelled pocket openings (size test)

How to change the model: edit the PARAMETERS block below, run

    python iem_case.py

and slice the new iem_insert.stl.

PROPOSAL STAGE (Dec 21): Will's caliper photos give a case inside width of
78-80 mm across the opening and about 24 mm deep (curved floor). Will said a
little play is OK, so the insert is 76.0 x 36.0 x 22.0 mm (1.5 mm play each
side if the inside is 79 mm), with the pockets cut ALL THE WAY THROUGH (no
floor) so the curved floor has room. Drawings come first: run

    python make_proposal_drawings.py

STL export in main() is paused until the drawings are approved.

Coordinates (insert, local): x = along the case length (0 = edge with the
cable channel, x = INSERT_WIDTH = edge at the case end wall), y = across the
case width (hinge side to clasp side, INSERT_LENGTH = 76.0 mm), z = up from
the print bed (z = 0 = flat bottom = recess floor).

Placement in the case: the case opens flat like a book. The hinge is the spine
(case x = 0, left long side) and the clasp is on the opposite long side (case
x = CASE_RECESS_WIDTH). The insert sits in ONE END of the recess (case y = 0)
and spans the full recess width, from the hinge side to the clasp side. Its
pockets face that end wall and the cable channel faces the open part of the
case. See local_to_case().
"""

import os
import struct

import numpy as np

# ============================================================================
# PARAMETERS - change only this block. All values are millimetres.
# ============================================================================

# ---- Case (caliper readings from Will's photos, Dec 21) --------------------
CASE_NOTE = "width 79 (reading 78-80 across the opening); depth 24 (beam on rim, jaw near bottom, floor curved)"
CASE_RECESS_LENGTH = 100.0   # ASSUMED - not measured again yet (old value)
CASE_RECESS_WIDTH = 79.0     # measured: 78..80 across the opening, 79 assumed
CASE_RECESS_CORNER_R = 8.0   # ASSUMED - check this
CASE_DEPTH = 24.0            # measured ~24 to the floor near the edges (curved floor)
CASE_FLOOR_RISE = 6.0        # EXAMPLE only: how far the curved floor rises in the
                             # middle. Not measured. Pockets are through-holes so
                             # the real floor curve can poke up into them.

# ---- Fit of the insert in the recess ---------------------------------------
# The insert sits in ONE END of the recess and spans the recess WIDTH.
# INSERT_LENGTH (derived below) runs across the case; INSERT_WIDTH runs along
# the case length (from the end wall toward the open part of the case).
CLEARANCE_PER_SIDE = 1.5     # play each side vs 79 inside (still fits 78 inside = 1.0)
INSERT_WIDTH = 36.0          # along the case length; sits at ONE END of the recess
INSERT_CORNER_R = 6.0        # outer corner radius of the insert
INSERT_HEIGHT = 22.0         # top of the insert above the recess floor (under rim)
LID_CLEARANCE = 2.0          # gap from the top of the insert to the lid (24 - 22)

# ---- IEM pockets (outline approved as-is; now THROUGH-holes, no floor) ------
# The pocket outline and finger notches stay as printed before (they fit).
# The pockets go all the way through the insert so the curved case floor can
# poke up into them. No pocket floor.
POCKET_THROUGH = True        # True = open at the bottom (no floor)
POCKET_LENGTH = 34.0         # unchanged - approved as-is
POCKET_WIDTH = 23.0          # unchanged - approved as-is
POCKET_DEPTH = 22.0          # = INSERT_HEIGHT: goes all the way through
POCKET_CORNER_R = 10.0       # unchanged - approved as-is
POCKET_CHAMFER = 0.8         # 45 deg chamfer on the pocket top edge
POCKET_FLOOR_FILLET = 0.0    # no floor corner: the pocket is a through-hole

# ---- Finger notch at the inner end of each pocket --------------------------
NOTCH_WIDTH = 14.0           # cutout width (centred on the pocket)
NOTCH_LAND_DEPTH = 0.5       # into the land (0.5 keeps a 2.0 mm web in the 3.0 land)
NOTCH_OVERLAP = 6.0          # how far it reaches back into the pocket
NOTCH_CORNER_R = 5.0         # rounded end of the cutout

# ---- Layout along the length ------------------------------------------------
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
FIT_GRID = 1.2               # grid around the fit-test openings
FIT_HOLE_GRID = 0.75         # grid around the small label holes
FIT_COARSE = 4.0             # grid on the flat fit-test plate

# ---- Fit-test plate ----------------------------------------------------------
FIT_PLATE_THICKNESS = 4.0
FIT_WALL = 6.0               # material around the openings
FIT_GAP = 14.0               # room between the rows (holds the label holes)
FIT_LABEL_HOLE_D = 3.0       # small through-holes that mark opening 1, 2, 3, 4
FIT_LABEL_HOLE_PITCH = 5.0
# (label, opening length, opening width, corner radius, number of label holes)
FIT_SIZES = [
    (1, 30.0, 19.0, 8.0, 1),
    (2, 34.0, 23.0, 10.0, 2),   # same as the insert pockets (placeholder)
    (3, 38.0, 25.0, 11.0, 3),
    (4, 42.0, 27.0, 12.0, 4),
]

# ============================================================================
# Derived values - do not edit
# ============================================================================

INSERT_LENGTH = CASE_RECESS_WIDTH - 2.0 * CLEARANCE_PER_SIDE   # spans the case WIDTH
MID_LAND = INSERT_LENGTH - 2.0 * END_WALL - 2.0 * POCKET_LENGTH

# Placement in the case: the case opens flat like a book. The hinge runs
# along one long side (case x = 0, the spine) and the clasp along the other
# long side (case x = CASE_RECESS_WIDTH). The insert sits at ONE END of the
# recess (case y = 0) and spans the full width, from the hinge side to the
# clasp side. Insert local y runs along case x; local x runs along case y,
# with the pocket outer wall (local x = INSERT_WIDTH) next to the end wall and
# the cable channel (local x = 0) facing the open part of the case.
INSERT_END = "one end of the recess (y = 0), across the full width from the hinge side to the clasp side"


def local_to_case(x, y):
    """Insert local plan point (x, y) -> case plan point (case_x, case_y)."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    return CLEARANCE_PER_SIDE + y, CLEARANCE_PER_SIDE + INSERT_WIDTH - x

X_LIP_END = LIP_WIDTH
X_LAND_LEFT = LIP_WIDTH + CHANNEL_WIDTH
X_POCKET_L = LIP_WIDTH + CHANNEL_WIDTH + LAND_CHANNEL_POCKET
X_POCKET_R = X_POCKET_L + POCKET_WIDTH
POCKET_CX = 0.5 * (X_POCKET_L + X_POCKET_R)

POCKET_Y0 = (END_WALL, END_WALL + POCKET_LENGTH + MID_LAND)
POCKET_Y1 = (END_WALL + POCKET_LENGTH, END_WALL + POCKET_LENGTH + MID_LAND + POCKET_LENGTH)

_NOTCH_HALF = 0.5 * (NOTCH_OVERLAP + NOTCH_LAND_DEPTH)
_NOTCH_R = min(NOTCH_CORNER_R, _NOTCH_HALF, 0.5 * NOTCH_WIDTH)
NOTCH_CY = (POCKET_Y1[0] - NOTCH_OVERLAP + _NOTCH_HALF,
            POCKET_Y0[1] + NOTCH_OVERLAP - _NOTCH_HALF)

# Rounded rectangles carved out of the top: (cx, cy, half_x, half_y, corner_r)
CARVES = []
for _y0, _y1 in zip(POCKET_Y0, POCKET_Y1):
    CARVES.append((POCKET_CX, 0.5 * (_y0 + _y1), 0.5 * POCKET_WIDTH, 0.5 * POCKET_LENGTH, POCKET_CORNER_R))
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
    tot = LIP_WIDTH + CHANNEL_WIDTH + LAND_CHANNEL_POCKET + POCKET_WIDTH + WALL_RIGHT
    if abs(tot - INSERT_WIDTH) > 1e-6:
        msg.append(f"width parts add up to {tot:.2f}, not INSERT_WIDTH {INSERT_WIDTH:.2f}")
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
    if INSERT_LENGTH + 2.0 * CLEARANCE_PER_SIDE > CASE_RECESS_WIDTH + 1e-9:
        msg.append("insert length does not fit across the recess width")
    if INSERT_LENGTH < 70.0 or INSERT_LENGTH > CASE_RECESS_WIDTH:
        msg.append("INSERT_LENGTH out of range for the case width")
    if INSERT_WIDTH + 2.0 * CLEARANCE_PER_SIDE > CASE_RECESS_LENGTH + 1e-9:
        msg.append("insert width does not fit in the recess length")
    if INSERT_WIDTH > 0.5 * (CASE_RECESS_LENGTH - 2.0 * CLEARANCE_PER_SIDE) + 1e-9:
        msg.append("insert takes more than half of the recess - leave room for the cable")
    if INSERT_LENGTH <= 3.0 * INSERT_CORNER_R:
        msg.append("insert length is too small")
    if INSERT_CORNER_R + CLEARANCE_PER_SIDE > CASE_RECESS_CORNER_R + 1e-9:
        msg.append("insert outer corner radius is larger than the recess corner allows")
    if INSERT_CORNER_R > INSERT_WIDTH / 2 or INSERT_CORNER_R > INSERT_LENGTH / 2:
        msg.append("INSERT_CORNER_R too large")
    if POCKET_THROUGH:
        if abs(POCKET_DEPTH - INSERT_HEIGHT) > 1e-6:
            msg.append("POCKET_DEPTH must equal INSERT_HEIGHT for through-holes")
        if POCKET_FLOOR_FILLET > 1e-6:
            msg.append("POCKET_FLOOR_FILLET must be 0 for through-holes")
    elif POCKET_DEPTH + 2.0 > INSERT_HEIGHT:
        msg.append("pocket floor is too thin")
    if POCKET_CORNER_R > min(POCKET_WIDTH, POCKET_LENGTH) / 2:
        msg.append("POCKET_CORNER_R too large for the pocket")
    if POCKET_FLOOR_FILLET > min(POCKET_WIDTH, POCKET_LENGTH) / 2 - 0.5:
        msg.append("POCKET_FLOOR_FILLET too large")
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

    For through-hole pockets (POCKET_FLOOR_FILLET = 0) the cut goes all the way
    through the insert. For a floored pocket: chamfer for u in [-c, 0], vertical
    wall just inside u = 0, round fillet for u in [0, fillet], flat floor beyond.
    """
    c, rf, d = POCKET_CHAMFER, POCKET_FLOOR_FILLET, POCKET_DEPTH
    u = np.where(np.abs(u) < 1e-4, 0.0, u)      # nodes snapped onto the edge = wall top
    if rf <= 1e-9:
        inner = np.full_like(u, d)
    else:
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

    The grid is a tensor grid, so a round cutout edge would come out as a
    staircase. Nodes within `reach` OUTSIDE the edge move onto the edge, and
    (for the insert, where the wall sits on the edge) nodes up to `push_in`
    INSIDE the edge move onto a parallel line one step in, so the wall is a
    clean ruled strip between two rings that follow the outline. With
    `both_sides` nodes just inside the edge also move onto the edge itself
    (used by the flat fit-test plate). A node is put back when snapping
    would fold or squash one of its grid cells.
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
    z = flat[:, 2]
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

def _fillet_stations():
    rf = POCKET_FLOOR_FILLET
    if rf <= 1e-9:
        return [0.5]
    s = [0.25, 0.7, 1.2, 1.7, 2.0]
    return [min(v, rf) for v in s if v < rf - 1e-9] + [rf]


def _insert_grid():
    W, L, R = INSERT_WIDTH, INSERT_LENGTH, INSERT_CORNER_R
    c, r = POCKET_CHAMFER, POCKET_CORNER_R
    fs = _fillet_stations()

    # ---- x stations ---------------------------------------------------------
    fx = list(CHANNEL_PROFILE_X)
    fx += [X_POCKET_L - c, X_POCKET_L, X_POCKET_R, X_POCKET_R + c]
    fx += [X_POCKET_L + s for s in fs] + [X_POCKET_R - s for s in fs]
    for cx, cy, a, b, rr in CARVES[2:]:                 # finger notches
        fx += [cx - a - c, cx - a, cx + a, cx + a + c]
        fx += [cx - a + s for s in fs] + [cx + a - s for s in fs]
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
        fy += [y0 + s for s in fs] + [y1 - s for s in fs]
        dense_y += [(y0, y0 + r, ARC_GRID), (y1 - r, y1, ARC_GRID)]
    for cx, cy, a, b, rr in CARVES[2:]:
        fy += [cy - b - c, cy - b, cy + b, cy + b + c]
        fy += [cy - b + s for s in fs] + [cy + b - s for s in fs]
        dense_y.append((cy - b - 1.0, cy + b + 1.0, ARC_GRID))
    Y = _stations(0.0, L, fy, dense_y, COARSE_GRID)
    return X, Y


def build_insert_mesh():
    """Insert mesh: returns (tris (T,3,3) float array, stats dict)."""
    _check_parameters()
    if POCKET_THROUGH:
        raise NotImplementedError(
            "Through-hole insert mesh is built after the drawings are approved."
        )
    W, L, R = INSERT_WIDTH, INSERT_LENGTH, INSERT_CORNER_R
    X, Y = _insert_grid()
    nodes, quads, _ = rounded_rect_plan(W, L, R, X, Y)
    # keep the exact grid for the outer boundary, snap the inner pocket/notch edges
    snapped = _snap_to_edges(nodes, quads, CARVES, 0.55 * ARC_GRID, push_in=ARC_GRID)
    # only snap nodes well inside the footprint (never the outer boundary)
    far_outer = inside_dist(nodes[:, 0], nodes[:, 1], W / 2.0, L / 2.0, W / 2.0, L / 2.0, R) > 2.0 * ARC_GRID
    nodes = np.where(far_outer[:, None], snapped, nodes)
    h = top_height(nodes[:, 0], nodes[:, 1])
    v = np.column_stack([nodes, h])
    top = v[quads_to_tris(quads)]                       # (T,3,3), CCW from above

    # ---- index topology -----------------------------------------------------
    flat = np.round(top.reshape(-1, 3), 6)
    uniq, inv = np.unique(flat, axis=0, return_inverse=True)
    tb = inv.reshape(-1, 3).astype(np.int64)
    bnd = directed_boundary(tb)
    n = len(uniq)
    assert np.all(uniq[list(bnd.ravel()), 2] > 0.5), "outer boundary must be above the bottom"
    bot = uniq.copy()
    bot[:, 2] = 0.0
    centre = np.array([[W / 2.0, L / 2.0, 0.0]])
    verts = np.vstack([uniq, bot, centre])
    cid = len(verts) - 1
    tris = [tb]
    # outer side wall: (a_top, a_bot, b_bot) + (a_top, b_bot, b_top) -> outward
    tris.append(np.column_stack([bnd[:, 0], bnd[:, 0] + n, bnd[:, 1] + n]))
    tris.append(np.column_stack([bnd[:, 0], bnd[:, 1] + n, bnd[:, 1]]))
    # flat bottom: fan from the centre (the footprint is convex)
    tris.append(np.column_stack([np.full(len(bnd), cid), bnd[:, 1] + n, bnd[:, 0] + n]))
    tris = np.vstack(tris)
    out = verts[tris]
    stats = check_mesh(out, "iem_insert")
    stats["grid"] = [len(X), len(Y)]
    return out, stats


# ============================================================================
# Fit-test plate: flat plate, 4 rounded openings, 1..4 label holes per opening
# ============================================================================

def fit_test_layout():
    """Returns (plate W, L, openings, label holes).

    openings: list of (cx, cy, half_len, half_wid, corner_r, label, n_holes)
    label holes: list of (x, y)
    """
    cols = 2
    rows = int(np.ceil(len(FIT_SIZES) / cols))
    col_w = [max(FIT_SIZES[i][1] for i in range(c, len(FIT_SIZES), cols)) for c in range(cols)]
    row_h = [max(FIT_SIZES[i][2] for i in range(r * cols, min((r + 1) * cols, len(FIT_SIZES))))
             for r in range(rows)]
    col_cx, xcur = [], FIT_WALL
    for w in col_w:
        col_cx.append(xcur + w / 2.0)
        xcur += w + FIT_GAP
    plate_w = xcur - FIT_GAP + FIT_WALL
    row_cy, ycur = [], FIT_WALL
    for h in row_h:
        row_cy.append(ycur + h / 2.0)
        ycur += h + FIT_GAP
    plate_l = ycur + FIT_WALL          # the last FIT_GAP band holds label holes
    opens = []
    for idx, (label, ol, ow, orr, nh) in enumerate(FIT_SIZES):
        r, c = divmod(idx, cols)
        opens.append((col_cx[c], row_cy[r], ol / 2.0, ow / 2.0, orr, label, nh))
    holes = []
    for r in range(rows):
        y = row_cy[r] + row_h[r] / 2.0 + FIT_GAP / 2.0     # band under this row
        for c in range(cols):
            idx = r * cols + c
            if idx >= len(FIT_SIZES):
                continue
            nh = FIT_SIZES[idx][4]
            x0 = col_cx[c] - 0.5 * FIT_LABEL_HOLE_PITCH * (nh - 1)
            for k in range(nh):
                holes.append((x0 + k * FIT_LABEL_HOLE_PITCH, y))
    return plate_w, plate_l, opens, holes, col_cx, row_cy, row_h, col_w


def build_fit_test_mesh():
    """Flat plate with through openings and through label holes."""
    plate_w, plate_l, opens, holes, col_cx, row_cy, row_h, col_w = fit_test_layout()
    T = FIT_PLATE_THICKNESS
    R = 6.0
    rr_hole = FIT_LABEL_HOLE_D / 2.0
    forced_x = [R, plate_w - R]
    forced_y = [R, plate_l - R]
    dense_x, dense_y = [], []
    for cx, cy, a, b, orr, label, nh in opens:
        forced_x += [cx - a, cx + a]
        forced_y += [cy - b, cy + b]
        dense_x += [(cx - a, cx - a + orr + 0.8, FIT_GRID), (cx + a - orr - 0.8, cx + a, FIT_GRID)]
        dense_y += [(cy - b, cy - b + orr + 0.8, FIT_GRID), (cy + b - orr - 0.8, cy + b, FIT_GRID)]
    for hx, hy in holes:
        forced_x += [hx - rr_hole, hx + rr_hole]
        forced_y += [hy - rr_hole, hy + rr_hole]
        dense_x.append((hx - rr_hole - 0.4, hx + rr_hole + 0.4, FIT_HOLE_GRID))
        dense_y.append((hy - rr_hole - 0.4, hy + rr_hole + 0.4, FIT_HOLE_GRID))
    X = _stations(0.0, plate_w, forced_x, dense_x, FIT_COARSE)
    Y = _stations(0.0, plate_l, forced_y, dense_y, FIT_COARSE)
    nodes, quads, _ = rounded_rect_plan(plate_w, plate_l, R, X, Y)
    far_outer = inside_dist(nodes[:, 0], nodes[:, 1], plate_w / 2.0, plate_l / 2.0,
                            plate_w / 2.0, plate_l / 2.0, R) > 2.0 * FIT_GRID
    snapped = _snap_to_edges(nodes, quads, [(o[0], o[1], o[2], o[3], o[4]) for o in opens],
                             0.55 * FIT_GRID, both_sides=True)
    nodes = np.where(far_outer[:, None], snapped, nodes)

    # nodes ON an opening outline stay at the top (z = T): the wall is the sloped
    # cell between the outline ring (z = T) and the first ring inside (z = 0),
    # so no knife-edge can form along the outline
    inside = np.zeros(len(nodes), dtype=bool)
    for cx, cy, a, b, orr, label, nh in opens:
        inside |= inside_dist(nodes[:, 0], nodes[:, 1], cx, cy, a, b, orr) > 1e-4
    for hx, hy in holes:
        inside |= (nodes[:, 0] - hx) ** 2 + (nodes[:, 1] - hy) ** 2 < rr_hole * rr_hole
    solid_node = ~inside
    # A cell that has two opening corners on one edge and solid corners on the
    # other side makes the top and bottom surfaces touch along that edge (a
    # knife edge, 4 faces on one edge). Close those pinch edges by lifting the
    # two opening corners to the top: the wall just steps in by less than one
    # grid cell there.
    N = len(nodes)
    for _ in range(60):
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
        # the two quads that share each such edge
        qa = qid[order][first[pair]]
        qb = qid[order][first[pair] + 1]
        # the shared edge is the second half of the duplicated list: take the node pair from `e`
        ea, eb = e[order][first[pair]], e[order][first[pair] + 1]
        same = (ea[:, 0] == eb[:, 1]) & (ea[:, 1] == eb[:, 0])
        n1, n2 = eb[same, 0], eb[same, 1]
        qa, qb = qa[same], qb[same]
        open_edge = ~solid_node[n1] & ~solid_node[n2]
        solid_a = solid_node[quads[qa]].any(axis=1)
        solid_b = solid_node[quads[qb]].any(axis=1)
        bad = open_edge & solid_a & solid_b
        if not bad.any():
            break
        solid_node[n1[bad]] = True
        solid_node[n2[bad]] = True
    h = np.where(solid_node, T, 0.0)
    solid = (h[quads] > 0.0).any(axis=1)
    quads = quads[solid]

    # vertices: top surface (z = h) + bottom twins (z = 0) for top vertices above 0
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
    bot_id = np.arange(n_top, dtype=np.int64)               # h == 0: shared vertex
    bot_id[above] = n_top + np.arange(int(above.sum()))     # h > 0: bottom twin
    tq = remap[quads]
    bq = bot_id[tq]
    ta = tq[:, [0, 1, 2]]
    tb_ = tq[:, [0, 2, 3]]
    ba = bq[:, [0, 2, 1]]
    bb = bq[:, [0, 3, 2]]                                           # normal -z
    # a cell inside an opening has all corners on z = 0: drop its top and bottom pair
    keep_a = ((verts[ta[:, 0], 2] > 0) | (verts[ta[:, 1], 2] > 0) | (verts[ta[:, 2], 2] > 0))
    keep_b = ((verts[tb_[:, 0], 2] > 0) | (verts[tb_[:, 1], 2] > 0) | (verts[tb_[:, 2], 2] > 0))
    top_idx = np.vstack([ta[keep_a], tb_[keep_b]])
    bot_idx = np.vstack([ba[keep_a], bb[keep_b]])
    bnd = directed_boundary(top_idx)
    all_idx = np.vstack([top_idx, bot_idx])
    # walls only around the outer rim (boundary edges whose top vertices are at z = T)
    wall = []
    for a, b in bnd:
        za, zb = verts[a, 2], verts[b, 2]
        ai, bi = int(bot_id[a]), int(bot_id[b])
        if za > 0.5 and zb > 0.5:               # outer rim
            wall.append([int(a), ai, bi])
            wall.append([int(a), bi, int(b)])
        elif za > 0.5:                          # half wall next to an opening
            wall.append([int(a), ai, int(b)])
        elif zb > 0.5:
            wall.append([int(a), bi, int(b)])
    if wall:
        all_idx = np.vstack([all_idx, np.array(wall, dtype=np.int64)])
    out = verts[all_idx]
    stats = check_mesh(out, "fit_test")
    stats["grid"] = [len(X), len(Y)]
    return out, stats


# ============================================================================
# Summary used by the drawing, render and page scripts
# ============================================================================

def insert_summary():
    return {
        "case": {"recess_length": CASE_RECESS_LENGTH, "recess_width": CASE_RECESS_WIDTH,
                 "recess_corner_r": CASE_RECESS_CORNER_R, "depth": CASE_DEPTH,
                 "floor_rise_example": CASE_FLOOR_RISE},
        "fit": {"clearance_per_side": CLEARANCE_PER_SIDE, "insert_width": INSERT_WIDTH,
                "insert_length": round(INSERT_LENGTH, 2), "insert_corner_r": INSERT_CORNER_R,
                "insert_height": INSERT_HEIGHT, "lid_clearance": LID_CLEARANCE},
        "pocket": {"length": POCKET_LENGTH, "width": POCKET_WIDTH, "depth": POCKET_DEPTH,
                   "corner_r": POCKET_CORNER_R, "chamfer": POCKET_CHAMFER,
                   "floor_fillet": POCKET_FLOOR_FILLET, "through_hole": POCKET_THROUGH,
                   "placeholder": True},
        "placement": {"where": INSERT_END, "insert_at_end_y": CLEARANCE_PER_SIDE,
                      "open_area_length": round(CASE_RECESS_LENGTH - INSERT_WIDTH - CLEARANCE_PER_SIDE, 2)},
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


def fit_test_info():
    plate_w, plate_l, opens, holes, col_cx, row_cy, row_h, col_w = fit_test_layout()
    return {
        "plate": [round(plate_w, 2), round(plate_l, 2), FIT_PLATE_THICKNESS],
        "openings": [{"label": int(o[5]), "length": o[2] * 2, "width": o[3] * 2,
                      "corner_r": o[4], "cx": round(o[0], 2), "cy": round(o[1], 2),
                      "n_holes": int(o[6])} for o in opens],
        "label_holes": [(round(x, 2), round(y, 2)) for x, y in holes],
        "col_cx": [round(v, 2) for v in col_cx], "row_cy": [round(v, 2) for v in row_cy],
        "row_h": [round(v, 2) for v in row_h], "col_w": [round(v, 2) for v in col_w],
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
    if POCKET_THROUGH:
        raise SystemExit(
            "PROPOSAL STAGE: the through-hole insert mesh is not built yet. "
            "Drawings come first (python make_proposal_drawings.py); the STL "
            "will be generated after Will approves the drawings."
        )
    tris, st = build_insert_mesh()
    p1 = os.path.join(here, "iem_insert.stl")
    write_binary_stl(p1, tris)
    st["file_kb"] = round(os.path.getsize(p1) / 1024.0, 1)
    print("insert:", st)
    print("estimate:", print_estimate(st))

    tris2, st2 = build_fit_test_mesh()
    p2 = os.path.join(here, "fit_test.stl")
    write_binary_stl(p2, tris2)
    st2["file_kb"] = round(os.path.getsize(p2) / 1024.0, 1)
    print("fit   :", st2)
    print("fit layout:", fit_test_info()["plate"])


if __name__ == "__main__":
    main()
