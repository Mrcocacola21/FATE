/**
 * The colour a figure's art glows in: the average of its vivid pixels, lifted to full light.
 * Each hologram's beam takes it, so the light between chip and figure matches the figure.
 * Measured once per picture in the browser and kept.
 */

const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

/** "r g b" for a CSS rgb() from RGBA pixel data, or null when nothing in it is vivid. */
export function glowFromPixels(data: ArrayLike<number>): string | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i];
    const green = data[i + 1];
    const blue = data[i + 2];
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    if (max < 40) continue;
    // Saturated, bright pixels speak for the picture; greys and shadows barely count.
    const w = ((max - min) / max) ** 2 * (max / 255);
    r += red * w;
    g += green * w;
    b += blue * w;
    weight += w;
  }
  if (weight < 1e-3) return null;
  const average = [r / weight, g / weight, b / weight];
  const top = Math.max(...average) || 1;
  // Lift it to full brightness and keep a little white in it, so it reads as light.
  const lifted = average.map((channel) => Math.round((channel / top) * 225 + 30));
  return lifted.join(" ");
}

export function readArtGlow(src: string): string | null | undefined {
  return cache.get(src);
}

export function measureArtGlow(src: string): Promise<string | null> {
  if (cache.has(src)) return Promise.resolve(cache.get(src) ?? null);
  const running = pending.get(src);
  if (running) return running;
  const job = new Promise<string | null>((resolve) => {
    if (typeof document === "undefined") return resolve(null);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 30;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(glowFromPixels(context.getImageData(0, 0, canvas.width, canvas.height).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).then((glow) => {
    cache.set(src, glow);
    pending.delete(src);
    return glow;
  });
  pending.set(src, job);
  return job;
}
