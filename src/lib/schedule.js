import { createElement, CalendarPlus, ChevronDown, Share2, Telescope } from 'lucide';
import { azimuthToCompass, displayZone, formatDateTime, formatDuration, formatPeak, formatTime, validZone, zoneLabel } from './format.js';
import { createForecastRunner } from './forecast-runner.js';
import { skyPosition } from './orbit.js';
import { direction, guideSteps, nextWindow, topPicks, viewingGuide, viewingReason } from './viewing.js';
import { sharePass, findSharedPass } from './share.js';
import { downloadPass } from './calendar.js';
import { createConditions } from './conditions.js';
import { createSky } from './sky.js';

const $ = selector => document.querySelector(selector);
const buttonSelectors = ['[data-sky]', '[data-download]', '[data-share]'];
const pad = n => String(n).padStart(2, '0');

// Show the entire geometric flight on an elapsed-time axis. Highlight only
// the modeled viewing window, including any partial eclipse or twilight cut.
const profile = pass => {
  const x = time => (500 * (time - pass.start) / (pass.end - pass.start)).toFixed(2);
  const points = pass.samples.map(p => x(p.time) + ',' + (94 - p.elevation).toFixed(2)).join(' ');
  const visible = pass.visibleSegments.map(s =>
    `<rect x="${x(s.start)}" width="${x(s.end) - x(s.start)}" height="94" fill="#ff8b4833"/>`);
  return `<svg class="profile" viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 4H500M0 49H500M0 94H500" fill="none" stroke="#ffffff28" stroke-width="1" stroke-dasharray="4 4"/>
    ${visible.join('')}
    <polygon points="0,94 ${points} 500,94" fill="#70bfff24"/>
    <polyline points="${points}" fill="none" stroke="#94c9ff" stroke-width="2" vector-effect="non-scaling-stroke"/>
  </svg>`;
};

export const createSchedule = (settings, toast) => {
  const schedule = $('#schedule');
  const banner = $('#share-banner');
  const replay = $('#example-banner');
  const predict = createForecastRunner();
  let request = 0, loading = false, example = false;
  let passes = [], filter = 'all', pending = false;
  let place, zone, next, shared, demo, clock, elements, previousLink, nextStart;
  const time = date => formatTime(date, settings.timeFormat, zone);
  const dateTime = date => formatDateTime(date, settings.timeFormat, zone);
  const placeReplay = () => {
    replay.hidden = !demo || !$('#tracker').hidden;
    if (replay.hidden) return;
    if (example) $('#tracker').before(replay);
    else ($('#sky').hidden ? $('#passes') : $('#sky-empty')).append(replay);
  };
  const actions = {
    toast,
    download: pass => {
      const upcoming = pass.visibleSegments.filter(segment => segment.end > clock);
      downloadPass({ ...pass, visibleSegments: upcoming }, place, settings.reminder);
    },
    share: pass => sharePass(pass, place, settings.minimum, toast)
  };
  const conditions = createConditions(() => {
    render();
    sky.weather();
  }, toast);
  const sky = createSky(settings, actions, conditions);

  const renderPass = pass => {
    const details = document.createElement('details');
    details.id = 'pass-' + (+pass.start);
    const guide = viewingGuide(pass, clock);
    const label = guide.caution?.label || (guide.visible ? 'Visible' : guide.elapsed ? 'Ended' : 'Not visible');
    const path = azimuthToCompass(guide.from.azimuth) + ' → ' + azimuthToCompass(guide.to.azimuth);
    const visibility = guide.visible
      ? 'Visible ' + pass.visibleSegments.map(s => time(s.start) + ' – ' + time(s.end)).join(', ') +
        ' · Viewing score ' + pass.score + '/100'
      : viewingReason(pass, settings.minimum);
    details.innerHTML = `
      <summary>
        <strong>${dateTime(guide.start)}</strong>
        <span class="badge ${guide.caution ? 'caution' : guide.visible ? 'visible' : ''}">${label}</span>
        <span data-peak></span>
        <span data-duration></span>
        <span>${path}</span>
      </summary>
      <div class="pass-info">
        <div class="pass-path">${guideSteps(guide).map(([label, point]) => `
          <div><small>${label}</small><strong>${time(point.time)}</strong><span>${direction(point)}</span></div>
        `).join('')}</div>
        <p class="${guide.visible ? 'window' : ''}">${visibility}</p>
        ${guide.caution ? '<p>' + guide.caution.note + '</p>' : ''}
        <div class="graph">
          <div><small>90°</small><small>45°</small><small>0°</small></div>
          ${profile(pass)}
        </div>
        <p data-full-pass></p>
        <div class="row">
          <button class="primary" data-sky>Sky view</button>
          <button class="secondary" data-download>Add to calendar</button>
          <button class="secondary" data-share title="Share pass and observer coordinates">Share</button>
        </div>
      </div>`;
    details.querySelector('[data-peak]').textContent = formatPeak(guide.best.elevation);
    details.querySelector('[data-duration]').textContent = formatDuration((guide.end - guide.start) / 1000);
    details.querySelector('[data-full-pass]').textContent =
      'Full pass · ' + time(pass.start) + ' – ' + time(pass.end) + ' · ' + formatPeak(pass.maxElevation);
    const cloud = conditions.at(guide.best.time);
    if (cloud) {
      const subline = document.createElement('small');
      subline.className = 'cloud-percent';
      subline.textContent = cloud.cover + '% cloud cover';
      subline.title = 'MET Norway forecast for ' + dateTime(new Date(cloud.time));
      details.querySelector('strong').append(subline);
    }
    details.querySelector('summary').append(createElement(ChevronDown));
    const bind = (selector, icon, action) => {
      const button = details.querySelector(selector);
      button.prepend(createElement(icon));
      button.onclick = () => action(pass);
    };
    bind('[data-sky]', Telescope, sky.open);
    bind('[data-download]', CalendarPlus, actions.download);
    details.querySelector('[data-download]').hidden = Boolean(guide.elapsed);
    bind('[data-share]', Share2, actions.share);
    if (pass === shared) details.classList.add('shared');
    return details;
  };

  const render = (force = false) => {
    // The tracker only needs the next window. Build detail cards the first
    // time the pass list is shown, or when a deep link reveals a pass.
    pending = !force && $('#passes').hidden;
    if (pending || loading) return;
    conditions.setPlace(place, passes.length > 0, demo);
    let shown = passes;
    if (filter === 'visible') shown = passes.filter(pass => pass.visibleSegments.some(s => s.end > clock));
    if (filter === 'best') shown = topPicks(passes, clock);
    // A new orbit can move a pass by a few seconds. Preserve expanded
    // cards and the focused action across these updates as well as ticks.
    const match = item => {
      if (!item) return;
      const pass = findSharedPass(shown, new Date(Number(item.id.slice(5))));
      return pass && 'pass-' + (+pass.start);
    };
    const expanded = new Set([...schedule.querySelectorAll('details[open]')].map(match));
    const active = document.activeElement;
    const focus = match(active?.closest('details'));
    const selector = buttonSelectors.find(s => active?.matches(s)) || 'summary';
    schedule.replaceChildren(...shown.map(pass => {
      const card = renderPass(pass);
      card.open = expanded.has(card.id);
      return card;
    }));
    if (focus) {
      const card = document.getElementById(focus);
      const control = card.querySelector(selector);
      (control.hidden ? card.querySelector('summary') : control).focus({ preventScroll: true });
    }
    if (demo && !example) {
      schedule.textContent = 'Update the orbit in About for current passes.';
    } else if (!shown.length) {
      schedule.textContent = !passes.length ? 'No passes above this horizon in these 72 hours.' :
        'No visible passes match this viewing limit. Try a lower angle or choose All.';
    }
    const useDevice = settings.timeZone === 'device' || (settings.timeZone === 'observer' && !validZone(place.zone));
    const period = example ? 'Sample · 72 hours' : demo ? 'Orbit out of date' : 'Next 72 hours';
    $('#pass-zone').textContent = `${period} · ${useDevice ? 'Device time · ' : ''}${zone.replaceAll('_', ' ')}`;
    for (const button of document.querySelectorAll('[data-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    }
  };

  const reveal = pass => {
    filter = 'all';
    render(true);
    if (!pass) return;
    const card = document.getElementById('pass-' + (+pass.start));
    if (card) {
      card.open = true;
      requestAnimationFrame(() => {
        if ($('#passes').hidden) return;
        card.querySelector('summary').focus({ preventScroll: true });
        card.scrollIntoView({ block: 'center' });
      });
    }
  };

  const tick = now => {
    if (loading) return;
    const previous = clock;
    clock = now;
    const windows = passes[0]?.visibleSegments;
    const crossed = time => time > previous && time <= now;
    if (passes[0]?.end <= now || windows?.some(s => crossed(s.end) || (windows.length > 1 && crossed(s.start)))) {
      passes = passes.filter(pass => pass.end > now);
      render();
      sky.update(passes, place, elements, now);
    }
    sky.tick(now);
    conditions.tick(now);
    const active = passes.find(p => p.start <= now);
    const visibleNow = active?.visibleSegments.some(s => s.start <= now && s.end > now);
    const { pass, guide, recommended } = nextWindow(passes, now) || {};
    const start = guide?.start;
    if (next !== pass || nextStart !== start) {
      next = pass;
      nextStart = start;
      $('#next-pass').textContent = pass
        ? dateTime(start) + ' ' + zoneLabel(zone, start) + ' · ' + formatPeak(guide.best.elevation) : 'View schedule';
    }
    const point = active && skyPosition(elements.satrec, place, now);
    $('#station-status').textContent = demo ? 'Replay only · Orbit data is out of date' : point
      ? (visibleNow ? 'Visible now' : 'Above the horizon') + ' · ' + direction(point)
      : 'Currently below your horizon';
    $('#next-label').textContent = recommended ? 'Recommended pass' : guide?.caution
      ? guide.caution.label + ' pass' : guide?.visible ? 'Next visible pass' : 'Next pass';
    if (!pass) {
      $('#countdown').textContent = 'None in 72 hours';
    } else if (start <= now) {
      $('#countdown').textContent = visibleNow ? 'Visible now' : 'Above horizon';
    } else {
      const seconds = Math.ceil((start - now) / 1000);
      const duration = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      $('#countdown').innerHTML = duration.map((n, i) => pad(n) + '<small>' + 'hms'[i] + '</small>').join(' ');
    }
  };

  const apply = (orbit, observer, now, link, predictions) => {
    clock = now;
    elements = orbit;
    if (place !== observer || demo !== orbit.demo) schedule.replaceChildren();
    demo = elements.demo;
    placeReplay();
    document.body.classList.toggle('expired', demo && !example);
    document.body.classList.toggle('example', example);
    $('#pass-title').textContent = example ? 'Example passes' : 'Upcoming passes';
    $('#example-start').hidden = example;
    if (demo) {
      const date = new Date(orbit.epoch).toUTCString().slice(5, 16);
      replay.querySelector('p').textContent = example
        ? 'Example based on the orbit from ' + date + '. Update the orbit to plan a current sighting.'
        : 'The saved orbit is from ' + date + '. Load a recent ISS record for current predictions or explore a 72-hour example from that date.';
      link = null;
    }
    place = observer;
    zone = displayZone(settings, place);
    next = null;
    passes = predictions;
    shared = findSharedPass(passes, link?.passTime);
    $('#passes-location').textContent = place.name;
    const openedLink = link && previousLink !== link;
    previousLink = link;
    if (!link) banner.hidden = true;
    if (openedLink) {
      banner.hidden = false;
      banner.querySelector('span').textContent = shared ? 'Shared pass highlighted below.' :
        !link.passTime ? 'Showing predictions for the shared location.' :
          link.passTime <= now ? 'The shared pass has already occurred.' :
            'The shared pass no longer matches the latest predictions.';
    }
    conditions.setPlace(place, passes.length > 0, demo);
    sky.update(passes, place, elements, now, shared);
    tick(now);
    if (openedLink && shared) reveal(shared);
    else render();
    if (demo) {
      $('#next-label').textContent = 'Pass predictions';
      $('#countdown').textContent = 'Data out of date';
      $('#next-pass').textContent = example ? 'Browse example passes' : 'Update orbit or explore an example';
    }
  };

  const setLoading = value => {
    loading = value;
    $('#next').disabled = value;
    $('#example-start').disabled = value;
    for (const id of ['#schedule', '#sky']) $(id).setAttribute('aria-busy', String(value));
    schedule.inert = value;
    $('#sky .sky-layout').inert = value;
  };

  const calculate = (orbit, observer, now, link) => {
    const id = ++request;
    if (!orbit.demo) example = false;
    if (orbit.demo && !example) {
      setLoading(false);
      apply(orbit, observer, now, link, []);
      return;
    }
    // A stale orbit can illustrate a sighting at its epoch. Never advance
    // this example with the wall clock or export it as a current forecast.
    if (example) now = new Date(orbit.epoch);
    if (observer !== place || demo) {
      setLoading(true);
      $('#passes-location').textContent = observer.name;
      $('#station-status').textContent = 'Calculating passes…';
      $('#countdown').textContent = 'Calculating…';
      $('#next-pass').textContent = '';
      $('#next-label').textContent = 'Next pass';
      $('#pass-zone').textContent = '';
      banner.hidden = true;
      conditions.setPlace(observer, false);
      schedule.replaceChildren();
      sky.loading();
    }
    predict(orbit.satrec, observer, now, settings.minimum, list => {
      if (request !== id) return;
      setLoading(false);
      apply(orbit, observer, example ? now : new Date(), link, list);
    });
  };

  const reformat = () => {
    if (!loading && elements) apply(elements, place, example ? clock : new Date(), previousLink, passes);
  };

  $('#example-start').onclick = () => {
    if (!demo || example) return;
    example = true;
    calculate(elements, place, new Date(elements.epoch));
  };
  $('#next').onclick = () => {
    location.hash = 'passes';
    if (!demo) reveal(next);
  };
  banner.querySelector('button').onclick = () => { banner.hidden = true; };
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.onclick = () => {
      filter = button.dataset.filter;
      render();
    };
  }
  return {
    tick, calculate, reformat,
    route: () => {
      placeReplay();
      sky.route();
      if (pending && !$('#passes').hidden) render();
    }
  };
};
