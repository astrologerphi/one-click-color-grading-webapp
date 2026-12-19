import React from 'react';

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  format?: (val: number) => string;
  railVariant?: 'default' | 'temp' | 'tint' | 'hue';
  onChange: (val: number) => void;
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  format,
  railVariant = 'default',
  onChange,
}) => {
  const span = max - min || 1;
  const pct = ((value - min) / span) * 100;
  const zeroPct = min < 0 && max > 0 ? ((0 - min) / span) * 100 : 0;
  const isModified = Math.abs(value - defaultValue) > 0.001;

  const fillLeft = min < 0 && max > 0 ? Math.min(pct, zeroPct) : 0;
  const fillWidth = min < 0 && max > 0 ? Math.abs(pct - zeroPct) : pct;

  const displayValue = format
    ? format(value)
    : step < 1
      ? `${value > 0 ? '+' : ''}${value.toFixed(2)}`
      : `${value > 0 && min < 0 ? '+' : ''}${Math.round(value)}`;

  const railClass =
    railVariant === 'temp'
      ? 'slider-rail temp-rail'
      : railVariant === 'tint'
        ? 'slider-rail tint-rail'
        : railVariant === 'hue'
          ? 'slider-rail hue-rail'
          : 'slider-rail';

  return (
    <div className="slider-row">
      <div className="slider-label-row">
        <span
          className="slider-name"
          title="Double-click to reset"
          onDoubleClick={() => onChange(defaultValue)}
        >
          {label}
        </span>
        <span className={`slider-value ${isModified ? 'modified' : ''}`}>{displayValue}</span>
      </div>
      <div className="slider-track-wrap">
        <div className={railClass} />
        {railVariant === 'default' && (
          <div
            className="slider-fill"
            style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
          />
        )}
        <input
          className="precision-slider"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => onChange(defaultValue)}
          aria-label={label}
        />
      </div>
    </div>
  );
};
