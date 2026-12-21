import { formatTime, zoneLabel } from './format.js';
import { skyPosition } from './orbit.js';
import { findSharedPass } from './share.js';
import { drawSky, skyPoint, skyRoute } from './sky-chart.js';
import { direction, viewingCaution } from './viewing.js';
import { createWakeLock } from './wake-lock.js';

const $ = id => document.getElementById(id);

export const watchTime = (window, now) => {
  const { start, end } = window;
  const state = now < start ? 'waiting' : now < end ? 'live' : 'ended';
  const time = state === 'waiting' ? start : state === 'ended' ? end : now;
  const seconds = Math.ceil((state === 'waiting' ? start - now : end - time) / 1000);
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return { state, clock, time, fraction: (time - start) / (end - start) };
};

// A forecast refresh can move the visibility boundary. Only follow a
// window of the same pass that still overlaps the selected one.
export const matchWindow = (list, pass, window) => {
  const updated = findSharedPass(list, pass.start);
  const segment = updated?.visibleSegments.find(s => s.start < window.end && s.end > window.start);
  return segment && { pass: updated, window: segment };
};

const hints = {
  off: 'Keep awake lasts up to 15 minutes.',
  pending: 'Turning on Keep awake…',
  on: 'Screen stays on for up to 15 minutes or until the pass fades.',
  timeout: '15 minutes elapsed. Keep awake is off.',
  released: 'Your device turned off Keep awake.',
  denied: 'Screen lock unavailable. Your display may turn off.'
};

export const createWatch = (settings, skyAt) => {
  const dialog = $('watch'), canvas = $('watch-dome'), marker = $('watch-marker');
  const red = $('watch-red'), awake = $('watch-awake'), hint = $('watch-hint');
  const indicator = dialog.querySelector('.watch-track span');
  const supported = Boolean(navigator.wakeLock?.request);
  const wake = createWakeLock(navigator.wakeLock, state => {
    awake.setAttribute('aria-pressed', String(state === 'on'));
    awake.setAttribute('aria-busy', String(state === 'pending'));
    hint.textContent = hints[state];
  });
  let target, route, place, zone, satrec, cursor, plotted, phase;
  const setRed = value => {
    dialog.classList.toggle('red', value);
    red.setAttribute('aria-pressed', String(value));
  };
  red.onclick = () => setRed(!dialog.classList.contains('red'));
  awake.onclick = wake.toggle;
  dialog.addEventListener('close', () => {
    wake.release();
    setRed(false);
    target = null;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) wake.release();
  });
  window.addEventListener('pagehide', () => wake.release());

  const redraw = () => {
    if (!target || !dialog.open || !cursor) return;
    plotted = cursor;
    drawSky(canvas, target.pass, route, skyAt(place, cursor), settings.minimum, canvas.clientWidth >= 255);
  };
  new ResizeObserver(redraw).observe(canvas);

  const finish = reason => {
    phase = 'ended';
    wake.release();
    awake.hidden = true;
    hint.textContent = reason;
    dialog.dataset.phase = phase;
    $('watch-state').textContent = 'Window ended';
  };

  const tick = now => {
    if (!dialog.open || !target || phase === 'ended') return;
    const { state, clock, time, fraction } = watchTime(target.window, now);
    if (state !== phase) {
      if (state === 'ended') finish('Return to Sky view to choose another pass.');
      else {
        phase = state;
        dialog.dataset.phase = phase;
        const prefix = target.caution ? target.caution.label + ' · ' : '';
        $('watch-state').textContent = phase === 'live' ? (prefix || 'Visible now · ') + 'Fades in' : prefix + 'Appears in';
      }
    }
    $('watch-clock').textContent = clock;
    if (cursor && +time === +cursor) return;
    cursor = time;
    const point = state === 'waiting' ? target.window.from : state === 'ended' ? target.window.to :
      skyPosition(satrec, place, cursor);
    if (!point) return dialog.close();
    const pos = skyPoint(point);
    marker.style.left = pos.x / 5.6 + '%';
    marker.style.top = pos.y / 5.6 + '%';
    $('watch-direction').textContent = direction(point);
    indicator.style.width = fraction * 100 + '%';
    if (!plotted || Math.abs(cursor - plotted) >= 10000 || state === 'ended') redraw();
  };

  const setTarget = (next, observer, elements, now) => {
    const caution = viewingCaution(next.window);
    if (!target || target.caution !== caution) phase = null;
    target = { ...next, caution };
    place = observer;
    satrec = elements.satrec;
    route = skyRoute(target.pass.samples);
    const { start, end, from, to } = target.window;
    const days = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: zone });
    const startZone = zoneLabel(zone, start), endZone = zoneLabel(zone, end);
    const zones = startZone === endZone ? startZone : startZone + ' → ' + endZone;
    const date = days.formatRange ? days.formatRange(start, end) : days.format(start);
    $('watch-date').textContent = date + ' · ' + zones;
    $('watch-place').textContent = place.name;
    $('watch-start').textContent = formatTime(start, settings.timeFormat, zone);
    $('watch-end').textContent = formatTime(end, settings.timeFormat, zone);
    canvas.setAttribute('aria-label', `Visible path over ${place.name} from ${direction(from)} to ${direction(to)}.`);
    cursor = plotted = null;
    tick(now);
  };

  return {
    tick, redraw,
    open: (pass, guide, observer, elements, timeZone) => {
      const now = new Date();
      if (!guide.visible || elements.demo || now >= guide.end) return;
      zone = timeZone;
      awake.hidden = !supported;
      hint.textContent = supported ? hints.off : 'Dim your screen for comfortable viewing.';
      dialog.showModal();
      setTarget({ pass, window: guide }, observer, elements, now);
    },
    refresh: (list, observer, elements, now) => {
      if (!dialog.open || !target || phase === 'ended') return;
      if (observer !== place || elements.demo) return dialog.close();
      if (now >= target.window.end) return tick(now);
      const next = matchWindow(list, target.pass, target.window);
      if (next) setTarget(next, observer, elements, now);
      else {
        finish('The updated orbit no longer predicts this viewing window.');
        dialog.dataset.phase = 'changed';
        $('watch-state').textContent = 'Forecast changed';
        $('watch-direction').textContent = 'Check Sky view for the next pass';
        target = null;
      }
    },
    close: () => dialog.close()
  };
};
