import { toDegrees, toRadians } from './format.js';
import { clamp, globeProjection, mapProjection, surfacePoint, wrap } from './projection.js';

export const geometry = (globe, width, height, zoom) => {
  const radius = globe ? Math.min(width * 0.39, height * 0.411) : Math.max(width / 2, height);
  return {
    globe, width, height, radius: radius * zoom, zoom,
    cx: width * (globe && width > 600 ? 0.47 : 0.5), cy: height * 0.5
  };
};

export const limitLatitude = (lat, { globe, radius, height }) => {
  const max = globe ? 90 : Math.max(0, 90 * (1 - height / radius));
  return clamp(lat, -max, max);
};

export const projection = ({ globe, radius, cx, cy }, camera) => globe
  ? globeProjection(camera, radius, cx, cy)
  : mapProjection(camera, radius * 2, cx, cy);

// Account for the actual viewport, including tall maps that show only part
// of a world and wide maps that cannot center high latitudes at minimum zoom.
export const needsReframe = (camera, frame, position, fast = false) => {
  const { globe, width, height } = frame;
  if (!width || !height) return false;
  const { x, y, visible } = projection(frame, camera)(position, position.altitude);
  const guard = fast && frame.zoom > 1 ? Math.min(width * 0.395, 155) : Math.min(width * 0.33, 106);
  if (!visible || x < guard * 0.62 || x > width - guard) return true;
  if (y > Math.min(90, height * 0.22) && y < height - Math.min(95, height * 0.27)) return false;
  return globe || Math.abs(limitLatitude(position.lat, frame) - camera.lat) > 1;
};

// Zoom and pinch around the actual point on the surface. A north-up
// orthographic projection has two possible rotations at high latitudes.
// Pick the closest legal one to avoid a 180° flip when crossing a pole.
export const zoomCamera = (camera, frame, newZoom, from, to = from) => {
  const point = surfacePoint(camera, frame, from);
  if (!point) return camera;
  const next = geometry(frame.globe, frame.width, frame.height, newZoom);
  const x = (to.x - next.cx) / next.radius;
  const y = (next.cy - to.y) / next.radius;
  if (!frame.globe) return {
    lon: wrap(point.lon - 180 * x),
    lat: limitLatitude(point.lat - 180 * y, next)
  };

  const phi = toRadians(point.lat);
  const front2 = Math.cos(phi) ** 2 - x * x;
  const depth2 = 1 - x * x - y * y;
  // When zooming out, the pointer can land in space or outside the
  // latitude's projected parallel. Keep the current camera in that case.
  if (front2 < 0 || depth2 < 0) return camera;
  const tilt = toDegrees(Math.atan2(y, Math.sqrt(depth2)));
  let best = camera, distance = Infinity;
  for (const sign of [1, -1]) {
    const front = sign * Math.sqrt(front2);
    const lat = wrap(toDegrees(Math.atan2(Math.sin(phi), front)) - tilt);
    const lon = wrap(point.lon - toDegrees(Math.atan2(x, front)));
    const delta = Math.hypot(camera.lat - lat, wrap(camera.lon - lon));
    if (Math.abs(lat) <= 90 && delta < distance) {
      best = { lat, lon };
      distance = delta;
    }
  }
  return best;
};
