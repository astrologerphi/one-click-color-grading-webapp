import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Columns2,
  Eye,
  FolderOpen,
  Loader2,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { CompareMode, HistogramData, RawPhotoMeta } from '../types/grading';
import { Histogram } from './Histogram';

interface PhotoViewportProps {
  meta: RawPhotoMeta | null;
  originalBitmap: ImageBitmap | null;
  gradedBitmap: ImageBitmap | null;
  histogram: HistogramData | null;
  compareMode: CompareMode;
  forceOriginal: boolean;
  lookName: string | null;
  progress: { stage: string; percent: number } | null;
  onCompareModeChange: (mode: CompareMode) => void;
  onFileSelected: (file: File) => void;
  onResetGrade: () => void;
}

const ACCEPTED_TYPES =
  '.arw,.ARW,.dng,.DNG,.cr2,.cr3,.nef,.raf,.rw2,.orf,.pef,.srw,.jpg,.jpeg,.png,.webp';

export const PhotoViewport: React.FC<PhotoViewportProps> = ({
  meta,
  originalBitmap,
  gradedBitmap,
  histogram,
  compareMode,
  forceOriginal,
  lookName,
  progress,
  onCompareModeChange,
  onFileSelected,
  onResetGrade,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [splitPos, setSplitPos] = useState(0.5);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [showHistogram, setShowHistogram] = useState(true);

  const effectiveMode: CompareMode = forceOriginal ? 'original' : compareMode;

  // Render active ImageBitmap(s) to canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !originalBitmap || !gradedBitmap) return;
    const w = gradedBitmap.width;
    const h = gradedBitmap.height;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    if (effectiveMode === 'original') {
      ctx.drawImage(originalBitmap, 0, 0, w, h);
    } else if (effectiveMode === 'graded') {
      ctx.drawImage(gradedBitmap, 0, 0, w, h);
    } else {
      // Split wipe: left = original, right = graded
      const splitX = Math.round(w * splitPos);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(originalBitmap, 0, 0, w, h);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, w - splitX, h);
      ctx.clip();
      ctx.drawImage(gradedBitmap, 0, 0, w, h);
      ctx.restore();
    }
  }, [originalBitmap, gradedBitmap, effectiveMode, splitPos]);

  // Drag split divider
  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    setSplitPos(pct);
  }, []);

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSplit, updateSplitFromClientX]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFileSelected(file);
    e.target.value = '';
  };

  return (
    <main
      className={`viewport ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        onChange={handleFileInput}
        style={{ display: 'none' }}
      />

      {!meta ? (
        <div className="dropzone">
          <div className="vf-corner vf-tl" />
          <div className="vf-corner vf-tr" />
          <div className="vf-corner vf-bl" />
          <div className="vf-corner vf-br" />

          <div className="dropzone-icon">
            <Camera size={26} />
          </div>
          <h2>Drop a Sony A7C II RAW Photo</h2>
          <p>
            Decoded locally inside a Web Worker with <strong>flashraw</strong> WASM. Your RAW file
            never leaves your device — only one photo is cached at a time to save storage.
          </p>
          <button
            type="button"
            className="btn-primary"
            style={{ height: 38, padding: '0 20px', fontSize: 13 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={15} />
            Open RAW or Image
          </button>

          <div className="format-pills">
            {['ARW', 'DNG', 'CR3', 'NEF', 'RAF', 'RW2', 'ORF', 'JPG / PNG'].map((fmt) => (
              <span key={fmt} className="format-pill">
                {fmt}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <>
          <Histogram
            data={histogram}
            visible={showHistogram}
            onToggle={() => setShowHistogram((v) => !v)}
          />

          <div className={`canvas-stage ${zoomed ? 'zoomed' : ''}`}>
            <div ref={wrapperRef} className="canvas-wrapper">
              <canvas ref={canvasRef} className="preview-canvas" />

              {effectiveMode === 'split' && (
                <>
                  <div className="compare-tag left">ORIGINAL</div>
                  <div className="compare-tag right">{lookName ? lookName.toUpperCase() : 'GRADED'}</div>
                  <div
                    className="split-handle"
                    style={{ left: `${splitPos * 100}%` }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setDraggingSplit(true);
                    }}
                    title="Drag to compare before and after"
                  >
                    <div className="split-knob">
                      <MoveHorizontal size={14} />
                    </div>
                  </div>
                </>
              )}

              {effectiveMode === 'original' && (
                <div className="compare-tag left">ORIGINAL</div>
              )}
            </div>
          </div>

          <div className="viewport-bar">
            <button
              type="button"
              className="vp-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Replace current RAW photo"
            >
              <FolderOpen size={13} />
              Replace
            </button>

            <div className="vp-divider" />

            <button
              type="button"
              className={`vp-btn ${effectiveMode === 'split' ? 'active' : ''}`}
              onClick={() => onCompareModeChange('split')}
              title="Split wipe compare"
            >
              <Columns2 size={13} />
              Split
            </button>
            <button
              type="button"
              className={`vp-btn ${effectiveMode === 'graded' ? 'active' : ''}`}
              onClick={() => onCompareModeChange('graded')}
              title="Graded view"
            >
              <Sparkles size={13} />
              Graded
            </button>
            <button
              type="button"
              className={`vp-btn ${effectiveMode === 'original' ? 'active' : ''}`}
              onClick={() => onCompareModeChange('original')}
              title="Original view (or hold Space)"
            >
              <Eye size={13} />
              Original
            </button>

            <div className="vp-divider" />

            <button
              type="button"
              className="vp-btn"
              onClick={() => setZoomed((z) => !z)}
              title={zoomed ? 'Fit to viewport' : 'Inspect at 100%'}
            >
              {zoomed ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              {zoomed ? 'Fit' : '100%'}
            </button>
            <button
              type="button"
              className="vp-btn"
              onClick={onResetGrade}
              title="Reset all grading adjustments"
            >
              <RotateCcw size={13} />
              Reset
            </button>

            {lookName && (
              <>
                <div className="vp-divider" />
                <div className="look-pill" title={lookName}>
                  <Sparkles size={11} />
                  <span>{lookName}</span>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {progress && (
        <div className="worker-overlay">
          <div className="worker-card">
            <Loader2 size={24} className="spin" style={{ color: 'var(--accent-bright)' }} />
            <div className="worker-stage">{progress.stage}</div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.max(4, progress.percent)}%` }} />
            </div>
            <div className="worker-pct">{progress.percent}%</div>
          </div>
        </div>
      )}
    </main>
  );
};
