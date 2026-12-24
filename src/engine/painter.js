// Synchronized Painterly Normal & Base Color Engine
// Inspired by Cody Gindy's Object Space Normal Map painting technique:
// 1. Computes an edge-aware local flow field (structure tensor)
// 2. Optionally applies a synchronized oriented Kuwahara faceting pass
// 3. Stamps layered procedural brush strokes (coarse -> fine) sampling ONE normal
//    and ONE matching base color per stroke so both maps stay 1:1 aligned
// 4. Adds optional impasto bristle micro-normals, normal tilt jitter, and HSL color jitter
// 5. Re-normalizes every normal vector to unit length and dilates UV island margins

import { createBrushLibrary } from './brushes.js';

const brushes = createBrushLibrary();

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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function normalizeVec(x, y, z, isTangent) {
  let nz = isTangent ? Math.max(0.06, z) : z;
  const len = Math.hypot(x, y, nz);
  if (len < 1e-6) return [0, 0, 1];
  return [x / len, y / len, nz / len];
}

// Fast RGB <-> HSL for painterly per-stroke color jitter
function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

export function extractBuffers(normalImageData, colorImageData) {
  const w = normalImageData.width;
  const h = normalImageData.height;
  const n = w * h;
  const normals = new Float32Array(n * 3);
  const mask = new Uint8Array(n); // 1 = valid UV pixel, 0 = empty margin
  const colors = colorImageData ? new Float32Array(n * 3) : null;
  const nd = normalImageData.data;
  const cd = colorImageData ? colorImageData.data : null;

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const a = nd[p + 3];
    mask[i] = a > 16 ? 1 : 0;
    const nx = (nd[p] / 255) * 2 - 1;
    const ny = (nd[p + 1] / 255) * 2 - 1;
    const nz = (nd[p + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[i * 3] = nx / len;
    normals[i * 3 + 1] = ny / len;
    normals[i * 3 + 2] = nz / len;

    if (colors && cd) {
      colors[i * 3] = cd[p] / 255;
      colors[i * 3 + 1] = cd[p + 1] / 255;
      colors[i * 3 + 2] = cd[p + 2] / 255;
    }
  }

  return { w, h, normals, colors, mask };
}

export function buffersToImageData(w, h, normals, colors, mask, isTangent) {
  const nImg = new ImageData(w, h);
  const nd = nImg.data;
  const cImg = colors ? new ImageData(w, h) : null;
  const cd = cImg ? cImg.data : null;

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const [nx, ny, nz] = normalizeVec(
      normals[i * 3],
      normals[i * 3 + 1],
      normals[i * 3 + 2],
      isTangent
    );
    nd[p] = Math.round(clamp01(nx * 0.5 + 0.5) * 255);
    nd[p + 1] = Math.round(clamp01(ny * 0.5 + 0.5) * 255);
    nd[p + 2] = Math.round(clamp01(nz * 0.5 + 0.5) * 255);
    nd[p + 3] = mask[i] ? 255 : 0;

    if (cd && colors) {
      cd[p] = Math.round(clamp01(colors[i * 3]) * 255);
      cd[p + 1] = Math.round(clamp01(colors[i * 3 + 1]) * 255);
      cd[p + 2] = Math.round(clamp01(colors[i * 3 + 2]) * 255);
      cd[p + 3] = mask[i] ? 255 : 0;
    }
  }
  return { normalImageData: nImg, colorImageData: cImg };
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const inv = 1 / (r * 2 + 1);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += src[row + Math.max(0, Math.min(w - 1, k))];
    }
    tmp[row] = sum * inv;
    for (let x = 1; x < w; x++) {
      const add = Math.min(w - 1, x + r);
      const sub = Math.max(0, x - r - 1);
      sum += src[row + add] - src[row + sub];
      tmp[row + x] = sum * inv;
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
    }
    out[x] = sum * inv;
    for (let y = 1; y < h; y++) {
      const add = Math.min(h - 1, y + r);
      const sub = Math.max(0, y - r - 1);
      sum += tmp[add * w + x] - tmp[sub * w + x];
      out[y * w + x] = sum * inv;
    }
  }
  return out;
}

// Compute structure tensor from normal vectors (+ optional color luminance)
export function computeFlowField(w, h, normals, colors) {
  const n = w * h;
  const jxx = new Float32Array(n);
  const jxy = new Float32Array(n);
  const jyy = new Float32Array(n);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = (i - 1) * 3;
      const r = (i + 1) * 3;
      const u = (i - w) * 3;
      const d = (i + w) * 3;

      const dnx = (normals[r] - normals[l]) * 0.5;
      const dny = (normals[r + 1] - normals[l + 1]) * 0.5;
      const dnz = (normals[r + 2] - normals[l + 2]) * 0.5;

      const dmx = (normals[d] - normals[u]) * 0.5;
      const dmy = (normals[d + 1] - normals[u + 1]) * 0.5;
      const dmz = (normals[d + 2] - normals[u + 2]) * 0.5;

      let gxx = dnx * dnx + dny * dny + dnz * dnz;
      let gyy = dmx * dmx + dmy * dmy + dmz * dmz;
      let gxy = dnx * dmx + dny * dmy + dnz * dmz;

      if (colors) {
        const lumL = colors[l] * 0.299 + colors[l + 1] * 0.587 + colors[l + 2] * 0.114;
        const lumR = colors[r] * 0.299 + colors[r + 1] * 0.587 + colors[r + 2] * 0.114;
        const lumU = colors[u] * 0.299 + colors[u + 1] * 0.587 + colors[u + 2] * 0.114;
        const lumD = colors[d] * 0.299 + colors[d + 1] * 0.587 + colors[d + 2] * 0.114;
        const cx = (lumR - lumL) * 0.7;
        const cy = (lumD - lumU) * 0.7;
        gxx += cx * cx;
        gyy += cy * cy;
        gxy += cx * cy;
      }

      jxx[i] = gxx;
      jxy[i] = gxy;
      jyy[i] = gyy;
    }
  }

  const blurR = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  const sxx = boxBlur(jxx, w, h, blurR);
  const sxy = boxBlur(jxy, w, h, blurR);
  const syy = boxBlur(jyy, w, h, blurR);

  const angle = new Float32Array(n); // tangent direction along contours
  const edge = new Float32Array(n);  // 0..1 edge strength

  let maxE = 0.0001;
  for (let i = 0; i < n; i++) {
    const trace = sxx[i] + syy[i];
    if (trace > maxE) maxE = trace;
  }

  for (let i = 0; i < n; i++) {
    const a = sxx[i];
    const b = sxy[i];
    const c = syy[i];
    // Minor eigenvector (tangent direction perpendicular to gradient)
    const diff = a - c;
    const rad = Math.hypot(diff, 2 * b);
    const eigMin = 0.5 * (a + c - rad);
    const vx = -b;
    const vy = a - eigMin;
    // Rotate smoothly so flat areas keep a cohesive slight diagonal brushstroke angle
    if (rad < 1e-6) {
      angle[i] = -0.35;
    } else {
      angle[i] = Math.atan2(vy, vx);
    }
    edge[i] = clamp01(Math.sqrt((a + c) / (maxE * 0.42)));
  }

  return { angle, edge };
}

// Synchronized bilateral-aware Kuwahara faceting pass — selects the lowest-variance
// quadrant using the combined normal+color signal, snapping BOTH maps to matching flat
// planes while respecting `edgeBleed` so sharp color transitions (like eyes) stay crisp.
function applySynchronizedKuwahara(w, h, normals, colors, mask, radius, isTangent, edgeBleed) {
  if (radius <= 0) return { normals, colors };
  const n = w * h;
  const outN = new Float32Array(n * 3);
  const outC = colors ? new Float32Array(n * 3) : null;
  const step = radius > 5 ? 2 : 1; // keep larger radii super snappy
  const useGuard = edgeBleed < 0.99;
  const colThresh = 0.04 + Math.pow(edgeBleed, 1.55) * 0.88;
  const normThresh = 0.06 + Math.pow(edgeBleed, 1.55) * 0.9;

  const offsets = [
    [-radius, 0, -radius, 0], // top-left
    [0, radius, -radius, 0],  // top-right
    [-radius, 0, 0, radius],  // bottom-left
    [0, radius, 0, radius],   // bottom-right
  ];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p3 = idx * 3;
      const cnx = normals[p3];
      const cny = normals[p3 + 1];
      const cnz = normals[p3 + 2];
      const ccr = colors ? colors[p3] : 0;
      const ccg = colors ? colors[p3 + 1] : 0;
      const ccb = colors ? colors[p3 + 2] : 0;

      if (!mask[idx]) {
        outN[p3] = cnx;
        outN[p3 + 1] = cny;
        outN[p3 + 2] = cnz;
        if (outC && colors) {
          outC[p3] = ccr;
          outC[p3 + 1] = ccg;
          outC[p3 + 2] = ccb;
        }
        continue;
      }

      let bestVar = Infinity;
      let bnx = cnx, bny = cny, bnz = cnz;
      let bcr = ccr, bcg = ccg, bcb = ccb;

      for (let q = 0; q < 4; q++) {
        const [x0, x1, y0, y1] = offsets[q];
        let count = 0;
        let snx = 0, sny = 0, snz = 0, snSq = 0;
        let scr = 0, scg = 0, scb = 0, scSq = 0;

        for (let dy = y0; dy <= y1; dy += step) {
          const sy = Math.max(0, Math.min(h - 1, y + dy));
          const row = sy * w;
          for (let dx = x0; dx <= x1; dx += step) {
            const sx = Math.max(0, Math.min(w - 1, x + dx));
            const si = row + sx;
            if (!mask[si]) continue;
            const s3 = si * 3;
            const nx = normals[s3];
            const ny = normals[s3 + 1];
            const nz = normals[s3 + 2];

            // Skip sharply different color/normal neighbors when edgeBleed is low
            if (useGuard) {
              const dot = nx * cnx + ny * cny + nz * cnz;
              const dNorm = (1 - dot) * 0.5;
              if (dNorm > normThresh) continue;
              if (colors) {
                const dCol = Math.hypot(
                  colors[s3] - ccr,
                  colors[s3 + 1] - ccg,
                  colors[s3 + 2] - ccb
                ) * 0.57735;
                if (dCol > colThresh) continue;
              }
            }

            snx += nx;
            sny += ny;
            snz += nz;
            snSq += nx * nx + ny * ny + nz * nz;
            if (colors) {
              const r = colors[s3];
              const g = colors[s3 + 1];
              const b = colors[s3 + 2];
              scr += r;
              scg += g;
              scb += b;
              scSq += r * r + g * g + b * b;
            }
            count++;
          }
        }

        if (count === 0) continue;
        const inv = 1 / count;
        const mnx = snx * inv;
        const mny = sny * inv;
        const mnz = snz * inv;
        let variance = snSq * inv - (mnx * mnx + mny * mny + mnz * mnz);
        let mcr = ccr, mcg = ccg, mcb = ccb;
        if (colors) {
          mcr = scr * inv;
          mcg = scg * inv;
          mcb = scb * inv;
          const cVar = scSq * inv - (mcr * mcr + mcg * mcg + mcb * mcb);
          variance += cVar * 1.1;
        }

        if (variance < bestVar) {
          bestVar = variance;
          bnx = mnx;
          bny = mny;
          bnz = mnz;
          bcr = mcr;
          bcg = mcg;
          bcb = mcb;
        }
      }

      const [nnx, nny, nnz] = normalizeVec(bnx, bny, bnz, isTangent);
      outN[p3] = nnx;
      outN[p3 + 1] = nny;
      outN[p3 + 2] = nnz;
      if (outC) {
        outC[p3] = bcr;
        outC[p3 + 1] = bcg;
        outC[p3 + 2] = bcb;
      }
    }
  }

  return { normals: outN, colors: outC };
}

// Stamp a single brush stroke onto BOTH normal & color buffers simultaneously.
// Uses optional `edgeBleed` (0..1) against the original un-distorted buffers so
// sharp color transitions (e.g. character eyes) stay crisp when edgeBleed is low.
function stampStroke(params) {
  const {
    w, h, outN, outC, mask, brush,
    cx, cy, halfLen, halfWid, theta, opacity,
    snx, sny, snz, sr, sg, sb,
    bristleStrength, isTangent,
    origN, origC, refN, refC, edgeBleed = 1,
  } = params;

  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const bound = Math.ceil(Math.hypot(halfLen, halfWid)) + 1;

  const minX = Math.max(0, Math.floor(cx - bound));
  const maxX = Math.min(w - 1, Math.ceil(cx + bound));
  const minY = Math.max(0, Math.floor(cy - bound));
  const maxY = Math.min(h - 1, Math.ceil(cy + bound));

  const bw = brush.w;
  const bh = brush.h;
  const alphaArr = brush.alpha;
  const gxArr = brush.gradX;
  const gyArr = brush.gradY;

  const invLen = 1 / Math.max(1, halfLen);
  const invWid = 1 / Math.max(1, halfWid);

  const useEdgeLock = edgeBleed < 0.995 && origN && refN;
  const thresh = 0.032 + Math.pow(edgeBleed, 1.65) * 0.9;
  const feather = thresh * 0.45 + 0.012;
  const maxDist = thresh + feather;

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const row = y * w;
    for (let x = minX; x <= maxX; x++) {
      const idx = row + x;
      if (!mask[idx]) continue;
      const dx = x - cx;

      // Local brush coords (-1..1)
      const lx = (dx * cosT + dy * sinT) * invLen;
      const ly = (-dx * sinT + dy * cosT) * invWid;
      if (lx < -1 || lx > 1 || ly < -1 || ly > 1) continue;

      const bx = Math.round((lx * 0.5 + 0.5) * (bw - 1));
      const by = Math.round((ly * 0.5 + 0.5) * (bh - 1));
      const bi = by * bw + bx;
      let a = alphaArr[bi] * opacity;
      if (a <= 0.015) continue;

      const p3 = idx * 3;

      // Color & normal transition lock — prevents paint strokes from crossing sharp boundaries
      if (useEdgeLock) {
        let dist = 0;
        if (origC && refC) {
          const dr = origC[p3] - refC[0];
          const dg = origC[p3 + 1] - refC[1];
          const db = origC[p3 + 2] - refC[2];
          dist = Math.hypot(dr, dg, db) * 0.57735;
        }
        const dotN = origN[p3] * refN[0] + origN[p3 + 1] * refN[1] + origN[p3 + 2] * refN[2];
        const dNorm = Math.max(0, (1 - dotN) * 0.5);
        dist = origC && refC ? Math.max(dist, dNorm * 0.7) : dNorm;

        if (dist >= maxDist) continue;
        if (dist > thresh) {
          const t = (dist - thresh) / feather;
          a *= 1 - t * t * (3 - 2 * t);
          if (a <= 0.015) continue;
        }
      }

      // Compute optional bristle/impasto micro-normal relief rotated into stroke space
      let rnx = snx;
      let rny = sny;
      let rnz = snz;
      if (bristleStrength > 0.001) {
        const bgx = gxArr[bi];
        const bgy = gyArr[bi];
        const tx = (bgx * cosT - bgy * sinT) * bristleStrength;
        const ty = (bgx * sinT + bgy * cosT) * bristleStrength;
        rnx += tx;
        rny -= ty; // canvas Y points down, normal Y points up
        const len = Math.hypot(rnx, rny, rnz) || 1;
        rnx /= len;
        rny /= len;
        rnz /= len;
      }

      const invA = 1 - a;
      const bnx = outN[p3] * invA + rnx * a;
      const bny = outN[p3 + 1] * invA + rny * a;
      const bnz = outN[p3 + 2] * invA + rnz * a;
      const [nnx, nny, nnz] = normalizeVec(bnx, bny, bnz, isTangent);
      outN[p3] = nnx;
      outN[p3 + 1] = nny;
      outN[p3 + 2] = nnz;

      if (outC) {
        outC[p3] = outC[p3] * invA + sr * a;
        outC[p3 + 1] = outC[p3 + 1] * invA + sg * a;
        outC[p3 + 2] = outC[p3 + 2] * invA + sb * a;
      }
    }
  }
}

function jitterNormal(nx, ny, nz, amount, rng, isTangent) {
  if (amount <= 0.001) return [nx, ny, nz];
  const s = amount * 0.42;
  const jx = nx + (rng() * 2 - 1) * s;
  const jy = ny + (rng() * 2 - 1) * s;
  const jz = nz + (rng() * 2 - 1) * (isTangent ? s * 0.35 : s);
  return normalizeVec(jx, jy, jz, isTangent);
}

function jitterColor(r, g, b, amount, rng) {
  if (amount <= 0.001) return [r, g, b];
  const [h, s, l] = rgbToHsl(r, g, b);
  const nh = (h + (rng() * 2 - 1) * amount * 0.045 + 1) % 1;
  const ns = clamp01(s + (rng() * 2 - 1) * amount * 0.16);
  const nl = clamp01(l + (rng() * 2 - 1) * amount * 0.13);
  return hslToRgb(nh, ns, nl);
}

// Dilate UV island edges outward so Blender sampling never picks up seam bleed
function dilateMargins(w, h, normals, colors, mask, iterations) {
  if (iterations <= 0) return;
  let hasEmpty = false;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) {
      hasEmpty = true;
      break;
    }
  }
  if (!hasEmpty) return;

  const filled = new Uint8Array(mask);
  const nextFilled = new Uint8Array(mask);
  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];

  for (let it = 0; it < iterations; it++) {
    let changed = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (filled[idx]) continue;

        let snx = 0, sny = 0, snz = 0;
        let scr = 0, scg = 0, scb = 0;
        let cnt = 0;

        for (let d = 0; d < 8; d++) {
          const nx = x + dirs[d][0];
          const ny = y + dirs[d][1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (!filled[ni]) continue;
          const n3 = ni * 3;
          snx += normals[n3];
          sny += normals[n3 + 1];
          snz += normals[n3 + 2];
          if (colors) {
            scr += colors[n3];
            scg += colors[n3 + 1];
            scb += colors[n3 + 2];
          }
          cnt++;
        }

        if (cnt > 0) {
          const p3 = idx * 3;
          const len = Math.hypot(snx, sny, snz) || 1;
          normals[p3] = snx / len;
          normals[p3 + 1] = sny / len;
          normals[p3 + 2] = snz / len;
          if (colors) {
            colors[p3] = scr / cnt;
            colors[p3 + 1] = scg / cnt;
            colors[p3 + 2] = scb / cnt;
          }
          nextFilled[idx] = 1;
          changed = true;
        }
      }
    }
    filled.set(nextFilled);
    if (!changed) break;
  }
}

export function processPainterlyTextures(sourceBuffers, settings) {
  const t0 = performance.now();
  const { w, h, mask } = sourceBuffers;
  const isTangent = settings.space === 'tangent';
  const rng = mulberry32(settings.seed || 42);
  const brush = brushes[settings.brushType] || brushes.oil;

  const edgeBleed = (settings.edgeBleed ?? 35) / 100;

  // Stage 1: Oriented / Synchronized bilateral-aware Kuwahara faceting
  const kuwRadius = Math.round((settings.facetStrength / 100) * Math.max(2, Math.min(w, h) * 0.014));
  const faceted = applySynchronizedKuwahara(
    w, h,
    sourceBuffers.normals,
    sourceBuffers.colors,
    mask,
    kuwRadius,
    isTangent,
    edgeBleed
  );

  // Source to sample strokes from (keeps forms coherent & faceted)
  const sampleN = faceted.normals;
  const sampleC = faceted.colors;

  // Output starts from the faceted base (smooth painterly underpainting)
  const outN = new Float32Array(sampleN);
  const outC = sampleC ? new Float32Array(sampleC) : null;

  // Stage 2: Edge / flow direction field
  const flow = computeFlowField(w, h, sampleN, sampleC);

  // Stage 3: Coarse-to-fine synchronized brush strokes
  const baseScale = Math.min(w, h);
  const userBrushFrac = 0.016 + (settings.brushSize / 100) * 0.068; // 1.6%..8.4% of min dim
  const densityMult = 0.25 + (settings.strokeDensity / 100) * 1.9;
  const flowFollow = settings.flowStrength / 100;
  const normalJitter = settings.normalJitter / 100;
  const colorJitter = settings.colorJitter / 100;
  const bristleStrength = (settings.bristleRelief / 100) * 2.4;
  const detailProtect = settings.detailProtect / 100;
  const aspect = 1.95; // stroke length / width ratio

  const layers = [
    { scale: 1.0,  edgeMin: 0.0,  edgeMax: 1.0, opacity: 0.88, densityFactor: 0.55 },
    { scale: 0.56, edgeMin: 0.0,  edgeMax: 1.0, opacity: 0.84, densityFactor: 0.72 },
    { scale: 0.30, edgeMin: 0.22, edgeMax: 1.0, opacity: 0.80, densityFactor: 0.95 },
  ];

  let totalStrokes = 0;

  if (settings.strokeDensity > 0) {
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const halfWid = Math.max(2, baseScale * userBrushFrac * layer.scale * 0.5);
      const halfLen = halfWid * aspect;
      const stride = Math.max(3, halfWid * 1.38 / Math.sqrt(densityMult * layer.densityFactor));

      // Collect candidate points on a jittered grid so coverage is even with no gaps
      const candidates = [];
      for (let gy = stride * 0.5; gy < h; gy += stride) {
        for (let gx = stride * 0.5; gx < w; gx += stride) {
          const cx = gx + (rng() - 0.5) * stride * 0.95;
          const cy = gy + (rng() - 0.5) * stride * 0.95;
          const ix = Math.max(0, Math.min(w - 1, Math.round(cx)));
          const iy = Math.max(0, Math.min(h - 1, Math.round(cy)));
          const idx = iy * w + ix;
          if (!mask[idx]) continue;

          const e = flow.edge[idx];
          if (li === 2 && e < layer.edgeMin * (1 - detailProtect * 0.45)) continue;
          if (li === 0 && detailProtect > 0.6 && e > 0.82 && rng() < detailProtect * 0.7) continue;

          candidates.push({ cx, cy, idx, e });
        }
      }

      // Fisher-Yates shuffle so overlapping strokes look organic, never scanline-ordered
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = tmp;
      }

      for (let i = 0; i < candidates.length; i++) {
        const { cx, cy, idx } = candidates[i];
        const p3 = idx * 3;
        const rawTheta = flow.angle[idx];
        const randomAngle = (rng() * 2 - 1) * Math.PI * 0.5;
        const jitterAngle = (rng() * 2 - 1) * 0.24;
        const theta = rawTheta * flowFollow + randomAngle * (1 - flowFollow) + jitterAngle;

        // Sample ONE normal and ONE color at stroke center (Cody Gindy facet snapping)
        const [snx, sny, snz] = jitterNormal(
          sampleN[p3], sampleN[p3 + 1], sampleN[p3 + 2],
          normalJitter, rng, isTangent
        );

        let sr = 0, sg = 0, sb = 0;
        if (sampleC) {
          [sr, sg, sb] = jitterColor(
            sampleC[p3], sampleC[p3 + 1], sampleC[p3 + 2],
            colorJitter, rng
          );
        }

        const origN = sourceBuffers.normals;
        const origC = sourceBuffers.colors;
        const refN = [origN[p3], origN[p3 + 1], origN[p3 + 2]];
        const refC = origC ? [origC[p3], origC[p3 + 1], origC[p3 + 2]] : null;

        const sizeVar = 0.8 + rng() * 0.42;
        stampStroke({
          w, h, outN, outC, mask, brush,
          cx, cy,
          halfLen: halfLen * sizeVar,
          halfWid: halfWid * sizeVar,
          theta,
          opacity: layer.opacity * (0.85 + rng() * 0.15),
          snx, sny, snz, sr, sg, sb,
          bristleStrength,
          isTangent,
          origN,
          origC,
          refN,
          refC,
          edgeBleed,
        });
        totalStrokes++;
      }
    }
  }

  // Stage 4: Subtle margin padding for clean UV seams in Blender
  if (settings.marginPad > 0) {
    dilateMargins(w, h, outN, outC, mask, Math.round(settings.marginPad));
  }

  const outImages = buffersToImageData(w, h, outN, outC, mask, isTangent);
  const elapsedMs = Math.round(performance.now() - t0);

  return {
    normals: outN,
    colors: outC,
    mask,
    w,
    h,
    ...outImages,
    stats: { strokes: totalStrokes, elapsedMs },
  };
}

// Manual brush stamp helper for interactive painting directly on the texture
export function applyManualStroke(targetState, opts) {
  const { w, h, normals, colors, mask } = targetState;
  const brush = brushes[opts.brushType] || brushes.oil;
  const isTangent = opts.space === 'tangent';
  const rng = mulberry32(Math.floor(opts.cx * 97 + opts.cy * 53 + Date.now()) >>> 0);

  const [snx, sny, snz] = jitterNormal(
    opts.pickNormal[0], opts.pickNormal[1], opts.pickNormal[2],
    opts.normalJitter / 100, rng, isTangent
  );
  const [sr, sg, sb] = jitterColor(
    opts.pickColor[0], opts.pickColor[1], opts.pickColor[2],
    opts.colorJitter / 100, rng
  );

  const halfWid = Math.max(3, opts.radius);
  const halfLen = halfWid * 1.9;

  stampStroke({
    w, h,
    outN: normals,
    outC: colors,
    mask,
    brush,
    cx: opts.cx,
    cy: opts.cy,
    halfLen,
    halfWid,
    theta: opts.theta,
    opacity: opts.opacity,
    snx, sny, snz, sr, sg, sb,
    bristleStrength: (opts.bristleRelief / 100) * 2.4,
    isTangent,
    origN: opts.origN,
    origC: opts.origC,
    refN: opts.pickNormal,
    refC: opts.pickColor,
    edgeBleed: opts.edgeBleed !== undefined ? opts.edgeBleed / 100 : 1,
  });

  return buffersToImageData(w, h, normals, colors, mask, isTangent);
}
