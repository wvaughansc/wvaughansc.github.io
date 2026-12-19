#!/usr/bin/env python3
"""Tiny dependency-free (numpy/scipy/Pillow) z-buffer renderer for product-style images."""
from __future__ import annotations
import math
from dataclasses import dataclass, field
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageFilter


# -----------------------------------------------------------------------------
# Mesh + geometry helpers
# -----------------------------------------------------------------------------
@dataclass
class Mesh:
    V: np.ndarray                 # (n,3)
    F: np.ndarray                 # (m,3)
    FN: np.ndarray                # (m,3,3) per-corner normals
    color: np.ndarray             # (3,) or (m,3)
    spec: float = 0.3
    shine: float = 35.0
    double_sided: bool = False
    name: str = ""


def smooth_normals_by_angle(V: np.ndarray, F: np.ndarray, angle_deg: float = 35.0) -> np.ndarray:
    """Per-corner normals: average adjacent face normals within angle_deg."""
    V = np.asarray(V, float); F = np.asarray(F, int)
    tri = V[F]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    area = np.linalg.norm(fn, axis=1) * 0.5
    fn = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    # vertex -> incident faces
    inc = [[] for _ in range(len(V))]
    for fi in range(len(F)):
        for k in range(3):
            inc[F[fi, k]].append(fi)
    cosA = math.cos(math.radians(angle_deg))
    out = np.zeros((len(F), 3, 3))
    for fi in range(len(F)):
        for k in range(3):
            vi = F[fi, k]
            n0 = fn[fi]
            acc = np.zeros(3)
            for fj in inc[vi]:
                if fj == fi or np.dot(fn[fj], n0) >= cosA:
                    acc += fn[fj] * max(area[fj], 1e-12)
            ln = np.linalg.norm(acc)
            out[fi, k] = acc / ln if ln > 1e-12 else n0
    return out


def mesh_from_arrays(V, F, color, angle=35.0, spec=0.3, shine=35.0, double_sided=False, name="", FN=None, FN_explicit=False):
    V = np.asarray(V, float); F = np.asarray(F, int)
    color = np.asarray(color, float)
    if FN is None:
        FN = smooth_normals_by_angle(V, F, angle)
    return Mesh(V=V, F=F, FN=FN, color=color, spec=spec, shine=shine, double_sided=double_sided, name=name)


def transform_mesh(m: Mesh, R=None, t=None, s=None) -> Mesh:
    V = m.V.copy()
    if s is not None:
        V = V * np.asarray(s, float)
    if R is not None:
        V = V @ np.asarray(R, float).T
    if t is not None:
        V = V + np.asarray(t, float)
    FN = m.FN.copy()
    if R is not None:
        FN = FN @ np.asarray(R, float).T
    FN = FN / np.maximum(np.linalg.norm(FN, axis=2, keepdims=True), 1e-12)
    return Mesh(V=V, F=m.F.copy(), FN=FN, color=m.color.copy(), spec=m.spec, shine=m.shine, double_sided=m.double_sided, name=m.name)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], float)


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], float)


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], float)


def icosphere(radius=1.0, subdiv=3):
    import trimesh
    m = trimesh.creation.icosphere(subdivisions=subdiv, radius=radius)
    return np.asarray(m.vertices, float), np.asarray(m.faces, int)


def ellipsoid(radii, center=(0, 0, 0), subdiv=3, color=(0.5, 0.5, 0.5), R=None, spec=0.35, shine=40.0, angle=180.0, name=""):
    V, F = icosphere(1.0, subdiv)
    V = V * np.asarray(radii, float)
    FN = smooth_normals_by_angle(V, F, 180.0)
    m = Mesh(V=V, F=F, FN=FN, color=np.asarray(color, float), spec=spec, shine=shine, name=name)
    m = transform_mesh(m, R=R, t=center)
    return m


def cylinder(radius, height, center=(0, 0, 0), axis=(0, 0, 1), segments=40, color=(0.5, 0.5, 0.5), caps=True, spec=0.35, shine=45.0, name="", bevel=0.0, angle=40.0):
    axis = np.asarray(axis, float); axis = axis / np.linalg.norm(axis)
    # frame: z' = axis
    ref = np.array([0, 0, 1.0]) if abs(axis[2]) < 0.9 else np.array([1.0, 0, 0])
    u = np.cross(ref, axis); u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    ang = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    ring = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * v
    V = []; F = []
    levels = [(-height / 2, radius)]
    if bevel > 0:
        levels = [(-height / 2, radius - bevel), (-height / 2 + bevel, radius), (height / 2 - bevel, radius), (height / 2, radius - bevel)]
    else:
        levels = [(-height / 2, radius), (height / 2, radius)]
    for (zz, rr) in levels:
        V.append(ring * rr + axis * zz)
    V = np.vstack(V)
    nl = len(levels)
    for li in range(nl - 1):
        for k in range(segments):
            a = li * segments + k; b = li * segments + (k + 1) % segments
            c = (li + 1) * segments + (k + 1) % segments; d = (li + 1) * segments + k
            F.append([a, b, c]); F.append([a, c, d])
    if caps:
        bot = len(V); top = len(V) + 1
        V = np.vstack([V, axis * (-height / 2), axis * (height / 2)])
        for k in range(segments):
            F.append([bot, (k + 1) % segments, k])
            F.append([top, (nl - 1) * segments + k, (nl - 1) * segments + (k + 1) % segments])
    V = V + np.asarray(center, float)
    return mesh_from_arrays(V, np.array(F), color, angle=angle, spec=spec, shine=shine, name=name)


def tube(points, radius=2.2, sides=14, color=(0.5, 0.5, 0.5), spec=0.35, shine=40.0, name="", cap=True, radius_func=None):
    """Sweep a circular tube along a 3D polyline (parallel-transport frames)."""
    P = np.asarray(points, float)
    n = len(P)
    if radius_func is None:
        radius_func = lambda t: radius
    tang = np.zeros_like(P)
    tang[1:-1] = P[2:] - P[:-2]
    tang[0] = P[1] - P[0]; tang[-1] = P[-1] - P[-2]
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-12)
    # initial normal
    ref = np.array([0, 0, 1.0]) if abs(tang[0, 2]) < 0.85 else np.array([1.0, 0, 0])
    nrm = np.cross(tang[0], ref); nrm /= np.linalg.norm(nrm)
    rings = np.zeros((n, sides, 3))
    for i in range(n):
        if i > 0:
            # parallel transport: remove component along new tangent
            nrm = nrm - tang[i] * np.dot(nrm, tang[i])
            ln = np.linalg.norm(nrm)
            if ln < 1e-8:
                nrm = np.cross(tang[i], ref); ln = np.linalg.norm(nrm)
            nrm /= ln
        binrm = np.cross(tang[i], nrm)
        a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        rr = radius_func(i / max(n - 1, 1))
        rings[i] = P[i] + rr * (np.cos(a)[:, None] * nrm + np.sin(a)[:, None] * binrm)
    V = rings.reshape(-1, 3)
    F = []
    for i in range(n - 1):
        for k in range(sides):
            a = i * sides + k; b = i * sides + (k + 1) % sides
            c = (i + 1) * sides + (k + 1) % sides; d = (i + 1) * sides + k
            F.append([a, b, c]); F.append([a, c, d])
    if cap:
        c0 = len(V); c1 = len(V) + 1
        V = np.vstack([V, P[0], P[-1]])
        for k in range(sides):
            F.append([c0, (k + 1) % sides, k])
            F.append([c1, (n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides])
    return mesh_from_arrays(V, np.array(F), color, angle=70.0, spec=spec, shine=shine, name=name)


def catmull_rom(points, samples_per_segment=18, closed=False, alpha=0.5):
    """Centripetal Catmull-Rom through points; returns dense polyline."""
    P = np.asarray(points, float)
    n = len(P)
    if closed:
        ext = np.vstack([P[-1], P, P[0], P[1]])
        segs = n
    else:
        ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
        segs = n - 1
    out = []
    for i in range(segs):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-6) ** alpha
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** alpha
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** alpha
        for s in range(samples_per_segment):
            t = t1 + (t2 - t1) * (s / samples_per_segment)
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            C = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2
            out.append(C)
    if not closed:
        out.append(P[-1])
    return np.array(out)


def rounded_rect_outline(w, h, r, n=8):
    """CCW points of a rounded rectangle centred at origin, with matching ordering for offsets."""
    r = min(r, w / 2, h / 2)
    pts = []
    # start at right side just above lower-right corner, CCW
    corners = [(w / 2 - r, -h / 2 + r, -90), (w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180)]
    for (cx, cy, a0) in corners:
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return np.array(pts)


# -----------------------------------------------------------------------------
# Camera + rasterizer
# -----------------------------------------------------------------------------
@dataclass
class Camera:
    eye: np.ndarray
    target: np.ndarray
    up: np.ndarray = field(default_factory=lambda: np.array([0, 0, 1.0]))
    fov_deg: float = 30.0
    ortho: bool = False
    ortho_scale: float = 1.0   # world units per pixel at final resolution

    def basis(self):
        eye = np.asarray(self.eye, float); target = np.asarray(self.target, float)
        fwd = target - eye; fwd /= np.linalg.norm(fwd)
        right = np.cross(fwd, self.up); right /= np.linalg.norm(right)
        up = np.cross(right, fwd)
        return eye, fwd, right, up


def merge(meshes, name=""):
    V = []; F = []; FN = []; cols = []; off = 0
    spec = []; shine = []; ds = []
    for m in meshes:
        V.append(m.V); F.append(m.F + off); FN.append(m.FN); off += len(m.V)
        c = np.asarray(m.color, float)
        if c.ndim == 1:
            cols.append(np.tile(c, (len(m.F), 1)))
        else:
            cols.append(c)
        spec.append(np.full(len(m.F), m.spec)); shine.append(np.full(len(m.F), m.shine)); ds.append(np.full(len(m.F), m.double_sided))
    out = Mesh(V=np.vstack(V), F=np.vstack(F), FN=np.vstack(FN), color=np.vstack(cols), spec=0.0, shine=0.0)
    return out, np.concatenate(spec), np.concatenate(shine), np.concatenate(ds)


def render(meshes, width, height, camera: Camera, bg_fn=None, ss=2, shadow_meshes=None, shadow_strength=0.55,
           lights=None, bg_gain=1.0, verbose=False):
    """Render mesh list. Returns PIL Image."""
    W, H = width * ss, height * ss
    lights = lights or {}
    eye, fwd, right, up = camera.basis()
    if camera.ortho:
        scale = camera.ortho_scale * ss
        def project(P):
            rel = P - eye
            xc = rel @ right; yc = rel @ up; zc = rel @ fwd
            return W / 2 + xc * scale, H / 2 - yc * scale, zc
        def view_dirs(xs, ys):
            dirs = np.zeros((len(xs), 3)); dirs[:] = -fwd
            return dirs
    else:
        scale = (H * 0.5) / math.tan(math.radians(camera.fov_deg) * 0.5)
        def project(P):
            rel = P - eye
            xc = rel @ right; yc = rel @ up; zc = rel @ fwd
            zc_safe = np.maximum(zc, 1e-6)
            return W / 2 + xc / zc_safe * scale, H / 2 - yc / zc_safe * scale, zc
        def view_dirs(xs, ys):
            u = (xs - W / 2) / scale
            v = -(ys - H / 2) / scale
            d = fwd[None, :] + u[:, None] * right[None, :] + v[:, None] * up[None, :]
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            return -d

    zbuf = np.full((H, W), np.inf, np.float32)
    nbuf = np.zeros((H, W, 3), np.float32)
    cbuf = np.zeros((H, W, 3), np.float32)
    sbuf = np.zeros((H, W), np.float32)
    hbuf = np.zeros((H, W), np.float32)
    dbuf = np.zeros((H, W), np.uint8)

    def raster_tri(p0, p1, p2, z0, z1, z2, n0, n1, n2, col, spec, shine, double, mask_only=False, shadow_writer=None):
        minx = int(max(0, math.floor(min(p0[0], p1[0], p2[0]))))
        maxx = int(min(W - 1, math.ceil(max(p0[0], p1[0], p2[0]))))
        miny = int(max(0, math.floor(min(p0[1], p1[1], p2[1]))))
        maxy = int(min(H - 1, math.ceil(max(p0[1], p1[1], p2[1]))))
        if maxx < minx or maxy < miny:
            return
        xs = np.arange(minx, maxx + 1) + 0.5
        ys = np.arange(miny, maxy + 1) + 0.5
        X, Y = np.meshgrid(xs, ys)
        x0, y0 = p0[0], p0[1]; x1, y1 = p1[0], p1[1]; x2, y2 = p2[0], p2[1]
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-9:
            return
        b0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
        b1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
        b2 = 1.0 - b0 - b1
        eps = -1e-6
        inside = (b0 >= eps) & (b1 >= eps) & (b2 >= eps)
        if not inside.any():
            return
        if mask_only:
            # perspective-correct-ish depth for shadow
            iz = b0 / z0 + b1 / z1 + b2 / z2
            z = 1.0 / np.maximum(iz, 1e-9)
            sub = (slice(miny, maxy + 1), slice(minx, maxx + 1))
            old = zbuf[sub]
            upd = inside & (z < old)
            if upd.any():
                # shadow map: store actual world z? overwrite zbuf with alpha channel in sbuf
                sbuf[sub][upd] = 1.0
            return
        iz = b0 / z0 + b1 / z1 + b2 / z2
        inv = 1.0 / np.maximum(iz, 1e-12)
        z = inv
        sub = (slice(miny, maxy + 1), slice(minx, maxx + 1))
        old = zbuf[sub]
        upd = inside & (z < old)
        if not upd.any():
            return
        w0 = (b0 * inv / z0) * (1.0 if False else 1.0)  # placeholder; proper weights below
        # perspective-correct weights: b_i / z_i normalized by sum
        w0 = (b0 / z0) * inv; w1 = (b1 / z1) * inv; w2 = (b2 / z2) * inv
        nx = w0 * n0[0] + w1 * n1[0] + w2 * n2[0]
        ny = w0 * n0[1] + w1 * n1[1] + w2 * n2[1]
        nz = w0 * n0[2] + w1 * n1[2] + w2 * n2[2]
        nl = np.sqrt(nx * nx + ny * ny + nz * nz)
        nl = np.maximum(nl, 1e-9)
        nx /= nl; ny /= nl; nz /= nl
        # store
        oldz = old
        ys_idx, xs_idx = np.where(upd)
        ay = ys_idx + miny; ax = xs_idx + minx
        zbuf[ay, ax] = z[upd]
        nbuf[ay, ax, 0] = nx[upd]; nbuf[ay, ax, 1] = ny[upd]; nbuf[ay, ax, 2] = nz[upd]
        if col.ndim == 1:
            cbuf[ay, ax, :] = col
        else:
            cbuf[ay, ax, :] = col[0]
        sbuf[ay, ax] = spec
        hbuf[ay, ax] = shine
        dbuf[ay, ax] = 1 if double else 0

    tri_count = 0
    # ---- main meshes ----
    for m in meshes:
        V, F, FN = m.V, m.F, m.FN
        px, py, pz = project(V)
        tri = V[F]
        faceN = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        if m.double_sided:
            facing = np.ones(len(F), bool)
        else:
            ctr = tri.mean(axis=1)
            facing = np.einsum("ij,ij->i", faceN, eye[None, :] - ctr) > -1e-9
        cols = m.color if np.ndim(m.color) == 2 else np.tile(m.color, (len(F), 1))
        for fi in range(len(F)):
            if not facing[fi]:
                continue
            a, b, c = F[fi]
            # backface handling for double-sided: flip normals and color if needed
            n0, n1, n2 = FN[fi]
            col = cols[fi]
            if dbuf is not None and m.double_sided:
                if np.dot(faceN[fi], eye - tri[fi].mean(axis=0)) < 0:
                    n0, n1, n2 = -n0, -n1, -n2
                    # if an explicit back color is encoded (not used), keep same
            raster_tri((px[a], py[a]), (px[b], py[b]), (px[c], py[c]), pz[a], pz[b], pz[c], n0, n1, n2, col, m.spec, m.shine, m.double_sided)
            tri_count += 1

    # ---- shadow pass: rasterize shadow meshes along light dir into sbuf/z indicator ----
    smask = None
    if shadow_meshes:
        smask = np.zeros((H, W), np.float32)
        # We render shadow casters from the light as an orthographic depth map, then check floor.
        L = np.asarray(lights.get("key_dir", (-0.5, -0.65, 0.75)), float); L = L / np.linalg.norm(L)   # direction TO light
        ldir = -L   # travel direction of light
        # build light camera
        ref = np.array([0, 0, 1.0]) if abs(ldir[2]) < 0.95 else np.array([0, 1.0, 0])
        lr = np.cross(ldir, ref); lr /= np.linalg.norm(lr)
        lu = np.cross(lr, ldir); lu /= np.linalg.norm(lu)
        # project all shadow meshes onto light XY plane, get depth along ldir
        allV = np.vstack([m.V for m in shadow_meshes])
        allF = []; off = 0; allN = []
        mins = np.array([np.inf, np.inf]); maxs = -np.array([np.inf, np.inf])
        for m in shadow_meshes:
            allF.append(m.F + off); allN.append(m.FN); off += len(m.V)
        allF = np.vstack(allF)
        X = allV @ lr; Y = allV @ lu; Z = allV @ ldir
        mins = np.array([X.min(), Y.min()]); maxs = np.array([X.max(), Y.max()])
        span = np.maximum(maxs - mins, 1e-6)
        # map light space to a fixed shadow-map resolution
        SM = 1500
        sc = SM / max(span[0], span[1])
        smz = np.full((SM, SM), np.inf, np.float32)
        def lproj(P):
            return (P @ lr - mins[0]) * sc, (P @ lu - mins[1]) * sc, P @ ldir
        for fi in range(len(allF)):
            tri = allV[allF[fi]]
            sx, sy, sz = lproj(tri)
            sx = sx + (SM - span[0] * sc) / 2; sy = sy + (SM - span[1] * sc) / 2
            minx = int(max(0, math.floor(min(sx)))); maxx = int(min(SM - 1, math.ceil(max(sx))))
            miny = int(max(0, math.floor(min(sy)))); maxy = int(min(SM - 1, math.ceil(max(sy))))
            if maxx < minx or maxy < miny: continue
            xs = np.arange(minx, maxx + 1) + 0.5; ys = np.arange(miny, maxy + 1) + 0.5
            XX, YY = np.meshgrid(xs, ys)
            den = (sy[1] - sy[2]) * (sx[0] - sx[2]) + (sx[2] - sx[1]) * (sy[0] - sy[2])
            if abs(den) < 1e-9: continue
            b0 = ((sy[1] - sy[2]) * (XX - sx[2]) + (sx[2] - sx[1]) * (YY - sy[2])) / den
            b1 = ((sy[2] - sy[0]) * (XX - sx[2]) + (sx[0] - sx[2]) * (YY - sy[2])) / den
            b2 = 1 - b0 - b1
            ins = (b0 >= -1e-6) & (b1 >= -1e-6) & (b2 >= -1e-6)
            if not ins.any(): continue
            zz = b0 * sz[0] + b1 * sz[1] + b2 * sz[2]
            sub = smz[miny:maxy + 1, minx:maxx + 1]
            upd = ins & (zz < sub)
            sub[upd] = zz[upd]
        # ray-march floor plane (world z = z_floor) from camera per pixel; if ray hits in front, test shadow map.
        z_floor = 0.0
        xs = np.arange(W) + 0.5; ys = np.arange(H) + 0.5
        XX, YY = np.meshgrid(xs, ys)
        # world ray dirs for every pixel (perspective or ortho)
        if camera.ortho:
            # ortho ray origin = eye + right*(u) + up*(v), dir = fwd
            u = (XX - W / 2) / scale; v = -(YY - H / 2) / scale
            O = eye[None, None, :] + u[:, :, None] * right[None, None, :] + v[:, :, None] * up[None, None, :]
            D = np.broadcast_to(fwd, O.shape)
        else:
            u = (XX - W / 2) / scale; v = -(YY - H / 2) / scale
            D = fwd[None, None, :] + u[:, :, None] * right[None, None, :] + v[:, :, None] * up[None, None, :]
            D /= np.linalg.norm(D, axis=2, keepdims=True)
            O = np.broadcast_to(eye, D.shape)
        t = (z_floor - O[:, :, 2]) / np.where(np.abs(D[:, :, 2]) < 1e-8, 1e-8, D[:, :, 2])
        hit = t > 0
        P = O + D * t[:, :, None]
        lx = (P @ lr - mins[0]) * sc + (SM - span[0] * sc) / 2
        ly = (P @ lu - mins[1]) * sc + (SM - span[1] * sc) / 2
        lz = P @ ldir
        ix = np.clip(lx.astype(int), 0, SM - 1); iy = np.clip(ly.astype(int), 0, SM - 1)
        inb = (lx >= 0) & (lx < SM) & (ly >= 0) & (ly < SM) & hit
        occ = np.zeros((H, W), np.float32)
        occ[inb] = (lz[inb] > smz[iy[inb], ix[inb]] + 0.4).astype(np.float32)
        occ = gaussian_filter(occ, sigma=7.0 * ss)
        occ = np.clip(occ * 1.6, 0, 1)
        smask = occ

    # ---- shading ----
    L1 = np.asarray(lights.get("key_dir", (-0.5, -0.65, 0.75)), float); L1 /= np.linalg.norm(L1)
    L2 = np.asarray(lights.get("fill_dir", (0.7, -0.35, 0.3)), float); L2 /= np.linalg.norm(L2)
    L3 = np.asarray(lights.get("rim_dir", (0.1, 0.8, 0.45)), float); L3 /= np.linalg.norm(L3)
    kI = lights.get("key", 1.0); fI = lights.get("fill", 0.34); rI = lights.get("rim", 0.28)
    amb_sky = lights.get("amb_sky", 0.34); amb_gnd = lights.get("amb_gnd", 0.18)

    # background
    if bg_fn is None:
        bg_fn = lambda xs, ys, W, H: np.tile(np.array([0.06, 0.075, 0.09]), (len(ys) * len(xs), 1))
    bx = (np.arange(W) + 0.5); by = (np.arange(H) + 0.5)
    BX, BY = np.meshgrid(bx, by)
    bg = bg_fn(BX.ravel(), BY.ravel(), W, H).reshape(H, W, 3).astype(np.float32) * bg_gain
    if smask is not None:
        bg *= (1.0 - shadow_strength * smask[:, :, None])

    obj = np.isfinite(zbuf)
    # view dirs at every pixel
    all_dir = view_dirs(BX.ravel(), BY.ravel()).reshape(H, W, 3)
    N = nbuf
    diff1 = np.clip(N @ L1, 0, None)[:, :, None]
    diff2 = np.clip(N @ L2, 0, None)[:, :, None]
    diff3 = np.clip(N @ L3, 0, None)[:, :, None]
    amb = (amb_gnd + (amb_sky - amb_gnd) * np.clip(N[:, :, 2] * 0.5 + 0.5, 0, 1))[:, :, None]
    H1 = L1[None, None, :] + all_dir; H1 /= np.maximum(np.linalg.norm(H1, axis=2, keepdims=True), 1e-9)
    H2 = L2[None, None, :] + all_dir; H2 /= np.maximum(np.linalg.norm(H2, axis=2, keepdims=True), 1e-9)
    sp1 = np.clip(np.sum(N * H1, axis=2), 0, 1) ** np.clip(hbuf, 4, 200) * sbuf
    sp2 = np.clip(np.sum(N * H2, axis=2), 0, 1) ** np.clip(hbuf, 4, 200) * sbuf * 0.35
    # soft fresnel rim based on view angle
    fres = (1.0 - np.clip(np.sum(N * all_dir, axis=2), 0, 1)) ** 3 * 0.10
    shaded = cbuf * (amb + diff1 * kI * 0.92 + diff2 * fI + diff3 * rI) + sp1[:, :, None] * 0.55 * kI + sp2[:, :, None] + fres[:, :, None] * np.array([0.65, 0.8, 0.95], np.float32)
    # tone map (soft shoulder)
    shaded = 1.0 - np.exp(-shaded * 1.18)
    shaded = np.clip(shaded, 0, 1)
    out = np.where(obj[:, :, None], shaded, bg.astype(np.float32))
    # downsample (box filter)
    out = out.reshape(height, ss, width, ss, 3).mean(axis=(1, 3))
    out = np.clip(out, 0, 1)
    out = (out ** (1 / 1.02) * 255.0 + 0.5).astype(np.uint8)
    img = Image.fromarray(out, "RGB")
    if verbose:
        print(f"rendered {tri_count} triangles at {W}x{H} -> {width}x{height}")
    return img


def bg_gradient_dark(xs, ys, W, H):
    """Dark slate product backdrop with a soft center glow."""
    x = xs / W; y = ys / H
    top = np.array([0.105, 0.135, 0.175]); bot = np.array([0.030, 0.040, 0.055])
    t = np.clip(y, 0, 1)[:, None]
    col = top[None, :] * (1 - t) + bot[None, :] * t
    r2 = ((x - 0.5) / 0.55) ** 2 + ((y - 0.38) / 0.55) ** 2
    glow = np.exp(-r2 * 1.8)[:, None] * np.array([0.10, 0.13, 0.16])[None, :]
    return np.clip(col + glow, 0, 1)


def bg_gradient_case(xs, ys, W, H):
    """Moody tabletop backdrop for the in-case illustration."""
    x = xs / W; y = ys / H
    top = np.array([0.115, 0.145, 0.185]); bot = np.array([0.028, 0.036, 0.050])
    t = np.clip(y, 0, 1)[:, None]
    col = top[None, :] * (1 - t) + bot[None, :] * t
    r2 = ((x - 0.5) / 0.62) ** 2 + ((y - 0.42) / 0.62) ** 2
    glow = np.exp(-r2 * 2.0)[:, None] * np.array([0.11, 0.13, 0.16])[None, :]
    return np.clip(col + glow, 0, 1)
