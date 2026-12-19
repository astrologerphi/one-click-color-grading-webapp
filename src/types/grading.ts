export type HslBandKey =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export const HSL_BAND_KEYS: HslBandKey[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
];

export const HSL_BAND_META: Record<
  HslBandKey,
  { label: string; centerHue: number; swatch: string }
> = {
  red: { label: 'Red', centerHue: 0, swatch: '#EF4444' },
  orange: { label: 'Orange', centerHue: 30, swatch: '#F97316' },
  yellow: { label: 'Yellow', centerHue: 60, swatch: '#EAB308' },
  green: { label: 'Green', centerHue: 120, swatch: '#22C55E' },
  aqua: { label: 'Aqua', centerHue: 180, swatch: '#06B6D4' },
  blue: { label: 'Blue', centerHue: 225, swatch: '#3B82F6' },
  purple: { label: 'Purple', centerHue: 275, swatch: '#A855F7' },
  magenta: { label: 'Magenta', centerHue: 320, swatch: '#EC4899' },
};

export interface HslBand {
  /** Hue shift in degrees (-50..50) */
  hue: number;
  /** Saturation adjustment (-100..100) */
  sat: number;
  /** Luminance adjustment (-100..100) */
  lum: number;
}

export interface GradeParams {
  // Light
  exposure: number; // -3..3 EV
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  whites: number; // -100..100
  blacks: number; // -100..100

  // White balance & color
  temperature: number; // -100..100 (cool <-> warm)
  tint: number; // -100..100 (green <-> magenta)
  vibrance: number; // -100..100
  saturation: number; // -100..100

  // 5-point tone curve
  curveBlack: number; // 0..40
  curveShadows: number; // -30..30
  curveMidtones: number; // -30..30
  curveHighlights: number; // -30..30
  curveWhite: number; // 215..255

  // 3-way color grading / split toning
  shadowsHue: number; // 0..360
  shadowsSat: number; // 0..100
  midtonesHue: number; // 0..360
  midtonesSat: number; // 0..100
  highlightsHue: number; // 0..360
  highlightsSat: number; // 0..100
  colorBalance: number; // -100..100

  // 8-band HSL mixer
  hsl: Record<HslBandKey, HslBand>;

  // Finishing
  clarity: number; // -100..100
  vignette: number; // -100..100
  grain: number; // 0..100
}

export const PARAM_LIMITS = {
  exposure: [-3, 3],
  contrast: [-100, 100],
  highlights: [-100, 100],
  shadows: [-100, 100],
  whites: [-100, 100],
  blacks: [-100, 100],
  temperature: [-100, 100],
  tint: [-100, 100],
  vibrance: [-100, 100],
  saturation: [-100, 100],
  curveBlack: [0, 40],
  curveShadows: [-30, 30],
  curveMidtones: [-30, 30],
  curveHighlights: [-30, 30],
  curveWhite: [215, 255],
  shadowsHue: [0, 360],
  shadowsSat: [0, 100],
  midtonesHue: [0, 360],
  midtonesSat: [0, 100],
  highlightsHue: [0, 360],
  highlightsSat: [0, 100],
  colorBalance: [-100, 100],
  clarity: [-100, 100],
  vignette: [-100, 100],
  grain: [0, 100],
  hslHue: [-50, 50],
  hslSat: [-100, 100],
  hslLum: [-100, 100],
} as const;

export function createDefaultHsl(): Record<HslBandKey, HslBand> {
  return {
    red: { hue: 0, sat: 0, lum: 0 },
    orange: { hue: 0, sat: 0, lum: 0 },
    yellow: { hue: 0, sat: 0, lum: 0 },
    green: { hue: 0, sat: 0, lum: 0 },
    aqua: { hue: 0, sat: 0, lum: 0 },
    blue: { hue: 0, sat: 0, lum: 0 },
    purple: { hue: 0, sat: 0, lum: 0 },
    magenta: { hue: 0, sat: 0, lum: 0 },
  };
}

export const DEFAULT_GRADE_PARAMS: GradeParams = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  curveBlack: 0,
  curveShadows: 0,
  curveMidtones: 0,
  curveHighlights: 0,
  curveWhite: 255,
  shadowsHue: 210,
  shadowsSat: 0,
  midtonesHue: 40,
  midtonesSat: 0,
  highlightsHue: 45,
  highlightsSat: 0,
  colorBalance: 0,
  hsl: createDefaultHsl(),
  clarity: 0,
  vignette: 0,
  grain: 0,
};

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function wrapHue(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const wrapped = ((n % 360) + 360) % 360;
  return wrapped;
}

export function cloneGradeParams(params: GradeParams): GradeParams {
  const hsl = createDefaultHsl();
  for (const key of HSL_BAND_KEYS) {
    hsl[key] = { ...params.hsl[key] };
  }
  return { ...params, hsl };
}

export function clampGradeParams(input: Partial<Record<string, unknown>> | null | undefined): GradeParams {
  const src = input ?? {};
  const d = DEFAULT_GRADE_PARAMS;
  const rawHsl = (src.hsl && typeof src.hsl === 'object' ? src.hsl : {}) as Record<
    string,
    Partial<Record<string, unknown>> | undefined
  >;

  const hsl = createDefaultHsl();
  for (const key of HSL_BAND_KEYS) {
    const band = rawHsl[key] ?? {};
    hsl[key] = {
      hue: clampNum(band.hue, PARAM_LIMITS.hslHue[0], PARAM_LIMITS.hslHue[1], 0),
      sat: clampNum(band.sat, PARAM_LIMITS.hslSat[0], PARAM_LIMITS.hslSat[1], 0),
      lum: clampNum(band.lum, PARAM_LIMITS.hslLum[0], PARAM_LIMITS.hslLum[1], 0),
    };
  }

  return {
    exposure: clampNum(src.exposure, PARAM_LIMITS.exposure[0], PARAM_LIMITS.exposure[1], d.exposure),
    contrast: clampNum(src.contrast, PARAM_LIMITS.contrast[0], PARAM_LIMITS.contrast[1], d.contrast),
    highlights: clampNum(src.highlights, PARAM_LIMITS.highlights[0], PARAM_LIMITS.highlights[1], d.highlights),
    shadows: clampNum(src.shadows, PARAM_LIMITS.shadows[0], PARAM_LIMITS.shadows[1], d.shadows),
    whites: clampNum(src.whites, PARAM_LIMITS.whites[0], PARAM_LIMITS.whites[1], d.whites),
    blacks: clampNum(src.blacks, PARAM_LIMITS.blacks[0], PARAM_LIMITS.blacks[1], d.blacks),
    temperature: clampNum(src.temperature, PARAM_LIMITS.temperature[0], PARAM_LIMITS.temperature[1], d.temperature),
    tint: clampNum(src.tint, PARAM_LIMITS.tint[0], PARAM_LIMITS.tint[1], d.tint),
    vibrance: clampNum(src.vibrance, PARAM_LIMITS.vibrance[0], PARAM_LIMITS.vibrance[1], d.vibrance),
    saturation: clampNum(src.saturation, PARAM_LIMITS.saturation[0], PARAM_LIMITS.saturation[1], d.saturation),
    curveBlack: clampNum(src.curveBlack, PARAM_LIMITS.curveBlack[0], PARAM_LIMITS.curveBlack[1], d.curveBlack),
    curveShadows: clampNum(src.curveShadows, PARAM_LIMITS.curveShadows[0], PARAM_LIMITS.curveShadows[1], d.curveShadows),
    curveMidtones: clampNum(src.curveMidtones, PARAM_LIMITS.curveMidtones[0], PARAM_LIMITS.curveMidtones[1], d.curveMidtones),
    curveHighlights: clampNum(src.curveHighlights, PARAM_LIMITS.curveHighlights[0], PARAM_LIMITS.curveHighlights[1], d.curveHighlights),
    curveWhite: clampNum(src.curveWhite, PARAM_LIMITS.curveWhite[0], PARAM_LIMITS.curveWhite[1], d.curveWhite),
    shadowsHue: wrapHue(src.shadowsHue, d.shadowsHue),
    shadowsSat: clampNum(src.shadowsSat, PARAM_LIMITS.shadowsSat[0], PARAM_LIMITS.shadowsSat[1], d.shadowsSat),
    midtonesHue: wrapHue(src.midtonesHue, d.midtonesHue),
    midtonesSat: clampNum(src.midtonesSat, PARAM_LIMITS.midtonesSat[0], PARAM_LIMITS.midtonesSat[1], d.midtonesSat),
    highlightsHue: wrapHue(src.highlightsHue, d.highlightsHue),
    highlightsSat: clampNum(src.highlightsSat, PARAM_LIMITS.highlightsSat[0], PARAM_LIMITS.highlightsSat[1], d.highlightsSat),
    colorBalance: clampNum(src.colorBalance, PARAM_LIMITS.colorBalance[0], PARAM_LIMITS.colorBalance[1], d.colorBalance),
    hsl,
    clarity: clampNum(src.clarity, PARAM_LIMITS.clarity[0], PARAM_LIMITS.clarity[1], d.clarity),
    vignette: clampNum(src.vignette, PARAM_LIMITS.vignette[0], PARAM_LIMITS.vignette[1], d.vignette),
    grain: clampNum(src.grain, PARAM_LIMITS.grain[0], PARAM_LIMITS.grain[1], d.grain),
  };
}

export function blendGradeParams(base: GradeParams, target: GradeParams, strength: number): GradeParams {
  const t = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 1));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const hsl = createDefaultHsl();
  for (const key of HSL_BAND_KEYS) {
    hsl[key] = {
      hue: lerp(base.hsl[key].hue, target.hsl[key].hue),
      sat: lerp(base.hsl[key].sat, target.hsl[key].sat),
      lum: lerp(base.hsl[key].lum, target.hsl[key].lum),
    };
  }
  return {
    exposure: lerp(base.exposure, target.exposure),
    contrast: lerp(base.contrast, target.contrast),
    highlights: lerp(base.highlights, target.highlights),
    shadows: lerp(base.shadows, target.shadows),
    whites: lerp(base.whites, target.whites),
    blacks: lerp(base.blacks, target.blacks),
    temperature: lerp(base.temperature, target.temperature),
    tint: lerp(base.tint, target.tint),
    vibrance: lerp(base.vibrance, target.vibrance),
    saturation: lerp(base.saturation, target.saturation),
    curveBlack: lerp(base.curveBlack, target.curveBlack),
    curveShadows: lerp(base.curveShadows, target.curveShadows),
    curveMidtones: lerp(base.curveMidtones, target.curveMidtones),
    curveHighlights: lerp(base.curveHighlights, target.curveHighlights),
    curveWhite: lerp(base.curveWhite, target.curveWhite),
    shadowsHue: target.shadowsHue,
    shadowsSat: lerp(base.shadowsSat, target.shadowsSat),
    midtonesHue: target.midtonesHue,
    midtonesSat: lerp(base.midtonesSat, target.midtonesSat),
    highlightsHue: target.highlightsHue,
    highlightsSat: lerp(base.highlightsSat, target.highlightsSat),
    colorBalance: lerp(base.colorBalance, target.colorBalance),
    hsl,
    clarity: lerp(base.clarity, target.clarity),
    vignette: lerp(base.vignette, target.vignette),
    grain: lerp(base.grain, target.grain),
  };
}

export interface GeminiGradeResult {
  lookName: string;
  reasoning: string;
  params: GradeParams;
}

export interface RawPhotoMeta {
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  camera: string;
  iso?: number;
  shutter?: string;
  aperture?: string;
  focalLength?: string;
  isRaw: boolean;
  decodedAt: number;
  decoderNote?: string;
}

export interface ReferenceImage {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  createdAt: number;
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxCount: number;
}

export type CompareMode = 'split' | 'graded' | 'original';

export type WorkerRequest =
  | {
      id: number;
      type: 'decodeRaw';
      fileName: string;
      fileSize: number;
      buffer: ArrayBuffer;
      mimeType?: string;
    }
  | {
      id: number;
      type: 'decodeStandardImage';
      fileName: string;
      fileSize: number;
      buffer: ArrayBuffer;
      mimeType: string;
    }
  | {
      id: number;
      type: 'renderPreview';
      params: GradeParams;
      strength: number;
    }
  | {
      id: number;
      type: 'exportJpeg';
      params: GradeParams;
      strength: number;
      quality: number;
      maxEdge: number; // 0 = original resolution
    }
  | {
      id: number;
      type: 'clear';
    };

export type WorkerResponse =
  | {
      id: number;
      type: 'progress';
      stage: string;
      percent: number;
    }
  | {
      id: number;
      type: 'decoded';
      meta: RawPhotoMeta;
      originalBitmap: ImageBitmap;
      gradedBitmap: ImageBitmap;
      histogram: HistogramData;
      aiJpegBase64: string;
    }
  | {
      id: number;
      type: 'preview';
      bitmap: ImageBitmap;
      histogram: HistogramData;
    }
  | {
      id: number;
      type: 'exported';
      blob: Blob;
      width: number;
      height: number;
      byteSize: number;
    }
  | {
      id: number;
      type: 'cleared';
    }
  | {
      id: number;
      type: 'error';
      message: string;
      kind?: string;
    };
