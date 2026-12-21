import { feature, mesh } from 'topojson-client';
import countries from 'world-atlas/countries-110m.json';
import cities from '../assets/cities.json';
import { computeGroundTrack, getSunSubPoint } from './orbit.js';
import { clamp, globeProjection, mapProjection, wrap } from './projection.js';
import { loadEarth, paintEarth, paintStars } from './earth.js';

const borders = mesh(countries, countries.objects.countries).coordinates
  .map(line => line.map(([lon, lat]) => ({ lat, lon })));
const $ = selector => document.querySelector(selector);
const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);

// If decoding large images fails (e.g. on a memory-constrained phone),
// rasterize the bundled vector geography into the same coordinate frame.
const simpleEarth = () => {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 1024;
  canvas.height = width / 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#183964';
  ctx.fillRect(0, 0, width, width / 2);
  ctx.fillStyle = '#6d8e99';
  for (const country of feature(countries, countries.objects.countries).features) {
    const { type, coordinates } = country.geometry;
    for (const polygon of type === 'Polygon' ? [coordinates] : coordinates) {
      ctx.beginPath();
      for (const ring of polygon) {
        for (const [i, [lon, lat]] of ring.entries()) {
          const x = (lon + 180) * width / 360;
          const y = (90 - lat) * width / 360;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.fill('evenodd');
    }
  }
  const day = ctx.getImageData(0, 0, width, width / 2).data;
  for (let i = 3; i < day.length; i += 4) day[i] = 0;
  return { width, day, lights: new Uint8Array(day.length / 4) };
};

const drawLine = (ctx, points, project, frame, elevated) => {
  const { globe, radius } = frame;
  let prev;
  for (const point of points) {
    const p = project(point, elevated ? point.altitude : 0);
    if (p.visible && prev?.visible) {
      if (!globe && Math.abs(prev.x - p.x) > radius) {
        // Draw right to both edges of the wrapped map.
        const offset = prev.x < p.x ? radius * 2 : -radius * 2;
        ctx.lineTo(p.x - offset, p.y);
        ctx.moveTo(prev.x + offset, prev.y);
      }
      ctx.lineTo(p.x, p.y);
    } else {
      ctx.moveTo(p.x, p.y);
    }
    prev = p;
  }
};

const drawGeography = (ctx, project, frame, zoom) => {
  ctx.beginPath();
  for (const line of borders) drawLine(ctx, line, project, frame, false);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(206,224,242,0.5)';
  ctx.stroke();
  const placed = [];
  ctx.font = '500 12px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.shadowBlur = 4;
  ctx.shadowColor = '#03060a';
  ctx.strokeStyle = '#091321bb';
  ctx.lineWidth = 3;
  for (const [name, , lat, lon] of cities.slice(0, Math.round(zoom ** 3 * 28))) {
    const { x, y, visible } = project({ lat, lon });
    if (!visible || x < 0 || y < 0 || x > frame.width || y > frame.height) continue;
    if (placed.some(p => Math.abs(p.x - x) < 110 && Math.abs(p.y - y) < 28)) continue;
    placed.push({ x, y });
    ctx.strokeText(name, x + 6, y + 4);
    ctx.fillText(name, x + 6, y + 4);
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.shadowBlur = 0;
};

export const createView = (initialView, onError) => {
  const viewport = $('#viewport');
  const earth = $('#earth');
  const overlay = $('#tracks');
  const camera = { lat: 0, lon: 0 };
  const zoom = { globe: 1, map: 1 };
  const preferences = {
    globe: { clouds: true, sun: false, path: true, geography: false },
    map: { clouds: false, sun: true, path: true, geography: true }
  };
  let layers;
  const pointers = new Map();
  let mode = initialView;
  let follow = true;
  let position, observer, time, orbit, frame, texture;
  let past, future, trackTime, lastLight;
  let dirty = true;
  let pending, animation, settle;
  const resize = () => {
    paintStars($('#stars'));
    requestDraw(true);
  };

  const draw = preview => {
    if (!position) return;
    const globe = mode === 'globe';
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const cx = width * (globe && width > 600 ? 0.47 : 0.5);
    const cy = height * 0.5;
    const radius = globe
      ? Math.min(width * 0.39, height * 0.411) * zoom.globe
      : Math.max(width / 2, height) * zoom.map;

    if (!globe) {
      const maxLatitude = Math.max(0, 90 * (1 - height / radius));
      camera.lat = clamp(camera.lat, -maxLatitude, maxLatitude);
    }
    frame = { width, height, globe, radius, cx, cy };
    const project = globe
      ? globeProjection(camera, radius, cx, cy)
      : mapProjection(camera, radius * 2, cx, cy);
    const ctx = overlay.getContext('2d');
    const ratio = Math.min(devicePixelRatio, 2);
    overlay.width = Math.round(width * ratio);
    overlay.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (dirty && texture) {
      paintEarth(earth, texture, frame, camera, layers, getSunSubPoint(time), preview);
      lastLight = time;
      dirty = false;
      const halo = $('#halo');
      halo.style.cssText = `left:${cx}px;top:${cy}px;width:${2 * radius}px;height:${2 * radius}px`;
      halo.hidden = !globe;
      viewport.classList.add('ready');
    }
    if (layers.geography && !preview) drawGeography(ctx, project, frame, zoom[mode]);

    if (layers.path) {
      if (!trackTime || Math.abs(time - trackTime) >= 15000) {
        // Sample backwards and forwards from the same instant. Join the
        // freshest on-screen position even between track recalculations.
        trackTime = time;
        past = computeGroundTrack(orbit, new Date(+time - 47 * 60000), 47, 15);
        future = computeGroundTrack(orbit, time, 47, 15);
      }
      ctx.shadowBlur = 6;
      ctx.shadowColor = '#ff7119';
      ctx.strokeStyle = '#ff893e';
      ctx.lineWidth = 2.35;
      ctx.beginPath();
      drawLine(ctx, [...past.slice(0, -1), position], project, frame, globe);
      ctx.stroke();
      ctx.shadowBlur = 3;
      ctx.shadowColor = '#02050c';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.9;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      drawLine(ctx, [position, ...future.slice(1)], project, frame, globe);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const pin = (element, point) => {
      element.hidden = !point.visible;
      if (!point.visible) return;
      element.style.left = point.x + 'px';
      element.style.top = point.y + 'px';
    };
    pin($('#station'), project(position, globe ? position.altitude : 0));
    pin($('#observer'), project(observer));
  };

  const requestDraw = (invalidate = false, preview = false) => {
    dirty ||= invalidate;
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => draw(preview));
  };

  const setFollow = value => {
    follow = value;
    $('#center-iss').setAttribute('aria-pressed', String(value));
  };

  const focus = (target, animate = true) => {
    cancelAnimationFrame(animation);
    const start = { ...camera };
    const delta = wrap(target.lon - start.lon);
    const then = performance.now();
    const duration = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 440 : 0;
    const move = () => {
      const t = duration ? clamp((performance.now() - then) / duration, 0, 1) : 1;
      const p = t * t * (3 - 2 * t);
      camera.lon = wrap(start.lon + p * delta);
      camera.lat = start.lat + p * (target.lat - start.lat);
      requestDraw(true, t < 1);
      if (t < 1) animation = requestAnimationFrame(move);
    };
    move();
  };

  const frameStation = (animate, center = false) => {
    // Keep enough context to see the next stretch of orbit.
    if (mode === 'map') {
      if (center) zoom.map = Math.max(2.5, zoom.map);
      focus({ lat: center || zoom.map > 1 ? position.lat : 0, lon: position.lon }, animate);
    } else if (center || zoom.globe > 1) {
      focus(position, animate);
    } else {
      // Look slightly across the plane so the height of the orbit is apparent.
      const offset = 23 * Math.tanh(position.lat / 12);
      focus({ lat: position.lat - offset, lon: position.lon + 12 }, animate);
    }
    setFollow(true);
  };

  const setMode = view => {
    mode = view;
    $('#workspace').dataset.view = mode;
    for (const button of document.querySelectorAll('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    viewport.setAttribute('aria-label', (mode === 'map' ? '2D map' : '3D globe') +
      '. Use arrow keys to move, plus and minus to zoom, Home to recenter.');
    layers = preferences[mode];
    $('#legend').hidden = !layers.path;
    for (const control of document.querySelectorAll('[data-layer]')) {
      control.checked = layers[control.dataset.layer];
    }
    if (position && follow) frameStation(false);
    requestDraw(true);
  };
  const pan = (dx, dy) => {
    if (!frame) return;
    cancelAnimationFrame(animation);
    setFollow(false);
    const angle = (frame.globe ? 60 : 180) / frame.radius;
    camera.lon = wrap(camera.lon - dx * angle);
    camera.lat = clamp(camera.lat + dy * angle, -90, 90);
    requestDraw(true, true);
    clearTimeout(settle);
    settle = setTimeout(() => requestDraw(true), 130);
  };
  const magnify = (factor, preview = false) => {
    const globe = mode === 'globe';
    zoom[mode] = clamp(zoom[mode] * factor, globe ? 0.65 : 1, globe ? 4 : 10);
    if (follow && position && factor > 1) {
      cancelAnimationFrame(animation);
      camera.lon = position.lon;
      camera.lat = position.lat;
    }
    requestDraw(true, preview);
    if (preview) {
      clearTimeout(settle);
      settle = setTimeout(() => requestDraw(true), 150);
    }
  };
  viewport.addEventListener('wheel', event => {
    event.preventDefault();
    magnify(Math.exp(-event.deltaY * 0.0018), true);
  }, { passive: false });
  viewport.addEventListener('pointerdown', event => {
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  });
  viewport.addEventListener('pointermove', event => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const previous = [...pointers.values()];
    pointers.set(event.pointerId, event);
    if (pointers.size === 2) {
      magnify(distance([...pointers.values()]) / Math.max(1, distance(previous)), true);
    } else {
      pan(event.x - last.x, event.y - last.y);
    }
  });
  viewport.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId));
  viewport.addEventListener('keydown', event => {
    const move = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] };
    if (move[event.key]) pan(...move[event.key]);
    else if (event.key === '+' || event.key === '=') magnify(1.25);
    else if (event.key === '-') magnify(0.8);
    else if (event.key === 'Home') frameStation(true, true);
    else return;
    event.preventDefault();
  });
  for (const control of document.querySelectorAll('[data-layer]')) {
    control.addEventListener('change', () => {
      layers[control.dataset.layer] = control.checked;
      $('#legend').hidden = !layers.path;
      requestDraw(true);
    });
  }
  $('#zoom-in').onclick = () => magnify(1.25);
  $('#zoom-out').onclick = () => magnify(0.8);
  $('#center-user').onclick = () => {
    setFollow(false);
    if (mode === 'map') zoom.map = Math.max(2.5, zoom.map);
    focus(observer);
  };
  $('#center-iss').onclick = () => frameStation(true, true);
  $('#reset').onclick = () => {
    zoom[mode] = 1;
    frameStation(true);
  };

  setMode(initialView);
  new ResizeObserver(resize).observe(viewport);
  loadEarth().catch(() => {
    onError('Using simplified Earth imagery. Reload to retry the detailed view.');
    $('[data-layer="clouds"]').disabled = true;
    preferences.globe.clouds = false;
    setMode(mode);
    return simpleEarth();
  }).then(result => {
    texture = result;
    requestDraw(true);
  });

  return {
    setMode,
    update: (satrec, current, location, date) => {
      const first = !position;
      const jump = time && Math.abs(date - time) > 30000;
      if (orbit !== satrec) trackTime = null;
      orbit = satrec;
      position = current;
      observer = location;
      time = date;
      const closeUp = mode === 'globe' || zoom.map > 1;
      const outOfFrame = Math.abs(wrap(position.lon - camera.lon)) > 45 / zoom[mode] ||
        Math.abs(position.lat - camera.lat) > 40 / zoom[mode];
      if (first || (follow && (jump || (closeUp && outOfFrame)))) {
        frameStation(!first && !jump);
      }
      requestDraw(layers.sun && Math.abs(time - lastLight) > 60000);
    }
  };
};
