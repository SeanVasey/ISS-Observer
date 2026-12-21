import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { watchTime, matchWindow } from '../src/lib/watch.js';
import { createWakeLock, MAX_AWAKE_MS } from '../src/lib/wake-lock.js';

const interval = (a, b) => ({ start: new Date(a), end: new Date(b) });
const pass = interval(0, 640000);
const selected = interval(120000, 180000);

describe('Watch pass', () => {
  it('uses the visibility window even when the ISS is already above the horizon', () => {
    const before = watchTime(selected, new Date(119999));
    assert.deepEqual(before, { state: 'waiting', clock: '00:00:01', fraction: 0, time: selected.start });
    assert.equal(watchTime(selected, new Date(0)).clock, '00:02:00');
    assert.equal(watchTime(selected, new Date(120000)).state, 'live');
    assert.deepEqual(watchTime(selected, new Date(150000)), {
      state: 'live', clock: '00:00:30', fraction: 0.5, time: new Date(150000)
    });
    assert.equal(watchTime(selected, new Date(179999)).clock, '00:00:01');
    for (const time of [180000, 660000]) {
      assert.deepEqual(watchTime(selected, new Date(time)), {
        state: 'ended', clock: '00:00:00', fraction: 1, time: selected.end
      });
    }
  });

  it('keeps hours across date changes and counts down a subsecond window', () => {
    const origin = Date.parse('2026-12-31T23:59Z');
    const time = origin + 72 * 3600000;
    const window = interval(time, time + 250);
    assert.equal(watchTime(window, new Date(origin)).clock, '72:00:00');
    assert.equal(watchTime(window, new Date(time)).clock, '00:00:01');
    assert.equal(watchTime(window, new Date(time + 250)).clock, '00:00:00');
  });

  it('keeps the same window across forecast updates and never switches sightings silently', () => {
    const first = interval(5000, 60000), moved = interval(122000, 181000);
    const update = { ...interval(3000, 634000), visibleSegments: [first, moved] };
    assert.deepEqual(matchWindow([update], pass, selected), { pass: update, window: moved });
    assert.equal(matchWindow([update], pass, interval(60000, 122000)), undefined);
    assert.equal(matchWindow([], pass, selected), undefined);
  });
});

const sentinel = () => Object.assign(new EventTarget(), {
  released: false,
  async release() {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
});

describe('Temporary screen wake lock', () => {
  it('requires an explicit action and stops automatically after 15 minutes', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const lock = sentinel(), states = [];
    const wake = createWakeLock({ request: async type => {
      assert.equal(type, 'screen');
      return lock;
    } }, state => states.push(state));
    assert.deepEqual(states, []);
    await wake.toggle();
    assert.equal(MAX_AWAKE_MS, 15 * 60000);
    t.mock.timers.tick(MAX_AWAKE_MS - 1);
    assert.equal(lock.released, false);
    t.mock.timers.tick(1);
    assert.equal(lock.released, true);
    assert.deepEqual(states, ['pending', 'on', 'timeout']);
  });

  it('reports a denial and allows a new attempt after a system release', async () => {
    const states = [];
    const first = sentinel(), second = sentinel();
    const responses = [null, first, second];
    const wake = createWakeLock({ request: async () => {
      const response = responses.shift();
      if (!response) throw new Error('NotAllowedError');
      return response;
    } }, state => states.push(state));
    await wake.toggle();
    await wake.toggle();
    await first.release();
    await wake.toggle();
    await wake.toggle();
    assert.equal(second.released, true);
    assert.deepEqual(states, ['pending', 'denied', 'pending', 'on', 'released', 'pending', 'on', 'off']);
  });

  it('discards a late grant without affecting a newer session', async () => {
    let grant;
    const states = [], old = sentinel(), current = sentinel();
    const wake = createWakeLock({
      request: () => grant ? current : new Promise(resolve => { grant = resolve; })
    }, state => states.push(state));
    const initial = wake.toggle();
    wake.release();
    await wake.toggle();
    grant(old);
    await initial;
    assert.equal(old.released, true);
    assert.equal(current.released, false);
    wake.release();
    assert.equal(current.released, true);
    assert.deepEqual(states, ['pending', 'off', 'pending', 'on', 'off']);
  });
});
