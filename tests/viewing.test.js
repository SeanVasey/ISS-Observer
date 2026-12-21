import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import scenario from '../scripts/research/case.json' with { type: 'json' };
import { getSatrec, skyPosition } from '../src/lib/orbit.js';
import { computePasses, visibleAt } from '../src/lib/passes.js';
import { direction, nextWindow, viewingGuide, guideSteps, topPicks, viewingCaution } from '../src/lib/viewing.js';
import { skyPoint, skyRoute, timeOnPath } from '../src/lib/sky-chart.js';
import { referenceSky } from '../src/lib/sky-data.js';
import { createICS } from '../src/lib/calendar.js';
import { displayZone, formatTime, formatDuration, formatAzimuth, formatPeak } from '../src/lib/format.js';

const satrec = getSatrec(scenario.tle);
const start = new Date(scenario.start);
const place = name => {
  const [lat, lon] = scenario.locations[name];
  return { lat, lon, height: 0 };
};
const seattle = place('Seattle');
const forecast = computePasses(satrec, seattle, start);
const first = nextWindow(forecast, start);
const close = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

describe('Independent Skyfield reference', () => {
  // Generated with scripts/research/reference.py. UTC milliseconds.
  const cases = [
    ['Seattle', 1797856208875, 1797856535638, 1797856862525, 73.40944, [1797856744071, 1797856862525]],
    ['Sydney', 1797848614010, 1797848901402, 1797849186960, 13.56835, [1797848614010, 1797849036270]],
    ['Reykjavik', 1797834145918, 1797834388659, 1797834631258, 8.31052, [1797834445627, 1797834631258]],
    ['Suva', 1797932598480, 1797932873196, 1797933145440, 11.6133, [1797932598480, 1797932640464]],
    ['Nairobi', 1797841143079, 1797841299986, 1797841457094, 2.5922, []],
    // This pass begins inside the search window but sets outside it.
    ['Delhi', 1798091619232, 1798091791083, 1798091962822, 3.2783, []]
  ];
  for (const [name, rise, peak, end, angle, window] of cases) {
    it('matches rise, peak, set and viewing boundaries over ' + name, () => {
      const passes = computePasses(satrec, place(name), start);
      const p = passes.find(p => Math.abs(p.start - rise) < 1000);
      assert.ok(p);
      close(+p.peakTime, peak, 1000);
      close(+p.end, end, 1000);
      close(p.maxElevation, angle, 0.05);
      const bounds = p.visibleSegments.flatMap(s => [+s.start, +s.end]);
      assert.equal(bounds.length, window.length);
      bounds.forEach((t, i) => close(t, window[i], 1000));
    });
  }
  it('handles high latitudes with no pass', () => {
    assert.deepEqual(computePasses(satrec, place('Longyearbyen'), start), []);
  });
});

describe('Planning a sighting', () => {
  it('seeks on the sky path across north, including endpoints and repeated positions', () => {
    const route = skyRoute([359, 359, 1].map((azimuth, i) => ({
      azimuth, time: new Date(1000 + i * 5000), elevation: 30
    })));
    const north = skyPoint({ azimuth: 0, elevation: 30 });
    assert.equal(timeOnPath(route, north, 1), 8500);
    assert.equal(timeOnPath(route, { x: route[2].x + 1, y: route[2].y }, 2), 11000);
    assert.equal(timeOnPath(route, { x: 280, y: 280 }, 22), null);
    assert.equal(timeOnPath(route.slice(0, 2), route[0], 0), 1000);
  });
  it('presents a useful midway bearing if the station becomes sunlit after culmination', () => {
    assert.ok(first.pass.maxElevation > 73);
    assert.ok(first.guide.best.elevation < 10);
    assert.ok(first.guide.start > first.pass.peakTime);
    assert.equal(first.guide.from, first.guide.best);
    assert.equal(guideSteps(first.guide)[1][0], 'Midway');
    assert.ok(visibleAt(skyPosition(satrec, seattle, first.guide.start)));
    assert.equal(visibleAt(skyPosition(satrec, seattle, new Date(+first.guide.start - 100))), false);
  });
  it('applies obstructions to the visible path without moving orbital peaks', () => {
    const filtered = computePasses(satrec, seattle, start, 20);
    assert.deepEqual(filtered.map(p => +p.peakTime), forecast.map(p => +p.peakTime));
    const next = nextWindow(filtered, start);
    assert.ok(next.pass.start > first.pass.start);
    assert.ok(next.guide.best.elevation > 20);
    close(next.guide.to.elevation, 20, 0.001);
    assert.ok(filtered.filter(p => p.visible).every(p => p.visibleElevation >= 20));
  });
  it('uses the real viewing window for the calendar, with configurable reminders', () => {
    const ics = createICS(first.pass, 'Seattle, WA', 5);
    assert.match(ics, /DTSTART:20261221T123903Z/);
    assert.match(ics, /DTEND:20261221T124103Z/);
    assert.match(ics, /Look ENE 65°/);
    assert.match(ics, /TRIGGER:-PT5M/);
    assert.doesNotMatch(createICS(first.pass, 'Seattle', 0), /VALARM/);
    assert.doesNotMatch(createICS(forecast[0], 'Seattle', 5), /VALARM/);
  });
  it('preserves UTF-8 across calendar line folding and prevents injected fields', () => {
    const name = '東京🌎'.repeat(14) + '\r\nATTENDEE:someone';
    const ics = createICS(first.pass, name);
    for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
    const unfolded = ics.replace(/\r\n /g, '');
    assert.ok(unfolded.includes('東京🌎'.repeat(14)));
    assert.doesNotMatch(unfolded, /\nATTENDEE/);
  });
  it('does not point to a viewing segment that ended before the station set', () => {
    const p = { ...first.pass, end: new Date(+first.pass.end + 60000) };
    const after = new Date(+first.guide.end + 100);
    assert.equal(nextWindow([p], after).guide.visible, false);
    assert.ok(viewingGuide(p, after).elapsed);
    assert.equal(nextWindow([p], p.end), undefined);
  });
  it('uses full geometry for passes in shadow', () => {
    const g = viewingGuide(forecast[0]);
    assert.equal(g.visible, false);
    assert.equal(g.best.elevation, forecast[0].maxElevation);
  });
  it('handles daylight transitions and date-line zones using the browser clock rules', () => {
    const zone = displayZone({}, { zone: 'America/Los_Angeles' });
    assert.equal(formatTime(new Date('2026-03-08T09:59:59Z'), '24', zone), '01:59:59');
    assert.equal(formatTime(new Date('2026-03-08T10:00:00Z'), '24', zone), '03:00:00');
    assert.equal(displayZone({ timeZone: 'UTC' }, { zone }), 'UTC');
    assert.equal(formatTime(new Date('2026-12-21T10:00Z'), '24', 'Pacific/Kiritimati'), '00:00:00');
    assert.equal(formatDuration(59.8), '1m 0s');
    assert.equal(formatAzimuth(359.8), 'N 0°');
  });
});

describe('Viewing recommendations', () => {
  const after = new Date('2026-12-21T14:19:00Z');
  const remaining = forecast.filter(pass => pass.visible && pass.end > after);
  const [grazing, next] = remaining;

  it('prefers a longer pass over the next subsecond glimpse at the Seattle horizon', () => {
    const pick = nextWindow(forecast, after);
    assert.ok(pick.recommended);
    assert.equal(pick.pass, next);
    close(pick.guide.best.elevation, 26.36, 0.01);
    close((pick.guide.end - pick.guide.start) / 1000, 238.59, 0.01);
    const low = viewingGuide(grazing, after);
    assert.equal(low.caution.label, 'Very low');
    assert.equal(formatPeak(low.best.elevation), '<1° peak');
    assert.equal(formatDuration((low.end - low.start) / 1000), '<1s');
    assert.ok(low.visible);
    assert.match(createICS(grazing, 'Seattle').replaceAll('\r\n ', ''), /hard to spot/);
  });

  it('retains an active sighting and falls back to a very low one if needed', () => {
    assert.equal(nextWindow(remaining, grazing.visibleSegments[0].start).pass, grazing);
    assert.equal(nextWindow(remaining, grazing.visibleSegments[0].end).pass, next);
    const only = nextWindow([grazing], after);
    assert.equal(only.pass, grazing);
    assert.equal(only.guide.caution.label, 'Very low');
    assert.equal(nextWindow([], after), undefined);
  });

  it('uses the visible peak and duration before rounding', () => {
    const window = { start: new Date(0), end: new Date(30000), best: { elevation: 5 } };
    assert.equal(viewingCaution(window), null);
    for (const ms of [29500, 29999]) {
      assert.equal(viewingCaution({ ...window, end: new Date(ms) }).label, 'Brief');
      assert.equal(formatDuration(ms / 1000), '<30s');
    }
    assert.equal(formatDuration(29.49), '29s');
    assert.equal(formatDuration(30), '30s');
    assert.equal(viewingCaution({ ...window, best: { elevation: 4.99 } }).label, 'Very low');
    assert.equal(formatPeak(4.99), '<5° peak');
    assert.equal(formatPeak(5), '5° peak');
  });

  it('keeps low bearings below 5° in the sky guide and the calendar', () => {
    for (const elevation of [4.5, 4.99]) {
      const point = { elevation, azimuth: 90 };
      const segment = { ...first.guide, from: point, to: point, best: { ...point, time: first.guide.midway.time } };
      const pass = { ...first.pass, visibleSegments: [segment] };
      assert.equal(direction(point), 'E 90° · <5° up');
      assert.equal(formatPeak(elevation), '<5° peak');
      const ics = createICS(pass, 'Seattle').replaceAll('\r\n ', '');
      assert.match(ics, /below 5°/);
      assert.match(ics, /Highest at E 90° · <5° up/);
    }
    assert.equal(direction({ elevation: 5, azimuth: 90 }), 'E 90° · 5° up');
  });

  it('uses the later window of one pass when only its first segment is brief', () => {
    const second = first.pass.visibleSegments[0];
    const glimpse = { ...second, start: new Date(+second.start - 90000), end: new Date(+second.start - 80000) };
    const pass = { ...first.pass, visibleSegments: [glimpse, second] };
    const pick = nextWindow([pass], start);
    assert.ok(pick.recommended);
    assert.equal(pick.guide.start, second.start);
    assert.equal(viewingGuide(pass, start).start, second.start);
    assert.equal(viewingGuide(pass, glimpse.start).start, glimpse.start);
    assert.equal(nextWindow([pass], glimpse.start).guide.start, glimpse.start);
    assert.equal(nextWindow([pass], glimpse.end).guide.start, second.start);
    assert.deepEqual(topPicks([pass, next], start).map(p => p.start), [next.start, pass.start]);
  });

  it('flags a brief Sydney window that clears a 20° obstruction', () => {
    const passes = computePasses(satrec, place('Sydney'), start, 20);
    const pass = passes.find(p => p.visible && p.visibleDuration < 30);
    const guide = viewingGuide(pass, start);
    assert.equal(guide.caution.label, 'Brief');
    assert.equal(formatDuration(pass.visibleDuration), '16s');
    assert.equal(formatPeak(guide.best.elevation), '23° peak');
    assert.equal(nextWindow([pass], start).pass, pass);
    assert.equal(nextWindow(passes, guide.start).pass, pass);
    assert.match(createICS(pass, 'Sydney').replaceAll('\r\n ', ''), /less than 30 seconds/);
  });

  it('ranks practical windows by score without removing difficult passes from the forecast', () => {
    const candidates = [{ ...grazing, score: 100 }, ...remaining.slice(1)];
    const original = candidates.slice();
    const picks = topPicks(candidates, after);
    assert.equal(picks.length, 3);
    assert.ok(picks.every(p => !viewingGuide(p, after).caution));
    assert.ok(picks.every((p, i) => !i || picks[i - 1].score >= p.score));
    assert.deepEqual(candidates, original);
    assert.deepEqual(topPicks([grazing], after), [grazing]);
    assert.deepEqual(topPicks([grazing], grazing.end), []);
  });
});

describe('Sky chart', () => {
  it('places zenith at the center, north up and east right, with linear elevation', () => {
    const top = skyPoint({ elevation: 90, azimuth: 225 });
    assert.deepEqual(top, { x: 280, y: 280 });
    assert.equal(skyPoint({ elevation: 0, azimuth: 0 }).y, 54);
    assert.equal(skyPoint({ elevation: 45, azimuth: 90 }).x, 393);
    assert.equal(skyPoint({ elevation: 0, azimuth: 270 }).x, 54);
    assert.equal(skyPoint({ elevation: 0, azimuth: 180 }).y, 506);
  });
  it('places Polaris above true north in Seattle and suppresses stars by day', () => {
    const sky = referenceSky(seattle, first.guide.start);
    const pole = sky.objects.find(p => p.name === 'Polaris');
    close(pole.elevation, seattle.lat, 1);
    assert.ok(Math.min(pole.azimuth, 360 - pole.azimuth) < 1);
    close(sky.sun.elevation, first.guide.from.sunAltitude, 0.1);
    const day = referenceSky(seattle, new Date('2026-12-21T20:00:00Z'));
    assert.ok(day.sun.elevation > 0);
    assert.ok(day.objects.every(p => ['Sun', 'Moon'].includes(p.name)));
  });
});
