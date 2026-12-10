import { ArrowRight, ArrowUpRight, Sprout } from 'lucide-react';
import { motion } from 'motion/react';
import {
  calculatePortfolioMetrics,
  formatCredits,
  formatCurrencyUSD,
} from '../lib/financialEngine.ts';
import type { CarbonProject } from '../types/carbonflow.ts';
import { AnimatedNumber } from './AnimatedNumber.tsx';

interface OverviewDashboardProps {
  projects: CarbonProject[];
  loading: boolean;
  onNewProject: () => void;
  onSelectProject: (projectId: string) => void;
}

function formatStatusText(status: CarbonProject['status']): {
  label: string;
  colorClass: string;
  dotClass: string;
} {
  switch (status) {
    case 'forecast_ready':
      return {
        label: 'Confirmed',
        colorClass: 'text-[#166534] dark:text-[#4ADE80]',
        dotClass: 'bg-[#166534] dark:bg-[#4ADE80]',
      };
    case 'pending_review':
      return {
        label: 'Ready for review',
        colorClass: 'text-[#B45309] dark:text-[#FBBF24]',
        dotClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
      };
    case 'documents_uploaded':
      return {
        label: 'Awaiting analysis',
        colorClass: 'text-[#374151] dark:text-[#D1FAE5]',
        dotClass: 'bg-[#6B7280] dark:bg-[#8FB8A2]',
      };
    case 'analysis_failed':
      return {
        label: 'Analysis failed',
        colorClass: 'text-[#B91C1C] dark:text-[#FCA5A5]',
        dotClass: 'bg-[#DC2626] dark:bg-[#F87171]',
      };
    default:
      return {
        label: 'Draft',
        colorClass: 'text-[#6B7280] dark:text-[#8FB8A2]',
        dotClass: 'bg-[#D1D5DB] dark:bg-[#234F37]',
      };
  }
}

export function OverviewDashboard({
  projects,
  loading,
  onNewProject,
  onSelectProject,
}: OverviewDashboardProps) {
  const portfolio = calculatePortfolioMetrics(projects);
  const analysedProjects = projects.filter(
    (p) => p.status === 'forecast_ready' && p.confirmedForecast,
  );

  if (loading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-8 w-44 bg-[#E5E7EB]/80 dark:bg-[#143624]/80 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-32 glass-surface rounded-2xl p-6" />
          ))}
        </div>
        <div className="h-64 glass-surface rounded-2xl" />
      </div>
    );
  }

  const hasConfirmed = portfolio.analysedProjectCount > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7"
    >
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
            Dashboard
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
            {portfolio.lastUpdatedAt
              ? `Updated ${new Date(portfolio.lastUpdatedAt).toLocaleString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}`
              : 'Delivery position and contractual revenue exposure'}
          </p>
        </div>
      </div>

      {/* Empty State when no projects exist */}
      {projects.length === 0 ? (
        <div className="glass-surface rounded-2xl p-10 sm:p-14 text-center max-w-2xl mx-auto mt-4">
          <div className="w-12 h-12 rounded-xl bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80] flex items-center justify-center mx-auto mb-5">
            <Sprout className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
            Start your first project
          </h2>
          <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] max-w-md mx-auto mb-7 leading-relaxed">
            Create a project and upload monitoring records, spreadsheets, and buyer contracts to forecast delivery exposure.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors cursor-pointer"
            >
              <span>Create project</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      ) : (
        <>
          {/* FOUR PRIMARY BUSINESS METRICS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <motion.div
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18 }}
              className="glass-surface rounded-2xl p-5 sm:p-6"
            >
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Forecast Credits</p>
              <p className="font-mono-num text-3xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
                {hasConfirmed && portfolio.totalForecastCredits !== null ? (
                  <AnimatedNumber value={portfolio.totalForecastCredits} />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
                {hasConfirmed ? 'Credits deliverable' : 'Confirm a forecast'}
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18 }}
              className="glass-surface rounded-2xl p-5 sm:p-6"
            >
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Buyer Commitments</p>
              <p className="font-mono-num text-3xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
                {hasConfirmed && portfolio.totalBuyerCommitments !== null ? (
                  <AnimatedNumber value={portfolio.totalBuyerCommitments} />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
                {hasConfirmed ? 'Credits contracted' : 'Pending agreements'}
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18 }}
              className="glass-surface rounded-2xl p-5 sm:p-6"
            >
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Projected Shortfall</p>
              <p
                className={`font-mono-num text-3xl font-semibold tracking-tight ${
                  portfolio.totalProjectedShortfall && portfolio.totalProjectedShortfall > 0
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#111827] dark:text-[#ECFDF5]'
                }`}
              >
                {hasConfirmed && portfolio.totalProjectedShortfall !== null ? (
                  <AnimatedNumber value={portfolio.totalProjectedShortfall} />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
                {hasConfirmed
                  ? portfolio.totalProjectedShortfall === 0
                    ? 'No delivery deficit'
                    : 'Credits below commitment'
                  : 'Calculated per project'}
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18 }}
              className="glass-surface rounded-2xl p-5 sm:p-6"
            >
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] mb-2.5">Contract Value at Risk</p>
              <p
                className={`font-mono-num text-3xl font-semibold tracking-tight ${
                  portfolio.totalContractValueAtRisk && portfolio.totalContractValueAtRisk > 0
                    ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                    : 'text-[#111827] dark:text-[#ECFDF5]'
                }`}
              >
                {hasConfirmed && portfolio.totalContractValueAtRisk !== null ? (
                  <AnimatedNumber value={portfolio.totalContractValueAtRisk} prefix="$" />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-2">
                {hasConfirmed ? 'USD contractual exposure' : 'Requires pricing'}
              </p>
            </motion.div>
          </div>

          {/* Forecast vs Buyer Commitments Bar Comparison */}
          {analysedProjects.length > 0 && (
            <section className="glass-surface rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    Forecast delivery vs. buyer commitments
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                    Surpluses on one project never offset deficits on another.
                  </p>
                </div>
                <div className="flex items-center gap-5 text-xs text-[#4B5563] dark:text-[#A7C4B5]">
                  <span className="inline-flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#166534] dark:bg-[#4ADE80]" />
                    Forecast Credits
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#9CA3AF] dark:bg-[#234F37]" />
                    Buyer Commitments
                  </span>
                </div>
              </div>

              <div className="space-y-4">
                {analysedProjects.map((project, idx) => {
                  const f = project.confirmedForecast!;
                  const maxVal = Math.max(f.forecastCredits ?? 0, f.buyerCommitments ?? 0, 1);
                  const forecastPct = Math.round(((f.forecastCredits ?? 0) / maxVal) * 100);
                  const committedPct = Math.round(((f.buyerCommitments ?? 0) / maxVal) * 100);

                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => onSelectProject(project.id)}
                      className="w-full text-left group cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#111827] dark:text-[#ECFDF5] group-hover:text-[#166534] dark:group-hover:text-[#4ADE80] transition-colors inline-flex items-center gap-1">
                          <span>{project.name}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#166534] dark:text-[#4ADE80]" />
                        </span>
                        <span className="font-mono-num text-[#4B5563] dark:text-[#A7C4B5]">
                          {formatCredits(f.forecastCredits)} / {formatCredits(f.buyerCommitments)} credits
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-2 w-full bg-[#F3F4F6] dark:bg-[#06160E] rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${forecastPct}%` }}
                            transition={{ duration: 0.5, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                            className="h-full bg-[#166534] dark:bg-[#4ADE80] rounded-full"
                          />
                        </div>
                        <div className="h-2 w-full bg-[#F3F4F6] dark:bg-[#06160E] rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${committedPct}%` }}
                            transition={{ duration: 0.5, delay: idx * 0.05 + 0.05, ease: [0.16, 1, 0.3, 1] }}
                            className="h-full bg-[#9CA3AF] dark:bg-[#234F37] rounded-full"
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Project-Wise Forecast Table */}
          <section className="glass-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  Project-wise forecast
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                  {portfolio.analysedProjectCount} analysed · {portfolio.pendingProjectCount} awaiting confirmation
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 bg-[#FAFBF9]/60 dark:bg-[#06160E]/50 text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">
                    <th className="py-3 px-6">Project</th>
                    <th className="py-3 px-4 text-right">Forecast Credits</th>
                    <th className="py-3 px-4 text-right">Buyer Commitments</th>
                    <th className="py-3 px-4 text-right">Projected Shortfall</th>
                    <th className="py-3 px-4 text-right">Contract Value at Risk</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6DF]/60 dark:divide-[#1E4D34]/50 text-sm">
                  {projects.map((project) => {
                    const isAnalysed =
                      project.status === 'forecast_ready' && Boolean(project.confirmedForecast);
                    const f = project.confirmedForecast;
                    const statusInfo = formatStatusText(project.status);

                    return (
                      <tr
                        key={project.id}
                        onClick={() => onSelectProject(project.id)}
                        className="group hover:bg-white/60 dark:hover:bg-[#143624]/40 transition-colors cursor-pointer"
                      >
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-1.5 font-medium text-[#111827] dark:text-[#ECFDF5] group-hover:text-[#166534] dark:group-hover:text-[#4ADE80] transition-colors">
                            <span>{project.name}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#9CA3AF] opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                          {(project.projectType || project.location) && (
                            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                              {[project.projectType, project.location].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="py-4 px-4 text-right font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                          {isAnalysed ? formatCredits(f?.forecastCredits) : '—'}
                        </td>
                        <td className="py-4 px-4 text-right font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                          {isAnalysed ? formatCredits(f?.buyerCommitments) : '—'}
                        </td>
                        <td
                          className={`py-4 px-4 text-right font-mono-num ${
                            isAnalysed && f?.projectedShortfall && f.projectedShortfall > 0
                              ? 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                              : 'text-[#111827] dark:text-[#ECFDF5]'
                          }`}
                        >
                          {isAnalysed ? formatCredits(f?.projectedShortfall) : '—'}
                        </td>
                        <td
                          className={`py-4 px-4 text-right font-mono-num ${
                            isAnalysed && f?.contractValueAtRisk && f.contractValueAtRisk > 0
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5] font-medium'
                              : 'text-[#111827] dark:text-[#ECFDF5]'
                          }`}
                        >
                          {isAnalysed ? formatCurrencyUSD(f?.contractValueAtRisk) : '—'}
                        </td>
                        <td className="py-4 px-6 text-right">
                          <span className={`inline-flex items-center justify-end gap-1.5 text-xs font-medium ${statusInfo.colorClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
                            <span>{statusInfo.label}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </motion.div>
  );
}

