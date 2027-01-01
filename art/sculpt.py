"""Sculpting kit. Shapes are described as distance fields, blended like clay, meshed, then cleaned up,
cut down and unwrapped in Blender. Fine detail goes into a picture (normal x, normal y, shade) instead of triangles.
Needs: pip install bpy==5.2.6 scikit-image scipy pillow"""
import bpy, bmesh, numpy as np, struct, json, os, sys, time
from skimage import measure
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'models')
F = np.float32

# ---------- distance fields: every function takes P (3 x n) and returns how far outside the shape each point is ----------
def v(*a): return np.array(a, F).reshape(3, 1)
def length(a): return np.sqrt((a * a).sum(0))
def ball(c, r): c = v(*c); return lambda P: length(P - c) - r
def ellipsoid(c, r, R=None):
    c, r = v(*c), v(*r)
    def f(P):
        q = P - c
        if R is not None: q = R.T @ q
        k0 = length(q / r); k1 = length(q / (r * r)) + 1e-9; return k0 * (k0 - 1) / k1
    return f
def cone(a, b, ra, rb):
    """a limb: thick at a, thin at b, round ends"""
    a, b = v(*a), v(*b); ab = b - a; L2 = float((ab * ab).sum())
    def f(P):
        t = np.clip(((P - a) * ab).sum(0) / L2, 0, 1); return length(P - a - ab * t) - (ra + (rb - ra) * t)
    return f
def chain(pts, rs, k=0.0):
    fs = [cone(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]; return blend(k, *fs) if k else union(*fs)
def box(c, h, r=0.002, R=None):
    """h: half sizes, r: rounded edge"""
    c, h = v(*c), v(*h)
    def f(P):
        q = P - c
        if R is not None: q = R.T @ q
        q = np.abs(q) - (h - r); return length(np.maximum(q, 0)) + np.minimum(q.max(0), 0) - r
    return f
def cyl(a, b, ra, rb=None, r=0.001):
    a, b = v(*a), v(*b); ab = b - a; L = float(np.sqrt((ab * ab).sum())); d = ab / L; rb = ra if rb is None else rb
    def f(P):
        q = P - a; t = (q * d).sum(0); rad = length(q - d * t); R = ra + (rb - ra) * np.clip(t / L, 0, 1); x = rad - R + r; y = np.abs(t - L / 2) - L / 2 + r
        return np.minimum(np.maximum(x, y), 0) + np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2) - r
    return f
def torus(c, axis, R, r):
    c = v(*c); ax = v(*axis); ax = ax / length(ax)
    def f(P): q = P - c; t = (q * ax).sum(0); return np.sqrt((length(q - ax * t) - R) ** 2 + t * t) - r
    return f
def union(*fs): return lambda P: np.minimum.reduce([f(P) for f in fs])
def inter(*fs): return lambda P: np.maximum.reduce([f(P) for f in fs])
def cut(f, *gs): return lambda P: np.maximum(f(P), -np.minimum.reduce([g(P) for g in gs]))
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * 0.25
def blend(k, *fs):
    def f(P):
        d = fs[0](P)
        for g in fs[1:]: d = smin(d, g(P), k)
        return d
    return f
def carve(f, g, k):
    """push g into f with soft edges"""
    return lambda P: -smin(-f(P), g(P), k)
def shell(f, t): return lambda P: np.abs(f(P)) - t
def puff(f, h): return lambda P: f(P) - h(P)
def half(n, d):
    """everything on the far side of a plane"""
    n = v(*n); n = n / length(n); return lambda P: (P * n).sum(0) - d
def mirror(f): return lambda P: f(np.stack([np.abs(P[0]), P[1], P[2]]))
def move(f, t, R=None):
    t = v(*t); return lambda P: f((P - t) if R is None else R.T @ (P - t))
def rot(x=0, y=0, z=0):
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return (np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])).astype(F)
_noise = {}
def noise(P, s, seed=0):
    """smooth bumps, about s metres wide, from -1 to 1"""
    if seed not in _noise: _noise[seed] = gaussian_filter(np.random.default_rng(seed).random((40, 40, 40)).astype(F), 0.9, mode='wrap'); n = _noise[seed]; _noise[seed] = np.clip((n - n.mean()) / (n.std() * 2), -1, 1)
    return map_coordinates(_noise[seed], (P / s) % 40, order=1, mode='grid-wrap')
def folds(P, o, axis, n, depth, seed=0, sharp=2.0):
    """creases that run around a limb, bunched and uneven"""
    o, ax = v(*o), v(*axis); ax = ax / length(ax); t = ((P - o) * ax).sum(0); w = noise(P, 0.05, seed) * 1.6 + noise(P, 0.02, seed + 1) * 0.5; return depth * (np.abs(np.sin(t * n * np.pi + w * 2.2)) ** sharp)

# ---------- from field to mesh ----------
class Part:
    """One sculpted object, its clean low version and its pictures"""
    def __init__(s, name, f, lo, hi, res, tris, tint=None, fine=None, smooth=35, keep=None): s.__dict__.update(name=name, f=f, lo=lo, hi=hi, res=res, tris=tris, tint=tint, fine=fine, smooth=smooth, keep=keep)
def sample(f, P, step=2_000_000):
    out = np.empty(P.shape[1], F)
    for i in range(0, P.shape[1], step): out[i:i + step] = f(P[:, i:i + step])
    return out
def volume(f, lo, hi, res, B=6):
    """only works out the fine grid in the small blocks the surface passes through"""
    lo = np.array(lo, F) - res * 2; n = (np.ceil((np.array(hi) + res * 2.5 - lo) / res / B).astype(int) + 1); cen = [lo[i] + (np.arange(n[i]) * B + (B - 1) / 2) * res for i in range(3)]; C = np.stack(np.meshgrid(*cen, indexing='ij')).reshape(3, -1).astype(F); d = sample(f, C); near = np.abs(d) < B * res * 1.35 + .003
    out = np.repeat(np.repeat(np.repeat(d.reshape(n), B, 0), B, 1), B, 2).reshape(n[0], B, n[1], B, n[2], B).transpose(0, 2, 4, 1, 3, 5).reshape(-1, B ** 3); k = np.nonzero(near)[0]; o = (np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij')).reshape(3, -1) - (B - 1) / 2) * res
    for a in range(0, len(k), 6000): q = k[a:a + 6000]; out[q] = f((C[:, q][:, :, None] + o[:, None, :]).reshape(3, -1).astype(F)).reshape(len(q), -1)
    return out.reshape(n[0], n[1], n[2], B, B, B).transpose(0, 3, 1, 4, 2, 5).reshape(n * B), lo
def to_blender(name, V, T):
    m = bpy.data.meshes.new(name); m.from_pydata(V.tolist(), [], T.tolist()); m.update(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
def only(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def loose(o, least=60):
    """throw away crumbs that touch nothing"""
    b = bmesh.new(); b.from_mesh(o.data); seen = set(); bad = []
    for v0 in b.verts:
        if v0 in seen: continue
        st = [v0]; seen.add(v0); g = []
        while st:
            x = st.pop(); g.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen: seen.add(y); st.append(y)
        if len(g) < least: bad += g
    if bad: bmesh.ops.delete(b, geom=bad, context='VERTS'); b.to_mesh(o.data)
    b.free()
def build(p):
    t0 = time.time(); vol, org = volume(p.f, p.lo, p.hi, p.res); V, T, _, _ = measure.marching_cubes(vol, 0.0, spacing=(p.res,) * 3); V = V + org; T = T[:, ::-1]; o = to_blender(p.name, V, T); only(o)
    lab = bmesh.new(); lab.from_mesh(o.data); bmesh.ops.recalc_face_normals(lab, faces=lab.faces); lab.to_mesh(o.data); lab.free(); hi = len(o.data.polygons); loose(o)
    sm = o.modifiers.new('s', 'SMOOTH'); sm.factor = 0.3; sm.iterations = 2
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, p.tris / hi); d.use_collapse_triangulate = True
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    p.obj = o; p.vol = vol; p.org = org; print(f'{p.name}: {hi} -> {len(o.data.polygons)} triangles, {time.time() - t0:.1f}s', flush=True); return o
def unwrap(parts, margin=0.004, angle=66, weight=None):
    """all parts share one picture"""
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.obj.select_set(True); bpy.context.view_layer.objects.active = p.obj; (p.obj.data.uv_layers or [None])[0] or p.obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin, area_weight=0.6, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale(); [None for _ in (0,)]; bpy.ops.uv.pack_islands(margin=margin, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
def arrays(o, smooth=35):
    """corner data with split normals"""
    m = o.data; m.calc_loop_triangles(); only(o); bpy.ops.object.shade_auto_smooth(angle=np.radians(smooth)) if smooth < 180 else bpy.ops.object.shade_smooth(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.data; n = len(m.loops)
    P = np.empty(len(m.vertices) * 3, F); m.vertices.foreach_get('co', P); P = P.reshape(-1, 3); vi = np.empty(n, np.int32); m.loops.foreach_get('vertex_index', vi); N = np.empty(n * 3, F); m.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); uv = np.empty(n * 2, F); m.uv_layers[0].data.foreach_get('uv', uv); m.calc_loop_triangles(); T = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', T); return P[vi], N, uv.reshape(-1, 2), T.reshape(-1, 3), vi
def grad(vol, org, res, P):
    """sharp surface direction at points P (n x 3)"""
    q = ((P - org) / res).T; g = []
    for i in range(3): d = np.zeros((3, 1), F); d[i] = 0.75; g.append(map_coordinates(vol, q + d, order=1, mode='nearest') - map_coordinates(vol, q - d, order=1, mode='nearest'))
    g = np.stack(g, 1); return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)
def tangents(P, N, uv, T):
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; d1, d2 = uv[T[:, 1]] - uv[T[:, 0]], uv[T[:, 2]] - uv[T[:, 0]]; r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; r = np.where(np.abs(r) < 1e-12, 1e-12, r)[:, None]; return (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r, (e2 * d1[:, :1] - e1 * d2[:, :1]) / r
def bake(parts, size, file, others=None, reach=0.03):
    """writes the detail picture: red and green bend the light, blue is shade in the cracks"""
    nx = np.full((size, size), 0.5, F); ny = nx.copy(); ao = np.ones((size, size), F); done = np.zeros((size, size), bool); col = np.ones((size, size, 4), F); t0 = time.time()
    for p in parts:
        P, N, uv, T, _ = arrays(p.obj, p.smooth); TA, BI = tangents(P, N, uv, T); px = uv * size - 0.5; XY, B, I = [], [], []
        for k, t in enumerate(T):
            a, b, c = px[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1; x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2; x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size), min(y1, size)
            if x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); X, Y = X.ravel(), Y.ravel(); den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9: continue
            w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den; w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den; w2 = 1 - w0 - w1; e = 0.6 * (abs(den) ** -0.5) + 1e-4; ok = (w0 > -e) & (w1 > -e) & (w2 > -e)
            if ok.any(): XY.append(np.stack([X[ok], Y[ok]], 1)); w = np.clip(np.stack([w0[ok], w1[ok], w2[ok]], 1), 0, 1); B.append(w / w.sum(1, keepdims=True)); I.append(np.full(ok.sum(), k))
        XY, B, I = np.concatenate(XY), np.concatenate(B).astype(F), np.concatenate(I); tri = T[I]; Q = (P[tri] * B[..., None]).sum(1); n = (N[tri] * B[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; S = Q.copy()
        for _ in range(3): d = map_coordinates(p.vol, ((S - p.org) / p.res).T, order=1, mode='nearest'); S -= n * np.clip(d, -p.res * 4, p.res * 4)[:, None]
        g = grad(p.vol, p.org, p.res, S); bad = (g * n).sum(1) < 0.2; g[bad] = n[bad]
        if p.fine is not None: # tiny surface pattern, as height in metres
            h0 = p.fine(S.T); e = 0.00025; dh = np.stack([(p.fine((S + np.eye(3, dtype=F)[i] * e).T) - h0) / e for i in range(3)], 1); dh -= g * (dh * g).sum(1, keepdims=True); g = g - dh; g /= np.linalg.norm(g, axis=1, keepdims=True)
        t, bi = TA[I], BI[I]; t = t - n * (t * n).sum(1, keepdims=True); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; s = np.sign((np.cross(n, t) * bi).sum(1))[:, None]; bt = np.cross(n, t) * s; nx[XY[:, 1], XY[:, 0]] = (g * t).sum(1) * 0.5 + 0.5; ny[XY[:, 1], XY[:, 0]] = (g * bt).sum(1) * 0.5 + 0.5
        sh = np.zeros(len(S), F); W = 0
        for st in (0.06, 0.16, 0.35, 0.65, 1.0): # how open is the air in front of this point
            h = st * reach; R = S + g * h; d = map_coordinates(p.vol, ((R - p.org) / p.res).T, order=1, mode='constant', cval=h)
            for o in (others or {}).get(p.name, []): d = np.minimum(d, map_coordinates(o.vol, ((R - o.org) / o.res).T, order=1, mode='constant', cval=h))
            w = 1 - st * 0.55; sh += w * np.clip(d / h, 0, 1); W += w
        ao[XY[:, 1], XY[:, 0]] = np.clip(sh / W * 1.12, 0, 1); done[XY[:, 1], XY[:, 0]] = True
        if p.tint is not None: col[XY[:, 1], XY[:, 0]] = p4(p.tint(S.T, g.T))
    for _ in range(10): # grow colours past the edges so no seams show
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): sd = np.roll(done, (dy, dx), (0, 1)) & ~done; [A.__setitem__(sd, np.roll(A, (dy, dx), (0, 1))[sd]) for A in (nx, ny, ao, col)]; done |= sd
    im = np.stack([nx, ny, ao], 2)[::-1]; save(im, file); any(p.tint is not None for p in parts) and save(half_size(np.concatenate([np.clip(col[..., :3], 0, 1) ** (1 / 2.2), col[..., 3:]], 2)[::-1]), file.replace('.webp', '-c.webp')); print(f'{file}: {time.time() - t0:.1f}s', flush=True)
def half_size(a): return a if a.shape[0] <= 1024 else a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3))
def p4(c): c = np.clip(c, 0, 1); return np.concatenate([c, np.ones_like(c[:1])]).T if len(c) == 3 else c.T
def lower(o, tris, name):
    """a cheaper copy for soldiers far away"""
    c = o.copy(); c.data = o.data.copy(); c.name = name; bpy.context.collection.objects.link(c); only(c); d = c.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / len(c.data.polygons)); bpy.ops.object.modifier_apply(modifier='d'); return c
def item(o, sm=60, scale=None, **k): P, N, uv, T, _ = arrays(o, sm); return dict(P=P * np.array(scale or (1, 1, 1), F), N=N, uv=uv, T=T, **k)
def mix(c, k, t): k = np.array(k, F).reshape(-1, 1); return c * (1 - t) + k * t
def edge(x, w=.0006): return np.clip(.5 - x / (2 * w), 0, 1)
def save(im, file, q=90): Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, file), quality=q, method=6); print(file, os.path.getsize(os.path.join(OUT, file)) // 1024, 'KB')

# ---------- a small file the game can read without a loader library ----------
def pack(file, items):
    """items: name -> dict(P, N, uv, T, and optionally col (n x 3), bi/bw (n x 4 bones and weights), extra (json))"""
    head, blob = {}, bytearray()
    def put(a): i = len(blob); blob.extend(a.tobytes()); blob.extend(b'\0' * (-len(blob) % 4)); return i
    for name, d in items.items():
        P, N, uv, T = d['P'], d['N'], d['uv'], d['T']; cols = [np.round(P, 6), np.round(N, 2), np.round(uv, 5)]
        for k in ('col', 'bi', 'bw'):
            if k in d: cols.append(np.round(d[k], 3))
        _, first, inv = np.unique(np.concatenate(cols, 1), axis=0, return_index=True, return_inverse=True); T = inv.reshape(-1)[T]; order = np.full(len(first), -1); flat = T.ravel(); _, fi = np.unique(flat, return_index=True); seq = flat[np.sort(fi)]; order[seq] = np.arange(len(seq)); T = order[T]; idx = first[seq]; P, N, uv = P[idx], N[idx], uv[idx]
        lo, sc = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-6); h = {'n': len(P), 'lo': [round(float(x), 6) for x in lo], 'sc': [round(float(x), 6) for x in sc], 'p': put(np.round((P - lo) / sc * 65535).astype('<u2')), 'nrm': put(np.round(np.clip(np.c_[N, np.zeros(len(N))], -1, 1) * 127).astype('i1')), 'uv': put(np.round(np.clip(uv, 0, 1) * 65535).astype('<u2')), 'i': put(T.astype('<u2' if len(P) < 65536 else '<u4').ravel()), 'ni': int(T.size)}
        if 'col' in d: h['c'] = put(np.c_[np.round(np.clip(d['col'][idx], 0, 1) * 255), np.full(len(idx), 255)].astype('u1'))
        if 'bi' in d: h['bi'] = put(d['bi'][idx].astype('u1')); w = np.round(d['bw'][idx] * 255).astype(int); w[:, 0] += 255 - w.sum(1); h['bw'] = put(w.astype('u1'))
        if 'extra' in d: h['x'] = d['extra']
        head[name] = h; print(f'  {name}: {len(P)} points, {T.size // 3} triangles')
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(os.path.join(OUT, file), 'wb') as f: f.write(b'DZM1' + struct.pack('<I', len(j)) + j + bytes(blob))
    print(file, os.path.getsize(os.path.join(OUT, file)) // 1024, 'KB')
def start(): bpy.ops.wm.read_factory_settings(use_empty=True); os.makedirs(OUT, exist_ok=True)
def look(objs, file, cams, size=(900, 700), tex=None, sm=35):
    """a quick picture to judge the shape by"""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = size; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.55, 0.62, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    l = bpy.data.lights.new('l', 'SUN'); l.energy = 3.2; l.angle = 0.1; lo = bpy.data.objects.new('l', l); sc.collection.objects.link(lo); lo.rotation_euler = (0.9, 0.3, 0.6)
    for o in bpy.data.objects:
        if o.type == 'MESH': o.hide_render = o not in objs
    for o in objs:
        m = bpy.data.materials.new('m'); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.8; b.inputs['Base Color'].default_value = (0.3, 0.27, 0.2, 1)
        if tex:
            t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(OUT, tex)); t.image.colorspace_settings.name = 'Non-Color'; s = N.new('ShaderNodeSeparateColor'); c = N.new('ShaderNodeCombineColor'); nm = N.new('ShaderNodeNormalMap'); c.inputs[2].default_value = 1; L.new(t.outputs[0], s.inputs[0]); L.new(s.outputs[0], c.inputs[0]); L.new(s.outputs[1], c.inputs[1]); L.new(c.outputs[0], nm.inputs[1]); L.new(nm.outputs[0], b.inputs['Normal']); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 0.85; base = (0.3, 0.27, 0.2, 1); cf = os.path.join(OUT, tex.replace('.webp', '-c.webp'))
            if os.path.exists(cf): ct = N.new('ShaderNodeTexImage'); ct.image = bpy.data.images.load(cf); L.new(ct.outputs[0], mx.inputs[6])
            else: mx.inputs[6].default_value = base
            L.new(s.outputs[2], mx.inputs[7]); L.new(mx.outputs[2], b.inputs['Base Color'])
        o.data.materials.clear(); o.data.materials.append(m)
    from mathutils import Vector
    for i, (e, t, lens) in enumerate(cams): c = bpy.data.cameras.new('c'); c.lens = lens; c.clip_start = 0.005; co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); co.location = e; co.rotation_mode = 'QUATERNION'; d = Vector(t) - Vector(e); z = -d.normalized(); up = Vector((0, 1, 0)); x = up.cross(z).normalized(); y = z.cross(x); from mathutils import Matrix; co.rotation_quaternion = Matrix((x, y, z)).transposed().to_quaternion(); sc.camera = co; sc.render.filepath = f'{file}-{i}.png'; bpy.ops.render.render(write_still=True)
