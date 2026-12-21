import { feature, mesh } from 'topojson-client';
import countries from '../assets/borders.json' with { type: 'json' };
import { drawCities, labelLayout, placePin } from './map-labels.js';
import { computeGroundTrack, getSunSubPoint } from './orbit.js';
import { clamp, surfacePoint, wrap, footprint } from './projection.js';
import { geometry, projection, limitLatitude, needsReframe, zoomCamera } from './camera.js';
import { loadEarth, createRenderer, paintStars } from './earth.js';
import { load, save } from './storage.js';

let borders;
const $ = selector => document.querySelector(selector);
const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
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

const drawLine = (ctx, points, project, frame, elevated, tracks) => {
  const { globe, radius } = frame;
  // Reserve only the projected parts of the orbit and sight line. Paths
  // that wrap at the map edge must leave the middle available for labels.
  const segment = (from, to) => {
    ctx.lineTo(to.x, to.y);
    if (!tracks || (from.x < 0 && to.x < 0) || (from.x > frame.width && to.x > frame.width) ||
        (from.y < 0 && to.y < 0) || (from.y > frame.height && to.y > frame.height)) return;
    tracks.push({
      left: Math.min(from.x, to.x), right: Math.max(from.x, to.x),
      top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y)
    });
  };
  let prev;
  for (const point of points) {
    const p = project(point, elevated ? point.altitude : 0);
    if (p.visible && prev?.visible) {
      if (!globe && Math.abs(prev.x - p.x) > radius) {
        // Draw right to both edges of the wrapped map.
        const offset = prev.x < p.x ? radius * 2 : -radius * 2;
        segment(prev, { x: p.x - offset, y: p.y });
        prev = { x: prev.x + offset, y: prev.y };
        ctx.moveTo(prev.x, prev.y);
      }
      segment(prev, p);
    } else {
      ctx.moveTo(p.x, p.y);
    }
    prev = p;
  }
};

const drawGeography = (ctx, project, frame) => {
  borders ??= mesh(countries, countries.objects.countries).coordinates
    .map(line => line.map(([lon, lat]) => ({ lat, lon })));
  ctx.beginPath();
  for (const line of borders) drawLine(ctx, line, project, frame, false);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(206,224,242,0.5)';
  ctx.stroke();
};

export const createView = (settings, onError) => {
  const viewport = $('#viewport');
  const earth = $('#earth');
  const overlay = $('#tracks');
  const geography = $('#geography');
  const camera = { lat: 0, lon: 0 };
  const zoom = { globe: 1, map: 1 };
  const preferences = {
    globe: { clouds: true, sun: false, path: true, geography: false, footprint: false },
    map: { clouds: false, sun: true, path: true, geography: true, footprint: false }
  };
  const savedLayers = load('observer-layers');
  for (const [view, defaults] of Object.entries(preferences)) {
    for (const key of Object.keys(defaults)) {
      if (typeof savedLayers?.[view]?.[key] === 'boolean') defaults[key] = savedLayers[view][key];
    }
  }
  let layers, layout;
  const pointers = new Map();
  let mode = settings.view;
  let follow = true, fast = false;
  let position, observer, time, orbit, frame;
  let past, future, trackTime, lastLight;
  let dirty = true;
  let pending, animation, settle;
  let picker, tap, beforePick, dragged;
  const currentFrame = () => geometry(mode === 'globe', viewport.clientWidth, viewport.clientHeight, zoom[mode]);
  const localPoint = point => {
    const box = viewport.getBoundingClientRect();
    return { x: point.x - box.left - viewport.clientLeft, y: point.y - box.top - viewport.clientTop };
  };
  const target = $('#pick-target');
  const resize = () => {
    paintStars($('#stars'));
    requestDraw(true);
  };

  const context = (canvas, { width, height, density, preview }) => {
    const ratio = Math.min(preview ? 1 : 2, density);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    return ctx;
  };

  const drawOverlay = (frame, newSurface) => {
    const { globe, camera, preview } = frame;
    const project = projection(frame, camera);
    if (newSurface) {
      geography.hidden = !layers.geography || preview;
      if (!geography.hidden) drawGeography(context(geography, frame), project, frame);
      layout = labelLayout(viewport, frame, project, !geography.hidden);
    }
    const occupied = [...layout.blocked];
    placePin(layout, occupied, $('#station'), project(position, globe ? position.altitude : 0));
    placePin(layout, occupied, $('#observer'), project(observer));
    const ctx = context(overlay, frame);
    const tracks = layout.cities.length ? [] : null;
    if (layers.footprint) {
      ctx.beginPath();
      drawLine(ctx, footprint(position, settings.minimum), project, frame, false, tracks);
      ctx.strokeStyle = '#60d8f8';
      ctx.lineWidth = 1.7;
      ctx.shadowBlur = 4;
      ctx.shadowColor = '#05223f';
      ctx.stroke();
      const ground = project(position);
      if (globe && ground.visible) {
        const station = project(position, position.altitude);
        ctx.beginPath();
        ctx.moveTo(station.x, station.y);
        ctx.lineTo(ground.x, ground.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ground.x, ground.y, 3, 0, 2 * Math.PI);
        ctx.fillStyle = '#75e4ff';
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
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
      drawLine(ctx, [...past.slice(0, -1), position], project, frame, globe, tracks);
      ctx.stroke();
      ctx.shadowBlur = 3;
      ctx.shadowColor = '#02050c';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.9;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      drawLine(ctx, [position, ...future.slice(1)], project, frame, globe, tracks);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (tracks) drawCities(ctx, layout, occupied, tracks);
  };

  const loadTexture = () => loadEarth().catch(() => {
    onError('Using simplified Earth imagery. Reload to retry the detailed view.');
    $('[data-layer="clouds"]').disabled = true;
    preferences.globe.clouds = preferences.map.clouds = false;
    setMode(mode);
    return simpleEarth();
  });

  const render = createRenderer(loadTexture, (image, state) => {
    if (state.globe !== (mode === 'globe') || state.width !== viewport.clientWidth ||
        state.height !== viewport.clientHeight) return;
    frame = state;
    if (earth.width !== image.width) earth.width = image.width;
    if (earth.height !== image.height) earth.height = image.height;
    earth.getContext('2d').putImageData(image, 0, 0);
    const { cx, cy, radius, globe } = frame;
    const halo = $('#halo');
    halo.style.cssText = `left:${cx}px;top:${cy}px;width:${2 * radius}px;height:${2 * radius}px`;
    halo.hidden = !globe;
    drawOverlay(frame, true);
    viewport.classList.add('ready');
  });

  const draw = preview => {
    if (!position) return;
    const next = currentFrame();
    const { globe, width, height, cx, cy } = next;
    if (!width || !height) return;
    camera.lat = limitLatitude(camera.lat, next);
    if (follow && !animation && needsReframe(camera, next, position, fast)) {
      frameStation(true, false);
      return;
    }
    if (picker) {
      target.style.left = cx + 'px';
      target.style.top = cy + 'px';
    }
    if (dirty) {
      dirty = false;
      lastLight = time;
      render({
        ...next, density: devicePixelRatio,
        camera: { ...camera }, layers: { ...layers }, sun: getSunSubPoint(time), preview
      });
    } else if (frame && frame.globe === globe) {
      drawOverlay(frame, false);
    }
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

  const stopMotion = () => {
    cancelAnimationFrame(animation);
    animation = null;
    clearTimeout(settle);
  };

  const focus = (target, animate = true) => {
    stopMotion();
    const start = { ...camera };
    const delta = wrap(target.lon - start.lon);
    const then = performance.now();
    // At 300× a normal camera tween can span several degrees of orbit.
    const duration = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0 : fast ? Math.min(220, 300 / zoom[mode]) : 440;
    const move = () => {
      const t = duration ? clamp((performance.now() - then) / duration, 0, 1) : 1;
      const p = t * t * (3 - 2 * t);
      camera.lon = wrap(start.lon + p * delta);
      camera.lat = start.lat + p * (target.lat - start.lat);
      requestDraw(true, t < 1);
      animation = t < 1 ? requestAnimationFrame(move) : null;
    };
    move();
  };

  const frameStation = (animate, center = false) => {
    // Keep enough context to see the next stretch of orbit.
    if (!position) return;
    if (mode === 'map') {
      if (center) zoom.map = Math.max(2.5, zoom.map);
      focus(position, animate);
    } else if (center || zoom.globe > 1) {
      focus(position, animate);
    } else {
      // Look slightly across the plane so the height of the orbit is apparent.
      const offset = 23 * Math.tanh(position.lat / 12);
      focus({ lat: position.lat - offset, lon: position.lon + 12 }, animate);
    }
    setFollow(true);
  };

  const showLegend = () => {
    $('#legend').hidden = !layers.path && !layers.footprint;
    for (const item of document.querySelectorAll('#legend [data-key]')) item.hidden = !layers[item.dataset.key];
  };

  const setMode = view => {
    stopMotion();
    mode = view;
    $('#workspace').dataset.view = mode;
    for (const button of document.querySelectorAll('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    viewport.setAttribute('aria-label', (mode === 'map' ? '2D map' : '3D globe') +
      '. Use arrow keys to move, plus and minus to zoom, Home to recenter.');
    layers = preferences[mode];
    showLegend();
    for (const control of document.querySelectorAll('[data-layer]')) {
      control.checked = layers[control.dataset.layer];
    }
    if (position && follow) frameStation(false);
    requestDraw(true);
  };
  const previewMotion = () => {
    requestDraw(true, true);
    clearTimeout(settle);
    settle = setTimeout(() => requestDraw(true), 140);
  };
  const pan = (dx, dy) => {
    if (!frame || (!dx && !dy)) return;
    stopMotion();
    setFollow(false);
    const current = currentFrame();
    const angle = (current.globe ? 180 / Math.PI : 180) / current.radius;
    camera.lon = wrap(camera.lon - dx * angle);
    camera.lat = limitLatitude(camera.lat + dy * angle, current);
    previewMotion();
  };
  const magnify = (factor, from, to) => {
    const current = currentFrame();
    const amount = clamp(current.zoom * factor, current.globe ? 0.65 : 1, current.globe ? 4 : 10);
    if (amount === current.zoom && !to) return;
    stopMotion();
    zoom[mode] = amount;
    if (from) {
      setFollow(false);
      Object.assign(camera, zoomCamera(camera, current, amount, localPoint(from), to && localPoint(to)));
      previewMotion();
    } else {
      if (follow && position && factor > 1) {
        camera.lon = position.lon;
        camera.lat = position.lat;
      }
      requestDraw(true);
    }
  };
  viewport.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    magnify(Math.exp(-event.deltaY * unit * 0.0018), event);
  }, { passive: false });
  const endPick = (restore = true) => {
    if (!picker) return;
    picker = null;
    if (restore) {
      stopMotion();
      Object.assign(zoom, beforePick.zoom);
      Object.assign(camera, beforePick.camera);
      setFollow(beforePick.follow);
      if (follow) frameStation(false);
    }
    tap = null;
    target.hidden = true;
    $('#pick-bar').hidden = true;
    viewport.classList.remove('picking');
    $('#observer').inert = $('#station').inert = false;
    viewport.removeAttribute('aria-describedby');
    requestDraw(true);
  };

  const selectPoint = point => {
    if (!picker) return;
    if (!point) return onError('Pick a point on Earth.');
    const ready = picker;
    endPick(false);
    ready({ lat: point.lat, lon: point.lon });
  };

  $('#pick-center').onclick = () => selectPoint(camera);
  $('#cancel-pick').onclick = () => endPick();
  document.addEventListener('keydown', event => {
    if (picker && event.key === 'Escape') endPick();
  });

  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const pin = event.target.closest('button');
    dragged = pointers.size > 0;
    tap = (picker || pin) && !dragged ? event : null;
    (pin || viewport).setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  });
  // Capturing the pointer on the pin preserves native clicks, including on
  // its text label. A pan or pinch starting there must not open a dialog.
  viewport.addEventListener('click', event => {
    if (dragged && event.detail) event.stopPropagation();
  }, true);
  viewport.addEventListener('pointermove', event => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    if (tap && distance([event, tap]) < 6) return;
    dragged = true;
    tap = null;
    const previous = [...pointers.values()];
    pointers.set(event.pointerId, event);
    if (pointers.size === 2) {
      const current = [...pointers.values()];
      magnify(distance(current) / Math.max(1, distance(previous)), middle(previous), middle(current));
    } else {
      pan(event.x - last.x, event.y - last.y);
    }
  });
  viewport.addEventListener('pointerup', event => {
    if (picker && tap?.pointerId === event.pointerId && frame) {
      selectPoint(surfacePoint(frame.camera, frame, localPoint(event)));
    }
    pointers.delete(event.pointerId);
    tap = null;
  });
  viewport.addEventListener('lostpointercapture', event => {
    pointers.delete(event.pointerId);
    if (tap?.pointerId === event.pointerId) tap = null;
  });
  viewport.addEventListener('keydown', event => {
    const move = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] };
    if (picker && event.key === 'Enter') selectPoint(camera);
    else if (move[event.key]) pan(...move[event.key]);
    else if (event.key === '+' || event.key === '=') magnify(1.25);
    else if (event.key === '-') magnify(0.8);
    else if (event.key === 'Home') frameStation(true, true);
    else return;
    event.preventDefault();
  });
  for (const control of document.querySelectorAll('[data-layer]')) {
    control.addEventListener('change', () => {
      layers[control.dataset.layer] = control.checked;
      save('observer-layers', preferences);
      showLegend();
      requestDraw(true);
    });
  }
  $('#zoom-in').onclick = () => magnify(1.25);
  $('#zoom-out').onclick = () => magnify(0.8);
  const centerObserver = () => {
    setFollow(false);
    if (mode === 'map') zoom.map = Math.max(2.5, zoom.map);
    focus(observer);
  };
  $('#center-user').onclick = centerObserver;
  $('#center-iss').onclick = () => frameStation(true, true);
  $('#reset').onclick = () => {
    zoom[mode] = 1;
    frameStation(true);
  };

  setMode(settings.view);
  new ResizeObserver(resize).observe(viewport);
  // Re-measure city labels and controls if the first frame used fallback fonts.
  document.fonts?.addEventListener('loadingdone', () => {
    if (frame) requestDraw(true);
  });
  return {
    setMode,
    centerObserver,
    endPick,
    beginPick: onPick => {
      beforePick = { camera: { ...camera }, zoom: { ...zoom }, follow };
      picker = onPick;
      setFollow(false);
      stopMotion();
      target.hidden = false;
      $('#pick-bar').hidden = false;
      viewport.classList.add('picking');
      $('#observer').inert = $('#station').inert = true;
      viewport.setAttribute('aria-describedby', 'pick-instructions');
      requestAnimationFrame(() => {
        viewport.focus({ preventScroll: true });
        viewport.scrollIntoView({ block: 'center' });
        requestDraw(true);
      });
    },
    update: (satrec, current, location, date, accelerated) => {
      fast = accelerated;
      const first = !position;
      const jump = time && Math.abs(date - time) > 30000;
      if (orbit !== satrec) trackTime = null;
      orbit = satrec;
      position = current;
      observer = location;
      time = date;
      if (first || (follow && jump)) frameStation(false);
      if (first && picker) setFollow(false);
      requestDraw(layers.sun && Math.abs(time - lastLight) > 60000);
    }
  };
};
