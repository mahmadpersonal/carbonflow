import { useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRight, FileCheck2, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { buildConfirmedForecast } from '../lib/financialEngine.ts';
import type { ConfirmedForecast, ExtractedDraft } from '../types/carbonflow.ts';
import { AnimatedNumber } from './AnimatedNumber.tsx';

interface ForecastReviewPanelProps {
  draft: ExtractedDraft;
  onConfirm: (confirmed: ConfirmedForecast, updatedDraft: ExtractedDraft) => Promise<void>;
  onBackToDocuments: () => void;
}

function parseNullableNumber(raw: string): number | null {
  if (!raw.trim()) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function ForecastReviewPanel({
  draft,
  onConfirm,
  onBackToDocuments,
}: ForecastReviewPanelProps) {
  const [forecastCredits, setForecastCredits] = useState<string>(
    draft.forecastCredits !== null ? String(draft.forecastCredits) : '',
  );
  const [committedCredits, setCommittedCredits] = useState<string>(
    draft.committedCredits !== null ? String(draft.committedCredits) : '',
  );
  const [pricePerCredit, setPricePerCredit] = useState<string>(
    draft.contractPricePerCredit !== null ? String(draft.contractPricePerCredit) : '',
  );
  const [deliveryDate, setDeliveryDate] = useState<string>(draft.deliveryDate || '');
  const [projectCosts, setProjectCosts] = useState<string>(
    draft.estimatedProjectCosts !== null ? String(draft.estimatedProjectCosts) : '',
  );
  const [buyerName, setBuyerName] = useState<string>(draft.buyerName || '');
  const [expectedCredits, setExpectedCredits] = useState<string>(
    draft.originallyExpectedCredits !== null ? String(draft.originallyExpectedCredits) : '',
  );
  const [issuedCredits, setIssuedCredits] = useState<string>(
    draft.issuedCredits !== null ? String(draft.issuedCredits) : '',
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewForecast = buildConfirmedForecast({
    forecastCredits: parseNullableNumber(forecastCredits),
    committedCredits: parseNullableNumber(committedCredits),
    contractPricePerCredit: parseNullableNumber(pricePerCredit),
    estimatedProjectCosts: parseNullableNumber(projectCosts),
    originallyExpectedCredits: parseNullableNumber(expectedCredits),
    issuedCredits: parseNullableNumber(issuedCredits),
    deliveryDate,
    buyerName,
    issues: draft.issues,
    uncertaintyNotes: draft.uncertaintyNotes,
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const updatedDraft: ExtractedDraft = {
        ...draft,
        forecastCredits: parseNullableNumber(forecastCredits),
        committedCredits: parseNullableNumber(committedCredits),
        contractPricePerCredit: parseNullableNumber(pricePerCredit),
        deliveryDate: deliveryDate.trim(),
        estimatedProjectCosts: parseNullableNumber(projectCosts),
        buyerName: buyerName.trim(),
        originallyExpectedCredits: parseNullableNumber(expectedCredits),
        issuedCredits: parseNullableNumber(issuedCredits),
      };

      await onConfirm(previewForecast, updatedDraft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save confirmed forecast.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full h-10 px-3.5 text-sm font-mono-num bg-white/85 dark:bg-[#081A11]/85 text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="glass-surface rounded-2xl p-6 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5]">
              Confirm extracted figures
            </h2>
            <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] mt-1">
              Verify numbers found across your documents, or fill in any missing fields manually.
            </p>
          </div>
          <span className="text-xs text-[#6B7280] dark:text-[#8FB8A2] flex items-center gap-1.5">
            <FileCheck2 className="w-4 h-4 text-[#166534] dark:text-[#4ADE80]" />
            <span>
              {draft.extractionEngine === 'openai'
                ? 'Extracted with OpenAI'
                : 'Extracted from records'}
            </span>
          </span>
        </div>

        {(draft.uncertaintyNotes.length > 0 ||
          previewForecast.forecastCredits === null ||
          previewForecast.buyerCommitments === null) && (
          <div className="p-4 rounded-xl bg-[#FFFBEB]/90 dark:bg-[#2A200C]/90 border border-[#FDE68A] dark:border-[#6B4F16] text-xs text-[#92400E] dark:text-[#FDE68A] space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
              <span>Missing details you can enter below</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              {draft.uncertaintyNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
              {previewForecast.forecastCredits === null && (
                <li>
                  No deliverable credit count was found. Enter expected deliverable credits below.
                </li>
              )}
              {previewForecast.buyerCommitments === null && (
                <li>
                  No buyer obligation was found. Enter credits promised under signed buyer contracts.
                </li>
              )}
            </ul>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#FEF2F2] dark:bg-[#3F1515] border border-[#FECACA] dark:border-[#7F1D1D] text-xs text-[#991B1B] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8FB8A2]">
              1. Core Forecast & Contract Exposure
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
              Used to compute your projected shortfall and contract value at risk.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-x-5 gap-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                Deliverable credits forecast
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2] mb-1.5">
                Expected deliverable credits from current records.
              </p>
              <input
                type="number"
                min="0"
                step="any"
                value={forecastCredits}
                onChange={(e) => setForecastCredits(e.target.value)}
                placeholder="Enter credits (e.g. 4000)"
                className={inputClass}
              />
              {draft.sourceReferences.forecastCredits && (
                <p className="text-[11px] text-[#166534] dark:text-[#4ADE80] mt-1">
                  Found in: {draft.sourceReferences.forecastCredits}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                Buyer contract commitment
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2] mb-1.5">
                Credits promised to buyers under signed contracts.
              </p>
              <input
                type="number"
                min="0"
                step="any"
                value={committedCredits}
                onChange={(e) => setCommittedCredits(e.target.value)}
                placeholder="Enter credits (e.g. 10000)"
                className={inputClass}
              />
              {draft.sourceReferences.committedCredits && (
                <p className="text-[11px] text-[#166534] dark:text-[#4ADE80] mt-1">
                  Found in: {draft.sourceReferences.committedCredits}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                Contract selling price (USD / credit)
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2] mb-1.5">
                Price per credit used to calculate dollar exposure.
              </p>
              <input
                type="number"
                min="0"
                step="any"
                value={pricePerCredit}
                onChange={(e) => setPricePerCredit(e.target.value)}
                placeholder="Enter USD price (e.g. 20)"
                className={inputClass}
              />
              {draft.sourceReferences.contractPricePerCredit && (
                <p className="text-[11px] text-[#166534] dark:text-[#4ADE80] mt-1">
                  Found in: {draft.sourceReferences.contractPricePerCredit}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                Buyer name <span className="text-[#9CA3AF] font-normal">(optional)</span>
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2] mb-1.5">
                Counterparty buying these credits.
              </p>
              <input
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="e.g. Northwind Logistics"
                maxLength={100}
                className="w-full h-10 px-3.5 text-sm bg-white/85 dark:bg-[#081A11]/85 text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
              />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 space-y-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8FB8A2]">
              2. Schedule & Supporting Context (Optional)
            </h3>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap">
                Target delivery date
              </label>
              <input
                type="text"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                placeholder="e.g. Dec 31, 2026"
                maxLength={60}
                className="w-full h-10 px-3.5 text-sm bg-white/85 dark:bg-[#081A11]/85 text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap">
                Originally expected credits
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={expectedCredits}
                onChange={(e) => setExpectedCredits(e.target.value)}
                placeholder="Initial plan volume"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap">
                Officially issued credits
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={issuedCredits}
                onChange={(e) => setIssuedCredits(e.target.value)}
                placeholder="Issued to date"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5 whitespace-nowrap">
                Project costs (USD)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={projectCosts}
                onChange={(e) => setProjectCosts(e.target.value)}
                placeholder="Operational budget"
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Deterministic Live Preview Strip */}
        <div className="pt-5 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-xl glass-subtle">
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">Forecast Credits</p>
            <p className="font-mono-num text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mt-1">
              {previewForecast.forecastCredits !== null ? (
                <AnimatedNumber value={previewForecast.forecastCredits} durationMs={260} />
              ) : (
                '—'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl glass-subtle">
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">Buyer Commitments</p>
            <p className="font-mono-num text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mt-1">
              {previewForecast.buyerCommitments !== null ? (
                <AnimatedNumber value={previewForecast.buyerCommitments} durationMs={260} />
              ) : (
                '—'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl glass-subtle">
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">Projected Shortfall</p>
            <p className="font-mono-num text-xl font-semibold text-[#B45309] dark:text-[#FBBF24] mt-1">
              {previewForecast.projectedShortfall !== null ? (
                <AnimatedNumber value={previewForecast.projectedShortfall} durationMs={260} />
              ) : (
                '—'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-xl glass-subtle">
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">Contract Value at Risk</p>
            <p className="font-mono-num text-xl font-semibold text-[#B91C1C] dark:text-[#FCA5A5] mt-1">
              {previewForecast.contractValueAtRisk !== null ? (
                <AnimatedNumber value={previewForecast.contractValueAtRisk} prefix="$" durationMs={260} />
              ) : (
                '—'
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToDocuments}
          className="px-4 py-2.5 text-sm font-medium text-[#4B5563] dark:text-[#A7C4B5] glass-subtle rounded-lg hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer"
        >
          Back to documents
        </button>

        <motion.button
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Confirm & view forecast</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </form>
  );
}

