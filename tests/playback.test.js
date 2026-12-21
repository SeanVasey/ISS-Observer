import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayback } from '../src/lib/playback.js';

describe('Orbit playback', () => {
  const limit = 5400 * 1000;
  const start = Date.parse('2026-12-21T23:59:50Z');

  it('holds the first instant steady while paused, including across midnight', () => {
    const clock = createPlayback(limit);
    clock.read(start, false, start);
    clock.seek(-limit);
    const later = start + 12 * 3600000;
    assert.deepEqual(clock.read(later, false, later), {
      cursor: start - limit, center: start, offset: -limit
    });
    clock.play(1, later);
    assert.equal(clock.read(later + 500, false, later + 500).cursor, start - limit + 500);
    clock.reset();
    assert.equal(clock.read(later + 500, false, later + 500).cursor, later + 500);
    assert.ok(clock.live);
  });

  it('measures rate in real elapsed time and stops at the end of the ruler', () => {
    const clock = createPlayback(limit);
    clock.read(start, false, start);
    clock.play(300, start);
    assert.ok(clock.fast);
    const frame = clock.read(start + 40, false, start + 40);
    assert.equal(frame.cursor, start + 12000);
    assert.equal(frame.offset, 11960);
    const end = clock.read(start + 20000, false, start + 20000);
    assert.ok(clock.paused);
    assert.equal(end.offset, limit);
    assert.deepEqual(clock.read(start + 30000, false, start + 30000), end);
  });

  it('keeps an expired orbit on its own clock, then returns to live with valid data', () => {
    const clock = createPlayback(limit);
    const epoch = start - 10 * 86400000;
    clock.read(epoch, true, start);
    assert.equal(clock.read(epoch, true, start + 500).cursor, epoch + 500);
    clock.seek(-limit);
    assert.equal(clock.read(epoch, true, start + 2000).cursor, epoch - limit);
    assert.equal(clock.read(start + 3000, false, start + 3000).cursor, start + 3000);
    assert.ok(clock.live);
  });
});
