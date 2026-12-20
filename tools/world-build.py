# Builds data/world.json for the world map: the hand-drawn terrain grid over Tim's regional map
# (assets/world/region.jpg, 1846 x 852), plus roads and the river traced as polylines in image pixels.
# Run: python3 tools/world-build.py   (then python3 tools/world-build.py --preview /tmp/world.png to check by eye)
import json, math, sys
S, COLS, ROWS, R3 = 40, 30, 12, math.sqrt(3)
center = lambda c, r: (S * 1.5 * c + S, R3 * S * (r + 0.5 * (c & 1)) + R3 * S / 2)
# M mountains, ~ sea (both impassable), h hills, f forest, j jungle (Seluva), . plains and fields,
# T town, H landmark. Rows are hex rows of the odd-q layout (odd columns sit half a hex lower).
GRID = [
 "MMMMMMh~~~~~~~~~.T~~~~~~~~~~~~",
 "MMMMMMhf.f~f~~~~.~~~~~~~~~~~~~",
 "MMMMMhfffTfffhfh.M~~~~~~~~~~~~",
 "MMMMhffffffffMMMMMMh~~~~~~~~~~",
 "MMMMhfffffffffMMMMMhff~~~~~~~~",
 "MMMhfffffTff..ffhfh.f...~~~~~~",
 "MMMhf.f.fT......fT.....~~~~~~~",
 "MMMhT...........f.....~~~~~~~~",
 "MMMMhffhMh.f.ffffHfff..~~~~~~~",
 "MMMMhffhhfffffffffff.~~~~~~~~~",
 "MMMMhfjjjjjjjjjjjjjjj~~~~~~~~~",
 "MMMMMhjjjjjjjjjjjjjjj~~~~~~~~~",
]
ROADS = [
  [[290, 515], [360, 520], [420, 515], [480, 505], [580, 488]],                                   # Willowford - Dunmarrow
  [[600, 495], [700, 500], [780, 495], [860, 485], [940, 490], [1050, 490], [1120, 505], [1200, 515]],  # Dunmarrow - Eastmere - coast
  [[580, 485], [578, 450], [575, 415], [570, 370], [585, 310], [595, 265], [580, 215]],           # Dunmarrow - Blackbriar - Briar Glen
  [[600, 255], [680, 212], [760, 195], [860, 180], [940, 165], [990, 135], [1000, 95], [1060, 70]],  # Briar Glen - Alderbridge
  [[585, 500], [595, 560], [612, 600], [650, 622], [720, 632], [800, 630], [880, 612], [960, 600], [1060, 615]],  # Dunmarrow - South Bridge - Harrowdeep
]
RIVER = [[330, 250], [360, 300], [310, 350], [260, 390], [230, 440], [220, 500], [240, 540], [300, 552], [360, 552],
         [420, 560], [480, 556], [540, 546], [600, 556], [660, 540], [720, 526], [780, 520], [840, 530], [900, 545],
         [960, 540], [1020, 540], [1080, 530], [1140, 540], [1200, 555], [1260, 562], [1300, 552], [1345, 540]]  # to the bay
# Tim (2026-12-20): the river can't be crossed; going south means going through Dunmarrow, over the south bridge.
# The river is a line between hexes: a step whose centre-to-centre line crosses it is blocked, except at a bridge.
BRIDGES = [(597, 556)]
BRIDGE_REACH = 45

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
# Tim (2026-12-19): from Dunmarrow, Willowford, Briar Glen and Eastmere are each 2 days by wagon. The grid isn't to
# scale (Briar Glen is 4 hexes away, Eastmere 8), so each of those roads is calibrated to 48 hours, and every other
# hex takes the time scale of the nearest calibrated road hex. Entering or leaving a town costs TOWN_HOURS.
BASE = {'.': 4, 'f': 6, 'h': 6, 'j': 8, 'H': 4}          # relative cost, road = 3
ROAD_BASE, TOWN_HOURS = 3, 2
LEGS = [('dunmarrow', 'willowford', 48), ('dunmarrow', 'briarglen', 48), ('dunmarrow', 'eastmere', 48),
        ('briarglen', 'alderbridge', 48)]  # my assumption: about as far on the map as Dunmarrow - Eastmere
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
            if h is None or GRID[n[1]][n[0]] == 'H': continue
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
    if (c, r) in roads: return ROAD_BASE
    return BASE[g]
world = {
  "image": "assets/world/region.jpg", "width": 1846, "height": 852, "hex": S, "cols": COLS, "rows": ROWS,
  "grid": GRID,
  "terrain": {
    ".": {"name": "Plains", "hours": 4, "biome": "plains"},
    "f": {"name": "Forest", "hours": 6, "biome": "forest"},
    "h": {"name": "Hills", "hours": 6, "biome": "hills"},
    "j": {"name": "Jungle", "hours": 8, "biome": "jungle"},
    "T": {"name": "Town", "hours": 3, "biome": "plains"},
    "H": {"name": "Manor grounds", "hours": 4, "biome": "plains"},
    "M": {"name": "Mountains", "hours": None},
    "~": {"name": "Sea", "hours": None}
  },
  "roadHours": 3,
  "roads": [list(h) for h in roads], "river": [list(h) for h in river],
  "riverEdges": [[a[0], a[1], b[0], b[1]] for a, b in sorted(BLOCKED)],
  "towns": [
    {"id": "dunmarrow", "name": "Dunmarrow", "c": 9, "r": 6, "text": "Quarry and craft town, home of Dunmarrow's Best."},
    {"id": "blackbriar", "name": "Blackbriar", "c": 9, "r": 5, "text": "Small north-road settlement with an unsavoury name."},
    {"id": "briarglen", "name": "Briar Glen", "c": 9, "r": 2, "text": "Merchant town and freight hub."},
    {"id": "willowford", "name": "Willowford", "c": 4, "r": 7, "text": "Lumber and river-crossing town with a small arena."},
    {"id": "eastmere", "name": "Eastmere", "c": 17, "r": 6, "text": "Hot-spring village."},
    {"id": "alderbridge", "name": "Alderbridge", "c": 17, "r": 0, "text": "Coastal city of arts, commerce and fishing."}
  ],
  "landmarks": [
    {"name": "High Spur", "c": 8, "r": 8, "text": "Varkhess's mountain. The accord holds: nobody hunts here."},
    {"name": "Harrowdeep House", "c": 17, "r": 8, "text": "Manor on the south road."}
  ],
  "start": "dunmarrow", "startHour": 8, "sight": 4, "hillSight": 1,
  "chaseRange": 3, "restAfterBattle": 36, "growEveryDays": 12, "growMax": 3, "waitHours": 12, "lingerCap": 12,
  "speed": {"hobgoblins": 0.8, "sellswords": 0.9, "wolves": 1.15, "beasts": 0.7},
  "territorial": ["beasts"],
  "lairs": [
    {"id": "thornwall", "name": "Ruined tower", "band": "hobgoblins", "c": 15, "r": 5, "radius": 4, "max": 2, "respawnDays": 9, "size": [4, 6], "text": "Thornwall hobgoblins hold a ruined tower in the eastern hills."},
    {"id": "deserters", "name": "Deserters' camp", "band": "sellswords", "c": 11, "r": 3, "radius": 4, "max": 2, "respawnDays": 9, "size": [4, 6], "text": "Sellswords with no contract, living off the north road."},
    {"id": "wolfden", "name": "Wolf den", "band": "wolves", "c": 6, "r": 4, "radius": 4, "max": 2, "respawnDays": 6, "size": [3, 5], "text": "Wolves in the woods north of Willowford."},
    {"id": "southwoods", "name": "South woods", "band": "beasts", "c": 13, "r": 9, "radius": 3, "max": 2, "respawnDays": 9, "size": [4, 6], "text": "Bears, boars and worse in the woods south of the river."},
    {"id": "seluva", "name": "Seluva edge", "band": "beasts", "c": 9, "r": 10, "radius": 3, "max": 1, "respawnDays": 12, "size": [5, 7], "text": "Where the forest turns to jungle."}
  ],
  "biomes": {
    "plains": {"forestBlobs": [1, 2], "hillBlobs": [1, 3], "swampBlobs": [0, 1], "brushBlobs": [2, 4], "mountainBlobs": [0, 0]},
    "forest": {"forestBlobs": [5, 7], "forestBlobSize": [4, 7], "brushBlobs": [2, 3], "hillBlobs": [1, 2], "mountainBlobs": [0, 0]},
    "hills": {"hillBlobs": [3, 5], "hillBlobSize": [4, 7], "peakChance": 1, "summitChance": 1, "summitRing": 4, "rocks": [2, 4], "forestBlobs": [1, 2], "mountainBlobs": [1, 2], "mountainBlobSize": [2, 4]},
    "jungle": {"forestBlobs": [5, 8], "forestBlobSize": [3, 6], "swampBlobs": [2, 4], "brushBlobs": [3, 5], "mountainBlobs": [0, 0]},
    "river": {"swampBlobs": [2, 4], "swampBlobSize": [3, 5], "forestBlobs": [1, 3], "mountainBlobs": [0, 0]}
  }
}
TOWNS.update({t['id']: (t['c'], t['r']) for t in world['towns']})
fixed = {}   # calibrated road hexes: hours
for a, b, total in LEGS:
    path = path_to(dijkstra(base_cost, TOWNS[a]), TOWNS[b])
    open_ = [h for h in path if GRID[h[1]][h[0]] != 'T']
    left = total - TOWN_HOURS * (len(path) - len(open_))
    for i, h in enumerate(open_):  # spread the hours evenly, whole hours only
        fixed[h] = round(left * (i + 1) / len(open_)) - round(left * i / len(open_))
scale = {h: v / ROAD_BASE for h, v in fixed.items()}
def local_scale(c, r):
    d = min(hexdist((c, r), h) for h in scale)
    near = [scale[h] for h in scale if hexdist((c, r), h) == d]
    return sum(near) / len(near)
hours = []
for r in range(ROWS):
    row = []
    for c in range(COLS):
        b = base_cost(c, r)
        if b is None: row.append(None)
        elif GRID[r][c] == 'T': row.append(TOWN_HOURS)
        elif (c, r) in fixed: row.append(fixed[(c, r)])
        else:
            k = local_scale(c, r)
            row.append(max(1, round((ROAD_BASE if (c, r) in roads else BASE[GRID[r][c]]) * k)))
    hours.append(row)
world['hours'] = hours
cost = lambda c, r: hours[r][c]
for a, b, total in LEGS:
    there = dijkstra(cost, TOWNS[a])[TOWNS[b]][0]; back = dijkstra(cost, TOWNS[b])[TOWNS[a]][0]
    print(f'{a} -> {b}: {there} h, back {back} h (want {total})')
    assert there == total and back == total, 'a cheaper way round: adjust BASE or the roads'
home = dijkstra(cost, TOWNS['dunmarrow'])
# The south bank (Harrowdeep's road, the South woods, the Seluva edge) is reachable only over the bridge.
south = (13, 9)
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
    im = Image.open('assets/world/region.jpg').convert('RGBA'); ov = Image.new('RGBA', im.size); d = ImageDraw.Draw(ov)
    col = {'M': (120, 120, 120, 110), '~': (0, 60, 200, 90), 'h': (180, 140, 60, 110), 'f': (0, 120, 0, 90), 'j': (0, 200, 120, 90), '.': (255, 255, 120, 70), 'T': (255, 0, 0, 140), 'H': (255, 0, 255, 140)}
    for c in range(COLS):
        for r in range(ROWS):
            x, y = center(c, r); pts = [(x + S * math.cos(math.pi / 3 * i), y + S * math.sin(math.pi / 3 * i)) for i in range(6)]
            fill = col[GRID[r][c]]
            if (c, r) in river: fill = (0, 200, 255, 150)
            d.polygon(pts, fill=fill, outline=(255, 255, 255, 120))
            if (c, r) in roads: d.ellipse([x - 8, y - 8, x + 8, y + 8], fill=(255, 220, 120, 230))
    for l in world['lairs']:
        x, y = center(l['c'], l['r']); d.rectangle([x - 10, y - 10, x + 10, y + 10], fill=(0, 0, 0, 230))
    Image.alpha_composite(im, ov).convert('RGB').save(sys.argv[sys.argv.index('--preview') + 1])
