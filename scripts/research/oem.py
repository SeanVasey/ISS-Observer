"""Check two ISS predictions at matching UTC epochs. Neither is ground truth."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re

import numpy as np
from skyfield.api import EarthSatellite, Loader
from skyfield.framelib import ICRS_to_J2000


def load_oem(path):
    text = path.read_text()
    for name, expected in [('OBJECT_NAME', 'ISS'), ('CENTER_NAME', 'Earth'),
                           ('REF_FRAME', 'EME2000'), ('TIME_SYSTEM', 'UTC')]:
        values = re.findall(rf'^{name}\s*=\s*(\S+)', text, re.MULTILINE)
        if set(values) != {expected}:
            raise ValueError(f'Expected {name} = {expected} for every segment')
    rows = [line.split() for line in text.splitlines() if re.match(r'^20\d\d-\d\d-\d\dT', line)]
    if not rows:
        raise ValueError('No NASA state vectors found')
    times = [datetime.fromisoformat(row[0]).replace(tzinfo=timezone.utc) for row in rows]
    return times, np.array([row[1:4] for row in rows], dtype=float).T


def summarize(values):
    return dict(knots=len(values), median_km=round(float(np.median(values)), 3),
                p95_km=round(float(np.percentile(values, 95)), 3), max_km=round(float(values.max()), 3))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', help='Directory containing finals2000A.all')
    parser.add_argument('ephemeris', type=Path, help='NASA ISS.OEM_J2K_EPH.txt, KVN format')
    parser.add_argument('--case', type=Path, default=Path(__file__).with_name('case.json'))
    args = parser.parse_args()
    case = json.loads(args.case.read_text())
    dates, positions = load_oem(args.ephemeris)
    ts = Loader(args.cache).timescale(builtin=False)
    name, line1, line2 = case['tle']
    satellite = EarthSatellite(line1, line2, name, ts)
    epochs = ts.from_datetimes(dates)
    # TEME and EME2000 are distinct. Skyfield provides geocentric GCRS
    # positions. Apply the small frame-bias rotation into mean J2000.
    predicted = ICRS_to_J2000 @ satellite.at(epochs).position.km
    distance = np.linalg.norm(predicted - positions, axis=0)
    age = epochs - satellite.epoch
    elapsed = epochs - ts.from_datetime(datetime.fromisoformat(case['start']))
    selected = distance[(elapsed >= 0) & (elapsed < case['hours'] / 24)]
    if not len(selected):
        raise ValueError('NASA ephemeris does not overlap this case. Choose matching dates with --case.')
    report = dict(forecast=summarize(selected), days_since_epoch={})
    for a, b in [(0, 1), (1, 2), (2, 3), (3, 4), (4, 7), (7, 12)]:
        subset = distance[(age >= a) & (age < b)]
        if len(subset):
            report['days_since_epoch'][f'{a}-{b}'] = summarize(subset)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
