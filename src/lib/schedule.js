import { createElement, CalendarPlus, ChevronDown, Share2 } from 'lucide';
import { formatAzimuth, formatDateTime, formatDuration, formatTime, azimuthToCompass } from './format.js';
import { computePasses } from './passes.js';
import { buildShareParams, findSharedPass } from './share.js';

const $ = selector => document.querySelector(selector);
const pad = number => String(number).padStart(2, '0');
const icsDate = date => date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
const escapeText = text => text.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]+/g, ' ');

export const createICS = (pass, name) => [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//VASEY/SPACE//ISS Observer//EN',
  'BEGIN:VEVENT',
  `UID:iss-${+pass.start}@iss-observer`,
  `DTSTAMP:${icsDate(new Date())}`,
  `DTSTART:${icsDate(pass.start)}`,
  `DTEND:${icsDate(pass.end)}`,
  `SUMMARY:ISS pass over ${escapeText(name)}`,
  `DESCRIPTION:Peak elevation ${Math.round(pass.maxElevation)}°. Look ${formatAzimuth(pass.startAz)} to start.`,
  'END:VEVENT',
  'END:VCALENDAR',
  ''
].join('\r\n');

const share = async (pass, place, toast) => {
  const params = buildShareParams(place, pass, place.name);
  const url = location.origin + location.pathname + '?' + params;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'ISS pass details', text: 'ISS pass over ' + place.name, url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Pass link copied');
  } catch {
    window.prompt('Copy this pass link', url);
  }
};

// Each sample is 20 seconds. Shade only the portions in darkness with
// the station in sunlight, using the same intervals as the countdown.
const profile = pass => {
  const last = Math.max(1, pass.elevations.length - 1);
  const x = i => i * 500 / last;
  const y = degrees => (94 - degrees).toFixed(2);
  const path = pass.elevations.map((e, i) => x(i) + ',' + y(e)).join(' ');
  const visible = pass.visibleSegments.map(segment => {
    const start = (segment.start - pass.start) / (pass.end - pass.start);
    const end = ((segment.end || pass.end) - pass.start) / (pass.end - pass.start);
    return `<rect x="${500 * start}" width="${500 * (end - start)}" height="94" fill="#ff8b4826"/>`;
  });
  return `<svg class="profile" viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 4H500M0 49H500M0 94H500" fill="none" stroke="#ffffff28" stroke-width="1" stroke-dasharray="4 4"/>
    ${visible.join('')}
    <polygon points="0,94 ${path} 500,94" fill="#70bfff24"/>
    <polyline points="${path}" fill="none" stroke="#94c9ff" stroke-width="2" vector-effect="non-scaling-stroke"/>
  </svg>`;
};

const download = (pass, place) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([createICS(pass, place.name)], { type: 'text/calendar' }));
  link.download = 'iss-pass-' + pass.start.toISOString().slice(0, 10) + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

export const createSchedule = (settings, toast) => {
  const schedule = $('#schedule');
  const banner = $('#share-banner');
  let passes = [], filter = 'all';
  let place, next, shared, demo, clock;
  const time = date => formatTime(date, settings.timeFormat);
  const dateTime = date => formatDateTime(date, settings.timeFormat);
  const upcoming = () => passes.filter(pass => pass.end > clock);

  const renderPass = pass => {
    const details = document.createElement('details');
    details.id = 'pass-' + (+pass.start);
    const path = azimuthToCompass(pass.startAz) + ' → ' + azimuthToCompass(pass.endAz);
    const points = [
      ['Rise', pass.start, pass.startAz], ['Peak', pass.peakTime, pass.peakAz], ['Set', pass.end, pass.endAz]
    ];
    const visibility = pass.visible
      ? 'Visible ' + pass.visibleSegments.map(s => time(s.start) + ' – ' + time(s.end || pass.end)).join(', ') +
        ' · ' + Math.round(pass.visibleElevation) + '° visible peak'
      : 'Not visible in daylight or while the station is in shadow.';
    details.innerHTML = `
      <summary>
        <strong>${dateTime(pass.start)}</strong>
        <span class="badge ${pass.visible ? 'visible' : ''}">${pass.visible ? 'Visible' : 'Not visible'}</span>
        <span>${Math.round(pass.maxElevation)}° peak</span>
        <span>${formatDuration(pass.duration)}</span>
        <span>${path}</span>
      </summary>
      <div class="pass-info">
        <div class="pass-path">${points.map(([label, date, angle]) => `
          <div><small>${label}</small><strong>${time(date)}</strong><span>${formatAzimuth(angle)}</span></div>
        `).join('')}</div>
        <div class="graph">
          <div><small>90°</small><small>45°</small><small>0°</small></div>
          ${profile(pass)}
        </div>
        <p class="${pass.visible ? 'window' : ''}">${visibility}</p>
        ${pass.visible ? '<p>' + pass.brightness + ' · Viewing score ' + pass.score + '/100</p>' : ''}
        <div class="row">
          <button class="secondary" data-download>Add to calendar</button>
          <button class="secondary" data-share>Share</button>
        </div>
      </div>`;
    details.querySelector('summary').append(createElement(ChevronDown));
    const calendar = details.querySelector('[data-download]');
    const send = details.querySelector('[data-share]');
    calendar.prepend(createElement(CalendarPlus));
    send.prepend(createElement(Share2));
    calendar.onclick = () => download(pass, place);
    send.onclick = () => share(pass, place, toast);
    if (pass === shared) details.classList.add('shared');
    return details;
  };

  const render = () => {
    let shown = upcoming();
    if (filter !== 'all') shown = shown.filter(pass => pass.visible);
    if (filter === 'best') shown = shown.sort((a, b) => b.score - a.score).slice(0, 3);
    schedule.replaceChildren(...shown.map(renderPass));
    if (demo) {
      schedule.textContent = 'Refresh orbit data in About for current passes.';
    } else if (!shown.length) {
      schedule.textContent = 'No matching passes in the next 72 hours. Try another location or check back later.';
    }
    $('#pass-zone').textContent = `Next 72 hours · Times in ${Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ')}`;
    for (const button of document.querySelectorAll('[data-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    }
  };

  const reveal = pass => {
    filter = 'all';
    render();
    if (!pass) return;
    const card = document.getElementById('pass-' + (+pass.start));
    if (card) {
      card.open = true;
      requestAnimationFrame(() => {
        card.querySelector('summary').focus({ preventScroll: true });
        card.scrollIntoView({ block: 'center' });
      });
    }
  };

  const tick = now => {
    clock = now;
    const list = upcoming();
    if (passes.length !== list.length) {
      passes = list;
      render();
    }
    const active = list.find(p => p.start <= now);
    const visibleNow = active?.visibleSegments.some(seg => seg.start <= now && (!seg.end || seg.end > now));
    const best = list.find(p => p.visible && p.visibleSegments.some(seg => !seg.end || seg.end > now));
    const pass = best || list[0];
    const start = best ? best.visibleSegments.find(seg => !seg.end || seg.end > now).start : pass?.start;
    if (next !== pass) {
      next = pass;
      if (pass) {
        const peak = Math.round(best ? pass.visibleElevation : pass.maxElevation);
        $('#next-pass').textContent = dateTime(start) + ' · ' + peak + '° peak';
      } else {
        $('#next-pass').textContent = 'View schedule';
      }
    }
    $('#station-status').textContent = demo ? 'Replay only · Orbit data is out of date' : active
      ? visibleNow ? 'Visible now' : 'Above the horizon, out of view'
      : 'Currently below your horizon';
    $('#next-label').textContent = best ? 'Next visible pass' : 'Next pass';
    if (!pass) {
      $('#countdown').textContent = 'None in 72 hours';
    } else if (start <= now) {
      $('#countdown').textContent = visibleNow ? 'Visible now' : 'Overhead now';
    } else {
      const seconds = Math.ceil((start - now) / 1000);
      const duration = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      $('#countdown').innerHTML = duration.map((n, i) => pad(n) + '<small>' + 'hms'[i] + '</small>').join(' ');
    }
  };

  const calculate = (elements, observer, now, link) => {
    clock = now;
    demo = elements.demo;
    place = observer;
    next = null;
    passes = demo ? [] : computePasses(elements.satrec, place, now);
    shared = findSharedPass(passes, link?.passTime);
    $('#passes-location').textContent = place.name;
    banner.hidden = !link;
    if (link) {
      banner.querySelector('span').textContent = shared ? 'Shared pass highlighted below.' :
        !link.passTime ? 'Showing predictions for the shared location.' :
          link.passTime <= now ? 'The shared pass has already occurred.' :
            'The shared pass no longer matches the latest predictions.';
    }
    tick(now);
    if (shared) reveal(shared);
    else render();
    if (demo) {
      $('#next-label').textContent = 'Pass predictions';
      $('#countdown').textContent = 'Data out of date';
      $('#next-pass').textContent = 'Check orbit data';
    }
  };

  $('#next').onclick = () => {
    if (demo) return $('#about').showModal();
    location.hash = 'passes';
    reveal(next);
  };
  banner.querySelector('button').onclick = () => { banner.hidden = true; };
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.onclick = () => {
      filter = button.dataset.filter;
      render();
    };
  }
  return { tick, calculate };
};
