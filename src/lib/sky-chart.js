import { toRadians } from './format.js';
import { clamp } from './projection.js';

// A horizontal compass, viewed from above. Elevation is linear in radius.
const RADIUS = 226;
const CENTER = 280;
export const skyPoint = ({ azimuth, elevation }) => {
  const radius = RADIUS * (1 - clamp(elevation, 0, 90) / 90);
  const angle = toRadians(azimuth);
  return { x: CENTER + radius * Math.sin(angle), y: CENTER - radius * Math.cos(angle) };
};

export const skyRoute = samples => samples.map(point => ({ ...skyPoint(point), time: +point.time }));

// Project the tap onto the nearest segment of the plotted path. Interpolate
// here in the chart plane to avoid the azimuth discontinuity at north.
export const timeOnPath = (route, point, tolerance) => {
  let nearest = tolerance, time = null;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared, 0, 1) : 0;
    const distance = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
    if (distance <= nearest) {
      nearest = distance;
      time = Math.round(a.time + t * (b.time - a.time));
    }
  }
  return time;
};

const circle = (ctx, x, y, radius, fill, stroke) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
};

const path = (ctx, points, color, width) => {
  ctx.beginPath();
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
};

const labelFont = size => `500 ${size}px "Roboto Flex", sans-serif`;

const text = (ctx, string, x, y, size, color) => {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = labelFont(size);
  ctx.fillText(string, x, y);
};

const drawGrid = (ctx, minimum, scale) => {
  ctx.save();
  ctx.translate(CENTER, CENTER);
  if (minimum > 0) {
    const inner = RADIUS * (1 - minimum / 90);
    ctx.lineWidth = RADIUS - inner;
    circle(ctx, 0, 0, (RADIUS + inner) / 2, null, '#8196b21c');
    ctx.lineWidth = 1;
    circle(ctx, 0, 0, inner, null, '#ffae705c');
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 72; i++) {
    const major = i % 9 === 0;
    if (major) {
      ctx.setLineDash([3, 5]);
      path(ctx, [{ x: 0, y: -10 }, { x: 0, y: -RADIUS }], '#a3bbdc45', 1);
      ctx.setLineDash([]);
    }
    const length = major ? 10 : i % 3 === 0 ? 7 : 4;
    path(ctx, [{ x: 0, y: -RADIUS - 5 }, { x: 0, y: -RADIUS - 5 - length }],
      i === 0 ? '#ff8b48' : major ? '#b4c4dc' : '#96aaca72', major ? 1.7 : 1);
    ctx.rotate(toRadians(5));
  }
  ctx.lineWidth = 1;
  circle(ctx, 0, 0, RADIUS, null, '#849dbe9e');
  for (const degree of [30, 60]) {
    const radius = RADIUS * (1 - degree / 90);
    circle(ctx, 0, 0, radius, null, '#a3bbdc4a');
    text(ctx, degree + '°', 18 * scale, -radius - 11 * scale, 12 * scale, '#aabdd6');
  }
  circle(ctx, 0, 0, 2.1, '#bdcde1');
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((direction, i) => {
    const angle = toRadians(i * 45);
    text(ctx, direction, 258 * Math.sin(angle), -258 * Math.cos(angle), (i % 2 ? 14 : 18) * scale,
      i === 0 ? '#ff995c' : i % 2 ? '#a0aec0' : '#ebf0f9');
  });
  ctx.restore();
};

const drawObjects = (ctx, sky, labels, route, scale) => {
  if (!sky) return;
  const taken = [30, 60].map(degree => ({
    x: CENTER + 18 * scale, y: CENTER - RADIUS * (1 - degree / 90) - 11 * scale, w: 16 * scale
  }));
  ctx.save();
  ctx.beginPath();
  ctx.arc(CENTER, CENTER, RADIUS, 0, 2 * Math.PI);
  ctx.clip();
  const darkness = clamp(-sky.sun.elevation / 12, 0.2, 1);
  ctx.font = labelFont(12 * scale);
  for (const point of sky.objects) {
    const { x, y } = skyPoint(point);
    const moon = point.name === 'Moon', sun = point.name === 'Sun';
    const dot = moon || sun ? 6.5 : clamp(2.1 - (point.magnitude ?? -2) * 0.30, 0.6, 3);
    const color = sun ? '#ffc981' : moon ? '#e6f2ff' : '#dfedff';
    ctx.globalAlpha = sun || moon ? 1 : darkness * clamp(1.26 - (point.magnitude || 0) * 0.17, 0.2, 1);
    if (dot >= 2.1) {
      ctx.shadowBlur = dot * 3;
      ctx.shadowColor = color;
    }
    circle(ctx, x, y, dot, color);
    ctx.shadowBlur = 0;
    if (!labels || !point.name || taken.length >= (scale > 1.25 ? 6 : 9)) continue;
    const w = ctx.measureText(point.name).width / 2;
    const ty = y + (y > CENTER ? -1 : 1) * (12 * scale + dot);
    if (Math.hypot(Math.abs(x - CENTER) + w, ty - CENTER) > RADIUS - 10 * scale ||
        taken.some(a => Math.abs(a.x - x) < w + a.w + 10 && Math.abs(a.y - ty) < 18 * scale) ||
        route.some(p => Math.abs(p.x - x) < w + 10 && Math.abs(p.y - ty) < 16 * scale)) continue;
    ctx.globalAlpha = 1;
    ctx.shadowColor = '#030a1a';
    ctx.shadowBlur = 6;
    text(ctx, point.name, x, ty, 12 * scale, '#d5e2f4');
    ctx.shadowBlur = 0;
    taken.push({ x, y: ty, w });
  }
  ctx.restore();
};

export const drawSky = (canvas, pass, route, sky, minimum, labels) => {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / 560, 0, 0, canvas.height / 560, 0, 0);
  ctx.clearRect(0, 0, 560, 560);
  const fade = ctx.createRadialGradient(CENTER, CENTER, 4, CENTER, CENTER, RADIUS);
  const daylight = sky && sky.sun.elevation > 0;
  fade.addColorStop(0, daylight ? '#102849' : '#070d19');
  fade.addColorStop(0.8, daylight ? '#1a4165' : '#0f1c33');
  fade.addColorStop(1, daylight ? '#315778' : '#1a304d');
  circle(ctx, CENTER, CENTER, RADIUS, fade);
  const scale = clamp(500 / canvas.clientWidth, 1, canvas.clientWidth < 255 ? 2.2 : 1.75);
  drawGrid(ctx, minimum, scale);
  drawObjects(ctx, sky, labels, route, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([5, 6]);
  path(ctx, route, '#a3bbd9', 2.1);
  ctx.setLineDash([]);
  for (const segment of pass.visibleSegments) {
    const between = pass.samples.filter(s => s.time > segment.start && s.time < segment.end);
    const track = [segment.from, ...between, segment.to].map(skyPoint);
    path(ctx, track, '#ff8b483d', 9);
    path(ctx, track, '#ff994f', 3.4);
    ctx.lineWidth = 2;
    for (const p of [track[0], track.at(-1)]) circle(ctx, p.x, p.y, 4.5, '#131e2e', '#ffa261');
  }
  // A small arrow shows travel direction even if the ISS is entirely in shadow.
  const i = Math.floor(route.length * 0.33);
  const p = route[i], q = route[i + 1];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
  path(ctx, [{ x: -5, y: -4 }, { x: 2, y: 0 }, { x: -5, y: 4 }], '#fff', 2.3);
  ctx.restore();
};
