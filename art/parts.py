"""Machine parts: materials, simple shapes and the worn metal finish. Shared by guns.py and robots.py."""
from sculpt import *
m = mirror; hp = np.pi / 2
# ---------- materials: colour, gloss (under 0.6 counts as metal), how easily edges wear, surface ----------
MAT = dict(poly=((.021, .021, .023), .80, .12, 'stip'), rub=((.013, .013, .013), .98, 0, 'stip'), steel=((.050, .052, .056), .50, .75, 'brush'), dark=((.020, .020, .022), .54, .8, 'brush'), bright=((.30, .30, .30), .40, .2, 'brush'), grey=((.13, .135, .14), .46, .5, 'brush'), wood=((.150, .058, .020), .66, .25, 'wood'), tan=((.235, .175, .100), .80, .18, 'stip'), olive=((.062, .070, .034), .80, .30, 'stip'), brass=((.46, .27, .075), .38, .1, 'brush'), copper=((.42, .16, .07), .40, 0, 'brush'), red=((.36, .030, .016), .68, .2, 'stip'), glass=((.030, .045, .075), .2, 0, 'none'), white=((.62, .62, .58), .8, 0, 'none'), lead=((.09, .09, .095), .6, .1, 'none'), plate=((.150, .162, .165), .59, .7, 'cast'), plate2=((.078, .084, .088), .58, .7, 'cast'), mark=((.33, .030, .014), .6, .8, 'cast'), hazard=((.40, .215, .018), .59, .8, 'cast'), glow=((1., .13, .03), .12, 0, 'none'), rust=((.105, .046, .022), .92, .9, 'cast'), soot=((.030, .027, .025), .95, .6, 'cast'), paint1=((.085, .135, .150), .72, .9, 'cast'), paint2=((.235, .175, .085), .74, .9, 'cast'), stone=((.255, .245, .225), .95, .4, 'cast'), coat0=((.060, .072, .050), 1., 0, 'weave'), coat1=((.085, .020, .016), 1., 0, 'weave'), flag0=((.045, .16, .075), 1., 0, 'weave'), flag1=((.40, .022, .014), 1., 0, 'weave'), scarf=((.20, .165, .12), 1., 0, 'weave'), leather=((.055, .030, .018), .66, .2, 'stip'), cloth=((.085, .088, .048), 1., 0, 'weave'))
NM = list(MAT)
# ---------- pieces ----------
def prof(pts, w, r=.003, x=0, taper=0):
    """a side view given as (z, y) points, as wide as w, with rounded edges"""
    A = np.array(pts, F); B = np.roll(A, -1, 0); mid, hw = x, w / 2
    def f(P):
        z, y = P[2], P[1]; d = np.full(z.shape, 1e9, F); s = np.ones(z.shape, bool)
        for a, b in zip(A, B):
            e = b - a; q = np.stack([z - a[0], y - a[1]]); t = np.clip((q[0] * e[0] + q[1] * e[1]) / (e @ e + 1e-12), 0, 1); k = q - np.outer(e, t); d = np.minimum(d, (k * k).sum(0)); c1, c2, c3 = y >= a[1], y < b[1], e[0] * q[1] > e[1] * q[0]; s ^= (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
        d = np.sqrt(d) * np.where(s, 1, -1) + r; h = np.abs(P[0] - mid) - hw + r; return np.minimum(np.maximum(d, h), 0) + np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(h, 0) ** 2) - r
    return f
def bx(w, h, l, x, y, z, r=.0015, rx=0, rz=0, ry=0): return box((x, y, z), (w / 2, h / 2, l / 2), min(r, w * .45, h * .45, l * .45), rot(rx, ry, rz) if rx or rz or ry else None)
def tz(r, z0, z1, y=0, x=0, r2=None, e=.0008): return cyl((x, y, z1), (x, y, z0), r if r2 is None else r2, r, e) if r2 is not None else cyl((x, y, z0), (x, y, z1), r, r, e) # along the barrel, r at the front
def tx(r, x0, x1, y, z, e=.0005): return cyl((x0, y, z), (x1, y, z), r, r, e)
def ty(r, y0, y1, x, z, e=.0006, r2=None): return cyl((x, y0, z), (x, y1, z), r, r2, e)
def every(f, p, n, axis=2, o=0):
    """n copies of f, p apart, the first at o"""
    def g(P): Q = P.copy(); k = np.clip(np.round((P[axis] - o) / p), 0, n - 1); Q[axis] = P[axis] - o - k * p; return f(Q)
    return g
def slots(z0, z1, n, y, h, w=.2, l=.62, x=0): p = (z1 - z0) / n; return every(lambda P: box((x, y, 0), (w, h / 2, p * l / 2), min(h, p * l) * .48)(P), p, n, 2, z0 + p / 2)
def rail(z0, z1, y, w=.0212): n = int((z1 - z0) / .010); return [('dark', union(bx(w * .8, .006, z1 - z0, 0, y - .001, (z0 + z1) / 2), every(bx(w, .0055, .0054, 0, y + .0042, 0, .0009), .010, n, 2, z0 + .005)))]
def pin(z, y, hw, r=.0031, s=0): f = tx(r, -hw - .0009, hw + .0009, y, z); return [('dark', cut(f, *([bx(.0024, r * 2.4, .0009, sg * (hw + .0012), y, z, .0002, rx=s) for sg in (-1, 1)] if s else [tx(r * .42, -.1, -hw - .0003, y, z), tx(r * .42, hw + .0003, .1, y, z)])))]
# ---------- finish ----------
def wood(P): q = P * np.array([[9], [7], [1.1]], F); r = noise(q, .045, 7); return np.sin(r * 9 + noise(P * np.array([[30], [30], [2]], F), .05, 8) * 1.5)
def finish(ps, z=1.):
    """colour, wear and surface for a list of (material, shape). z: how much bigger than a gun the thing is"""
    idx = np.array([NM.index(k) for k, _ in ps]); fs = [f for _, f in ps]; U = union(*fs); tab = np.array([[*MAT[k][0], MAT[k][1], MAT[k][2]] for k in NM], F); isw = NM.index('wood')
    def which(P): D = np.stack([f(P) for f in fs]); return idx[D.argmin(0)]
    def tint(P, N):
        k = which(P); c = tab[k].T.copy(); w = c[4]; c = c[:4]; e1 = np.clip((U(P - N * .0016 * z) + .0016 * z) / (.0016 * z) * 1.5 - .30, 0, 1); n1 = noise(P, .009 * z, 21); n2 = noise(P, .0028 * z, 22); metal = tab[k, 3] < .6; e = np.clip(e1 * 1.25 + n1 * .30 + n2 * .25 - .28, 0, 1) * w; scr = np.clip(noise(P * np.array([[5], [5], [1]], F), .010 * z, 23) * 2.2 - 1.55, 0, 1) * w * .8; e = np.clip(e + scr, 0, 1); hi = np.where(metal, np.array([[.27], [.265], [.255], [.40]], F), c * np.array([[2.1], [2.0], [1.9], [1]], F) + np.array([[.02], [.018], [.015], [0]], F)); c = c * (1 - e) + hi * e
        W = k == isw
        if W.any(): g = wood(P[:, W]); c[:3, W] *= 1 + .38 * g; c[3, W] *= 1 - .05 * g
        c[:3] *= 1 + .16 * n1 + .08 * n2; d = np.clip(noise(P, .030 * z, 24) - .10, 0, 1) * .35; c[:3] = c[:3] * (1 - d) + np.array([[.060], [.046], [.032]], F) * d; c[3] = np.clip(c[3] + d * .5, .2, 1); G = k == NM.index('glow'); c[:3, G] = np.array(MAT['glow'][0], F)[:, None]; c[3, G] = MAT['glow'][1]; return c
    def fine(P):
        k = which(P); kind = np.array([['none', 'stip', 'brush', 'wood', 'weave', 'cast'].index(MAT[a][3]) for a in NM])[k]; h = np.zeros(P.shape[1], F)
        for n, f in ((1, lambda Q: .00013 * noise(Q, .0011, 31)), (2, lambda Q: .00003 * noise(Q * np.array([[6], [6], [1]], F), .004, 32) + .00005 * noise(Q, .006, 33)), (3, lambda Q: .00012 * wood(Q)), (4, lambda Q: .00016 * np.sin(Q[2] * 2400) * np.sin(Q[1] * 2400)), (5, lambda Q: .00030 * z * noise(Q, .0035 * z, 34) + .00045 * z * noise(Q, .016 * z, 35))):
            w = kind == n; h[w] = f(P[:, w])
        return h
    return U, tint, fine
