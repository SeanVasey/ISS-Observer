import { computePasses } from './passes.js';

// Observers can move or change their viewing limit while a 72-hour search
// is running. Coalesce pending work and publish only the latest request.
export const createForecastRunner = () => {
  let worker, active, queued;
  let available = typeof Worker !== 'undefined';

  const fallback = () => {
    available = false;
    worker?.terminate();
    worker = null;
    queued ||= active;
    active = null;
    run();
  };

  const run = () => {
    if (!queued || active) return;
    const job = active = queued;
    queued = null;
    if (!available) {
      active = null;
      job.done(computePasses(...job.args));
      return;
    }
    try {
      if (!worker) {
        worker = new Worker(new URL('./forecast-worker.js', import.meta.url), { type: 'module' });
        worker.onerror = event => {
          event.preventDefault();
          fallback();
        };
        worker.onmessage = ({ data }) => {
          const result = active;
          active = null;
          if (!queued) result.done(data);
          run();
        };
      }
      worker.postMessage(job.args);
    } catch {
      fallback();
    }
  };

  return (satrec, observer, now, minimum, done) => {
    queued = { args: [satrec, observer, now, minimum], done };
    run();
  };
};
