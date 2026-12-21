import terrainUrl from '../assets/earth.webp';
import cloudUrl from '../assets/clouds.webp';
import nightUrl from '../assets/lights.webp';
import { toRadians } from './format.js';
import { clamp } from './projection.js';

// Bundled equirectangular textures. Packing clouds into the fourth channel
// keeps a single lookup for the day side and avoids a WebGL requirement.
export const loadEarth = async () => {
  const width = navigator.deviceMemory <= 2 || innerWidth < 650 ? 2048 : 4096;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = async url => {
    const image = new Image();
    image.src = url;
    await image.decode();
    ctx.drawImage(image, 0, 0, width, width / 2);
    return ctx.getImageData(0, 0, width, width / 2).data;
  };
  const day = await pixels(terrainUrl);
  const clouds = await pixels(cloudUrl);
  for (let i = 3; i < day.length; i += 4) day[i] = clouds[i - 3];
  const night = await pixels(nightUrl);
  const lights = new Uint8Array(night.length / 4);
  for (let i = 0; i < lights.length; i++) lights[i] = Math.max(0, night[i * 4] - 14);
  return { day, lights, width };
};

// Inverse of globeProjection. The ray hits the unit sphere at (x,y,z).
// Transform it into Earth coordinates before sampling the same texture
// as the flat map. Redraw only when the camera, layers or sunlight change.
export const paintEarth = (canvas, texture, frame, camera, layers, sun, preview) => {
  const { width, height, cx, cy, radius, globe } = frame;
  const ratio = Math.min(devicePixelRatio, preview ? 420 / width : 1900 / width, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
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

  for (let row = 0; row < canvas.height; row++) {
    const y = (cy * ratio - row - 0.5) / r;
    if (Math.abs(y) > 1 && globe) continue;
    const extent = globe ? Math.sqrt(1 - y * y) : 1;
    const first = globe ? Math.ceil(cx * ratio - r * extent - 0.5) : 0;
    const last = globe ? Math.floor(cx * ratio + r * extent - 0.5) : canvas.width - 1;
    const mapLat = phi + y * Math.PI;
    if (!globe && Math.abs(mapLat) > Math.PI / 2) continue;

    for (let col = Math.max(0, first); col <= Math.min(last, canvas.width - 1); col++) {
      const x = (col + 0.5 - cx * ratio) / r;
      const z = globe ? Math.sqrt(Math.max(0, 1 - x * x - y * y)) : 1;
      const north = globe ? y * cp + z * sp : Math.sin(mapLat);
      const front = globe ? z * cp - y * sp : Math.cos(mapLat) * Math.cos(x * Math.PI);
      const east = globe ? x : Math.cos(mapLat) * Math.sin(x * Math.PI);
      const lat = globe ? Math.asin(clamp(north, -1, 1)) : mapLat;
      const lon = lambda + (globe ? Math.atan2(east, front) : x * Math.PI);
      const u = Math.floor(tw / 2 + lon * pixelAngle) & (tw - 1);
      const v = clamp(Math.floor(tw / 4 - lat * pixelAngle), 0, tw / 2 - 1);
      const index = (v * tw + u) * 4;
      const cloud = layers.clouds ? day[index + 3] / 255 : 0;

      // Studio light makes both hemispheres readable. The sunlight layer
      // replaces it with the subsolar vector at the displayed time.
      const light = layers.sun
        ? east * sunX + north * sunY + front * sunZ
        : globe ? -0.74 * x + 0.55 * y + 0.39 * z : 0.8;
      const blend = clamp(0.52 + light * 3.2, 0, 1);
      const diffuse = 0.09 + blend * (0.51 + Math.max(0, light) * 0.55);
      const city = lights[index >> 2] * (1 - blend) * 1.55;
      const air = (1 - z) ** 3 * (0.18 + blend * 0.82);
      const rim = air * (1 - z) ** 6;
      const surface = (1 - cloud * 0.92) * diffuse;
      const haze = cloud * diffuse * 250;
      const i = (row * canvas.width + col) * 4;
      output[i] = day[index] * surface * 0.88 + haze + city + air * 48 + rim * 164;
      output[i + 1] = day[index + 1] * surface + haze * 1.02 + city * 0.71 + air * 130 + rim * 135 + 3;
      output[i + 2] = day[index + 2] * surface * 1.1 + haze * 1.06 + city * 0.34 + air * 222 + rim * 100 + 9;
      output[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
};

export const paintStars = canvas => {
  const { clientWidth: w, clientHeight: h } = canvas;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  let seed = 17;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < w * h / 370; i++) {
    const size = 0.25 + random() ** 5 * 0.9;
    ctx.fillStyle = `rgba(201,222,255,${random() * 0.75 + 0.12})`;
    ctx.beginPath();
    ctx.arc(random() * w, random() * h, size, 0, Math.PI * 2);
    ctx.fill();
  }
};
