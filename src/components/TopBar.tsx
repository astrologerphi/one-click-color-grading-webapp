import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Loader2, Settings, Trash2 } from 'lucide-react';
import type { RawPhotoMeta } from '../types/grading';

interface TopBarProps {
  meta: RawPhotoMeta | null;
  hasApiKey: boolean;
  workerStatus: string | null;
  isExporting: boolean;
  onOpenSettings: () => void;
  onClearCachedRaw: () => void;
  onExport: (quality: number, maxEdge: number) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  meta,
  hasApiKey,
  workerStatus,
  isExporting,
  onOpenSettings,
  onClearCachedRaw,
  onExport,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [quality, setQuality] = useState(92);
  const [maxEdge, setMaxEdge] = useState(0); // 0 = original resolution
  const groupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (groupRef.current && !groupRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [popoverOpen]);

  const ext = meta?.fileName.includes('.')
    ? meta.fileName.split('.').pop()?.toUpperCase()
    : meta?.isRaw
      ? 'RAW'
      : 'IMG';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <div className="brand-mark">
            <div className="brand-dot" />
          </div>
          <div className="brand-title">
            CHROMA<span>.RAW</span>
          </div>
        </div>

        {meta && (
          <div className="exif-pill" title={meta.fileName}>
            <strong>{meta.camera}</strong>
            <span className="exif-sep">·</span>
            <span>
              {meta.width}×{meta.height}
            </span>
            {ext && (
              <>
                <span className="exif-sep">·</span>
                <span>{ext}</span>
              </>
            )}
            {meta.focalLength && (
              <>
                <span className="exif-sep">·</span>
                <span>{meta.focalLength}</span>
              </>
            )}
            {meta.aperture && (
              <>
                <span className="exif-sep">·</span>
                <span>{meta.aperture}</span>
              </>
            )}
            {meta.iso && (
              <>
                <span className="exif-sep">·</span>
                <span>ISO {meta.iso}</span>
              </>
            )}
            <button
              type="button"
              onClick={onClearCachedRaw}
              title="Remove cached photo"
              style={{ color: 'var(--ink-muted)', display: 'grid', placeItems: 'center', marginLeft: 2 }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>

      <div className="topbar-center">
        {workerStatus && (
          <div className="worker-badge">
            <Loader2 size={12} className="spin" />
            <span>{workerStatus}</span>
          </div>
        )}
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className="btn-icon"
          onClick={onOpenSettings}
          title={hasApiKey ? 'Settings & API Key' : 'API key required — click to configure'}
          aria-label="Settings"
        >
          <Settings size={17} />
          {!hasApiKey && <span className="status-dot" />}
        </button>

        <div className="export-group" ref={groupRef}>
          <button
            type="button"
            className="btn-primary btn-export-main"
            disabled={!meta || isExporting}
            onClick={() => onExport(quality / 100, maxEdge)}
            title={meta ? 'Export graded JPEG image' : 'Load a photo first'}
          >
            {isExporting ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            Export JPG
          </button>
          <button
            type="button"
            className="btn-primary btn-export-caret"
            disabled={!meta || isExporting}
            onClick={() => setPopoverOpen((v) => !v)}
            title="JPEG export options"
            aria-label="Export options"
          >
            <ChevronDown size={13} />
          </button>

          {popoverOpen && (
            <div className="popover">
              <div className="popover-title">JPEG Export Options</div>
              <div className="popover-field">
                <div className="popover-label">
                  <span>Quality</span>
                  <span>{quality}%</span>
                </div>
                <input
                  className="precision-slider"
                  type="range"
                  min={60}
                  max={100}
                  step={1}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                />
              </div>
              <div className="popover-field">
                <div className="popover-label">
                  <span>Resolution</span>
                  <span>{maxEdge === 0 ? 'Full' : `${maxEdge}px`}</span>
                </div>
                <div className="segmented">
                  <button
                    type="button"
                    className={maxEdge === 0 ? 'active' : ''}
                    onClick={() => setMaxEdge(0)}
                  >
                    Original
                  </button>
                  <button
                    type="button"
                    className={maxEdge === 3840 ? 'active' : ''}
                    onClick={() => setMaxEdge(3840)}
                  >
                    4K
                  </button>
                  <button
                    type="button"
                    className={maxEdge === 2048 ? 'active' : ''}
                    onClick={() => setMaxEdge(2048)}
                  >
                    2K
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
