import { toDegrees, toRadians } from './format.js';

export const wrap = lon => ((lon % 360 + 540) % 360) - 180;
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

// Orthographic Earth. Z faces the viewer, north points up the canvas.
// At altitude a point can stay visible just behind Earth's limb.
export const globeProjection = ({ lat, lon }, radius, cx, cy) => {
  const sin = Math.sin(toRadians(lat));
  const cos = Math.cos(toRadians(lat));
  return (point, altitude = 0) => {
    const lambda = toRadians(point.lon - lon);
    const phi = toRadians(point.lat);
    const x = Math.cos(phi) * Math.sin(lambda);
    const y = Math.sin(phi);
    const z = Math.cos(phi) * Math.cos(lambda);
    const scale = 1 + altitude / 6371;
    const depth = (y * sin + z * cos) * scale;
    return {
      x: cx + radius * scale * x,
      y: cy - radius * scale * (y * cos - z * sin),
      visible: depth >= 0 || depth * depth < scale * scale - 1
    };
  };
};

export const mapProjection = ({ lat, lon }, width, cx, cy) => point => ({
  x: cx + wrap(point.lon - lon) * width / 360,
  y: cy - (point.lat - lat) * width / 360,
  visible: true
});

// Invert the visible surface only. Space outside the limb has no location.
export const surfacePoint = (camera, { radius, cx, cy, globe }, point) => {
  const x = (point.x - cx) / radius;
  const y = (cy - point.y) / radius;
  if (!globe) {
    const lat = camera.lat + 180 * y;
    if (Math.abs(lat) > 90) return null;
    return { lat, lon: wrap(camera.lon + 180 * x) };
  }
  if (x * x + y * y > 1) return null;
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const phi = toRadians(camera.lat);
  const north = y * Math.cos(phi) + z * Math.sin(phi);
  const front = z * Math.cos(phi) - y * Math.sin(phi);
  return {
    lat: toDegrees(Math.asin(clamp(north, -1, 1))),
    lon: wrap(camera.lon + toDegrees(Math.atan2(x, front)))
  };
};

// Radius of the surface cap with a line of sight to a satellite at or
// above the requested elevation. Spherical Earth, no refraction or terrain.
export const footprint = ({ lat, lon, altitude }, elevation = 0) => {
  const limit = toRadians(elevation);
  const arc = Math.acos(6371 / (6371 + altitude) * Math.cos(limit)) - limit;
  const sinArc = Math.sin(arc), cosArc = Math.cos(arc);
  const sinLat = Math.sin(toRadians(lat)), cosLat = Math.cos(toRadians(lat));
  const ring = [];
  for (let angle = 0; angle <= 360; angle += 2) {
    const bearing = toRadians(angle);
    const latitude = Math.asin(clamp(sinLat * cosArc + cosLat * sinArc * Math.cos(bearing), -1, 1));
    const delta = Math.atan2(Math.sin(bearing) * sinArc * cosLat, cosArc - sinLat * Math.sin(latitude));
    ring.push({ lat: toDegrees(latitude), lon: wrap(lon + toDegrees(delta)) });
  }
  return ring;
};
