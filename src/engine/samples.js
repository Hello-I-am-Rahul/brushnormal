// Mathematically accurate procedural 3D Object Space & Tangent Space sample textures.
// The ceramic vase profile is shared directly with preview3d.js so the Object Space
// normal map matches the 3D LatheGeometry 1:1 out of the box.

export function getVaseProfilePoints(segments = 48) {
  // Smooth stylized ceramic tea-vessel / vase profile (inspired by Cody Gindy's tea kettle scene)
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments; // 0 = bottom, 1 = top rim
    let r = 0.01;
    const y = (t - 0.5) * 2.1;

    if (t < 0.08) {
      // Base foot
      const k = t / 0.08;
      r = 0.04 + 0.52 * Math.sin(k * Math.PI * 0.5);
    } else if (t < 0.72) {
      // Rounded belly
      const k = (t - 0.08) / 0.64;
      r = 0.56 + 0.42 * Math.sin(k * Math.PI * 0.92) - 0.1 * k * k;
    } else if (t < 0.88) {
      // Shoulder tapering into neck
      const k = (t - 0.72) / 0.16;
      r = 0.54 - 0.18 * Math.sin(k * Math.PI * 0.5);
    } else {
      // Flared lip
      const k = (t - 0.88) / 0.12;
      r = 0.36 + 0.11 * Math.pow(k, 1.3);
    }
    pts.push({ r, y, t });
  }
  return pts;
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y) {
  let v = 0;
  let amp = 0.5;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise(x, y);
    x *= 2.03;
    y *= 2.01;
    amp *= 0.5;
  }
  return v;
}

function createCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function encodeSampleNormal(nx, ny, nz) {
  const len = Math.hypot(nx, ny, nz) || 1;
  return [
    Math.round(((nx / len) * 0.5 + 0.5) * 255),
    Math.round(((ny / len) * 0.5 + 0.5) * 255),
    Math.round(((nz / len) * 0.5 + 0.5) * 255),
  ];
}

export function generateSampleTextures(sampleName = 'vase', size = 512) {
  const nCanvas = createCanvas(size);
  const cCanvas = createCanvas(size);
  const nCtx = nCanvas.getContext('2d');
  const cCtx = cCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const cImg = cCtx.createImageData(size, size);
  const nd = nImg.data;
  const cd = cImg.data;

  if (sampleName === 'vase') {
    const profile = getVaseProfilePoints(size - 1);

    // Precompute smooth outward (nr, ny) along the lathe profile
    const profNormals = profile.map((_, i) => {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(profile.length - 1, i + 1);
      const dr = profile[i1].r - profile[i0].r;
      const dy = profile[i1].y - profile[i0].y;
      const len = Math.hypot(dy, -dr) || 1;
      return { nr: dy / len, ny: -dr / len };
    });

    for (let y = 0; y < size; y++) {
      // Canvas row 0 is UV v=1 (top of vase), row size-1 is v=0 (bottom)
      const vIdx = size - 1 - y;
      const v = vIdx / (size - 1);
      const { nr, ny } = profNormals[vIdx];

      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        const phi = u * Math.PI * 2;
        const idx = (y * size + x) * 4;

        // Seamless cylindrical noise via (cos phi, sin phi)
        const sx = Math.cos(phi) * 2.2;
        const sy = Math.sin(phi) * 2.2;
        const wobble = (fbm(sx + 3.1, v * 4.5) - 0.5) * 0.08;
        const bandRipple = Math.sin(v * Math.PI * 16) * 0.015;

        // True Object Space normal matching Three.js LatheGeometry
        const nx = (nr + bandRipple) * Math.sin(phi) + wobble * Math.cos(phi);
        const nny = ny + (fbm(sy + 7.2, v * 5.0) - 0.5) * 0.05;
        const nz = (nr + bandRipple) * Math.cos(phi) - wobble * Math.sin(phi);
        const [rN, gN, bN] = encodeSampleNormal(nx, nny, nz);
        nd[idx] = rN;
        nd[idx + 1] = gN;
        nd[idx + 2] = bN;
        nd[idx + 3] = 255;

        // Stylized warm glazed ceramic base color with cobalt band & terracotta rim
        let r = 222, g = 205, b = 178; // warm cream stoneware
        const glazeNoise = fbm(sx * 1.4 + 1.7, v * 5.2) - 0.5;
        const speckle = hash2(x * 0.7, y * 0.7) > 0.992 ? -42 : 0;

        if (v < 0.14) {
          // Raw terracotta foot
          r = 166; g = 104; b = 76;
        } else if (v > 0.16 && v < 0.21) {
          // Deep ochre stripe
          r = 198; g = 136; b = 56;
        } else if (v > 0.42 && v < 0.62) {
          // Painted cobalt teal glaze band with soft floral wave
          const wave = Math.sin(phi * 6) * 0.025 + Math.cos(phi * 3) * 0.012;
          if (v > 0.45 + wave && v < 0.59 + wave) {
            r = 56; g = 106; b = 138;
          } else {
            r = 216; g = 196; b = 164;
          }
        } else if (v > 0.86) {
          // Warm burnt-sienna rim
          r = 158; g = 88; b = 62;
        }

        const mod = glazeNoise * 26 + Math.sin(v * Math.PI) * 14 + speckle;
        // Soft vertical studio shading gradient baked subtly into albedo
        const grad = 0.88 + v * 0.16;
        cd[idx] = Math.max(0, Math.min(255, Math.round((r + mod) * grad)));
        cd[idx + 1] = Math.max(0, Math.min(255, Math.round((g + mod) * grad)));
        cd[idx + 2] = Math.max(0, Math.min(255, Math.round((b + mod) * grad)));
        cd[idx + 3] = 255;
      }
    }

    nCtx.putImageData(nImg, 0, 0);
    cCtx.putImageData(cImg, 0, 0);
    return {
      name: 'Ceramic Vase (Object Space)',
      space: 'object',
      previewMesh: 'vase',
      normalCanvas: nCanvas,
      colorCanvas: cCanvas,
    };
  }

  if (sampleName === 'sphere') {
    // True equirectangular Object Space Normal Map matching Three.js SphereGeometry
    for (let y = 0; y < size; y++) {
      const v = 1 - y / (size - 1);
      const theta = (1 - v) * Math.PI; // 0 = north pole (+Y), pi = south pole (-Y)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        const phi = u * Math.PI * 2;
        const idx = (y * size + x) * 4;

        // Three.js SphereGeometry vertices: x = -r cos(phi) sin(theta), y = r cos(theta), z = r sin(phi) sin(theta)
        const nx = -Math.cos(phi) * sinT;
        const ny = cosT;
        const nz = Math.sin(phi) * sinT;

        const bump = (fbm(nx * 2.8 + 1.1, ny * 2.8 + nz * 1.9) - 0.5) * 0.14;
        const [rN, gN, bN] = encodeSampleNormal(nx + bump, ny + bump * 0.5, nz - bump * 0.4);
        nd[idx] = rN;
        nd[idx + 1] = gN;
        nd[idx + 2] = bN;
        nd[idx + 3] = 255;

        // Stylized hand-painted peach/plum fruit palette
        const n = fbm(nx * 2.2 + 4.0, ny * 2.5 + nz * 2.2);
        const mix = Math.max(0, Math.min(1, ny * 0.5 + 0.5 + (n - 0.5) * 0.45));
        const r = 176 + mix * 58;
        const g = 72 + mix * 112;
        const b = 64 + (1 - mix) * 38;
        cd[idx] = Math.round(r);
        cd[idx + 1] = Math.round(g);
        cd[idx + 2] = Math.round(b);
        cd[idx + 3] = 255;
      }
    }

    nCtx.putImageData(nImg, 0, 0);
    cCtx.putImageData(cImg, 0, 0);
    return {
      name: 'Painted Peach (Object Space)',
      space: 'object',
      previewMesh: 'sphere',
      normalCanvas: nCanvas,
      colorCanvas: cCanvas,
    };
  }

  // Tangent-space cobblestone / stylized bevelled masonry tile
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      const row = Math.floor(v * 4);
      const uOff = u + (row % 2) * 0.5;
      const fx = ((uOff * 3) % 1) * 2 - 1;
      const fy = ((v * 4) % 1) * 2 - 1;
      const bx = Math.max(0, Math.abs(fx) - 0.68) / 0.32;
      const by = Math.max(0, Math.abs(fy) - 0.62) / 0.38;
      const stoneSeed = hash2(Math.floor(uOff * 3) % 3, row);

      let nx = 0;
      let ny = 0;
      let nz = 1;
      if (bx > 0 || by > 0) {
        nx = Math.sign(fx) * bx * 1.4;
        ny = -Math.sign(fy) * by * 1.4;
        nz = 0.65;
      }
      const grain = (fbm(u * 12, v * 12) - 0.5) * 0.25;
      nx += grain * 0.7;
      ny += (fbm(u * 12 + 5.2, v * 12 + 2.1) - 0.5) * 0.25;
      const [rN, gN, bN] = encodeSampleNormal(nx, ny, Math.max(0.15, nz));
      nd[idx] = rN;
      nd[idx + 1] = gN;
      nd[idx + 2] = bN;
      nd[idx + 3] = 255;

      const mortar = Math.max(bx, by) > 0.72;
      const shade = fbm(u * 10 + stoneSeed * 4, v * 10);
      if (mortar) {
        cd[idx] = 66;
        cd[idx + 1] = 62;
        cd[idx + 2] = 58;
      } else {
        const warm = stoneSeed * 30 - 15;
        cd[idx] = Math.max(0, Math.min(255, Math.round(138 + warm + shade * 42)));
        cd[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + warm * 0.6 + shade * 36)));
        cd[idx + 2] = Math.max(0, Math.min(255, Math.round(118 - warm * 0.5 + shade * 32)));
      }
      cd[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);
  return {
    name: 'Stone Tile (Tangent Space)',
    space: 'tangent',
    previewMesh: 'cube',
    normalCanvas: nCanvas,
    colorCanvas: cCanvas,
  };
}
