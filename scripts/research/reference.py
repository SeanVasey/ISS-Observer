"""Generate an independent ISS pass reference with Skyfield. Offline, no app imports."""
from datetime import datetime, timedelta
from pathlib import Path
import json
import sys

import numpy as np
from skyfield.api import EarthSatellite, Loader, wgs84

case = json.loads(Path(__file__).with_name('case.json').read_text())
data = Loader(sys.argv[1])
ts = data.timescale(builtin=False)
eph = data('de421.bsp')
name, line1, line2 = case['tle']
iss = EarthSatellite(line1, line2, name, ts)
start = ts.from_datetime(datetime.fromisoformat(case['start']))
end = start + timedelta(hours=case['hours'])
margin = timedelta(minutes=15)


def millis(t):
    return round(t.utc_datetime().timestamp() * 1000)


def predict(lat, lon):
    site = wgs84.latlon(lat, lon)
    relative = iss - site
    observer = eph['earth'] + site

    def observable(t):
        sun = observer.at(t).observe(eph['sun']).apparent()
        return (sun.altaz()[0].degrees < -6) & iss.at(t).is_sunlit(eph)

    # Use Skyfield's event solver to bracket each upper culmination, then
    # refine rise and set over a small interval for subsecond comparisons.
    times, events = iss.find_events(site, start - margin, end + margin)
    middle = np.where(events == 1)[0]
    if not len(middle):
        return []
    middle = middle[(middle > 0) & (middle < len(events) - 1)]
    assert (events[middle - 1] == 0).all() and (events[middle + 1] == 2).all()
    peaks = times[middle]
    edge = times[np.r_[middle - 1, middle + 1]]
    left, right = edge - 2 / 86400, edge + 2 / 86400
    is_rise = np.arange(len(edge)) < len(peaks)
    for _ in range(11):
        mid = left + (right - left) / 2
        above = relative.at(mid).altaz()[0].degrees > 0
        left = left + np.where(above != is_rise, mid - left, 0)
        right = right - np.where(above == is_rise, right - mid, 0)
    rises, sets = right[:len(peaks)], left[len(peaks):]
    altitude, _, _ = relative.at(peaks).altaz()
    # Subdivide the time above the horizon, then bisect any detected
    # transitions in sunlight or civil twilight.
    frac = np.linspace(0, 1, 161)
    span = (sets - rises)[:, None] * frac
    samples = rises[np.repeat(np.arange(len(rises)), len(frac))] + span.ravel()
    flags = observable(samples).reshape(span.shape)
    row, col = np.where(flags[:, 1:] != flags[:, :-1])
    transitions = [[] for _ in range(len(peaks))]
    if len(row):
        left = rises[row] + span[row, col]
        right = rises[row] + span[row, col + 1]
        for _ in range(10):
            mid = left + (right - left) / 2
            same = observable(mid) == flags[row, col]
            left = left + np.where(same, mid - left, 0)
            right = right - np.where(same, 0, right - mid)
        for i, t in zip(row, right):
            transitions[i].append(millis(t))

    result = []
    for i, (rise, peak, setting) in enumerate(zip(rises, peaks, sets)):
        if setting.tt <= start.tt or rise.tt >= end.tt:
            continue
        visible = transitions[i]
        if flags[i, 0]:
            visible.insert(0, millis(rise))
        if flags[i, -1]:
            visible.append(millis(setting))
        result.append(dict(start=millis(rise), peak=millis(peak), end=millis(setting),
                           elevation=round(altitude.degrees[i], 5), visible=visible))
    return result


print(json.dumps({city: predict(*coords) for city, coords in case['locations'].items()}))
