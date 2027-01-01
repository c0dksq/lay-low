"""Builds src/island.js, the map and bus data the game runs on.

Run it again when Southern Vectis changes its timetable:

  1. Download the GTFS zip from https://www.islandbuses.info/open-data
  2. Download the Isle of Wight stops (area 230) as CSV from
     https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=csv&atcoAreaCodes=230
  3. Download the Island's outline (E06000046) as GeoJSON from the ONS "Local
     Authority Districts Boundaries UK BGC" service at geoportal.statistics.gov.uk
  4. python -I tools/build_island.py gtfs.zip stops.csv outline.json \
         2027-02-08 src/island.js

The date is the Monday of an ordinary school-term week.
"""
import collections, csv, datetime, io, json, math, re, sys, zipfile

gtfs_path, naptan_path, outline_path, monday, out_path = sys.argv[1:6]
DAYS = [datetime.date.fromisoformat(monday) + datetime.timedelta(i) for i in range(7)]
assert DAYS[0].weekday() == 0, 'the date has to be a Monday'

# The public daytime routes. School buses, night buses and summer Breezers are left out.
ROUTES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '12', '22', '24', '32', '33', '37', '38', '39']
ROUTE_NAMES = {
    '1': 'Newport to Cowes', '2': 'Newport to Ryde via Godshill, Shanklin and Sandown',
    '3': 'Newport to Ryde via Ventnor, Shanklin and Sandown', '4': 'Ryde to East Cowes',
    '5': 'Newport to East Cowes', '6': 'Newport to Ventnor via Chale and Niton',
    '7': 'Newport to Alum Bay via Yarmouth', '8': 'Newport to Ryde via Sandown and Bembridge',
    '9': 'Newport to Ryde', '12': 'Newport to Alum Bay via Brighstone', '22': 'Shanklin town service',
    '24': 'Shanklin to Yaverland', '32': 'Cowes to Northwood via Gurnard',
    '33': 'Newport to Ryde via Havenstreet', '37': 'Ryde town service',
    '38': 'Carisbrooke to Godric Road via Newport', '39': 'Pan to Carisbrooke via Newport',
}
STATIONS = ['Ryde Pier Head', 'Ryde Esplanade', "Ryde St John's Road", 'Brading', 'Sandown', 'Lake', 'Shanklin']
TOWNS = ['Newport', 'Ryde', 'Cowes', 'East Cowes', 'Sandown', 'Shanklin', 'Ventnor', 'Yarmouth', 'Freshwater',
         'Bembridge', 'Brading', 'Godshill', 'Wootton Bridge', 'Niton', 'Brighstone']
# Where the average of a town's stops would land somewhere misleading.
TOWN_CENTRES = {'Yarmouth': [50.7055, -1.4985]}
PORTS = {
    'Ryde Pier Head Ferry Terminal': 'Ryde Pier Head', 'Ryde Hoverport': 'Ryde Hoverport',
    'Fishbourne IOW Ferry Terminal': 'Fishbourne', 'East Cowes Ferry Terminal': 'East Cowes',
    'Red Jet Ferry Terminal': 'Cowes Red Jet', 'Yarmouth IOW Ferry Terminal': 'Yarmouth',
}
# Positions from Wikidata (CC0).
LANDMARKS = [
    ('The Needles', 50.66627, -1.58933), ('Yarmouth Castle', 50.7066, -1.50005),
    ('Tennyson Down', 50.66665, -1.5415), ('Calbourne Water Mill', 50.6797, -1.41489),
    ('Mottistone Manor', 50.6525, -1.42678), ('Blackgang Chine', 50.58889, -1.31444),
    ('St Catherine’s Lighthouse', 50.5757, -1.2979), ('Ventnor Botanic Garden', 50.5892, -1.2278),
    ('Appuldurcombe House', 50.6169, -1.23357), ('Godshill Model Village', 50.63203, -1.2557),
    ('Shanklin Chine', 50.62611, -1.17444), ('Sandown Pier', 50.65182, -1.15431),
    ('Amazon World', 50.6558, -1.22), ('Brading Roman Villa', 50.6729, -1.15207),
    ('Bembridge Windmill', 50.6834, -1.09578), ('Ryde Pier', 50.73699, -1.16092),
    ('Quarr Abbey', 50.7314, -1.20487), ('Havenstreet steam railway', 50.70535, -1.21408),
    ('Robin Hill', 50.6878, -1.24361), ('Osborne House', 50.75053, -1.27005),
    ('Cowes Floating Bridge', 50.75769, -1.29147), ('Carisbrooke Castle', 50.6875, -1.31389),
]

def metres(a, b):
    k = math.cos(math.radians(50.67))
    return math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * k)

def mean(points):
    return [round(sum(p[i] for p in points) / len(points), 5) for i in (0, 1)]

# NaPTAN: place names, stations, ferries ------------------------------------
with open(naptan_path, encoding='utf-8-sig', newline='') as f:
    naptan = [r for r in csv.DictReader(f) if r['Status'] == 'active']
place = {r['ATCOCode']: r['LocalityName'] for r in naptan}
where = lambda r: (float(r['Latitude']), float(r['Longitude']))
by_town = collections.defaultdict(list)
for r in naptan:
    by_town[r['LocalityName']].append(where(r))
stations = []
for name in STATIONS:
    found = [r for r in naptan if r['StopType'] == 'RSE' and r['CommonName'].startswith(name.replace("'", ''))]
    assert found, f'no station called {name}'
    stations.append({'name': name.replace("'", '’'), 'at': mean([where(r) for r in found])})

ports = [{'name': PORTS[r['CommonName']], 'at': mean([where(r)])} for r in naptan if r['StopType'] == 'FTD' and r['CommonName'] in PORTS]
assert len(ports) == len(PORTS)

# GTFS: which routes stop where, and how often ------------------------------
z = zipfile.ZipFile(gtfs_path)
table = lambda name: csv.DictReader(io.TextIOWrapper(z.open(name), encoding='utf-8-sig'))
route_name = {r['route_id']: r['route_short_name'] for r in table('routes.txt')}
changes = collections.defaultdict(dict)
for r in table('calendar_dates.txt'):
    changes[r['service_id']][r['date']] = r['exception_type'] == '1'
runs = {}
for c in table('calendar.txt'):
    flags = []
    for day in DAYS:
        key = day.strftime('%Y%m%d')
        normal = c['start_date'] <= key <= c['end_date'] and c[day.strftime('%A').lower()] == '1'
        flags.append(changes[c['service_id']].get(key, normal))
    runs[c['service_id']] = flags
trips = {}
for t in table('trips.txt'):
    name = route_name[t['route_id']]
    if name in ROUTES and any(runs.get(t['service_id'], [])):
        trips[t['trip_id']] = (name, runs[t['service_id']])
calls = collections.defaultdict(lambda: [set(), [0] * 7])
starts = {}
for s in table('stop_times.txt'):
    trip = trips.get(s['trip_id'])
    if not trip:
        continue
    routes, counts = calls[s['stop_id']]
    routes.add(trip[0])
    for i, on in enumerate(trip[1]):
        counts[i] += on
    time = s['departure_time'].zfill(8)[:5]
    starts[s['trip_id']] = min(time, starts.get(s['trip_id'], '99'))

routes = []
for name in ROUTES:
    week = [sorted(starts[t] for t, (n, on) in trips.items() if n == name and on[i]) for i in range(7)]
    clock = lambda t: f'{int(t[:2]) % 24:02d}{t[2:]}'
    days = []
    for times in (max(week[:5], key=len), week[5], week[6]):
        days.append([len(times), clock(times[0]), clock(times[-1])] if times else None)
    routes.append({
        'id': name, 'name': ROUTE_NAMES[name],
        'runs': [i for i in range(7) if week[i]],  # 0 is Monday
        'days': days,  # busiest weekday, Saturday, Sunday: [journeys, first, last departure]
    })

# One hiding stop per pair of poles: same name, within 300 m of each other ---
poles = []
for s in table('stops.txt'):
    if s['stop_id'] in calls:
        name = re.sub(r'\s*\[.*?\]\s*$', '', s['stop_name']).strip().replace("'", '’')
        poles.append((name, place.get(s['stop_id'], ''), (float(s['stop_lat']), float(s['stop_lon'])), *calls[s['stop_id']]))
groups = []
for pole in sorted(poles, key=lambda p: (p[0], p[2])):
    for g in groups:
        if g[0][0] == pole[0] and any(metres(other[2], pole[2]) < 300 for other in g):
            g.append(pole)
            break
    else:
        groups.append([pole])
stops = []
for g in groups:
    served = set().union(*(p[3] for p in g))
    town = collections.Counter(p[1] for p in g if p[1]).most_common(1)
    stops.append({
        'name': g[0][0], 'place': town[0][0].replace("'", '’') if town else '', 'at': mean([p[2] for p in g]),
        'routes': [r for r in ROUTES if r in served],
        'buses': (lambda week: [min(week[:5]), week[5], week[6]])([sum(p[4][i] for p in g) for i in range(7)]),
    })
for s in stations:
    stops.append({'name': f"{s['name']} station", 'place': '', 'at': s['at'], 'routes': ['Train'], 'buses': None})
stops.sort(key=lambda s: (s['name'], s['place']))

# Outline --------------------------------------------------------------------
def simplify(points, tolerance):
    if len(points) < 3:
        return points
    (ay, ax), (by, bx) = points[0], points[-1]
    k = math.cos(math.radians(50.67))
    def off(p):
        dx, dy = (bx - ax) * k, by - ay
        length = math.hypot(dx, dy)
        px, py = (p[1] - ax) * k, p[0] - ay
        if not length:
            return math.hypot(px, py) * 111195
        t = max(0, min(1, (px * dx + py * dy) / length ** 2))
        return math.hypot(px - t * dx, py - t * dy) * 111195
    worst = max(range(1, len(points) - 1), key=lambda i: off(points[i]))
    if off(points[worst]) <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:worst + 1], tolerance)[:-1] + simplify(points[worst:], tolerance)

with open(outline_path, encoding='utf-8') as f:
    geometry = json.load(f)['features'][0]['geometry']
polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
ring = [(lat, lon) for lon, lat in max((p[0] for p in polygons), key=len)]
half = len(ring) // 2
ring = simplify(ring[:half + 1], 25)[:-1] + simplify(ring[half:], 25)
outline = [[round(a, 4), round(b, 4)] for a, b in ring]

data = {
    'TIMETABLE': {'from': min(c['start_date'] for c in table('calendar.txt')), 'to': max(c['end_date'] for c in table('calendar.txt'))},
    'ROUTES': routes, 'STATIONS': stations,
    'TOWNS': [{'name': t, 'at': TOWN_CENTRES.get(t) or mean(by_town[t])} for t in TOWNS],
    'LANDMARKS': [{'name': n, 'at': [a, b]} for n, a, b in LANDMARKS],
    'PORTS': ports, 'STOPS': stops, 'OUTLINE': outline,
}
with open(out_path, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// Made by tools/build_island.py. Run that again instead of editing this file.\n')
    f.write('// Contains public sector information licensed under the Open Government Licence v3.0:\n')
    f.write('// Southern Vectis network data, DfT NaPTAN stops and ONS boundaries. Landmarks from Wikidata (CC0).\n')
    for key, value in data.items():
        if isinstance(value, list) and isinstance(value[0], dict):
            body = '[\n' + ''.join(f'  {json.dumps(v, ensure_ascii=False, separators=(",", ":"))},\n' for v in value) + ']'
        else:
            body = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
        f.write(f'\nexport const {key} = {body};\n')
print(len(stops), 'stops', len(outline), 'outline points', data['TIMETABLE'])
for r in routes:
    print(r['id'], r['runs'], r['days'])
