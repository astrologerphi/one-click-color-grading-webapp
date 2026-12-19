import { FlashRaw, init, type Orientation } from 'flashraw';
import {
  applyColorGrade,
  downsampleLinearRgb,
  srgbByteToLinear,
} from '../engine/colorGrading';
import {
  DEFAULT_GRADE_PARAMS,
  type RawPhotoMeta,
  type WorkerRequest,
  type WorkerResponse,
} from '../types/grading';

const PREVIEW_MAX_EDGE = 1600;
const AI_MAX_EDGE = 1024;
const AI_JPEG_QUALITY = 0.82;

let initialized = false;

// Single active photo state — strictly holds ONLY one photo in memory at a time
let fullLinear: Float32Array | null = null;
let fullWidth = 0;
let fullHeight = 0;
let previewLinear: Float32Array | null = null;
let previewWidth = 0;
let previewHeight = 0;

function postMsg(msg: WorkerResponse, transfer: Transferable[] = []): void {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);
}

function formatShutter(sec: number | null): string | undefined {
  if (!sec || sec <= 0) return undefined;
  if (sec >= 1) return `${sec.toFixed(sec >= 10 ? 0 : 1)}s`;
  const denom = Math.round(1 / sec);
  return `1/${denom}s`;
}

function formatAperture(f: number | null): string | undefined {
  if (!f || f <= 0) return undefined;
  return `f/${Number(f.toFixed(1))}`;
}

function formatFocal(mm: number | null): string | undefined {
  if (!mm || mm <= 0) return undefined;
  return `${Math.round(mm)}mm`;
}

/**
 * Apply EXIF orientation (1..8) to an interleaved 3-channel Float32Array RGB buffer.
 */
function applyOrientation(
  src: Float32Array,
  srcW: number,
  srcH: number,
  orientation: Orientation
): { data: Float32Array; width: number; height: number } {
  if (orientation === 1) {
    return { data: src, width: srcW, height: srcH };
  }

  const swap = orientation >= 5;
  const dstW = swap ? srcH : srcW;
  const dstH = swap ? srcW : srcH;
  const dst = new Float32Array(dstW * dstH * 3);

  for (let sy = 0; sy < srcH; sy++) {
    for (let sx = 0; sx < srcW; sx++) {
      let dx = sx;
      let dy = sy;
      switch (orientation) {
        case 2:
          dx = srcW - 1 - sx;
          dy = sy;
          break;
        case 3:
          dx = srcW - 1 - sx;
          dy = srcH - 1 - sy;
          break;
        case 4:
          dx = sx;
          dy = srcH - 1 - sy;
          break;
        case 5:
          dx = sy;
          dy = sx;
          break;
        case 6:
          dx = srcH - 1 - sy;
          dy = sx;
          break;
        case 7:
          dx = srcH - 1 - sy;
          dy = srcW - 1 - sx;
          break;
        case 8:
          dx = sy;
          dy = srcW - 1 - sx;
          break;
      }
      const sIdx = (sy * srcW + sx) * 3;
      const dIdx = (dy * dstW + dx) * 3;
      dst[dIdx] = src[sIdx];
      dst[dIdx + 1] = src[sIdx + 1];
      dst[dIdx + 2] = src[sIdx + 2];
    }
  }

  return { data: dst, width: dstW, height: dstH };
}

function uint8RgbaToLinearRgb(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const count = width * height;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = i * 4;
    const d = i * 3;
    out[d] = srgbByteToLinear(rgba[s]);
    out[d + 1] = srgbByteToLinear(rgba[s + 1]);
    out[d + 2] = srgbByteToLinear(rgba[s + 2]);
  }
  return out;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode compressed image to base64.'));
    reader.readAsDataURL(blob);
  });
}

async function encodeAiJpegBase64(
  linear: Float32Array,
  width: number,
  height: number
): Promise<string> {
  const scaled = downsampleLinearRgb(linear, width, height, AI_MAX_EDGE);
  const { rgba } = applyColorGrade(scaled.data, scaled.width, scaled.height, DEFAULT_GRADE_PARAMS, 0);
  const canvas = new OffscreenCanvas(scaled.width, scaled.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable.');
  const imageData = new ImageData(new Uint8ClampedArray(rgba), scaled.width, scaled.height);
  ctx.putImageData(imageData, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: AI_JPEG_QUALITY });
  return blobToBase64(blob);
}

async function ensureFlashRawInit(): Promise<void> {
  if (initialized) return;
  // Run single-threaded SIMD128 inside our dedicated Web Worker to avoid nested workers
  await init({ threads: false });
  initialized = true;
}

function releaseBuffers(): void {
  fullLinear = null;
  fullWidth = 0;
  fullHeight = 0;
  previewLinear = null;
  previewWidth = 0;
  previewHeight = 0;
}

async function handleDecodeRaw(req: Extract<WorkerRequest, { type: 'decodeRaw' }>): Promise<void> {
  postMsg({ id: req.id, type: 'progress', stage: 'Initializing FlashRaw WASM…', percent: 10 });
  await ensureFlashRawInit();

  postMsg({ id: req.id, type: 'progress', stage: 'Parsing RAW headers & metadata…', percent: 24 });
  const raw = await FlashRaw.open(new Uint8Array(req.buffer));

  try {
    const m = raw.metadata;
    postMsg({
      id: req.id,
      type: 'progress',
      stage: `Decoding ${m.camera.name || m.format} sensor data…`,
      percent: 45,
    });

    const frame = await raw.decode({
      output: 'linear-rgb',
      colorSpace: 'srgb',
      demosaic: 'auto',
      previewFallback: true,
      backend: 'auto',
    });

    postMsg({ id: req.id, type: 'progress', stage: 'Applying orientation & building preview…', percent: 72 });

    // Convert/normalize frame data to 3-channel Float32Array linear RGB
    let rgbLinear: Float32Array;
    if (frame.channels === 3 && frame.data instanceof Float32Array) {
      rgbLinear = new Float32Array(frame.data);
    } else if (frame.channels === 4 && frame.data instanceof Uint8ClampedArray) {
      rgbLinear = uint8RgbaToLinearRgb(frame.data, frame.width, frame.height);
    } else {
      // Fallback: copy pixel channels safely
      const pixels = frame.width * frame.height;
      rgbLinear = new Float32Array(pixels * 3);
      for (let i = 0; i < pixels; i++) {
        rgbLinear[i * 3] = Number(frame.data[i * frame.channels] ?? 0);
        rgbLinear[i * 3 + 1] = Number(frame.data[i * frame.channels + 1] ?? 0);
        rgbLinear[i * 3 + 2] = Number(frame.data[i * frame.channels + 2] ?? 0);
      }
    }

    // Apply EXIF orientation if linear-rgb wasn't already oriented
    const oriented = applyOrientation(rgbLinear, frame.width, frame.height, frame.orientation);

    // Replace previous single-photo buffers
    releaseBuffers();
    fullLinear = oriented.data;
    fullWidth = oriented.width;
    fullHeight = oriented.height;

    const preview = downsampleLinearRgb(fullLinear, fullWidth, fullHeight, PREVIEW_MAX_EDGE);
    previewLinear = preview.data;
    previewWidth = preview.width;
    previewHeight = preview.height;

    postMsg({ id: req.id, type: 'progress', stage: 'Compressing preview for Gemini AI…', percent: 88 });
    const aiJpegBase64 = await encodeAiJpegBase64(previewLinear, previewWidth, previewHeight);

    const { rgba, histogram } = applyColorGrade(
      previewLinear,
      previewWidth,
      previewHeight,
      DEFAULT_GRADE_PARAMS,
      0
    );

    const imageData = new ImageData(new Uint8ClampedArray(rgba), previewWidth, previewHeight);
    const originalBitmap = await createImageBitmap(imageData);
    const gradedBitmap = await createImageBitmap(imageData);

    const meta: RawPhotoMeta = {
      fileName: req.fileName,
      fileSize: req.fileSize,
      width: fullWidth,
      height: fullHeight,
      previewWidth,
      previewHeight,
      camera: m.camera.name || `${m.format} Camera`,
      iso: m.exposure.iso ?? undefined,
      shutter: formatShutter(m.exposure.exposureTime),
      aperture: formatAperture(m.exposure.fNumber),
      focalLength: formatFocal(m.exposure.focalLength),
      isRaw: true,
      decodedAt: Date.now(),
      decoderNote:
        frame.source === 'preview'
          ? 'Used embedded full-size preview fallback'
          : `${frame.backend.decode} · ${Math.round(frame.timings.totalMs)}ms`,
    };

    postMsg({ id: req.id, type: 'progress', stage: 'Ready', percent: 100 });
    postMsg(
      {
        id: req.id,
        type: 'decoded',
        meta,
        originalBitmap,
        gradedBitmap,
        histogram,
        aiJpegBase64,
      },
      [originalBitmap, gradedBitmap]
    );
  } finally {
    raw.close();
  }
}

async function handleDecodeStandard(
  req: Extract<WorkerRequest, { type: 'decodeStandardImage' }>
): Promise<void> {
  postMsg({ id: req.id, type: 'progress', stage: 'Decoding image…', percent: 25 });
  const blob = new Blob([req.buffer], { type: req.mimeType || 'image/jpeg' });
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });

  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable.');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const imgData = ctx.getImageData(0, 0, width, height);
  postMsg({ id: req.id, type: 'progress', stage: 'Converting to linear light…', percent: 58 });

  releaseBuffers();
  fullLinear = uint8RgbaToLinearRgb(imgData.data, width, height);
  fullWidth = width;
  fullHeight = height;

  const preview = downsampleLinearRgb(fullLinear, fullWidth, fullHeight, PREVIEW_MAX_EDGE);
  previewLinear = preview.data;
  previewWidth = preview.width;
  previewHeight = preview.height;

  postMsg({ id: req.id, type: 'progress', stage: 'Compressing preview for Gemini AI…', percent: 84 });
  const aiJpegBase64 = await encodeAiJpegBase64(previewLinear, previewWidth, previewHeight);

  const { rgba, histogram } = applyColorGrade(
    previewLinear,
    previewWidth,
    previewHeight,
    DEFAULT_GRADE_PARAMS,
    0
  );

  const previewImageData = new ImageData(new Uint8ClampedArray(rgba), previewWidth, previewHeight);
  const originalBitmap = await createImageBitmap(previewImageData);
  const gradedBitmap = await createImageBitmap(previewImageData);

  const meta: RawPhotoMeta = {
    fileName: req.fileName,
    fileSize: req.fileSize,
    width: fullWidth,
    height: fullHeight,
    previewWidth,
    previewHeight,
    camera: req.mimeType.replace('image/', '').toUpperCase() || 'Image',
    isRaw: false,
    decodedAt: Date.now(),
    decoderNote: 'Browser ImageBitmap',
  };

  postMsg({ id: req.id, type: 'progress', stage: 'Ready', percent: 100 });
  postMsg(
    {
      id: req.id,
      type: 'decoded',
      meta,
      originalBitmap,
      gradedBitmap,
      histogram,
      aiJpegBase64,
    },
    [originalBitmap, gradedBitmap]
  );
}

async function handleRenderPreview(
  req: Extract<WorkerRequest, { type: 'renderPreview' }>
): Promise<void> {
  if (!previewLinear || !previewWidth || !previewHeight) {
    throw new Error('No photo loaded in worker.');
  }
  const { rgba, histogram } = applyColorGrade(
    previewLinear,
    previewWidth,
    previewHeight,
    req.params,
    req.strength
  );
  const imageData = new ImageData(new Uint8ClampedArray(rgba), previewWidth, previewHeight);
  const bitmap = await createImageBitmap(imageData);
  postMsg({ id: req.id, type: 'preview', bitmap, histogram }, [bitmap]);
}

async function handleExportJpeg(
  req: Extract<WorkerRequest, { type: 'exportJpeg' }>
): Promise<void> {
  if (!fullLinear || !fullWidth || !fullHeight) {
    throw new Error('No photo loaded to export.');
  }

  postMsg({ id: req.id, type: 'progress', stage: 'Preparing full-resolution frame…', percent: 5 });

  const source =
    req.maxEdge > 0 && Math.max(fullWidth, fullHeight) > req.maxEdge
      ? downsampleLinearRgb(fullLinear, fullWidth, fullHeight, req.maxEdge)
      : { data: fullLinear, width: fullWidth, height: fullHeight };

  const { rgba } = applyColorGrade(
    source.data,
    source.width,
    source.height,
    req.params,
    req.strength,
    (pct) => {
      postMsg({
        id: req.id,
        type: 'progress',
        stage: `Grading ${source.width}×${source.height}…`,
        percent: 5 + Math.round(pct * 0.8),
      });
    }
  );

  postMsg({ id: req.id, type: 'progress', stage: 'Encoding JPEG…', percent: 90 });

  const canvas = new OffscreenCanvas(source.width, source.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable.');
  const imageData = new ImageData(new Uint8ClampedArray(rgba), source.width, source.height);
  ctx.putImageData(imageData, 0, 0);

  const blob = await canvas.convertToBlob({
    type: 'image/jpeg',
    quality: Math.max(0.5, Math.min(1, req.quality)),
  });

  postMsg({ id: req.id, type: 'progress', stage: 'Export complete', percent: 100 });
  postMsg({
    id: req.id,
    type: 'exported',
    blob,
    width: source.width,
    height: source.height,
    byteSize: blob.size,
  });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'decodeRaw':
        await handleDecodeRaw(req);
        break;
      case 'decodeStandardImage':
        await handleDecodeStandard(req);
        break;
      case 'renderPreview':
        await handleRenderPreview(req);
        break;
      case 'exportJpeg':
        await handleExportJpeg(req);
        break;
      case 'clear':
        releaseBuffers();
        postMsg({ id: req.id, type: 'cleared' });
        break;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const kind =
      err && typeof err === 'object' && 'kind' in err ? String((err as { kind: unknown }).kind) : undefined;
    postMsg({ id: req.id, type: 'error', message, kind });
  }
};
