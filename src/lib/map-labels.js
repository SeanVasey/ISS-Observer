import cities from '../assets/cities.json' with { type: 'json' };
import { clamp } from './projection.js';

const cityFont = '500 12px "Roboto Flex", sans-serif';

const overlaps = (a, b, pad) => a.left < b.right + pad && a.right > b.left - pad &&
  a.top < b.bottom + pad && a.bottom > b.top - pad;

const inFrame = (frame, box) => box.left >= frame.left + 4 && box.top >= 4 &&
  box.right <= frame.width - 4 && box.bottom <= frame.height - 4;

// Cache city projections and fixed occlusions per surface. Only moving
// markers and the final label selection need to be updated between frames.
export const labelLayout = (viewport, frame, project, showCities) => {
  const rect = viewport.getBoundingClientRect();
  const x = rect.left + viewport.clientLeft;
  const y = rect.top + viewport.clientTop;
  const blocked = [];
  for (const control of document.querySelectorAll('.tools, .view-switch, #legend, #pick-bar')) {
    if (control.hidden) continue;
    const { left, top, right, bottom } = control.getBoundingClientRect();
    blocked.push({ left: left - x, right: right - x, top: top - y, bottom: bottom - y });
  }
  const layout = { width: frame.width, height: frame.height, left: Math.max(0, -x), blocked, cities: [] };
  if (!showCities) return layout;

  const measure = document.createElement('canvas').getContext('2d');
  measure.font = cityFont;
  for (const [name, , lat, lon] of cities.slice(0, Math.round(frame.zoom ** 3 * 28))) {
    const { x, y, visible } = project({ lat, lon });
    if (!visible || x < 0 || y < 0 || x > frame.width || y > frame.height) continue;
    const width = measure.measureText(name).width;
    const placements = [
      { left: x - 2, right: x + width + 7, top: y - 9, bottom: y + 9, tx: x + 6 },
      { left: x - width - 7, right: x + 2, top: y - 9, bottom: y + 9, tx: x - width - 6 }
    ].filter(box => inFrame(layout, box) && !blocked.some(item => overlaps(box, item, 6)));
    if (placements.length) layout.cities.push({ name, x, y, placements });
  }
  return layout;
};

export const placePin = (layout, occupied, element, point) => {
  const { x, y } = point;
  element.hidden = !point.visible || x < 0 || x > layout.width || y < 0 || y > layout.height;
  if (element.hidden) return;
  element.style.left = x + 'px';
  element.style.top = y + 'px';
  const label = element.querySelector('span');
  label.hidden = false;
  const rx = element.offsetWidth / 2, ry = element.offsetHeight / 2;
  const w = label.offsetWidth, h = label.offsetHeight;
  const middle = clamp(x, layout.left + w / 2 + 6, layout.width - w / 2 - 6);
  const anchor = { left: x - rx, right: x + rx, top: y - ry, bottom: y + ry };
  occupied.push(anchor);
  for (const [cx, top] of [
    [middle, anchor.bottom + 5], [middle, anchor.top - h - 5],
    [anchor.left - w / 2 - 7, y - h / 2], [anchor.right + w / 2 + 7, y - h / 2]
  ]) {
    const box = { left: cx - w / 2, right: cx + w / 2, top, bottom: top + h };
    if (!inFrame(layout, box) || occupied.some(item => overlaps(box, item, 3))) continue;
    occupied.push(box);
    label.style.left = (cx - anchor.left) + 'px';
    label.style.top = (top - anchor.top) + 'px';
    return;
  }
  label.hidden = true;
};

export const drawCities = (ctx, layout, occupied, tracks) => {
  if (!layout.cities.length) return;
  ctx.save();
  ctx.font = cityFont;
  ctx.fillStyle = '#fff';
  ctx.shadowBlur = 4;
  ctx.shadowColor = '#03060a';
  ctx.strokeStyle = '#091321bb';
  ctx.lineWidth = 3;
  for (const { name, x, y, placements } of layout.cities) {
    const box = placements.find(option => !occupied.some(item => overlaps(option, item, 9)) &&
      !tracks.some(item => overlaps(option, item, 3)));
    if (!box) continue;
    occupied.push(box);
    ctx.strokeText(name, box.tx, y + 4);
    ctx.fillText(name, box.tx, y + 4);
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.restore();
};
