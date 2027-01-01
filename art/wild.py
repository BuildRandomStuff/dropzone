"""Things out in the wild: the crawler, the fallen satellite, rocks and cactus. wild.py [names] [--quick] [--look file]. The game scales the crawler and its guns by 10 and the rest by 4."""
import sys; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from parts import *
start(); B = {}
both = lambda f: lambda P: f(np.stack([np.abs(P[0]), P[1], np.abs(P[2])])) # the same at all four corners
def crawler(): # a fortress on eight tracks, the same at both ends
    pod = lambda z: blend(.02, box((.205, .080, z), (.050, .050, .085), .030), box((.205, .060, z), (.050, .035, .112), .030)); pods = both(union(pod(.125), pod(.385)))
    grooves = both(every(box((.205, .0, 0), (.060, .010, .0042), .001), .0165, 64, 2, 0)); belt = cut(puff(pods, lambda P: .003), lambda P: np.maximum(grooves(P), P[1] - .016), both(box((.27, .078, .125), (.018, .030, .088), .02)), both(box((.27, .078, .385), (.018, .030, .088), .02)))
    wheels = both(union(*[tx(.027, .225, .252, .066, z + k * .056, .004) for z in (.125, .385) for k in (-1, 0, 1)])); axle = both(union(*[tx(.026, .0, .20, .095, z, .004) for z in (.125, .385)]))
    nose = inter(box((0, .190, 0), (.185, .068, .560), .006), both(half((0, .55, .84), .565)), both(half((0, -.75, .66), .222))); skirt = both(inter(box((.248, .150, 0), (.008, .052, .510), .003), half((0, -.4, .9), .405)))
    gaps = both(union(*[box((.25, .15, z), (.03, .2, .0022), .0005) for z in (.0, .128, .256, .384)])); deck = box((0, .262, 0), (.258, .007, .455), .003); hull = union(nose, cut(skirt, gaps), deck)
    hull = cut(hull, both(union(*[box((.09, .262, z), (.0016, .012, .5), .0004) for z in (.1,)], *[box((.13, .262, z), (.14, .012, .0016), .0004) for z in (.0, .11, .22, .33)])))
    tower = blend(.008, inter(box((0, .330, 0), (.115, .075, .150), .006), both(half((.82, .35, 0), .222)), both(half((0, .42, .82), .262))), box((0, .285, 0), (.132, .030, .172), .006)); slit = both(union(box((0, .352, .17), (.060, .008, .09), .002), box((.16, .352, .055), (.09, .008, .042), .002))); tower = cut(tower, slit)
    hazard = both(union(box((0, .196, .520), (.150, .007, .060), .002)))
    steel = union(both(union(*[bx(.0045, .046, .0045, .250, .291, z, .001) for z in (.03, .12, .21, .30, .39, .445)], bx(.0045, .0045, .42, .250, .313, .235, .001), bx(.0035, .0035, .42, .250, .292, .235, .001), *[bx(.0045, .046, .0045, x, .291, .447, .001) for x in (.09, .17)], bx(.165, .0045, .0045, .170, .313, .447, .001))), both(union(*[bx(.058, .0045, .0045, .0, y, .585 - (y - .1) * .12, .001) for y in np.arange(.115, .27, .030)], *[chain([(.029, .105, .585), (.029, .262, .565), (.029, .300, .535)], [.0028] * 3), chain([(.029, .20, .573), (.029, .20, .51)], [.0035] * 2), chain([(.029, .115, .584), (.029, .15, .50)], [.0035] * 2)])))
    pipes = mirror(union(chain([(.155, .270, .245), (.155, .395, .245), (.155, .430, .262)], [.014, .014, .015]), chain([(.155, .270, .285), (.155, .375, .285), (.155, .405, .302)], [.014, .014, .015]), box((.155, .285, .265), (.030, .022, .050), .006))); pipes = cut(pipes, mirror(union(chain([(.155, .425, .259), (.155, .46, .276)], [.0105] * 2), chain([(.155, .40, .299), (.155, .43, .316)], [.0105] * 2))))
    crates = union(box((-.155, .290, -.270), (.040, .021, .060), .004), box((.165, .288, -.235), (.030, .019, .030), .004), box((.160, .284, -.310), (.036, .015, .030), .004)); roof = union(ty(.030, .400, .410, .06, .09, .002), ty(.026, .400, .409, -.06, -.09, .002), chain([(-.085, .40, .11), (-.085, .52, .11)], [.0022, .0012]), chain([(.085, .40, -.11), (.085, .49, -.11)], [.0022, .0012]))
    bolts = both(union(*[ball((.19, .215, z), .0042) for z in np.arange(.03, .48, .032)])); lamps = both(ellipsoid((.125, .225, .548), (.016, .012, .010))); hood = both(cut(box((.125, .228, .535), (.022, .018, .022), .004), ellipsoid((.125, .225, .562), (.018, .014, .025))))
    return [('tan', union(hull, tower, hood)), ('dark', union(belt, pipes)), ('steel', union(wheels, axle, steel, roof, bolts)), ('hazard', hazard), ('olive', crates), ('glow', lamps)]
B['crawler'] = crawler
def gun(): # twin guns on a ring, pointing at -z. The origin is the middle of the ring
    ring = ty(.085, -.004, .016, 0, 0, .002); h = blend(.008, inter(box((0, .058, .005), (.080, .042, .095), .010), half((0, .55, -.84), .095), mirror(half((.9, .42, 0), .098))), box((0, .030, .01), (.085, .016, .098), .008)); brl = mirror(union(cyl((.034, .058, -.06), (.034, .058, -.400), .0135, .0105, .001), cyl((.034, .058, -.08), (.034, .058, -.20), .020, .018, .002), cyl((.034, .058, -.37), (.034, .058, -.425), .0175, .0175, .002))); bore = mirror(cyl((.034, .058, -.38), (.034, .058, -.46), .0078, .0078, .0005)); vents = mirror(union(*[box((.034, .058, z), (.03, .005, .004), .001) for z in (-.385, -.400, -.415)]))
    return [('tan', cut(h, mirror(box((.05, .1, .05), (.018, .01, .022), .002)))), ('dark', union(ring, cut(brl, bore, vents))), ('steel', union(tx(.030, -.058, .058, .058, -.070, .003), ty(.022, .095, .106, .03, .04, .002), chain([(-.05, .09, .06), (-.05, .19, .06)], [.002, .001])))]
B['gun'] = gun
def sat(): # what is left of a satellite, nose down in the dirt
    R = rot(.55, .3, .25); oc = lambda r, y0, y1: inter(*[half((np.cos(a), 0, np.sin(a)), r) for a in np.arange(8) * .7854], half((0, 1, 0), y1), half((0, -1, 0), -y0)); body = puff(oc(.150, -.20, .22), lambda P: .016 * (noise(P, .11, 3) - .45)); T = lambda f: move(f, (0, .12, 0), R); hole = ellipsoid((.10, .10, -.12), (.09, .08, .07)); frame = union(*[chain([(np.cos(a) * .158, -.21, np.sin(a) * .158), (np.cos(a) * .158, .23, np.sin(a) * .158)], [.006] * 2) for a in np.arange(8) * .7854 + .3927], *[torus((0, y, 0), (0, 1, 0), .152, .007) for y in (-.19, .02, .22)])
    dish = inter(shell(ellipsoid((0, .47, 0), (.20, .15, .20)), .003), half((0, 1, 0), .42)); dish = puff(dish, lambda P: .004 * noise(P, .05, 8)); feed = union(chain([(0, .22, 0), (0, .34, 0)], [.022, .014]), *[chain([(np.cos(a) * .12, .36, np.sin(a) * .12), (0, .50, 0)], [.003] * 2) for a in (0, 2.1, 4.2)], ball((0, .50, 0), .014)); eng = cut(cone((0, -.19, 0), (0, -.29, 0), .03, .075), cone((0, -.20, 0), (0, -.31, 0), .02, .070))
    w = lambda s, a, d: move(union(*[box((i * .105, 0, 0), (.049, .004, .085), .001) for i in range(3)]), (s * .30, d, .02), rot(.15, a, s * .55)); fr = lambda s, a, d: move(union(*[box((i * .105, -.003, k * .087), (.052, .006, .004), .001) for i in range(3) for k in (-1, 1)], chain([(-.13, 0, 0), (-.05, 0, 0)], [.008] * 2)), (s * .30, d, .02), rot(.15, a, s * .55))
    return [('brass', T(cut(body, hole))), ('steel', union(T(union(frame, feed)), fr(1, .2, .13), fr(-1, 2.8, .10))), ('soot', union(T(union(eng, inter(body, puff(hole, lambda P: .012)))),)), ('white', T(dish)), ('glass', union(w(1, .2, .13), w(-1, 2.8, .10)))]
B['sat'] = sat
def rock(seed, h, flat):
    rs = np.random.default_rng(seed); parts = [move(box((0, 0, 0), (.10 + rs.random() * .10, h * (.5 + rs.random() * .5), .10 + rs.random() * .10), .02), ((rs.random() - .5) * .22, h * .5 * rs.random(), (rs.random() - .5) * .22), rot((rs.random() - .5) * .7 * flat, rs.random() * 3, (rs.random() - .5) * .7 * flat)) for _ in range(5)]
    f = blend(.05, *parts); return [('stone', puff(f, lambda P: .050 * (noise(P, .16, seed) - .5) + .020 * (noise(P, .05, seed + 1) - .5) + .009 * np.round(P[1] / .035 + noise(P, .2, seed) * 2) % .018 - .005 * np.abs(np.sin(P[1] * 60 + noise(P, .12, seed) * 7)) * (1 - flat * .6)))]
B['rock0'] = lambda: rock(3, .20, 1); B['rock1'] = lambda: rock(11, .30, .5); B['rock2'] = lambda: rock(29, .13, 1.2)
def arch(): # a natural bridge you can climb on
    c = [(-.34, -.05, .02), (-.32, .22, .0), (-.20, .42, .0), (.0, .49, .01), (.19, .42, .02), (.31, .2, .0), (.34, -.05, -.02)]; f = blend(.06, chain(c, [.170, .140, .125, .115, .120, .140, .175], .05), ellipsoid((-.28, .0, .05), (.15, .12, .16)), ellipsoid((.30, .0, -.04), (.14, .10, .16)))
    return [('stone', puff(f, lambda P: .045 * (noise(P, .15, 5) - .5) + .016 * (noise(P, .05, 6) - .5) + .0035 * np.sin(P[1] * 70 + noise(P, .2, 7) * 6)))]
B['arch'] = arch
def cactus():
    rib = lambda c, r: lambda P: r * .13 * np.abs(np.cos(np.arctan2(P[2] - c[2], P[0] - c[0]) * 7)); arm = lambda s, y, r, z, t: chain([(0, y, 0), (s * r * .7, y + .01, z * .7), (s * r, y + .05, z), (s * r, y + t, z)], [.030, .032, .034, .027], .01)
    st = puff(chain([(0, -.05, 0), (.004, .40, 0), (0, .80, .004)], [.050, .056, .040], .01), rib((0, 0, 0), .05)); arms = union(puff(arm(1, .32, .14, .02, .30), rib((.14, 0, .02), .03)), puff(arm(-1, .42, .12, -.03, .22), rib((-.12, 0, -.03), .03))); return [('olive', blend(.015, st, arms))]
B['cactus'] = cactus
def pump(): # oil pumpjack without its beam
    leg = union(*[chain([(sx * .10, 0, sz * .09), (sx * .018, .42, 0)], [.011, .009]) for sx in (-1, 1) for sz in (-1, 1)], *[bx(.17 - y * .3, .010, .010, 0, y, 0, .001) for y in (.14, .28)], box((0, .43, 0), (.030, .014, .022), .004)); base = union(box((0, .012, .12), (.11, .014, .34), .004)); mot = blend(.006, box((0, .075, .33), (.055, .050, .060), .010), tx(.050, -.06, .06, .11, .26, .004)); well = union(ty(.022, 0, .16, 0, -.30, .002), ty(.036, .05, .07, 0, -.30, .002), ty(.036, .11, .125, 0, -.30, .002), tx(.012, -.07, .07, .09, -.30)); return [('mark', union(leg, mot)), ('rust', base), ('steel', well)]
def beam(): # rocks around the origin, the head is at -z
    b = union(box((0, .0, .0), (.016, .028, .30), .004), box((0, .034, 0), (.026, .005, .30), .001), box((0, -.034, 0), (.026, .005, .30), .001)); head = inter(cut(cyl((-.026, 0, 0), (.026, 0, 0), .335, .335, .004), cyl((-.1, 0, .03), (.1, 0, .03), .285, .285, .004)), half((0, 0, 1), -.2), box((0, -.03, -.3), (.05, .14, .1), .004)); w = box((0, -.03, .28), (.045, .060, .050), .010); return [('mark', union(b, head)), ('dark', w), ('steel', union(chain([(0, -.1, -.325), (0, -.34, -.325)], [.004] * 2)))]
B['pump'] = pump; B['beam'] = beam
GROUP = dict(crawler=9000, gun=1700, sat=2600, rock0=620, rock1=700, rock2=520, arch=1500, cactus=900, pump=900, beam=420); RES = dict(crawler=.0036, gun=.0024, sat=.0034, rock0=.006, rock1=.006, rock2=.005, arch=.007, cactus=.0045, pump=.0036, beam=.0032); ZOOM = dict(crawler=.8, gun=1.4, rock0=1, rock1=1, rock2=1, arch=1)
Q = '--quick' in sys.argv; names = [n for n in B if n in sys.argv] or list(B); full = len(names) == len(B) and not Q; P = []
for n in names:
    f, tint, fine = finish(B[n](), ZOOM.get(n, 1.3)); g = np.stack(np.meshgrid(np.arange(-.62, .62, .018, F), np.arange(-.42, .92, .018, F), np.arange(-.70, .70, .018, F), indexing='ij')).reshape(3, -1); q = g[:, sample(f, g) < .018]; p = Part(n, f, q.min(1) - .024, q.max(1) + .024, RES[n] * (1.5 if Q else 1), GROUP[n], tint, fine); build(p); P.append(p); print(n, len(p.obj.data.polygons), flush=True)
unwrap(P, .0025, 62); file = 'wild.webp' if full else f'try-{names[0]}.webp'; bake(P, 1024 if Q else 2048, file, reach=.04)
if full:
    it = {p.name: item(p.obj, 45) for p in P}
    for p in P: it[p.name + '2'] = item(lower(p.obj, max(60, GROUP[p.name] * .14), p.name + '2'), 50)
    pack('wild.bin', it)
if '--look' in sys.argv:
    f = sys.argv[sys.argv.index('--look') + 1]; C = dict(crawler=((1.15, .75, -1.25), (0, .17, 0)), gun=((.45, .35, -.65), (0, .05, -.1)))
    for p in P: look([p.obj], f'{f}-{p.name}', [(*C.get(p.name, ((1.1, .75, -1.35), (0, .2, 0))), 50)], size=(560, 520), tex=file)
