// Synthesizes the interface sounds that are made here rather than recorded, and writes them as
// 16-bit mono WAV into src/assets/sfx/common/ui. They are original work, free of any licence.
// The random source is seeded, so a run always writes the same bytes.
// Run: npm run -w web generate:ui-sfx
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(webRoot, "src", "assets", "sfx", "common", "ui");
const RATE = 44100;

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A band-pass biquad (constant 0 dB peak gain), as Web Audio's "bandpass". */
function bandpass(input, frequency, q) {
  const w0 = (2 * Math.PI * frequency) / RATE;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** An exponential rise to `peak` over `attack` seconds, then an exponential fall over `decay`. */
function envelope(t, peak, attack, decay) {
  const floor = 0.0001;
  if (t < 0 || t > attack + decay) return 0;
  if (t < attack) return floor * Math.pow(peak / floor, t / attack);
  return peak * Math.pow(floor / peak, (t - attack) / decay);
}

/** Filtered noise shaped by an envelope, mixed into `mix` from `start` seconds. */
function addAir(mix, random, { start, duration, frequency, q, peak, attack }) {
  const length = Math.ceil((duration + 0.01) * RATE);
  const noise = new Float32Array(length);
  for (let i = 0; i < length; i++) noise[i] = random() * 2 - 1;
  const filtered = bandpass(noise, frequency, q);
  const offset = Math.round(start * RATE);
  const decay = duration - attack;
  for (let i = 0; i < length && offset + i < mix.length; i++) {
    mix[offset + i] += filtered[i] * envelope(i / RATE, peak, attack, decay);
  }
}

/**
 * The parchment whisper, for a click on an empty part of a page: a breath of dry air and a
 * dozen tiny crackles of paper fibre, all inside 130 ms.
 */
function parchmentWhisper() {
  const random = seeded(0xfa7e);
  const mix = new Float32Array(Math.ceil(0.13 * RATE));
  addAir(mix, random, {
    start: 0,
    duration: 0.11,
    frequency: 3800,
    q: 0.8,
    peak: 0.05,
    attack: 0.0275,
  });
  for (let i = 0; i < 14; i++) {
    addAir(mix, random, {
      start: random() * 0.1,
      duration: 0.006,
      frequency: 2500 + random() * 3500,
      q: 2,
      peak: 0.08 + random() * 0.1,
      attack: 0.0015,
    });
  }
  return mix;
}

function toWav(samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const scale = peak > 0 ? 0.7 / peak : 0; // about -3 dB; the registry gain sets the loudness
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s * scale)) * 32767), i * 2),
  );
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const sounds = { parchmentWhisper };
for (const [name, make] of Object.entries(sounds)) {
  const wav = toWav(make());
  await writeFile(resolve(outDir, `${name}.wav`), wav);
  console.log(`${name}.wav: ${wav.length} bytes`);
}
