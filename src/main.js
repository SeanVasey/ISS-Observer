import {
  createIcons, Radar, CalendarDays, Info, MapPin, ChevronDown, Settings, Sun, Moon, Orbit, FolderOpen, Copy,
  Flashlight, ScanEye, Smartphone,
  ArrowUpFromLine, Gauge, Globe, Cloud, Telescope, ArrowUpRight, Map as MapIcon, Plus, Minus,
  ChevronLeft, ChevronRight, CalendarPlus, Share2, Tags, Crosshair, LocateFixed, Scan, Layers, Pause, Play, Radio, Star, X, Search, RefreshCw
} from 'lucide';
import { inject } from '@vercel/analytics';
import {
  GP_URL, importElements, initialElements, refreshElements, refreshStatus, sameOrbit, MAX_AGE, MAX_FILE_SIZE, REFRESH_INTERVAL
} from './lib/elements.js';
import { computePosition, skyPosition, isSatSunlit, orbitNumber } from './lib/orbit.js';
import { formatAltitude, formatCoord, formatSpeed, formatAzimuth, formatDuration, toDegrees } from './lib/format.js';
import { groundRegion } from './lib/regions.js';
import { createView } from './lib/view.js';
import { load, save } from './lib/storage.js';
import { validLocation } from './lib/gazetteer.js';
import { setupLocation, nearbyName } from './lib/location.js';
import { createSchedule } from './lib/schedule.js';
import { analyticsPage, parseShareParams } from './lib/share.js';
import { createTimeline } from './lib/timeline.js';

const $ = selector => document.querySelector(selector);
const localOnly = window.VASEY_CONFIG?.localOnly === true;
createIcons({
  icons: { Radar, CalendarDays, Info, MapPin, ChevronDown, Settings, Sun, Moon, Orbit, FolderOpen, Copy,
    Flashlight, ScanEye, Smartphone,
    ArrowUpFromLine, Gauge, Globe, Cloud, Telescope, ArrowUpRight, Map: MapIcon, Plus, Minus,
    ChevronLeft, ChevronRight, CalendarPlus, Share2, Tags, Crosshair, LocateFixed, Scan, Layers, Pause, Play, Radio, Star, X, Search, RefreshCw },
  attrs: { 'aria-hidden': 'true' }
});

const settings = { units: 'metric', updateRate: 1000, timeFormat: '24', timeZone: 'observer', minimum: 0, reminder: 10, view: 'globe' };
const saved = load('vasey-settings');
for (const select of document.querySelectorAll('[data-setting]')) {
  const key = select.dataset.setting;
  if ([...select.options].some(o => o.value === String(saved?.[key]))) {
    settings[key] = typeof settings[key] === 'number' ? Number(saved[key]) : saved[key];
  }
  select.value = settings[key];
}

let link = parseShareParams(location.search);
if (!link.observer) link = null;
// Linked limits apply only to the shared observer. Changing a separate
// setting must not silently persist someone else's horizon on this device.
let localMinimum = settings.minimum;
const setMinimum = value => {
  settings.minimum = value;
  for (const select of document.querySelectorAll('[data-setting="minimum"]')) select.value = value;
};
if (link?.minimum !== undefined) setMinimum(link.minimum);
const stored = load('vasey-location');
let observer = { lat: 47.6062, lon: -122.3321, name: 'Seattle, WA', zone: 'America/Los_Angeles', height: 0 };
if (link) {
  observer = { ...link.observer, name: link.locationName || nearbyName(link.observer) || 'Shared location', height: 0 };
  if (!location.hash) history.replaceState(null, '', location.search + '#passes');
} else if (validLocation(stored)) {
  observer = { lat: stored.lat, lon: stored.lon, zone: stored.zone, height: 0, name: String(stored.name || 'Custom location') };
}

let timer;
const toast = message => {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => $('#toast').classList.remove('show'), 3500);
};

const route = () => {
  const page = ['#passes', '#sky'].includes(location.hash) ? location.hash : '#tracker';
  for (const main of document.querySelectorAll('main')) main.hidden = '#' + main.id !== page;
  document.title = ({ '#sky': 'Sky view · ISS Observer', '#passes': 'Upcoming passes · ISS Observer' })[page]
    || 'ISS Observer — VASEY/SPACE';
  schedule.route();
  if (page !== '#tracker') view.endPick();
  for (const anchor of document.querySelectorAll('nav a')) {
    if (anchor.hash === page) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  if (page === '#passes' && $('#schedule details[open]')) {
    $('#schedule details[open]').scrollIntoView({ block: 'center' });
  } else {
    window.scrollTo(0, 0);
  }
};


let elements = initialElements();
const view = createView(settings, toast);
const schedule = createSchedule(settings, toast);
route();
window.addEventListener('hashchange', () => {
  route();
  if (!$('#tracker').hidden) update(true);
});
const showLocation = () => {
  $('#location-name').textContent = observer.name;
  $('#center-user').title = 'Center on ' + observer.name;
  $('#observer span').textContent = observer.name.split(',')[0];
  $('#observer').setAttribute('aria-label', observer.name + ' · Change observer location');
  schedule.calculate(elements, observer, new Date(), link);
};
showLocation();

const writeValue = (id, text) => {
  const [number, unit] = text.split(' ');
  $(id).innerHTML = number + ' <small>' + unit + '</small>';
};

const describePosition = (position, date) => {
  const region = groundRegion(position);
  $('#region').textContent = region;
  if (!$('#position-info').open) return;
  const { satrec } = elements;
  const { range, azimuth, elevation, sunlit, sunAltitude } = skyPosition(satrec, observer, date);
  $('#position-stamp').textContent = $('#status').textContent + ' · ' + date.toUTCString();
  $('#position-region').textContent = region;
  $('#period').textContent = formatDuration(120 * Math.PI / (satrec.mdot + satrec.argpdot));
  $('#inclination').textContent = toDegrees(satrec.inclo).toFixed(2) + '°';
  $('#position-observer').textContent = 'From ' + observer.name;
  $('#range').textContent = formatAltitude(range, settings.units);
  $('#bearing').textContent = formatAzimuth(azimuth);
  $('#elevation').textContent = elevation.toFixed(1) + '°';
  $('#position-note').textContent = elevation < 0 ? 'The station is below your horizon.' :
    elevation < settings.minimum ? 'The station is below your clear sky limit.' :
    sunAltitude >= -6 ? 'The station is above your horizon, but the sky is too bright.' :
    !sunlit ? 'The station is above your horizon in Earth’s shadow.' :
    'The sunlit station may be visible in clear skies.';
};

let lastTime, animation, lastStep = 0;
let lastCalculation = Date.now();
let fallback = !elements.fresh;
let lastRefresh = elements.checked || 0;
const timeline = createTimeline(() => update(true));
// Accelerated playback draws intermediate positions. Forecasts, feeds
// and the normal live clock still run at their independent intervals.
const step = timestamp => {
  animation = null;
  if (!timeline.fast || document.hidden || $('#tracker').hidden) return;
  if (timestamp - lastStep >= 40) {
    lastStep = timestamp;
    update(true, true);
  } else animation = requestAnimationFrame(step);
};

const update = (force = false, playback = false) => {
  const now = Date.now();
  if (!elements.demo && Math.abs(now - elements.epoch) > MAX_AGE) {
    elements.demo = true;
    describeSource();
    showLocation();
  }
  const date = timeline.date(elements.demo ? elements.epoch : now, elements.demo);
  const dated = elements.demo || date.toISOString().slice(0, 10) !== new Date(now).toISOString().slice(0, 10);
  $('#utc').textContent = (dated ? date.toUTCString().slice(5, 17) : '') + date.toISOString().slice(11, 19) + ' UTC';
  if (timeline.fast && !animation && !$('#tracker').hidden) animation = requestAnimationFrame(step);
  $('#status').textContent = elements.demo ? 'Replay' : !timeline.live ? 'Preview' :
    fallback || elements.imported || now - elements.epoch > 3 * 86400000 ? 'Estimated' : 'Live';
  $('#status').classList.toggle('live', $('#status').textContent === 'Live');

  if (now - lastCalculation >= 15 * 60000) {
    lastCalculation = now;
    showLocation();
  } else if (!elements.demo && !playback) {
    schedule.tick(new Date());
  }

  if ($('#tracker').hidden) return;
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
  $('#orbit-count').textContent = '#' + orbitNumber(elements, position, date).toLocaleString('en-US');
  describePosition(position, date);
  view.update(satrec, position, observer, date, timeline.fast);
};

const describeSource = (note = '') => {
  const { issue } = refreshStatus();
  const age = Math.max(0, Math.floor((Date.now() - elements.epoch) / 3600000));
  const freshness = elements.demo ? 'Out of date. Replaying the saved orbit only.' :
    localOnly ? 'Offline copy. Import a file for newer estimates.' :
    fallback ? 'Refresh unavailable. Positions and pass times may drift.' :
      'Checks for updates every 12 hours while open.';
  const status = issue && !localOnly ? ' ' + issue + '. Automatic requests to that source are paused. Refresh manually to retry.' : '';
  $('#source').textContent = note + elements.source + ' · ' + elements.format + ' · ' +
    new Date(elements.epoch).toUTCString() + (age ? ' (' + age + 'h old)' : '') + '. ' + freshness + status;
};

const useElements = next => {
  const wasDemo = elements.demo;
  const changed = next && (wasDemo || !sameOrbit(next, elements));
  if (next) elements = next;
  if (changed) showLocation();
  if (elements.demo !== wasDemo) $('#live').click();
  else update(true);
};

const refresh = async manual => {
  const button = $('#refresh');
  if (localOnly || button.disabled) return;
  const { remaining } = refreshStatus();
  if (manual && remaining) {
    describeSource('Already checked. Try again in ' + Math.ceil(remaining / 60000) + ' min. ');
    return;
  }
  button.disabled = $('#open-file').disabled = true;
  $('#source').textContent = 'Checking for newer orbital elements…';
  lastRefresh = Date.now();
  const next = await refreshElements(elements, manual);
  button.disabled = $('#open-file').disabled = false;
  fallback = !next;
  useElements(next);
  describeSource(manual && next ? 'Orbit checked. ' : '');
};

const openPicked = setupLocation(observer, (place, device) => {
  if (link) {
    link = null;
    setMinimum(localMinimum);
    history.replaceState(null, '', location.pathname + location.hash);
  }
  observer = { ...place, height: 0 };
  save('vasey-location', observer);
  showLocation();
  update(true);
  if (!$('#tracker').hidden) view.centerObserver();
  toast(device ? 'Location set · ' + observer.name : 'Observer location updated');
}, () => {
  location.hash = 'tracker';
  view.beginPick(openPicked);
});

for (const button of document.querySelectorAll('[data-open]')) {
  button.onclick = () => {
    view.endPick();
    $('#' + button.dataset.open).showModal();
    if (button.dataset.open === 'position-info') update(true);
    if (button.dataset.open === 'about' && !$('#refresh').disabled) describeSource();
  };
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { top, left, bottom, right } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}

$('#position-passes').onclick = () => {
  $('#position-info').close();
  location.hash = 'passes';
};

const changeSetting = (name, value) => {
  settings[name] = typeof settings[name] === 'number' ? Number(value) : value;
  if (name === 'minimum') {
    localMinimum = settings.minimum;
    if (link) {
      const url = new URL(location.href);
      url.searchParams.set('min', localMinimum);
      history.replaceState(null, '', url);
    }
  }
  save('vasey-settings', { ...settings, minimum: localMinimum });
  if (name === 'view') {
    view.setMode(value);
    $('[data-setting="view"]').value = value;
  }
  if (['timeFormat', 'minimum', 'timeZone'].includes(name)) {
    for (const select of document.querySelectorAll('[data-setting="' + name + '"]')) select.value = value;
    if (name === 'minimum') showLocation();
    else schedule.reformat();
  }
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
document.addEventListener('focusin', event => {
  if (!layers.hidden && !layers.contains(event.target) && event.target !== toggle) setLayersOpen(false);
});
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
$('#refresh').hidden = localOnly;
if (localOnly) {
  $('#get-record').href = GP_URL;
  $('#offline-help').hidden = false;
}
$('#about-done').onclick = () => $('#about').close();
$('#open-file').onclick = () => $('#orbit-file').click();
$('#orbit-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || $('#refresh').disabled) return;
  $('#refresh').disabled = $('#open-file').disabled = true;
  try {
    if (file.size > MAX_FILE_SIZE) throw new Error('File too large');
    const next = importElements(await file.text(), elements);
    lastRefresh = next.checked;
    fallback = false;
    useElements(next);
    describeSource(next.persisted ? 'Saved. ' : 'Loaded for this visit. ');
  } catch {
    describeSource('Could not import. Use one ISS record at least as recent as the current orbit and less than seven days old. ');
  } finally {
    $('#refresh').disabled = $('#open-file').disabled = false;
  }
};
$('#about').addEventListener('beforetoggle', event => {
  if (event.newState === 'open' && !$('#refresh').disabled) describeSource();
});
describeSource();
update(true);
if (!elements.fresh) refresh(false);
setInterval(() => {
  if (!document.hidden) {
    update();
    if (Date.now() - lastRefresh >= REFRESH_INTERVAL) refresh(false);
  }
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    update(true);
    if (Date.now() - lastRefresh >= REFRESH_INTERVAL) refresh(false);
  }
});
window.addEventListener('storage', event => {
  if (event.key !== 'iss-orbit-v2') return;
  const newer = initialElements();
  if (newer.fresh && newer.epoch >= elements.epoch) {
    lastRefresh = newer.checked;
    fallback = false;
    useElements(newer);
    describeSource();
  }
});
window.addEventListener('online', () => { if (fallback) refresh(false); });

if (import.meta.env.PROD) $('#licenses').hidden = false;
if (import.meta.env.PROD && !localOnly && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => toast('Offline caching unavailable'));
}
if (!localOnly && import.meta.env.VITE_VERCEL_ENV === 'production' && navigator.onLine) {
  const url = analyticsPage(location);
  if (url) inject({ beforeSend: event => ({ ...event, url }) });
}
