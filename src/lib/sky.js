import { displayZone, formatDateTime, formatDuration, formatPeak, formatTime, zoneLabel } from './format.js';
import { skyPosition } from './orbit.js';
import { visibleAt } from './passes.js';
import { direction, guideSteps, nextWindow, viewingGuide, viewingReason } from './viewing.js';
import { findSharedPass } from './share.js';
import { drawSky, skyPoint, skyRoute, timeOnPath } from './sky-chart.js';
import { clamp } from './projection.js';
import { createWatch } from './watch.js';

const $ = id => document.getElementById(id);
const SPEED = 30;
const condition = guide => guide.caution?.label || (guide.visible ? 'Visible' : guide.elapsed ? 'Ended' : 'Out of view');

export const createSky = (settings, actions, conditions) => {
  const page = $('sky'), canvas = $('sky-dome'), marker = $('sky-marker');
  const select = $('sky-select'), progress = $('sky-progress'), play = $('sky-play');
  const follow = $('sky-follow'), labels = $('sky-labels');
  let passes = [], place, orbit, zone, pass, guide, route, now, cursor;
  let frame, following, preview, references, loading, lastSky, example;
  const watch = createWatch(settings, (observer, time) => references?.(observer, time));
  const clock = time => formatTime(time, settings.timeFormat, zone);
  const date = time => formatDateTime(time, settings.timeFormat, zone);
  const active = () => !example && pass && now >= pass.start && now < pass.end;

  const chart = () => {
    if (page.hidden || !pass || !cursor || $('watch').open) return;
    lastSky = cursor;
    const sky = references?.(place, cursor);
    $('moon').hidden = !sky;
    if (sky) {
      $('moon').querySelector('span').textContent = sky.moon.elevation < 0 ? 'Moon below horizon' :
        'Moon ' + Math.round(sky.moon.phase * 100) + '% lit';
    }
    drawSky(canvas, pass, route, sky, settings.minimum, labels.getAttribute('aria-pressed') === 'true');
    if (!loading) {
      loading = import('./sky-data.js').then(module => {
        references = module.referenceSky;
        redraw();
      }).catch(() => {
        labels.hidden = true;
        actions.toast('Star catalog unavailable. The ISS path still works.');
      });
    }
  };

  const redraw = () => {
    chart();
    watch.redraw();
  };

  const locate = ms => {
    cursor = new Date(clamp(+ms, +pass.start, +pass.end));
    const point = skyPosition(orbit.satrec, place, cursor);
    if (!point) return;
    const p = skyPoint(point);
    const visible = visibleAt(point, settings.minimum);
    marker.style.left = p.x / 5.6 + '%';
    marker.style.top = p.y / 5.6 + '%';
    marker.classList.toggle('lit', visible);
    progress.value = cursor >= pass.end ? progress.max : Math.round((cursor - pass.start) / 1000);
    const where = direction(point);
    const label = clock(cursor);
    $('sky-time').textContent = label + (following ? ' · Live' : frame ? ' · 30×' : '');
    $('sky-direction').textContent = where;
    $('sky-direction').classList.toggle('lit', visible);
    progress.setAttribute('aria-valuetext', `${label}, ${where}, ${visible ? 'visible' : 'out of view'}`);
    follow.setAttribute('aria-pressed', String(following));
    if (!lastSky || Math.abs(cursor - lastSky) >= 10000) chart();
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    play.classList.remove('playing');
    play.title = 'Play pass at 30×';
    play.setAttribute('aria-label', play.title);
  };

  const seek = time => {
    stop();
    preview = true;
    following = false;
    locate(time);
  };

  const timeAt = event => {
    if (!pass) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = 560 / rect.width;
    const point = { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
    return timeOnPath(route, point, (event.pointerType === 'mouse' ? 12 : 22) * scale);
  };
  canvas.onpointermove = event => {
    if (event.pointerType === 'mouse') canvas.style.cursor = timeAt(event) === null ? '' : 'pointer';
  };
  canvas.onclick = event => {
    const time = timeAt(event);
    if (time !== null) seek(time);
  };

  new ResizeObserver(() => chart()).observe(canvas);
  document.fonts?.addEventListener('loadingdone', redraw);
  $('watch').addEventListener('close', chart);

  const weather = () => {
    if (!guide || page.hidden) return;
    const cloud = conditions.at(guide.best.time);
    $('sky-clouds').querySelector('span').textContent = cloud ? cloud.cover + '% cloud · MET Norway' : 'Check clouds';
    $('sky-clouds').title = cloud ? 'Rounded forecast for ' + date(new Date(cloud.time)) : 'Cloud cover forecast';
    const advice = guide.caution?.note || 'Look for a bright, steady point of light moving across the sky.';
    $('sky-note').textContent = !guide.visible ? viewingReason(pass, settings.minimum) :
      (cloud?.cover >= 80 ? 'Heavy cloud may block the view. ' : '') + advice;
  };

  const choose = selected => {
    stop();
    pass = selected;
    if (!pass || page.hidden) return;
    route = skyRoute(pass.samples);
    canvas.style.cursor = '';
    guide = viewingGuide(pass, now);
    $('watch-open').hidden = example || !guide.visible;
    const index = passes.indexOf(pass);
    select.selectedIndex = index;
    $('sky-prev').disabled = index === 0;
    $('sky-next').disabled = index === passes.length - 1;
    $('sky-date').textContent = date(guide.start) + ' ' + zoneLabel(zone, guide.start);
    $('sky-condition').classList.toggle('visible', guide.visible && !guide.caution);
    $('sky-condition').classList.toggle('caution', Boolean(guide.caution));
    $('sky-condition').textContent = condition(guide);
    $('sky-calendar').hidden = Boolean(guide.elapsed);
    $('sky-duration').textContent = formatDuration((guide.end - guide.start) / 1000)
      + (guide.visible ? ' of visibility' : ' above horizon') + ' · ' + formatPeak(guide.best.elevation);
    weather();
    const cues = guideSteps(guide).map(([label, point]) => {
      const button = document.createElement('button');
      button.innerHTML = `<span>${label}</span><strong>${clock(point.time)}</strong><span>${direction(point)}</span>`;
      button.onclick = () => seek(point.time);
      return button;
    });
    $('sky-cues').replaceChildren(...cues);
    canvas.setAttribute('aria-label', `ISS path over ${place.name}. From ${direction(guide.from)}, highest at ${direction(guide.best)}, to ${direction(guide.to)}.`);
    const size = pass.end - pass.start;
    const percent = t => (t - pass.start) / size * 100 + '%';
    const segments = pass.visibleSegments.map(s => {
      const a = percent(s.start), b = percent(s.end);
      return `#3b4659 ${a}, #ff8b48 ${a} ${b}, #3b4659 ${b}`;
    });
    progress.style.setProperty('--track', segments.length ? `linear-gradient(90deg, ${segments.join(',')})` : '#3b4659');
    progress.max = Math.ceil(size / 1000);
    preview = false;
    following = active();
    follow.hidden = !following;
    lastSky = null;
    locate(following ? now : guide.best.time);
  };

  const tick = time => {
    now = time;
    watch.tick(time);
    if (page.hidden || !pass) return;
    follow.hidden = !active();
    if (active() && !preview) {
      following = true;
      locate(now);
    }
  };

  const update = (list, observer, elements, time, shared) => {
    const same = place === observer;
    const previous = same && pass && findSharedPass(list, pass.start);
    const resume = previous && !page.hidden && preview && cursor;
    const playing = Boolean(frame);
    const cueIndex = [...$('sky-cues').children].indexOf(document.activeElement);
    const target = previous || shared || nextWindow(list, time)?.pass;
    passes = list;
    now = time;
    place = observer;
    orbit = elements;
    example = elements.demo;
    zone = displayZone(settings, place);
    watch.refresh(list, place, elements, now);
    $('sky-place').textContent = place.name;
    $('sky-empty').hidden = Boolean(target);
    page.querySelector('.sky-layout').hidden = !target;
    $('sky-empty').querySelector('p').textContent = example
      ? document.body.classList.contains('example') ? 'No pass above this horizon in the example.' :
        'Update the orbit for current predictions or explore the saved example.'
      : 'The ISS does not cross your horizon in the next 72 hours.';
    select.replaceChildren(...list.map((p, i) => {
      const g = viewingGuide(p, now);
      return new Option(date(g.start) + ' · ' + condition(g), i);
    }));
    choose(target);
    if (resume) {
      seek(resume);
      if (playing && cursor < pass.end) play.click();
    }
    if (previous && cueIndex >= 0) $('sky-cues').children[cueIndex]?.focus({ preventScroll: true });
  };

  play.onclick = () => {
    if (frame) return seek(cursor);
    const from = preview && cursor < pass.end ? +cursor : +pass.start;
    const origin = performance.now();
    following = false;
    preview = true;
    play.classList.add('playing');
    play.title = 'Pause pass';
    play.setAttribute('aria-label', play.title);
    const step = timestamp => {
      const time = from + Math.max(0, timestamp - origin) * SPEED;
      if (time >= pass.end) return seek(pass.end);
      locate(time);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  progress.oninput = () => seek(+pass.start + Number(progress.value) * 1000);
  follow.onclick = () => {
    stop();
    preview = false;
    tick(new Date());
  };
  labels.onclick = () => {
    labels.setAttribute('aria-pressed', String(labels.getAttribute('aria-pressed') !== 'true'));
    chart();
  };
  $('sky-next').onclick = () => choose(passes[select.selectedIndex + 1]);
  $('sky-prev').onclick = () => choose(passes[select.selectedIndex - 1]);
  select.onchange = () => choose(passes[select.selectedIndex]);
  $('sky-calendar').onclick = () => actions.download(pass);
  $('sky-share').onclick = () => actions.share(pass);
  $('watch-open').onclick = () => {
    if (frame) seek(cursor);
    watch.open(pass, guide, place, orbit, zone);
  };
  return {
    update, tick, weather,
    loading: () => {
      stop();
      watch.close();
      pass = null;
      $('sky-empty').hidden = false;
      $('sky-empty').querySelector('p').textContent = 'Calculating passes…';
      page.querySelector('.sky-layout').hidden = true;
    },
    open: selected => {
      choose(selected);
      location.hash = 'sky';
    },
    route: () => {
      if (page.hidden) {
        watch.close();
        stop();
      } else choose(pass);
    }
  };
};
