import { renderEarth } from './raster.js';
import { packEarth } from './texture.js';

let texture;
const prepare = async ({ urls, width }) => {
  const canvas = new OffscreenCanvas(width, width / 2);
  const images = urls.map(async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load Earth imagery');
    return response.blob();
  });
  const blobs = await Promise.all(images);
  return packEarth(canvas, index => createImageBitmap(blobs[index], {
    resizeWidth: width, resizeHeight: width / 2, resizeQuality: 'medium'
  }));
};

self.onmessage = async ({ data }) => {
  try {
    if (data.urls) {
      texture = await prepare(data);
      self.postMessage({ ready: true });
    } else {
      const image = renderEarth(texture, data);
      self.postMessage(image, [image.data.buffer]);
    }
  } catch {
    self.postMessage({ failed: true });
  }
};
