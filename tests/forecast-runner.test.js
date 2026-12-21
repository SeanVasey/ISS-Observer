import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createForecastRunner } from '../src/lib/forecast-runner.js';
import { getSatrec } from '../src/lib/orbit.js';
import scenario from '../scripts/research/case.json' with { type: 'json' };

const satrec = getSatrec(scenario.tle);
const now = new Date(scenario.start);
const tracker = name => {
  const [lat, lon] = scenario.locations[name];
  return { lat, lon, name };
};
const simulate = t => {
  let worker;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  globalThis.Worker = class {
    constructor() { worker = this; }
    messages = [];
    postMessage(args) { this.messages.push(args); }
    terminate() { this.terminated = true; }
  };
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous);
    else delete globalThis.Worker;
  });
  return () => worker;
};

describe('Background forecasts', () => {
  it('coalesces rapid location changes and never publishes a stale forecast', t => {
    const current = simulate(t);
    const predict = createForecastRunner();
    const results = [];
    for (const name of ['Seattle', 'Longyearbyen', 'Seattle']) {
      predict(satrec, tracker(name), now, results.length, data => results.push(data));
    }
    assert.equal(current().messages.length, 1);
    current().onmessage({ data: ['first result'] });
    assert.equal(current().messages.length, 2);
    assert.equal(current().messages[1][1].name, 'Seattle');
    assert.deepEqual(results, []);
    current().onmessage({ data: ['latest result'] });
    assert.deepEqual(results, [['latest result']]);
  });

  it('falls back to local prediction if the worker fails while processing', t => {
    const current = simulate(t);
    const predict = createForecastRunner();
    let result;
    predict(satrec, tracker('Seattle'), now, 20, data => { result = data; });
    current().onerror({ preventDefault() {} });
    assert.ok(current().terminated);
    assert.equal(result.filter(p => p.visible).length, 4);
    predict(satrec, tracker('Longyearbyen'), now, 20, data => { result = data; });
    assert.deepEqual(result, []);
  });
});
