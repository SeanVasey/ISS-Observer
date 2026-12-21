import { toRadians } from './format.js';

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
