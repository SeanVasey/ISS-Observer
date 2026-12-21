import { cloudAt, forecastCell, savedForecast, fetchForecast } from './clouds.js';

const $ = id => document.getElementById(id);

export const createConditions = (refresh, toast) => {
  const modal = $('forecast');
  const button = $('forecast-load');
  const status = $('forecast-status');
  const enabled = globalThis.VASEY_CONFIG?.weather !== false;
  let cell, current, shown = false, pending = false, replaying = false;
  const update = () => {
    $('forecast-toggle').setAttribute('aria-pressed', String(shown));
    $('forecast-source').hidden = !shown;
    refresh();
  };
  const describe = () => {
    const [lat, lon] = cell;
    const record = savedForecast(cell);
    const available = Boolean(record?.points);
    $('forecast-location').textContent = lat + '°, ' + lon + '°';
    $('forecast-privacy').hidden = available;
    button.disabled = pending || Boolean(record && !available);
    button.textContent = pending ? 'Checking…' : shown ? 'Hide cloud cover' :
      available ? 'Show saved forecast' : 'Get cloud forecast';
    status.textContent = pending ? 'Checking the forecast…' : available
      ? 'Forecast issued ' + new Date(record.issued).toUTCString() + '.'
      : record ? 'No forecast available. Try again after ' + new Date(record.expires).toUTCString() + '.' : '';
  };
  for (const item of document.querySelectorAll('[data-clouds]')) {
    item.hidden = !enabled;
    item.onclick = () => {
      describe();
      modal.showModal();
    };
  }
  button.onclick = async () => {
    if (pending) return;
    if (shown) {
      shown = false;
      update();
      modal.close();
      return;
    }
    // A saved result can expire while the prompt is open. Show the
    // coordinates and ask again before turning a local read into a request.
    if ($('forecast-privacy').hidden && !savedForecast(cell)?.points) {
      describe();
      return;
    }
    const source = String(cell);
    pending = true;
    describe();
    const forecast = await fetchForecast(cell).catch(() => null);
    pending = false;
    describe();
    if (replaying || source !== String(cell)) return;
    if (forecast?.points) {
      current = forecast;
      shown = true;
      update();
      modal.close();
      toast('Cloud forecast added to passes');
    } else if (!savedForecast(cell)) {
      status.textContent = 'Cloud forecast unavailable. Check your connection and try again.';
    }
  };
  return {
    setPlace: (place, hasPasses, replay = false) => {
      const target = forecastCell(place);
      replaying = replay;
      if (replaying && modal.open) modal.close();
      if (replay || String(target) !== String(cell)) {
        cell = target;
        current = null;
        shown = false;
      }
      $('forecast-toggle').hidden = !enabled || !hasPasses || replay;
      $('forecast-toggle').setAttribute('aria-pressed', String(shown));
      $('forecast-source').hidden = !shown || !hasPasses;
    },
    at: date => shown ? cloudAt(current, date) : null,
    tick: now => {
      if (shown && current.expires <= now) {
        shown = false;
        update();
        if (modal.open) describe();
      }
    }
  };
};
