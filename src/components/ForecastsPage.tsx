import { useState } from 'react';
import { ArrowUpRight, Download, FileBarChart2, FileSpreadsheet } from 'lucide-react';
import { motion } from 'motion/react';
import { downloadPortfolioCsv } from '../lib/csvExport.ts';
import { formatCredits, formatCurrencyUSD } from '../lib/financialEngine.ts';
import { downloadProjectForecastPdf } from '../lib/pdfReport.ts';
import type { CarbonProject } from '../types/carbonflow.ts';

interface ForecastsPageProps {
  projects: CarbonProject[];
  loading: boolean;
  onNewProject: () => void;
  onSelectProject: (projectId: string) => void;
}

type ForecastFilter = 'all' | 'at_risk' | 'on_track' | 'pending';

export function ForecastsPage({
  projects,
  loading,
  onNewProject,
  onSelectProject,
}: ForecastsPageProps) {
  const [filter, setFilter] = useState<ForecastFilter>('all');

  const filtered = projects.filter((project) => {
    const f = project.confirmedForecast;
    const isConfirmed = project.status === 'forecast_ready' && Boolean(f);
    if (filter === 'all') return true;
    if (filter === 'at_risk') {
      return isConfirmed && Boolean(f && f.projectedShortfall !== null && f.projectedShortfall > 0);
    }
    if (filter === 'on_track') {
      return isConfirmed && Boolean(f && f.projectedShortfall === 0);
    }
    return !isConfirmed;
  });

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-44 bg-[#E5E7EB]/80 dark:bg-[#143624]/80 rounded" />
        <div className="h-72 glass-surface rounded-2xl" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
            Forecasts
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
            Delivery schedules, contract pricing, and downloadable briefings.
          </p>
        </div>

        {projects.length > 0 && (
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={() => downloadPortfolioCsv(projects)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B2B1C] dark:text-[#ECFDF5] glass-subtle rounded-lg hover:border-[#166534]/50 dark:hover:border-[#4ADE80]/50 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </motion.button>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80] flex items-center justify-center mx-auto mb-4">
            <FileBarChart2 className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
            No project forecasts yet
          </h2>
          <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] max-w-md mx-auto mb-6">
            Create a project and upload monitoring records to build your first forecast.
          </p>
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] cursor-pointer"
          >
            <span>Create project</span>
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-6 border-b border-[#E2E6DF]/80 dark:border-[#1E4D34]/60 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All projects' },
                { id: 'at_risk', label: 'Shortfall detected' },
                { id: 'on_track', label: 'Sufficient supply' },
                { id: 'pending', label: 'Pending confirmation' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`relative pb-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[#0B2B1C] dark:text-[#ECFDF5]'
                      : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId="forecastTabUnderline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#0B2B1C] dark:bg-[#4ADE80]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <section className="glass-surface rounded-2xl overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#4B5563] dark:text-[#A7C4B5]">
                No forecasts match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 bg-[#FAFBF9]/60 dark:bg-[#06160E]/50 text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">
                      <th className="py-3 px-6">Project & Buyer</th>
                      <th className="py-3 px-4">Delivery Date</th>
                      <th className="py-3 px-4 text-right">Forecast</th>
                      <th className="py-3 px-4 text-right">Committed</th>
                      <th className="py-3 px-4 text-right">Price / Credit</th>
                      <th className="py-3 px-4 text-right">Shortfall</th>
                      <th className="py-3 px-4 text-right">Value at Risk</th>
                      <th className="py-3 px-6 text-right">Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6DF]/60 dark:divide-[#1E4D34]/50 text-sm">
                    {filtered.map((project) => {
                      const f = project.confirmedForecast;
                      const ready = project.status === 'forecast_ready' && Boolean(f);

                      return (
                        <tr
                          key={project.id}
                          onClick={() => onSelectProject(project.id)}
                          className="group hover:bg-white/60 dark:hover:bg-[#143624]/40 transition-colors cursor-pointer"
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-1.5 font-medium text-[#111827] dark:text-[#ECFDF5] group-hover:text-[#166534] dark:group-hover:text-[#4ADE80]">
                              <span>{project.name}</span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#9CA3AF] opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                              {ready
                                ? f?.buyerName || project.projectType || 'Confirmed forecast'
                                : 'Awaiting confirmation'}
                            </p>
                          </td>
                          <td className="py-4 px-4 text-xs text-[#4B5563] dark:text-[#A7C4B5]">
                            {ready ? f?.deliveryDate || 'Not set' : '—'}
                          </td>
                          <td className="py-4 px-4 text-right font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                            {ready ? formatCredits(f?.forecastCredits) : '—'}
                          </td>
                          <td className="py-4 px-4 text-right font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                            {ready ? formatCredits(f?.buyerCommitments) : '—'}
                          </td>
                          <td className="py-4 px-4 text-right font-mono-num text-[#4B5563] dark:text-[#A7C4B5]">
                            {ready && f?.contractPricePerCredit !== null && f?.contractPricePerCredit !== undefined
                              ? `$${f.contractPricePerCredit.toLocaleString('en-US')}`
                              : '—'}
                          </td>
                          <td
                            className={`py-4 px-4 text-right font-mono-num ${
                              ready && f?.projectedShortfall && f.projectedShortfall > 0
                                ? 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                                : 'text-[#111827] dark:text-[#ECFDF5]'
                            }`}
                          >
                            {ready ? formatCredits(f?.projectedShortfall) : '—'}
                          </td>
                          <td
                            className={`py-4 px-4 text-right font-mono-num ${
                              ready && f?.contractValueAtRisk && f.contractValueAtRisk > 0
                                ? 'text-[#B91C1C] dark:text-[#FCA5A5] font-medium'
                                : 'text-[#111827] dark:text-[#ECFDF5]'
                            }`}
                          >
                            {ready ? formatCurrencyUSD(f?.contractValueAtRisk) : '—'}
                          </td>
                          <td className="py-4 px-6 text-right">
                            {ready ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  downloadProjectForecastPdf(project);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0B2B1C] dark:text-[#ECFDF5] glass-subtle rounded-lg hover:border-[#166534]/50 dark:hover:border-[#4ADE80]/50 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                            ) : (
                              <span className="text-xs text-[#9CA3AF] dark:text-[#5B876E]">Pending</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </motion.div>
  );
}

