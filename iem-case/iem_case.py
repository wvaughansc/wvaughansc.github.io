#!/usr/bin/env python3
"""
Parametric 3D-printable insert for Will Vaughan's custom IEM clamshell case.

Everything you may want to change is in the PARAMS block below.
Run:  python iem_case.py            (writes STL + STEP + params.json into ./files)
      python iem_case.py --outdir some_folder

The pocket outlines are PLACEHOLDERS. They are deliberately roomy rounded
"bean" shapes based on a guess, not on measurements. Measure the real IEMs,
then replace POCKET_OUTLINE_CONTROL (and the pocket depth / notch sizes) or
send the measurements back to regenerate the model.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import cadquery as cq

# =============================================================================
# PARAMS - edit here
# =============================================================================

PARAMS = {
    # --- Case interior (preliminary tape-measure values, mm) -----------------
    "case_length": 114.3,        # interior, hinge (back) to front
    "case_width": 88.9,          # interior, left to right
    "case_depth": 31.75,         # interior, bottom to lid seat (approx.)
    "case_clearance": 1.5,       # gap on every side of the insert (lift-out room)

    # --- Insert overall size (mm) --------------------------------------------
    "insert_width": 42.0,        # right-hand side strip of the case
    "insert_height": 22.0,       # low profile; must stay below case_depth - lid_clearance
    "lid_clearance": 2.5,        # minimum air gap kept above the insert
    "outer_corner_radius": 6.0,  # rounded outer corners in top view
    "outer_top_chamfer": 0.8,    # soft edge around the outer top rim (mm, 45 deg)
    "rim_chamfer": 0.0,          # optional top-edge chamfer on cut rims (0 = off)

    # --- Placeholder IEM pockets (mm) - ALL OF THIS IS A GUESS ---------------
    # The pocket shape is a closed smooth curve through these control points.
    # (u, v) = (across the insert, along the insert), origin at pocket centre.
    # v runs from -20 (front end) to +20 (back end); the widest bulge is on +u.
    # The second pocket is the mirror image (u -> -u), as left/right IEMs are.
    "pocket_control_points": [
        (0.0, 20.0), (8.0, 18.0), (11.0, 11.0), (13.4, 2.0),
        (13.2, -6.0), (10.5, -14.0), (5.0, -19.0), (-2.0, -20.0),
        (-8.5, -16.5), (-11.2, -9.0), (-12.0, 0.0), (-11.0, 9.5),
        (-7.5, 16.5),
    ],
    "pocket_depth": 16.0,        # recess depth from insert top (placeholder, roomy)
    "pocket_center_x": 25.9,     # pocket centre across the insert (shared)
    "pocket_end_margin": 12.0,   # solid material beyond each pocket at the insert ends
    "pocket_mirror": (True, False),  # (front pocket, back pocket): mirror bulge to -u
    "pocket_label": "PLACEHOLDER: about 25 x 40 x 16 mm deep, roomy",
    "floor_thickness": 6.0,      # material under the pockets = insert_height - pocket_depth

    # --- Open-top cable channel (left edge of the pockets) -------------------
    "channel_width": 7.0,        # fits braided IEM cables without pinching
    "channel_left_lip": 3.5,     # width of the low left wall strip
    "channel_depth": 8.0,        # from insert top to lowest point of rounded bottom
    "low_left_wall_height": 12.0,  # top of left lip; cable can lift out to the left
    "channel_wall": 3.0,         # material between channel and pocket edge (min)

    # --- Open-top connector doorway from each pocket to the channel ----------
    "connector_slot_width": 4.6,       # doorway width, open at the top
    "connector_slot_y_offset": 0.0,    # along-pocket offset from pocket centre
    "connector_slot_floor_z": 15.0,    # just above channel bottom (14.0) so cuts stay clean

    # --- Finger scoops at the free end of each pocket ------------------------
    "finger_scoop_width": 12.0,
    "finger_scoop_depth": 6.0,         # from insert top
    "finger_scoop_outside": 6.0,       # reaches this far beyond the pocket end
    "finger_scoop_inside": 4.0,        # reaches this far into the pocket

    # --- Fit-test gauge (print this first) -----------------------------------
    "gauge_size": 184.0,               # square plate, fits the 220 x 220 mm bed
    "gauge_thickness": 12.0,
    "gauge_pocket_depth": 8.0,         # shallow: just checks the footprint
    "gauge_corner_radius": 5.0,
    "gauge_top_chamfer": 0.8,
    "gauge_pip_radius": 1.6,
    "gauge_pip_height": 0.8,
    # (column offset, row offset, opening width, opening length, corner radius, pips)
    "gauge_pockets": [
        (-60.0, -37.0, 22.0, 34.0, 8.0, 1),
        (0.0, -37.0, 24.0, 37.0, 9.0, 2),
        (60.0, -37.0, 25.0, 40.0, 10.0, 3),   # same footprint as the insert placeholder
        (-60.0, 37.0, 26.0, 42.0, 10.0, 4),
        (0.0, 37.0, 27.0, 44.0, 10.0, 5),
        (60.0, 37.0, 28.0, 46.0, 11.0, 6),
    ],

    # --- Export settings ------------------------------------------------------
    "stl_linear_tolerance": 0.05,      # mm
    "stl_angular_tolerance": 0.12,     # radians
    "filament_diameter": 1.75,         # mm, for the filament estimate
    "filament_density": 1.27,          # g/cm3 (PETG)
}


# =============================================================================
# Derived values and checks
# =============================================================================

def derived(p: dict) -> dict:
    d = {}
    d["insert_length"] = round(p["case_length"] - 2.0 * p["case_clearance"], 3)
    d["pocket_floor_z"] = round(p["insert_height"] - p["pocket_depth"], 3)
    d["channel_x0"] = p["channel_left_lip"]
    d["channel_x1"] = round(p["channel_left_lip"] + p["channel_width"], 3)
    d["channel_xc"] = round(d["channel_x0"] + p["channel_width"] / 2.0, 3)
    d["channel_bottom_z"] = round(p["insert_height"] - p["channel_depth"], 3)
    d["channel_radius"] = round(p["channel_width"] / 2.0, 3)
    d["top_clearance_in_case"] = round(p["case_depth"] - p["insert_height"], 3)
    d["insert_x0_in_case_top_view"] = round(p["case_width"] - p["case_clearance"] - p["insert_width"], 3)
    d["insert_x1_in_case_top_view"] = round(p["case_width"] - p["case_clearance"], 3)
    d["left_open_width_in_case"] = round(p["case_width"] - 2.0 * p["case_clearance"] - p["insert_width"], 3)
    # Pocket centres, front (near y=0) then back.
    sample = catmull_rom_closed(p["pocket_control_points"], 24)
    u_min, u_max = min(u for u, _ in sample), max(u for u, _ in sample)
    v_min, v_max = min(v for _, v in sample), max(v for _, v in sample)
    half_len, near = v_max, -v_min
    pocket_span = half_len + near
    front_c = p["pocket_end_margin"] + near
    back_c = d["insert_length"] - p["pocket_end_margin"] - half_len
    d["pocket_centers_y"] = [round(front_c, 3), round(back_c, 3)]
    d["pocket_front_extent"] = round(front_c + v_min, 3)
    d["pocket_back_extent"] = round(back_c + v_max, 3)
    d["pocket_gap"] = round((back_c + v_min) - (front_c + v_max), 3)
    d["pocket_span_length"] = round(pocket_span, 3)
    d["pocket_span_width"] = round(u_max - u_min, 3)
    d["pocket_envelope_x"] = [round(p["pocket_center_x"] - abs(u_min), 3), round(p["pocket_center_x"] + abs(u_max), 3)]
    return d


def validate(p: dict, d: dict) -> None:
    errs = []
    if d["top_clearance_in_case"] < p["lid_clearance"]:
        errs.append("Insert is too tall for the case with the requested lid clearance.")
    if abs(p["floor_thickness"] - d["pocket_floor_z"]) > 0.01:
        errs.append("floor_thickness must equal insert_height - pocket_depth.")
    if p["insert_width"] >= p["case_width"] - 2.0 * p["case_clearance"] - 20.0:
        errs.append("Insert leaves too little open space on the left side.")
    if not (24.0 <= p["insert_width"] <= 46.0):
        errs.append("insert_width should stay between about 24 and 46 mm.")
    if d["channel_bottom_z"] <= p["low_left_wall_height"] - 0.5:
        errs.append("Low left wall should be lower than the channel bottom so cable can lift out.")
    if p["connector_slot_floor_z"] <= d["channel_bottom_z"] + 0.01:
        errs.append("Keep connector_slot_floor_z above the channel bottom (avoids overlapping floors).")
    if p["connector_slot_width"] >= p["channel_width"]:
        errs.append("Connector slot must be narrower than the channel.")
    # Pocket must fit between the channel wall and the insert's right edge.
    pocket_x0, pocket_x1 = d["pocket_envelope_x"]
    if pocket_x0 - d["channel_x1"] < p["channel_wall"] - 0.1:
        errs.append("Not enough wall between channel and pockets (increase channel_wall or shift pockets).")
    if pocket_x1 > p["insert_width"] - 1.5:
        errs.append("Pocket reaches the right edge of the insert.")
    if d["pocket_gap"] < 2.4:
        errs.append("Pockets are too close together; wall between them is under 2.4 mm.")
    if d["pocket_front_extent"] < 5.0 or d["insert_length"] - d["pocket_back_extent"] < 5.0:
        errs.append("Pocket end margin is too small for the finger scoop.")
    if max(d["insert_length"], p["insert_width"], p["gauge_size"]) > 218.0:
        errs.append("Part does not fit the 220 x 220 mm bed with margin.")
    if errs:
        raise ValueError("Parameter check failed:\n  - " + "\n  - ".join(errs))


# =============================================================================
# 2D helpers
# =============================================================================

def catmull_rom_closed(points, samples_per_segment=10):
    """Sample a closed Catmull-Rom (centripetal-ish uniform) spline through points."""
    pts = [(float(x), float(y)) for x, y in points]
    n = len(pts)
    out = []
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for s in range(samples_per_segment):
            t = s / float(samples_per_segment)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2.0 * p1[0]) + (-p0[0] + p2[0]) * t +
                       (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2 +
                       (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2.0 * p1[1]) + (-p0[1] + p2[1]) * t +
                       (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2 +
                       (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    return out


def pocket_outline_world(p: dict, pocket_index: int):
    """World-space (x, y) outline points for pocket 0 (front) or 1 (back)."""
    d = derived(p)
    cx = p["pocket_center_x"]
    cy = d["pocket_centers_y"][pocket_index]
    sign = -1.0 if p["pocket_mirror"][pocket_index] else 1.0
    local = catmull_rom_closed(p["pocket_control_points"], 12)
    return [(cx + sign * u, cy + v) for u, v in local]


def rounded_rect_cutter(cx, cy, width, length, radius, z0, height):
    """A vertical rounded-rectangle prism used as a cutting tool."""
    wp = (cq.Workplane("XY")
          .center(cx, cy)
          .rect(width, length)
          .extrude(height)
          .edges("|Z")
          .fillet(radius)
          .translate((0, 0, z0)))
    return wp


def stadium_cutter(x0, x1, yc, width, z0, height):
    """Stadium-shaped prism (rounded ends) between x0 and x1, centred on yc."""
    r = width / 2.0
    # Build as 2D face and extrude: rectangle + two circles.
    xa, xb = (x0 + r, x1 - r) if x1 > x0 else (x1 + r, x0 - r)
    rect = cq.Workplane("XY").center((xa + xb) / 2.0, yc).rect(abs(xb - xa), width).extrude(height)
    cyl_a = cq.Workplane("XY").center(x0, yc).circle(r).extrude(height)
    cyl_b = cq.Workplane("XY").center(x1, yc).circle(r).extrude(height)
    tool = rect.union(cyl_a).union(cyl_b)
    return tool.translate((0, 0, z0))


# =============================================================================
# Build: insert
# =============================================================================

def build_insert(p: dict = PARAMS) -> cq.Workplane:
    d = derived(p)
    W, L, H = p["insert_width"], d["insert_length"], p["insert_height"]

    # 1. Rounded slab with a soft outer top edge.
    body = (cq.Workplane("XY")
            .box(W, L, H, centered=(False, False, False))
            .edges("|Z").fillet(p["outer_corner_radius"]))
    if p["outer_top_chamfer"] > 0:
        body = body.faces(">Z").edges().chamfer(p["outer_top_chamfer"])

    cutters = []

    # 2. Two mirrored placeholder pockets.
    for i in range(2):
        pts = pocket_outline_world(p, i)
        pocket = (cq.Workplane("XY")
                  .polyline(pts).close()
                  .extrude(p["pocket_depth"] + 1.0)
                  .translate((0, 0, d["pocket_floor_z"])))
        cutters.append(pocket)

    # 3. Finger scoops at the free end of each pocket (front end of front
    #    pocket, back end of back pocket), depth measured from the top.
    scoop_z = H - p["finger_scoop_depth"]
    cy_front = d["pocket_centers_y"][0]
    cy_back = d["pocket_centers_y"][1]
    front_end = cy_front - d["pocket_span_length"] / 2.0
    back_end = cy_back + d["pocket_span_length"] / 2.0
    # The scoop cutter spans from inside the pocket to beyond its free end.
    for (end, direction) in ((front_end, -1.0), (back_end, 1.0)):
        y_a = end - direction * p["finger_scoop_inside"]
        y_b = end + direction * p["finger_scoop_outside"]
        y_mid = (y_a + y_b) / 2.0
        length = abs(y_b - y_a)
        scoop = rounded_rect_cutter(
            p["pocket_center_x"], y_mid, p["finger_scoop_width"], length,
            min(3.0, p["finger_scoop_width"] / 2.0 - 0.01, length / 2.0 - 0.01),
            scoop_z, p["finger_scoop_depth"] + 1.0)
        cutters.append(scoop)

    # 4. Open-top connector doorway from each pocket to the channel.
    slot_x_in = d["channel_xc"] - 1.0                    # starts inside the channel
    slot_x_end = p["pocket_center_x"]                    # ends inside the pocket
    for i in range(2):
        yc = d["pocket_centers_y"][i] + p["connector_slot_y_offset"]
        cutters.append(stadium_cutter(
            slot_x_in, slot_x_end, yc, p["connector_slot_width"],
            p["connector_slot_floor_z"], H - p["connector_slot_floor_z"] + 1.0))

    # 5. Open-top lengthwise cable channel: rounded (semicircular) bottom,
    #    open at both ends, plus a low strip on the left side.
    x0, x1, xc = d["channel_x0"], d["channel_x1"], d["channel_xc"]
    r = d["channel_radius"]
    zc = d["channel_bottom_z"] + r                 # centre of the semicircle
    chan_cyl = cq.Solid.makeCylinder(r, L + 2.0, cq.Vector(xc, -1.0, zc), cq.Vector(0, 1, 0))
    chan_top = cq.Solid.makeBox(p["channel_width"], L + 2.0, H + 1.0 - zc,
                                cq.Vector(x0, -1.0, zc))
    channel = cq.Workplane("XY").add(chan_cyl).union(cq.Workplane("XY").add(chan_top))
    cutters.append(channel)

    # Low left wall: remove the upper part of the strip left of the channel.
    left_cut = cq.Workplane("XY").box(
        p["channel_left_lip"] + 1.0, L + 2.0, H + 1.0 - p["low_left_wall_height"],
        centered=False).translate((-1.0, -1.0, p["low_left_wall_height"]))
    cutters.append(left_cut)

    for c in cutters:
        body = body.cut(c)

    # Optional: soften the cut rims on the top surface only.
    if p["rim_chamfer"] > 0:
        try:
            top_edges = [e for e in body.edges().vals() if abs(e.Center().z - H) < 1e-5]
            body = body.newObject(top_edges).chamfer(p["rim_chamfer"])
        except Exception as exc:  # pragma: no cover - safety fallback
            print("WARNING: rim chamfer skipped:", exc)

    return body.clean()


# =============================================================================
# Build: fit-test gauge
# =============================================================================

def build_gauge(p: dict = PARAMS) -> cq.Workplane:
    S, T = p["gauge_size"], p["gauge_thickness"]
    body = (cq.Workplane("XY").box(S, S, T, centered=(True, True, False))
            .edges("|Z").fillet(p["gauge_corner_radius"]))
    if p["gauge_top_chamfer"] > 0:
        body = body.faces(">Z").edges().chamfer(p["gauge_top_chamfer"])

    z_floor = T - p["gauge_pocket_depth"]
    pips = []
    for (cx, cy, w, l, r, count) in p["gauge_pockets"]:
        body = body.cut(rounded_rect_cutter(cx, cy, w, l, r, z_floor, p["gauge_pocket_depth"] + 1.0))
        # Tactile pip label: one pip per opening number, under the opening.
        y_pip = cy - l / 2.0 - 9.0
        spacing = 5.0
        x_start = cx - (count - 1) * spacing / 2.0
        for k in range(count):
            pip = cq.Solid.makeCylinder(
                p["gauge_pip_radius"], p["gauge_pip_height"] + 0.2,
                cq.Vector(x_start + k * spacing, y_pip, T - 0.2), cq.Vector(0, 0, 1))
            pips.append(pip)

    for pip in pips:
        body = body.union(cq.Workplane("XY").add(pip))
    return body.clean()


# =============================================================================
# Export
# =============================================================================

def _solid_stats(shape) -> dict:
    sw = cq.Workplane("XY").add(shape)
    solids = sw.solids().vals()
    bb = sw.val().BoundingBox()
    return {
        "solid_count": len(solids),
        "volume_mm3": round(sw.val().Volume(), 1),
        "bbox_mm": {
            "x": round(bb.xlen, 3), "y": round(bb.ylen, 3), "z": round(bb.zlen, 3),
            "xmin": round(bb.xmin, 3), "xmax": round(bb.xmax, 3),
            "ymin": round(bb.ymin, 3), "ymax": round(bb.ymax, 3),
            "zmin": round(bb.zmin, 3), "zmax": round(bb.zmax, 3),
        },
    }


def _filament_estimate(volume_mm3: float, p: dict) -> dict:
    # 100% solid volume converted to filament length and mass; real prints use
    # 2-3 walls + 15-25% infill and will use less than this.
    area = math.pi * (p["filament_diameter"] / 2.0) ** 2
    length_m = volume_mm3 / area / 1000.0
    mass_g = volume_mm3 / 1000.0 * p["filament_density"]
    return {"if_100pct_solid_filament_m": round(length_m, 2), "if_100pct_solid_mass_g": round(mass_g, 1)}


def export_all(p: dict = PARAMS, outdir: Path | None = None, verbose: bool = True) -> dict:
    d = derived(p)
    validate(p, d)
    here = Path(__file__).resolve().parent
    out = Path(outdir) if outdir is not None else here / "files"
    out.mkdir(parents=True, exist_ok=True)

    insert = build_insert(p)
    gauge = build_gauge(p)

    insert_stl = out / "iem_case_insert_placeholder_v1.stl"
    insert_step = out / "iem_case_insert_placeholder_v1.step"
    gauge_stl = out / "fit_test_gauge.stl"
    gauge_step = out / "fit_test_gauge.step"

    tol = p["stl_linear_tolerance"]
    ang = p["stl_angular_tolerance"]
    cq.exporters.export(insert, str(insert_stl), exportType="STL", tolerance=tol, angularTolerance=ang)
    cq.exporters.export(insert, str(insert_step), exportType="STEP")
    cq.exporters.export(gauge, str(gauge_stl), exportType="STL", tolerance=tol, angularTolerance=ang)
    cq.exporters.export(gauge, str(gauge_step), exportType="STEP")

    ist, gst = _solid_stats(insert.val()), _solid_stats(gauge.val())

    # Add measured extents to the derived block (what the exported solid really is).
    d["measured_insert_bbox"] = ist["bbox_mm"]
    d["measured_pocket_span_width"] = d["pocket_span_width"]
    d["measured_pocket_span_length"] = d["pocket_span_length"]
    d["pocket_outline_bounds_local"] = {
        "u_min": round(min(u for u, _ in catmull_rom_closed(p["pocket_control_points"], 12)), 2),
        "u_max": round(max(u for u, _ in catmull_rom_closed(p["pocket_control_points"], 12)), 2),
        "v_min": round(min(v for _, v in catmull_rom_closed(p["pocket_control_points"], 12)), 2),
        "v_max": round(max(v for _, v in catmull_rom_closed(p["pocket_control_points"], 12)), 2),
    }
    info = {
        "project": "iem-case insert - PLACEHOLDER FIT PROTOTYPE v1",
        "units": "mm",
        "generated_by": "iem_case.py",
        "placeholder_notice": (
            "Pocket shapes and depth are deliberately roomy placeholders. They are NOT the "
            "final IEM shape. Print fit_test_gauge.stl first, then measure the real IEMs."
        ),
        "params": p,
        "derived": d,
        "stats": {
            "insert": {**ist, **_filament_estimate(ist["volume_mm3"], p)},
            "fit_test_gauge": {**gst, **_filament_estimate(gst["volume_mm3"], p)},
        },
        "files": {
            "insert_stl": insert_stl.name,
            "insert_step": insert_step.name,
            "gauge_stl": gauge_stl.name,
            "gauge_step": gauge_step.name,
        },
    }
    (here / "params.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")

    if verbose:
        print("Insert bbox:", ist["bbox_mm"])
        print("Insert solids:", ist["solid_count"], "volume mm3:", ist["volume_mm3"])
        print("Gauge bbox:", gst["bbox_mm"])
        print("Gauge solids:", gst["solid_count"], "volume mm3:", gst["volume_mm3"])
        print("Wrote:", insert_stl, insert_step, gauge_stl, gauge_step, sep="\n  ")
    return info


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--outdir", type=Path, default=None, help="folder for STL/STEP files (default: ./files)")
    ap.add_argument("--info", action="store_true", help="print the derived values and exit")
    args = ap.parse_args()
    if args.info:
        d = derived(PARAMS)
        validate(PARAMS, d)
        print(json.dumps({"params": PARAMS, "derived": d}, indent=2))
        return
    export_all(PARAMS, args.outdir)


if __name__ == "__main__":
    main()
