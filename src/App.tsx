import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AdjustmentsPanel } from './components/AdjustmentsPanel';
import { PhotoViewport } from './components/PhotoViewport';
import { PromptPanel } from './components/PromptPanel';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import {
  DEFAULT_GEMINI_MODEL,
  parseGeminiGradeJson,
  requestColorGrade,
} from './services/geminiClient';
import {
  clearCachedRaw,
  loadCachedRaw,
  saveCachedRaw,
} from './services/rawCache';
import { RawWorkerClient } from './services/rawWorkerClient';
import {
  addReferenceImage,
  dataUrlToBase64,
  getReferenceStorageInfo,
  loadReferences,
  removeReferenceImage,
} from './services/referenceLibrary';
import {
  DEFAULT_GRADE_PARAMS,
  cloneGradeParams,
  type CompareMode,
  type GeminiGradeResult,
  type GradeParams,
  type HistogramData,
  type RawPhotoMeta,
  type ReferenceImage,
} from './types/grading';

const KEY_STORAGE = 'chroma_gemini_api_key_v1';
const MODEL_STORAGE = 'chroma_gemini_model_v1';

type SidebarTab = 'ai' | 'adjust';

interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  message: string;
}

export const App: React.FC = () => {
  const workerRef = useRef<RawWorkerClient | null>(null);
  const originalBitmapRef = useRef<ImageBitmap | null>(null);
  const gradedBitmapRef = useRef<ImageBitmap | null>(null);
  const toastIdRef = useRef(1);

  const [apiKey, setApiKey] = useState(() => localStorage.getItem(KEY_STORAGE) ?? '');
  const [model, setModel] = useState(
    () => localStorage.getItem(MODEL_STORAGE) || DEFAULT_GEMINI_MODEL
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [meta, setMeta] = useState<RawPhotoMeta | null>(null);
  const [aiJpegBase64, setAiJpegBase64] = useState<string | null>(null);
  const [originalBitmap, setOriginalBitmap] = useState<ImageBitmap | null>(null);
  const [gradedBitmap, setGradedBitmap] = useState<ImageBitmap | null>(null);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);

  const [params, setParams] = useState<GradeParams>(() => cloneGradeParams(DEFAULT_GRADE_PARAMS));
  const [strength, setStrength] = useState(1);
  const [compareMode, setCompareMode] = useState<CompareMode>('split');
  const [forceOriginal, setForceOriginal] = useState(false);

  const [prompt, setPrompt] = useState('');
  const [references, setReferences] = useState<ReferenceImage[]>(() => loadReferences());
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState(() => getReferenceStorageInfo());

  const [activeTab, setActiveTab] = useState<SidebarTab>('ai');
  const [isGrading, setIsGrading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{ stage: string; percent: number } | null>(null);
  const [workerStatus, setWorkerStatus] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GeminiGradeResult | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback((kind: Toast['kind'], message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const replaceOriginalBitmap = useCallback((next: ImageBitmap | null) => {
    if (originalBitmapRef.current && originalBitmapRef.current !== next) {
      originalBitmapRef.current.close();
    }
    originalBitmapRef.current = next;
    setOriginalBitmap(next);
  }, []);

  const replaceGradedBitmap = useCallback((next: ImageBitmap | null) => {
    if (gradedBitmapRef.current && gradedBitmapRef.current !== next) {
      gradedBitmapRef.current.close();
    }
    gradedBitmapRef.current = next;
    setGradedBitmap(next);
  }, []);

  const decodeAndLoadBuffer = useCallback(
    async (
      fileInfo: { name: string; size: number; type: string },
      buffer: ArrayBuffer,
      persistCache: boolean,
      rawFile?: File
    ) => {
      const worker = workerRef.current;
      if (!worker) return;

      setWorkerStatus('Decoding…');
      setProgress({ stage: 'Preparing Web Worker…', percent: 4 });
      try {
        const decoded = await worker.decodeFile(fileInfo, buffer, (stage, percent) => {
          setProgress({ stage, percent });
          setWorkerStatus(stage);
        });

        replaceOriginalBitmap(decoded.originalBitmap);
        replaceGradedBitmap(decoded.gradedBitmap);
        setHistogram(decoded.histogram);
        setMeta(decoded.meta);
        setAiJpegBase64(decoded.aiJpegBase64);
        setParams(cloneGradeParams(DEFAULT_GRADE_PARAMS));
        setStrength(1);
        setLastResult(null);

        if (persistCache && rawFile) {
          try {
            await saveCachedRaw(rawFile, buffer);
          } catch {
            pushToast('error', 'Loaded photo, but failed to cache it in IndexedDB.');
          }
        }

        if (persistCache) {
          pushToast(
            'success',
            `Loaded ${decoded.meta.camera} (${decoded.meta.width}×${decoded.meta.height})`
          );
        }
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to decode the selected file.'
        );
      } finally {
        setProgress(null);
        setWorkerStatus(null);
      }
    },
    [pushToast, replaceGradedBitmap, replaceOriginalBitmap]
  );

  // Initialize Web Worker and restore single cached RAW photo on startup
  useEffect(() => {
    const worker = new RawWorkerClient();
    workerRef.current = worker;

    let cancelled = false;
    loadCachedRaw().then((cached) => {
      if (cancelled || !cached) return;
      decodeAndLoadBuffer(
        { name: cached.name, size: cached.size, type: cached.type },
        cached.buffer,
        false
      );
    });

    return () => {
      cancelled = true;
      replaceOriginalBitmap(null);
      replaceGradedBitmap(null);
      worker.terminate();
      workerRef.current = null;
    };
  }, [decodeAndLoadBuffer, replaceGradedBitmap, replaceOriginalBitmap]);

  // Hold Spacebar for instant original preview toggle (when not typing in an input)
  useEffect(() => {
    const isTyping = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isTyping(e.target) && meta) {
        e.preventDefault();
        setForceOriginal(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setForceOriginal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [meta]);

  // Real-time preview re-render inside Web Worker when params or strength change
  const renderScheduledRef = useRef<number | null>(null);
  const hasPhoto = Boolean(meta);
  useEffect(() => {
    if (!hasPhoto || !workerRef.current) return;
    if (renderScheduledRef.current !== null) {
      window.clearTimeout(renderScheduledRef.current);
    }
    renderScheduledRef.current = window.setTimeout(() => {
      const worker = workerRef.current;
      if (!worker) return;
      worker
        .renderPreview(params, strength)
        .then((res) => {
          if (!res) return;
          replaceGradedBitmap(res.bitmap);
          setHistogram(res.histogram);
        })
        .catch(() => {
          // Ignore transient preview errors while photo is being replaced
        });
    }, 18);

    return () => {
      if (renderScheduledRef.current !== null) {
        window.clearTimeout(renderScheduledRef.current);
      }
    };
  }, [params, strength, hasPhoto, replaceGradedBitmap]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      await decodeAndLoadBuffer(
        { name: file.name, size: file.size, type: file.type },
        buffer,
        true,
        file
      );
    },
    [decodeAndLoadBuffer]
  );

  const handleClearCachedRaw = useCallback(async () => {
    await clearCachedRaw();
    await workerRef.current?.clear().catch(() => {});
    replaceOriginalBitmap(null);
    replaceGradedBitmap(null);
    setMeta(null);
    setHistogram(null);
    setAiJpegBase64(null);
    setLastResult(null);
    setParams(cloneGradeParams(DEFAULT_GRADE_PARAMS));
    setStrength(1);
    pushToast('info', 'Cached photo cleared.');
  }, [pushToast, replaceGradedBitmap, replaceOriginalBitmap]);

  const handleUploadRefs = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      let addedCount = 0;
      let lastId: string | null = null;
      for (const file of list) {
        try {
          const entry = await addReferenceImage(file);
          lastId = entry.id;
          addedCount++;
        } catch (err) {
          pushToast(
            'error',
            err instanceof Error ? err.message : `Failed to add "${file.name}".`
          );
        }
      }
      if (addedCount > 0) {
        setReferences(loadReferences());
        setStorageInfo(getReferenceStorageInfo());
        if (addedCount === 1 && lastId) {
          setSelectedRefId(lastId);
        }
        pushToast(
          'success',
          `Added ${addedCount} reference image${addedCount > 1 ? 's' : ''} to library.`
        );
      }
    },
    [pushToast]
  );

  const handleDeleteRef = useCallback(
    (id: string) => {
      const next = removeReferenceImage(id);
      setReferences(next);
      setStorageInfo(getReferenceStorageInfo());
      if (selectedRefId === id) setSelectedRefId(null);
    },
    [selectedRefId]
  );

  const handleSaveSettings = useCallback(
    (nextKey: string, nextModel: string) => {
      setApiKey(nextKey);
      setModel(nextModel);
      if (nextKey) {
        localStorage.setItem(KEY_STORAGE, nextKey);
      } else {
        localStorage.removeItem(KEY_STORAGE);
      }
      localStorage.setItem(MODEL_STORAGE, nextModel);
      pushToast('success', 'Settings saved.');
    },
    [pushToast]
  );

  const handleGrade = useCallback(async () => {
    if (!meta || !aiJpegBase64) {
      pushToast('info', 'Load a RAW photo first.');
      return;
    }
    if (!apiKey.trim()) {
      setSettingsOpen(true);
      pushToast('info', 'Enter your Gemini API key to start grading.');
      return;
    }

    const selectedRef = references.find((r) => r.id === selectedRefId) ?? null;
    setIsGrading(true);
    setWorkerStatus('Gemini AI analyzing…');

    try {
      const result = await requestColorGrade({
        apiKey,
        model,
        targetJpegBase64: aiJpegBase64,
        referenceJpegBase64: selectedRef ? dataUrlToBase64(selectedRef.dataUrl) : null,
        referenceName: selectedRef?.name,
        prompt,
        photoMeta: meta,
      });

      setLastResult(result);
      setParams(cloneGradeParams(result.params));
      setStrength(1);
      pushToast('success', `Applied "${result.lookName}"`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gemini grading failed.');
    } finally {
      setIsGrading(false);
      setWorkerStatus(null);
    }
  }, [aiJpegBase64, apiKey, meta, model, prompt, pushToast, references, selectedRefId]);

  const handleExport = useCallback(
    async (quality: number, maxEdge: number) => {
      const worker = workerRef.current;
      if (!worker || !meta) return;

      setIsExporting(true);
      setWorkerStatus('Exporting JPG…');
      setProgress({ stage: 'Preparing full-resolution export…', percent: 4 });

      try {
        const exported = await worker.exportJpeg(params, strength, quality, maxEdge, (stage, percent) => {
          setProgress({ stage, percent });
          setWorkerStatus(stage);
        });

        const url = URL.createObjectURL(exported.blob);
        const baseName = meta.fileName.replace(/\.[^.]+$/, '') || 'photo';
        const suffix = lastResult?.lookName
          ? `-${lastResult.lookName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
          : '-graded';
        const a = document.createElement('a');
        a.href = url;
        a.download = `${baseName}${suffix}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);

        const mb = (exported.byteSize / (1024 * 1024)).toFixed(2);
        pushToast('success', `Exported ${exported.width}×${exported.height} JPG (${mb} MB)`);
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Export failed.');
      } finally {
        setIsExporting(false);
        setProgress(null);
        setWorkerStatus(null);
      }
    },
    [lastResult?.lookName, meta, params, pushToast, strength]
  );

  const handleResetGrade = useCallback(() => {
    setParams(cloneGradeParams(DEFAULT_GRADE_PARAMS));
    setStrength(1);
    setLastResult(null);
    pushToast('info', 'Color grade reset.');
  }, [pushToast]);

  const handleCopyJson = useCallback(async () => {
    const payload = JSON.stringify(
      {
        lookName: lastResult?.lookName ?? 'Custom Grade',
        reasoning: lastResult?.reasoning ?? '',
        params,
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      pushToast('success', 'Copied grading JSON to clipboard.');
    } catch {
      pushToast('error', 'Could not access clipboard.');
    }
  }, [lastResult, params, pushToast]);

  const handlePasteJson = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        pushToast('info', 'Clipboard is empty.');
        return;
      }
      const parsed = parseGeminiGradeJson(text);
      setParams(cloneGradeParams(parsed.params));
      setLastResult(parsed);
      setStrength(1);
      pushToast('success', `Applied "${parsed.lookName}" from JSON.`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Clipboard does not contain valid grading JSON.'
      );
    }
  }, [pushToast]);

  return (
    <div className="app-shell">
      <TopBar
        meta={meta}
        hasApiKey={Boolean(apiKey.trim())}
        workerStatus={workerStatus}
        isExporting={isExporting}
        onOpenSettings={() => setSettingsOpen(true)}
        onClearCachedRaw={handleClearCachedRaw}
        onExport={handleExport}
      />

      <div className="workspace">
        <PhotoViewport
          meta={meta}
          originalBitmap={originalBitmap}
          gradedBitmap={gradedBitmap}
          histogram={histogram}
          compareMode={compareMode}
          forceOriginal={forceOriginal}
          lookName={lastResult?.lookName ?? null}
          progress={progress}
          onCompareModeChange={setCompareMode}
          onFileSelected={handleFileSelected}
          onResetGrade={handleResetGrade}
        />

        <aside className="sidebar">
          <nav className="sidebar-tabs" aria-label="Studio panels">
            <button
              type="button"
              className={`sidebar-tab ${activeTab === 'ai' ? 'active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              <Sparkles size={14} />
              AI Prompt
            </button>
            <button
              type="button"
              className={`sidebar-tab ${activeTab === 'adjust' ? 'active' : ''}`}
              onClick={() => setActiveTab('adjust')}
            >
              <SlidersHorizontal size={14} />
              Fine-Tune
            </button>
          </nav>

          <div className="sidebar-scroll">
            {activeTab === 'ai' ? (
              <PromptPanel
                prompt={prompt}
                onPromptChange={setPrompt}
                references={references}
                selectedRefId={selectedRefId}
                storageInfo={storageInfo}
                onSelectRef={setSelectedRefId}
                onUploadRefs={handleUploadRefs}
                onDeleteRef={handleDeleteRef}
                hasPhoto={Boolean(meta)}
                isGrading={isGrading}
                onGrade={handleGrade}
                lastResult={lastResult}
                currentParams={params}
                strength={strength}
                onStrengthChange={setStrength}
                onCopyJson={handleCopyJson}
              />
            ) : (
              <AdjustmentsPanel
                params={params}
                onChange={setParams}
                onReset={handleResetGrade}
                onCopyJson={handleCopyJson}
                onPasteJson={handlePasteJson}
              />
            )}
          </div>
        </aside>
      </div>

      <SettingsModal
        open={settingsOpen}
        apiKey={apiKey}
        model={model}
        cachedRawName={meta?.fileName ?? null}
        cachedRawSize={meta?.fileSize ?? 0}
        refCount={references.length}
        refUsedBytes={storageInfo.usedBytes}
        onSave={handleSaveSettings}
        onClearRawCache={handleClearCachedRaw}
        onClose={() => setSettingsOpen(false)}
      />

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              {t.kind === 'error' ? (
                <AlertCircle size={15} style={{ color: 'var(--danger)', flexShrink: 0 }} />
              ) : (
                <CheckCircle2
                  size={15}
                  style={{
                    color: t.kind === 'success' ? 'var(--success)' : 'var(--accent-bright)',
                    flexShrink: 0,
                  }}
                />
              )}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default App;
