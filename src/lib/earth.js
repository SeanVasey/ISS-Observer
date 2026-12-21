import terrainUrl from '../assets/earth.webp';
import cloudUrl from '../assets/clouds.webp';
import nightUrl from '../assets/lights.webp';
import { renderEarth } from './raster.js';
import { packEarth } from './texture.js';

const urls = [terrainUrl, cloudUrl, nightUrl];
const textureWidth = () => navigator.deviceMemory <= 2 || innerWidth < 650 ? 2048 : 4096;

// Fallback for browsers without a worker, OffscreenCanvas or a suitable
// createImageBitmap decoder. Decode the same files using ordinary images.
export const loadEarth = async () => {
  const canvas = document.createElement('canvas');
  canvas.width = textureWidth();
  canvas.height = canvas.width / 2;
  const images = urls.map(url => {
    const image = new Image();
    image.src = url;
    return image;
  });
  return packEarth(canvas, async index => {
    await images[index].decode();
    return images[index];
  });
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

// Keep only the latest requested view while a frame is in flight. The
// bitmap and projected overlays are committed against the same camera.
export const createRenderer = (load, present) => {
  let texture, worker, active, queued;
  let started = false, ready = false;

  const paint = () => {
    if (!ready || active || !queued) return;
    const frame = queued;
    queued = null;
    if (worker) {
      active = frame;
      worker.postMessage(frame);
    } else {
      present(renderEarth(texture, frame), frame);
    }
  };

  const fallback = async () => {
    ready = false;
    worker?.terminate();
    worker = null;
    queued ||= active;
    active = null;
    texture = await load();
    ready = true;
    paint();
  };

  const start = () => {
    started = true;
    if (!globalThis.OffscreenCanvas || !globalThis.createImageBitmap) return fallback();
    try {
      worker = new Worker(new URL('./paint-worker.js', import.meta.url), { type: 'module' });
      worker.onerror = event => {
        event.preventDefault();
        fallback();
      };
      worker.onmessage = ({ data }) => {
        if (data.failed) return fallback();
        if (data.ready) ready = true;
        else {
          present(data, active);
          active = null;
        }
        paint();
      };
      worker.postMessage({ urls, width: textureWidth() });
    } catch {
      fallback();
    }
  };

  return frame => {
    queued = frame;
    if (!started) start();
    else paint();
  };
};
