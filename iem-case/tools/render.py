#!/usr/bin/env python3
"""Render the insert alone and an illustrative in-case concept image."""
from __future__ import annotations
import argparse, json, math, sys, time
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import swrender as sw
from swrender import Mesh, Camera, render, merge, bg_gradient_dark, bg_gradient_case

IEM = Path(__file__).resolve().parents[1]
IMAGES = IEM / "images"
INFO = json.loads((IEM / "params.json").read_text())
P, D = INFO["params"], INFO["derived"]
import matplotlib
_FONTDIR = Path(matplotlib.get_data_path()) / "fonts/ttf"
FONT = _FONTDIR / "DejaVuSans.ttf"
FONT_BOLD = _FONTDIR / "DejaVuSans-Bold.ttf"


def font(size, bold=False):
    try:
        return ImageFont.truetype(str(FONT_BOLD if bold else FONT), size)
    except Exception:
        return ImageFont.load_default()


def caption(img, title, subtitle, color=(232, 238, 244), sub_color=(150, 168, 186)):
    d = ImageDraw.Draw(img, "RGBA")
    W, H = img.size
    # subtle dark strip for readability
    strip = Image.new("RGBA", (W, 88), (0, 0, 0, 0))
    sd = ImageDraw.Draw(strip)
    for i in range(88):
        a = int(150 * (i / 88.0) ** 1.4)
        sd.line([(0, 88 - 1 - i), (W, 88 - 1 - i)], fill=(5, 8, 12, a))
    img.paste(Image.alpha_composite(img.crop((0, H - 88, W, H)).convert("RGBA"), strip).convert("RGB"), (0, H - 88))
    d = ImageDraw.Draw(img, "RGBA")
    d.text((36, H - 68), title, font=font(27, True), fill=color + (242,))
    d.text((38, H - 32), subtitle, font=font(17, False), fill=sub_color + (240,))
    return img


# =============================================================================
# 1. Insert alone
# =============================================================================
def render_insert(out_png: Path, size=(1600, 1100), ss=2):
    t0 = time.time()
    tm = trimesh.load(IEM / "files/iem_case_insert_placeholder_v1.stl", force="mesh", process=True)
    V = np.asarray(tm.vertices, float) - np.array([P["insert_width"] / 2, D["insert_length"] / 2, 0.0])
    F = np.asarray(tm.faces, int)
    FN = sw.smooth_normals_by_angle(V, F, 32.0)
    insert = Mesh(V=V, F=F, FN=FN, color=np.array([0.105, 0.53, 0.60]), spec=0.38, shine=42.0, name="insert")
    eye = np.array([-122.0, -176.0, 160.0])
    target = np.array([0.0, 6.0, 1.0])
    cam = Camera(eye=eye, target=target, fov_deg=27.0)
    img = render([insert], size[0], size[1], cam, bg_fn=bg_gradient_dark, ss=ss,
                 shadow_meshes=[insert], shadow_strength=0.62, verbose=True)
    caption(img, "IEM CASE INSERT — placeholder fit prototype v1",
            "42 × 111.3 × 22 mm  •  pockets are roomy guesses, not the final IEM shape  •  teal = printed part")
    img.save(out_png, optimize=True)
    print(f"wrote {out_png} in {time.time() - t0:.1f}s")


# =============================================================================
# 2. In-case illustration
# =============================================================================
def rounded_prism(w, h, r, z0, z1, side_color, top_color, bottom_color, n=10, name=""):
    """Rounded-rectangle prism with per-face colours (4 corner arcs)."""
    out = sw.rounded_rect_outline(w, h, r, n=n)
    m = len(out)
    V = np.vstack([np.column_stack([out, np.full(m, z0)]), np.column_stack([out, np.full(m, z1)]),
                   [[0, 0, z0]], [[0, 0, z1]]])
    F = []; C = []
    for k in range(m):
        a = k; b = (k + 1) % m; c = m + (k + 1) % m; d = m + k
        F.append([a, b, c]); C.append(side_color)
        F.append([a, c, d]); C.append(side_color)
    cb = 2 * m; ct = 2 * m + 1
    for k in range(m):
        F.append([cb, (k + 1) % m, k]); C.append(bottom_color)
        F.append([ct, m + k, m + (k + 1) % m]); C.append(top_color)
    F = np.array(F, int); C = np.array(C, float)
    FN = sw.smooth_normals_by_angle(V, F, 28.0)
    return Mesh(V=V, F=F, FN=FN, color=C, spec=0.34, shine=42.0, name=name)


def make_case_base(interior_hw, interior_hl, wall, bottom, rim_z, floor_color):
    ow, oh = 2 * (interior_hw + wall), 2 * (interior_hl + wall)
    outer = sw.rounded_rect_outline(ow, oh, 10.0, n=10)
    inner = sw.rounded_rect_outline(2 * interior_hw, 2 * interior_hl, 6.0, n=10)
    m = len(outer)
    V = np.vstack([
        np.column_stack([outer, np.zeros(m)]),          # 0 outer bottom
        np.column_stack([outer, np.full(m, rim_z)]),    # 1 outer top
        np.column_stack([inner, np.full(m, rim_z)]),    # 2 inner top
        np.column_stack([inner, np.full(m, bottom)]),   # 3 inner floor edge
    ])
    F = []; C = []
    c_wall = np.array([0.095, 0.115, 0.14])
    c_rim = np.array([0.29, 0.33, 0.38])
    c_in = np.array([0.15, 0.18, 0.215])
    for k in range(m):
        k2 = (k + 1) % m
        # outer wall
        F += [[k, k2, m + k2], [k, m + k2, m + k]]; C += [c_wall, c_wall]
        # rim
        F += [[m + k, m + k2, 2 * m + k2], [m + k, 2 * m + k2, 2 * m + k]]; C += [c_rim, c_rim]
        # inner wall
        F += [[2 * m + k, 2 * m + k2, 3 * m + k2], [2 * m + k, 3 * m + k2, 3 * m + k]]; C += [c_in, c_in]
    # floor: fan from centre, at z=bottom+0.02
    cf = len(V)
    V = np.vstack([V, [[0, 0, bottom + 0.02]]])
    for k in range(m):
        k2 = (k + 1) % m
        F.append([cf, 3 * m + k, 3 * m + k2]); C.append(np.array(floor_color))
    F = np.array(F, int); C = np.array(C, float)
    # mixed smooth normals by angle 28
    FN = sw.smooth_normals_by_angle(V, F, 28.0)
    return Mesh(V=V, F=F, FN=FN, color=C, spec=0.38, shine=48.0, name="case_base")


def make_holed_floor(interior_hw, interior_hl, z, color, r=6.0, n=10):
    out = sw.rounded_rect_outline(2 * interior_hw - 0.15, 2 * interior_hl - 0.15, r, n=n)
    m = len(out)
    V = np.vstack([np.column_stack([out, np.full(m, z)]), [[0, 0, z]]])
    F = []
    for k in range(m):
        F.append([m, k, (k + 1) % m])
    F = np.array(F, int)
    FN = sw.smooth_normals_by_angle(V, F, 30.0)
    return Mesh(V=V, F=F, FN=FN, color=np.asarray(color, float), spec=0.16, shine=12.0, double_sided=True, name="floor")


def make_iem(front: bool, x0: float, y_front: float, y_back: float, sign: float):
    """One illustrative custom IEM sitting in its pocket. sign = +1 bulge right, -1 bulge left."""
    yc = (y_front if front else y_back)
    meshes = []
    amber = np.array([0.76, 0.39, 0.11])
    amber_dark = np.array([0.44, 0.23, 0.08])
    navy = np.array([0.055, 0.13, 0.26])
    copper = np.array([0.86, 0.58, 0.24])
    teal = np.array([0.15, 0.60, 0.66])
    tip = np.array([0.60, 0.70, 0.77])
    silver = np.array([0.76, 0.79, 0.82])
    body_c = np.array([x0 + 0.8 * sign, yc, 28.3])
    Rz = sw.rot_z(math.radians(-12.0 * sign))
    # translucent amber shell (main + ear-side lobe)
    meshes.append(sw.ellipsoid((9.8, 14.2, 8.6), center=body_c, subdiv=4, color=amber, R=Rz, spec=0.62, shine=65.0, name="shell"))
    meshes.append(sw.ellipsoid((6.2, 8.0, 6.4), center=body_c + np.array([-6.8 * sign, 4.0, -1.0]), subdiv=3, color=amber, R=Rz, spec=0.62, shine=60.0, name="shell_lobe"))
    # faceplate + inlay
    fpc = body_c + np.array([0.0, 0.0, 7.7])
    meshes.append(sw.ellipsoid((8.7, 12.9, 1.9), center=fpc, subdiv=4, color=navy, R=Rz, spec=0.85, shine=85.0, name="faceplate"))
    meshes.append(sw.ellipsoid((6.0, 8.9, 0.9), center=fpc + np.array([0.2, 0.0, 1.05]), subdiv=3, color=copper, R=Rz, spec=0.75, shine=75.0, name="inlay"))
    meshes.append(sw.ellipsoid((2.1, 3.2, 0.65), center=fpc + np.array([-1.8, 1.5, 1.75]), subdiv=3, color=teal, R=Rz, spec=0.7, shine=70.0, name="inlay_dot"))
    meshes.append(sw.ellipsoid((1.1, 1.7, 0.55), center=fpc + np.array([1.8, -2.4, 1.65]), subdiv=2, color=np.array([0.9, 0.85, 0.72]), R=Rz, spec=0.7, shine=70.0, name="inlay_dot2"))
    # nozzle + ear tip pointing toward the gap between the two IEMs
    ydir = 1.0 if front else -1.0
    axis = np.array([-0.14 * sign, ydir * 1.0, 0.26]); axis /= np.linalg.norm(axis)
    start = body_c + np.array([1.8 * sign, 8.4 * ydir, 1.2])
    n_center = start + axis * 4.2
    meshes.append(sw.cylinder(2.5, 9.0, center=n_center, axis=axis, segments=28, color=amber_dark, spec=0.5, shine=45.0, bevel=0.35, name="nozzle"))
    t_center = start + axis * 10.2
    meshes.append(sw.ellipsoid((3.7, 3.0, 3.9), center=t_center, subdiv=3, color=tip, spec=0.42, shine=30.0, name="eartip"))
    meshes.append(sw.cylinder(2.9, 1.8, center=start + axis * 8.0, axis=axis, segments=28, color=np.array([0.66, 0.74, 0.80]), spec=0.45, shine=35.0, bevel=0.3, name="tip_collar"))
    # 2-pin connector on the outer/upper side
    conn = body_c + np.array([3.2 * sign, -8.0 * ydir, 8.2])
    caxis = np.array([0.28 * sign, -0.30 * ydir, 0.92]); caxis /= np.linalg.norm(caxis)
    meshes.append(sw.cylinder(2.7, 5.2, center=conn, axis=caxis, segments=28, color=silver, spec=0.85, shine=80.0, bevel=0.45, name="connector"))
    meshes.append(sw.cylinder(3.2, 2.2, center=conn + caxis * 3.4, axis=caxis, segments=28, color=np.array([0.16, 0.18, 0.21]), spec=0.45, shine=40.0, bevel=0.3, name="strain_relief"))
    start_cable = conn + caxis * 4.6
    return meshes, start_cable


def make_cable(points, coil_center, rx, ry, start_angle_deg, turns, shrink=0.82, z_coil=5.3, name="cable"):
    P0 = list(points)
    n_steps = int(round(turns * 360.0 / 36.0))
    for k in range(n_steps + 1):
        th = math.radians(start_angle_deg) + math.radians(turns * 360.0) * (k / n_steps)
        rr = 1.0 - (1.0 - shrink) * (k / n_steps)
        P0.append((coil_center[0] + rr * rx * math.cos(th), coil_center[1] + rr * ry * math.sin(th), z_coil))
    dense = sw.catmull_rom(P0, samples_per_segment=12, closed=False)
    cable = sw.tube(dense, radius=2.05, sides=14, color=np.array([0.60, 0.63, 0.67]), spec=0.52, shine=36.0, name=name)
    return cable


def render_case(out_png: Path, size=(1600, 1200), ss=2):
    t0 = time.time()
    hw, hl = P["case_width"] / 2.0, P["case_length"] / 2.0       # 44.45, 57.15
    wall, bottom = 3.0, 2.5
    rim_z = bottom + P["case_depth"]                                # 34.25
    floor_z = bottom + 0.06

    meshes = []
    case_base = make_case_base(hw, hl, wall, bottom, rim_z, floor_color=(0.27, 0.32, 0.37))
    meshes.append(case_base)
    meshes.append(make_holed_floor(hw, hl, floor_z, color=(0.27, 0.32, 0.37)))

    # --- open lid behind the hinge (rotated about the back rim) ---
    lid_w, lid_l, lid_t = 2 * (hw + wall), 2 * (hl + wall), 5.0
    hinge_y = hl + wall
    hinge = np.array([0.0, hinge_y, rim_z])
    theta = math.radians(-104.0)
    Rl = sw.rot_x(theta)
    # rounded_prism is centred at origin; shift closed-pose lid so its back edge is at hinge_y
    shift = np.array([0.0, hinge_y - lid_l / 2.0, rim_z])
    hull = rounded_prism(lid_w, lid_l, 10.0, 0.0, lid_t, side_color=(0.085, 0.105, 0.13), top_color=(0.085, 0.105, 0.13), bottom_color=(0.17, 0.205, 0.25), n=10, name="lid")
    hull = sw.transform_mesh(hull, R=Rl, t=hinge + Rl @ (shift - hinge))
    meshes.append(hull)
    # inset liner on the inside face of the lid (visible when open)
    liner = rounded_prism(lid_w - 14.0, lid_l - 14.0, 8.0, -0.9, 0.0, side_color=(0.15, 0.185, 0.23), top_color=(0.15, 0.185, 0.23), bottom_color=(0.15, 0.185, 0.23), n=10, name="lid_liner")
    liner_shift = np.array([0.0, hinge_y - lid_l / 2.0, rim_z])
    liner = sw.transform_mesh(liner, R=Rl, t=hinge + Rl @ (liner_shift - hinge))
    meshes.append(liner)
    # a few raised ribs on the lid liner so the open lid reads as a real molded case
    for (yoff, rw) in ((-13.0, 34.0), (-7.0, 42.0), (-1.0, 46.0)):
        rib = rounded_prism(rw, 2.8, 1.25, -1.28, -0.86, side_color=(0.21, 0.25, 0.30), top_color=(0.21, 0.25, 0.30), bottom_color=(0.21, 0.25, 0.30), n=6, name="lid_rib")
        rib_shift = np.array([0.0, hinge_y - lid_l / 2.0 + yoff, rim_z])
        rib = sw.transform_mesh(rib, R=Rl, t=hinge + Rl @ (rib_shift - hinge))
        meshes.append(rib)
    # hinge barrels
    for hx in (-34.0, 0.0, 34.0):
        meshes.append(sw.cylinder(3.0, 9.0, center=(hx, hinge_y + 1.1, rim_z + 0.5), axis=(1, 0, 0), segments=24,
                                  color=np.array([0.16, 0.18, 0.21]), spec=0.6, shine=50.0, bevel=0.4, name="hinge"))

    # --- insert on the right side ---
    ins_x0 = hw - P["case_clearance"] - P["insert_width"]     # 0.95
    ins_y0 = -hl + P["case_clearance"]                        # -55.65
    ins_z0 = bottom + 0.08
    tm = trimesh.load(IEM / "files/iem_case_insert_placeholder_v1.stl", force="mesh", process=True)
    V = np.asarray(tm.vertices, float) + np.array([ins_x0, ins_y0, ins_z0])
    F = np.asarray(tm.faces, int)
    FN = sw.smooth_normals_by_angle(V, F, 32.0)
    meshes.append(Mesh(V=V, F=F, FN=FN, color=np.array([0.115, 0.54, 0.61]), spec=0.38, shine=42.0, name="insert"))
    ins_top = ins_z0 + P["insert_height"]
    chan_x = ins_x0 + D["channel_xc"]
    chan_floor_z = ins_z0 + D["channel_bottom_z"]
    cable_r = 2.2
    cable_z = chan_floor_z + cable_r + 0.15

    # --- IEMs ---
    px = ins_x0 + P["pocket_center_x"]
    yf = ins_y0 + D["pocket_centers_y"][0]
    yb = ins_y0 + D["pocket_centers_y"][1]
    iem_front, c_start_f = make_iem(True, px, yf, yb, sign=-1.0)
    iem_back, c_start_b = make_iem(False, px, yf, yb, sign=1.0)
    meshes += iem_front + iem_back

    # --- cables: connector -> open doorway -> channel -> over low left wall -> coil in open compartment ---
    cf = [
        tuple(c_start_f + np.array([0.0, 0.0, 0.2])),
        (30.3, -32.2, 43.0), (25.7, -26.6, 43.8), (18.5, -23.7, 40.2),
        (12.4, -23.6, 33.0), (9.0, -23.1, 25.0), (chan_x, -23.9, cable_z),
        (chan_x, -34.0, cable_z), (chan_x, -42.0, cable_z),
        (5.2, -46.2, 21.0), (0.4, -49.2, 18.2), (-5.5, -50.0, 9.4), (-12.5, -48.6, 5.6),
    ]
    cable_front = make_cable(cf, coil_center=(-25.5, -29.0), rx=13.5, ry=17.2, start_angle_deg=-62.0, turns=2.30, z_coil=5.4, name="cable_front")
    meshes.append(cable_front)

    cb = [
        tuple(c_start_b + np.array([0.0, 0.0, 0.2])),
        (30.3, 32.2, 43.0), (25.7, 26.5, 43.8), (18.5, 23.9, 40.2),
        (12.4, 23.7, 33.0), (9.0, 23.0, 25.0), (chan_x, 23.0, cable_z),
        (chan_x, 16.0, cable_z), (chan_x, 9.2, cable_z),
        (5.2, 5.2, 21.0), (0.4, 2.2, 18.2), (-5.5, 1.4, 9.4), (-11.5, 2.4, 5.6),
    ]
    cable_back = make_cable(cb, coil_center=(-25.5, 16.5), rx=13.5, ry=16.8, start_angle_deg=-72.0, turns=2.30, z_coil=5.4, name="cable_back")
    meshes.append(cable_back)

    # --- silica packet ---
    def place_flat(m, cx, cy, z, deg, name=""):
        R = sw.rot_z(math.radians(deg))
        return sw.transform_mesh(m, R=R, t=np.array([cx, cy, z]))
    packet = rounded_prism(22.0, 14.0, 3.2, 0.0, 3.8, side_color=(0.72, 0.76, 0.79), top_color=(0.90, 0.93, 0.95), bottom_color=(0.72, 0.76, 0.79), n=8, name="packet")
    packet.spec = 0.28; packet.shine = 22.0
    meshes.append(place_flat(packet, -31.0, 45.2, bottom + 0.05, -16.0))
    stripe = rounded_prism(15.0, 5.2, 2.2, 3.8, 4.15, side_color=(0.14, 0.36, 0.55), top_color=(0.16, 0.42, 0.63), bottom_color=(0.14, 0.36, 0.55), n=8, name="packet_label")
    meshes.append(place_flat(stripe, -31.0, 45.2, bottom + 0.05, -16.0))
    stripe2 = rounded_prism(8.5, 1.5, 0.7, 4.15, 4.35, side_color=(0.84, 0.88, 0.9), top_color=(0.88, 0.92, 0.94), bottom_color=(0.84, 0.88, 0.9), n=6, name="packet_label2")
    meshes.append(place_flat(stripe2, -31.0, 45.2, bottom + 0.05, -16.0))

    # --- small round accessory puck between the coils ---
    puck_c = (-37.6, -6.3, bottom + 3.3)
    meshes.append(sw.cylinder(6.6, 6.4, center=puck_c, axis=(0, 0, 1), segments=36, color=np.array([0.78, 0.53, 0.16]), spec=0.35, shine=32.0, bevel=0.8, name="puck"))
    meshes.append(sw.cylinder(6.2, 1.4, center=(puck_c[0], puck_c[1], puck_c[2] + 3.85), axis=(0, 0, 1), segments=36, color=np.array([0.90, 0.69, 0.30]), spec=0.4, shine=38.0, bevel=0.5, name="puck_lid"))

    eye = np.array([-96.0, -250.0, 330.0])
    target = np.array([-2.0, 22.0, 35.0])
    cam = Camera(eye=eye, target=target, fov_deg=37.0)
    img = render(meshes, size[0], size[1], cam, bg_fn=bg_gradient_case, ss=ss,
                 shadow_meshes=None, shadow_strength=0.0, verbose=True)
    caption(img, "Illustrative concept — insert in the open case (hinge at back)",
            "Placeholder pockets  •  IEMs, cable, silica packet and accessory are drawn for illustration only")
    img.save(out_png, optimize=True)
    print(f"wrote {out_png} in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--which", choices=["insert", "case", "both"], default="both")
    ap.add_argument("--ss", type=int, default=2)
    ap.add_argument("--small", action="store_true", help="quick low-res test")
    args = ap.parse_args()
    if args.small:
        if args.which in ("insert", "both"):
            render_insert(IMAGES / "_test_insert.png", size=(1000, 690), ss=1)
        if args.which in ("case", "both"):
            render_case(IMAGES / "_test_case.png", size=(1000, 750), ss=1)
    else:
        if args.which in ("insert", "both"):
            render_insert(IMAGES / "render_insert.png", size=(1600, 1100), ss=args.ss)
        if args.which in ("case", "both"):
            render_case(IMAGES / "render_in_case.png", size=(1600, 1200), ss=args.ss)
