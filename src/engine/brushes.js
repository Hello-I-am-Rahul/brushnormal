// Procedural painterly brush alpha and impasto height-map generators.
// Each brush stores:
//   size: width/height (w, h)
//   alpha: Float32Array (0..1 coverage mask)
//   gradX, gradY: Float32Array (normalized height-field slope for impasto bristle relief)

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBrush(w, h, drawFn) {
  const alpha = new Float32Array(w * h);
  const height = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1; // -1..1 across width
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1; // -1..1 along length
      const { a, z } = drawFn(nx, ny, x, y, w, h);
      const idx = y * w + x;
      alpha[idx] = Math.max(0, Math.min(1, a));
      height[idx] = Math.max(0, Math.min(1, z));
    }
  }

  // Compute height gradient (used for subtle impasto bristle normal perturbation)
  const gradX = new Float32Array(w * h);
  const gradY = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      gradX[idx] = (height[idx + 1] - height[idx - 1]) * 0.5;
      gradY[idx] = (height[idx + w] - height[idx - w]) * 0.5;
    }
  }

  return { w, h, alpha, height, gradX, gradY };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function make1DNoise(count, seed) {
  const rng = mulberry32(seed);
  const arr = new Float32Array(count);
  for (let i = 0; i < count; i++) arr[i] = rng();
  // Smooth lightly so bristles feel cohesive
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const prev = arr[Math.max(0, i - 1)];
    const cur = arr[i];
    const next = arr[Math.min(count - 1, i + 1)];
    out[i] = prev * 0.22 + cur * 0.56 + next * 0.22;
  }
  return out;
}

export function createBrushLibrary() {
  const W = 96;
  const H = 48;

  // Flat Oil Brush — clean flat rectangular body, tapered dry ends, subtle bristles
  const bOil = make1DNoise(H, 101);
  const oil = buildBrush(W, H, (nx, ny, x, y) => {
    const bristle = bOil[y];
    const endTaper = 1 - smoothstep(0.62, 1.0, Math.abs(nx));
    const sideMask = 1 - smoothstep(0.68, 0.98, Math.abs(ny) + (bristle - 0.5) * 0.18);
    // Dry bristle streaks near the trailing/leading edges
    const dryBreakup = Math.abs(nx) > 0.45 ? smoothstep(0.08, 0.58, bristle + (1 - Math.abs(nx)) * 0.55) : 1;
    const ridge = Math.sin(ny * 28 + bristle * 3.1) * 0.22 + bristle * 0.55 + 0.23;
    const a = endTaper * sideMask * (0.72 + 0.28 * bristle) * dryBreakup;
    const z = a * ridge;
    return { a: smoothstep(0.08, 0.5, a), z };
  });

  // Heavy Impasto / Palette Knife — thick buttery slab with raised paint edges
  const bImp = make1DNoise(H, 207);
  const impasto = buildBrush(W, H, (nx, ny, x, y) => {
    const br = bImp[y];
    const roundedBox = Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 3.4);
    const body = 1 - smoothstep(0.45, 0.98, roundedBox + (br - 0.5) * 0.14);
    // Thick pooled ridges at the outer edges of the stroke (classic oil paint rim)
    const rim = Math.exp(-Math.pow((Math.abs(ny) - 0.62) / 0.22, 2)) * 0.45;
    const center = Math.sin(ny * 18 + nx * 1.4) * 0.16 + br * 0.36;
    const z = body * Math.min(1, 0.45 + rim + center);
    return { a: smoothstep(0.05, 0.35, body), z };
  });

  // Soft Gouache — rounder, opaque matte dab with gentle organic edge wobble
  const bGou = make1DNoise(H, 313);
  const gouache = buildBrush(W, H, (nx, ny, x, y) => {
    const br = bGou[y];
    const dist = Math.hypot(nx * 0.98, ny * 1.04) + (br - 0.5) * 0.12;
    const a = 1 - smoothstep(0.62, 0.98, dist);
    const z = a * (0.55 + Math.cos(ny * 3.1) * 0.2 + br * 0.25);
    return { a: smoothstep(0.06, 0.48, a), z };
  });

  // Dry Bristle — expressive broken streaks, great for top painterly accent passes
  const bDry = make1DNoise(H, 419);
  const bDryX = make1DNoise(W, 421);
  const dry = buildBrush(W, H, (nx, ny, x, y) => {
    const br = bDry[y];
    const bx = bDryX[x];
    const env = (1 - smoothstep(0.55, 1.0, Math.abs(nx))) * (1 - smoothstep(0.62, 1.0, Math.abs(ny)));
    const fibers = smoothstep(0.26, 0.72, br + (1 - Math.abs(nx)) * 0.32 - (1 - bx) * 0.18);
    const a = env * fibers;
    const z = a * (0.35 + br * 0.65);
    return { a, z };
  });

  return { oil, impasto, gouache, dry };
}

export const BRUSH_LABELS = {
  oil: 'Flat Oil',
  impasto: 'Impasto Knife',
  gouache: 'Soft Gouache',
  dry: 'Dry Bristle',
};
