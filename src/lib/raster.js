import { toRadians } from './format.js';
import { clamp } from './projection.js';

// Inverse of globeProjection. The ray hits the unit sphere at (x,y,z).
// Transform it into Earth coordinates before sampling the same texture
// as the flat map. Redraw only when the camera, layers or sunlight change.
export const renderEarth = (texture, frame) => {
  const { width, height, cx, cy, radius, globe, camera, layers, sun, preview, density } = frame;
  const ratio = Math.min(density, (preview ? 510 : 1900) / width, 2);
  const image = new ImageData(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
  const output = image.data;
  const { day, lights, width: tw } = texture;
  const phi = toRadians(camera.lat);
  const lambda = toRadians(camera.lon);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const sunLat = toRadians(sun.lat);
  const sunLon = toRadians(sun.lon) - lambda;
  const sunX = Math.cos(sunLat) * Math.sin(sunLon);
  const sunY = Math.sin(sunLat);
  const sunZ = Math.cos(sunLat) * Math.cos(sunLon);
  const r = radius * ratio;
  const pixelAngle = tw / (2 * Math.PI);

  // The map has one longitude per column and one latitude per row. Its
  // lighting terms separate, so avoid three trig calls for every pixel.
  const map = !globe && Array.from({ length: image.width }, (_, col) => {
    const angle = (col + 0.5 - cx * ratio) * Math.PI / r;
    return {
      u: Math.floor(tw / 2 + (lambda + angle) * pixelAngle) & (tw - 1),
      sun: Math.cos(angle - sunLon) * Math.cos(sunLat)
    };
  });

  for (let row = 0; row < image.height; row++) {
    const y = (cy * ratio - row - 0.5) / r;
    if (Math.abs(y) > 1 && globe) continue;
    const extent = globe ? Math.sqrt(1 - y * y) : 1;
    const first = globe ? Math.ceil(cx * ratio - r * extent - 0.5) : 0;
    const last = globe ? Math.floor(cx * ratio + r * extent - 0.5) : image.width - 1;
    const mapLat = phi + y * Math.PI;
    if (!globe && Math.abs(mapLat) > Math.PI / 2) continue;

    const mapV = clamp(Math.floor(tw / 4 - mapLat * pixelAngle), 0, tw / 2 - 1);
    const rowLight = Math.sin(mapLat) * sunY;
    const rowCos = Math.cos(mapLat);
    for (let col = Math.max(0, first); col <= Math.min(last, image.width - 1); col++) {
      const x = (col + 0.5 - cx * ratio) / r;
      const z = globe ? Math.sqrt(Math.max(0, 1 - x * x - y * y)) : 1;
      let u, v, light;
      if (globe) {
        const north = y * cp + z * sp;
        const front = z * cp - y * sp;
        const lat = Math.asin(clamp(north, -1, 1));
        const lon = lambda + Math.atan2(x, front);
        u = Math.floor(tw / 2 + lon * pixelAngle) & (tw - 1);
        v = clamp(Math.floor(tw / 4 - lat * pixelAngle), 0, tw / 2 - 1);
        light = layers.sun ? x * sunX + north * sunY + front * sunZ : -0.74 * x + 0.55 * y + 0.39 * z;
      } else {
        u = map[col].u;
        v = mapV;
        light = layers.sun ? rowLight + rowCos * map[col].sun : 0.8;
      }
      const index = (v * tw + u) * 4;
      const cloud = layers.clouds ? day[index + 3] / 255 : 0;

      const blend = clamp(0.52 + light * 3.2, 0, 1);
      const diffuse = 0.09 + blend * (0.51 + Math.max(0, light) * 0.55);
      const city = lights[index >> 2] * (1 - blend) * 1.55;
      const limb = (1 - z) * (1 - z) * (1 - z);
      const air = limb * (0.18 + blend * 0.82);
      const rim = air * limb * limb;
      const surface = (1 - cloud * 0.92) * diffuse;
      const haze = cloud * diffuse * 250;
      const i = (row * image.width + col) * 4;
      output[i] = day[index] * surface * 0.88 + haze + city + air * 48 + rim * 164;
      output[i + 1] = day[index + 1] * surface + haze * 1.02 + city * 0.71 + air * 130 + rim * 135 + 3;
      output[i + 2] = day[index + 2] * surface * 1.1 + haze * 1.06 + city * 0.34 + air * 222 + rim * 100 + 9;
      output[i + 3] = 255;
    }
  }
  return image;
};
