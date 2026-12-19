import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import {
  PRESET_GEMINI_MODELS,
  listGeminiModels,
} from '../services/geminiClient';

interface SettingsModalProps {
  open: boolean;
  apiKey: string;
  model: string;
  cachedRawName: string | null;
  cachedRawSize: number;
  refCount: number;
  refUsedBytes: number;
  onSave: (apiKey: string, model: string) => void;
  onClearRawCache: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  apiKey,
  model,
  cachedRawName,
  cachedRawSize,
  refCount,
  refUsedBytes,
  onSave,
  onClearRawCache,
  onClose,
}) => {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState(model);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>(PRESET_GEMINI_MODELS);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [devSecretAvailable, setDevSecretAvailable] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraftKey(apiKey);
    setDraftModel(model);
    setFetchError(null);

    // Check dev-only secret.txt endpoint (exists only in Vite dev server, never in build)
    fetch('/__dev/secret-key')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { key?: string } | null) => {
        setDevSecretAvailable(Boolean(data?.key));
      })
      .catch(() => setDevSecretAvailable(false));
  }, [open, apiKey, model]);

  if (!open) return null;

  const handleLoadDevSecret = async () => {
    try {
      const res = await fetch('/__dev/secret-key');
      if (!res.ok) return;
      const data = (await res.json()) as { key?: string };
      if (data.key) setDraftKey(data.key);
    } catch {
      // ignore
    }
  };

  const handleFetchModels = async () => {
    setFetching(true);
    setFetchError(null);
    try {
      const fetched = await listGeminiModels(draftKey);
      if (fetched.length > 0) {
        setModels(fetched);
        if (!fetched.includes(draftModel)) {
          setDraftModel(fetched[0]);
        }
      } else {
        setFetchError('No generateContent Gemini models returned.');
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch models.');
    } finally {
      setFetching(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Settings">
        <div className="modal-header">
          <h3>Studio Settings</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div>
            <label className="field-label" htmlFor="gemini-api-key">
              Gemini API Key
            </label>
            <div className="input-row">
              <input
                id="gemini-api-key"
                type={showKey ? 'text' : 'password'}
                className="text-input"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
              />
              <button
                type="button"
                className="btn-secondary"
                style={{ width: 38, padding: 0, flexShrink: 0 }}
                onClick={() => setShowKey((v) => !v)}
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <div className="field-hint">
              Stored locally in your browser&apos;s <code>localStorage</code> and sent only directly to Google&apos;s Gemini API.
            </div>
            {devSecretAvailable && (
              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: 8, height: 28, fontSize: 11 }}
                onClick={handleLoadDevSecret}
              >
                <KeyRound size={12} />
                Load key from local secret.txt (dev only)
              </button>
            )}
          </div>

          <div>
            <label className="field-label" htmlFor="gemini-model">
              Gemini Model
            </label>
            <div className="input-row">
              <input
                id="gemini-model"
                className="text-input"
                list="gemini-model-options"
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                placeholder="gemini-2.5-flash"
              />
              <datalist id="gemini-model-options">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <button
                type="button"
                className="btn-secondary"
                style={{ flexShrink: 0, height: 36 }}
                disabled={fetching || !draftKey.trim()}
                onClick={handleFetchModels}
                title="Fetch active models for this API key"
              >
                {fetching ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                Fetch
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
              {models.slice(0, 6).map((m) => (
                <button
                  key={m}
                  type="button"
                  className="preset-chip"
                  style={
                    draftModel === m
                      ? { borderColor: 'var(--accent-border)', color: 'var(--accent-bright)', background: 'var(--accent-soft)' }
                      : undefined
                  }
                  onClick={() => setDraftModel(m)}
                >
                  {m}
                </button>
              ))}
            </div>
            {fetchError && (
              <div className="field-hint" style={{ color: 'var(--danger)' }}>
                {fetchError}
              </div>
            )}
          </div>

          <div className="storage-summary">
            <div className="section-label" style={{ marginBottom: 2 }}>
              Local Storage Usage
            </div>
            <div className="storage-row">
              <span>Cached RAW photo (max 1)</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {cachedRawName ? `${formatBytes(cachedRawSize)}` : 'Empty'}
                {cachedRawName && (
                  <button
                    type="button"
                    onClick={onClearRawCache}
                    title="Clear cached RAW photo"
                    style={{ color: 'var(--danger)', display: 'grid', placeItems: 'center' }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </div>
            <div className="storage-row">
              <span>Reference library (localStorage)</span>
              <span>
                {refCount} items · {formatBytes(refUsedBytes)}
              </span>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              onSave(draftKey.trim(), draftModel.trim() || PRESET_GEMINI_MODELS[0]);
              onClose();
            }}
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
