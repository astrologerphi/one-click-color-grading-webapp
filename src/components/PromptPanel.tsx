import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PROMPT_PRESETS } from '../data/presets';
import type { GeminiGradeResult, GradeParams, ReferenceImage } from '../types/grading';
import { PrecisionSlider } from './PrecisionSlider';

interface PromptPanelProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  references: ReferenceImage[];
  selectedRefId: string | null;
  storageInfo: { usedBytes: number; budgetBytes: number; percent: number };
  onSelectRef: (id: string | null) => void;
  onUploadRefs: (files: FileList | File[]) => void;
  onDeleteRef: (id: string) => void;
  hasPhoto: boolean;
  isGrading: boolean;
  onGrade: () => void;
  lastResult: GeminiGradeResult | null;
  currentParams: GradeParams;
  strength: number;
  onStrengthChange: (val: number) => void;
  onCopyJson: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PromptPanel: React.FC<PromptPanelProps> = ({
  prompt,
  onPromptChange,
  references,
  selectedRefId,
  storageInfo,
  onSelectRef,
  onUploadRefs,
  onDeleteRef,
  hasPhoto,
  isGrading,
  onGrade,
  lastResult,
  currentParams,
  strength,
  onStrengthChange,
  onCopyJson,
}) => {
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const [refDragOver, setRefDragOver] = useState(false);
  const [showJson, setShowJson] = useState(false);

  const selectedRef = references.find((r) => r.id === selectedRefId) ?? null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (hasPhoto && !isGrading) onGrade();
    }
  };

  const handleRefDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRefDragOver(false);
    if (e.dataTransfer.files?.length) {
      onUploadRefs(e.dataTransfer.files);
    }
  };

  return (
    <>
      {/* Creative Direction Prompt */}
      <section>
        <div className="section-head">
          <span className="section-label">Creative Direction</span>
          <span className="section-meta">Ctrl+Enter to grade</span>
        </div>
        <textarea
          className="prompt-textarea"
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Describe your target look… e.g. 'Warm Kodak Portra 400 with lifted matte shadows, creamy highlights, soft olive greens, and subtle grain.'"
        />
        <div className="preset-chips">
          {PROMPT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-chip"
              onClick={() => onPromptChange(preset.prompt)}
              title={preset.prompt}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {/* Reference Image Library */}
      <section
        className={refDragOver ? 'ref-drop-active' : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setRefDragOver(true);
        }}
        onDragLeave={() => setRefDragOver(false)}
        onDrop={handleRefDrop}
      >
        <div className="section-head">
          <span className="section-label">Reference Library</span>
          <span className="section-meta">
            {references.length} saved · {formatBytes(storageInfo.usedBytes)}
          </span>
        </div>

        <input
          ref={refInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) onUploadRefs(e.target.files);
            e.target.value = '';
          }}
          style={{ display: 'none' }}
        />

        {selectedRef && (
          <div className="selected-ref-strip">
            <img src={selectedRef.dataUrl} alt={selectedRef.name} />
            <span className="ref-strip-text">
              Matching <strong>{selectedRef.name}</strong>
            </span>
            <button
              type="button"
              className="ref-strip-clear"
              onClick={() => onSelectRef(null)}
              title="Clear selected reference"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div className="ref-grid">
          <button
            type="button"
            className="ref-add"
            onClick={() => refInputRef.current?.click()}
            title="Upload reference image(s) to localStorage library"
          >
            <ImagePlus size={15} />
            <span>Add Style</span>
          </button>

          {references.map((ref) => {
            const isSelected = ref.id === selectedRefId;
            return (
              <div
                key={ref.id}
                className={`ref-tile ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectRef(isSelected ? null : ref.id)}
                title={`${ref.name} (${ref.width}×${ref.height}, ${formatBytes(ref.byteSize)}) — click to ${isSelected ? 'deselect' : 'use as reference'}`}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRef(isSelected ? null : ref.id);
                  }
                }}
              >
                <img src={ref.dataUrl} alt={ref.name} loading="lazy" />
                {isSelected && (
                  <div className="ref-check">
                    <Check size={10} strokeWidth={3} />
                  </div>
                )}
                <button
                  type="button"
                  className="ref-delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteRef(ref.id);
                  }}
                  title={`Remove "${ref.name}"`}
                  aria-label={`Remove ${ref.name}`}
                >
                  <Trash2 size={11} />
                </button>
                <div className="ref-tile-caption">{ref.name}</div>
              </div>
            );
          })}
        </div>

        <div className="storage-bar" title={`localStorage usage: ${storageInfo.percent}% of 4.5 MB`}>
          <div
            className={`storage-bar-fill ${storageInfo.percent > 75 ? 'warn' : ''}`}
            style={{ width: `${Math.max(references.length ? 3 : 0, storageInfo.percent)}%` }}
          />
        </div>
      </section>

      {/* Primary Action CTA */}
      <section>
        <button
          type="button"
          className="btn-primary full-width"
          disabled={!hasPhoto || isGrading}
          onClick={onGrade}
          title={!hasPhoto ? 'Load a RAW photo first' : 'Send compressed preview to Gemini API'}
        >
          {isGrading ? (
            <>
              <Loader2 size={15} className="spin" />
              Analyzing with Gemini…
            </>
          ) : (
            <>
              <Sparkles size={15} />
              Grade with Gemini
            </>
          )}
        </button>
        <div className="kbd-hint">
          {selectedRef
            ? `Sending photo + prompt + "${selectedRef.name}"`
            : 'Sending compressed photo + prompt (reference optional)'}
        </div>
      </section>

      {/* AI Result Card */}
      {lastResult && (
        <section className="look-card">
          <div className="look-card-header">
            <span className="look-name">{lastResult.lookName}</span>
            <button
              type="button"
              className="btn-icon"
              style={{ width: 26, height: 26 }}
              onClick={onCopyJson}
              title="Copy structured JSON parameters"
            >
              <Copy size={13} />
            </button>
          </div>
          <p className="look-reasoning">{lastResult.reasoning}</p>

          <PrecisionSlider
            label="Grade Strength"
            value={Math.round(strength * 100)}
            min={0}
            max={100}
            step={1}
            defaultValue={100}
            format={(v) => `${Math.round(v)}%`}
            onChange={(v) => onStrengthChange(v / 100)}
          />

          <button
            type="button"
            className="json-toggle"
            onClick={() => setShowJson((v) => !v)}
          >
            <span>Structured JSON Output</span>
            {showJson ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {showJson && (
            <pre className="json-viewer">
              {JSON.stringify(
                {
                  lookName: lastResult.lookName,
                  params: currentParams,
                },
                null,
                2
              )}
            </pre>
          )}
        </section>
      )}
    </>
  );
};
