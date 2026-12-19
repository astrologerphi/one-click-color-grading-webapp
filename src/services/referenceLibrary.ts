import type { ReferenceImage } from '../types/grading';

const STORAGE_KEY = 'chroma_ref_library_v1';
const MAX_REF_EDGE = 640;
const REF_JPEG_QUALITY = 0.78;
export const REF_STORAGE_BUDGET_BYTES = 4.5 * 1024 * 1024; // ~4.5 MB soft cap for localStorage

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ref-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function loadReferences(): ReferenceImage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReferenceImage =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.dataUrl === 'string'
    );
  } catch {
    return [];
  }
}

function saveReferences(list: ReferenceImage[]): void {
  const serialized = JSON.stringify(list);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    ) {
      throw new Error(
        'Reference library storage is full (localStorage quota reached). Delete an older reference image to add more.'
      );
    }
    throw new Error('Failed to save reference library to localStorage.');
  }
}

export function getReferenceStorageInfo(): {
  usedBytes: number;
  budgetBytes: number;
  count: number;
  percent: number;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? '';
    const usedBytes = new Blob([raw]).size;
    return {
      usedBytes,
      budgetBytes: REF_STORAGE_BUDGET_BYTES,
      count: loadReferences().length,
      percent: Math.min(100, Math.round((usedBytes / REF_STORAGE_BUDGET_BYTES) * 100)),
    };
  } catch {
    return { usedBytes: 0, budgetBytes: REF_STORAGE_BUDGET_BYTES, count: 0, percent: 0 };
  }
}

async function compressImageToDataUrl(
  file: File
): Promise<{ dataUrl: string; width: number; height: number; byteSize: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to read image file "${file.name}".`));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error(`Image "${file.name}" has invalid dimensions.`);
    }

    const longEdge = Math.max(natW, natH);
    const scale = longEdge > MAX_REF_EDGE ? MAX_REF_EDGE / longEdge : 1;
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', REF_JPEG_QUALITY);
    const byteSize = Math.round((dataUrl.length * 3) / 4);
    return { dataUrl, width, height, byteSize };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function addReferenceImage(file: File): Promise<ReferenceImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not a supported image format.`);
  }
  const { dataUrl, width, height, byteSize } = await compressImageToDataUrl(file);
  const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Reference';
  const entry: ReferenceImage = {
    id: generateId(),
    name: cleanName.slice(0, 48),
    dataUrl,
    width,
    height,
    byteSize,
    createdAt: Date.now(),
  };

  const current = loadReferences();
  saveReferences([entry, ...current]);
  return entry;
}

export function removeReferenceImage(id: string): ReferenceImage[] {
  const next = loadReferences().filter((item) => item.id !== id);
  saveReferences(next);
  return next;
}

export function renameReferenceImage(id: string, name: string): ReferenceImage[] {
  const trimmed = name.trim().slice(0, 48) || 'Reference';
  const next = loadReferences().map((item) =>
    item.id === id ? { ...item, name: trimmed } : item
  );
  saveReferences(next);
  return next;
}

export function dataUrlToBase64(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}
