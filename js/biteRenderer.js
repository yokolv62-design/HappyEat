// Core 3D Photorealistic Bite-by-Bite Pixel & Offscreen Renderer
// 1:1 Web Canvas 2D + TypedArray port of Phase 1 approved 8-layer pipeline:
//   1. Open-back 5-tooth human dental-arch SDF (edge-inward, zero center holes)
//   2. Plump 3D cross-section cliff wall + depth-foreshortened inner UV pull
//   3. 3-point macro studio food lighting (warm key + bounce reflector fill + SSS)
//   4. Dual-light Blinn-Phong wet specular glints + crispy bottom crust sliver
//   5. Jagged outer crust fracture rim + overhang shadow + Tanghulu spiderweb cracks
//   6. Dynamic two-layer contact shadow updated incrementally per bite
//   7. Physical under-structures: charred bamboo sticks & Voronoi silver foil + chili oil
//   8. Real-cropped polygonal crumb sprites + warm table oil sheen + dirty-rect updates (<10ms)

export const WORK_SIZE = 448;
export const REF_SIZE = 640;
export const SCALE = WORK_SIZE / REF_SIZE; // 0.7 exact

// Macro Food Photography 3-Point Studio Lighting (matching bg_table.webp upper-left sunbeams)
function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

const LIGHT_KEY = norm3(-0.62, -0.58, 0.53);
const LIGHT_FILL = norm3(0.58, 0.45, 0.68);
const VIEW_DIR = norm3(0.05, 0.18, 0.982);
const HALF_KEY = norm3(LIGHT_KEY[0] + VIEW_DIR[0], LIGHT_KEY[1] + VIEW_DIR[1], LIGHT_KEY[2] + VIEW_DIR[2]);
const HALF_FILL = norm3(LIGHT_FILL[0] + VIEW_DIR[0], LIGHT_FILL[1] + VIEW_DIR[1], LIGHT_FILL[2] + VIEW_DIR[2]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0 + 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic PRNG (Mulberry32)
export function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =============================================================================
// Fast Procedural Value Noise, fBm & Separable O(1) Box Blur
// =============================================================================

function makeValueNoise2D(w, h, scale, seed) {
  const rng = createRng(seed);
  const gw = Math.max(2, Math.ceil(w / scale) + 2);
  const gh = Math.max(2, Math.ceil(h / scale) + 2);
  const grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng() * 2 - 1;
  }

  const out = new Float32Array(w * h);
  const invScale = 1 / scale;
  for (let y = 0; y < h; y++) {
    const gy = y * invScale;
    const y0 = gy | 0;
    const fy = gy - y0;
    const sy = fy * fy * (3 - 2 * fy);
    const row0 = y0 * gw;
    const row1 = (y0 + 1) * gw;
    const dstRow = y * w;
    for (let x = 0; x < w; x++) {
      const gx = x * invScale;
      const x0 = gx | 0;
      const fx = gx - x0;
      const sx = fx * fx * (3 - 2 * fx);
      const v00 = grid[row0 + x0];
      const v10 = grid[row0 + x0 + 1];
      const v01 = grid[row1 + x0];
      const v11 = grid[row1 + x0 + 1];
      const top = v00 + (v10 - v00) * sx;
      const bot = v01 + (v11 - v01) * sx;
      out[dstRow + x] = top + (bot - top) * sy;
    }
  }
  return out;
}

function makeFbm2D(w, h, octaves, seed) {
  const out = new Float32Array(w * h);
  let totalW = 0;
  for (let o = 0; o < octaves.length; o++) {
    const [sc, wt] = octaves[o];
    const layer = makeValueNoise2D(w, h, sc, seed + o * 131);
    for (let i = 0; i < out.length; i++) {
      out[i] += layer[i] * wt;
    }
    totalW += wt;
  }
  const inv = 1 / (totalW || 1);
  for (let i = 0; i < out.length; i++) {
    out[i] *= inv;
  }
  return out;
}

// Fast 2-pass separable running-sum box blur on full Float32Array
function boxBlurFull(src, w, h, radius, passes = 2) {
  const r = Math.max(1, Math.round(radius));
  let cur = new Float32Array(src);
  let tmp = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);

  for (let p = 0; p < passes; p++) {
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = cur[row] * (r + 1);
      for (let k = 1; k <= r; k++) {
        sum += cur[row + (k < w ? k : w - 1)];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum * inv;
        const addX = x + r + 1;
        const subX = x - r;
        sum += cur[row + (addX < w ? addX : w - 1)] - cur[row + (subX >= 0 ? subX : 0)];
      }
    }
    // Vertical pass
    for (let x = 0; x < w; x++) {
      let sum = tmp[x] * (r + 1);
      for (let k = 1; k <= r; k++) {
        sum += tmp[(k < h ? k : h - 1) * w + x];
      }
      for (let y = 0; y < h; y++) {
        cur[y * w + x] = sum * inv;
        const addY = y + r + 1;
        const subY = y - r;
        sum += tmp[(addY < h ? addY : h - 1) * w + x] - tmp[(subY >= 0 ? subY : 0) * w + x];
      }
    }
  }
  return cur;
}

// Ultra-fast dirty-rect separable blur into reusable scratch buffers (for <1ms biteSdf smoothing!)
function boxBlurRect(src, dst, tmp, w, h, x0, y0, x1, y1, radius, clampMax) {
  const r = Math.max(1, Math.round(radius));
  const inv = 1 / (2 * r + 1);
  const rx0 = Math.max(0, x0 - r);
  const ry0 = Math.max(0, y0 - r);
  const rx1 = Math.min(w - 1, x1 + r);
  const ry1 = Math.min(h - 1, y1 + r);

  // Horizontal pass
  for (let y = ry0; y <= ry1; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const sx = clamp(rx0 + k, 0, w - 1);
      const v = src[row + sx];
      sum += v > clampMax ? clampMax : v;
    }
    for (let x = rx0; x <= rx1; x++) {
      tmp[row + x] = sum * inv;
      const ax = x + r + 1 < w ? x + r + 1 : w - 1;
      const sx = x - r >= 0 ? x - r : 0;
      const va = src[row + ax];
      const vs = src[row + sx];
      sum += (va > clampMax ? clampMax : va) - (vs > clampMax ? clampMax : vs);
    }
  }

  // Vertical pass
  for (let x = x0; x <= x1; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const sy = clamp(y0 + k, ry0, ry1);
      sum += tmp[sy * w + x];
    }
    for (let y = y0; y <= y1; y++) {
      dst[y * w + x] = sum * inv;
      const ay = y + r + 1 <= ry1 ? y + r + 1 : ry1;
      const sy = y - r >= ry0 ? y - r : ry0;
      sum += tmp[ay * w + x] - tmp[sy * w + x];
    }
  }
}

// Shared dummy buffers so V8 JIT keeps inner pixel loops 100% monomorphic (zero null-vs-TypedArray deopts!)
const DUMMY_F32 = new Float32Array(1);
const DUMMY_U8 = new Uint8ClampedArray(4);

// Shared 256-entry LUTs for depth stretch & macro wall elevation (zero Math.pow in inner pixel loop!)
const LUT_DEPTH_STRETCH = new Float32Array(256);
const LUT_NZ_MACRO = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  LUT_DEPTH_STRETCH[i] = Math.pow(1 - t, 1.3);
  LUT_NZ_MACRO[i] = 0.36 + 0.54 * Math.pow(t, 0.85);
}

function buildSpecularLuts(shin) {
  const lutK = new Float32Array(256);
  const lutF = new Float32Array(256);
  const shinFill = shin * 1.15;
  const shinHi = shin * 3.0;
  const shinHiF = shin * 3.2;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    lutK[i] = Math.pow(x, shin) + Math.pow(x, shinHi) * 0.75;
    lutF[i] = Math.pow(x, shinFill) * 0.55 + Math.pow(x, shinHiF) * 0.45;
  }
  return { lutK, lutF };
}

// Cached shared noise fields (generated once across all 5 dishes -> ~6ms total startup!)
let SHARED_NOISE = null;
function getSharedNoise() {
  if (SHARED_NOISE) return SHARED_NOISE;
  const W = WORK_SIZE;
  SHARED_NOISE = {
    tear: makeFbm2D(W, W, [[40 * SCALE, 0.5], [16 * SCALE, 0.32], [6 * SCALE, 0.18]], 42),
    jagged: makeFbm2D(W, W, [[16 * SCALE, 0.45], [7 * SCALE, 0.35], [3 * SCALE, 0.2]], 119),
    grain: makeFbm2D(W, W, [[10 * SCALE, 0.55], [4 * SCALE, 0.45]], 241),
  };
  return SHARED_NOISE;
}

// =============================================================================
// Pre-Baked Physical Under-Structures (Bamboo Sticks & Voronoi Silver Foil!)
// =============================================================================

function bakeBambooSticks(sticks, charredTip, seed) {
  const W = WORK_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = W;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(W, W);
  const dst = imgData.data;

  const shCanvas = document.createElement("canvas");
  shCanvas.width = W;
  shCanvas.height = W;
  const shCtx = shCanvas.getContext("2d");
  const shData = shCtx.createImageData(W, W);
  const shDst = shData.data;

  const grainNoise = makeValueNoise2D(W, W, 28 * SCALE, seed);
  const oilMottle = makeFbm2D(W, W, [[36 * SCALE, 0.6], [12 * SCALE, 0.4]], seed + 55);

  const stickAlphaBuf = new Float32Array(W * W);

  for (let si = 0; si < sticks.length; si++) {
    const st = sticks[si];
    const x0 = st.p0[0] * SCALE;
    const y0 = st.p0[1] * SCALE;
    const x1 = st.p1[0] * SCALE;
    const y1 = st.p1[1] * SCALE;
    const rStart = (st.rStart || 5.8) * SCALE;
    const rEnd = (st.rEnd || 3.2) * SCALE;

    const vx = x1 - x0;
    const vy = y1 - y0;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const nx = -uy;
    const ny = ux;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - rStart - 22));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + rStart + 22));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - rStart - 22));
    const maxY = Math.min(W - 1, Math.ceil(Math.max(y0, y1) + rStart + 22));

    const nDotK = nx * LIGHT_KEY[0] + ny * LIGHT_KEY[1];
    const nDotF = nx * LIGHT_FILL[0] + ny * LIGHT_FILL[1];
    const nDotHK = nx * HALF_KEY[0] + ny * HALF_KEY[1];

    const shOffX = 8 * SCALE;
    const shOffY = 10 * SCALE;

    for (let y = minY; y <= maxY; y++) {
      const row = y * W;
      for (let x = minX; x <= maxX; x++) {
        // 1. Cast shadow onto walnut table
        const shS = (x - shOffX - x0) * ux + (y - shOffY - y0) * uy;
        if (shS >= 0 && shS <= len) {
          const tSh = shS / len;
          const radSh = (rStart * (1 - tSh) + rEnd * tSh) * (0.14 + 0.86 * smoothstep(1.0, 0.91, tSh));
          const shR = Math.abs((x - shOffX - x0) * nx + (y - shOffY - y0) * ny);
          if (shR < radSh + 5.5) {
            const sa = smoothstep(radSh + 5.2, radSh - 0.6, shR) * 0.44;
            const p4 = (row + x) * 4;
            const curA = shDst[p4 + 3] / 255;
            const outA = Math.min(1, curA + sa * (1 - curA));
            shDst[p4] = 18;
            shDst[p4 + 1] = 8;
            shDst[p4 + 2] = 3;
            shDst[p4 + 3] = (outA * 255) | 0;
          }
        }

        // 2. Cylindrical shaded bamboo body
        const s = (x - x0) * ux + (y - y0) * uy;
        if (s < 0 || s > len) continue;
        const tLen = s / len;
        const rad = (rStart * (1 - tLen) + rEnd * tLen) * (0.14 + 0.86 * smoothstep(1.0, 0.91, tLen));
        const r = (x - x0) * nx + (y - y0) * ny;
        const absR = Math.abs(r);
        if (absR > rad + 1.0) continue;

        const a = smoothstep(rad + 0.85, rad - 0.75, absR);
        if (a <= 0.004) continue;

        const idx = row + x;
        const rn = clamp(r / (rad + 1e-4), -1, 1);
        const nz = Math.sqrt(Math.max(0, 1 - rn * rn));
        const diffK = clamp(rn * nDotK + nz * LIGHT_KEY[2], 0, 1);
        const diffF = clamp(rn * nDotF + nz * LIGHT_FILL[2], 0, 1);
        const spec = Math.pow(clamp(rn * nDotHK + nz * HALF_KEY[2], 0, 1), 20);

        const g = Math.sin(r * 3.8 + grainNoise[idx] * 3.5) * 0.5 + 0.5;
        const gm = 0.88 + 0.16 * g;
        let br = 218 * gm;
        let bg = 180 * gm;
        let bb = 126 * gm;

        const om = oilMottle[idx];
        if (charredTip) {
          const charT = smoothstep(0.77, 0.97, tLen);
          const oilSt = smoothstep(0.12, 0.72, om) * smoothstep(0.15, 0.35, tLen) * 0.46;
          br = br * (1 - oilSt) + 154 * oilSt;
          bg = bg * (1 - oilSt) + 96 * oilSt;
          bb = bb * (1 - oilSt) + 48 * oilSt;
          const ck = charT * 0.85;
          br = br * (1 - ck) + 46 * ck;
          bg = bg * (1 - ck) + 26 * ck;
          bb = bb * (1 - ck) + 16 * ck;
        } else {
          const syr = smoothstep(0.28, 0.68, om) * smoothstep(0.12, 0.25, tLen) * 0.26;
          br = br * (1 - syr) + 214 * syr;
          bg = bg * (1 - syr) + 134 * syr;
          bb = bb * (1 - syr) + 44 * syr;
        }

        const lit = 0.48 + 0.56 * diffK + 0.22 * diffF;
        const fr = clamp(br * lit + spec * 255 * 0.42, 0, 255);
        const fg = clamp(bg * lit + spec * 240 * 0.42, 0, 255);
        const fb = clamp(bb * lit + spec * 208 * 0.42, 0, 255);

        const p4 = idx * 4;
        const prevA = stickAlphaBuf[idx];
        const invA = 1 - a;
        const outA = a + prevA * invA;
        if (outA > 0) {
          dst[p4] = clamp((fr * a + dst[p4] * prevA * invA) / outA, 0, 255) | 0;
          dst[p4 + 1] = clamp((fg * a + dst[p4 + 1] * prevA * invA) / outA, 0, 255) | 0;
          dst[p4 + 2] = clamp((fb * a + dst[p4 + 2] * prevA * invA) / outA, 0, 255) | 0;
          dst[p4 + 3] = clamp(outA * 255, 0, 255) | 0;
          stickAlphaBuf[idx] = outA;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  shCtx.putImageData(shData, 0, 0);

  // Add glossy amber syrup droplets clinging to Tanghulu stick
  if (!charredTip && sticks.length === 1) {
    const rng = createRng(seed + 88);
    const p0 = sticks[0].p0;
    const p1 = sticks[0].p1;
    const dropYs = [106, 138, 172, 260, 355];
    for (const dy640 of dropYs) {
      const t = (dy640 - p1[1]) / (p0[1] - p1[1]);
      const dx = (p1[0] * (1 - t) + p0[0] * t + (rng() - 0.5) * 3.5) * SCALE;
      const dy = dy640 * SCALE;
      const rr = (2.8 + rng() * 1.8) * SCALE;
      ctx.save();
      ctx.fillStyle = "rgba(228, 144, 38, 0.72)";
      ctx.strokeStyle = "rgba(255, 220, 144, 0.85)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(dx, dy, rr, rr * 1.25, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 254, 244, 0.94)";
      ctx.beginPath();
      ctx.arc(dx - rr * 0.3, dy - rr * 0.35, rr * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  return { canvas, shadowCanvas: shCanvas, stickAlpha: stickAlphaBuf };
}

function buildSquidMasks(outerRGBA, origAlpha) {
  const W = WORK_SIZE;
  const eroded = boxBlurFull(origAlpha, W, W, 26 * SCALE, 2);
  const innerBasin = new Float32Array(W * W);
  const rawSilver = new Float32Array(W * W);
  const squidBody = new Float32Array(W * W);

  const ang = (23.5 * Math.PI) / 180;
  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);
  const sqCx = 308 * SCALE;
  const sqCy = 318 * SCALE;
  const invRx = 1 / (172 * SCALE);
  const invRy = 1 / (80 * SCALE);
  const tentCx = 472 * SCALE;
  const tentCy = 392 * SCALE;
  const tentR0 = 98 * SCALE;
  const tentR1 = 40 * SCALE;

  for (let y = 0; y < W; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      const a = origAlpha[idx];
      if (a <= 0.004) continue;

      const er = eroded[idx];
      const basin = smoothstep(0.75, 0.94, er);
      innerBasin[idx] = basin;

      const p4 = idx * 4;
      const r = outerRGBA[p4];
      const g = outerRGBA[p4 + 1];
      const b = outerRGBA[p4 + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = (mx - mn) / (mx + 1e-4);
      const nearRim = smoothstep(0.96, 0.68, er);
      rawSilver[idx] = clamp(a * (1 - basin) + a * nearRim * smoothstep(0.24, 0.10, sat), 0, 1);

      // Exact scored grilled squid torso + curled tentacles mask
      const dx = x - sqCx;
      const dy = y - sqCy;
      const u = dx * cosA + dy * sinA;
      const v = -dx * sinA + dy * cosA;
      const torso = smoothstep(1.12, 0.68, Math.hypot(u * invRx, v * invRy));
      const tent = smoothstep(tentR0, tentR1, Math.hypot(x - tentCx, y - tentCy));
      squidBody[idx] = Math.max(torso, tent) * basin;
    }
  }

  const silverBlur = boxBlurFull(rawSilver, W, W, 1.4, 1);
  const silverRim = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) {
    silverRim[i] = smoothstep(0.22, 0.65, silverBlur[i]) * origAlpha[i];
  }

  return { silverRim, innerBasin, squidBody };
}

// Pre-bake 135-cell Voronoi sharp-faceted crumpled silver foil + Beer-Lambert chili oil + real garlic bits!
function bakeSquidFoilFloor(innerRGBA, innerW, innerH, innerBasin, origAlpha, seed) {
  const W = WORK_SIZE;
  const SW = W >> 1; // 224x224 half-res Voronoi -> ~3ms with grid acceleration!
  const rng = createRng(seed + 17);

  const nCells = 135;
  const ptsX = new Float32Array(nCells);
  const ptsY = new Float32Array(nCells);
  const cellNx = new Float32Array(nCells);
  const cellNy = new Float32Array(nCells);
  const cellRef = new Float32Array(nCells);

  // Spatial acceleration grid (8x8 bins)
  const GRID = 8;
  const bins = Array.from({ length: GRID * GRID }, () => []);
  for (let i = 0; i < nCells; i++) {
    ptsX[i] = -12 + rng() * (SW + 24);
    ptsY[i] = -12 + rng() * (SW + 24);
    // Box-Muller approx via sum of uniforms for crisp facet normals
    cellNx[i] = (rng() + rng() + rng() - 1.5) * 0.72;
    cellNy[i] = (rng() + rng() + rng() - 1.5) * 0.72;
    cellRef[i] = 0.65 + rng() * 0.70;
    const gx = clamp(Math.floor((ptsX[i] / SW) * GRID), 0, GRID - 1);
    const gy = clamp(Math.floor((ptsY[i] / SW) * GRID), 0, GRID - 1);
    bins[gy * GRID + gx].push(i);
  }

  const fnHalf = makeFbm2D(SW, SW, [[18, 0.55], [7, 0.45]], seed + 48);
  const metalHalf = new Float32Array(SW * SW);

  for (let y = 0; y < SW; y++) {
    const gy = clamp(Math.floor((y / SW) * GRID), 0, GRID - 1);
    const row = y * SW;
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < SW ? y + 1 : SW - 1;
    for (let x = 0; x < SW; x++) {
      const gx = clamp(Math.floor((x / SW) * GRID), 0, GRID - 1);
      let bestD = 1e9;
      let secD = 1e9;
      let bestId = 0;

      for (let by = Math.max(0, gy - 2); by <= Math.min(GRID - 1, gy + 2); by++) {
        for (let bx = Math.max(0, gx - 2); bx <= Math.min(GRID - 1, gx + 2); bx++) {
          const list = bins[by * GRID + bx];
          for (let k = 0; k < list.length; k++) {
            const ci = list[k];
            const dx = x - ptsX[ci];
            const dy = y - ptsY[ci];
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD) {
              secD = bestD;
              bestD = d2;
              bestId = ci;
            } else if (d2 < secD) {
              secD = d2;
            }
          }
        }
      }

      const edgeDist = Math.sqrt(secD) - Math.sqrt(bestD);
      const ridge = Math.exp(-((edgeDist / 1.7) ** 2));

      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < SW ? x + 1 : SW - 1;
      const fgx = (Math.abs(fnHalf[row + xp1]) - Math.abs(fnHalf[row + xm1])) * 0.5;
      const fgy = (Math.abs(fnHalf[yp1 * SW + x]) - Math.abs(fnHalf[ym1 * SW + x])) * 0.5;

      let Nx = cellNx[bestId] - fgx * 3.8;
      let Ny = cellNy[bestId] - fgy * 3.8;
      let Nz = 0.85;
      const nLen = Math.hypot(Nx, Ny, Nz) || 1;
      Nx /= nLen;
      Ny /= nLen;
      Nz /= nLen;

      const ndotlK = clamp(Nx * LIGHT_KEY[0] + Ny * LIGHT_KEY[1] + Nz * LIGHT_KEY[2], 0, 1);
      const ndotlF = clamp(Nx * LIGHT_FILL[0] + Ny * LIGHT_FILL[1] + Nz * LIGHT_FILL[2], 0, 1);
      const ndothK = clamp(Nx * HALF_KEY[0] + Ny * HALF_KEY[1] + Nz * HALF_KEY[2], 0, 1);
      const ndothF = clamp(Nx * HALF_FILL[0] + Ny * HALF_FILL[1] + Nz * HALF_FILL[2], 0, 1);

      const lum =
        42 +
        155 * Math.pow(ndotlK, 1.35) * cellRef[bestId] +
        62 * Math.pow(ndotlF, 1.2) +
        135 * Math.pow(ndothK, 10) +
        85 * Math.pow(ndothF, 14) +
        55 * ridge * (0.4 + 0.6 * ndotlK);
      metalHalf[row + x] = clamp(lum, 36, 252);
    }
  }

  // Oil depth & wet specular across foil basin
  const oilNoise = makeFbm2D(W, W, [[64 * SCALE, 0.55], [28 * SCALE, 0.30], [11 * SCALE, 0.15]], seed + 108);
  const oilDepth = new Float32Array(W * W);
  const invRx = 1 / (260 * SCALE);
  const invRy = 1 / (185 * SCALE);
  const halfW = W * 0.5;

  for (let y = 0; y < W; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const bowlR = Math.hypot((x - halfW) * invRx, (y - halfW) * invRy);
      oilDepth[row + x] = clamp(smoothstep(-0.32, 0.48, oilNoise[row + x] + 0.22 * (1 - bowlR)), 0, 1);
    }
  }
  const oilBlur = boxBlurFull(oilDepth, W, W, 2, 1);

  const foilCanvas = document.createElement("canvas");
  foilCanvas.width = W;
  foilCanvas.height = W;
  const fctx = foilCanvas.getContext("2d");
  const imgData = fctx.createImageData(W, W);
  const dst = imgData.data;

  for (let y = 0; y < W; y++) {
    const row = y * W;
    const hy = Math.min(SW - 1.001, y * 0.5);
    const hy0 = hy | 0;
    const fy = hy - hy0;
    const hy1 = Math.min(SW - 1, hy0 + 1);
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < W ? y + 1 : W - 1;

    for (let x = 0; x < W; x++) {
      const idx = row + x;
      const a = origAlpha[idx];
      if (a <= 0.004) continue;

      const hx = Math.min(SW - 1.001, x * 0.5);
      const hx0 = hx | 0;
      const fx = hx - hx0;
      const hx1 = Math.min(SW - 1, hx0 + 1);

      const m00 = metalHalf[hy0 * SW + hx0];
      const m10 = metalHalf[hy0 * SW + hx1];
      const m01 = metalHalf[hy1 * SW + hx0];
      const m11 = metalHalf[hy1 * SW + hx1];
      const metal = (m00 * (1 - fx) + m10 * fx) * (1 - fy) + (m01 * (1 - fx) + m11 * fx) * fy;

      const bowlR = Math.hypot((x - halfW) * invRx, (y - halfW) * invRy);
      const bowlAo = 0.64 + 0.36 * smoothstep(1.02, 0.42, bowlR);
      const fr0 = metal * 0.99 * bowlAo;
      const fg0 = metal * 0.97 * bowlAo;
      const fb0 = metal * 0.94 * bowlAo;

      // Beer-Lambert optical translucent red-orange chili-garlic oil pool!
      const od = oilDepth[idx];
      const tr = fr0 * Math.exp(-od * 1.35 * 0.28);
      const tg = fg0 * Math.exp(-od * 1.35 * 1.15);
      const tb = fb0 * Math.exp(-od * 1.35 * 2.75);

      let fr = tr * 0.85 + 185 * 0.28 * od;
      let fg = tg * 0.85 + 62 * 0.28 * od;
      let fb = tb * 0.85 + 14 * 0.28 * od;

      // Wet liquid oil meniscus specular
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < W ? x + 1 : W - 1;
      const ogx = (oilBlur[row + xp1] - oilBlur[row + xm1]) * 0.5;
      const ogy = (oilBlur[yp1 * W + x] - oilBlur[ym1 * W + x]) * 0.5;
      const onx = -ogx * 3.8;
      const ony = -ogy * 3.8;
      const oLen = Math.hypot(onx, ony, 1.0);
      const ondoth = clamp((onx / oLen) * HALF_KEY[0] + (ony / oLen) * HALF_KEY[1] + (1 / oLen) * HALF_KEY[2], 0, 1);
      const spec = (Math.pow(ondoth, 38) * 165 + Math.pow(ondoth, 90) * 110) * smoothstep(0.15, 0.55, od);

      const p4 = idx * 4;
      dst[p4] = clamp(fr + spec * 1.0, 0, 255) | 0;
      dst[p4 + 1] = clamp(fg + spec * 0.92, 0, 255) | 0;
      dst[p4 + 2] = clamp(fb + spec * 0.78, 0, 255) | 0;
      dst[p4 + 3] = clamp(a * 255, 0, 255) | 0;
    }
  }
  fctx.putImageData(imgData, 0, 0);

  // Draw 11 glossy stray vermicelli noodle wisps & real-cropped garlic/chili bits inside the oily foil basin!
  const basinPts = [];
  for (let y = 24; y < W - 24; y += 6) {
    for (let x = 24; x < W - 24; x += 6) {
      if (innerBasin[y * W + x] > 0.52) basinPts.push(x, y);
    }
  }
  const nBasin = basinPts.length >> 1;

  if (nBasin > 20) {
    // 1) Stray translucent glossy glass noodles clinging to the oily foil floor
    fctx.save();
    fctx.lineCap = "round";
    fctx.lineJoin = "round";
    for (let n = 0; n < 12; n++) {
      const bi = ((rng() * nBasin) | 0) * 2;
      let sx = basinPts[bi];
      let sy = basinPts[bi + 1];
      let ang = rng() * Math.PI * 2;
      const curv = (rng() - 0.5) * 0.55;
      const pts = [[sx, sy]];
      for (let st = 0; st < 8; st++) {
        ang += curv + (rng() - 0.5) * 0.35;
        sx += Math.cos(ang) * (5 + rng() * 5);
        sy += Math.sin(ang) * (5 + rng() * 5);
        const ix = clamp(sx | 0, 0, W - 1);
        const iy = clamp(sy | 0, 0, W - 1);
        if (innerBasin[iy * W + ix] < 0.35) break;
        pts.push([sx, sy]);
      }
      if (pts.length < 3) continue;

      const traceNoodle = (ox, oy) => {
        fctx.beginPath();
        fctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
        for (let k = 1; k < pts.length - 1; k++) {
          const mx = (pts[k][0] + pts[k + 1][0]) * 0.5 + ox;
          const my = (pts[k][1] + pts[k + 1][1]) * 0.5 + oy;
          fctx.quadraticCurveTo(pts[k][0] + ox, pts[k][1] + oy, mx, my);
        }
        const last = pts[pts.length - 1];
        fctx.lineTo(last[0] + ox, last[1] + oy);
      };

      // Cast shadow
      traceNoodle(1.8, 2.2);
      fctx.strokeStyle = "rgba(38, 12, 4, 0.42)";
      fctx.lineWidth = 3.2;
      fctx.stroke();

      // Translucent oily amber noodle body
      traceNoodle(0, 0);
      fctx.strokeStyle = "rgba(214, 152, 72, 0.76)";
      fctx.lineWidth = 2.4;
      fctx.stroke();

      // Crisp specular highlight filament
      traceNoodle(-0.5, -0.5);
      fctx.strokeStyle = "rgba(255, 246, 218, 0.72)";
      fctx.lineWidth = 0.9;
      fctx.stroke();
    }
    fctx.restore();

    // 2) Sample REAL golden minced garlic & red chili flakes from inner_squid.webp pixels!
    const garlicSrc = [];
    const chiliSrc = [];
    for (let y = 6; y < innerH - 6; y += 2) {
      for (let x = 6; x < innerW - 6; x += 2) {
        const p4 = (y * innerW + x) * 4;
        const r = innerRGBA[p4];
        const g = innerRGBA[p4 + 1];
        const b = innerRGBA[p4 + 2];
        if (r > 165 && g > 95 && g < 210 && b < 115) {
          garlicSrc.push(x, y);
        } else if (r > 135 && g < 65 && b < 50) {
          chiliSrc.push(x, y);
        }
      }
    }

    const innerCanvas = document.createElement("canvas");
    innerCanvas.width = innerW;
    innerCanvas.height = innerH;
    const ictx = innerCanvas.getContext("2d");
    const iImgData = ictx.createImageData(innerW, innerH);
    iImgData.data.set(innerRGBA);
    ictx.putImageData(iImgData, 0, 0);

    const bitSize = 24;
    const bitCanvas = document.createElement("canvas");
    bitCanvas.width = bitSize;
    bitCanvas.height = bitSize;
    const bctx = bitCanvas.getContext("2d");

    const stampBits = (srcList, count, minSz, maxSz) => {
      const nSrc = srcList.length >> 1;
      if (nSrc < 10) return;
      for (let i = 0; i < count; i++) {
        const bi = ((rng() * nBasin) | 0) * 2;
        const dx = basinPts[bi] + (rng() - 0.5) * 14;
        const dy = basinPts[bi + 1] + (rng() - 0.5) * 14;
        const ix = clamp(dx | 0, 8, W - 9);
        const iy = clamp(dy | 0, 8, W - 9);
        if (innerBasin[iy * W + ix] < 0.42) continue;

        const sz = minSz + rng() * (maxSz - minSz);
        const si = ((rng() * nSrc) | 0) * 2;
        const sx = clamp(srcList[si], sz, innerW - sz - 1);
        const sy = clamp(srcList[si + 1], sz, innerH - sz - 1);

        const nv = 5 + ((rng() * 3) | 0);
        const a0 = rng() * Math.PI * 2;
        const poly = [];
        for (let v = 0; v < nv; v++) {
          const a = a0 + (v / nv) * Math.PI * 2;
          const r = sz * (0.48 + rng() * 0.48);
          poly.push([Math.cos(a) * r, Math.sin(a) * r]);
        }

        // Tiny shadow
        fctx.save();
        fctx.translate(dx + 1.4, dy + 1.8);
        fctx.fillStyle = "rgba(32, 10, 4, 0.45)";
        fctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? fctx.moveTo(p[0], p[1]) : fctx.lineTo(p[0], p[1])));
        fctx.closePath();
        fctx.fill();
        fctx.restore();

        // Offscreen source-in masked real photo bit (zero clip()!)
        const halfB = bitSize * 0.5;
        bctx.globalCompositeOperation = "source-over";
        bctx.clearRect(0, 0, bitSize, bitSize);
        bctx.fillStyle = "#ffffff";
        bctx.beginPath();
        poly.forEach((p, idx) =>
          idx === 0 ? bctx.moveTo(halfB + p[0], halfB + p[1]) : bctx.lineTo(halfB + p[0], halfB + p[1])
        );
        bctx.closePath();
        bctx.fill();
        bctx.globalCompositeOperation = "source-in";
        bctx.drawImage(innerCanvas, sx - sz, sy - sz, sz * 2, sz * 2, halfB - sz, halfB - sz, sz * 2, sz * 2);
        bctx.globalCompositeOperation = "source-over";
        fctx.drawImage(bitCanvas, dx - halfB, dy - halfB);
      }
    };

    stampBits(garlicSrc, 74, 2.4, 5.2);
    stampBits(chiliSrc, 28, 2.2, 4.4);
  }

  const finalData = fctx.getImageData(0, 0, W, W).data;
  return { canvas: foilCanvas, rgba: finalData };
}

function isVesselMode(cfg) {
  return cfg.mode === "foil_bowl" || cfg.mode === "bowl_broth";
}

function buildCeramicBowlMasks(outerRGBA, origAlpha, cfg) {
  const W = WORK_SIZE;
  let sumX = 0;
  let sumY = 0;
  let cnt = 0;
  let minX = W;
  let maxX = 0;
  let minY = W;
  let maxY = 0;

  for (let y = 0; y < W; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      if (origAlpha[row + x] > 0.5) {
        sumX += x;
        sumY += y;
        cnt++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cx = cnt > 0 ? sumX / cnt : W * 0.5;
  const cy = cnt > 0 ? sumY / cnt : W * 0.5;
  const rx = cnt > 0 ? (maxX - minX) * 0.5 : W * 0.42;
  const ry = cnt > 0 ? (maxY - minY) * 0.5 : W * 0.42;
  const outerR = Math.max(40, (rx + ry) * 0.5);
  const innerR = outerR * (cfg.bowlInnerRatio ?? 0.855);

  const innerBasin = new Float32Array(W * W);
  const silverRim = new Float32Array(W * W);

  for (let y = 0; y < W; y++) {
    const row = y * W;
    const dy = y - cy;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      const a = origAlpha[idx];
      if (a <= 0.004) continue;
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      silverRim[idx] = a * smoothstep(innerR - 4 * SCALE, innerR + 4 * SCALE, dist);
      innerBasin[idx] = a * smoothstep(innerR + 2 * SCALE, innerR - 7 * SCALE, dist);
    }
  }

  return { silverRim, innerBasin, squidBody: null, bowlCx: cx, bowlCy: cy, bowlInnerR: innerR };
}

// Pre-bake glossy fiery crimson red-oil broth floor inside the intact dark stoneware bowl / 9-grid pot!
function bakeLuosifenBrothFloor(innerRGBA, innerW, innerH, innerBasin, origAlpha, cx, cy, innerR, seed, cfg = {}) {
  const W = WORK_SIZE;
  const rng = createRng(seed + 31);
  const drawNoodles = cfg.brothNoodles !== false;
  const drawGrid = Boolean(cfg.brothGrid);
  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = W;
  floorCanvas.height = W;
  const fctx = floorCanvas.getContext("2d");
  const imgData = fctx.createImageData(W, W);
  const dst = imgData.data;

  const oilNoise = makeFbm2D(W, W, [[46, 0.52], [20, 0.30], [9, 0.18]], seed + 73);
  const oilDepth = new Float32Array(W * W);

  for (let y = 0; y < W; y++) {
    const row = y * W;
    const dy = y - cy;
    for (let x = 0; x < W; x++) {
      const idx = row + x;
      const a = origAlpha[idx];
      if (a <= 0.004) continue;
      const dx = x - cx;
      const rNorm = Math.min(1.2, Math.hypot(dx, dy) / Math.max(1, innerR));
      const n = oilNoise[idx];

      // Subtle deeper concave ceramic rim AO (heavier under top-left inner wall matching LIGHT_KEY)
      const dirDot = (dx / (Math.hypot(dx, dy) + 1e-4)) * LIGHT_KEY[0] + (dy / (Math.hypot(dx, dy) + 1e-4)) * LIGHT_KEY[1];
      const rimShade = smoothstep(0.62, 1.0, rNorm) * (0.45 + 0.55 * smoothstep(-0.2, 0.85, dirDot));
      const poolGlow = smoothstep(0.95, 0.10, rNorm);

      // Rich red-oil broth ramp: dark mahogany edge -> fiery crimson -> luminous chili-oil amber pools
      let fr = 69 + 132 * poolGlow + 26 * Math.sin(n * 4.5 + rNorm * 2.2);
      let fg = 12 + 42 * poolGlow + 20 * Math.max(0, n);
      let fb = 4 + 16 * poolGlow + 6 * Math.max(0, n);

      // Golden floating chili-oil rings / pools
      const ring = smoothstep(0.18, 0.58, n + 0.18 * Math.sin(rNorm * 9.0 + n * 5.0));
      fr = fr * (1 - ring * 0.28) + 236 * ring * 0.28;
      fg = fg * (1 - ring * 0.34) + 116 * ring * 0.34;
      fb = fb * (1 - ring * 0.28) + 32 * ring * 0.28;

      const ao = 1 - rimShade * 0.56;
      oilDepth[idx] = 0.22 + 0.78 * poolGlow * (0.65 + 0.35 * ring);
      const p4 = idx * 4;
      dst[p4] = clamp(fr * ao, 0, 255) | 0;
      dst[p4 + 1] = clamp(fg * ao, 0, 255) | 0;
      dst[p4 + 2] = clamp(fb * ao, 0, 255) | 0;
      dst[p4 + 3] = clamp(a * 255, 0, 255) | 0;
    }
  }

  // Blinn-Phong glossy red-oil surface specular highlights using HALF_KEY & HALF_FILL
  const depthBlur = boxBlurFull(oilDepth, W, W, 3.0, 2);
  for (let y = 1; y < W - 1; y++) {
    const row = y * W;
    for (let x = 1; x < W - 1; x++) {
      const idx = row + x;
      if (innerBasin[idx] <= 0.18) continue;
      const gx = (depthBlur[idx + 1] - depthBlur[idx - 1]) * 0.5;
      const gy = (depthBlur[idx + W] - depthBlur[idx - W]) * 0.5;
      const onx = -gx * 9.5 - Math.cos(oilNoise[idx] * 6.2) * 0.08;
      const ony = -gy * 9.5 - Math.sin(oilNoise[idx] * 6.2) * 0.08;
      const oLen = Math.hypot(onx, ony, 1.0);
      const nhk = clamp((onx / oLen) * HALF_KEY[0] + (ony / oLen) * HALF_KEY[1] + (1 / oLen) * HALF_KEY[2], 0, 1);
      const nhf = clamp((onx / oLen) * HALF_FILL[0] + (ony / oLen) * HALF_FILL[1] + (1 / oLen) * HALF_FILL[2], 0, 1);
      const spec = (Math.pow(nhk, 34) * 140 + Math.pow(nhk, 88) * 95 + Math.pow(nhf, 40) * 48) * innerBasin[idx];
      if (spec > 0.5) {
        const p4 = idx * 4;
        dst[p4] = clamp(dst[p4] + spec * 1.0, 0, 255) | 0;
        dst[p4 + 1] = clamp(dst[p4 + 1] + spec * 0.86, 0, 255) | 0;
        dst[p4 + 2] = clamp(dst[p4 + 2] + spec * 0.66, 0, 255) | 0;
      }
    }
  }
  fctx.putImageData(imgData, 0, 0);

  // Collect valid broth interior points
  const basinPts = [];
  for (let y = 20; y < W - 20; y += 6) {
    for (let x = 20; x < W - 20; x += 6) {
      if (innerBasin[y * W + x] > 0.54) basinPts.push(x, y);
    }
  }
  const nBasin = basinPts.length >> 1;

  if (nBasin > 20) {
    // 1) 7 stray translucent red-oil-coated white rice noodle wisps curling inside the broth (luosifen only)
    if (drawNoodles) {
      fctx.save();
      fctx.lineCap = "round";
      fctx.lineJoin = "round";
      for (let n = 0; n < 7; n++) {
        const bi = ((rng() * nBasin) | 0) * 2;
        let sx = basinPts[bi];
        let sy = basinPts[bi + 1];
        let ang = rng() * Math.PI * 2;
        const curv = (rng() - 0.5) * 0.62;
        const pts = [[sx, sy]];
        for (let st = 0; st < 7; st++) {
          ang += curv + (rng() - 0.5) * 0.28;
          sx += Math.cos(ang) * (6 + rng() * 5);
          sy += Math.sin(ang) * (6 + rng() * 5);
          const ix = clamp(sx | 0, 0, W - 1);
          const iy = clamp(sy | 0, 0, W - 1);
          if (innerBasin[iy * W + ix] < 0.38) break;
          pts.push([sx, sy]);
        }
        if (pts.length < 3) continue;

        const traceNoodle = (ox, oy) => {
          fctx.beginPath();
          fctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
          for (let k = 1; k < pts.length - 1; k++) {
            const mx = (pts[k][0] + pts[k + 1][0]) * 0.5 + ox;
            const my = (pts[k][1] + pts[k + 1][1]) * 0.5 + oy;
            fctx.quadraticCurveTo(pts[k][0] + ox, pts[k][1] + oy, mx, my);
          }
          const last = pts[pts.length - 1];
          fctx.lineTo(last[0] + ox, last[1] + oy);
        };

        traceNoodle(1.6, 2.0);
        fctx.strokeStyle = "rgba(48, 8, 2, 0.44)";
        fctx.lineWidth = 4.6;
        fctx.stroke();

        traceNoodle(0, 0);
        fctx.strokeStyle = "rgba(232, 168, 134, 0.62)";
        fctx.lineWidth = 3.2;
        fctx.stroke();

        traceNoodle(-0.5, -0.5);
        fctx.strokeStyle = "rgba(255, 244, 228, 0.58)";
        fctx.lineWidth = 1.1;
        fctx.stroke();
      }
      fctx.restore();
    }

    // 2) Sample real golden pickled bamboo shoot bits, crushed crimson chili flakes & bright scallions
    const bambooSrc = [];
    const chiliSrc = [];
    const scallionSrc = [];
    for (let y = 6; y < innerH - 6; y += 2) {
      for (let x = 6; x < innerW - 6; x += 2) {
        const p4 = (y * innerW + x) * 4;
        const r = innerRGBA[p4];
        const g = innerRGBA[p4 + 1];
        const b = innerRGBA[p4 + 2];
        if (r > 180 && g > 125 && g < 215 && b < 115) {
          bambooSrc.push(x, y);
        } else if (r > 140 && g < 55 && b < 45) {
          chiliSrc.push(x, y);
        } else if (g > r + 14 && g > b + 20 && g > 75) {
          scallionSrc.push(x, y);
        }
      }
    }

    const innerCanvas = document.createElement("canvas");
    innerCanvas.width = innerW;
    innerCanvas.height = innerH;
    const ictx = innerCanvas.getContext("2d");
    const iImgData = ictx.createImageData(innerW, innerH);
    iImgData.data.set(innerRGBA);
    ictx.putImageData(iImgData, 0, 0);

    const bitSize2 = 24;
    const bitCanvas2 = document.createElement("canvas");
    bitCanvas2.width = bitSize2;
    bitCanvas2.height = bitSize2;
    const bctx2 = bitCanvas2.getContext("2d");

    const stampBits = (srcList, count, minSz, maxSz) => {
      const nSrc = srcList.length >> 1;
      if (nSrc < 10) return;
      for (let i = 0; i < count; i++) {
        const bi = ((rng() * nBasin) | 0) * 2;
        const dx = basinPts[bi] + (rng() - 0.5) * 14;
        const dy = basinPts[bi + 1] + (rng() - 0.5) * 14;
        const ix = clamp(dx | 0, 8, W - 9);
        const iy = clamp(dy | 0, 8, W - 9);
        if (innerBasin[iy * W + ix] < 0.44) continue;

        const sz = minSz + rng() * (maxSz - minSz);
        const si = ((rng() * nSrc) | 0) * 2;
        const sx = clamp(srcList[si], sz, innerW - sz - 1);
        const sy = clamp(srcList[si + 1], sz, innerH - sz - 1);

        const nv = 5 + ((rng() * 3) | 0);
        const a0 = rng() * Math.PI * 2;
        const poly = [];
        for (let v = 0; v < nv; v++) {
          const a = a0 + (v / nv) * Math.PI * 2;
          const r = sz * (0.48 + rng() * 0.48);
          poly.push([Math.cos(a) * r, Math.sin(a) * r]);
        }

        fctx.save();
        fctx.translate(dx + 1.2, dy + 1.6);
        fctx.fillStyle = "rgba(42, 6, 2, 0.42)";
        fctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? fctx.moveTo(p[0], p[1]) : fctx.lineTo(p[0], p[1])));
        fctx.closePath();
        fctx.fill();
        fctx.restore();

        const halfB = bitSize2 * 0.5;
        bctx2.globalCompositeOperation = "source-over";
        bctx2.clearRect(0, 0, bitSize2, bitSize2);
        bctx2.fillStyle = "#ffffff";
        bctx2.beginPath();
        poly.forEach((p, idx) =>
          idx === 0 ? bctx2.moveTo(halfB + p[0], halfB + p[1]) : bctx2.lineTo(halfB + p[0], halfB + p[1])
        );
        bctx2.closePath();
        bctx2.fill();
        bctx2.globalCompositeOperation = "source-in";
        bctx2.drawImage(innerCanvas, sx - sz, sy - sz, sz * 2, sz * 2, halfB - sz, halfB - sz, sz * 2, sz * 2);
        bctx2.globalCompositeOperation = "source-over";
        fctx.drawImage(bitCanvas2, dx - halfB, dy - halfB);
      }
    };

    stampBits(bambooSrc, 26, 2.8, 5.8);
    stampBits(chiliSrc, 38, 2.0, 4.4);
    stampBits(scallionSrc, 22, 2.4, 4.8);
  }

  // Subtle floating glistening chili-oil bubble rings (layered fills, zero gradient opacity ambiguity)
  fctx.save();
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996 + rng() * 0.35;
    const dist = (0.14 + Math.pow(rng(), 0.7) * 0.72) * innerR;
    const ox = cx + Math.cos(a) * dist;
    const oy = cy + Math.sin(a) * dist;
    const r = 3.5 + rng() * 8.5;
    fctx.fillStyle = "rgba(232, 82, 22, 0.22)";
    fctx.beginPath();
    fctx.arc(ox, oy, r, 0, Math.PI * 2);
    fctx.fill();
    fctx.strokeStyle = "rgba(255, 168, 72, 0.42)";
    fctx.lineWidth = 1.2;
    fctx.stroke();
    fctx.fillStyle = "rgba(255, 224, 152, 0.38)";
    fctx.beginPath();
    fctx.arc(ox - r * 0.25, oy - r * 0.25, r * 0.32, 0, Math.PI * 2);
    fctx.fill();
  }
  fctx.restore();

  // Iconic brushed-steel 9-grid divider bars trimmed to exact circular chords (zero clip()!)
  if (drawGrid) {
    fctx.save();
    const clipR = innerR * 0.99;
    const off = innerR * 0.34;
    const halfChord = Math.sqrt(Math.max(0, clipR * clipR - off * off));
    const drawBar = (x1, y1, x2, y2) => {
      fctx.lineCap = "butt";
      fctx.strokeStyle = "rgba(32, 8, 4, 0.55)";
      fctx.lineWidth = 8.5 * SCALE;
      fctx.beginPath();
      fctx.moveTo(x1 + 2.2, y1 + 2.6);
      fctx.lineTo(x2 + 2.2, y2 + 2.6);
      fctx.stroke();

      fctx.strokeStyle = "#8a929c";
      fctx.lineWidth = 6.2 * SCALE;
      fctx.beginPath();
      fctx.moveTo(x1, y1);
      fctx.lineTo(x2, y2);
      fctx.stroke();

      fctx.strokeStyle = "#e3e8ee";
      fctx.lineWidth = 2.0 * SCALE;
      fctx.beginPath();
      fctx.moveTo(x1 - 0.8, y1 - 0.8);
      fctx.lineTo(x2 - 0.8, y2 - 0.8);
      fctx.stroke();
    };

    drawBar(cx - off, cy - halfChord, cx - off, cy + halfChord);
    drawBar(cx + off, cy - halfChord, cx + off, cy + halfChord);
    drawBar(cx - halfChord, cy - off, cx + halfChord, cy - off);
    drawBar(cx - halfChord, cy + off, cx + halfChord, cy + off);
    fctx.restore();
  }

  const finalData = fctx.getImageData(0, 0, W, W).data;
  return { canvas: floorCanvas, rgba: finalData };
}

// Pre-cut 24 real polygonal crumb sprite chips directly from dish_*.webp!
function buildCrumbSpriteBank(dishImg, outerRGBA, seed) {
  const W = WORK_SIZE;
  const rng = createRng(seed + 777);
  const opaquePts = [];
  for (let y = 16; y < W - 16; y += 5) {
    for (let x = 16; x < W - 16; x += 5) {
      if (outerRGBA[(y * W + x) * 4 + 3] > 230) {
        opaquePts.push(x, y);
      }
    }
  }
  const nPts = opaquePts.length >> 1;
  if (nPts < 20) return [];

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = W;
  srcCanvas.height = W;
  srcCanvas.getContext("2d").drawImage(dishImg, 0, 0, W, W);

  const cell = 24;
  const cols = 6;
  const rows = 4;
  const atlas = document.createElement("canvas");
  atlas.width = cell * cols;
  atlas.height = cell * rows;
  const actx = atlas.getContext("2d");

  const scratch = document.createElement("canvas");
  scratch.width = cell;
  scratch.height = cell;
  const ctx = scratch.getContext("2d");

  const chips = [];
  for (let i = 0; i < 24; i++) {
    // 58% ultra-fine crispy crumbs (rad 1.6..3.0), 29% small flakes (3.0..4.8), 13% accent medium bits (4.8..6.4)
    const rad = i < 14 ? 1.6 + rng() * 1.4 : i < 21 ? 3.0 + rng() * 1.8 : 4.8 + rng() * 1.6;
    const sz = Math.min(cell, Math.ceil(rad * 2 + 4));
    const cx = sz * 0.5;
    const cy = sz * 0.5;

    const pi = ((rng() * nPts) | 0) * 2;
    const sx = clamp(opaquePts[pi], rad + 2, W - rad - 3);
    const sy = clamp(opaquePts[pi + 1], rad + 2, W - rad - 3);

    const nv = 5 + ((rng() * 4) | 0);
    const a0 = rng() * Math.PI * 2;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, cell, cell);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (let v = 0; v < nv; v++) {
      const a = a0 + (v / nv) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const r = rad * (0.45 + rng() * 0.52);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (v === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-in";
    ctx.drawImage(srcCanvas, sx - rad, sy - rad, rad * 2, rad * 2, cx - rad, cy - rad, rad * 2, rad * 2);

    // Subtle upper-left sunlit rim glint & lower-right shade (source-atop, zero clip/gradient opacity ambiguity)
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(255, 244, 214, 0.20)";
    ctx.fillRect(0, 0, sz * 0.55, sz * 0.55);
    ctx.fillStyle = "rgba(24, 10, 4, 0.22)";
    ctx.fillRect(sz * 0.45, sz * 0.45, sz * 0.55, sz * 0.55);
    ctx.globalCompositeOperation = "source-over";

    const ax = (i % cols) * cell;
    const ay = Math.floor(i / cols) * cell;
    actx.drawImage(scratch, 0, 0, sz, sz, ax, ay, sz, sz);
    chips.push({ atlas, sx: ax, sy: ay, size: sz, rad });
  }
  return chips;
}

// =============================================================================
// Dynamic Two-Layer Contact Shadow Updater (Fast, Cross-Browser, Zero ctx.filter bugs!)
// =============================================================================

function updateDynamicShadow(dishState) {
  const SW = 112; // 1/4 res for silky-smooth photographic drop shadow blur (~0.2ms!)
  const BW = 56;  // 1/8 res for wide soft bottom-right cast shadow
  const { dishCanvas, shadowTightCanvas, shadowSoftCanvas, dishDef } = dishState;

  // For vessel bowls (squid foil boat & luosifen ceramic bowl), shadow silhouette never shrinks!
  const srcCanvas = isVesselMode(dishDef.biteCfg) ? dishState.intactDishCanvas : dishCanvas;

  // Tight AO shadow canvas (112x112)
  const tctx = shadowTightCanvas.getContext("2d");
  tctx.clearRect(0, 0, SW, SW);
  tctx.globalCompositeOperation = "source-over";
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(srcCanvas, 0, 0, SW, SW);
  tctx.globalCompositeOperation = "source-in";
  tctx.fillStyle = "rgb(14, 5, 2)";
  tctx.fillRect(0, 0, SW, SW);
  tctx.globalCompositeOperation = "source-over";

  // Soft cast shadow canvas (56x56 double-downsampled for natural wide Gaussian softness!)
  const sctx = shadowSoftCanvas.getContext("2d");
  sctx.clearRect(0, 0, BW, BW);
  sctx.globalCompositeOperation = "source-over";
  sctx.imageSmoothingEnabled = true;
  sctx.drawImage(shadowTightCanvas, 0, 0, BW, BW);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "rgb(20, 8, 3)";
  sctx.fillRect(0, 0, BW, BW);
  sctx.globalCompositeOperation = "source-over";
}

// =============================================================================
// DishState Factory & Reset
// =============================================================================

export function createDishState(dishDef, dishIndex, dishImg, innerImg) {
  const W = WORK_SIZE;
  const cfg = dishDef.biteCfg;
  const noise = getSharedNoise();

  // 1. Extract outerRGBA at WORK_SIZE
  const intactDishCanvas = document.createElement("canvas");
  intactDishCanvas.width = W;
  intactDishCanvas.height = W;
  const octx = intactDishCanvas.getContext("2d");
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(dishImg, 0, 0, W, W);
  const outerRGBA = new Uint8ClampedArray(octx.getImageData(0, 0, W, W).data);

  const origAlpha = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) {
    origAlpha[i] = outerRGBA[i * 4 + 3] / 255;
  }

  // 2. Precompute food plumpness field (exact render_bites.py compute_food_plumpness)
  const blurWide = boxBlurFull(origAlpha, W, W, 24 * SCALE, 2);
  const blurMid = boxBlurFull(origAlpha, W, W, 7 * SCALE, 2);
  const plump = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) {
    plump[i] = smoothstep(0.14, 0.85, 0.65 * blurWide[i] + 0.35 * blurMid[i]);
  }

  // 3. Pre-scale inner_*.webp & precompute Sobel micro-fiber normals!
  const iw = Math.max(64, Math.round(innerImg.width * cfg.innerScale * SCALE));
  const ih = Math.max(64, Math.round(innerImg.height * cfg.innerScale * SCALE));
  const innerCanvas = document.createElement("canvas");
  innerCanvas.width = iw;
  innerCanvas.height = ih;
  const ictx = innerCanvas.getContext("2d");
  ictx.imageSmoothingEnabled = true;
  ictx.imageSmoothingQuality = "high";
  ictx.drawImage(innerImg, 0, 0, iw, ih);
  const innerRGBA = new Uint8ClampedArray(ictx.getImageData(0, 0, iw, ih).data);

  const innerLum = new Float32Array(iw * ih);
  for (let i = 0; i < iw * ih; i++) {
    const p4 = i * 4;
    innerLum[i] = (0.299 * innerRGBA[p4] + 0.587 * innerRGBA[p4 + 1] + 0.114 * innerRGBA[p4 + 2]) / 255;
  }
  const innerSobelX = new Float32Array(iw * ih);
  const innerSobelY = new Float32Array(iw * ih);
  for (let y = 0; y < ih; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < ih ? y + 1 : ih - 1;
    const r0 = ym1 * iw;
    const r1 = y * iw;
    const r2 = yp1 * iw;
    for (let x = 0; x < iw; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < iw ? x + 1 : iw - 1;
      innerSobelX[r1 + x] =
        (-innerLum[r0 + xm1] + innerLum[r0 + xp1] - 2 * innerLum[r1 + xm1] + 2 * innerLum[r1 + xp1] - innerLum[r2 + xm1] + innerLum[r2 + xp1]) * 0.25;
      innerSobelY[r1 + x] =
        (-innerLum[r0 + xm1] - 2 * innerLum[r0 + x] - innerLum[r0 + xp1] + innerLum[r2 + xm1] + 2 * innerLum[r2 + x] + innerLum[r2 + xp1]) * 0.25;
    }
  }

  // 4. Dish-specific physical masks & under-structures
  let silverRim = null;
  let innerBasin = null;
  let squidBody = null;
  let foilFloorRGBA = null;
  let bowlCx = W * 0.5;
  let bowlCy = W * 0.5;
  let underCanvas = null;
  let underShadowCanvas = null;
  let stickAlpha = null;

  if (cfg.mode === "foil_bowl") {
    const masks = buildSquidMasks(outerRGBA, origAlpha);
    silverRim = masks.silverRim;
    innerBasin = masks.innerBasin;
    squidBody = masks.squidBody;
    const foil = bakeSquidFoilFloor(innerRGBA, iw, ih, innerBasin, origAlpha, cfg.seed);
    foilFloorRGBA = foil.rgba;
  } else if (cfg.mode === "bowl_broth") {
    const masks = buildCeramicBowlMasks(outerRGBA, origAlpha, cfg);
    silverRim = masks.silverRim;
    innerBasin = masks.innerBasin;
    squidBody = null;
    bowlCx = masks.bowlCx;
    bowlCy = masks.bowlCy;
    const broth = bakeLuosifenBrothFloor(innerRGBA, iw, ih, innerBasin, origAlpha, masks.bowlCx, masks.bowlCy, masks.bowlInnerR, cfg.seed, cfg);
    foilFloorRGBA = broth.rgba;
  } else if (cfg.sticks && cfg.sticks.length > 0) {
    const baked = bakeBambooSticks(cfg.sticks, Boolean(cfg.charredStickTip), cfg.seed);
    underCanvas = baked.canvas;
    underShadowCanvas = baked.shadowCanvas;
    stickAlpha = baked.stickAlpha;
  }

  // 5. Count initial edible pixels (2x2 strided for super fast exact ratio tracking)
  let initialEdible = 0;
  for (let y = 0; y < W; y += 2) {
    const row = y * W;
    for (let x = 0; x < W; x += 2) {
      const idx = row + x;
      if (isVesselMode(cfg)) {
        if (innerBasin[idx] > 0.45 && silverRim[idx] < 0.35) initialEdible++;
      } else {
        if (origAlpha[idx] > 0.45) initialEdible++;
      }
    }
  }

  // 6. Live offscreen canvases
  const dishCanvas = document.createElement("canvas");
  dishCanvas.width = W;
  dishCanvas.height = W;
  const dishCtx = dishCanvas.getContext("2d");

  const stainCanvas = document.createElement("canvas");
  stainCanvas.width = W;
  stainCanvas.height = W;

  const crumbCanvas = document.createElement("canvas");
  crumbCanvas.width = W;
  crumbCanvas.height = W;

  const cracksCanvas = cfg.mode === "tanghulu" ? document.createElement("canvas") : null;
  if (cracksCanvas) {
    cracksCanvas.width = W;
    cracksCanvas.height = W;
  }

  // Dedicated topping/sauce canvas clipped strictly to remaining edible food per bite!
  const sauceCanvas = document.createElement("canvas");
  sauceCanvas.width = W;
  sauceCanvas.height = W;
  const sauceCtx = sauceCanvas.getContext("2d");

  let edibleMaskCanvas = null;
  let edibleMaskCtx = null;
  let edibleMaskImgData = null;
  if (isVesselMode(cfg)) {
    edibleMaskCanvas = document.createElement("canvas");
    edibleMaskCanvas.width = W;
    edibleMaskCanvas.height = W;
    edibleMaskCtx = edibleMaskCanvas.getContext("2d");
    edibleMaskImgData = edibleMaskCtx.createImageData(W, W);
  }

  const shadowTightCanvas = document.createElement("canvas");
  shadowTightCanvas.width = 112;
  shadowTightCanvas.height = 112;

  const shadowSoftCanvas = document.createElement("canvas");
  shadowSoftCanvas.width = 56;
  shadowSoftCanvas.height = 56;

  // Real-cropped polygonal crumb sprites directly from dish_*.webp!
  const crumbChips = cfg.crumbCount > 0 ? buildCrumbSpriteBank(dishImg, outerRGBA, cfg.seed) : [];
  const specLuts = buildSpecularLuts(cfg.specShininess);

  const dishState = {
    index: dishIndex,
    dishDef,
    cfg,
    specLutK: specLuts.lutK,
    specLutF: specLuts.lutF,
    intactDishCanvas,
    outerRGBA,
    origAlpha,
    plump,
    innerRGBA,
    innerSobelX,
    innerSobelY,
    innerW: iw,
    innerH: ih,
    tearNoise: noise.tear,
    crustJagged: noise.jagged,
    fineGrain: noise.grain,
    silverRim,
    innerBasin,
    squidBody,
    foilFloorRGBA,
    bowlCx,
    bowlCy,
    underCanvas,
    underShadowCanvas,
    stickAlpha,
    crumbChips,

    // Mutable offscreen render targets
    dishCanvas,
    dishCtx,
    dishImgData: dishCtx.createImageData(W, W),
    stainCanvas,
    crumbCanvas,
    cracksCanvas,
    sauceCanvas,
    sauceCtx,
    edibleMaskCanvas,
    edibleMaskCtx,
    edibleMaskImgData,
    shadowTightCanvas,
    shadowSoftCanvas,

    // Mutable SDF & scratch buffers (zero GC per bite!)
    biteSdf: new Float32Array(W * W),
    dSmoothScratch: new Float32Array(W * W),
    blurTmpScratch: new Float32Array(W * W),
    remainAlpha: new Float32Array(W * W),

    // Gameplay progress & live VFX anchors
    initialEdible: Math.max(1, initialEdible),
    remainingRatio: 1.0,
    bites: 0,
    cleared: false,
    cliffPoints: [], // Recent fresh cross-section points [{x, y, nx, ny}] in WORK_SIZE coords (for steam/drips/strands!)
    drips: [],       // Live 60fps oozing viscous drips
    strands: [],     // Live 60fps auto-bridged elastic cheese strands
    appliedSauces: new Set(),
    triggeredCombos: new Set(),
    activePopRocks: [], // Live crackling pop-rock sparkles clinging to remaining food!

    // Mode-specific trackers
    skewerStates: null,
    berryStates: null,
    rng: createRng(cfg.seed + 999),
  };

  resetDishState(dishState);
  return dishState;
}

export function resetDishState(dishState) {
  const W = WORK_SIZE;
  const cfg = dishState.cfg;

  dishState.biteSdf.fill(400.0);
  dishState.remainAlpha.set(dishState.origAlpha);
  dishState.dishImgData.data.set(dishState.outerRGBA);
  dishState.dishCtx.putImageData(dishState.dishImgData, 0, 0);

  dishState.stainCanvas.getContext("2d").clearRect(0, 0, W, W);
  dishState.crumbCanvas.getContext("2d").clearRect(0, 0, W, W);
  if (dishState.cracksCanvas) {
    dishState.cracksCanvas.getContext("2d").clearRect(0, 0, W, W);
  }
  if (dishState.sauceCtx) {
    dishState.sauceCtx.clearRect(0, 0, W, W);
  }
  if (dishState.appliedSauces) dishState.appliedSauces.clear();
  if (dishState.triggeredCombos) dishState.triggeredCombos.clear();
  dishState.activePopRocks = [];
  if (dishState.edibleMaskCanvas) {
    refreshFoilEdibleMask(dishState);
  }

  dishState.remainingRatio = 1.0;
  dishState.bites = 0;
  dishState.cleared = false;
  if (dishState.sauceCtx) {
    dishState.sauceCtx.clearRect(0, 0, W, W);
  }
  dishState.activePopRocks = [];
  dishState.cliffPoints = [];
  dishState.drips = [];
  dishState.strands = [];
  dishState.rng = createRng(cfg.seed + 999);

  if (cfg.mode === "skewers") {
    dishState.skewerStates = cfg.sticks.map((st) => ({
      chunksEaten: st.chunks.map(() => false),
      cleared: false,
    }));
  } else {
    dishState.skewerStates = null;
  }

  if (cfg.mode === "tanghulu") {
    dishState.berryStates = cfg.berries.map(() => 0); // 0=intact, 1=half-bitten with cracks, 2=eaten!
  } else {
    dishState.berryStates = null;
  }

  updateDynamicShadow(dishState);
}

// =============================================================================
// Core Human Dental-Arch Open-Back SDF + Dirty-Rect 8-Layer Pixel Shader (<8ms!)
// Split into two lean monomorphic TypedArray kernels for zero V8 deopts.
// =============================================================================

function carveSingleBiteSdf(
  biteSdf,
  origAlpha,
  tearNoise,
  silverRim,
  isFoil,
  b,
  tearAmp,
  toothAmpDefault,
  toothCountDefault,
  skipLimit,
  seedFallback,
  bboxOut
) {
  const W = WORK_SIZE;
  const cx = b.cx;
  const cy = b.cy;
  const rx = b.rx;
  const ry = b.ry;
  const dx = Math.cos(b.angle);
  const dy = Math.sin(b.angle);
  const openBack = b.openBack !== false;
  const backLen = openBack ? (b.backLen || 125 * SCALE) : ry;
  const pad = skipLimit + 4;
  const maxR = Math.max(rx, ry) + pad;

  const bxEnd = openBack ? cx - dx * backLen : cx;
  const byEnd = openBack ? cy - dy * backLen : cy;
  const latPad = rx + (openBack ? backLen * 0.42 : 0) + pad;

  const x0 = Math.max(0, Math.floor(Math.min(cx - maxR, bxEnd - latPad)));
  const y0 = Math.max(0, Math.floor(Math.min(cy - maxR, byEnd - latPad)));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(cx + maxR, bxEnd + latPad)));
  const y1 = Math.min(W - 1, Math.ceil(Math.max(cy + maxR, byEnd + latPad)));

  const tx = -dy;
  const ty = dx;
  const ratioXY = rx / (ry + 1e-4);
  const toothAmp = (b.toothAmp ?? toothAmpDefault) * SCALE;
  const toothCount = b.toothCount ?? toothCountDefault;
  const rngB = createRng(b.seed || seedFallback);
  const skew = (rngB() * 2 - 1) * 0.07;
  const phase = (rngB() * 2 - 1) * 0.18;
  const invCorrDec = 1 / (30 * SCALE);

  let dX0 = bboxOut[0];
  let dY0 = bboxOut[1];
  let dX1 = bboxOut[2];
  let dY1 = bboxOut[3];
  let changed = bboxOut[4];

  for (let y = y0; y <= y1; y++) {
    const row = y * W;
    const py = y - cy;
    for (let x = x0; x <= x1; x++) {
      const idx = row + x;
      if (origAlpha[idx] <= 0.004) continue;
      if (isFoil && silverRim[idx] > 0.5) continue;

      const px = x - cx;
      const u = px * dx + py * dy;
      const v = px * tx + py * ty;
      const absV = v < 0 ? -v : v;

      // Fast bounding-band rejection BEFORE any trig calls!
      const oldD = biteSdf[idx];
      const maxUseful = oldD < skipLimit ? oldD + 14 : skipLimit;
      if (openBack) {
        if (u >= 0) {
          const uS = u * ratioXY;
          const lim = rx + maxUseful;
          if (uS * uS + v * v > lim * lim) continue;
        } else {
          const uNeg = -u;
          if (uNeg > backLen + maxUseful) continue;
          if (absV > rx + uNeg * 0.40 + maxUseful) continue;
        }
      } else {
        const uS = u * ratioXY;
        const lim = rx + maxUseful;
        if (uS * uS + v * v > lim * lim) continue;
      }

      let d;
      if (openBack) {
        const uPos = u > 0 ? u : 0;
        const uNeg = u < 0 ? -u : 0;
        // Wide outward mouth funnel (0.40 flare) prevents narrow hooks/horns along bite perimeter!
        const flare = uNeg * 0.40;
        const rxEff = rx + flare;
        const uScaled = uPos * ratioXY;
        const r = Math.sqrt(uScaled * uScaled + v * v + 1e-4);
        const theta = Math.atan2(v, uScaled + 1e-3);
        const archEnv = Math.exp(-1.05 * theta * theta);
        const toothWave = Math.abs(Math.sin(0.5 * toothCount * theta + phase));
        const incisorFlat = 0.04 * rx * Math.cos(4.0 * theta) * archEnv;
        const dentOff = toothAmp * (toothWave - 0.35) * archEnv + incisorFlat;

        const dArch = r - (rx + dentOff);
        if (u >= 0) {
          d = dArch;
        } else {
          const uNorm = uNeg * invCorrDec;
          const corrDecay = Math.exp(-(uNorm * uNorm));
          const dCorr = absV - (rxEff + dentOff * corrDecay);
          const dBack = uNeg - backLen;
          d = Math.min(dArch, Math.max(dCorr, dBack));
        }
      } else {
        const uScaled = u * ratioXY;
        const r = Math.sqrt(uScaled * uScaled + v * v + 1e-4);
        const theta = Math.atan2(v, uScaled + 1e-3);
        const toothWave = Math.abs(Math.sin(0.5 * toothCount * theta + phase));
        const dentOff = toothAmp * (toothWave - 0.35) * (0.5 + 0.5 * Math.cos(theta));
        d = r - (rx + dentOff);
      }

      d += skew * v * smoothstep(0, rx, absV) * 0.14;
      d += tearNoise[idx] * tearAmp;

      if (d < oldD) {
        biteSdf[idx] = d;
        if (d < skipLimit) {
          changed = 1;
          if (x < dX0) dX0 = x;
          if (y < dY0) dY0 = y;
          if (x > dX1) dX1 = x;
          if (y > dY1) dY1 = y;
        }
      }
    }
  }

  bboxOut[0] = dX0;
  bboxOut[1] = dY0;
  bboxOut[2] = dX1;
  bboxOut[3] = dY1;
  bboxOut[4] = changed;
}

function shadeDirtyRect(dishState, dirtyX0, dirtyY0, dirtyX1, dirtyY1, recordCliff) {
  const W = WORK_SIZE;
  const cfg = dishState.cfg;
  const biteSdf = dishState.biteSdf;
  const dSmoothScratch = dishState.dSmoothScratch;
  const remainAlpha = dishState.remainAlpha;
  const origAlpha = dishState.origAlpha;
  const outerRGBA = dishState.outerRGBA;
  const plump = dishState.plump;
  const innerRGBA = dishState.innerRGBA;
  const innerSobelX = dishState.innerSobelX;
  const innerSobelY = dishState.innerSobelY;
  const innerW = dishState.innerW;
  const innerH = dishState.innerH;
  const tearNoise = dishState.tearNoise;
  const crustJagged = dishState.crustJagged;
  const fineGrain = dishState.fineGrain;
  const silverRim = dishState.silverRim || DUMMY_F32;
  const squidBody = dishState.squidBody || DUMMY_F32;
  const foilFloorRGBA = dishState.foilFloorRGBA || DUMMY_U8;
  const dst = dishState.dishImgData.data;

  const isFoil = isVesselMode(cfg);
  const isTanghulu = cfg.mode === "tanghulu";
  const hasSquidBody = (cfg.whiteMeatBoost || 0) > 0 && dishState.squidBody !== null;
  const whiteMeatBoost = cfg.whiteMeatBoost || 0;
  const baseCliff = cfg.cliffBase * SCALE;
  const dirCliff = cfg.cliffDir * SCALE;
  const jaggedAmp = cfg.crustJaggedAmp * SCALE;
  const baseRough = cfg.baseRoughness * SCALE;
  const crustAa = cfg.crustEdgeAa * SCALE;
  const uvPull = cfg.uvPull * SCALE;
  const innerOffX = cfg.innerOffX * SCALE;
  const innerOffY = cfg.innerOffY * SCALE;
  const innerGain = cfg.innerGain;
  const bumpK = cfg.bumpStrength;
  const sssR = cfg.sssTint[0];
  const sssG = cfg.sssTint[1];
  const sssB = cfg.sssTint[2];
  const overSh = cfg.overhangShadow;
  const hasBotCrust = cfg.bottomCrustColor !== null;
  const bcR = hasBotCrust ? cfg.bottomCrustColor[0] : 0;
  const bcG = hasBotCrust ? cfg.bottomCrustColor[1] : 0;
  const bcB = hasBotCrust ? cfg.bottomCrustColor[2] : 0;
  const specStr = cfg.specStrength;
  const spR = cfg.specColor[0];
  const spG = cfg.specColor[1];
  const spB = cfg.specColor[2];
  const specLutK = dishState.specLutK;
  const specLutF = dishState.specLutF;
  const rimR = cfg.crustRimColor[0];
  const rimG = cfg.crustRimColor[1];
  const rimB = cfg.crustRimColor[2];
  const rimStr = cfg.crustRimStrength;
  const creaseStr = cfg.creaseStrength;
  const strataStr = cfg.strataStrength || 0;
  const strataFreq = cfg.strataFreq || 10;
  const minCliff = 16 * SCALE;
  const maxCliff = 68 * SCALE;
  const rimBandOuter = 8.5 * SCALE;
  const rimBandPeak = 2.0 * SCALE;
  const creaseWidth = 1.6 * SCALE;
  const intactCutoff = maxCliff + jaggedAmp + rimBandOuter + 2.0;

  let stX0 = 239 * SCALE;
  let stY0 = 608 * SCALE;
  let stUx = 0;
  let stUy = -1;
  if (isTanghulu) {
    const svx = (390 - 239) * SCALE;
    const svy = (26 - 608) * SCALE;
    const svl = Math.hypot(svx, svy) || 1;
    stUx = svx / svl;
    stUy = svy / svl;
  }

  const newCliffPts = [];
  const sampleStep = 5;

  for (let y = dirtyY0; y <= dirtyY1; y++) {
    const row = y * W;
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < W ? y + 1 : W - 1;
    const r0 = ym1 * W;
    const r2 = yp1 * W;

    for (let x = dirtyX0; x <= dirtyX1; x++) {
      const idx = row + x;
      const origA = origAlpha[idx];
      if (origA <= 0.004) continue;

      const p4 = idx * 4;
      const prot = isFoil ? silverRim[idx] : 0;
      if (prot > 0.99) {
        dst[p4] = outerRGBA[p4];
        dst[p4 + 1] = outerRGBA[p4 + 1];
        dst[p4 + 2] = outerRGBA[p4 + 2];
        dst[p4 + 3] = outerRGBA[p4 + 3];
        remainAlpha[idx] = origA;
        continue;
      }

      const dRaw = prot > 0.5 ? Math.max(biteSdf[idx], 140) : biteSdf[idx];
      const fineN = fineGrain[idx];
      const dBase = dRaw + fineN * baseRough;

      // Fast path 1: Completely eaten away!
      if (dBase < -1.1 && prot < 0.01) {
        remainAlpha[idx] = 0;
        if (isFoil) {
          const s1 = remainAlpha[(y > 4 ? y - 4 : 0) * W + (x > 3 ? x - 3 : 0)];
          const s2 = remainAlpha[(y > 7 ? y - 7 : 0) * W + (x > 6 ? x - 6 : 0)];
          const s3 = remainAlpha[(y > 10 ? y - 10 : 0) * W + (x > 9 ? x - 9 : 0)];
          const shOcc = 1.0 - 0.46 * ((s1 + s2 + s3) * 0.333);
          dst[p4] = (foilFloorRGBA[p4] * shOcc) | 0;
          dst[p4 + 1] = (foilFloorRGBA[p4 + 1] * shOcc) | 0;
          dst[p4 + 2] = (foilFloorRGBA[p4 + 2] * shOcc) | 0;
          dst[p4 + 3] = foilFloorRGBA[p4 + 3];
        } else if (dst[p4 + 3] !== 0) {
          dst[p4] = 0;
          dst[p4 + 1] = 0;
          dst[p4 + 2] = 0;
          dst[p4 + 3] = 0;
        }
        continue;
      }

      // Fast path 2: Far inside intact outer food
      if (dRaw > intactCutoff) {
        remainAlpha[idx] = origA;
        dst[p4] = outerRGBA[p4];
        dst[p4 + 1] = outerRGBA[p4 + 1];
        dst[p4 + 2] = outerRGBA[p4 + 2];
        dst[p4 + 3] = outerRGBA[p4 + 3];
        continue;
      }

      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < W ? x + 1 : W - 1;
      const gx =
        (-dSmoothScratch[r0 + xm1] +
          dSmoothScratch[r0 + xp1] -
          2 * dSmoothScratch[row + xm1] +
          2 * dSmoothScratch[row + xp1] -
          dSmoothScratch[r2 + xm1] +
          dSmoothScratch[r2 + xp1]) *
        0.25;
      const gy =
        (-dSmoothScratch[r0 + xm1] -
          2 * dSmoothScratch[r0 + x] -
          dSmoothScratch[r0 + xp1] +
          dSmoothScratch[r2 + xm1] +
          2 * dSmoothScratch[r2 + x] +
          dSmoothScratch[r2 + xp1]) *
        0.25;
      const gmag = Math.sqrt(gx * gx + gy * gy + 1e-6);
      const nxOut = -gx / gmag;
      const nyOut = -gy / gmag;

      const viewFace = clamp(nyOut * 0.78 + nxOut * 0.42, -0.25, 1.0);
      const wCliff = clamp(
        (baseCliff + dirCliff * (viewFace > 0 ? viewFace : 0)) * (0.62 + 0.48 * plump[idx]) + tearNoise[idx] * 5.0 * SCALE,
        minCliff,
        maxCliff
      );

      const wallSpan = wCliff + crustJagged[idx] * jaggedAmp;
      const dCrust = dRaw - wallSpan;
      let remainMask = origA * smoothstep(-0.9, 1.3, dBase);
      if (isFoil && prot > 0) {
        const protA = origA * prot;
        if (protA > remainMask) remainMask = protA;
      }
      remainAlpha[idx] = remainMask;

      if (dCrust > rimBandOuter + 0.5) {
        dst[p4] = outerRGBA[p4];
        dst[p4 + 1] = outerRGBA[p4 + 1];
        dst[p4 + 2] = outerRGBA[p4 + 2];
        dst[p4 + 3] = (remainMask * 255) | 0;
        continue;
      }

      let intactTop = smoothstep(-crustAa, crustAa, dCrust);
      if (isFoil && prot > intactTop) intactTop = prot;

      let topR = outerRGBA[p4];
      let topG = outerRGBA[p4 + 1];
      let topB = outerRGBA[p4 + 2];

      if (dCrust > -0.5 && dCrust < rimBandOuter) {
        let rimBand = smoothstep(-0.4, 1.6 * SCALE, dCrust) * smoothstep(rimBandOuter, rimBandPeak, dCrust) * remainMask;
        if (isFoil) rimBand *= 1 - prot;
        const rimLight = 0.65 + 0.45 * clamp(nxOut * LIGHT_KEY[0] + nyOut * LIGHT_KEY[1] + 0.5, 0, 1);
        const rimAmt = rimBand * rimLight * rimStr;
        topR = clamp(topR * (1 - rimAmt * 0.25) + rimR * rimAmt, 0, 255);
        topG = clamp(topG * (1 - rimAmt * 0.25) + rimG * rimAmt, 0, 255);
        topB = clamp(topB * (1 - rimAmt * 0.25) + rimB * rimAmt, 0, 255);
      }

      let outR = topR;
      let outG = topG;
      let outB = topB;

      if (intactTop < 0.996 && remainMask > 0.01) {
        const tWall = clamp(dBase / (wallSpan + 1e-4), 0, 1);
        const tIdx = (tWall * 255) | 0;

        const depthStretch = LUT_DEPTH_STRETCH[tIdx] * uvPull;
        const uvWarp = fineN * 4.8 * SCALE;
        let sx = (x + innerOffX + nxOut * depthStretch + uvWarp) % innerW;
        let sy = (y + innerOffY + nyOut * depthStretch + uvWarp) % innerH;
        if (sx < 0) sx += innerW;
        if (sy < 0) sy += innerH;

        const ix0 = sx | 0;
        const iy0 = sy | 0;
        const ix1 = ix0 + 1 < innerW ? ix0 + 1 : 0;
        const iy1 = iy0 + 1 < innerH ? iy0 + 1 : 0;
        const fx = sx - ix0;
        const fy = sy - iy0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = iy0 * innerW + ix0;
        const i10 = iy0 * innerW + ix1;
        const i01 = iy1 * innerW + ix0;
        const i11 = iy1 * innerW + ix1;

        let ir = (innerRGBA[i00 * 4] * w00 + innerRGBA[i10 * 4] * w10 + innerRGBA[i01 * 4] * w01 + innerRGBA[i11 * 4] * w11) * innerGain;
        let ig = (innerRGBA[i00 * 4 + 1] * w00 + innerRGBA[i10 * 4 + 1] * w10 + innerRGBA[i01 * 4 + 1] * w01 + innerRGBA[i11 * 4 + 1] * w11) * innerGain;
        let ib = (innerRGBA[i00 * 4 + 2] * w00 + innerRGBA[i10 * 4 + 2] * w10 + innerRGBA[i01 * 4 + 2] * w01 + innerRGBA[i11 * 4 + 2] * w11) * innerGain;
        ir = ir > 255 ? 255 : ir;
        ig = ig > 255 ? 255 : ig;
        ib = ib > 255 ? 255 : ib;

        const igx = innerSobelX[i00] * w00 + innerSobelX[i10] * w10 + innerSobelX[i01] * w01 + innerSobelX[i11] * w11;
        const igy = innerSobelY[i00] * w00 + innerSobelY[i10] * w10 + innerSobelY[i01] * w01 + innerSobelY[i11] * w11;

        if (strataStr > 0) {
          const stWave = 1 + strataStr * Math.sin(tWall * Math.PI * strataFreq + fineN * 2.2);
          ir = clamp(ir * stWave, 0, 255);
          ig = clamp(ig * stWave, 0, 255);
          ib = clamp(ib * stWave, 0, 255);
        }

        if (hasSquidBody) {
          const sm = squidBody[idx];
          if (sm > 0.01) {
            const lum0 = (0.299 * ir + 0.587 * ig + 0.114 * ib) / 255;
            const flMul = 0.82 + 0.24 * smoothstep(0.15, 0.85, lum0);
            let sqR = 248 * flMul;
            let sqG = 240 * flMul;
            let sqB = 224 * flMul;
            const topSear = smoothstep(0.78, 0.98, tWall) * 0.55;
            const botOil = smoothstep(0.24, 0.0, tWall) * 0.42;
            sqR = sqR * (1 - topSear) + 186 * topSear;
            sqG = sqG * (1 - topSear) + 96 * topSear;
            sqB = sqB * (1 - topSear) + 42 * topSear;
            sqR = sqR * (1 - botOil) + 218 * botOil;
            sqG = sqG * (1 - botOil) + 108 * botOil;
            sqB = sqB * (1 - botOil) + 32 * botOil;
            const wSq = sm * whiteMeatBoost;
            ir = ir * (1 - wSq) + sqR * wSq;
            ig = ig * (1 - wSq) + sqG * wSq;
            ib = ib * (1 - wSq) + sqB * wSq;
          }
        }

        if (isTanghulu) {
          const rStick = Math.abs((x - stX0) * -stUy + (y - stY0) * stUx);
          if (rStick < 19 * SCALE) {
            const coreM = smoothstep(19 * SCALE, 7 * SCALE, rStick) * smoothstep(0.10, 0.35, tWall) * smoothstep(0.85, 0.55, tWall) * 0.55;
            ir = ir * (1 - coreM) + 235 * coreM;
            ig = ig * (1 - coreM) + 198 * coreM;
            ib = ib * (1 - coreM) + 148 * coreM;
          }
        }

        const innerLum = (0.299 * ir + 0.587 * ig + 0.114 * ib) / 255;
        const nzMacro = LUT_NZ_MACRO[tIdx];
        const xyScale = Math.sqrt(Math.max(0.08, 1 - nzMacro * nzMacro));
        let Nx = nxOut * xyScale - igx * bumpK;
        let Ny = nyOut * xyScale - igy * bumpK;
        let Nz = nzMacro;
        const nLen = Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz + 1e-6);
        Nx /= nLen;
        Ny /= nLen;
        Nz /= nLen;

        const rawDotK = Nx * LIGHT_KEY[0] + Ny * LIGHT_KEY[1] + Nz * LIGHT_KEY[2];
        const ndotlK = rawDotK > 0 ? rawDotK : 0;
        const ndotlF = clamp(Nx * LIGHT_FILL[0] + Ny * LIGHT_FILL[1] + Nz * LIGHT_FILL[2], 0, 1);
        const halfLamb = clamp(rawDotK * 0.5 + 0.5, 0, 1);
        const sssW = 0.16 * halfLamb * (1 - ndotlK);

        const lR = 0.54 * 1.06 + 0.56 * ndotlK * 1.10 + 0.34 * ndotlF * 1.06 + sssW * sssR;
        const lG = 0.54 * 0.96 + 0.56 * ndotlK * 1.04 + 0.34 * ndotlF * 0.96 + sssW * sssG;
        const lB = 0.54 * 0.82 + 0.56 * ndotlK * 0.94 + 0.34 * ndotlF * 0.82 + sssW * sssB;

        const baseAo = 0.72 + 0.28 * smoothstep(0.0, 0.20, tWall);
        const overDir = smoothstep(-0.5, 0.8, -(nxOut * LIGHT_KEY[0] + nyOut * LIGHT_KEY[1]));
        const lipSh = 1 - overSh * (0.45 + 0.55 * overDir) * smoothstep(0.76, 0.95, tWall) * smoothstep(1.02, 0.95, tWall);
        const cavAo = 0.88 + 0.20 * smoothstep(0.18, 0.78, innerLum);
        const aoMul = baseAo * lipSh * cavAo;

        let cr = ir * lR * aoMul;
        let cg = ig * lG * aoMul;
        let cb = ib * lB * aoMul;

        if (hasBotCrust && tWall < 0.14) {
          const bcBand = clamp(smoothstep(0.13, 0.03, tWall) * (0.72 + 0.28 * fineN), 0, 0.78);
          cr = cr * (1 - bcBand) + bcR * bcBand;
          cg = cg * (1 - bcBand) + bcG * bcBand;
          cb = cb * (1 - bcBand) + bcB * bcBand;
        }

        const ndothK = clamp(Nx * HALF_KEY[0] + Ny * HALF_KEY[1] + Nz * HALF_KEY[2], 0, 1);
        const ndothF = clamp(Nx * HALF_FILL[0] + Ny * HALF_FILL[1] + Nz * HALF_FILL[2], 0, 1);
        const wetM = 0.35 + 0.90 * smoothstep(0.30, 0.80, innerLum);
        const spec = (specLutK[(ndothK * 255) | 0] + specLutF[(ndothF * 255) | 0]) * specStr * wetM;

        cr = clamp(cr + spec * spR, 0, 255);
        cg = clamp(cg + spec * spG, 0, 255);
        cb = clamp(cb + spec * spB, 0, 255);

        outR = cr * (1 - intactTop) + topR * intactTop;
        outG = cg * (1 - intactTop) + topG * intactTop;
        outB = cb * (1 - intactTop) + topB * intactTop;

        if (recordCliff && tWall > 0.22 && tWall < 0.78 && x % sampleStep === 0 && y % sampleStep === 0) {
          newCliffPts.push({ x, y, nx: nxOut, ny: nyOut, dCrust });
        }
      }

      const dcDist = (dCrust - 0.2) / creaseWidth;
      if (dcDist > -2.5 && dcDist < 2.5) {
        let crease = Math.exp(-(dcDist * dcDist)) * remainMask;
        if (isFoil) crease *= 1 - prot;
        const cMul = 1 - creaseStr * crease;
        outR *= cMul;
        outG *= cMul;
        outB *= cMul;
      }

      if (isFoil && remainMask < origA - 0.01) {
        const fa = origA > 0 ? clamp(remainMask / origA, 0, 1) : 0;
        const s1 = remainAlpha[(y > 4 ? y - 4 : 0) * W + (x > 3 ? x - 3 : 0)];
        const s2 = remainAlpha[(y > 7 ? y - 7 : 0) * W + (x > 6 ? x - 6 : 0)];
        const s3 = remainAlpha[(y > 10 ? y - 10 : 0) * W + (x > 9 ? x - 9 : 0)];
        const shOcc = 1.0 - 0.46 * ((s1 + s2 + s3) * 0.333);
        const bgR = foilFloorRGBA[p4] * shOcc;
        const bgG = foilFloorRGBA[p4 + 1] * shOcc;
        const bgB = foilFloorRGBA[p4 + 2] * shOcc;
        dst[p4] = clamp(outR * fa + bgR * (1 - fa), 0, 255) | 0;
        dst[p4 + 1] = clamp(outG * fa + bgG * (1 - fa), 0, 255) | 0;
        dst[p4 + 2] = clamp(outB * fa + bgB * (1 - fa), 0, 255) | 0;
        dst[p4 + 3] = foilFloorRGBA[p4 + 3];
      } else {
        dst[p4] = clamp(outR, 0, 255) | 0;
        dst[p4 + 1] = clamp(outG, 0, 255) | 0;
        dst[p4 + 2] = clamp(outB, 0, 255) | 0;
        dst[p4 + 3] = clamp(remainMask * 255, 0, 255) | 0;
      }
    }
  }

  return newCliffPts;
}

const BBOX_SCRATCH = new Int32Array(5);

// Reusable 112x112 scratch arrays for <0.5ms connected-component island & thin-horn pruning (zero GC!)
const PRUNE_G = WORK_SIZE >> 2; // 112
const PRUNE_N = PRUNE_G * PRUNE_G;
const PRUNE_RAW = new Uint8Array(PRUNE_N);
const PRUNE_NEAR = new Uint8Array(PRUNE_N);
const PRUNE_ERODED = new Uint8Array(PRUNE_N);
const PRUNE_ERODED2 = new Uint8Array(PRUNE_N);
const PRUNE_DIL1 = new Uint8Array(PRUNE_N);
const PRUNE_OPEN = new Uint8Array(PRUNE_N);
const PRUNE_COMP = new Int32Array(PRUNE_N);
const PRUNE_QUEUE = new Int32Array(PRUNE_N);
const PRUNE_AREAS = new Int32Array(PRUNE_N + 1);

function erode4Near(src, dst, nearMask, G) {
  for (let gy = 0; gy < G; gy++) {
    const gRow = gy * G;
    for (let gx = 0; gx < G; gx++) {
      const gIdx = gRow + gx;
      if (!src[gIdx]) {
        dst[gIdx] = 0;
        continue;
      }
      if (!nearMask[gIdx]) {
        dst[gIdx] = 1;
        continue;
      }
      dst[gIdx] =
        gx > 0 && src[gIdx - 1] &&
        gx + 1 < G && src[gIdx + 1] &&
        gy > 0 && src[gIdx - G] &&
        gy + 1 < G && src[gIdx + G]
          ? 1
          : 0;
    }
  }
}

function dilate8Masked(src, dst, rawMask, G) {
  for (let gy = 0; gy < G; gy++) {
    const gRow = gy * G;
    const y0 = gy > 0 ? gy - 1 : 0;
    const y1 = gy + 1 < G ? gy + 1 : G - 1;
    for (let gx = 0; gx < G; gx++) {
      const gIdx = gRow + gx;
      if (!rawMask[gIdx]) {
        dst[gIdx] = 0;
        continue;
      }
      if (src[gIdx]) {
        dst[gIdx] = 1;
        continue;
      }
      let found = 0;
      const x0 = gx > 0 ? gx - 1 : 0;
      const x1 = gx + 1 < G ? gx + 1 : G - 1;
      for (let ny = y0; ny <= y1 && !found; ny++) {
        const nRow = ny * G;
        for (let nx = x0; nx <= x1; nx++) {
          if (src[nRow + nx]) {
            found = 1;
            break;
          }
        }
      }
      dst[gIdx] = found;
    }
  }
}

/**
 * Ultra-fast (<0.5ms) 112x112 2-pass morphological horn trim + connected-component island cleanup:
 *  1) Shaves narrow unsupported horns/curved whiskers (width < ~16px on edge dishes, < ~8px on foil)
 *     adjacent to bites while preserving 100% of real bite scallops & untouched edges.
 *  2) Eliminates detached floating micro-islands (<3.5% of initial edible area).
 *  3) Carves pruned cells using smooth Euclidean circular SDF disks so trimmed tips round off
 *     organically with full 3D cliffs and ZERO blocky stairsteps!
 */
function pruneIslandsAndHorns(dishState, bboxOut) {
  const W = WORK_SIZE;
  const G = PRUNE_G;
  const cfg = dishState.cfg;
  const isFoil = isVesselMode(cfg);
  const biteSdf = dishState.biteSdf;
  const origAlpha = dishState.origAlpha;
  const silverRim = dishState.silverRim || DUMMY_F32;

  // 1. Downsample solid remaining edible food to 112x112
  for (let gy = 0; gy < G; gy++) {
    const py = (gy << 2) + 2;
    const pRow = py * W;
    const gRow = gy * G;
    for (let gx = 0; gx < G; gx++) {
      const idx = pRow + (gx << 2) + 2;
      const gIdx = gRow + gx;
      if (origAlpha[idx] > 0.35 && biteSdf[idx] > -0.5 && (!isFoil || silverRim[idx] < 0.45)) {
        PRUNE_RAW[gIdx] = 1;
        PRUNE_NEAR[gIdx] = biteSdf[idx] < 58 ? 1 : 0;
      } else {
        PRUNE_RAW[gIdx] = 0;
        PRUNE_NEAR[gIdx] = 0;
      }
    }
  }

  // 2. Morphological opening on bite-adjacent cells:
  //    3-pass opening on edge dishes (chicken/coldnoodle) shaves skinny curved horns/tails (<24px wide)
  //    while 3-pass masked dilation recovers 100% of every plump chunk's exact dental scallops!
  //    1-pass opening on foil_bowl trims thin <8px noodle slivers cleanly.
  if (cfg.mode === "edge") {
    erode4Near(PRUNE_RAW, PRUNE_ERODED, PRUNE_NEAR, G);
    erode4Near(PRUNE_ERODED, PRUNE_ERODED2, PRUNE_NEAR, G);
    erode4Near(PRUNE_ERODED2, PRUNE_ERODED, PRUNE_NEAR, G);
    // Safety guard: if dish is on its tiny last mouthful and 3-pass erased everything, fall back to 1-pass!
    let coreCount = 0;
    for (let i = 0; i < PRUNE_N; i++) coreCount += PRUNE_ERODED[i];
    if (coreCount >= 18) {
      dilate8Masked(PRUNE_ERODED, PRUNE_DIL1, PRUNE_RAW, G);
      dilate8Masked(PRUNE_DIL1, PRUNE_ERODED2, PRUNE_RAW, G);
      dilate8Masked(PRUNE_ERODED2, PRUNE_OPEN, PRUNE_RAW, G);
    } else {
      erode4Near(PRUNE_RAW, PRUNE_ERODED, PRUNE_NEAR, G);
      dilate8Masked(PRUNE_ERODED, PRUNE_OPEN, PRUNE_RAW, G);
    }
  } else if (isFoil) {
    erode4Near(PRUNE_RAW, PRUNE_ERODED, PRUNE_NEAR, G);
    dilate8Masked(PRUNE_ERODED, PRUNE_OPEN, PRUNE_RAW, G);
  } else {
    PRUNE_OPEN.set(PRUNE_RAW);
  }

  // 3. 4-connected BFS connected-component labeling
  PRUNE_COMP.fill(0);
  let numComps = 0;
  let maxArea = 0;

  for (let i = 0; i < PRUNE_N; i++) {
    if (!PRUNE_OPEN[i] || PRUNE_COMP[i] !== 0) continue;
    numComps++;
    let head = 0;
    let tail = 0;
    PRUNE_QUEUE[tail++] = i;
    PRUNE_COMP[i] = numComps;

    while (head < tail) {
      const cur = PRUNE_QUEUE[head++];
      const cx = cur % G;
      const cy = (cur - cx) / G;
      if (cx > 0) {
        const n = cur - 1;
        if (PRUNE_OPEN[n] && PRUNE_COMP[n] === 0) { PRUNE_COMP[n] = numComps; PRUNE_QUEUE[tail++] = n; }
      }
      if (cx + 1 < G) {
        const n = cur + 1;
        if (PRUNE_OPEN[n] && PRUNE_COMP[n] === 0) { PRUNE_COMP[n] = numComps; PRUNE_QUEUE[tail++] = n; }
      }
      if (cy > 0) {
        const n = cur - G;
        if (PRUNE_OPEN[n] && PRUNE_COMP[n] === 0) { PRUNE_COMP[n] = numComps; PRUNE_QUEUE[tail++] = n; }
      }
      if (cy + 1 < G) {
        const n = cur + G;
        if (PRUNE_OPEN[n] && PRUNE_COMP[n] === 0) { PRUNE_COMP[n] = numComps; PRUNE_QUEUE[tail++] = n; }
      }
    }

    PRUNE_AREAS[numComps] = tail;
    if (tail > maxArea) maxArea = tail;
  }

  // Minimum surviving island area (~3.5% of initial edible footprint, safely preserving skewer cubes & berries!)
  const initCells = dishState.initialEdible * 0.25;
  const pct = cfg.mode === "skewers" ? 0.024 : cfg.mode === "tanghulu" ? 0.028 : 0.036;
  const minCells = Math.max(10, Math.round(initCells * pct));

  // 4. Smoothly carve pruned micro-islands & trimmed thin horns using Euclidean disk SDFs (ZERO stairsteps!)
  let dX0 = bboxOut[0];
  let dY0 = bboxOut[1];
  let dX1 = bboxOut[2];
  let dY1 = bboxOut[3];
  let changed = bboxOut[4];
  const cliffPad = Math.ceil(68 * SCALE + cfg.crustJaggedAmp * SCALE + 14);

  for (let gy = 0; gy < G; gy++) {
    const gRow = gy * G;
    for (let gx = 0; gx < G; gx++) {
      const gIdx = gRow + gx;
      if (!PRUNE_RAW[gIdx]) continue;
      const cid = PRUNE_COMP[gIdx];
      const isPrunedIsland = cid > 0 && PRUNE_AREAS[cid] < minCells && (numComps > 1 || PRUNE_AREAS[cid] < minCells * 0.65);
      const isTrimmedHorn = cid === 0;
      if (!isPrunedIsland && !isTrimmedHorn) continue;

      const ccx = (gx << 2) + 2;
      const ccy = (gy << 2) + 2;
      const rad = isPrunedIsland ? 9.5 : 6.2;
      const influence = Math.ceil(rad + (isPrunedIsland ? 12 : 24));
      const px0 = Math.max(0, ccx - influence);
      const py0 = Math.max(0, ccy - influence);
      const px1 = Math.min(W - 1, ccx + influence);
      const py1 = Math.min(W - 1, ccy + influence);

      for (let y = py0; y <= py1; y++) {
        const row = y * W;
        const dy = y - ccy;
        for (let x = px0; x <= px1; x++) {
          const idx = row + x;
          if (origAlpha[idx] <= 0.004) continue;
          if (isFoil && silverRim[idx] > 0.5) continue;
          const dx = x - ccx;
          const dDisk = Math.sqrt(dx * dx + dy * dy) - rad;
          if (isPrunedIsland && dDisk < 0) {
            // Fully extinguish micro-island so zero ghost cliff lingers
            if (biteSdf[idx] > -36.0) biteSdf[idx] = -36.0;
          } else if (dDisk < biteSdf[idx]) {
            biteSdf[idx] = dDisk;
          }
        }
      }

      changed = 1;
      const ex0 = Math.max(0, px0 - cliffPad);
      const ey0 = Math.max(0, py0 - cliffPad);
      const ex1 = Math.min(W - 1, px1 + cliffPad);
      const ey1 = Math.min(W - 1, py1 + cliffPad);
      if (ex0 < dX0) dX0 = ex0;
      if (ey0 < dY0) dY0 = ey0;
      if (ex1 > dX1) dX1 = ex1;
      if (ey1 > dY1) dY1 = ey1;
    }
  }

  bboxOut[0] = dX0;
  bboxOut[1] = dY0;
  bboxOut[2] = dX1;
  bboxOut[3] = dY1;
  bboxOut[4] = changed;
}

function applyBiteSdfAndShade(dishState, biteSpecs, recordCliff = true) {
  const W = WORK_SIZE;
  const cfg = dishState.cfg;
  const isFoil = isVesselMode(cfg);
  const tearAmp = cfg.tearAmp * SCALE;
  const skipLimit = 68 * SCALE + cfg.crustJaggedAmp * SCALE + 18;
  const silverRim = dishState.silverRim || DUMMY_F32;

  BBOX_SCRATCH[0] = W - 1;
  BBOX_SCRATCH[1] = W - 1;
  BBOX_SCRATCH[2] = 0;
  BBOX_SCRATCH[3] = 0;
  BBOX_SCRATCH[4] = 0;

  for (let bi = 0; bi < biteSpecs.length; bi++) {
    carveSingleBiteSdf(
      dishState.biteSdf,
      dishState.origAlpha,
      dishState.tearNoise,
      silverRim,
      isFoil,
      biteSpecs[bi],
      tearAmp,
      cfg.toothAmp,
      cfg.toothCount,
      skipLimit,
      (dishState.bites + 1) * 137 + bi * 53,
      BBOX_SCRATCH
    );
  }

  if (!BBOX_SCRATCH[4] || BBOX_SCRATCH[2] < BBOX_SCRATCH[0] || BBOX_SCRATCH[3] < BBOX_SCRATCH[1]) {
    return [];
  }

  // Eliminate any floating micro-islands (<3% area) & thin unsupported horns (<8px) BEFORE blurring & shading!
  pruneIslandsAndHorns(dishState, BBOX_SCRATCH);

  const expand = isFoil ? 12 : 4;
  const dirtyX0 = Math.max(0, BBOX_SCRATCH[0] - expand);
  const dirtyY0 = Math.max(0, BBOX_SCRATCH[1] - expand);
  const dirtyX1 = Math.min(W - 1, BBOX_SCRATCH[2] + expand);
  const dirtyY1 = Math.min(W - 1, BBOX_SCRATCH[3] + expand);

  const pX0 = Math.max(0, dirtyX0 - 2);
  const pY0 = Math.max(0, dirtyY0 - 2);
  const pX1 = Math.min(W - 1, dirtyX1 + 2);
  const pY1 = Math.min(W - 1, dirtyY1 + 2);
  boxBlurRect(dishState.biteSdf, dishState.dSmoothScratch, dishState.blurTmpScratch, W, W, pX0, pY0, pX1, pY1, 2, 140.0);
  boxBlurRect(dishState.dSmoothScratch, dishState.dSmoothScratch, dishState.blurTmpScratch, W, W, dirtyX0, dirtyY0, dirtyX1, dirtyY1, 2, 140.0);

  const newCliffPts = shadeDirtyRect(dishState, dirtyX0, dirtyY0, dirtyX1, dirtyY1, recordCliff);
  dishState.dishCtx.putImageData(dishState.dishImgData, 0, 0, dirtyX0, dirtyY0, dirtyX1 - dirtyX0 + 1, dirtyY1 - dirtyY0 + 1);
  return newCliffPts;
}

// =============================================================================
// Persistent Aftermath Stamps: Grease Sheen, Real Crumbs, Tanghulu Glass Cracks
// =============================================================================

function stampTableOilSpot(dishState, wx, wy, radius, alphaScale = 1.0) {
  const cfg = dishState.cfg;
  if (!cfg.tableOilStrength || cfg.tableOilStrength <= 0.01) return;
  const ctx = dishState.stainCanvas.getContext("2d");
  const rng = dishState.rng;
  const [or, og, ob] = cfg.oilTint || [88, 48, 18];

  ctx.save();
  // Soft warm translucent oil blotches localized right under the eaten bite (no hazy gray sheet!)
  const count = 2 + ((rng() * 3) | 0);
  for (let i = 0; i < count; i++) {
    const ox = wx + (rng() - 0.5) * radius * 0.9;
    const oy = wy + (rng() - 0.5) * radius * 0.9;
    const rr = radius * (0.22 + rng() * 0.36);
    const grad = ctx.createRadialGradient(ox, oy, rr * 0.12, ox, oy, rr);
    const a = cfg.tableOilStrength * alphaScale * (0.28 + rng() * 0.22);
    grad.addColorStop(0, `rgba(${or}, ${og}, ${ob}, ${a.toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(${or}, ${og}, ${ob}, ${(a * 0.45).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${or}, ${og}, ${ob}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(ox, oy, rr, rr * (0.68 + rng() * 0.45), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    // Subtle tiny glossy oil droplet highlight
    if (rng() < 0.65) {
      ctx.fillStyle = `rgba(255, 228, 168, ${(a * 0.55).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ox - rr * 0.24, oy - rr * 0.22, Math.max(1.0, rr * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function stampOilDroplet(dishState, wx, wy, rad = 4.5) {
  stampTableOilSpot(dishState, wx, wy, rad * 2.2, 0.65);
}

function stampRealCrumbs(dishState, wx, wy, spreadR, count) {
  const chips = dishState.crumbChips;
  if (!chips || chips.length === 0 || count <= 0) return;
  const ctx = dishState.crumbCanvas.getContext("2d");
  const rng = dishState.rng;
  const W = WORK_SIZE;
  const finePoolLen = Math.min(chips.length, 21);

  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.72) * spreadR;
    const cx = wx + Math.cos(ang) * dist;
    const cy = wy + Math.sin(ang) * dist;
    if (cx < 14 || cx > W - 14 || cy < 14 || cy > W - 14) continue;

    // 80%+ fine golden crispy crumbs (2.5-6.5px), only 2-3 slightly larger accent flakes per bite!
    const isAccent = i < 2 && chips.length > 18;
    const chipIdx = isAccent ? 18 + ((rng() * (chips.length - 18)) | 0) : (rng() * finePoolLen) | 0;
    const chip = chips[chipIdx];
    const scale = isAccent ? 0.62 + rng() * 0.14 : 0.55 + rng() * 0.17;
    const drawS = chip.size * scale;
    const rot = rng() * Math.PI * 2;

    // Delicate nestled directional warm shadow
    ctx.save();
    ctx.translate(cx + 1.0, cy + 1.3);
    ctx.rotate(rot);
    ctx.fillStyle = "rgba(18, 8, 3, 0.42)";
    ctx.beginPath();
    ctx.ellipse(0, 0, drawS * 0.36, drawS * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Real-cropped polygonal crumb chip!
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.drawImage(chip.atlas, chip.sx, chip.sy, chip.size, chip.size, -drawS * 0.5, -drawS * 0.5, drawS, drawS);
    ctx.restore();
  }
}

function stampTanghuluCracksAndShards(dishState, newCliffPts, biteX, biteY) {
  const W = WORK_SIZE;
  const rng = dishState.rng;
  const remain = dishState.remainAlpha;

  // 1. Radiating spiderweb white-gold glass candy hairline cracks onto intact berry flesh!
  if (dishState.cracksCanvas && newCliffPts.length > 0) {
    const cctx = dishState.cracksCanvas.getContext("2d");
    cctx.save();
    cctx.lineCap = "round";
    cctx.lineJoin = "round";
    const numCracks = Math.min(12, Math.max(5, (newCliffPts.length / 4) | 0));
    for (let i = 0; i < numCracks; i++) {
      const pt = newCliffPts[(rng() * newCliffPts.length) | 0];
      // Radiate inward into intact berry opposite cliff normal
      let ang = Math.atan2(-pt.ny, -pt.nx) + (rng() - 0.5) * 0.95;
      const segs = 3 + ((rng() * 3) | 0);
      const pts = [[pt.x, pt.y]];
      for (let s = 0; s < segs; s++) {
        const step = (4.5 + rng() * 6.5) * SCALE;
        ang += (rng() - 0.5) * 0.7;
        const nx = pts[pts.length - 1][0] + Math.cos(ang) * step;
        const ny = pts[pts.length - 1][1] + Math.sin(ang) * step;
        const ix = nx | 0;
        const iy = ny | 0;
        if (ix >= 2 && ix < W - 2 && iy >= 2 && iy < W - 2 && remain[iy * W + ix] > 0.55) {
          pts.push([nx, ny]);
        } else {
          break;
        }
      }
      if (pts.length >= 2) {
        // Subtle dark ruby refraction shadow beneath crack
        cctx.strokeStyle = "rgba(95, 18, 8, 0.48)";
        cctx.lineWidth = 1.8;
        cctx.beginPath();
        pts.forEach((p, idx) => (idx === 0 ? cctx.moveTo(p[0] + 0.8, p[1] + 0.8) : cctx.lineTo(p[0] + 0.8, p[1] + 0.8)));
        cctx.stroke();

        // Razor-sharp gleaming white-gold glass fracture line!
        cctx.strokeStyle = "rgba(255, 248, 226, 0.90)";
        cctx.lineWidth = 0.95;
        cctx.beginPath();
        pts.forEach((p, idx) => (idx === 0 ? cctx.moveTo(p[0], p[1]) : cctx.lineTo(p[0], p[1])));
        cctx.stroke();

        // Fine forked micro-crack branch
        if (pts.length >= 3 && rng() < 0.72) {
          const bp = pts[1];
          const ba = ang + (rng() < 0.5 ? -0.82 : 0.82);
          const bx = bp[0] + Math.cos(ba) * 7.5 * SCALE;
          const by = bp[1] + Math.sin(ba) * 7.5 * SCALE;
          if (remain[clamp(by | 0, 0, W - 1) * W + clamp(bx | 0, 0, W - 1)] > 0.5) {
            cctx.strokeStyle = "rgba(255, 244, 214, 0.72)";
            cctx.lineWidth = 0.75;
            cctx.beginPath();
            cctx.moveTo(bp[0], bp[1]);
            cctx.lineTo(bx, by);
            cctx.stroke();
          }
        }
      }
    }
    cctx.restore();
  }

  // 2. Faceted translucent amber shattered sugar-glass shards scattered on walnut wood!
  const sctx = dishState.crumbCanvas.getContext("2d");
  const nShards = 9 + ((rng() * 6) | 0);
  for (let i = 0; i < nShards; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = (14 + rng() * 58) * SCALE;
    const sx = biteX + Math.cos(ang) * dist;
    const sy = biteY + Math.sin(ang) * dist;
    if (sx < 16 || sx > W - 16 || sy < 16 || sy > W - 16) continue;

    const rad = (3.2 + rng() * 6.5) * SCALE;
    const nv = 3 + ((rng() * 3) | 0);
    const a0 = rng() * Math.PI * 2;
    const poly = [];
    for (let v = 0; v < nv; v++) {
      const a = a0 + (v / nv) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const r = rad * (0.45 + rng() * 0.6);
      poly.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
    }

    sctx.save();
    // Cast shadow
    sctx.fillStyle = "rgba(24, 10, 4, 0.34)";
    sctx.beginPath();
    poly.forEach((p, idx) => (idx === 0 ? sctx.moveTo(p[0] + 1.8, p[1] + 2.3) : sctx.lineTo(p[0] + 1.8, p[1] + 2.3)));
    sctx.closePath();
    sctx.fill();

    // Translucent golden-amber glass facet
    const rr = 232 + ((rng() * 23) | 0);
    const gg = 158 + ((rng() * 42) | 0);
    const bb = 48 + ((rng() * 40) | 0);
    sctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${(0.44 + rng() * 0.24).toFixed(2)})`;
    sctx.strokeStyle = "rgba(255, 238, 182, 0.86)";
    sctx.lineWidth = 0.85;
    sctx.beginPath();
    poly.forEach((p, idx) => (idx === 0 ? sctx.moveTo(p[0], p[1]) : sctx.lineTo(p[0], p[1])));
    sctx.closePath();
    sctx.fill();
    sctx.stroke();

    // Crisp bright glass specular edge
    sctx.strokeStyle = "rgba(255, 255, 246, 0.94)";
    sctx.lineWidth = 0.9;
    sctx.beginPath();
    sctx.moveTo(poly[0][0], poly[0][1]);
    sctx.lineTo(poly[1][0], poly[1][1]);
    sctx.stroke();
    sctx.restore();
  }
}

// Clean up Tanghulu cracks on pixels that were just completely eaten away
function pruneTanghuluCracks(dishState) {
  if (!dishState.cracksCanvas) return;
  const W = WORK_SIZE;
  const ctx = dishState.cracksCanvas.getContext("2d");
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(dishState.dishCanvas, 0, 0, W, W);
  ctx.restore();
}

function refreshFoilEdibleMask(dishState) {
  if (!dishState.edibleMaskCanvas || !dishState.edibleMaskImgData) return;
  const W = WORK_SIZE;
  const remain = dishState.remainAlpha;
  const rim = dishState.silverRim;
  const basin = dishState.innerBasin;
  const data = dishState.edibleMaskImgData.data;
  for (let i = 0; i < W * W; i++) {
    const a = remain[i] * (1 - rim[i]) * basin[i];
    data[i * 4 + 3] = a > 0.08 ? clamp(a * 255, 0, 255) | 0 : 0;
  }
  dishState.edibleMaskCtx.putImageData(dishState.edibleMaskImgData, 0, 0);
}

// Mask an equal-size WORK_SIZE offscreen canvas to remaining edible food (1:1 at 0,0)
export function maskWorkCanvasToFood(targetCtx, dishState) {
  if (!targetCtx || !dishState) return;
  const W = WORK_SIZE;
  const maskCanvas = isVesselMode(dishState.cfg) ? dishState.edibleMaskCanvas : dishState.dishCanvas;
  if (!maskCanvas) return;
  targetCtx.save();
  targetCtx.globalCompositeOperation = "destination-in";
  targetCtx.drawImage(maskCanvas, 0, 0, W, W);
  targetCtx.restore();
}

// Clip persistent sauce/toppings cleanly to remaining edible food (zero floating toppings in bitten voids!)
export function pruneSauceLayer(dishState) {
  if (!dishState || !dishState.sauceCtx) return;
  const W = WORK_SIZE;
  if (isVesselMode(dishState.cfg)) {
    refreshFoilEdibleMask(dishState);
  }
  const maskCanvas = isVesselMode(dishState.cfg) ? dishState.edibleMaskCanvas : dishState.dishCanvas;
  const sctx = dishState.sauceCtx;
  sctx.save();
  sctx.globalCompositeOperation = "destination-in";
  sctx.drawImage(maskCanvas, 0, 0, W, W);
  sctx.restore();

  if (dishState.activePopRocks && dishState.activePopRocks.length > 0) {
    const remain = dishState.remainAlpha;
    const rim = dishState.silverRim;
    for (let i = dishState.activePopRocks.length - 1; i >= 0; i--) {
      const pr = dishState.activePopRocks[i];
      const idx = clamp(pr.y | 0, 0, W - 1) * W + clamp(pr.x | 0, 0, W - 1);
      if (remain[idx] < 0.25 || (rim && rim[idx] > 0.45)) {
        dishState.activePopRocks.splice(i, 1);
      }
    }
  }
}

// Sample valid remaining edible pixels & bounding box in WORK_SIZE coords for smart sauce targeting
export function sampleEdibleFoodPoints(dishState, count = 24) {
  const W = WORK_SIZE;
  const remain = dishState.remainAlpha;
  const isFoil = isVesselMode(dishState.cfg);
  const rim = dishState.silverRim;
  const basin = dishState.innerBasin;

  const pool = [];
  let minX = W;
  let maxX = 0;
  let minY = W;
  let maxY = 0;

  for (let y = 14; y < W - 14; y += 5) {
    const row = y * W;
    for (let x = 14; x < W - 14; x += 5) {
      const idx = row + x;
      if (remain[idx] > 0.52 && (!isFoil || (basin[idx] > 0.42 && rim[idx] < 0.32))) {
        pool.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const n = pool.length >> 1;
  if (n === 0) {
    return {
      points: [],
      bounds: { minX: W * 0.25, maxX: W * 0.75, minY: W * 0.25, maxY: W * 0.75, cx: W * 0.5, cy: W * 0.5 },
    };
  }

  const points = [];
  for (let i = 0; i < count; i++) {
    const pick = ((Math.random() * n) | 0) * 2;
    points.push({
      x: clamp(pool[pick] + (Math.random() - 0.5) * 6, 12, W - 12),
      y: clamp(pool[pick + 1] + (Math.random() - 0.5) * 6, 12, W - 12),
    });
  }

  return {
    points,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
    },
  };
}

// =============================================================================
// Smart "所点即所咬" Edge-Inward Bite Planner (All 5 Dish Modes!)
// =============================================================================

function findNearestPixelByCondition(remainAlpha, startX, startY, wantFood, maxDist, extraCheck = null) {
  const W = WORK_SIZE;
  const sx = clamp(Math.round(startX), 0, W - 1);
  const sy = clamp(Math.round(startY), 0, W - 1);

  let bestX = sx;
  let bestY = sy;
  let bestD = Infinity;

  // Cast 32 rays outward — ultra fast (~0.06ms) and finds the exact closest edge!
  const nRays = 32;
  for (let i = 0; i < nRays; i++) {
    const ang = (i / nRays) * Math.PI * 2;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    for (let dist = 3; dist <= maxDist; dist += 3) {
      if (dist >= bestD) break;
      const px = Math.round(sx + dx * dist);
      const py = Math.round(sy + dy * dist);
      if (px < 0 || px >= W || py < 0 || py >= W) {
        if (!wantFood) {
          bestD = dist;
          bestX = clamp(px, 0, W - 1);
          bestY = clamp(py, 0, W - 1);
        }
        break;
      }
      const idx = py * W + px;
      const isFood = remainAlpha[idx] > 0.35 && (!extraCheck || extraCheck(idx));
      if (isFood === wantFood) {
        bestD = dist;
        bestX = px;
        bestY = py;
        break;
      }
    }
  }

  return bestD < Infinity ? { x: bestX, y: bestY, dist: bestD } : null;
}

function findGlobalNearestFood(remainAlpha, fx, fy, extraCheck = null) {
  const W = WORK_SIZE;
  let bestD2 = Infinity;
  let bestX = W * 0.5;
  let bestY = W * 0.5;
  for (let y = 4; y < W - 4; y += 6) {
    const row = y * W;
    for (let x = 4; x < W - 4; x += 6) {
      const idx = row + x;
      if (remainAlpha[idx] > 0.4 && (!extraCheck || extraCheck(idx))) {
        const d2 = (x - fx) ** 2 + (y - fy) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestX = x;
          bestY = y;
        }
      }
    }
  }
  return bestD2 < Infinity ? { x: bestX, y: bestY, dist: Math.sqrt(bestD2) } : null;
}

function measureRemainingRatio(dishState) {
  const W = WORK_SIZE;
  const { remainAlpha, cfg, innerBasin, silverRim } = dishState;
  let count = 0;
  for (let y = 0; y < W; y += 2) {
    const row = y * W;
    for (let x = 0; x < W; x += 2) {
      const idx = row + x;
      if (isVesselMode(cfg)) {
        if (innerBasin[idx] > 0.45 && silverRim[idx] < 0.35 && remainAlpha[idx] > 0.45) count++;
      } else {
        if (remainAlpha[idx] > 0.45) count++;
      }
    }
  }
  return count / dishState.initialEdible;
}

function clearEntireDish(dishState) {
  const W = WORK_SIZE;
  const { cfg, remainAlpha, dishImgData, dishCtx, foilFloorRGBA, silverRim, outerRGBA, origAlpha } = dishState;
  const dst = dishImgData.data;

  if (isVesselMode(cfg)) {
    for (let i = 0; i < W * W; i++) {
      const p4 = i * 4;
      const prot = silverRim[i];
      if (prot > 0.45) {
        const k = smoothstep(0.45, 0.85, prot);
        dst[p4] = (outerRGBA[p4] * k + foilFloorRGBA[p4] * (1 - k)) | 0;
        dst[p4 + 1] = (outerRGBA[p4 + 1] * k + foilFloorRGBA[p4 + 1] * (1 - k)) | 0;
        dst[p4 + 2] = (outerRGBA[p4 + 2] * k + foilFloorRGBA[p4 + 2] * (1 - k)) | 0;
        dst[p4 + 3] = foilFloorRGBA[p4 + 3];
        remainAlpha[i] = origAlpha[i] * prot;
      } else if (origAlpha[i] > 0.004) {
        dst[p4] = foilFloorRGBA[p4];
        dst[p4 + 1] = foilFloorRGBA[p4 + 1];
        dst[p4 + 2] = foilFloorRGBA[p4 + 2];
        dst[p4 + 3] = foilFloorRGBA[p4 + 3];
        remainAlpha[i] = 0;
      }
    }
    dishCtx.putImageData(dishImgData, 0, 0);
  } else {
    remainAlpha.fill(0);
    dst.fill(0);
    dishCtx.clearRect(0, 0, W, W);
    if (dishState.cracksCanvas) {
      dishState.cracksCanvas.getContext("2d").clearRect(0, 0, W, W);
    }
  }

  if (dishState.sauceCtx) {
    dishState.sauceCtx.clearRect(0, 0, W, W);
  }
  dishState.activePopRocks = [];
  dishState.cliffPoints = [];
  dishState.drips = [];
  dishState.strands = [];
  dishState.remainingRatio = 0;
  dishState.cleared = true;
  if (dishState.skewerStates) {
    for (const sk of dishState.skewerStates) {
      sk.cleared = true;
      sk.chunksEaten.fill(true);
    }
  }
  if (dishState.berryStates) {
    dishState.berryStates.fill(2);
  }
  updateDynamicShadow(dishState);
}

/**
 * Execute ONE tactile, physically accurate bite at work-canvas coordinates (fx, fy).
 * Handles all 5 dish archetypes, updates dirty rect in <10ms, spawns live drips/strands/crumbs,
 * and auto-finishes cleanly when remaining food drops below clearThreshold.
 */
export function performBiteOnDish(dishState, fx, fy, { isFever = false, scaleMult = 1.0 } = {}) {
  if (dishState.cleared) return null;

  const W = WORK_SIZE;
  const cfg = dishState.cfg;
  const rng = dishState.rng;
  // Allow big-bite golden arc hits (up to 1.70x) to carve a noticeably juicier mouthful!
  const sizeBoost = clamp(isFever ? Math.max(scaleMult, 1.38) : scaleMult, 0.78, 1.70);

  const biteSpecs = [];
  let impactX = clamp(fx, 20, W - 20);
  let impactY = clamp(fy, 20, W - 20);
  let stage = "crack";
  let skewerExposed = false;

  // =========================================================================
  // MODE 1: TANGHULU — Berry-by-Berry (Half-Bite with Glass Cracks -> Clean Devour!)
  // =========================================================================
  if (cfg.mode === "tanghulu") {
    const berries = cfg.berries;
    const states = dishState.berryStates;

    // Find closest uneaten berry to click (prioritizing clicked berry if within ~56px, else top-most remaining)
    let targetIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < berries.length; i++) {
      if (states[i] >= 2) continue;
      const bx = berries[i].cx * SCALE;
      const by = berries[i].cy * SCALE;
      const d = Math.hypot(fx - bx, fy - by);
      if (d < bestDist) {
        bestDist = d;
        targetIdx = i;
      }
    }
    if (targetIdx < 0) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage: "devour",
        justCleared: true,
        skewerExposed: true,
        remainingRatio: 0,
        newCliffPts: [],
      };
    }

    const berry = berries[targetIdx];
    const bx = berry.cx * SCALE;
    const by = berry.cy * SCALE;
    impactX = bx;
    impactY = by;

    // Stick axis angle (~ -75.5 deg pointing up-right)
    const stickAng = Math.atan2(26 - 608, 390 - 239);
    const perpAng = stickAng + Math.PI * 0.5;

    if (states[targetIdx] === 0 && !isFever && scaleMult < 1.35) {
      // Bite 1 on this berry: Crisp diagonal crescent bite exposing luminous crimson flesh + spiderweb glass cracks!
      stage = "crack";
      states[targetIdx] = 1;
      const sideSign = fx >= bx - 6 ? 1 : -1;
      const biteCx = bx + Math.cos(perpAng) * sideSign * 34 * SCALE + Math.cos(stickAng) * 14 * SCALE;
      const biteCy = by + Math.sin(perpAng) * sideSign * 34 * SCALE + Math.sin(stickAng) * 14 * SCALE;
      const inwardAng = Math.atan2(by - biteCy, bx - biteCx);
      biteSpecs.push({
        cx: biteCx,
        cy: biteCy,
        angle: inwardAng,
        rx: 56 * SCALE * Math.min(scaleMult, 1.15),
        ry: 52 * SCALE * Math.min(scaleMult, 1.15),
        toothAmp: 4.8,
        openBack: true,
        backLen: 88 * SCALE,
        seed: (dishState.bites + 1) * 73 + targetIdx * 19,
      });
    } else {
      // Bite 2 (or FEVER smash): Devour this whole berry cleanly down to the narrow waist, exposing clean bamboo stick!
      // Note: in single_bite_sdf, ry is along `angle` and rx is perpendicular to `angle`,
      // so setting angle = stickAng gives 88px full-width sweep across berry & tight 50px cut along the stick waist!
      stage = "devour";
      states[targetIdx] = 2;
      // Top berry extends slightly upward past the top candy cap so zero red tip flake remains on the stick!
      const isTopBerry = targetIdx === 0;
      const isBotBerry = targetIdx === berries.length - 1;
      const tipShift = isTopBerry ? 18 * SCALE : isBotBerry ? -14 * SCALE : 0;
      biteSpecs.push({
        cx: bx + Math.cos(stickAng) * tipShift,
        cy: by + Math.sin(stickAng) * tipShift,
        angle: stickAng,
        rx: 92 * SCALE, // Full berry width laterally across stick (zero side slivers!)
        ry: (isTopBerry ? 68 : isBotBerry ? 64 : 50) * SCALE, // Cleanly clears top candy tip while protecting adjacent berry!
        toothAmp: 3.6,
        openBack: false,
        seed: (dishState.bites + 1) * 89 + targetIdx * 31,
      });
    }

    const newCliffPts = applyBiteSdfAndShade(dishState, biteSpecs, true);
    pruneTanghuluCracks(dishState);
    pruneSauceLayer(dishState);
    stampTanghuluCracksAndShards(dishState, newCliffPts, impactX, impactY);
    stampTableOilSpot(dishState, impactX, impactY, 34 * SCALE, 0.7);

    dishState.bites += 1;
    const allBerriesGone = states.every((s) => s >= 2);
    if (allBerriesGone) {
      clearEntireDish(dishState);
      skewerExposed = true;
      return {
        hit: true,
        impactX,
        impactY,
        stage,
        justCleared: true,
        skewerExposed,
        remainingRatio: 0,
        newCliffPts,
      };
    }

    dishState.remainingRatio = measureRemainingRatio(dishState);
    updateDynamicShadow(dishState);
    refreshCliffAnchors(dishState, newCliffPts);
    spawnBiteDripsAndStrands(dishState, newCliffPts);
    return {
      hit: true,
      impactX,
      impactY,
      stage,
      justCleared: false,
      skewerExposed: false,
      remainingRatio: dishState.remainingRatio,
      newCliffPts,
    };
  }

  // =========================================================================
  // MODE 2: PORK BELLY SKEWERS — Piece-by-Piece Along Exact 3 Bamboo Axes!
  // =========================================================================
  if (cfg.mode === "skewers") {
    const sticks = cfg.sticks;
    const skStates = dishState.skewerStates;

    // Pick closest uneaten chunk across all 3 sticks
    let bestSi = -1;
    let bestCi = -1;
    let bestScore = Infinity;

    for (let si = 0; si < sticks.length; si++) {
      if (skStates[si].cleared) continue;
      const st = sticks[si];
      const x0 = st.p0[0] * SCALE;
      const y0 = st.p0[1] * SCALE;
      const x1 = st.p1[0] * SCALE;
      const y1 = st.p1[1] * SCALE;
      const vx = x1 - x0;
      const vy = y1 - y0;
      const len = Math.hypot(vx, vy) || 1;
      // Perpendicular distance to this skewer axis
      const dPerp = Math.abs((fx - x0) * -(vy / len) + (fy - y0) * (vx / len));

      for (let ci = 0; ci < st.chunks.length; ci++) {
        if (skStates[si].chunksEaten[ci]) continue;
        const t = st.chunks[ci];
        const cx = x0 + vx * t;
        const cy = y0 + vy * t;
        // Favor exact clicked chunk, with gentle tie-break toward tip-down natural eating
        const d = Math.hypot(fx - cx, fy - cy) + dPerp * 0.45 + ci * 4.0;
        if (d < bestScore) {
          bestScore = d;
          bestSi = si;
          bestCi = ci;
        }
      }
    }

    if (bestSi < 0) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage: "devour",
        justCleared: true,
        skewerExposed: false,
        remainingRatio: 0,
        newCliffPts: [],
      };
    }

    const st = sticks[bestSi];
    const x0 = st.p0[0] * SCALE;
    const y0 = st.p0[1] * SCALE;
    const x1 = st.p1[0] * SCALE;
    const y1 = st.p1[1] * SCALE;
    const downStickAng = Math.atan2(y0 - y1, x0 - x1); // ~130 deg (tip -> handle)

    const chunksToEat = [bestCi];
    // During FEVER, strip 2 adjacent chunks in one juicy chomp!
    if (isFever) {
      const nextCi = skStates[bestSi].chunksEaten.findIndex((eaten, idx) => !eaten && idx !== bestCi && Math.abs(idx - bestCi) === 1);
      if (nextCi >= 0) chunksToEat.push(nextCi);
    }

    for (const ci of chunksToEat) {
      skStates[bestSi].chunksEaten[ci] = true;
      const t = st.chunks[ci];
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      impactX = cx;
      impactY = cy;

      // Top chunk extends cleanly past tip (t=0.88), bottom extends past base (t=0.18) so zero meat scraps dangle!
      const isTop = ci === 0;
      const isBot = ci === st.chunks.length - 1;
      biteSpecs.push({
        cx: cx + (isTop ? (x1 - x0) * 0.04 : isBot ? -(x1 - x0) * 0.04 : 0),
        cy: cy + (isTop ? (y1 - y0) * 0.04 : isBot ? -(y1 - y0) * 0.04 : 0),
        angle: downStickAng,
        rx: 59 * SCALE, // Cleanly spans meat chunk width perpendicular to stick without clipping neighbor skewer!
        ry: (isTop || isBot ? 74 : 60) * SCALE,
        toothAmp: 5.0,
        openBack: false,
        seed: (dishState.bites + 1) * 97 + bestSi * 41 + ci * 13,
      });
    }

    stage = chunksToEat[0] % 2 === 0 ? "crack" : "devour";

    // Check if this entire bamboo skewer is now completely stripped clean!
    if (skStates[bestSi].chunksEaten.every(Boolean)) {
      skStates[bestSi].cleared = true;
      skewerExposed = true;
      // Add clean finishing sweep along this stick so zero micro-slivers cling to the charred bamboo!
      for (const tSweep of [0.22, 0.42, 0.62, 0.82]) {
        biteSpecs.push({
          cx: x0 + (x1 - x0) * tSweep,
          cy: y0 + (y1 - y0) * tSweep,
          angle: downStickAng,
          rx: 56 * SCALE,
          ry: 68 * SCALE,
          toothAmp: 3.0,
          openBack: false,
          seed: 700 + bestSi * 31,
        });
      }
    }

    const newCliffPts = applyBiteSdfAndShade(dishState, biteSpecs, true);
    pruneSauceLayer(dishState);
    stampTableOilSpot(dishState, impactX, impactY, 44 * SCALE, 0.9);
    stampRealCrumbs(dishState, impactX, impactY, 54 * SCALE, cfg.crumbCount);

    dishState.bites += 1;
    const allSticksDone = skStates.every((s) => s.cleared);
    if (allSticksDone) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage,
        justCleared: true,
        skewerExposed,
        remainingRatio: 0,
        newCliffPts,
      };
    }

    dishState.remainingRatio = measureRemainingRatio(dishState);
    if (dishState.remainingRatio <= cfg.clearThreshold) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage,
        justCleared: true,
        skewerExposed: true,
        remainingRatio: 0,
        newCliffPts,
      };
    }

    updateDynamicShadow(dishState);
    refreshCliffAnchors(dishState, newCliffPts);
    spawnBiteDripsAndStrands(dishState, newCliffPts);
    return {
      hit: true,
      impactX,
      impactY,
      stage,
      justCleared: false,
      skewerExposed,
      remainingRatio: dishState.remainingRatio,
      newCliffPts,
    };
  }

  // =========================================================================
  // MODE 3: VESSEL BOWLS (TIN-FOIL SQUID & CERAMIC LUOSIFEN) — Protected Rim!
  // =========================================================================
  if (isVesselMode(cfg)) {
    const basinCheck = (idx) => dishState.innerBasin[idx] > 0.32 && dishState.silverRim[idx] < 0.42;
    const ix = clamp(Math.round(fx), 0, W - 1);
    const iy = clamp(Math.round(fy), 0, W - 1);
    const hitFood = dishState.remainAlpha[iy * W + ix] > 0.35 && basinCheck(iy * W + ix);

    let bx = fx;
    let by = fy;
    if (!hitFood) {
      const nearest =
        findNearestPixelByCondition(dishState.remainAlpha, fx, fy, true, 120, basinCheck) ||
        findGlobalNearestFood(dishState.remainAlpha, fx, fy, basinCheck);
      if (!nearest) {
        clearEntireDish(dishState);
        return {
          hit: true,
          impactX,
          impactY,
          stage: "devour",
          justCleared: true,
          skewerExposed: false,
          remainingRatio: 0,
          newCliffPts: [],
        };
      }
      bx = nearest.x;
      by = nearest.y;
    }

    // If clicking near the vessel rim, nudge center slightly outward toward rim (silverRim shields it 100%!)
    // so zero thin noodle slivers get trapped along the protected wall!
    const vesselCx = dishState.bowlCx ?? W * 0.5;
    const vesselCy = dishState.bowlCy ?? W * 0.5;
    const dxCenter = bx - vesselCx;
    const dyCenter = by - vesselCy;
    const distFromCenter = Math.hypot(dxCenter, dyCenter);
    if (distFromCenter > 95 * SCALE) {
      const nudge = 18 * SCALE;
      bx += (dxCenter / distFromCenter) * nudge;
      by += (dyCenter / distFromCenter) * nudge;
    }

    impactX = clamp(bx, 24, W - 24);
    impactY = clamp(by, 24, W - 24);

    // Orient dental arch facing toward center of remaining food
    const inwardAng = Math.atan2(vesselCy - impactY, vesselCx - impactX) + (rng() - 0.5) * 0.45;
    stage =
      dishState.squidBody &&
      dishState.squidBody[clamp(Math.round(impactY), 0, W - 1) * W + clamp(Math.round(impactX), 0, W - 1)] > 0.35
        ? "crack"
        : "devour";

    biteSpecs.push({
      cx: impactX,
      cy: impactY,
      angle: inwardAng,
      rx: cfg.biteRx * SCALE * sizeBoost,
      ry: cfg.biteRy * SCALE * sizeBoost,
      toothAmp: cfg.toothAmp,
      openBack: false,
      seed: (dishState.bites + 1) * 113 + ((impactX * 7 + impactY) | 0),
    });

    const newCliffPts = applyBiteSdfAndShade(dishState, biteSpecs, true);
    pruneSauceLayer(dishState);
    dishState.bites += 1;
    dishState.remainingRatio = measureRemainingRatio(dishState);

    if (dishState.remainingRatio <= cfg.clearThreshold) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage,
        justCleared: true,
        skewerExposed: false,
        remainingRatio: 0,
        newCliffPts,
      };
    }

    updateDynamicShadow(dishState);
    refreshCliffAnchors(dishState, newCliffPts);
    return {
      hit: true,
      impactX,
      impactY,
      stage,
      justCleared: false,
      skewerExposed: false,
      remainingRatio: dishState.remainingRatio,
      newCliffPts,
    };
  }

  // =========================================================================
  // MODE 4: FREE-FORM EDGE-INWARD BITING (Chicken Cutlet & Cold Noodle!)
  //   Guaranteed open-back crescent mouthful from nearest outer/bitten edge
  //   toward the player's click point — NEVER punches a center cartoon hole!
  // =========================================================================
  const ix = clamp(Math.round(fx), 0, W - 1);
  const iy = clamp(Math.round(fy), 0, W - 1);
  const clickedOnFood = dishState.remainAlpha[iy * W + ix] > 0.35;

  const rx = cfg.biteRx * SCALE * sizeBoost;
  const ry = cfg.biteRy * SCALE * sizeBoost;

  let biteCx = fx;
  let biteCy = fy;
  let inwardAng = Math.PI;
  let backLen = 115 * SCALE;

  if (clickedOnFood) {
    // Find nearest void pixel (outer silhouette edge OR edge of an existing bite mark!)
    const edgeHit = findNearestPixelByCondition(dishState.remainAlpha, fx, fy, false, 260);
    if (edgeHit) {
      const ex = edgeHit.x;
      const ey = edgeHit.y;
      const dEdge = Math.max(1, edgeHit.dist);
      const ux = (fx - ex) / dEdge;
      const uy = (fy - ey) / dEdge;
      inwardAng = Math.atan2(uy, ux) + (rng() - 0.5) * 0.14;

      // Penetrate cleanly inward from the outer/bitten edge toward where player clicked!
      const pen = clamp(dEdge * 0.52, 8 * SCALE, rx * 0.55);
      biteCx = ex + ux * pen;
      biteCy = ey + uy * pen;
      // Generous open-back corridor length so sharp corners (e.g. cold noodle) clear with zero floating micro-tips!
      backLen = Math.max(155 * SCALE, pen + 92 * SCALE);
      // Outer crisp bite vs deep interior bite
      stage = dEdge < 42 * SCALE || dishState.bites === 0 ? "crack" : "devour";
    } else {
      // Fallback: enter from right-hand edge
      inwardAng = Math.atan2(W * 0.5 - fy, W * 0.5 - fx);
      stage = "crack";
    }
  } else {
    // Player clicked slightly outside the food or inside an already-bitten pocket ->
    // find nearest remaining food edge and bite right into it from the player's side!
    const foodHit =
      findNearestPixelByCondition(dishState.remainAlpha, fx, fy, true, 120) ||
      findGlobalNearestFood(dishState.remainAlpha, fx, fy);
    if (!foodHit) {
      clearEntireDish(dishState);
      return {
        hit: true,
        impactX,
        impactY,
        stage: "devour",
        justCleared: true,
        skewerExposed: false,
        remainingRatio: 0,
        newCliffPts: [],
      };
    }
    const mx = foodHit.x;
    const my = foodHit.y;
    const dist = Math.max(1, Math.hypot(mx - fx, my - fy));
    const ux = (mx - fx) / dist;
    const uy = (my - fy) / dist;
    inwardAng = Math.atan2(uy, ux) + (rng() - 0.5) * 0.14;
    biteCx = mx + ux * (14 * SCALE);
    biteCy = my + uy * (14 * SCALE);
    backLen = Math.max(72 * SCALE, dist + 42 * SCALE);
    stage = dishState.bites === 0 ? "crack" : "devour";
  }

  impactX = clamp(biteCx, 20, W - 20);
  impactY = clamp(biteCy, 20, W - 20);

  biteSpecs.push({
    cx: biteCx,
    cy: biteCy,
    angle: inwardAng,
    rx,
    ry,
    toothAmp: cfg.toothAmp,
    openBack: true,
    backLen,
    seed: (dishState.bites + 1) * 131 + ((biteCx * 3 + biteCy) | 0),
  });

  const newCliffPts = applyBiteSdfAndShade(dishState, biteSpecs, true);
  pruneSauceLayer(dishState);
  stampTableOilSpot(dishState, impactX, impactY, rx * 0.92, 0.85);
  stampRealCrumbs(dishState, impactX, impactY, rx * 1.15, cfg.crumbCount);

  dishState.bites += 1;
  dishState.remainingRatio = measureRemainingRatio(dishState);

  if (dishState.remainingRatio <= cfg.clearThreshold) {
    // Clean final finishing mouthful!
    stampTableOilSpot(dishState, W * 0.5, W * 0.5, 65 * SCALE, 0.55);
    stampRealCrumbs(dishState, impactX, impactY, 80 * SCALE, Math.max(8, cfg.crumbCount));
    clearEntireDish(dishState);
    return {
      hit: true,
      impactX,
      impactY,
      stage,
      justCleared: true,
      skewerExposed: false,
      remainingRatio: 0,
      newCliffPts,
    };
  }

  updateDynamicShadow(dishState);
  refreshCliffAnchors(dishState, newCliffPts);
  spawnBiteDripsAndStrands(dishState, newCliffPts);

  return {
    hit: true,
    impactX,
    impactY,
    stage,
    justCleared: false,
    skewerExposed: false,
    remainingRatio: dishState.remainingRatio,
    newCliffPts,
  };
}

// Keep a curated pool of valid active cliff edge anchors (for steam wisps, drips & strands!)
function refreshCliffAnchors(dishState, newCliffPts) {
  const W = WORK_SIZE;
  const remain = dishState.remainAlpha;
  // Filter old anchors that have since been eaten away
  const kept = dishState.cliffPoints.filter((p) => {
    const ix = clamp(p.x | 0, 0, W - 1);
    const iy = clamp(p.y | 0, 0, W - 1);
    return remain[iy * W + ix] > 0.25;
  });

  // Subsample new cliff points cleanly
  const rng = dishState.rng;
  const step = Math.max(1, Math.floor(newCliffPts.length / 26));
  for (let i = 0; i < newCliffPts.length; i += step) {
    kept.push(newCliffPts[i]);
  }
  while (kept.length > 72) {
    kept.splice((rng() * kept.length) | 0, 1);
  }
  dishState.cliffPoints = kept;
}

// Spawn slow viscous 3D drips + gossamer auto-bridged cheese pull strands across freshly bitten arch!
function spawnBiteDripsAndStrands(dishState, newCliffPts) {
  const cfg = dishState.cfg;
  const rng = dishState.rng;
  if (!newCliffPts || newCliffPts.length < 4) return;

  // 1) Slow viscous drips oozing from newly exposed cross-section
  if (cfg.dripCount > 0) {
    // Prefer downward/side-facing cliff edges
    const sorted = newCliffPts
      .filter((p) => p.ny > -0.35)
      .sort((a, b) => b.ny - a.ny);
    const pool = sorted.length > 4 ? sorted : newCliffPts;
    const toAdd = Math.min(cfg.dripCount, 3);
    for (let i = 0; i < toAdd; i++) {
      if (dishState.drips.length >= 12) dishState.drips.shift();
      const pick = pool[Math.min(pool.length - 1, (rng() * Math.min(pool.length, 14)) | 0)];
      if (dishState.drips.some((d) => Math.hypot(d.x - pick.x, d.y - pick.y) < 22 * SCALE)) continue;
      dishState.drips.push({
        x: pick.x,
        y: pick.y,
        nx: pick.nx * 0.45 + (rng() - 0.5) * 0.16,
        ny: Math.max(0.55, pick.ny * 0.55 + 0.65),
        len: 4 * SCALE,
        targetLen: (18 + rng() * 26) * SCALE,
        width: (3.6 + rng() * 3.0) * SCALE,
        speed: (cfg.dripSpeed || 16) * SCALE * (0.75 + rng() * 0.5),
        wigglePhase: rng() * Math.PI * 2,
        stained: false,
        life: 1.0,
      });
    }
  }

  // 2) Auto-bridged silky molten cheese strands spanning across fresh bite concavity (chicken & coldnoodle!)
  if (cfg.strandCount > 0 && newCliffPts.length >= 8) {
    const W = WORK_SIZE;
    const remain = dishState.remainAlpha;
    let added = 0;
    const maxTry = cfg.strandCount * 14;
    for (let attempt = 0; attempt < maxTry && added < cfg.strandCount; attempt++) {
      if (dishState.strands.length >= 10) break;
      const p1 = newCliffPts[(rng() * newCliffPts.length) | 0];
      const p2 = newCliffPts[(rng() * newCliffPts.length) | 0];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (dist < 34 * SCALE || dist > 130 * SCALE) continue;
      // Midpoint MUST span cleanly across the eaten bite void (not over solid uncut food!)
      const mx = clamp(((p1.x + p2.x) * 0.5) | 0, 0, W - 1);
      const my = clamp(((p1.y + p2.y) * 0.5) | 0, 0, W - 1);
      if (remain[my * W + mx] > 0.14) continue;

      dishState.strands.push({
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        sag: (8 + rng() * 14) * SCALE,
        baseWidth: (2.4 + rng() * 2.6) * SCALE,
        wobblePhase: rng() * Math.PI * 2,
        wobbleAmp: (2.5 + rng() * 2.5) * SCALE,
        age: 0,
        subFilaments: 1 + ((rng() * 2) | 0),
      });
      added++;
    }
  }
}

// Check if a point (fx, fy) in WORK_SIZE coords sits on remaining food (used for drag start / hit test)
export function isPointOnRemainingFood(dishState, fx, fy, searchRadius = 18) {
  if (dishState.cleared) return false;
  const W = WORK_SIZE;
  const ix = clamp(Math.round(fx), 0, W - 1);
  const iy = clamp(Math.round(fy), 0, W - 1);
  if (dishState.remainAlpha[iy * W + ix] > 0.32) {
    if (isVesselMode(dishState.cfg) && dishState.silverRim[iy * W + ix] > 0.5) {
      return false;
    }
    return true;
  }
  if (searchRadius <= 0) return false;
  const found = findNearestPixelByCondition(
    dishState.remainAlpha,
    fx,
    fy,
    true,
    searchRadius,
    isVesselMode(dishState.cfg) ? (idx) => dishState.silverRim[idx] < 0.45 : null
  );
  return found !== null;
}
