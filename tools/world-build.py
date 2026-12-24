# Builds data/world.json for the world map: the terrain grid over Tim's regional map (assets/world/region.webp, painted
# to scale), plus roads and the river traced as polylines. All positions are in map units, 1536 x 1024; the picture
# is twice that size so it stays sharp when zoomed in.
# Run: python3 tools/world-build.py   (then python3 tools/world-build.py --preview /tmp/world.png to check by eye)
import json, math, sys
WIDTH, HEIGHT = 1536, 1024
S, COLS, ROWS, R3 = 24, 42, 24, math.sqrt(3)
ORIGIN = (6, -8)   # shifts the grid so the towns sit close to the middle of their hexes
center = lambda c, r: (S * 1.5 * c + S + ORIGIN[0], R3 * S * (r + 0.5 * (c & 1)) + R3 * S / 2 + ORIGIN[1])
# M mountains, ~ sea (both impassable), h hills, f forest, j jungle (Seluva), . plains and fields,
# T town, H landmark. Rows are hex rows of the odd-q layout (odd columns sit half a hex lower).
GRID = [
 "MMMMMMMMMh..~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
 "MMMMMMMMMh..~~~~~~~~~~~~~~~~~~~~~.~~~~~~~~",
 "MMMMMMMMMh..~~~~~~~~~~~~~~~~~~~~.T~~~~~~~~",
 "MMMMMMMMMh....~~~.~~~.~.~.~.~.~...~~~~~~~~",
 "MMMMMMMMMh.fff.....f...............~~~~~~~",
 "MMMMMMMMh..ffff.....f......h.......~~~~~~~",
 "MMMMMMMhh..ff...T..f...hhhhMhhhh.f..~~~~~~",
 "MMMMMMMh.fffff...fffff.hMMMMMMMMhff.~~~~~~",
 "MMMMMMMh.ffffff..ffffhhMMMMMMMMMhff.~~~~~~",
 "MMMMMhh..ffffff...fffhMMMMMMMMMMh...~~~~~~",
 "MMMMMh...ffffff....fffhhMhMhMhMhhf..~~~~~~",
 "MMMMh.....fffff...fffff.h.h.h.hfff...~~~~~",
 "MMMMh....fffff....f.f................~~~~~",
 "MMMMh.....f.f...T........T...........~~~~~",
 "MMMMh..T........T..............f...~~~~~~~",
 "MMMMhh........................f....~~~~~~~",
 "MMMMMh.......h......................~~~~~~",
 "MMMMMMhfff..hHh........H....ffff....~~~~~~",
 "MMMMMMhffff.hhhf.f.fffff.f..fff....~~~~~~~",
 "MMMMMMh.f.....fffffffffff.f......~~~~~~~~~",
 "MMMMMMjjjjjjjj.j.j.jfjjjjjjjjjjjjj~~~~~~~~",
 "MMMMMjjjjjjjjjjjjjjjjjjjjjjjjjjjjj~~~~~~~~",
 "MMMMMjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj~~~~~~~",
 "MMMMMMjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj~~~~~~",
]
ROADS = [
  [[610, 590], [589, 584], [560, 577], [530, 574], [503, 579], [477, 589], [450, 598], [423, 608], [397, 617], [370, 622], [341, 618], [312, 610], [292, 604]],  # Dunmarrow - Willowford
  [[610, 590], [631, 583], [660, 574], [690, 569], [717, 574], [743, 583], [770, 592], [797, 601], [824, 610], [850, 615], [879, 610], [907, 601], [927, 594]],  # Dunmarrow - Eastmere
  [[610, 590], [609, 578], [609, 561], [608, 549]],  # Dunmarrow - Blackbriar
  [[608, 549], [600, 525], [589, 490], [585, 455], [592, 423], [606, 391], [613, 360], [609, 327], [598, 295], [590, 272]],  # Blackbriar - Briar Glen
  [[590, 272], [618, 259], [658, 241], [700, 227], [742, 223], [786, 224], [830, 223], [874, 218], [917, 212], [960, 207], [1002, 207], [1043, 209], [1080, 208], [1110, 195], [1146, 170], [1182, 145], [1200, 118]],  # Briar Glen - Alderbridge (last bend cut a little, so the hexes don't zigzag)
  [[610, 590], [609, 611], [608, 641], [612, 668], [622, 687], [638, 702], [655, 715], [675, 725], [698, 732], [720, 738], [742, 742], [764, 744], [785, 745], [806, 746], [826, 747], [840, 748]],  # Dunmarrow - Harrowdeep House
  [[927, 594], [948, 598], [979, 603], [1010, 606], [1040, 604], [1070, 599], [1100, 596], [1130, 598], [1160, 601], [1180, 604]],  # Eastmere - coast
]
RIVER = [[255, 150], [270, 164], [291, 184], [310, 205], [327, 223], [343, 242], [352, 262], [350, 284], [341, 307], [330, 330], [319, 352], [307, 374], [292, 395], [272, 413], [250, 431], [232, 450], [219, 474], [211, 499], [205, 525], [203, 551], [203, 577], [208, 600], [216, 620], [229, 638], [245, 652], [266, 661], [292, 666], [320, 668], [351, 665], [386, 659], [420, 655], [454, 657], [487, 660], [520, 662], [551, 659], [581, 655], [612, 650], [645, 646], [678, 641], [710, 640], [740, 644], [770, 650], [800, 655], [833, 658], [866, 660], [900, 660], [933, 656], [967, 651], [1000, 648], [1033, 652], [1067, 659], [1100, 664], [1133, 662], [1167, 658], [1200, 655], [1237, 655], [1274, 657], [1300, 658]]  # from the western mountains to the sea
# Tim (2026-12-20): the river can't be crossed; going south means going through Dunmarrow, over the south bridge.
# The river is a line between hexes: a step whose centre-to-centre line crosses it is blocked, except at a bridge.
BRIDGES = [(612, 650)]
BRIDGE_REACH = 22

def hexes_on(poly):
    out = []
    for (x1, y1), (x2, y2) in zip(poly, poly[1:]):
        n = max(1, int(math.hypot(x2 - x1, y2 - y1) / 6))
        for i in range(n + 1):
            x, y = x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n
            best = min(((c, r) for c in range(COLS) for r in range(ROWS)), key=lambda h: math.hypot(center(*h)[0] - x, center(*h)[1] - y))
            if best not in out: out.append(best)
    return out

roads = sorted({h for p in ROADS for h in hexes_on(p)})
river = sorted(set(hexes_on(RIVER)) - {(c, r) for c in range(COLS) for r in range(ROWS) if GRID[r][c] in 'T~M'})

def crossing(a, b, c, d):
    (x1, y1), (x2, y2), (x3, y3), (x4, y4) = a, b, c, d
    den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if den == 0: return None
    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
    u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den
    return (x1 + t * (x2 - x1), y1 + t * (y2 - y1)) if 0 <= t <= 1 and 0 <= u <= 1 else None
def river_edges(bridges):
    out = set()
    for c in range(COLS):
        for r in range(ROWS):
            for n in nbrs_raw(c, r):
                if n <= (c, r): continue
                for p, q in zip(RIVER, RIVER[1:]):
                    pt = crossing(center(c, r), center(*n), p, q)
                    if pt and not any(math.hypot(pt[0] - bx, pt[1] - by) < BRIDGE_REACH for bx, by in bridges):
                        out.add(((c, r), n)); break
    return out
def nbrs_raw(c, r):
    x, z = c, r - (c - (c & 1)) // 2
    for dx, dy, dz in ((1, -1, 0), (1, 0, -1), (0, 1, -1), (-1, 1, 0), (-1, 0, 1), (0, -1, 1)):
        nx, nz = x + dx, z + dz
        nc, nr = nx, nz + (nx - (nx & 1)) // 2
        if 0 <= nc < COLS and 0 <= nr < ROWS: yield nc, nr
BLOCKED = river_edges(BRIDGES)
blocked = lambda a, b: (min(a, b), max(a, b)) in BLOCKED

# ---------- travel time ----------
# One scale for the whole map: the picture is painted so that a day by wagon is the same length of road everywhere
# (165 map units), which makes a road hex about 6 hours. Off the road every hex costs the same for its terrain, wherever
# it is. Tim's distances (2026-12-20 and 2026-12-22) are the LEGS. Hexes can't follow a road exactly, so each leg's
# hours are spread over its hexes: 5 to 7 hours each, adding up to exactly what Tim said.
BASE = {'.': 7, 'f': 10, 'h': 10, 'j': 14, 'H': 7}
ROAD_HOURS = TOWN_HOURS = 6
LEGS = [('dunmarrow', 'blackbriar', 6), ('dunmarrow', 'willowford', 48), ('dunmarrow', 'briarglen', 48),
        ('dunmarrow', 'eastmere', 48), ('briarglen', 'alderbridge', 96), ('dunmarrow', 'harrowdeep', 48)]
TOWNS = {}  # filled from world below
def nbrs(c, r):
    for n in nbrs_raw(c, r):
        if not blocked((c, r), n): yield n
def hexdist(a, b):
    def cube(c, r): x, z = c, r - (c - (c & 1)) // 2; return x, -x - z, z
    p, q = cube(*a), cube(*b); return max(abs(p[i] - q[i]) for i in range(3))
def dijkstra(cost, start):
    import heapq
    best = {start: (0, None)}; pq = [(0, start)]
    while pq:
        d, cur = heapq.heappop(pq)
        if d > best[cur][0]: continue
        for n in nbrs(*cur):
            h = cost(*n)
            if h is None or GRID[cur[1]][cur[0]] == 'H': continue   # a landmark can end a route, never be passed through
            if n not in best or d + h < best[n][0]: best[n] = (d + h, cur); heapq.heappush(pq, (d + h, n))
    return best
def path_to(best, dest):
    out = []
    while best[dest][1] is not None: out.append(dest); dest = best[dest][1]
    return out[::-1]
def base_cost(c, r):
    g = GRID[r][c]
    if g in '~M': return None
    if g == 'T': return TOWN_HOURS
    if (c, r) in roads and g != 'H': return ROAD_HOURS
    return BASE[g]
world = {
  "image": "assets/world/region.webp", "width": WIDTH, "height": HEIGHT, "hex": S, "origin": list(ORIGIN), "cols": COLS, "rows": ROWS,
  "grid": GRID,
  "terrain": {
    ".": {"name": "Plains", "hours": 7, "biome": "plains"},
    "f": {"name": "Forest", "hours": 10, "biome": "forest"},
    "h": {"name": "Hills", "hours": 10, "biome": "hills"},
    "j": {"name": "Jungle", "hours": 14, "biome": "jungle"},
    "T": {"name": "Town", "hours": 6, "biome": "plains"},
    "H": {"name": "Manor grounds", "hours": 7, "biome": "plains"},
    "M": {"name": "Mountains", "hours": None},
    "~": {"name": "Sea", "hours": None}
  },
  "roadHours": 6,
  "roads": [list(h) for h in roads], "river": [list(h) for h in river],
  "riverEdges": [[a[0], a[1], b[0], b[1]] for a, b in sorted(BLOCKED)],
  "towns": [
    {"id": "dunmarrow", "name": "Dunmarrow", "label": [30, 22, "start"], "c": 16, "r": 14, "text": "Quarry and craft town, home of Dunmarrow's Best."},
    {"id": "blackbriar", "name": "Blackbriar", "label": [30, 0, "start"], "c": 16, "r": 13, "text": "Small north-road settlement with an unsavoury name."},
    {"id": "briarglen", "name": "Briar Glen", "label": [-30, -14, "end"], "c": 16, "r": 6, "text": "Merchant town and freight hub."},
    {"id": "willowford", "name": "Willowford", "label": [0, -26], "c": 7, "r": 14, "text": "Lumber and river-crossing town with a small arena."},
    {"id": "eastmere", "name": "Eastmere", "label": [0, -12], "c": 25, "r": 13, "text": "Hot-spring village."},
    {"id": "alderbridge", "name": "Alderbridge", "label": [0, -34], "c": 33, "r": 2, "text": "Coastal city of arts, commerce and fishing."}
  ],
  "landmarks": [
    {"name": "High Spur", "label": [0, 38], "c": 13, "r": 17, "text": "Varkhess's mountain. The accord holds: nobody hunts here."},
    {"id": "harrowdeep", "name": "Harrowdeep House", "label": [26, 6, "start"], "c": 23, "r": 17, "text": "Manor on the south road."}
  ],
  "regions": [{"name": "Seluva", "x": 830, "y": 955}],
  "scaleBar": {"x": 1330, "y": 985, "w": 165, "text": "1 day by road"},
  "start": "dunmarrow", "startHour": 8, "sight": 6, "hillSight": 2,
  "chaseRange": 5, "restAfterBattle": 36, "growEveryDays": 12, "growMax": 3, "waitHours": 12, "lingerCap": 16,
  "speed": {"hobgoblins": 0.8, "sellswords": 0.9, "wolves": 1.15, "beasts": 0.7},
  "territorial": ["beasts"],
  "lairs": [
    {"id": "thornwall", "name": "Ruined tower", "band": "hobgoblins", "c": 31, "r": 10, "radius": 6, "max": 2, "respawnDays": 9, "size": [3, 5], "text": "Thornwall hobgoblins hold a ruined tower in the eastern hills."},
    {"id": "deserters", "name": "Deserters' camp", "band": "sellswords", "c": 20, "r": 9, "radius": 6, "max": 2, "respawnDays": 9, "size": [3, 5], "text": "Sellswords with no contract, living off the north road."},
    {"id": "wolfden", "name": "Wolf den", "band": "wolves", "c": 11, "r": 9, "radius": 6, "max": 2, "respawnDays": 6, "size": [2, 4], "text": "Wolves in the woods north of Willowford."},
    {"id": "southwoods", "name": "South woods", "band": "beasts", "c": 20, "r": 19, "radius": 5, "max": 2, "respawnDays": 9, "size": [3, 5], "text": "Bears, boars and worse in the woods south of the river."},
    {"id": "seluva", "name": "Seluva edge", "band": "beasts", "c": 16, "r": 21, "radius": 5, "max": 1, "respawnDays": 12, "size": [4, 6], "text": "Where the forest turns to jungle."}
  ],
  "biomes": {
    "plains": {"forestBlobs": [1, 2], "hillBlobs": [1, 3], "swampBlobs": [0, 1], "brushBlobs": [2, 4], "mountainBlobs": [0, 0]},
    "forest": {"forestBlobs": [5, 7], "forestBlobSize": [4, 7], "brushBlobs": [2, 3], "hillBlobs": [1, 2], "mountainBlobs": [0, 0]},
    "hills": {"hillBlobs": [3, 5], "hillBlobSize": [4, 7], "peakChance": 1, "summitChance": 1, "summitRing": 4, "rocks": [2, 4], "forestBlobs": [1, 2], "mountainBlobs": [1, 2], "mountainBlobSize": [2, 4]},
    "jungle": {"forestBlobs": [5, 8], "forestBlobSize": [3, 6], "swampBlobs": [2, 4], "brushBlobs": [3, 5], "mountainBlobs": [0, 0]},
    "river": {"swampBlobs": [2, 4], "swampBlobSize": [3, 5], "forestBlobs": [1, 3], "mountainBlobs": [0, 0]}
  }
}
TOWNS.update({t['id']: (t['c'], t['r']) for t in world['towns'] + world['landmarks'] if 'id' in t})
fixed = {}   # road hexes on a leg: hours
for a, b, total in LEGS:
    path = path_to(dijkstra(lambda c, r: base_cost(c, r) if (c, r) in roads or GRID[r][c] in 'TH' else None, TOWNS[a]), TOWNS[b])
    open_ = [h for h in path if GRID[h[1]][h[0]] not in 'TH']
    left = total - TOWN_HOURS * (len(path) - len(open_))
    for i, h in enumerate(open_):  # spread the hours evenly, whole hours only
        fixed[h] = round(left * (i + 1) / len(open_)) - round(left * i / len(open_))
        assert 5 <= fixed[h] <= 7, f'{a} - {b}: {fixed[h]} h on one road hex is off the map scale'
hours = [[TOWN_HOURS if GRID[r][c] == 'H' else fixed.get((c, r), base_cost(c, r)) for c in range(COLS)] for r in range(ROWS)]
world['hours'] = hours
cost = lambda c, r: hours[r][c]
for a, b, total in LEGS:
    there = dijkstra(cost, TOWNS[a])[TOWNS[b]][0]; back = there if b == 'harrowdeep' else dijkstra(cost, TOWNS[b])[TOWNS[a]][0]
    print(f'{a} -> {b}: {there} h, back {back} h (want {total})')
    assert there == total and back == total, f'{a} - {b}: a cheaper way round, adjust BASE or the roads'
home = dijkstra(cost, TOWNS['dunmarrow'])
# The south bank (Harrowdeep's road, the South woods, the Seluva edge) is reachable only over the bridge.
south = (20, 19)
assert south in home, 'the south bank should be reachable over the bridge'
BLOCKED_ALL = river_edges([])
saved = set(BLOCKED); BLOCKED.clear(); BLOCKED.update(BLOCKED_ALL)
assert south not in dijkstra(cost, TOWNS['dunmarrow']), 'the river leaks: the south bank is reachable without the bridge'
BLOCKED.clear(); BLOCKED.update(saved)
print('river edges blocked', len(BLOCKED), 'bridge crossings', len(BLOCKED_ALL) - len(BLOCKED))
print('from Dunmarrow:', ', '.join(f"{t['name']} {home[(t['c'], t['r'])][0]} h" for t in world['towns']))
open('data/world.json', 'w').write(json.dumps(world, indent=1) + '\n')
print('roads', len(roads), 'river', len(river))

if '--preview' in sys.argv:
    from PIL import Image, ImageDraw
    im = Image.open('assets/world/region.webp').convert('RGBA').resize((WIDTH, HEIGHT)); ov = Image.new('RGBA', im.size); d = ImageDraw.Draw(ov)
    col = {'M': (120, 120, 120, 110), '~': (0, 60, 200, 90), 'h': (180, 140, 60, 110), 'f': (0, 120, 0, 90), 'j': (0, 200, 120, 90), '.': (255, 255, 120, 70), 'T': (255, 0, 0, 140), 'H': (255, 0, 255, 140)}
    for c in range(COLS):
        for r in range(ROWS):
            x, y = center(c, r); pts = [(x + S * math.cos(math.pi / 3 * i), y + S * math.sin(math.pi / 3 * i)) for i in range(6)]
            fill = col[GRID[r][c]]
            if (c, r) in river: fill = (0, 200, 255, 150)
            d.polygon(pts, fill=fill, outline=(255, 255, 255, 120))
            if (c, r) in roads: d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 220, 120, 230))
    for l in world['lairs']:
        x, y = center(l['c'], l['r']); d.rectangle([x - 10, y - 10, x + 10, y + 10], fill=(0, 0, 0, 230))
    Image.alpha_composite(im, ov).convert('RGB').save(sys.argv[sys.argv.index('--preview') + 1])
