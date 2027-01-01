"""A gloved hand with 16 bones. Right hand, held like a handshake: fingers to -Z, thumb up, palm facing -X. The game mirrors it for the left."""
import sys; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from sculpt import *
start()
# name: knuckle (x, y, z), segment lengths, radii at the joints, how far it leans up or down
FING = {'index': ((.027, .0315, -.036), (.044, .026, .021), (.0108, .0100, .0092, .0082), .07), 'middle': ((.029, .0105, -.041), (.048, .030, .022), (.0110, .0102, .0094, .0083), .01), 'ring': ((.028, -.0105, -.038), (.045, .028, .022), (.0106, .0098, .0090, .0080), -.05), 'pinky': ((.0245, -.0300, -.030), (.035, .021, .019), (.0096, .0088, .0081, .0073), -.13)}
REST = (.10, .16, .12)
bones = [dict(p=(0, 0, .05), ax=(0, 1, 0), up=-1)]; seg = {}; fing_f, pads, seams, tips = [], [], [], []
for name, (k, L, R, lean) in FING.items():
    p = np.array(k, float); a = 0; pts = [p.copy()]; up = 0
    for i, l in enumerate(L):
        a += REST[i]; d = np.array([-np.sin(a), np.sin(lean), -np.cos(a) * np.cos(lean)]); d /= np.linalg.norm(d); bones.append(dict(p=tuple(p), ax=(0, np.cos(lean * .4), 0), up=up)); up = len(bones) - 1; seg[up] = (p.copy(), p + d * l, R[i], name); back = np.array([np.cos(a), 0, -np.sin(a)])
        c = p + d * l * .52 + back * (R[i] * .97); M = np.stack([back, np.cross(-d, back), -d], 1).astype(F)
        if i < 2: pads.append(box(c, (.0030, R[i] * .66, l * .30), .0022, M))
        for s in (-1, 1): seams.append(cone(p + np.array([0, s * R[i], 0]) * .99 + d * l * .1, p + d * l * .95 + np.array([0, s * R[i + 1], 0]) * .99, .0006, .0006))
        p = p + d * l; pts.append(p.copy())
    f = chain(pts, R, .003); joints = [cone(pts[i] + np.array([-R[i] * 1.12, -R[i] * .7, 0]), pts[i] + np.array([-R[i] * 1.12, R[i] * .7, 0]), .0017, .0017) for i in (1, 2)]; f = carve(f, union(*joints), .003); tips.append(np.array(pts)); fing_f.append(f)
T = [np.array(x, float) for x in ((.0175, .0240, .0370), (.0115, .0520, .0120), (.0075, .0660, -.0170), (.0040, .0745, -.0410))]; TR = (.0155, .0128, .0112, .0094); up = 0; thumb = chain(T, TR, .004)
for i in range(3):
    d = T[i + 1] - T[i]; d /= np.linalg.norm(d); m = np.array([-.88, -.42, -.05]); m -= d * (m @ d); m /= np.linalg.norm(m); ax = np.cross(d, m); bones.append(dict(p=tuple(T[i]), ax=tuple(ax), up=up)); up = len(bones) - 1; seg[up] = (T[i], T[i + 1], TR[i], 'thumb'); b = -m
    if i: M = np.stack([b, np.cross(-d, b), -d], 1).astype(F); pads.append(box(T[i] + d * np.linalg.norm(T[i + 1] - T[i]) * .5 + b * TR[i] * .97, (.0030, TR[i] * .64, .0088), .0021, M))
palm = blend(.014, box((.0275, .0005, .004), (.0115, .0385, .040), .0105), ellipsoid((.0165, .0210, .0290), (.0150, .0185, .0310)), ellipsoid((.0180, -.0250, .0200), (.0135, .0150, .0320)), cone((.0235, 0, .046), (.022, 0, .074), .0265, .0245), *[ball(np.array(FING[n][0]) + np.array([.0005, 0, .004]), .0118) for n in FING])
hand = blend(.009, palm, lambda P: np.minimum.reduce([f(P) for f in fing_f]), thumb)
back_plate = blend(.004, *[box(np.array(FING[n][0]) + np.array([.0118, 0, .0020]), (.0046, .0086, .0112), .0036) for n in FING], *[cone(np.array(FING[a][0]) + np.array([.0112, 0, .006]), np.array(FING[b][0]) + np.array([.0112, 0, .006]), .0042, .0042) for a, b in (('index', 'middle'), ('middle', 'ring'), ('ring', 'pinky'))]); ribs = union(*[box(np.array(FING[n][0]) + np.array([.0166, 0, -.0030 + i * .0045]), (.0010, .0055, .0008), .0006) for n in FING for i in range(3)])
ridge = union(*[box((.0395 - .0022 * abs(i - 1.5) ** 1.6, .0205 - i * .0125, .020), (.0030, .0040, .0135), .0016, rot(0, 0, (1.5 - i) * -.16)) for i in range(4)])
def ell(r0, r1, z0, z1, x=.0225, r=.0015): # a flat band around the wrist
    def f(P): q = np.stack([(P[0] - x) / r0, P[1] / r1, np.zeros_like(P[2])]); k = (length(q) - 1) * min(r0, r1); w = np.abs(P[2] - (z0 + z1) / 2) - (z1 - z0) / 2; return np.minimum(np.maximum(k + r, w + r), 0) + np.sqrt(np.maximum(k + r, 0) ** 2 + np.maximum(w + r, 0) ** 2) - r
    return f
cuff = ell(.0258, .0305, .050, .093); hem = union(ell(.0272, .0319, .0875, .0935), ell(.0272, .0319, .0495, .0525)); strap = ell(.0282, .0329, .0585, .0765); tab = box((.0508, .004, .0675), (.0022, .0155, .0082), .0018); stitch = union(*[box((.0528, .004 + s * .0125, .0605 + i * .0023), (.0009, .0005, .0007), .0003) for s in (-1, 1) for i in range(7)])
palm_pad = blend(.004, ellipsoid((.0095, -.0235, .0190), (.0060, .0120, .0210)), ellipsoid((.0080, .0165, .0300), (.0055, .0110, .0180)))
body = blend(.003, hand, palm_pad); body = union(body, cuff); body = blend(.0016, body, back_plate, *pads, ridge, strap, tab, hem); body = union(body, ribs, stitch); body = body; wr = lambda P: .0005 * noise(P, .006, 3) + folds(P, (0, 0, .03), (0, 0, 1), 60, .0009, 5) * np.exp(-((P[2] - .046) / .010) ** 2)
solid = puff(body, wr); solid = cut(solid, ell(.0236, .0283, .080, .12)) # hollow sleeve end
hardf = union(back_plate, *pads, ridge); soft_f = blend(.003, hand, palm_pad)
def edge(x, w=.00035): return np.clip(.5 - x / (2 * w), 0, 1)
def palm_line(P):
    a = np.full(P.shape[1], .0165, F); d = np.full(P.shape[1], 1., F); x = a.copy()
    for t in tips: z = t[::-1, 2]; y = np.interp(P[2], z, t[::-1, 1]); e = np.abs(P[1] - y); m = e < d; d[m] = e[m]; x[m] = np.interp(P[2], z, t[::-1, 0])[m]
    k = np.clip((-.018 - P[2]) / .03, 0, 1) * np.clip((.046 - P[1]) / .006, 0, 1); k = k * k * (3 - 2 * k); return P[0] - (a * (1 - k) + (x - .0002) * k) # where leather meets knit, down the side of the hand
def tint(P, N):
    lea = edge(palm_line(P) * 1.0 + .0022, .0004) * edge(P[2] - .049, .0004); hard = edge(hardf(P) - soft_f(P) + .0002, .0003) * (hardf(P) < .0016); st = edge(np.minimum(strap(P), tab(P)) - .0005, .0003) * (P[2] > .05)
    c = np.array([[.62], [.62], [.62]], F); mix = lambda c, k, t: c * (1 - t) + np.array(k, F).reshape(3, 1) * t
    c = mix(c, (.235, .195, .160), lea); c = mix(c, (.15, .15, .15), st); c = mix(c, (.085, .085, .09), hard); c = mix(c, (.62, .60, .55), (stitch(P) < .0005) * 1.); c = mix(c, (.62, .58, .50), edge(np.abs(palm_line(P) + .0052) - .00035, .0002) * (np.sin(P[2] * 2600 + P[1] * 1900) > -.1) * lea * (1 - hard)); return c * (1 + .12 * noise(P, .012, 9) + .05 * noise(P, .003, 4))
def fine(P):
    knit = .00010 * np.sin(P[1] * 3300) * np.sin(P[2] * 3300 + np.sin(P[1] * 1650) * 1.5); grain = .00011 * noise(P, .0014, 12) + .00018 * noise(P, .0045, 13); hard = hardf(P) < soft_f(P) + .0002; seam = -.0005 * np.exp(-((palm_line(P) + .0022) / .0005) ** 2)
    return np.where(hard, grain * .25, np.where(palm_line(P) < -.0022, grain, knit)) + np.where(hard, 0, seam)
H = Part('hand', solid, (-.022, -.056, -.145), (.056, .088, .096), .0007, 3400, tint, fine, 60); build(H)
if '--quick' not in sys.argv: unwrap([H], .006, 60); bake([H], 1024, 'hand.webp', reach=.016)
P, N, uv, Tr, vi = arrays(H.obj, 60) if H.obj.data.uv_layers else (None,) * 5
if P is not None:
    n = len(P); W = np.zeros((n, 16)); pts = P.astype(float)
    def along(i): a, b, r, _ = seg[i]; ab = b - a; L = np.linalg.norm(ab); t = ((pts - a) @ ab) / L; return np.linalg.norm(pts - a - np.outer(np.clip(t, 0, L), ab / L), axis=1) - r, t, L
    D = {i: along(i) for i in seg}; fam = {}; [fam.setdefault(seg[i][3], []).append(i) for i in seg]; near = np.stack([np.min([D[i][0] for i in fam[k]], 0) for k in fam], 1); who = near.argmin(1); keys = list(fam); soft = lambda x, w: np.clip(x / w + .5, 0, 1)
    for k, name in enumerate(keys):
        m = who == k; ch = fam[name]; w0 = .016 if name != 'thumb' else .026; g = soft(D[ch[0]][1] - (.003 if name != 'thumb' else .012), w0); g = g * g * (3 - 2 * g); g = np.where(near[:, k] > .012, 0, g)
        j1 = soft(D[ch[1]][1], .011); j2 = soft(D[ch[2]][1], .010); W[m, 0] = (1 - g)[m]; W[m, ch[0]] = (g * (1 - j1))[m]; W[m, ch[1]] = (g * j1 * (1 - j2))[m]; W[m, ch[2]] = (g * j1 * j2)[m]
    far = P[:, 2] > .045; W[far] = 0; W[far, 0] = 1; W /= W.sum(1, keepdims=True); bi = np.argsort(-W, 1)[:, :4]; bw = np.take_along_axis(W, bi, 1); bw /= bw.sum(1, keepdims=True)
    pack('hand.bin', {'hand': dict(P=P, N=N, uv=uv, T=Tr, bi=bi, bw=bw, extra={'bones': [dict(p=[round(float(x), 5) for x in b['p']], ax=[round(float(x), 4) for x in b['ax']], up=b['up']) for b in bones]})})
def pose(curl, spread=0.0):
    """bend the mesh by its bones, to check the joints"""
    from mathutils import Matrix, Vector, Quaternion
    M = []
    for b in bones:
        i = len(M); k = 0 if i == 0 else curl[(i - 1) % 3] * (.55 if i > 12 else 1); p = Vector(b['p']); R = Matrix.Translation(p) @ Quaternion(Vector(b['ax']), k).to_matrix().to_4x4() @ Matrix.Translation(-p); M.append(M[b['up']] @ R if b['up'] >= 0 else R)
    A = np.array([np.array(m) for m in M]); V = np.empty(len(H.obj.data.vertices) * 3, F); H.obj.data.vertices.foreach_get('co', V); V = V.reshape(-1, 3); wv = np.zeros((len(V), 16)); wv[vi] = W; q = np.einsum('vb,bij,vj->vi', wv, A, np.c_[V, np.ones(len(V))])[:, :3]; o = H.obj.copy(); o.data = H.obj.data.copy(); bpy.context.collection.objects.link(o); o.data.vertices.foreach_set('co', q.astype(F).ravel()); o.data.update(); return o
if '--look' in sys.argv:
    f = sys.argv[sys.argv.index('--look') + 1]; look([H.obj], f, [((.42, .16, -.10), (.02, .01, -.025), 50), ((-.40, .10, -.14), (.02, .01, -.025), 50)], tex='hand.webp'); o = pose((1.25, 1.45, .9)); look([o], f + 'f', [((.34, .22, -.20), (.01, .01, -.01), 60), ((-.36, .14, -.20), (.01, .01, -.01), 60)], tex='hand.webp')
