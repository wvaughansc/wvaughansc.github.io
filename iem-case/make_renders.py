#!/usr/bin/env python3
"""
make_renders.py - pictures for the IEM case insert.

Writes two JPEG files next to this script:
    render_insert.jpg           the insert on its own
    render_in_case.jpg          ILLUSTRATIVE: insert in the case with IEMs and cable

Rendering is done with a small NumPy z-buffer (no 3D library needed).
"""

import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import iem_case as P  # noqa: E402


# ---------------------------------------------------------------------------
# camera / rasteriser
# ---------------------------------------------------------------------------

def _unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


class Camera:
    def __init__(self, eye, target, up=(0.0, 0.0, 1.0), fov_deg=28.0):
        self.eye = np.asarray(eye, dtype=float)
        self.f = _unit(np.asarray(target, dtype=float) - self.eye)
        self.r = _unit(np.cross(self.f, np.asarray(up, dtype=float)))
        self.u = np.cross(self.r, self.f)
        self.focal = 1.0 / np.tan(np.radians(fov_deg) / 2.0)


def corner_normals(tris, angle_deg=74.0):
    """Per-corner normals; smoothed only across gentle angles (sharp creases stay sharp)."""
    T = len(tris)
    fn = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    area = np.linalg.norm(fn, axis=1)
    fn = fn / np.maximum(area[:, None], 1e-12)
    flat = tris.reshape(-1, 3)
    uniq, inv = np.unique(np.round(flat, 5), axis=0, return_inverse=True)
    vid = inv.reshape(T, 3)
    # vertex -> incident faces
    order = np.argsort(vid.ravel(), kind="stable")
    cv = vid.ravel()[order]
    cf = (np.arange(3 * T) // 3)[order]
    starts = np.searchsorted(cv, np.arange(len(uniq)))
    ends = np.searchsorted(cv, np.arange(len(uniq)), side="right")
    cos_t = np.cos(np.radians(angle_deg))
    out = np.zeros((T, 3, 3))
    for f in range(T):
        nf = fn[f]
        for k in range(3):
            v = vid[f, k]
            inc = cf[starts[v]:ends[v]]
            g = fn[inc]
            same = (g @ nf) > cos_t
            w = area[inc][same]
            nn = (g[same] * w[:, None]).sum(axis=0)
            ln = np.linalg.norm(nn)
            out[f, k] = nn / ln if ln > 1e-12 else nf
    return out


def render(tris, colors, cam, W, H, lights, bg_top, bg_bot, shadows=None,
           shadow_mul=0.72, cull=True, ambient=0.42, shininess=28.0, spec_strength=0.12,
           smooth=True):
    """Z-buffer render with smooth (Gouraud) shading.

    tris   (T,3,3)  triangles
    colors (T,3)    base colour per triangle (0..1)
    cam    Camera
    lights list of (direction_to_light, intensity)
    shadows optional (S,3,3) triangles that cast a shadow on z = 0
    Returns float RGB array (H, W, 3) in 0..1.
    """
    yy = np.linspace(0.0, 1.0, H)[:, None, None]
    img = (1.0 - yy) * np.asarray(bg_top)[None, None, :] + yy * np.asarray(bg_bot)[None, None, :]
    img = np.broadcast_to(img, (H, W, 3)).astype(np.float32).copy()
    zbuf = np.full((H, W), np.inf, dtype=np.float32)

    focal = cam.focal * 0.5 * H
    cx, cy = 0.5 * W, 0.5 * H

    def project(pts):
        v = pts - cam.eye
        z = v @ cam.f
        sx = cx + focal * (v @ cam.r) / z
        sy = cy - focal * (v @ cam.u) / z
        return sx, sy, z

    def raster(s, col, zb, cbuf, alpha=1.0):
        """s = (3,3) screen triangle (x, y, z); col = (3,) or (3,3) corner colours."""
        x0, y0, z0 = s[0]
        x1, y1, z1 = s[1]
        x2, y2, z2 = s[2]
        minx = int(max(np.floor(min(x0, x1, x2)), 0))
        maxx = int(min(np.ceil(max(x0, x1, x2)), W - 1))
        miny = int(max(np.floor(min(y0, y1, y2)), 0))
        maxy = int(min(np.ceil(max(y0, y1, y2)), H - 1))
        if minx > maxx or miny > maxy:
            return
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            return
        xs = np.arange(minx, maxx + 1, dtype=np.float32) + 0.5
        ys = np.arange(miny, maxy + 1, dtype=np.float32) + 0.5
        X, Y = np.meshgrid(xs, ys)
        w0 = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) / area
        w1 = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) / area
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not inside.any():
            return
        iz = w0 / z0 + w1 / z1 + w2 / z2
        z = 1.0 / np.maximum(iz, 1e-9)
        sub = zb[miny:maxy + 1, minx:maxx + 1]
        m = inside & (z < sub)
        if not m.any():
            return
        sub[m] = z[m]
        dst = cbuf[miny:maxy + 1, minx:maxx + 1]
        if col.ndim == 1:
            c = np.asarray(col, dtype=np.float32)
            if alpha >= 1.0:
                dst[m] = c
            else:
                dst[m] = dst[m] * (1.0 - alpha) + c[None, :] * alpha
        else:
            mix = w0[..., None] * col[0] + w1[..., None] * col[1] + w2[..., None] * col[2]
            dst[m] = mix[m]

    # ---- shadows first (on the floor plane z ~ 0) ----
    if shadows is not None and len(shadows):
        sx, sy, sz = project(shadows)
        tri_s = np.stack([sx, sy, sz], axis=-1)
        for t in tri_s:
            raster(t, np.array([1.0, 1.0, 1.0]), zbuf, img, alpha=1.0 - shadow_mul)
        zf = np.isfinite(zbuf)
        if zf.any():
            blur = np.asarray(Image.fromarray(np.clip(img * 255, 0, 255).astype(np.uint8)).filter(
                ImageFilter.GaussianBlur(2.6)), dtype=np.float32) / 255.0
            img = np.where(zf[:, :, None], blur, img)
        zbuf[:] = np.inf

    # ---- triangles ----
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = n / np.maximum(ln, 1e-12)
    cen = tris.mean(axis=1)
    view = cam.eye[None, :] - cen
    view = view / np.linalg.norm(view, axis=1, keepdims=True)
    facing = np.einsum("ij,ij->i", n, view)
    keep = ln[:, 0] > 1e-10
    if cull:
        keep &= facing > -1e-6
    sx, sy, sz = project(tris)
    keep &= np.all(sz > 0.05, axis=1)
    keep &= (sx.max(axis=1) >= 0) & (sx.min(axis=1) <= W) & (sy.max(axis=1) >= 0) & (sy.min(axis=1) <= H)
    idx = np.where(keep)[0]
    if len(idx) == 0:
        return img
    sub = tris[idx]
    if smooth:
        Nc = corner_normals(sub)
        vdir = view[idx][:, None, :]
        diff = np.full((len(idx), 3), ambient, dtype=np.float32)
        spec = np.zeros((len(idx), 3), dtype=np.float32)
        for ldir, inten in lights:
            ld = _unit(ldir)
            diff += inten * np.clip(Nc @ ld, 0.0, 1.0)
            hv = ld[None, None, :] + vdir
            hv = hv / np.maximum(np.linalg.norm(hv, axis=2, keepdims=True), 1e-9)
            spec += inten * np.clip(np.einsum("tkj,tkj->tk", Nc, hv), 0.0, 1.0) ** shininess
        base = colors[idx][:, None, :]
        lit = np.clip(base * diff[:, :, None] + spec_strength * spec[:, :, None], 0.0, 1.0).astype(np.float32)
    else:
        shade = np.full(len(idx), ambient, dtype=np.float32)
        spec = np.zeros(len(idx), dtype=np.float32)
        for ldir, inten in lights:
            ld = _unit(ldir)
            shade += inten * np.clip(n[idx] @ ld, 0.0, 1.0)
            hv = ld[None, :] + view[idx]
            hv = hv / np.maximum(np.linalg.norm(hv, axis=1, keepdims=True), 1e-9)
            spec += inten * np.clip(np.einsum("ij,ij->i", n[idx], hv), 0.0, 1.0) ** shininess
        lit = np.clip(colors[idx] * shade[:, None] + spec_strength * spec[:, None], 0.0, 1.0).astype(np.float32)
    screen = np.stack([sx[idx], sy[idx], sz[idx]], axis=-1)
    order = np.argsort(-sz[idx].max(axis=1))
    for k in order:
        raster(screen[k], lit[k], zbuf, img)
    return np.clip(img, 0.0, 1.0)


def _font(size, bold=False):
    from matplotlib import font_manager
    path = font_manager.findfont(font_manager.FontProperties(family="DejaVu Sans",
                                                             weight="bold" if bold else "normal"))
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def finish(img, out_w, out_h, small_w, path, label=None, quality=84):
    """Supersample down, add an optional label pill, save as JPEG."""
    im = Image.fromarray(np.clip(img * 255.0 + 0.5, 0, 255).astype(np.uint8))
    im = im.resize((out_w, out_h), Image.LANCZOS)
    if label:
        d = ImageDraw.Draw(im, "RGBA")
        font = _font(max(13, out_w // 46), bold=True)
        pad = out_w // 80
        tw = d.textlength(label[0], font=font)
        sub = _font(max(11, out_w // 62)) if len(label) > 1 else None
        tw2 = d.textlength(label[1], font=sub) if sub else 0
        bw = int(max(tw, tw2) + 2 * pad)
        bh = int(font.size + (sub.size + 6 if sub else 0) + 1.5 * pad)
        x, y = pad, pad
        d.rounded_rectangle([x, y, x + bw, y + bh], radius=pad, fill=(24, 32, 40, 200))
        d.text((x + pad, y + int(pad * 0.55)), label[0], font=font, fill=(255, 255, 255, 255))
        if sub:
            d.text((x + pad, y + int(pad * 0.55) + font.size + 5), label[1], font=sub, fill=(210, 225, 235, 255))
    im = im.resize((small_w, int(round(small_w * out_h / out_w))), Image.LANCZOS)
    im.save(path, "JPEG", quality=quality, optimize=True, progressive=True)


# ---------------------------------------------------------------------------
# small mesh helpers (illustrative props)
# ---------------------------------------------------------------------------

def rounded_rect_loop(W, L, R, n_arc=10, n_side=6):
    """CCW loop around a rounded rectangle, centred at (0, 0)."""
    pts = []
    corners = [(W / 2 - R, L / 2 - R, 0.0), (-W / 2 + R, L / 2 - R, 90.0),
               (-W / 2 + R, -L / 2 + R, 180.0), (W / 2 - R, -L / 2 + R, 270.0)]
    for k, (ox, oy, a0) in enumerate(corners):
        for i in range(n_arc + 1):
            a = np.radians(a0 + 90.0 * i / n_arc)
            pts.append((ox + R * np.cos(a), oy + R * np.sin(a)))
        nx, ny, na = corners[(k + 1) % 4]
        px, py = pts[-1]
        qx = nx + R * np.cos(np.radians(na))
        qy = ny + R * np.sin(np.radians(na))
        for s in range(1, n_side):
            t = s / n_side
            pts.append((px + (qx - px) * t, py + (qy - py) * t))
    return np.array(pts)


def loft_rings(rings, closed=True, flip=False):
    rings = [np.asarray(r, dtype=float) for r in rings]
    N = len(rings[0])
    tris = []
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(N if closed else N - 1):
            j = (i + 1) % N
            tris.append([a[i], a[j], b[j]])
            tris.append([a[i], b[j], b[i]])
    out = np.array(tris, dtype=float)
    return out[:, ::-1] if flip else out


def tube_mesh(points, radius, nseg=10, cap=True, per_seg=8):
    """Tube along a polyline (radius can be scalar or per-point), smoothed by Catmull-Rom."""
    pts = np.asarray(points, dtype=float)
    rad = np.broadcast_to(np.asarray(radius, dtype=float), (len(pts),))
    P_ = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    R_ = np.concatenate([rad[:1], rad, rad[-1:]])
    sm_p, sm_r = [], []
    for i in range(1, len(P_) - 2):
        for t in np.linspace(0.0, 1.0, per_seg, endpoint=False):
            p0, p1, p2, p3 = P_[i - 1], P_[i], P_[i + 1], P_[i + 2]
            t2, t3 = t * t, t * t * t
            sm_p.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                               + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
            sm_r.append(R_[i] * (1 - t) + R_[i + 1] * t)
    sm_p.append(pts[-1])
    sm_r.append(rad[-1])
    pts = np.array(sm_p)
    rad = np.array(sm_r)
    tang = np.gradient(pts, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    ref = np.array([0.0, 0.0, 1.0])
    if abs(np.dot(tang[0], ref)) > 0.9:
        ref = np.array([1.0, 0.0, 0.0])
    nrm = _unit(np.cross(tang[0], ref))
    rings = []
    for i in range(len(pts)):
        if i > 0:
            nrm = nrm - tang[i] * np.dot(nrm, tang[i])
            nrm = _unit(nrm)
        bi = np.cross(tang[i], nrm)
        ang = np.linspace(0, 2 * np.pi, nseg, endpoint=False)
        rings.append(pts[i][None, :] + rad[i] * (np.cos(ang)[:, None] * nrm[None, :] + np.sin(ang)[:, None] * bi[None, :]))
    tris = loft_rings(rings, closed=True)
    if cap:
        caps = []
        for i in range(nseg):
            j = (i + 1) % nseg
            caps.append([pts[0], rings[0][j], rings[0][i]])
            caps.append([pts[-1], rings[-1][i], rings[-1][j]])
        tris = np.vstack([tris, np.array(caps)])
    return tris


def ellipsoid_mesh(fn, nu=40, nv=22):
    """Parametric blob: fn(u, v) -> (3,) with u in [0, 2pi], v in [0, pi]."""
    u = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    v = np.linspace(0.06, np.pi - 0.06, nv)
    U, V = np.meshgrid(u, v, indexing="ij")
    pts = np.array([fn(a, b) for a, b in zip(U.ravel(), V.ravel())])
    return pts.reshape(nu, nv, 3)


def grid_faces(nu, nv):
    f = []
    for i in range(nu):
        i2 = (i + 1) % nu
        for j in range(nv - 1):
            f.append([i * nv + j, i2 * nv + j, i2 * nv + j + 1])
            f.append([i * nv + j, i2 * nv + j + 1, i * nv + j + 1])
    return np.array(f)


# ---------------------------------------------------------------------------
# 1) the insert on its own
# ---------------------------------------------------------------------------

def render_insert_only():
    tris, stats = P.build_insert_mesh()
    colors = np.tile(np.array([0.78, 0.82, 0.86]), (len(tris), 1))
    cen = tris.mean(axis=1)
    depth = P.INSERT_HEIGHT - cen[:, 2]
    colors = colors * (1.0 - 0.20 * np.clip(depth / 20.0, 0.0, 1.0))[:, None]

    W, H = 2000, 1500
    cam = Camera(eye=(-68.0, -80.0, 178.0), target=(19.0, 0.5 * P.INSERT_LENGTH, 9.0), fov_deg=26.0)
    lights = [((0.20, -0.28, 0.94), 0.62), ((-0.55, 0.35, 0.60), 0.20)]

    L = _unit((-0.25, 0.20, -1.0))
    sh = tris.copy()
    t = sh[:, :, 2] / -L[2]
    sh[:, :, 0] -= L[0] * t
    sh[:, :, 1] -= L[1] * t
    sh[:, :, 2] = 0.004

    img = render(tris, colors, cam, W, H, lights,
                 bg_top=np.array([0.93, 0.945, 0.96]), bg_bot=np.array([0.80, 0.835, 0.865]),
                 shadows=sh, shadow_mul=0.78)
    out = os.path.join(HERE, "render_insert.jpg")
    finish(img, 1500, 1125, 1100, out,
           label=("Insert on its own", "pocket sizes are PLACEHOLDERS"), quality=84)
    print("wrote", out, round(os.path.getsize(out) / 1024, 1), "kB")


# ---------------------------------------------------------------------------
# 2) illustrative scene: case + insert + two IEMs + cable + silica packet
# ---------------------------------------------------------------------------

CASE_WALL = 3.0
CASE_R_OUT = 11.0


def case_mesh():
    """White clamshell base: open top, recess floor at z = 0, rim top at z = 30."""
    Rw, Lw = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH
    wall = CASE_WALL
    Wo, Lo = Rw + 2 * wall, Lw + 2 * wall
    z_bot, z_top = -7.0, P.CASE_DEPTH
    outer2 = rounded_rect_loop(Wo, Lo, CASE_R_OUT) + np.array([Rw / 2.0, Lw / 2.0])
    inner2 = rounded_rect_loop(Rw, Lw, P.CASE_RECESS_CORNER_R) + np.array([Rw / 2.0, Lw / 2.0])
    N = len(outer2)
    outer_top = np.column_stack([outer2, np.full(N, z_top)])
    outer_bot = np.column_stack([outer2, np.full(N, z_bot)])
    inner_top = np.column_stack([inner2, np.full(N, z_top)])
    inner_bot = np.column_stack([inner2, np.full(N, 0.0)])
    parts = [
        loft_rings([outer_bot, outer_top]),                 # outer wall
        loft_rings([outer_top, inner_top]),                 # rim top
        loft_rings([inner_top, inner_bot]),                 # recess wall
        np.array([[[Rw / 2.0, Lw / 2.0, z_bot], outer_bot[(i + 1) % N], outer_bot[i]] for i in range(N)]),
        np.array([[[Rw / 2.0, Lw / 2.0, 0.0], inner_bot[i], inner_bot[(i + 1) % N]] for i in range(N)]),
    ]
    return np.vstack(parts)


def scene_colors_case(tris):
    Rw, Lw = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    cen = tris.mean(axis=1)
    col = np.tile(np.array([0.90, 0.905, 0.90]), (len(tris), 1))
    rim = (np.abs(n[:, 2]) > 0.9) & (cen[:, 2] > 29.0)
    col[rim] = [0.97, 0.97, 0.96]
    fl = (np.abs(n[:, 2]) > 0.9) & (cen[:, 2] < 1.0) & (cen[:, 2] > -1.0)
    col[fl] = [0.815, 0.835, 0.85]
    outer_wall = (abs(cen[:, 0] - Rw / 2.0) > Rw / 2.0 + 1.2) | (abs(cen[:, 1] - Lw / 2.0) > Lw / 2.0 + 1.2)
    vert = np.abs(n[:, 2]) < 0.3
    col[outer_wall & vert] = [0.885, 0.89, 0.89]
    col[vert & ~outer_wall & (cen[:, 2] > 1.0)] = [0.925, 0.93, 0.93]
    col[cen[:, 2] < -1.0] = [0.80, 0.81, 0.82]
    return col


def monitor_mesh():
    """One custom IEM: shell + faceplate + nozzle + connector. Origin at the shell centre."""
    rx, ry, rz = 13.0, 8.8, 7.2

    def blob(u, v):
        cu, su, sv = np.cos(u), np.sin(u), np.sin(v)
        x = rx * np.cos(v)
        taper = 1.0 - 0.34 * max(0.0, x / rx) ** 1.5
        y = ry * sv * su * taper
        z = rz * sv * cu * (1.0 - 0.18 * max(0.0, x / rx))
        z += 0.8 * sv * cu * max(0.0, -x / rx)
        return (x, y, z)

    pts = ellipsoid_mesh(blob).reshape(-1, 3)
    body = pts[grid_faces(40, 22)]
    cen = body.mean(axis=1)
    nrm = np.cross(body[:, 1] - body[:, 0], body[:, 2] - body[:, 0])
    nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    body_col = np.tile(np.array([0.84, 0.60, 0.33]), (len(body), 1))
    face = (cen[:, 2] > 3.0) & (nrm[:, 2] > 0.30)
    body_col[face] = [0.08, 0.23, 0.40]
    nz = tube_mesh([[rx * 0.76, 0.0, -0.4], [rx * 0.97, 0.0, -2.0], [rx * 1.04, 0.0, -3.6]], [3.0, 2.6, 2.1], nseg=14)
    tip = tube_mesh([[rx * 1.04, 0.0, -3.3], [rx * 1.07, 0.0, -4.7]], [2.5, 2.2], nseg=14)
    con = tube_mesh([[-rx * 0.78, 0.0, 1.6], [-rx * 1.02, 0.0, 1.6], [-rx * 1.15, 0.0, 1.6]], [2.4, 2.2, 1.9], nseg=14)
    tris = np.vstack([body, nz, tip, con])
    cols = np.vstack([body_col,
                      np.tile([0.80, 0.57, 0.32], (len(nz), 1)),
                      np.tile([0.86, 0.86, 0.84], (len(tip), 1)),
                      np.tile([0.15, 0.15, 0.17], (len(con), 1))])
    return tris, cols


def transform(tris, scale=(1, 1, 1), rot_z_deg=0.0, shift=(0, 0, 0)):
    t = tris * np.asarray(scale, dtype=float)
    a = np.radians(rot_z_deg)
    c, s = np.cos(a), np.sin(a)
    R = np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])
    return t @ R.T + np.asarray(shift, dtype=float)


def silica_mesh(center, size=(30.0, 19.0, 4.5), rot_deg=8.0):
    sx, sy, sz = size
    loop = rounded_rect_loop(sx, sy, 3.0, n_arc=4, n_side=2)
    hz = sz / 2.0
    top = np.column_stack([loop, np.full(len(loop), hz)])
    bot = np.column_stack([loop, np.full(len(loop), -hz)])
    N = len(loop)
    tris = np.vstack([loft_rings([bot, top]),
                      np.array([[[0, 0, hz], top[i], top[(i + 1) % N]] for i in range(N)]),
                      np.array([[[0, 0, -hz], bot[(i + 1) % N], bot[i]] for i in range(N)])])
    tris = transform(tris, rot_z_deg=rot_deg, shift=center)
    return tris, np.tile(np.array([0.97, 0.97, 0.945]), (len(tris), 1))


def render_in_case():
    Rw, Lw = P.CASE_RECESS_WIDTH, P.CASE_RECESS_LENGTH
    clr = P.CLEARANCE_PER_SIDE

    def case_pt(x, y):
        """Insert local plan point (x, y) -> case plan point."""
        cx, cy = P.local_to_case(x, y)
        if np.ndim(cx) == 0:
            return float(cx), float(cy)
        return cx, cy

    def place(tris):
        out = tris.copy()
        cx, cy = case_pt(tris[:, :, 0], tris[:, :, 1])
        out[:, :, 0] = cx
        out[:, :, 1] = cy
        return out

    tris_all, cols_all = [], []

    # ---- case ----
    ctris = case_mesh()
    tris_all.append(ctris)
    cols_all.append(scene_colors_case(ctris))
    # hinge along the left long side (the spine), clasp on the right long side
    hinge = tube_mesh([[1.0, 12.0, P.CASE_DEPTH - 1.4], [0.6, Lw / 2.0, P.CASE_DEPTH - 0.6], [1.0, Lw - 12.0, P.CASE_DEPTH - 1.4]],
                      3.0, nseg=16)
    clasp = tube_mesh([[Rw + CASE_WALL + 0.2, Lw / 2.0 - 14.0, 12.5], [Rw + CASE_WALL + 0.8, Lw / 2.0, 13.0],
                       [Rw + CASE_WALL + 0.2, Lw / 2.0 + 14.0, 12.5]], 4.6, nseg=20)
    tris_all += [hinge, clasp]
    cols_all += [np.tile([0.93, 0.93, 0.92], (len(hinge), 1)), np.tile([0.93, 0.93, 0.92], (len(clasp), 1))]

    # ---- insert (one end of the case, across the full width from hinge side to clasp side) ----
    itris, _ = P.build_insert_mesh()
    itris = place(itris)
    base = np.array([0.12, 0.46, 0.52])
    cen = itris.mean(axis=1)
    dz = P.INSERT_HEIGHT - cen[:, 2]
    icols = base[None, :] * (1.0 - 0.25 * np.clip(dz / 20.0, 0.0, 1.0))[:, None]
    tris_all.append(itris)
    cols_all.append(icols)

    # ---- monitors (a pair, one in each pocket) ----
    m1, m1c = monitor_mesh()
    p1x, p1y = case_pt(P.POCKET_CX, 0.5 * (P.POCKET_Y0[0] + P.POCKET_Y1[0]))
    p2x, p2y = case_pt(P.POCKET_CX, 0.5 * (P.POCKET_Y0[1] + P.POCKET_Y1[1]))
    zc = P.INSERT_HEIGHT - P.POCKET_DEPTH + 7.2 + 0.5
    mon1 = transform(m1, rot_z_deg=-90.0, shift=(p1x, p1y, zc))
    mon2 = transform(m1, scale=(-1, 1, 1), rot_z_deg=-90.0, shift=(p2x, p2y, zc))
    tris_all += [mon1, mon2]
    cols_all += [m1c, m1c]
    c1 = np.array([p1x, p1y + 13.0 * 1.15 + 1.6, zc + 1.6])
    c2 = np.array([p2x, p2y + 13.0 * 1.15 + 1.6, zc + 1.6])

    # ---- cables: connector -> down into the channel -> leave over the lip -> coil ----
    ch_y1, ch_y2 = case_pt(P.X_LIP_END + 0.30 * P.CHANNEL_WIDTH, 0.0)[1], case_pt(P.X_LIP_END + 0.70 * P.CHANNEL_WIDTH, 0.0)[1]
    ch_z = P.INSERT_HEIGHT - P.CHANNEL_DEPTH + 1.55
    lip_z = P.INSERT_HEIGHT - P.CHANNEL_DEPTH + P.LIP_RETAIN
    lip_y = case_pt(P.X_LIP_END * 0.5, 0.0)[1]
    x_left = clr + P.INSERT_LENGTH - 8.0
    x_right = clr + P.INSERT_LENGTH - 6.0
    path1 = [c1, [c1[0], c1[1] + 4.0, ch_z + 3.0], [p1x, ch_y1 + 0.2, ch_z], [clr + 12.0, ch_y1, ch_z],
             [clr + 8.5, ch_y1, ch_z + 0.4], [clr + 5.5, ch_y1 + 3.0, lip_z + 1.0],
             [clr + 4.0, 44.0, 15.0], [clr + 9.0, 49.0, 3.6], [clr + 21.0, 57.0, 2.4]]
    path2 = [c2, [c2[0], c2[1] + 4.0, ch_z + 3.0], [p2x, ch_y2 - 0.2, ch_z], [x_left, ch_y2, ch_z],
             [x_right, ch_y2, ch_z + 0.4], [x_right - 2.0, ch_y2 + 2.4, lip_z + 1.0],
             [x_right - 3.0, 44.5, 15.0], [x_right - 8.0, 50.0, 3.6], [53.0, 60.0, 2.4]]
    for path, cx0, cy0, turns, th_deg in ((path1, 36.0, 66.0, 2.0, 200.0),
                                         (path2, 57.0, 73.0, 1.9, 250.0)):
        pts = np.array(path, dtype=float)
        th0 = np.radians(th_deg)
        n = int(turns * 26)
        coil = []
        for i in range(n + 1):
            f = i / n
            th = th0 - 2 * np.pi * turns * f
            rad = 13.0 + 4.2 * f
            coil.append([cx0 + rad * np.cos(th), cy0 + rad * np.sin(th) * 0.88, 1.9 + 0.12 * f])
        coil = np.array(coil)
        bridge = np.linspace(pts[-1], coil[0], 10)[1:-1]
        ctube = tube_mesh(np.vstack([pts, bridge, coil]), 1.55, nseg=10)
        tris_all.append(ctube)
        cols_all.append(np.tile([0.13, 0.115, 0.105], (len(ctube), 1)))

    # ---- silica packet in the open part of the case ----
    st, sc = silica_mesh(center=(43.0, 86.0, 2.3), size=(30.0, 17.0, 4.6), rot_deg=-7.0)
    tris_all.append(st)
    cols_all.append(sc)

    tris = np.vstack(tris_all)
    cols = np.vstack(cols_all)

    W, H = 2000, 1500
    cam = Camera(eye=(132.0, -150.0, 250.0), target=(43.0, 48.0, 2.0), fov_deg=27.5)
    lights = [((0.30, -0.50, 0.80), 0.72), ((-0.65, 0.30, 0.50), 0.20)]

    shadow_src = np.vstack([itris, mon1, mon2])
    L = _unit((-0.22, 0.18, -1.0))
    sh = shadow_src.copy()
    t = sh[:, :, 2] / -L[2]
    sh[:, :, 0] -= L[0] * t
    sh[:, :, 1] -= L[1] * t
    sh[:, :, 2] = 0.004
    img = render(tris, cols, cam, W, H, lights,
                 bg_top=np.array([0.955, 0.955, 0.95]), bg_bot=np.array([0.86, 0.87, 0.875]),
                 shadows=sh, shadow_mul=0.80)
    out = os.path.join(HERE, "render_in_case.jpg")
    finish(img, 1500, 1125, 1100, out,
           label=("ILLUSTRATIVE", "what it looks like in use - not to scale"), quality=84)
    print("wrote", out, round(os.path.getsize(out) / 1024, 1), "kB")


if __name__ == "__main__":
    render_insert_only()
    render_in_case()
