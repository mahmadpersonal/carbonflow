import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  MessageSquareShare,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatCredits, formatCurrencyUSD } from '../lib/financialEngine.ts';
import { downloadProjectForecastPdf } from '../lib/pdfReport.ts';
import { isApiUnavailableResponse } from '../lib/viteFallbackEngine.ts';
import type { CarbonProject } from '../types/carbonflow.ts';
import { AnimatedNumber } from './AnimatedNumber.tsx';

interface ProjectForecastViewProps {
  project: CarbonProject;
  slackConnected: boolean;
  getIdToken: () => Promise<string>;
  onOpenSettings: () => void;
  onEditDocuments: () => void;
}

export function ProjectForecastView({
  project,
  slackConnected,
  getIdToken,
  onOpenSettings,
  onEditDocuments,
}: ProjectForecastViewProps) {
  const forecast = project.confirmedForecast;
  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(
    forecast?.issues?.[0]?.id ?? null,
  );
  const [sendingSlack, setSendingSlack] = useState(false);
  const [slackFeedback, setSlackFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!forecast) {
    return (
      <div className="glass-surface rounded-2xl p-8 text-center">
        <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5]">
          Forecast data is not confirmed yet. Upload records and run analysis to view this forecast.
        </p>
      </div>
    );
  }

  const handleShareSlack = async () => {
    if (!slackConnected) {
      onOpenSettings();
      return;
    }

    setSendingSlack(true);
    setSlackFeedback(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/integrations/slack/notify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectName: project.name,
          forecastCredits: `${formatCredits(forecast.forecastCredits)} credits`,
          buyerCommitments: `${formatCredits(forecast.buyerCommitments)} credits`,
          projectedShortfall: `${formatCredits(forecast.projectedShortfall)} credits`,
          contractValueAtRisk: formatCurrencyUSD(forecast.contractValueAtRisk),
          projectUrl: window.location.origin,
        }),
      });
      if (isApiUnavailableResponse(resp)) {
        throw new Error('Slack messaging requires a backend server.');
      }
      const data = (await resp.json()) as { error?: string; channelName?: string };
      if (!resp.ok) throw new Error(data.error || 'Unable to send Slack summary.');
      setSlackFeedback({
        type: 'ok',
        text: `Forecast summary sent to ${data.channelName || 'Slack'}.`,
      });
    } catch (err) {
      setSlackFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send Slack update.',
      });
    } finally {
      setSendingSlack(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
          Confirmed{' '}
          {new Date(forecast.confirmedAt).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onEditDocuments}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] dark:text-[#D1FAE5] glass-subtle rounded-lg hover:text-[#111827] dark:hover:text-white whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Update documents</span>
          </button>

          <button
            type="button"
            onClick={handleShareSlack}
            disabled={sendingSlack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] dark:text-[#D1FAE5] glass-subtle rounded-lg hover:text-[#111827] dark:hover:text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {sendingSlack ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <MessageSquareShare className="w-3.5 h-3.5" />
            )}
            <span>{slackConnected ? 'Share to Slack' : 'Connect Slack'}</span>
          </button>

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={() => downloadProjectForecastPdf(project)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download report</span>
          </motion.button>
        </div>
      </div>

      {slackFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs ${
            slackFeedback.type === 'ok'
              ? 'bg-[#ECFDF5] dark:bg-[#143624] border-[#A7F3D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80]'
              : 'bg-[#FEF2F2] dark:bg-[#3F1515] border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5]'
          }`}
        >
          {slackFeedback.text}
        </div>
      )}

      {forecast.incompleteWarning && (
        <div className="p-4 rounded-xl bg-[#FFFBEB]/90 dark:bg-[#2A200C]/90 border border-[#FDE68A] dark:border-[#6B4F16] text-xs text-[#92400E] dark:text-[#FDE68A] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5" />
          <span>{forecast.incompleteWarning}</span>
        </div>
      )}

      {/* Four Primary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Forecast Credits</p>
          <p className="font-mono-num text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5]">
            {forecast.forecastCredits !== null ? (
              <AnimatedNumber value={forecast.forecastCredits} />
            ) : (
              '—'
            )}
          </p>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">Deliverable credits</p>
        </motion.div>

        <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Buyer Commitments</p>
          <p className="font-mono-num text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5]">
            {forecast.buyerCommitments !== null ? (
              <AnimatedNumber value={forecast.buyerCommitments} />
            ) : (
              '—'
            )}
          </p>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
            {forecast.buyerName ? `Buyer: ${forecast.buyerName}` : 'Contracted credits'}
          </p>
        </motion.div>

        <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Projected Shortfall</p>
          <p
            className={`font-mono-num text-3xl font-semibold ${
              forecast.projectedShortfall && forecast.projectedShortfall > 0
                ? 'text-[#B45309] dark:text-[#FBBF24]'
                : 'text-[#111827] dark:text-[#ECFDF5]'
            }`}
          >
            {forecast.projectedShortfall !== null ? (
              <AnimatedNumber value={forecast.projectedShortfall} />
            ) : (
              '—'
            )}
          </p>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
            {forecast.projectedShortfall === 0 ? 'Supply meets commitment' : 'Projected deficit'}
          </p>
        </motion.div>

        <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-6">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Contract Value at Risk</p>
          <p
            className={`font-mono-num text-3xl font-semibold ${
              forecast.contractValueAtRisk && forecast.contractValueAtRisk > 0
                ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                : 'text-[#111827] dark:text-[#ECFDF5]'
            }`}
          >
            {forecast.contractValueAtRisk !== null ? (
              <AnimatedNumber value={forecast.contractValueAtRisk} prefix="$" />
            ) : (
              '—'
            )}
          </p>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
            {forecast.contractPricePerCredit !== null
              ? `At $${forecast.contractPricePerCredit.toLocaleString('en-US')}/credit`
              : 'Contractual exposure'}
          </p>
        </motion.div>
      </div>

      {/* Supporting Credit & Commercial Breakdown */}
      <div className="glass-surface rounded-2xl p-6">
        <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5] mb-4">
          Supporting credit & contract details
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 text-xs">
          <div>
            <p className="text-[#6B7280] dark:text-[#8FB8A2]">Originally expected</p>
            <p className="font-mono-num text-sm font-medium text-[#111827] dark:text-[#ECFDF5] mt-1">
              {forecast.originallyExpectedCredits !== null
                ? `${formatCredits(forecast.originallyExpectedCredits)} credits`
                : 'Not specified'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#8FB8A2]">Officially issued</p>
            <p className="font-mono-num text-sm font-medium text-[#111827] dark:text-[#ECFDF5] mt-1">
              {forecast.issuedCredits !== null
                ? `${formatCredits(forecast.issuedCredits)} credits`
                : 'Not specified'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#8FB8A2]">Estimated project costs</p>
            <p className="font-mono-num text-sm font-medium text-[#111827] dark:text-[#ECFDF5] mt-1">
              {forecast.estimatedProjectCosts !== null
                ? formatCurrencyUSD(forecast.estimatedProjectCosts)
                : 'Not specified'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#8FB8A2]">Delivery date</p>
            <p className="text-sm font-medium text-[#111827] dark:text-[#ECFDF5] mt-1">
              {forecast.deliveryDate || 'Not specified'}
            </p>
          </div>
        </div>
      </div>

      {/* Findings & Recommended Corrective Actions */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
              Findings & corrective actions
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
              Issues impacting delivery and steps to reduce contractual exposure.
            </p>
          </div>
          <span className="text-xs font-mono-num text-[#6B7280] dark:text-[#8FB8A2]">
            {forecast.issues.length} {forecast.issues.length === 1 ? 'finding' : 'findings'}
          </span>
        </div>

        {forecast.issues.length === 0 ? (
          <div className="p-8 flex items-center gap-3 text-sm text-[#166534] dark:text-[#4ADE80]">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>No compliance gaps or delivery discrepancies were identified.</span>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E6DF]/60 dark:divide-[#1E4D34]/50">
            {forecast.issues.map((issue) => {
              const isOpen = expandedIssueId === issue.id;
              const severityText =
                issue.severity === 'high'
                  ? 'High priority'
                  : issue.severity === 'medium'
                    ? 'Medium priority'
                    : 'Advisory';
              const severityBadgeClass =
                issue.severity === 'high'
                  ? 'border border-[#EF4444] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#F87171] dark:bg-[#3F1515]/80 dark:text-[#FCA5A5]'
                  : issue.severity === 'medium'
                    ? 'border border-[#F59E0B] bg-[#FFFBEB] text-[#B45309] dark:border-[#FBBF24] dark:bg-[#332209]/80 dark:text-[#FDE68A]'
                    : 'border border-[#D1D5DB] bg-[#F9FAFB] text-[#4B5563] dark:border-[#234F37] dark:bg-[#081A11] dark:text-[#A7C4B5]';

              return (
                <div key={issue.id} className="px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setExpandedIssueId(isOpen ? null : issue.id)}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <ShieldAlert
                          className={`w-4 h-4 shrink-0 ${
                            issue.severity === 'high'
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                              : issue.severity === 'medium'
                                ? 'text-[#B45309] dark:text-[#FBBF24]'
                                : 'text-[#6B7280] dark:text-[#8FB8A2]'
                          }`}
                        />
                        <span className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
                          {issue.title}
                        </span>
                        <span className={`px-2 py-0.5 text-[11px] font-medium rounded ${severityBadgeClass}`}>
                          {severityText}
                        </span>
                        {issue.sourceDocument && (
                          <span className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                            Source: {issue.sourceDocument}
                          </span>
                        )}
                      </div>
                      {!isOpen && (
                        <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] mt-1.5 pl-6 line-clamp-1">
                          {issue.explanation}
                        </p>
                      )}
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#6B7280] dark:text-[#8FB8A2] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#6B7280] dark:text-[#8FB8A2] shrink-0" />
                    )}
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3.5 ml-6 p-4 rounded-xl glass-subtle space-y-2.5 text-xs text-[#374151] dark:text-[#D1FAE5]">
                          <div>
                            <span className="font-semibold text-[#111827] dark:text-[#ECFDF5]">Why it matters: </span>
                            <span>{issue.explanation}</span>
                          </div>
                          {issue.impact && (
                            <div>
                              <span className="font-semibold text-[#111827] dark:text-[#ECFDF5]">Impact on delivery: </span>
                              <span>{issue.impact}</span>
                            </div>
                          )}
                          <div className="pt-1 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60">
                            <span className="font-semibold text-[#166534] dark:text-[#4ADE80]">Recommended action: </span>
                            <span>{issue.recommendedAction}</span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

