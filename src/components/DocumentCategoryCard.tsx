import { useRef, useState, type DragEvent } from 'react';
import { CheckCircle2, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { motion } from 'motion/react';
import { auth } from '../lib/firebase.ts';
import {
  decodeViteSessionUid,
  isApiUnavailableResponse,
  isViteSessionToken,
  viteUploadDocument,
} from '../lib/viteFallbackEngine.ts';
import type {
  DocumentCategoryKey,
  DocumentCategoryMeta,
  ManualRevenuePricing,
  UploadedDocumentRecord,
} from '../types/carbonflow.ts';

interface DocumentCategoryCardProps {
  meta: DocumentCategoryMeta;
  projectId: string;
  record?: UploadedDocumentRecord;
  manualPricing?: ManualRevenuePricing;
  getIdToken: () => Promise<string>;
  onUploaded: (category: DocumentCategoryKey, record: UploadedDocumentRecord) => Promise<void>;
  onRemoved: (category: DocumentCategoryKey) => Promise<void>;
  onManualPricingChange?: (pricing: ManualRevenuePricing) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function DocumentCategoryCard({
  meta,
  projectId,
  record,
  manualPricing,
  getIdToken,
  onUploaded,
  onRemoved,
  onManualPricingChange,
}: DocumentCategoryCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [entryMode, setEntryMode] = useState<'file' | 'manual'>(
    meta.allowsManualEntry && !record && manualPricing ? 'manual' : 'file',
  );

  const uploadViaBase64Fallback = async (
    file: File,
    token: string,
  ): Promise<UploadedDocumentRecord> => {
    setProgress(45);
    const base64Data = await fileToBase64(file);
    setProgress(75);
    const resp = await fetch('/api/documents/upload-base64', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        projectId,
        category: meta.key,
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      }),
    });
    if (isApiUnavailableResponse(resp)) {
      throw new Error('__API_UNAVAILABLE__');
    }
    const text = await resp.text();
    let data: (UploadedDocumentRecord & { error?: string }) | null = null;
    try {
      data = JSON.parse(text) as UploadedDocumentRecord & { error?: string };
    } catch {
      throw new Error(
        resp.ok
          ? 'Unexpected server response during upload.'
          : `Upload could not be completed (HTTP ${resp.status}). Please retry.`,
      );
    }
    if (!resp.ok) {
      throw new Error(data?.error || `Upload failed (HTTP ${resp.status}).`);
    }
    setProgress(100);
    return data;
  };

  const uploadViaMultipart = async (
    file: File,
    token: string,
  ): Promise<UploadedDocumentRecord> => {
    const formData = new FormData();
    formData.append('projectId', projectId);
    formData.append('category', meta.key);
    formData.append('file', file);

    return new Promise<UploadedDocumentRecord>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents/upload');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          setProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
        if (xhr.status === 404 || xhr.status === 405 || !contentType.includes('application/json')) {
          reject(new Error('__API_UNAVAILABLE__'));
          return;
        }
        try {
          const data = JSON.parse(xhr.responseText) as UploadedDocumentRecord & { error?: string };
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || `Upload failed (HTTP ${xhr.status}).`));
          }
        } catch {
          reject(new Error('Unexpected server response during upload.'));
        }
      };

      xhr.onerror = () => reject(new Error('__MULTIPART_TRANSPORT_ERROR__'));
      xhr.onabort = () => reject(new Error('Upload was cancelled.'));
      xhr.send(formData);
    });
  };

  const validateAndUpload = async (file: File) => {
    setError(null);
    const dotIdx = file.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    if (!meta.acceptedExtensions.includes(ext)) {
      setError(
        `Unsupported file (${ext || 'unknown'}). Accepted: ${meta.acceptedExtensions
          .map((e) => e.replace('.', '').toUpperCase())
          .join(', ')}.`,
      );
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setError('File exceeds the 15 MB upload limit.');
      return;
    }

    setUploading(true);
    setProgress(10);

    try {
      const token = await getIdToken();
      const browserUid = decodeViteSessionUid(token) || auth.currentUser?.uid || 'cf_local_user';

      if (isViteSessionToken(token)) {
        setProgress(55);
        const uploadedRecord = await viteUploadDocument({
          uid: browserUid,
          projectId,
          category: meta.key,
          file,
        });
        setProgress(100);
        await onUploaded(meta.key, uploadedRecord);
        return;
      }

      let uploadedRecord: UploadedDocumentRecord;
      try {
        uploadedRecord = await uploadViaMultipart(file, token);
      } catch (err) {
        if (err instanceof Error && err.message === '__MULTIPART_TRANSPORT_ERROR__') {
          try {
            uploadedRecord = await uploadViaBase64Fallback(file, token);
          } catch (fallbackErr) {
            if (fallbackErr instanceof Error && fallbackErr.message === '__API_UNAVAILABLE__') {
              setProgress(70);
              uploadedRecord = await viteUploadDocument({
                uid: browserUid,
                projectId,
                category: meta.key,
                file,
              });
              setProgress(100);
            } else {
              throw fallbackErr;
            }
          }
        } else if (err instanceof Error && err.message === '__API_UNAVAILABLE__') {
          setProgress(70);
          uploadedRecord = await viteUploadDocument({
            uid: browserUid,
            projectId,
            category: meta.key,
            file,
          });
          setProgress(100);
        } else {
          throw err;
        }
      }

      await onUploaded(meta.key, uploadedRecord);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploading(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void validateAndUpload(file);
  };

  const handleRemove = async () => {
    setError(null);
    try {
      await onRemoved(meta.key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove file.');
    }
  };

  const hasManualValues =
    Boolean(meta.allowsManualEntry) &&
    Boolean(
      manualPricing &&
        (manualPricing.expectedCredits !== null ||
          manualPricing.expectedPricePerCredit !== null ||
          manualPricing.estimatedProjectCosts !== null),
    );

  const statusText = uploading
    ? 'Uploading'
    : error
      ? 'Requires attention'
      : record || hasManualValues
        ? 'Provided'
        : 'Not uploaded';

  const statusTone = uploading
    ? 'text-[#4B5563] dark:text-[#9CA3AF]'
    : error
      ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
      : record || hasManualValues
        ? 'text-[#166534] dark:text-[#4ADE80]'
        : 'text-[#6B7280] dark:text-[#9CA3AF]';

  const parseInputNum = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const formatList = meta.acceptedExtensions
    .map((e) => e.replace('.', '').toUpperCase())
    .join(', ');

  return (
    <div className="glass-surface rounded-2xl p-5 sm:px-6 sm:py-5 transition-colors">
      <div className="grid lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 space-y-1">
          <div className="flex items-center gap-2 text-xs">
            <span className={`font-medium ${statusTone}`}>{statusText}</span>
            <span aria-hidden="true" className="text-[#D1D5DB] dark:text-[#234F37]">
              ·
            </span>
            <span className="text-[#6B7280] dark:text-[#8FB8A2]">{formatList}</span>
          </div>
          <h3 className="font-display text-[15px] font-semibold text-[#111827] dark:text-[#ECFDF5]">
            {meta.title}
          </h3>
          <p className="text-xs text-[#6B7280] dark:text-[#A7C4B5] leading-relaxed">
            {meta.description}
          </p>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {meta.allowsManualEntry && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">
                Input method
              </span>
              <div className="relative inline-flex items-center gap-1 p-1 bg-[#F1F3EE]/80 dark:bg-[#06160E]/80 border border-[#E2E6DF] dark:border-[#1E4D34] rounded-lg">
                {(
                  [
                    { id: 'file', label: 'Upload spreadsheet' },
                    { id: 'manual', label: 'Manual entry' },
                  ] as const
                ).map((modeOption) => {
                  const active = entryMode === modeOption.id;
                  return (
                    <button
                      key={modeOption.id}
                      type="button"
                      onClick={() => setEntryMode(modeOption.id)}
                      className={`relative px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'text-[#111827] dark:text-[#ECFDF5]'
                          : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={`inputMode-${meta.key}`}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 bg-white dark:bg-[#143624] rounded-md shadow-2xs"
                        />
                      )}
                      <span className="relative z-10">{modeOption.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {meta.allowsManualEntry && entryMode === 'manual' ? (
            <div className="glass-subtle rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label
                    htmlFor={`expected-credits-${projectId}`}
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap"
                  >
                    Expected credits
                  </label>
                  <input
                    id={`expected-credits-${projectId}`}
                    type="number"
                    min="0"
                    step="any"
                    value={manualPricing?.expectedCredits ?? ''}
                    onChange={(e) =>
                      onManualPricingChange?.({
                        expectedCredits: parseInputNum(e.target.value),
                        expectedPricePerCredit: manualPricing?.expectedPricePerCredit ?? null,
                        estimatedProjectCosts: manualPricing?.estimatedProjectCosts ?? null,
                      })
                    }
                    placeholder="e.g. 10,000"
                    className="w-full h-10 px-3 text-sm tabular-nums bg-white/90 dark:bg-[#0B2216] text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`selling-price-${projectId}`}
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap"
                  >
                    Price / credit (USD)
                  </label>
                  <input
                    id={`selling-price-${projectId}`}
                    type="number"
                    min="0"
                    step="any"
                    value={manualPricing?.expectedPricePerCredit ?? ''}
                    onChange={(e) =>
                      onManualPricingChange?.({
                        expectedCredits: manualPricing?.expectedCredits ?? null,
                        expectedPricePerCredit: parseInputNum(e.target.value),
                        estimatedProjectCosts: manualPricing?.estimatedProjectCosts ?? null,
                      })
                    }
                    placeholder="e.g. 20"
                    className="w-full h-10 px-3 text-sm tabular-nums bg-white/90 dark:bg-[#0B2216] text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`project-costs-${projectId}`}
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap"
                  >
                    Project costs (USD)
                  </label>
                  <input
                    id={`project-costs-${projectId}`}
                    type="number"
                    min="0"
                    step="any"
                    value={manualPricing?.estimatedProjectCosts ?? ''}
                    onChange={(e) =>
                      onManualPricingChange?.({
                        expectedCredits: manualPricing?.expectedCredits ?? null,
                        expectedPricePerCredit: manualPricing?.expectedPricePerCredit ?? null,
                        estimatedProjectCosts: parseInputNum(e.target.value),
                      })
                    }
                    placeholder="e.g. 25,000"
                    className="w-full h-10 px-3 text-sm tabular-nums bg-white/90 dark:bg-[#0B2216] text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                Auto-saved. Used if pricing is absent from uploaded spreadsheets.
              </p>
            </div>
          ) : (
            <div>
              <input
                ref={inputRef}
                type="file"
                accept={meta.acceptAttr}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void validateAndUpload(file);
                }}
              />

              {uploading ? (
                <div className="p-4 rounded-xl glass-subtle space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#374151] dark:text-[#D1FAE5]">
                    <span>Uploading document...</span>
                    <span className="tabular-nums font-medium">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E5E7EB] dark:bg-[#163B27] rounded-full overflow-hidden">
                    <motion.div
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: 0.15 }}
                      className="h-full bg-[#166534] dark:bg-[#4ADE80] rounded-full"
                    />
                  </div>
                </div>
              ) : record ? (
                <div className="p-3.5 rounded-xl glass-subtle flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] text-[#166534] dark:text-[#4ADE80] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111827] dark:text-[#ECFDF5] truncate">
                        {record.fileName}
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                        {formatBytes(record.fileSize)} · Ready for analysis
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] dark:text-[#D1FAE5] bg-white/80 dark:bg-[#0B2216] border border-[#E2E6DF] dark:border-[#1E4D34] hover:border-[#0B2B1C]/40 dark:hover:border-[#4ADE80]/50 rounded-lg transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemove}
                      aria-label={`Remove ${record.fileName}`}
                      className="p-2 text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#B91C1C] dark:hover:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3F1515]/50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => inputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      inputRef.current?.click();
                    }
                  }}
                  className={`px-4 py-3.5 rounded-xl border border-dashed transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                    dragging
                      ? 'border-[#166534] dark:border-[#4ADE80] bg-[#ECFDF5]/60 dark:bg-[#143624]/60'
                      : 'border-[#D1D5DB] dark:border-[#1E4D34] bg-[#FAFBF9]/60 dark:bg-[#06160E]/50 hover:border-[#166534]/60 dark:hover:border-[#4ADE80]/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white/90 dark:bg-[#0B2216] border border-[#E2E6DF] dark:border-[#163B27] flex items-center justify-center text-[#4B5563] dark:text-[#8FB8A2] shrink-0">
                      <UploadCloud className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#111827] dark:text-[#ECFDF5] truncate">
                        Drop file here or <span className="text-[#166534] dark:text-[#4ADE80]">browse</span>
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                        Up to 15 MB
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#0B2B1C] dark:text-[#ECFDF5] bg-white/90 dark:bg-[#143624] border border-[#DCE2D9] dark:border-[#1E4D34] px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0">
                    Select file
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] leading-relaxed">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

