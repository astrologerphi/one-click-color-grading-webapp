import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardPaste, Copy, RotateCcw } from 'lucide-react';
import { buildToneCurveLut } from '../engine/colorGrading';
import {
  DEFAULT_GRADE_PARAMS,
  HSL_BAND_KEYS,
  HSL_BAND_META,
  type GradeParams,
  type HslBandKey,
} from '../types/grading';
import { PrecisionSlider } from './PrecisionSlider';

interface AdjustmentsPanelProps {
  params: GradeParams;
  onChange: (next: GradeParams) => void;
  onReset: () => void;
  onCopyJson: () => void;
  onPasteJson: () => void;
}

type SectionKey = 'light' | 'color' | 'curve' | 'split' | 'hsl' | 'finish';

export const AdjustmentsPanel: React.FC<AdjustmentsPanelProps> = ({
  params,
  onChange,
  onReset,
  onCopyJson,
  onPasteJson,
}) => {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    light: true,
    color: true,
    curve: false,
    split: false,
    hsl: false,
    finish: false,
  });
  const [activeHsl, setActiveHsl] = useState<HslBandKey>('orange');

  const toggle = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setField = <K extends keyof GradeParams>(key: K, value: GradeParams[K]) => {
    onChange({ ...params, [key]: value });
  };

  const setHslField = (band: HslBandKey, field: 'hue' | 'sat' | 'lum', value: number) => {
    onChange({
      ...params,
      hsl: {
        ...params.hsl,
        [band]: { ...params.hsl[band], [field]: value },
      },
    });
  };

  const curvePath = useMemo(() => {
    const lut = buildToneCurveLut(params);
    const pts: string[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const idx = Math.min(lut.length - 1, Math.round(t * (lut.length - 1)));
      const x = t * 260;
      const y = (1 - lut[idx]) * 120;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [
    params.curveBlack,
    params.curveShadows,
    params.curveMidtones,
    params.curveHighlights,
    params.curveWhite,
  ]);

  const band = params.hsl[activeHsl];

  return (
    <>
      <div className="adjust-actions">
        <button type="button" className="btn-secondary" onClick={onCopyJson} title="Copy JSON grade">
          <Copy size={12} /> Copy JSON
        </button>
        <button type="button" className="btn-secondary" onClick={onPasteJson} title="Paste JSON grade">
          <ClipboardPaste size={12} /> Paste
        </button>
        <button type="button" className="btn-secondary" onClick={onReset} title="Reset all sliders">
          <RotateCcw size={12} /> Reset
        </button>
      </div>

      {/* Light */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('light')}>
          <span>Light</span>
          {openSections.light ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.light && (
          <div className="accordion-body">
            <PrecisionSlider
              label="Exposure"
              value={params.exposure}
              min={-3}
              max={3}
              step={0.05}
              defaultValue={DEFAULT_GRADE_PARAMS.exposure}
              format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`}
              onChange={(v) => setField('exposure', v)}
            />
            <PrecisionSlider
              label="Contrast"
              value={params.contrast}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.contrast}
              onChange={(v) => setField('contrast', v)}
            />
            <PrecisionSlider
              label="Highlights"
              value={params.highlights}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.highlights}
              onChange={(v) => setField('highlights', v)}
            />
            <PrecisionSlider
              label="Shadows"
              value={params.shadows}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.shadows}
              onChange={(v) => setField('shadows', v)}
            />
            <PrecisionSlider
              label="Whites"
              value={params.whites}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.whites}
              onChange={(v) => setField('whites', v)}
            />
            <PrecisionSlider
              label="Blacks"
              value={params.blacks}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.blacks}
              onChange={(v) => setField('blacks', v)}
            />
          </div>
        )}
      </div>

      {/* White Balance & Color */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('color')}>
          <span>White Balance & Color</span>
          {openSections.color ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.color && (
          <div className="accordion-body">
            <PrecisionSlider
              label="Temperature"
              value={params.temperature}
              min={-100}
              max={100}
              railVariant="temp"
              defaultValue={DEFAULT_GRADE_PARAMS.temperature}
              onChange={(v) => setField('temperature', v)}
            />
            <PrecisionSlider
              label="Tint"
              value={params.tint}
              min={-100}
              max={100}
              railVariant="tint"
              defaultValue={DEFAULT_GRADE_PARAMS.tint}
              onChange={(v) => setField('tint', v)}
            />
            <PrecisionSlider
              label="Vibrance"
              value={params.vibrance}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.vibrance}
              onChange={(v) => setField('vibrance', v)}
            />
            <PrecisionSlider
              label="Saturation"
              value={params.saturation}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.saturation}
              onChange={(v) => setField('saturation', v)}
            />
          </div>
        )}
      </div>

      {/* 5-Point Tone Curve */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('curve')}>
          <span>Tone Curve</span>
          {openSections.curve ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.curve && (
          <div className="accordion-body">
            <svg viewBox="0 0 260 120" className="curve-preview" preserveAspectRatio="none">
              {/* Grid */}
              {[65, 130, 195].map((x) => (
                <line key={x} x1={x} y1={0} x2={x} y2={120} stroke="rgba(255,255,255,0.06)" />
              ))}
              {[30, 60, 90].map((y) => (
                <line key={y} x1={0} y1={y} x2={260} y2={y} stroke="rgba(255,255,255,0.06)" />
              ))}
              {/* Linear reference diagonal */}
              <line
                x1={0}
                y1={120}
                x2={260}
                y2={0}
                stroke="rgba(255,255,255,0.16)"
                strokeDasharray="3 3"
              />
              {/* Active curve */}
              <path d={curvePath} fill="none" stroke="var(--accent-bright)" strokeWidth={2} />
            </svg>
            <PrecisionSlider
              label="Black Lift"
              value={params.curveBlack}
              min={0}
              max={40}
              defaultValue={DEFAULT_GRADE_PARAMS.curveBlack}
              onChange={(v) => setField('curveBlack', v)}
            />
            <PrecisionSlider
              label="Shadows"
              value={params.curveShadows}
              min={-30}
              max={30}
              defaultValue={DEFAULT_GRADE_PARAMS.curveShadows}
              onChange={(v) => setField('curveShadows', v)}
            />
            <PrecisionSlider
              label="Midtones"
              value={params.curveMidtones}
              min={-30}
              max={30}
              defaultValue={DEFAULT_GRADE_PARAMS.curveMidtones}
              onChange={(v) => setField('curveMidtones', v)}
            />
            <PrecisionSlider
              label="Highlights"
              value={params.curveHighlights}
              min={-30}
              max={30}
              defaultValue={DEFAULT_GRADE_PARAMS.curveHighlights}
              onChange={(v) => setField('curveHighlights', v)}
            />
            <PrecisionSlider
              label="White Point"
              value={params.curveWhite}
              min={215}
              max={255}
              defaultValue={DEFAULT_GRADE_PARAMS.curveWhite}
              format={(v) => `${Math.round(v)}`}
              onChange={(v) => setField('curveWhite', v)}
            />
          </div>
        )}
      </div>

      {/* 3-Way Split Toning / Color Grading */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('split')}>
          <span>Color Grading (3-Way)</span>
          {openSections.split ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.split && (
          <div className="accordion-body">
            <div className="split-group-title">
              <span
                className="split-swatch"
                style={{ background: `hsl(${params.shadowsHue}, ${Math.max(40, params.shadowsSat)}%, 55%)` }}
              />
              Shadows
            </div>
            <PrecisionSlider
              label="Hue"
              value={params.shadowsHue}
              min={0}
              max={360}
              railVariant="hue"
              defaultValue={DEFAULT_GRADE_PARAMS.shadowsHue}
              format={(v) => `${Math.round(v)}°`}
              onChange={(v) => setField('shadowsHue', v)}
            />
            <PrecisionSlider
              label="Saturation"
              value={params.shadowsSat}
              min={0}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.shadowsSat}
              onChange={(v) => setField('shadowsSat', v)}
            />

            <div className="split-group-title">
              <span
                className="split-swatch"
                style={{ background: `hsl(${params.midtonesHue}, ${Math.max(40, params.midtonesSat)}%, 55%)` }}
              />
              Midtones
            </div>
            <PrecisionSlider
              label="Hue"
              value={params.midtonesHue}
              min={0}
              max={360}
              railVariant="hue"
              defaultValue={DEFAULT_GRADE_PARAMS.midtonesHue}
              format={(v) => `${Math.round(v)}°`}
              onChange={(v) => setField('midtonesHue', v)}
            />
            <PrecisionSlider
              label="Saturation"
              value={params.midtonesSat}
              min={0}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.midtonesSat}
              onChange={(v) => setField('midtonesSat', v)}
            />

            <div className="split-group-title">
              <span
                className="split-swatch"
                style={{ background: `hsl(${params.highlightsHue}, ${Math.max(40, params.highlightsSat)}%, 55%)` }}
              />
              Highlights
            </div>
            <PrecisionSlider
              label="Hue"
              value={params.highlightsHue}
              min={0}
              max={360}
              railVariant="hue"
              defaultValue={DEFAULT_GRADE_PARAMS.highlightsHue}
              format={(v) => `${Math.round(v)}°`}
              onChange={(v) => setField('highlightsHue', v)}
            />
            <PrecisionSlider
              label="Saturation"
              value={params.highlightsSat}
              min={0}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.highlightsSat}
              onChange={(v) => setField('highlightsSat', v)}
            />

            <PrecisionSlider
              label="Balance"
              value={params.colorBalance}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.colorBalance}
              onChange={(v) => setField('colorBalance', v)}
            />
          </div>
        )}
      </div>

      {/* 8-Band HSL Mixer */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('hsl')}>
          <span>HSL Mixer ({HSL_BAND_META[activeHsl].label})</span>
          {openSections.hsl ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.hsl && (
          <div className="accordion-body">
            <div className="hsl-dots">
              {HSL_BAND_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`hsl-dot ${activeHsl === key ? 'active' : ''}`}
                  onClick={() => setActiveHsl(key)}
                  title={HSL_BAND_META[key].label}
                  aria-label={HSL_BAND_META[key].label}
                >
                  <span
                    className="hsl-dot-inner"
                    style={{ background: HSL_BAND_META[key].swatch }}
                  />
                </button>
              ))}
            </div>
            <PrecisionSlider
              label="Hue"
              value={band.hue}
              min={-50}
              max={50}
              defaultValue={0}
              format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
              onChange={(v) => setHslField(activeHsl, 'hue', v)}
            />
            <PrecisionSlider
              label="Saturation"
              value={band.sat}
              min={-100}
              max={100}
              defaultValue={0}
              onChange={(v) => setHslField(activeHsl, 'sat', v)}
            />
            <PrecisionSlider
              label="Luminance"
              value={band.lum}
              min={-100}
              max={100}
              defaultValue={0}
              onChange={(v) => setHslField(activeHsl, 'lum', v)}
            />
          </div>
        )}
      </div>

      {/* Finishing */}
      <div className="accordion">
        <button type="button" className="accordion-head" onClick={() => toggle('finish')}>
          <span>Finishing</span>
          {openSections.finish ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {openSections.finish && (
          <div className="accordion-body">
            <PrecisionSlider
              label="Clarity"
              value={params.clarity}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.clarity}
              onChange={(v) => setField('clarity', v)}
            />
            <PrecisionSlider
              label="Vignette"
              value={params.vignette}
              min={-100}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.vignette}
              onChange={(v) => setField('vignette', v)}
            />
            <PrecisionSlider
              label="Film Grain"
              value={params.grain}
              min={0}
              max={100}
              defaultValue={DEFAULT_GRADE_PARAMS.grain}
              onChange={(v) => setField('grain', v)}
            />
          </div>
        )}
      </div>
    </>
  );
};
