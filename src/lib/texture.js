// Pack cloud density into the unused alpha channel of the day texture and
// a monochrome city-light mask into one byte per pixel. The asynchronous
// loader lets each context use its own image decoder.
export const packEarth = async (canvas, decode) => {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = async index => {
    const image = await decode(index);
    ctx.drawImage(image, 0, 0, width, height);
    image.close?.();
    return ctx.getImageData(0, 0, width, height).data;
  };
  const day = await pixels(0);
  const clouds = await pixels(1);
  for (let i = 3; i < day.length; i += 4) day[i] = clouds[i - 3];
  const night = await pixels(2);
  const lights = new Uint8Array(night.length / 4);
  for (let i = 0; i < lights.length; i++) lights[i] = Math.max(0, night[i * 4] - 14);
  return { day, lights, width };
};
