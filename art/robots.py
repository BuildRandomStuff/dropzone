"""Enemy machines. robots.py [names...] [--quick] [--look file]. Metres, standing on y = 0, -Z is forward. Limbs hang from their joint at 0."""
import sys; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from parts import *
start(); B = {}
def bot(f): B[f.__name__] = f; return f
def rx(f, a, o=(0, 0, 0)): return move(f, o, rot(a))
def bolts(pts, r=.008, d='x', h=.006):
    k = dict(x=(h, 0, 0), y=(0, h, 0), z=(0, 0, h))[d]; return union(*[cyl(tuple(np.array(p) - np.array(k)), tuple(np.array(p) + np.array(k)), r, r, .0015) for p in pts])
def vents(x, y, z, w, n, p, t=.006, d=.03): return union(*[box((x, y - i * p, z), (w / 2, t / 2, d / 2), .002) for i in range(n)])
def hose(pts, r): return chain(pts, [r] * len(pts))
def piston(a, b, r):
    a, b = np.array(a, F), np.array(b, F); k = a + (b - a) * .55; return [('dark', cyl(tuple(a), tuple(k), r, r, .002)), ('bright', cyl(tuple(k), tuple(b), r * .58, r * .58, .001)), ('dark', union(ball(a, r * 1.15), ball(b, r * 1.0)))]

# ---------- iron trooper: origin at the hips, 0.80 above the ground ----------
@bot
def body():
    keel = prof([(-.110, .05), (.095, .05), (.120, .17), (.135, .42), (.095, .50), (-.055, .50), (-.150, .40), (-.165, .25)], .30, .022)
    chest = inter(keel, half((1, .22, 0), .205), half((-1, .22, 0), .205)); chest = cut(chest, m(box((.095, .315, -.185), (.060, .060, .034), .010, rot(-.10))), box((0, .30, -.17), (.0035, .30, .03)), box((0, .195, 0), (.3, .0030, .3)))
    plates = m(blend(.004, box((.088, .320, -.150), (.050, .048, .014), .008, rot(-.10)), bx(.05, .008, .012, .088, .320, -.166)))
    waist = union(ty(.072, -.04, .07, 0, .0, .006), *[torus((0, -.02 + i * .026, 0), (0, 1, 0), .072, .007) for i in range(4)]); hip = blend(.010, bx(.24, .085, .15, 0, -.045, .01, .02), tx(.062, -.155, .155, -.005, 0, .006)); skirt = m(box((.085, -.085, -.078), (.060, .055, .010), .006, rot(-.18)))
    sh = m(blend(.008, tx(.060, .13, .205, .395, .01, .006), ball((.17, .395, .01), .066))); col = blend(.006, ty(.060, .47, .535, 0, -.01, .006), torus((0, .500, -.01), (0, 1, 0), .068, .012))
    pack = blend(.006, bx(.235, .30, .10, 0, .315, .170, .016), bx(.16, .08, .09, 0, .47, .15, .012)); core = tz(.058, .19, .232, .315, 0, None, .004); ring = cut(tz(.075, .18, .240, .315, 0, None, .005), tz(.060, .1, .3, .315)); pack = cut(pack, tz(.058, .19, .3, .315), m(vents(.088, .42, .222, .038, 7, .018)))
    stacks = m(cut(ty(.019, .42, .60, .085, .175, .002), ty(.0145, .5, .7, .085, .175))); hs = m(union(hose([(.105, .18, .15), (.135, .10, .12), (.10, .00, .07)], .011), hose([(.06, .16, .16), (.07, .06, .13), (.055, .00, .06)], .009)))
    rv = m(bolts([(.150, .24 + i * .05, -.02 + .01 * i) for i in range(4)] + [(.150, .26 + i * .05, .07) for i in range(4)], .0075)); stripe = inter(keel, union(bx(.05, .6, .6, .118, .3, 0)), lambda P: np.abs(chest(P)) - .0015, half((0, -1, 0), -.37)); cable = m(hose([(.05, .05, -.10), (.045, .0, -.088), (.05, -.04, -.06)], .008))
    return [('plate', union(chest, plates)), ('mark', stripe), ('dark', union(waist, sh, col, hs, cable)), ('plate2', union(hip, pack, skirt)), ('steel', union(ring, stacks, rv)), ('glow', union(core, m(bx(.028, .010, .012, .088, .262, -.150, .003))))]
@bot
def head():
    sk = prof([(-.120, .045), (-.135, .085), (-.095, .165), (.045, .175), (.090, .130), (.090, .050), (.040, .015), (-.070, .012)], .165, .018); sk = inter(sk, half((1, .55, 0), .140), half((-1, .55, 0), .140)); slot = box((0, .092, -.120), (.070, .017, .050), .006); jaw = m(blend(.003, box((.045, .030, -.085), (.022, .020, .045), .006), vents(.045, .038, -.128, .026, 3, .011, .004, .012))); crest = prof([(-.07, .165), (.05, .172), (.075, .150), (.05, .205), (-.03, .198)], .022, .005)
    ears = m(blend(.003, tx(.034, .078, .096, .085, .02, .003), tx(.022, .09, .104, .085, .02, .002))); ant = union(ty(.0042, .09, .30, .094, .035), ball((.094, .30, .035), .0075)); neck = union(ty(.040, -.05, .03, 0, .005, .004), *[torus((0, -.035 + i * .018, .005), (0, 1, 0), .040, .006) for i in range(3)])
    return [('plate', cut(sk, slot, bx(.004, .3, .3, .045, .2, 0), bx(.004, .3, .3, -.045, .2, 0))), ('mark', crest), ('dark', union(jaw, neck, ears, inter(slot, half((0, 0, -1), .098)))), ('glow', union(tx(.0125, -.058, .058, .092, -.101, .003))), ('steel', union(ant, m(bolts([(.070, .13, -.05), (.078, .060, -.05), (.075, .125, .06)], .006))))]
@bot
def arm(): # shoulder at 0, gun points forward, the same on both sides
    sh = blend(.010, ellipsoid((0, .012, 0), (.072, .078, .085)), bx(.11, .07, .11, 0, .045, 0, .016)); sh = cut(sh, tx(.045, -.03, .03, -.05, 0)); up = blend(.006, bx(.058, .17, .066, 0, -.12, .01, .012), tx(.040, -.045, .045, -.225, .02, .005)); fore = prof([(.075, -.265), (.085, -.195), (-.02, -.170), (-.235, -.180), (-.265, -.205), (-.265, -.250), (-.10, -.285)], .088, .012); fore = cut(fore, slots(-.235, -.10, 4, -.205, .016)); lid = bx(.060, .02, .17, 0, -.172, -.10, .006)
    b = [tz(.0125, -.50, -.25, -.212 - .0 * i, x, None, .001) for i, x in enumerate((-.021, .021))]; br = [tz(.0175, -.52, -.455, -.212, x, None, .002) for x in (-.021, .021)]; hole = union(*[tz(.0095, -.6, -.48, -.212, x) for x in (-.021, .021)]); clamp_ = union(bx(.075, .034, .020, 0, -.212, -.36, .004), bx(.070, .03, .016, 0, -.212, -.30, .004)); mag = blend(.004, cyl((-.036, -.315, -.03), (.036, -.315, -.03), .062, .062, .004), bx(.05, .05, .07, 0, -.275, -.03, .005)); mag = cut(mag, *[tx(.010, -.1, .1, -.315 + .038 * np.sin(a), -.03 + .038 * np.cos(a)) for a in np.arange(6) * np.pi / 3])
    return [('plate', union(sh, fore)), ('mark', inter(bx(.3, .3, .030, 0, .03, 0), lambda P: np.abs(sh(P)) - .0014)), ('plate2', union(up, lid)), ('dark', union(cut(union(*br), hole), *b, mag)), ('steel', union(clamp_, bolts([(-.044, -.20, .05), (.044, -.20, .05), (-.044, -.24, -.05), (.044, -.24, -.05), (.046, -.225, .02), (-.046, -.225, .02)], .007)))] + piston((0, -.05, .050), (0, -.185, .085), .012)
@bot
def thigh(): # hip at 0, knee 0.42 along -Y
    b = prof([(-.050, .03), (.055, .03), (.070, -.10), (.040, -.36), (-.030, -.36), (-.065, -.12)], .095, .018); b = cut(b, bx(.3, .15, .022, 0, -.20, .0, .01)); return [('plate', b), ('dark', union(tx(.060, -.058, .058, 0, 0, .006), tx(.044, -.056, .056, -.42, 0, .005), bx(.050, .12, .045, 0, -.36, 0, .008))), ('steel', union(tx(.030, -.066, .066, 0, 0, .003), tx(.020, -.064, .064, -.42, 0, .003))), ('mark', inter(bx(.3, .026, .3, 0, -.075, 0), lambda P: np.abs(b(P)) - .0014))] + piston((0, -.06, -.072), (0, -.34, -.050), .014)
@bot
def shin(): # knee at 0, ankle 0.50 along -Y, foot included
    b = prof([(-.035, -.02), (.040, -.02), (.048, -.13), (.022, -.44), (-.018, -.44), (-.048, -.14)], .070, .014); guard_ = prof([(-.058, .03), (-.044, .035), (-.055, -.20), (-.072, -.16)], .080, .006); ank = tx(.032, -.042, .042, -.48, 0, .004); toe = lambda a, l: move(prof([(.01, .02), (-.05, .028), (-l, -.005), (-l - .012, -.022), (.02, -.022)], .038, .006), (0, -.495, 0), rot(0, a)); foot = union(toe(.42, .145), toe(-.42, .145), toe(np.pi, .10)); pad = union(bx(.075, .030, .08, 0, -.495, 0, .01)); calf = m(hose([(.030, -.06, .04), (.040, -.20, .046), (.028, -.38, .025)], .007))
    return [('plate', union(guard_)), ('plate2', union(b, pad)), ('dark', union(ank, calf)), ('steel', union(foot, tx(.018, -.050, .050, -.48, 0, .002)))] + piston((0, -.10, .060), (0, -.43, .034), .0125)
@bot
def shield(): # held in front by the big one, centre at 0
    s = inter(cut(cyl((0, -.62, .55), (0, .62, .55), .60, .60, .01), cyl((0, -.9, .55), (0, .9, .55), .565, .565)), box((0, 0, 0), (.42, .62, .3), .03)); s = inter(s, half((1, .55, 0), .60), half((-1, .55, 0), .60), half((1, -.6, 0), .62), half((-1, -.6, 0), .62)); face = lambda P: np.abs(length(np.stack([P[0], P[2] - .55])) - .600); win = box((0, .34, 0), (.15, .040, .3), .01); rim = inter(lambda P: np.abs(s(P)) - .010, union(bx(.9, .05, .6, 0, .60, 0), bx(.9, .05, .6, 0, -.60, 0), m(bx(.05, 1.3, .6, .40, 0, 0)))); rib = inter(lambda P: face(P) - .012, union(bx(.045, 1.1, .6, .2, -.1, 0), bx(.045, 1.1, .6, -.2, -.1, 0), bx(.7, .04, .6, 0, .20, 0), bx(.7, .04, .6, 0, -.32, 0)))
    st = lambda P: np.sin((P[0] + P[1]) * 42); haz = inter(lambda P: face(P) - .0022, bx(.8, .14, .6, 0, -.50, 0), half((0, 0, 1), .2)); A = lambda P: np.maximum(haz(P), .004 * st(P)); riv = union(*[inter(ball((x, y, .55 - np.sqrt(.6 ** 2 - x * x)), .015), half((0, 0, 1), .2)) for x in (-.2, .2) for y in (-.25, -.05, .1, .27)], *[ball((x, y, .55 - np.sqrt(.6 ** 2 - x * x)), .013) for x in (-.36, .36) for y in (-.3, -.1, .1, .3)])
    hand = union(bx(.06, .5, .03, 0, -.02, .02, .008), tx(.018, -.10, .10, .0, .11), bx(.02, .03, .1, .10, 0, .07), bx(.02, .03, .1, -.10, 0, .07)); return [('plate', cut(s, win)), ('plate2', cut(union(rim, rib), win)), ('hazard', A), ('steel', union(riv, cut(box((0, .34, -.03), (.175, .060, .035), .01), win))), ('dark', hand), ('glow', bx(.28, .012, .006, 0, .34, -.022, .002))]

# ---------- tick: origin in the middle of the body ----------
@bot
def tick():
    hull = blend(.02, ellipsoid((0, .015, 0), (.155, .075, .185)), ellipsoid((0, .0, -.13), (.085, .050, .085))); top = cut(inter(hull, half((0, -1, 0), -.012)), bx(.005, .3, .6, 0, .1, .05), bx(.5, .3, .005, 0, .1, .06), m(move(bx(.005, .3, .3, 0, .1, -.02), (.08, 0, 0), rot(0, .4)))); low = inter(hull, half((0, 1, 0), .008)); bomb = ellipsoid((0, .060, .055), (.078, .055, .085)); cage = union(*[move(torus((0, 0, 0), (0, 0, 1), .078, .0065), (0, .045, .055 + z), None) for z in (-.045, 0, .045)], torus((0, .045, .055), (1, 0, 0), .090, .0065)); cage = inter(cage, half((0, -1, 0), -.04))
    eyes = m(union(ball((.030, .020, -.203), .014), ball((.055, .030, -.178), .010))); jaw = m(chain([(.045, -.02, -.19), (.060, -.03, -.235), (.022, -.035, -.262)], [.014, .011, .004])); hips = union(*[blend(.004, ball((sx * .135, -.005, z), .034), ty(.030, -.03, .03, sx * .135, z, .004)) for sx in (-1, 1) for z in (-.085, .095)]); ant = m(chain([(.045, .06, -.14), (.075, .15, -.13), (.085, .22, -.05)], [.005, .0035, .002]))
    return [('plate', top), ('dark', union(low, hips, ant)), ('steel', union(cage, jaw, bolts([(x, .075, z) for x in (-.05, .05) for z in (-.06, -.09)], .006, 'y'))), ('mark', inter(hull, bx(.5, .5, .03, 0, .1, -.105), lambda P: np.abs(top(P)) - .0014)), ('glow', union(bomb, eyes))]
@bot
def leg1(): return [('plate', blend(.004, cone((0, 0, 0), (0, -.20, 0), .020, .014), prof([(-.022, -.02), (.022, -.02), (.016, -.19), (-.016, -.19)], .036, .006))), ('dark', union(ball((0, 0, 0), .024), tx(.021, -.022, .022, -.22, 0, .003))), ('steel', tx(.010, -.027, .027, -.22, 0))]
@bot
def leg2(): return [('steel', union(chain([(0, -.02, 0), (0, -.14, -.012), (0, -.30, 0)], [.014, .011, .0035]), cone((0, -.27, 0), (0, -.315, 0), .007, .002))), ('dark', union(ball((0, 0, 0), .018), ty(.0145, -.08, -.03, 0, 0, .002)))]

# ---------- gnat ----------
@bot
def gnat():
    hull = blend(.02, ellipsoid((0, 0, 0), (.120, .070, .170)), ellipsoid((0, -.01, -.11), (.075, .055, .085))); arms = union(*[cone((sx * .07, .0, sz * .07), (sx * .245, .02, sz * .235), .024, .016) for sx in (-1, 1) for sz in (-1, 1)]); duct = union(*[cut(ty(.150, -.010, .045, sx * .30, sz * .285, .008), ty(.138, -.1, .1, sx * .30, sz * .285)) for sx in (-1, 1) for sz in (-1, 1)]); hubs = union(*[blend(.003, ty(.026, -.02, .030, sx * .30, sz * .285, .004), *[move(bx(.27, .007, .012, 0, .0, 0, .003), (sx * .30, -.006, sz * .285), rot(0, a)) for a in (.785, -.785)]) for sx in (-1, 1) for sz in (-1, 1)])
    eye = ball((0, -.005, -.178), .034); lid = cut(ball((0, -.005, -.170), .050), cyl((0, -.005, -.3), (0, -.005, -.17), .038, .038)); gun_ = union(tz(.011, -.34, -.05, -.092), tz(.017, -.345, -.30, -.092), bx(.040, .045, .16, 0, -.092, -.05, .006), bx(.022, .05, .05, 0, -.06, -.03, .005)); gun_ = cut(gun_, tz(.007, -.4, -.31, -.092)); drum = tx(.036, -.045, -.020, -.095, .0, .004); tail = m(prof([(.13, .0), (.24, .05), (.25, .08), (.16, .05)], .008, .003, .05)); skid = m(union(hose([(.07, -.04, -.08), (.10, -.14, -.09), (.10, -.15, .09), (.07, -.04, .08)], .006)))
    return [('plate', cut(hull, bx(.005, .3, .5, 0, .1, 0), bx(.5, .3, .005, 0, .1, .04), m(vents(.07, .045, .10, .05, 4, .012, .005, .08)))), ('plate2', union(arms, duct)), ('dark', union(hubs, gun_, drum, skid)), ('steel', union(lid, tail)), ('mark', inter(duct, union(bx(2, .012, .9, 0, .036, 0)), lambda P: P[2])), ('glow', union(eye, m(bx(.010, .012, .05, .112, .0, .03, .003))))]
@bot
def rotor(): b = union(*[move(box((.065, 0, 0), (.062, .0018, .010), .001, rot(.30)), (0, 0, 0), rot(0, a)) for a in np.arange(3) * 2.0944]); return [('dark', union(b, ty(.014, -.008, .014, 0, 0, .002)))]

GROUP = dict(body=2600, head=900, arm=1900, thigh=620, shin=900, shield=900, tick=1700, leg1=160, leg2=130, gnat=2400, rotor=90); RES = dict(body=.0026, head=.0017, arm=.0021, thigh=.0021, shin=.0021, shield=.0042, tick=.0019, leg1=.0011, leg2=.0010, gnat=.0024, rotor=.0009); ZOOM = dict(shield=3, leg1=1.3, leg2=1.3, rotor=1)
Q = '--quick' in sys.argv; names = [n for n in B if n in sys.argv] or list(B); full = len(names) == len(B) and not Q; P = []
for n in names:
    f, tint, fine = finish(B[n](), ZOOM.get(n, 2.2)); g = np.stack(np.meshgrid(*[np.arange(-.72, .72, .016, F)] * 3, indexing='ij')).reshape(3, -1); q = g[:, sample(f, g) < .016]; p = Part(n, f, q.min(1) - .016, q.max(1) + .016, RES[n] * (1.5 if Q else 1), GROUP[n], tint, fine, 40); build(p); P.append(p)
unwrap(P, .0025, 62); file = 'bots.webp' if full else f'try-{names[0]}.webp'; bake(P, 1024 if Q else 2048, file, reach=.03)
if full:
    it = {p.name: item(p.obj, 40) for p in P}
    for p in P: it[p.name + '2'] = item(lower(p.obj, max(24, GROUP[p.name] * .16), p.name + '2'), 50)
    pack('bots.bin', it)
if '--look' in sys.argv:
    f = sys.argv[sys.argv.index('--look') + 1]; O = {p.name: p.obj for p in P}
    def dup(n, loc, r=(0, 0, 0)): o = O[n].copy(); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = r; return o
    if 'body' in O:
        L = [dup('body', (0, .8, 0)), dup('head', (0, 1.335, -.01)), dup('arm', (.27, 1.195, .01)), dup('arm', (-.27, 1.195, .01))]
        for s, a in ((1, .62), (-1, .45)): y, z = .8 - .42 * np.cos(a), .42 * np.sin(a); L += [dup('thigh', (s * .155, .8, 0), (-a, 0, 0)), dup('shin', (s * .155, y, z), (.60, 0, 0))]
        bpy.context.view_layer.update(); look(L, f + '-iron', [((1.5, 1.5, -2.3), (0, .82, 0), 50), ((-1.6, 1.6, 2.2), (0, .82, 0), 50)], size=(700, 800), tex=file)
    if 'tick' in O:
        L = [dup('tick', (0, .17, 0))]
        for s in (-1, 1):
            for z in (-.085, .095): d = 1 if z > 0 else -1; L += [dup('leg1', (s * .135, .165, z), (-.5 * d, 0, s * 2.2)), dup('leg2', (s * .31, .29, z + d * .06), (-.2 * d, 0, s * .32))]
        bpy.context.view_layer.update(); look(L, f + '-tick', [((.55, .5, -.8), (0, .15, 0), 50)], size=(700, 560), tex=file)
    if 'gnat' in O: L = [dup('gnat', (0, 0, 0))] + [dup('rotor', (x * .3, .025, z * .285)) for x in (-1, 1) for z in (-1, 1)]; bpy.context.view_layer.update(); look(L, f + '-gnat', [((.7, .45, -1.1), (0, 0, 0), 50)], size=(700, 560), tex=file)
    if 'shield' in O: look([O['shield']], f + '-shield', [((.9, .5, -1.9), (0, 0, 0), 50)], size=(600, 800), tex=file)
