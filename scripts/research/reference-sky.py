"""Independent apparent positions for checking the flat, north-up sky chart."""
from datetime import datetime, timedelta
import json
from pathlib import Path
import sys

from skyfield.api import Loader, Star, wgs84
from skyfield.almanac import fraction_illuminated

root = Path(__file__).parent
case = json.loads((root / 'case.json').read_text())
catalog = json.loads((root / '../../src/assets/stars.json').read_text())
data = Loader(sys.argv[1])
ts = data.timescale(builtin=False)
eph = data('de421.bsp')
start = datetime.fromisoformat(case['start'])
times = [start + timedelta(hours=i) for i in range(0, 24, 3)]
t = ts.from_datetimes(times)
bodies = {
    'Sun': eph['sun'], 'Moon': eph['moon'],
    'Jupiter': eph['jupiter barycenter'], 'Venus': eph['venus'],
}
# Use the same J2000 inputs and zero proper motion. This checks the rotation
# into a local sky, independently of the catalog's own astrometric accuracy.
for row in catalog:
    if len(row) == 4 and row[3] in ('Polaris', 'Sirius', 'Arcturus', 'Deneb'):
        bodies[row[3]] = Star(ra_hours=row[0] / 15000, dec_degrees=row[1] / 1000)

phase = fraction_illuminated(eph, 'moon', t)
results = []
for city, (lat, lon) in case['locations'].items():
    eye = (eph['earth'] + wgs84.latlon(lat, lon)).at(t)
    points = {}
    for name, obj in bodies.items():
        alt, az, _ = eye.observe(obj).apparent().altaz()
        points[name] = list(zip(az.degrees.round(5), alt.degrees.round(5)))
    for i, instant in enumerate(times):
        # Reference values include objects below the horizon so changes
        # to the app's sky model or filtering criteria remain detectable.
        results.append(dict(city=city, time=instant.isoformat(), phase=round(phase[i], 6),
                            objects={key: angles[i] for key, angles in points.items()}))
print(json.dumps(results, separators=(',', ':')))
