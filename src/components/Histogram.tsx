import React, { useEffect, useRef } from 'react';
import { BarChart3, X } from 'lucide-react';
import type { HistogramData } from '../types/grading';

interface HistogramProps {
  data: HistogramData | null;
  visible: boolean;
  onToggle: () => void;
}

export const Histogram: React.FC<HistogramProps> = ({ data, visible, onToggle }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible || !data || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle quarter grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const gx = (w / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }

    const max = Math.max(1, data.maxCount);
    ctx.globalCompositeOperation = 'screen';

    const drawChannel = (bins: Uint32Array, fill: string, stroke: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * w;
        const v = Math.min(1, bins[i] / max);
        const y = h - Math.pow(v, 0.85) * (h - 3);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    };

    drawChannel(data.r, 'rgba(239, 68, 68, 0.35)', 'rgba(248, 113, 113, 0.8)');
    drawChannel(data.g, 'rgba(34, 197, 94, 0.32)', 'rgba(74, 222, 128, 0.75)');
    drawChannel(data.b, 'rgba(59, 130, 246, 0.35)', 'rgba(96, 165, 250, 0.85)');

    ctx.globalCompositeOperation = 'source-over';
  }, [data, visible]);

  if (!visible) {
    return (
      <button
        type="button"
        className="btn-secondary histogram-toggle"
        onClick={onToggle}
        title="Show RGB Histogram"
        style={{ height: 28, padding: '0 9px', fontSize: 11, background: 'var(--bg-glass)', backdropFilter: 'blur(12px)' }}
      >
        <BarChart3 size={13} />
        Histogram
      </button>
    );
  }

  return (
    <div className="histogram-hud" aria-label="RGB Histogram">
      <div className="histogram-header">
        <span>RGB HISTOGRAM</span>
        <button
          type="button"
          onClick={onToggle}
          title="Hide histogram"
          style={{ color: 'var(--ink-muted)', display: 'grid', placeItems: 'center' }}
        >
          <X size={12} />
        </button>
      </div>
      <canvas ref={canvasRef} className="histogram-canvas" width={256} height={72} />
    </div>
  );
};
