import type {
  GradeParams,
  HistogramData,
  RawPhotoMeta,
  WorkerRequest,
  WorkerResponse,
} from '../types/grading';

export interface DecodedPayload {
  meta: RawPhotoMeta;
  originalBitmap: ImageBitmap;
  gradedBitmap: ImageBitmap;
  histogram: HistogramData;
  aiJpegBase64: string;
}

export interface PreviewPayload {
  bitmap: ImageBitmap;
  histogram: HistogramData;
}

export interface ExportPayload {
  blob: Blob;
  width: number;
  height: number;
  byteSize: number;
}

export type ProgressCallback = (stage: string, percent: number) => void;

interface PendingCall {
  resolve: (msg: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: ProgressCallback;
}

const RAW_EXTENSIONS = new Set([
  'arw',
  'sr2',
  'srf',
  'arq',
  'dng',
  'cr2',
  'cr3',
  'crw',
  'nef',
  'nrw',
  'raf',
  'rw2',
  'rwl',
  'orf',
  'ori',
  'pef',
  'srw',
  'iiq',
  '3fr',
  'fff',
  'x3f',
  'mrw',
  'erf',
  'mef',
  'kdc',
  'dcr',
]);

export function isRawFileName(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return false;
  return RAW_EXTENSIONS.has(fileName.slice(dot + 1).toLowerCase());
}

export class RawWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();

  // Latest-request coalescing for smooth slider preview updates
  private previewInFlight = false;
  private queuedPreview: {
    params: GradeParams;
    strength: number;
    resolve: (p: PreviewPayload | null) => void;
    reject: (err: Error) => void;
  } | null = null;

  constructor() {
    this.worker = new Worker(new URL('../workers/rawProcessor.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const call = this.pending.get(msg.id);
      if (!call) return;
      if (msg.type === 'progress') {
        call.onProgress?.(msg.stage, msg.percent);
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        call.reject(new Error(msg.message));
      } else {
        call.resolve(msg);
      }
    };
    this.worker.onerror = (err) => {
      const error = new Error(err.message || 'RAW worker encountered an unexpected error.');
      for (const call of this.pending.values()) {
        call.reject(error);
      }
      this.pending.clear();
    };
  }

  private send(msg: WorkerRequest, transfer: Transferable[] = [], onProgress?: ProgressCallback) {
    return new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(msg.id, { resolve, reject, onProgress });
      this.worker.postMessage(msg, transfer);
    });
  }

  async decodeFile(
    file: { name: string; size: number; type: string },
    buffer: ArrayBuffer,
    onProgress?: ProgressCallback
  ): Promise<DecodedPayload> {
    // Copy buffer for transfer so callers can still cache original bytes
    const transferCopy = buffer.slice(0);
    const id = this.nextId++;
    const isRaw = isRawFileName(file.name);
    const msg: WorkerRequest = isRaw
      ? {
          id,
          type: 'decodeRaw',
          fileName: file.name,
          fileSize: file.size,
          buffer: transferCopy,
          mimeType: file.type,
        }
      : {
          id,
          type: 'decodeStandardImage',
          fileName: file.name,
          fileSize: file.size,
          buffer: transferCopy,
          mimeType: file.type || 'image/jpeg',
        };

    const res = await this.send(msg, [transferCopy], onProgress);
    if (res.type !== 'decoded') {
      throw new Error('Unexpected worker response while decoding file.');
    }
    return {
      meta: res.meta,
      originalBitmap: res.originalBitmap,
      gradedBitmap: res.gradedBitmap,
      histogram: res.histogram,
      aiJpegBase64: res.aiJpegBase64,
    };
  }

  renderPreview(params: GradeParams, strength: number): Promise<PreviewPayload | null> {
    if (this.previewInFlight) {
      if (this.queuedPreview) {
        this.queuedPreview.resolve(null); // superseded by newer slider value
      }
      return new Promise((resolve, reject) => {
        this.queuedPreview = { params, strength, resolve, reject };
      });
    }
    return this.executePreview(params, strength);
  }

  private async executePreview(params: GradeParams, strength: number): Promise<PreviewPayload | null> {
    this.previewInFlight = true;
    try {
      const id = this.nextId++;
      const res = await this.send({ id, type: 'renderPreview', params, strength });
      if (res.type !== 'preview') return null;
      return { bitmap: res.bitmap, histogram: res.histogram };
    } finally {
      this.previewInFlight = false;
      if (this.queuedPreview) {
        const next = this.queuedPreview;
        this.queuedPreview = null;
        this.executePreview(next.params, next.strength).then(next.resolve, next.reject);
      }
    }
  }

  async exportJpeg(
    params: GradeParams,
    strength: number,
    quality: number,
    maxEdge: number,
    onProgress?: ProgressCallback
  ): Promise<ExportPayload> {
    const id = this.nextId++;
    const res = await this.send(
      { id, type: 'exportJpeg', params, strength, quality, maxEdge },
      [],
      onProgress
    );
    if (res.type !== 'exported') {
      throw new Error('Unexpected worker response while exporting JPEG.');
    }
    return {
      blob: res.blob,
      width: res.width,
      height: res.height,
      byteSize: res.byteSize,
    };
  }

  async clear(): Promise<void> {
    const id = this.nextId++;
    await this.send({ id, type: 'clear' });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
