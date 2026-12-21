import {
  createIcons, Radar, CalendarDays, Info, MapPin, ChevronDown, Settings, Sun, Moon, Orbit,
  ArrowUpFromLine, Gauge, Globe, Telescope, ArrowUpRight, Map as MapIcon, Plus, Minus,
  Crosshair, LocateFixed, Scan, Layers, Pause, Play, Radio, Star, X, Search, RefreshCw
} from 'lucide';
import { inject } from '@vercel/analytics';
import { initialElements, refreshElements, MAX_AGE } from './lib/elements.js';
import { computePosition, isSatSunlit } from './lib/orbit.js';
import { formatAltitude, formatCoord, formatSpeed } from './lib/format.js';
import { createView } from './lib/view.js';
import { setupLocation, validLocation, nearbyName } from './lib/location.js';
import { createSchedule } from './lib/schedule.js';
import { parseShareParams } from './lib/share.js';
import { createTimeline } from './lib/timeline.js';

const $ = selector => document.querySelector(selector);
createIcons({
  icons: { Radar, CalendarDays, Info, MapPin, ChevronDown, Settings, Sun, Moon, Orbit,
    ArrowUpFromLine, Gauge, Globe, Telescope, ArrowUpRight, Map: MapIcon, Plus, Minus,
    Crosshair, LocateFixed, Scan, Layers, Pause, Play, Radio, Star, X, Search, RefreshCw },
  attrs: { 'aria-hidden': 'true' }
});

const load = key => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Optional persistence */ }
};

const settings = { units: 'metric', updateRate: 1000, timeFormat: '24', view: 'globe' };
const saved = load('vasey-settings');
for (const select of document.querySelectorAll('[data-setting]')) {
  const key = select.dataset.setting;
  if ([...select.options].some(o => o.value === String(saved?.[key]))) {
    settings[key] = key === 'updateRate' ? Number(saved[key]) : saved[key];
  }
  select.value = settings[key];
}

let link = parseShareParams(location.search);
if (!link.observer) link = null;
const stored = load('vasey-location');
let observer = { lat: 47.6062, lon: -122.3321, name: 'Seattle, WA', height: 0 };
if (link) {
  observer = { ...link.observer, name: link.locationName || nearbyName(link.observer) || 'Shared location', height: 0 };
  if (!location.hash) history.replaceState(null, '', location.search + '#passes');
} else if (validLocation(stored)) {
  observer = { lat: stored.lat, lon: stored.lon, height: 0, name: String(stored.name || 'Custom location') };
}

let timer;
const toast = message => {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => $('#toast').classList.remove('show'), 3500);
};

const route = () => {
  const schedule = location.hash === '#passes';
  $('#passes').hidden = !schedule;
  $('#tracker').hidden = schedule;
  for (const anchor of document.querySelectorAll('nav a')) {
    if (anchor.hash === (schedule ? '#passes' : '#tracker')) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  if (schedule && $('#schedule details[open]')) {
    $('#schedule details[open]').scrollIntoView({ block: 'center' });
  } else {
    window.scrollTo(0, 0);
  }
};
route();
window.addEventListener('hashchange', route);

let elements = initialElements();
const view = createView(settings.view, toast);
const schedule = createSchedule(settings, toast);
const showLocation = () => {
  $('#location-name').textContent = observer.name;
  $('#observer span').textContent = observer.name.split(',')[0];
  schedule.calculate(elements, observer, new Date(), link);
};
showLocation();

const writeValue = (id, text) => {
  const [number, unit] = text.split(' ');
  $(id).innerHTML = number + ' <small>' + unit + '</small>';
};

let lastTime;
let lastCalculation = Date.now();
let fallback = false;
const timeline = createTimeline(() => update(true));
const update = (force = false) => {
  const now = Date.now();
  const date = timeline.date(elements.demo ? elements.epoch : now, elements.demo);
  $('#utc').textContent = date.toISOString().slice(11, 19) + ' UTC';
  $('#status').textContent = elements.demo ? 'Replay' : !timeline.live ? 'Preview' :
    fallback || now - elements.epoch > 3 * 86400000 ? 'Estimated' : 'Live';
  $('#status').classList.toggle('live', $('#status').textContent === 'Live');

  if (now - lastCalculation >= 15 * 60000) {
    lastCalculation = now;
    showLocation();
  } else if (!elements.demo) {
    schedule.tick(new Date());
  }

  if (!force && lastTime && Math.abs(date - lastTime) < settings.updateRate - 50) return;
  lastTime = date;
  const { satrec } = elements;
  const position = computePosition(satrec, date);
  if (!position) {
    $('#status').textContent = 'Unavailable';
    return;
  }
  writeValue('#latitude', formatCoord(position.lat, 'N', 'S'));
  writeValue('#longitude', formatCoord(position.lon, 'E', 'W'));
  writeValue('#velocity', formatSpeed(position.speed, settings.units));
  writeValue('#altitude', formatAltitude(position.altitude, settings.units));
  const bright = isSatSunlit(position.position, date);
  $('#sunlight').classList.toggle('dark', !bright);
  $('#sunlight span').textContent = bright ? 'In sunlight' : 'In shadow';
  const turns = (date - elements.epoch) / 86400000 * Number(elements.tle[2].slice(52, 63));
  $('#orbit-count').textContent = '#' + (elements.revolution + Math.floor(turns)).toLocaleString('en-US');
  view.update(satrec, position, observer, date);
};

const refresh = async manual => {
  $('#refresh').disabled = true;
  $('#source').textContent = 'Checking for newer orbital elements…';
  const next = await refreshElements(elements);
  $('#refresh').disabled = false;
  fallback = !next;
  const wasDemo = elements.demo;
  if (!next && !elements.demo && Math.abs(Date.now() - elements.epoch) > MAX_AGE) {
    elements.demo = true;
    showLocation();
  }
  if (next && (next.epoch !== elements.epoch || elements.demo)) {
    elements = next;
    showLocation();
  } else if (next) {
    elements = next;
  }
  describeSource();
  if (elements.demo !== wasDemo) $('#live').click();
  else update(true);
  if (manual) $('#source').prepend(next ? 'Updated. ' : 'Could not refresh. ');
};
const describeSource = () => {
  $('#source').textContent = elements.source + ' · ' + new Date(elements.epoch).toUTCString() +
    (elements.demo ? '. Out of date. Replaying the saved orbit only.' :
      fallback ? '. Updates unavailable. Positions and pass times may drift.' : '. Refreshed every 12 hours.');
};

setupLocation(observer, place => {
  if (link) {
    link = null;
    history.replaceState(null, '', location.pathname + location.hash);
  }
  observer = { ...place, height: 0 };
  save('vasey-location', observer);
  showLocation();
  update(true);
  toast('Observer location updated');
});

for (const button of document.querySelectorAll('[data-open]')) {
  button.onclick = () => $('#' + button.dataset.open).showModal();
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { top, left, bottom, right } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}

const changeSetting = (name, value) => {
  settings[name] = name === 'updateRate' ? Number(value) : value;
  save('vasey-settings', settings);
  if (name === 'view') {
    view.setMode(value);
    $('[data-setting="view"]').value = value;
  }
  if (name === 'timeFormat') showLocation();
  update(true);
};
for (const select of document.querySelectorAll('[data-setting]')) {
  select.onchange = () => changeSetting(select.dataset.setting, select.value);
}
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => changeSetting('view', button.dataset.mode);
}

const layers = $('#layers');
const toggle = $('#layers-toggle');
const setLayersOpen = open => {
  toggle.setAttribute('aria-expanded', String(open));
  layers.hidden = !open;
};
toggle.onclick = () => setLayersOpen(layers.hidden);
document.addEventListener('pointerdown', event => {
  if (!layers.contains(event.target) && !toggle.contains(event.target)) setLayersOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !layers.hidden) {
    setLayersOpen(false);
    toggle.focus();
  }
});

$('#refresh').onclick = () => refresh(true);
describeSource();
update(true);
if (!elements.fresh) refresh(false);
setInterval(() => {
  if (!document.hidden) update();
}, 1000);
setInterval(() => refresh(false), 12 * 3600000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) update(true);
});
window.addEventListener('online', () => { if (fallback) refresh(false); });

if (import.meta.env.PROD) $('#licenses').hidden = false;
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => toast('Offline caching unavailable'));
}
if (import.meta.env.VITE_VERCEL_ENV === 'production') inject();
