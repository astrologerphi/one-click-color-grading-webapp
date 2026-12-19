import {
  HSL_BAND_KEYS,
  HSL_BAND_META,
  type GradeParams,
  type HistogramData,
} from '../types/grading';

const SRGB_LUT_SIZE = 4096;
const CURVE_LUT_SIZE = 1024;

// Precomputed sRGB <-> linear LUTs for fast pixel processing
const LINEAR_TO_SRGB_LUT = new Float32Array(SRGB_LUT_SIZE + 1);
const SRGB_TO_LINEAR_LUT = new Float32Array(256);

(function initLuts() {
  for (let i = 0; i <= SRGB_LUT_SIZE; i++) {
    const c = i / SRGB_LUT_SIZE;
    LINEAR_TO_SRGB_LUT[i] =
      c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    SRGB_TO_LINEAR_LUT[i] =
      c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
})();

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function srgbByteToLinear(byteVal: number): number {
  const idx = byteVal < 0 ? 0 : byteVal > 255 ? 255 : Math.round(byteVal);
  return SRGB_TO_LINEAR_LUT[idx];
}

export function srgbToLinear(c: number): number {
  const v = clamp01(c);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  const f = c * SRGB_LUT_SIZE;
  const i = f | 0;
  const frac = f - i;
  const a = LINEAR_TO_SRGB_LUT[i];
  const b = LINEAR_TO_SRGB_LUT[i + 1];
  return a + (b - a) * frac;
}

/** Convert hue (0..360) to normalized RGB unit vector (max channel = 1, min = 0) */
function hueToRgb(hueDeg: number): [number, number, number] {
  const h = (((hueDeg % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  if (h < 1) return [1, x, 0];
  if (h < 2) return [x, 1, 0];
  if (h < 3) return [0, 1, x];
  if (h < 4) return [0, x, 1];
  if (h < 5) return [x, 0, 1];
  return [1, 0, x];
}

/**
 * Monotone cubic Hermite (Fritsch-Carlson) interpolation for the 5-point tone curve.
 * Prevents overshoot artifacts while keeping smooth analog film roll-off.
 */
export function buildToneCurveLut(params: GradeParams): Float32Array {
  const xs = [0, 0.25, 0.5, 0.75, 1.0];
  const ys = [
    clamp01(params.curveBlack / 255),
    clamp01(0.25 + params.curveShadows / 255),
    clamp01(0.5 + params.curveMidtones / 255),
    clamp01(0.75 + params.curveHighlights / 255),
    clamp01(params.curveWhite / 255),
  ];

  // Ensure strictly non-decreasing control points for well-behaved curves
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] < ys[i - 1]) ys[i] = ys[i - 1];
  }

  const n = xs.length;
  const deltas: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    deltas.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = deltas[0];
  m[n - 1] = deltas[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (deltas[i - 1] * deltas[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (deltas[i - 1] + deltas[i]) / 2;
    }
  }

  // Fritsch-Carlson monotonicity clamp
  for (let i = 0; i < n - 1; i++) {
    if (deltas[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / deltas[i];
      const b = m[i + 1] / deltas[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * deltas[i];
        m[i + 1] = t * b * deltas[i];
      }
    }
  }

  const lut = new Float32Array(CURVE_LUT_SIZE + 1);
  for (let k = 0; k <= CURVE_LUT_SIZE; k++) {
    const x = k / CURVE_LUT_SIZE;
    let seg = 0;
    if (x >= 0.75) seg = 3;
    else if (x >= 0.5) seg = 2;
    else if (x >= 0.25) seg = 1;

    const h = xs[seg + 1] - xs[seg];
    const t = (x - xs[seg]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    lut[k] = clamp01(
      h00 * ys[seg] + h10 * h * m[seg] + h01 * ys[seg + 1] + h11 * h * m[seg + 1]
    );
  }
  return lut;
}

function sampleCurve(lut: Float32Array, v: number): number {
  const c = clamp01(v);
  const f = c * CURVE_LUT_SIZE;
  const i = f | 0;
  const frac = f - i;
  const a = lut[i];
  const b = lut[i < CURVE_LUT_SIZE ? i + 1 : CURVE_LUT_SIZE];
  return a + (b - a) * frac;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d < 1e-6) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return [h * 60, s, l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  if (s <= 1e-6) return [l, l, l];
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (tIn: number) => {
    let t = tIn;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
}

/** Deterministic coordinate-seeded hash returning [-1, 1] for stable film grain */
function hashGrain(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  n = (n ^ (n >>> 16)) >>> 0;
  return (n / 4294967295) * 2 - 1;
}

/** Soft filmic highlight roll-off to preserve detail above 0.8 linear */
function softHighlightRolloff(v: number): number {
  if (v <= 0) return 0;
  if (v <= 0.78) return v;
  const excess = v - 0.78;
  return 0.78 + (0.22 * excess) / (excess + 0.22);
}

/** Fast separable box blur on a single-channel luminance buffer for Clarity */
function boxBlurLuma(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  const r = Math.max(1, Math.min(radius, 24));
  const win = 2 * r + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
      sum += src[row + cx];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / win;
      const removeX = x - r;
      const addX = x + r + 1;
      sum -= src[row + (removeX < 0 ? 0 : removeX)];
      sum += src[row + (addX >= width ? width - 1 : addX)];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      sum += tmp[cy * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / win;
      const removeY = y - r;
      const addY = y + r + 1;
      sum -= tmp[(removeY < 0 ? 0 : removeY) * width + x];
      sum += tmp[(addY >= height ? height - 1 : addY) * width + x];
    }
  }

  return out;
}

/**
 * Downsample an interleaved linear RGB Float32Array using area averaging.
 * Preserves high-frequency detail cleanly without moire or aliasing.
 */
export function downsampleLinearRgb(
  src: Float32Array,
  srcW: number,
  srcH: number,
  maxEdge: number
): { data: Float32Array; width: number; height: number } {
  const longEdge = Math.max(srcW, srcH);
  if (longEdge <= maxEdge || maxEdge <= 0) {
    return { data: new Float32Array(src), width: srcW, height: srcH };
  }
  const scale = maxEdge / longEdge;
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));
  const dst = new Float32Array(dstW * dstH * 3);

  const xRatio = srcW / dstW;
  const yRatio = srcH / dstH;

  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = Math.floor(dy * yRatio);
    const sy1 = Math.min(srcH, Math.max(sy0 + 1, Math.ceil((dy + 1) * yRatio)));
    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = Math.floor(dx * xRatio);
      const sx1 = Math.min(srcW, Math.max(sx0 + 1, Math.ceil((dx + 1) * xRatio)));
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let count = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        let idx = (sy * srcW + sx0) * 3;
        for (let sx = sx0; sx < sx1; sx++) {
          sumR += src[idx];
          sumG += src[idx + 1];
          sumB += src[idx + 2];
          idx += 3;
          count++;
        }
      }
      const dIdx = (dy * dstW + dx) * 3;
      const inv = 1 / count;
      dst[dIdx] = sumR * inv;
      dst[dIdx + 1] = sumG * inv;
      dst[dIdx + 2] = sumB * inv;
    }
  }

  return { data: dst, width: dstW, height: dstH };
}

/**
 * Core non-destructive color grading pipeline.
 * Takes interleaved linear RGB Float32Array [0..1+] and returns display-ready RGBA8 ImageData bytes + Histogram.
 */
export function applyColorGrade(
  linearRgb: Float32Array,
  width: number,
  height: number,
  params: GradeParams,
  strength = 1,
  onProgress?: (percent: number) => void
): { rgba: Uint8ClampedArray; histogram: HistogramData } {
  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  const histLuma = new Uint32Array(256);

  const blend = clamp01(strength);
  const isIdentity = blend <= 0.0001;

  // Fast path: identity render (no grading applied)
  if (isIdentity) {
    let maxCount = 1;
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 3;
      const d = i * 4;
      const r = linearToSrgb(linearRgb[s]);
      const g = linearToSrgb(linearRgb[s + 1]);
      const b = linearToSrgb(linearRgb[s + 2]);
      const rb = Math.round(r * 255);
      const gb = Math.round(g * 255);
      const bb = Math.round(b * 255);
      rgba[d] = rb;
      rgba[d + 1] = gb;
      rgba[d + 2] = bb;
      rgba[d + 3] = 255;
      const lb = Math.min(255, Math.round(0.2126 * rb + 0.7152 * gb + 0.0722 * bb));
      histR[rb]++;
      histG[gb]++;
      histB[bb]++;
      histLuma[lb]++;
    }
    for (let k = 2; k < 254; k++) {
      if (histLuma[k] > maxCount) maxCount = histLuma[k];
      if (histR[k] > maxCount) maxCount = histR[k];
      if (histG[k] > maxCount) maxCount = histG[k];
      if (histB[k] > maxCount) maxCount = histB[k];
    }
    if (onProgress) onProgress(100);
    return { rgba, histogram: { r: histR, g: histG, b: histB, luma: histLuma, maxCount } };
  }

  // Precompute parameters
  const exposureMult = Math.pow(2, params.exposure);
  const temp = params.temperature / 100; // -1..1
  const tint = params.tint / 100; // -1..1
  // Luminance-preserving WB gains in linear space
  let wbR = 1 + temp * 0.28 + tint * 0.09;
  let wbG = 1 - tint * 0.16;
  let wbB = 1 - temp * 0.28 + tint * 0.09;
  wbR = Math.max(0.45, wbR);
  wbG = Math.max(0.45, wbG);
  wbB = Math.max(0.45, wbB);
  const wbLuma = 0.2126 * wbR + 0.7152 * wbG + 0.0722 * wbB;
  wbR /= wbLuma;
  wbG /= wbLuma;
  wbB /= wbLuma;

  const shadowsAdj = params.shadows / 100;
  const highlightsAdj = params.highlights / 100;
  const whitesAdj = params.whites / 100;
  const blacksAdj = params.blacks / 100;
  const contrastAmt = params.contrast / 100;
  const vibranceAmt = params.vibrance / 100;
  const satAmt = params.saturation / 100;
  const clarityAmt = params.clarity / 100;
  const vignetteAmt = params.vignette / 100;
  const grainAmt = params.grain / 100;
  const hasCurve =
    params.curveBlack !== 0 ||
    params.curveShadows !== 0 ||
    params.curveMidtones !== 0 ||
    params.curveHighlights !== 0 ||
    params.curveWhite !== 255;
  const curveLut = hasCurve ? buildToneCurveLut(params) : null;

  // 3-way split toning precomputation
  const hasSplitTone =
    params.shadowsSat > 0.5 || params.midtonesSat > 0.5 || params.highlightsSat > 0.5;
  const sCol = hueToRgb(params.shadowsHue);
  const mCol = hueToRgb(params.midtonesHue);
  const hCol = hueToRgb(params.highlightsHue);
  const sSat = (params.shadowsSat / 100) * 0.24;
  const mSat = (params.midtonesSat / 100) * 0.2;
  const hSat = (params.highlightsSat / 100) * 0.22;
  const balanceShift = (params.colorBalance / 100) * 0.22;

  // Check if any HSL band is active
  const activeHsl = HSL_BAND_KEYS.map((key) => ({
    key,
    center: HSL_BAND_META[key].centerHue,
    hue: params.hsl[key].hue,
    sat: params.hsl[key].sat / 100,
    lum: params.hsl[key].lum / 100,
  })).filter((b) => Math.abs(b.hue) > 0.2 || Math.abs(b.sat) > 0.005 || Math.abs(b.lum) > 0.005);
  const hasHsl = activeHsl.length > 0;

  // Working sRGB buffer (needed when clarity pass is active)
  const useClarity = Math.abs(clarityAmt) > 0.005;
  const workRgb = useClarity ? new Float32Array(pixelCount * 3) : null;
  const workLuma = useClarity ? new Float32Array(pixelCount) : null;

  const progressStep = Math.max(16, Math.floor(height / 14));

  const cx = width * 0.5;
  const cy = height * 0.5;
  const maxR2 = cx * cx + cy * cy || 1;

  const finishPixel = (
    i: number,
    x: number,
    y: number,
    rIn: number,
    gIn: number,
    bIn: number,
    origR: number,
    origG: number,
    origB: number
  ) => {
    let r = rIn;
    let g = gIn;
    let b = bIn;

    // Vignette (radial smooth falloff)
    if (Math.abs(vignetteAmt) > 0.005) {
      const dx = x - cx;
      const dy = y - cy;
      const dist2 = (dx * dx + dy * dy) / maxR2;
      const vigFactor = dist2 * dist2;
      const mult = 1 + vignetteAmt * 0.55 * vigFactor;
      r *= mult;
      g *= mult;
      b *= mult;
    }

    // Film grain (luminance-weighted, strongest in midtones)
    if (grainAmt > 0.005) {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const midWeight = 1 - Math.abs(l - 0.45) * 1.4;
      const gWeight = Math.max(0.15, midWeight) * grainAmt * 0.085;
      const noise = hashGrain(x, y) * gWeight;
      r += noise;
      g += noise;
      b += noise;
    }

    // Blend with ungraded original when strength < 1
    if (blend < 0.9999) {
      r = origR + (r - origR) * blend;
      g = origG + (g - origG) * blend;
      b = origB + (b - origB) * blend;
    }

    const rb = Math.round(clamp01(r) * 255);
    const gb = Math.round(clamp01(g) * 255);
    const bb = Math.round(clamp01(b) * 255);
    const d = i * 4;
    rgba[d] = rb;
    rgba[d + 1] = gb;
    rgba[d + 2] = bb;
    rgba[d + 3] = 255;

    const lb = Math.min(255, Math.round(0.2126 * rb + 0.7152 * gb + 0.0722 * bb));
    histR[rb]++;
    histG[gb]++;
    histB[bb]++;
    histLuma[lb]++;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const s = i * 3;
      const rawR = linearRgb[s];
      const rawG = linearRgb[s + 1];
      const rawB = linearRgb[s + 2];

      // 1. Linear-light white balance & exposure
      let lr = Math.max(0, rawR * wbR * exposureMult);
      let lg = Math.max(0, rawG * wbG * exposureMult);
      let lb = Math.max(0, rawB * wbB * exposureMult);

      // 2. Smooth linear-space Highlights & Shadows recovery
      if (Math.abs(shadowsAdj) > 0.005 || Math.abs(highlightsAdj) > 0.005) {
        const lumLin = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        const lumDisp = Math.min(1, Math.pow(Math.max(0, lumLin), 1 / 2.2));
        const shadowMask = Math.pow(1 - lumDisp, 2.2);
        const highlightMask = Math.pow(lumDisp, 2.0);
        const gain =
          1 +
          shadowsAdj * 0.85 * shadowMask +
          highlightsAdj * 0.55 * highlightMask;
        const safeGain = Math.max(0.15, gain);
        lr *= safeGain;
        lg *= safeGain;
        lb *= safeGain;
      }

      // 3. Soft filmic highlight roll-off + convert to display sRGB
      let r = linearToSrgb(softHighlightRolloff(lr));
      let g = linearToSrgb(softHighlightRolloff(lg));
      let b = linearToSrgb(softHighlightRolloff(lb));

      // 4. Whites / Blacks point mapping
      if (Math.abs(whitesAdj) > 0.005 || Math.abs(blacksAdj) > 0.005) {
        const bp = -blacksAdj * 0.14;
        const wp = 1 - whitesAdj * 0.16;
        const span = Math.max(0.25, wp - bp);
        r = clamp01((r - bp) / span);
        g = clamp01((g - bp) / span);
        b = clamp01((b - bp) / span);
      }

      // 5. Contrast S-curve around 0.5 pivot
      if (Math.abs(contrastAmt) > 0.005) {
        const k = 1 + contrastAmt * 0.7;
        const sCurve = (v: number) => {
          const c = clamp01(v);
          if (c < 0.5) return 0.5 * Math.pow(2 * c, k);
          return 1 - 0.5 * Math.pow(2 * (1 - c), k);
        };
        r = sCurve(r);
        g = sCurve(g);
        b = sCurve(b);
      }

      // 6. 5-point Tone Curve LUT
      if (curveLut) {
        r = sampleCurve(curveLut, r);
        g = sampleCurve(curveLut, g);
        b = sampleCurve(curveLut, b);
      }

      // 7. 8-band HSL Color Mixer with smooth raised-cosine hue weights
      if (hasHsl) {
        let [h, sat, lum] = rgbToHsl(r, g, b);
        if (sat > 0.015) {
          let dh = 0;
          let ds = 0;
          let dl = 0;
          for (let bi = 0; bi < activeHsl.length; bi++) {
            const band = activeHsl[bi];
            let diff = Math.abs(h - band.center);
            if (diff > 180) diff = 360 - diff;
            const widthDeg = 42;
            if (diff < widthDeg) {
              const w = 0.5 * (1 + Math.cos((Math.PI * diff) / widthDeg));
              dh += band.hue * w;
              ds += band.sat * w;
              dl += band.lum * w;
            }
          }
          h += dh;
          sat = clamp01(sat * (1 + ds * 0.85));
          lum = clamp01(lum + dl * 0.28 * Math.min(1, sat * 2.2));
          [r, g, b] = hslToRgb(h, sat, lum);
        }
      }

      // 8. 3-way Split Toning / Color Grading
      if (hasSplitTone) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const shifted = clamp01(luma - balanceShift);
        const wShadow = Math.pow(1 - shifted, 2.0);
        const wHigh = Math.pow(shifted, 2.0);
        const wMid = Math.max(0, 1 - wShadow * 0.9 - wHigh * 0.9);
        const addR =
          wShadow * sSat * (sCol[0] - 0.5) +
          wMid * mSat * (mCol[0] - 0.5) +
          wHigh * hSat * (hCol[0] - 0.5);
        const addG =
          wShadow * sSat * (sCol[1] - 0.5) +
          wMid * mSat * (mCol[1] - 0.5) +
          wHigh * hSat * (hCol[1] - 0.5);
        const addB =
          wShadow * sSat * (sCol[2] - 0.5) +
          wMid * mSat * (mCol[2] - 0.5) +
          wHigh * hSat * (hCol[2] - 0.5);
        r = clamp01(r + addR);
        g = clamp01(g + addG);
        b = clamp01(b + addB);
      }

      // 9. Smart Vibrance (protects high-sat & warm skin tones) + global Saturation
      if (Math.abs(vibranceAmt) > 0.005 || Math.abs(satAmt) > 0.005) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const currSat = maxC - minC;
        let mult = 1 + satAmt;
        if (Math.abs(vibranceAmt) > 0.005) {
          // Skin tone protection: orange/peach hues have r > g > b
          const skinFactor = r > g && g > b ? 0.55 : 1.0;
          const vibBoost = vibranceAmt * (1 - currSat) * 0.85 * skinFactor;
          mult += vibBoost;
        }
        mult = Math.max(0, mult);
        r = clamp01(luma + (r - luma) * mult);
        g = clamp01(luma + (g - luma) * mult);
        b = clamp01(luma + (b - luma) * mult);
      }

      if (useClarity && workRgb && workLuma) {
        workRgb[s] = r;
        workRgb[s + 1] = g;
        workRgb[s + 2] = b;
        workLuma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      } else {
        const origR = blend < 0.9999 ? linearToSrgb(rawR) : r;
        const origG = blend < 0.9999 ? linearToSrgb(rawG) : g;
        const origB = blend < 0.9999 ? linearToSrgb(rawB) : b;
        finishPixel(i, x, y, r, g, b, origR, origG, origB);
      }
    }

    if (onProgress && !useClarity && y % progressStep === 0) {
      onProgress(Math.round((y / height) * 95));
    }
  }

  // Optional Clarity pass (local midtone contrast)
  if (useClarity && workRgb && workLuma) {
    const blurRadius = Math.max(3, Math.round(Math.min(width, height) * 0.012));
    const blurred = boxBlurLuma(workLuma, width, height, blurRadius);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const s = i * 3;
        const l = workLuma[i];
        const midMask = 1 - Math.abs(l - 0.5) * 1.4;
        const detail = (l - blurred[i]) * clarityAmt * 0.75 * Math.max(0.25, midMask);
        const r = clamp01(workRgb[s] + detail);
        const g = clamp01(workRgb[s + 1] + detail);
        const b = clamp01(workRgb[s + 2] + detail);
        const origR = blend < 0.9999 ? linearToSrgb(linearRgb[s]) : r;
        const origG = blend < 0.9999 ? linearToSrgb(linearRgb[s + 1]) : g;
        const origB = blend < 0.9999 ? linearToSrgb(linearRgb[s + 2]) : b;
        finishPixel(i, x, y, r, g, b, origR, origG, origB);
      }
      if (onProgress && y % progressStep === 0) {
        onProgress(50 + Math.round((y / height) * 45));
      }
    }
  }

  let maxCount = 1;
  for (let k = 2; k < 254; k++) {
    if (histLuma[k] > maxCount) maxCount = histLuma[k];
    if (histR[k] > maxCount) maxCount = histR[k];
    if (histG[k] > maxCount) maxCount = histG[k];
    if (histB[k] > maxCount) maxCount = histB[k];
  }

  if (onProgress) onProgress(100);

  return {
    rgba,
    histogram: {
      r: histR,
      g: histG,
      b: histB,
      luma: histLuma,
      maxCount,
    },
  };
}
