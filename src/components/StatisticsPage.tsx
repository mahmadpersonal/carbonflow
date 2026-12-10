import { useState } from 'react';
import { ArrowUpRight, BarChart3, Download, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { downloadPortfolioCsv } from '../lib/csvExport.ts';
import {
  calculatePortfolioMetrics,
  formatCredits,
  formatCurrencyUSD,
} from '../lib/financialEngine.ts';
import type { CarbonProject } from '../types/carbonflow.ts';
import { AnimatedNumber } from './AnimatedNumber.tsx';

interface StatisticsPageProps {
  projects: CarbonProject[];
  loading: boolean;
  onSelectProject: (projectId: string) => void;
  onNewProject: () => void;
}

function getSeverityBadgeStyle(severity: string): { label: string; badgeClass: string } {
  if (severity === 'high') {
    return {
      label: 'High priority',
      badgeClass:
        'border border-[#EF4444] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#F87171] dark:bg-[#3F1515]/80 dark:text-[#FCA5A5]',
    };
  }
  if (severity === 'medium') {
    return {
      label: 'Medium priority',
      badgeClass:
        'border border-[#F59E0B] bg-[#FFFBEB] text-[#B45309] dark:border-[#FBBF24] dark:bg-[#332209]/80 dark:text-[#FDE68A]',
    };
  }
  return {
    label: 'Advisory',
    badgeClass:
      'border border-[#D1D5DB] bg-[#F9FAFB] text-[#4B5563] dark:border-[#234F37] dark:bg-[#081A11] dark:text-[#A7C4B5]',
  };
}

export function StatisticsPage({
  projects,
  loading,
  onSelectProject,
  onNewProject,
}: StatisticsPageProps) {
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [stressDeltaPct, setStressDeltaPct] = useState<number>(0);
  const portfolio = calculatePortfolioMetrics(projects);
  const analysed = projects.filter((p) => p.status === 'forecast_ready' && p.confirmedForecast);

  const coveragePct =
    portfolio.totalBuyerCommitments &&
    portfolio.totalBuyerCommitments > 0 &&
    portfolio.totalForecastCredits !== null
      ? Math.min(100, Math.round((portfolio.totalForecastCredits / portfolio.totalBuyerCommitments) * 100))
      : null;

  let totalExpected = 0;
  let hasExpected = false;
  let totalIssued = 0;
  let hasIssued = false;
  let totalContractedValue = 0;
  let totalPricedCommitments = 0;

  const exposureByType = new Map<
    string,
    { type: string; count: number; forecast: number; commitments: number; risk: number }
  >();

  const issueBreakdown: Array<{
    projectId: string;
    projectName: string;
    title: string;
    severity: string;
    action: string;
  }> = [];

  for (const project of analysed) {
    const f = project.confirmedForecast!;
    if (f.originallyExpectedCredits !== null) {
      hasExpected = true;
      totalExpected += f.originallyExpectedCredits;
    }
    if (f.issuedCredits !== null) {
      hasIssued = true;
      totalIssued += f.issuedCredits;
    }
    if (f.buyerCommitments !== null && f.contractPricePerCredit !== null) {
      totalContractedValue += f.buyerCommitments * f.contractPricePerCredit;
      totalPricedCommitments += f.buyerCommitments;
    }

    const typeKey = project.projectType || 'Unspecified';
    const current = exposureByType.get(typeKey) ?? {
      type: typeKey,
      count: 0,
      forecast: 0,
      commitments: 0,
      risk: 0,
    };
    current.count += 1;
    current.forecast += f.forecastCredits ?? 0;
    current.commitments += f.buyerCommitments ?? 0;
    current.risk += f.contractValueAtRisk ?? 0;
    exposureByType.set(typeKey, current);

    for (const issue of f.issues) {
      issueBreakdown.push({
        projectId: project.id,
        projectName: project.name,
        title: issue.title,
        severity: issue.severity,
        action: issue.recommendedAction,
      });
    }
  }

  const weightedAvgPrice =
    totalPricedCommitments > 0 ? Math.round((totalContractedValue / totalPricedCommitments) * 100) / 100 : null;
  const atRiskSharePct =
    totalContractedValue > 0 && portfolio.totalContractValueAtRisk !== null
      ? Math.min(100, Math.round((portfolio.totalContractValueAtRisk / totalContractedValue) * 100))
      : 0;
  const protectedValue =
    totalContractedValue > 0 && portfolio.totalContractValueAtRisk !== null
      ? Math.max(0, totalContractedValue - portfolio.totalContractValueAtRisk)
      : 0;

  const typeRows = Array.from(exposureByType.values()).sort((a, b) => b.risk - a.risk);
  const sortedIssues = issueBreakdown.sort((a, b) => {
    const rank = (s: string) => (s === 'high' ? 0 : s === 'medium' ? 1 : 2);
    return rank(a.severity) - rank(b.severity);
  });

  const computeStressMetrics = (factor: number) => {
    let forecastSum = 0;
    let shortfallSum = 0;
    let riskSum = 0;

    for (const project of analysed) {
      const f = project.confirmedForecast!;
      const adjustedForecast =
        f.forecastCredits !== null ? Math.round(f.forecastCredits * factor) : null;
      if (adjustedForecast !== null) forecastSum += adjustedForecast;
      if (adjustedForecast !== null && f.buyerCommitments !== null) {
        const s = Math.max(0, f.buyerCommitments - adjustedForecast);
        shortfallSum += s;
        if (f.contractPricePerCredit !== null) {
          riskSum += s * f.contractPricePerCredit;
        }
      }
    }

    return {
      forecastSum,
      shortfallSum,
      riskSum: Math.round(riskSum),
    };
  };

  const liveStress = computeStressMetrics(1 + stressDeltaPct / 100);

  const sensitivityScenarios = [
    { label: 'Severe delay (-20% supply)', factor: 0.8 },
    { label: 'Moderate variance (-10% supply)', factor: 0.9 },
    { label: 'Confirmed baseline (0%)', factor: 1.0 },
    { label: 'Verification recovery (+10% supply)', factor: 1.1 },
    { label: 'Full operational upside (+20% supply)', factor: 1.2 },
  ].map((scenario) => ({
    ...scenario,
    ...computeStressMetrics(scenario.factor),
    isBaseline: scenario.factor === 1.0,
  }));

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-44 bg-[#E5E7EB]/80 dark:bg-[#143624]/80 rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 glass-surface rounded-2xl" />
          ))}
        </div>
        <div className="grid md:grid-cols-2 gap-5">
          <div className="h-64 glass-surface rounded-2xl" />
          <div className="h-64 glass-surface rounded-2xl" />
        </div>
      </div>
    );
  }

  const maxChartCredit = Math.max(
    1,
    ...analysed.map((p) =>
      Math.max(p.confirmedForecast?.forecastCredits ?? 0, p.confirmedForecast?.buyerCommitments ?? 0),
    ),
  );

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const riskArc = (atRiskSharePct / 100) * circumference;
  const protectedArc = circumference - riskArc;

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
            Statistics
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
            Fulfillment models, revenue protection ratios, and interactive stress testing.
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
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </motion.button>
        )}
      </div>

      {analysed.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80] flex items-center justify-center mx-auto mb-4">
            <BarChart3 className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
            Statistics unlock after your first confirmed forecast
          </h2>
          <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] max-w-md mx-auto mb-6">
            Upload project records, run analysis, and confirm extracted values to view portfolio charts.
          </p>
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] cursor-pointer"
          >
            <span>Start a project</span>
          </button>
        </div>
      ) : (
        <>
          {/* Analytical KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">Commitment coverage</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#0B2B1C] dark:text-[#4ADE80] mt-2">
                {coveragePct !== null ? <AnimatedNumber value={coveragePct} suffix="%" /> : '—'}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                Deliverable vs contracted
              </p>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">Weighted avg. price</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5] mt-2">
                {weightedAvgPrice !== null ? (
                  <AnimatedNumber value={weightedAvgPrice} prefix="$" decimals={weightedAvgPrice % 1 === 0 ? 0 : 2} />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                Per contracted credit
              </p>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">Revenue at risk share</p>
              <p
                className={`font-mono-num text-2xl sm:text-3xl font-semibold mt-2 ${
                  atRiskSharePct > 0 ? 'text-[#B91C1C] dark:text-[#FCA5A5]' : 'text-[#166534] dark:text-[#4ADE80]'
                }`}
              >
                {totalContractedValue > 0 ? <AnimatedNumber value={atRiskSharePct} suffix="%" /> : '—'}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                Of contracted book value
              </p>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} className="glass-surface rounded-2xl p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">Open compliance items</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5] mt-2">
                <AnimatedNumber value={sortedIssues.length} />
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                Across {analysed.length} confirmed {analysed.length === 1 ? 'project' : 'projects'}
              </p>
            </motion.div>
          </div>

          {/* Model Row 1: Grouped Project Column Chart + Revenue Protection Donut */}
          <div className="grid lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 glass-surface rounded-2xl p-6 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    Supply vs. buyer commitment model
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                    Per-project delivery capacity and shortfall gaps.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#4B5563] dark:text-[#A7C4B5]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#166534] dark:bg-[#4ADE80]" />
                    Forecast
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#CBD5E1] dark:bg-[#234F37]" />
                    Committed
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 items-end pt-3 pb-2">
                {analysed.slice(0, 6).map((project, idx) => {
                  const f = project.confirmedForecast!;
                  const forecastH = Math.max(
                    6,
                    Math.round(((f.forecastCredits ?? 0) / maxChartCredit) * 140),
                  );
                  const commitH = Math.max(
                    6,
                    Math.round(((f.buyerCommitments ?? 0) / maxChartCredit) * 140),
                  );
                  const isHovered = hoveredProjectId === project.id;

                  return (
                    <button
                      key={project.id}
                      type="button"
                      onMouseEnter={() => setHoveredProjectId(project.id)}
                      onMouseLeave={() => setHoveredProjectId(null)}
                      onClick={() => onSelectProject(project.id)}
                      className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        isHovered
                          ? 'bg-white/75 dark:bg-[#143624]/60 border-[#166534]/50 dark:border-[#4ADE80]/50'
                          : 'glass-subtle'
                      }`}
                    >
                      <div className="h-[150px] flex items-end justify-center gap-3 pb-3 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60">
                        <div className="flex flex-col items-center gap-1">
                          <span className="font-mono-num text-[11px] font-medium text-[#166534] dark:text-[#4ADE80]">
                            {formatCredits(f.forecastCredits)}
                          </span>
                          <motion.div
                            initial={{ height: 0 }}
                            animate={{ height: forecastH }}
                            transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                            className="w-7 rounded-t-sm bg-[#166534] dark:bg-[#4ADE80]"
                          />
                        </div>
                        <div className="flex flex-col items-center gap-1">
                          <span className="font-mono-num text-[11px] font-medium text-[#6B7280] dark:text-[#8FB8A2]">
                            {formatCredits(f.buyerCommitments)}
                          </span>
                          <motion.div
                            initial={{ height: 0 }}
                            animate={{ height: commitH }}
                            transition={{ duration: 0.45, delay: idx * 0.06 + 0.04, ease: [0.16, 1, 0.3, 1] }}
                            className="w-7 rounded-t-sm bg-[#CBD5E1] dark:bg-[#234F37]"
                          />
                        </div>
                      </div>
                      <div className="pt-2.5">
                        <p className="text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] truncate">
                          {project.name}
                        </p>
                        <p
                          className={`text-[11px] font-mono-num mt-0.5 ${
                            f.projectedShortfall && f.projectedShortfall > 0
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#166534] dark:text-[#4ADE80]'
                          }`}
                        >
                          {f.projectedShortfall && f.projectedShortfall > 0
                            ? `${formatCredits(f.projectedShortfall)} shortfall`
                            : 'Fully covered'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Contract Value Protection Donut Chart */}
            <section className="lg:col-span-5 glass-surface rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  Contract revenue protection
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                  Share of contracted value backed by supply.
                </p>
              </div>

              <div className="my-5 flex items-center justify-center gap-6 flex-wrap sm:flex-nowrap">
                <div className="relative w-32 h-32 shrink-0">
                  <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                    <circle
                      cx="60"
                      cy="60"
                      r={radius}
                      fill="none"
                      strokeWidth="12"
                      className="stroke-[#E2E6DF] dark:stroke-[#163B27]"
                    />
                    {totalContractedValue > 0 && (
                      <>
                        <motion.circle
                          cx="60"
                          cy="60"
                          r={radius}
                          fill="none"
                          strokeWidth="12"
                          initial={{ strokeDasharray: `0 ${circumference}` }}
                          animate={{ strokeDasharray: `${protectedArc} ${circumference}` }}
                          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                          strokeLinecap="butt"
                          className="stroke-[#166534] dark:stroke-[#4ADE80]"
                        />
                        {riskArc > 0 && (
                          <motion.circle
                            cx="60"
                            cy="60"
                            r={radius}
                            fill="none"
                            strokeWidth="12"
                            initial={{ strokeDasharray: `0 ${circumference}` }}
                            animate={{
                              strokeDasharray: `${riskArc} ${circumference}`,
                              strokeDashoffset: -protectedArc,
                            }}
                            transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                            strokeLinecap="butt"
                            className="stroke-[#DC2626] dark:stroke-[#F87171]"
                          />
                        )}
                      </>
                    )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono-num text-xl font-semibold text-[#111827] dark:text-[#ECFDF5]">
                      {totalContractedValue > 0 ? (
                        <AnimatedNumber value={100 - atRiskSharePct} suffix="%" />
                      ) : (
                        '—'
                      )}
                    </span>
                    <span className="text-[10px] text-[#6B7280] dark:text-[#8FB8A2]">Covered</span>
                  </div>
                </div>

                <div className="space-y-3 flex-1 min-w-[160px] text-xs">
                  <div>
                    <div className="flex items-center gap-1.5 text-[#6B7280] dark:text-[#8FB8A2]">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#166534] dark:bg-[#4ADE80]" />
                      <span>Protected revenue</span>
                    </div>
                    <p className="font-mono-num text-base font-semibold text-[#111827] dark:text-[#ECFDF5] mt-0.5">
                      {totalContractedValue > 0 ? <AnimatedNumber value={protectedValue} prefix="$" /> : '—'}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-[#6B7280] dark:text-[#8FB8A2]">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626] dark:bg-[#F87171]" />
                      <span>Exposed value at risk</span>
                    </div>
                    <p className="font-mono-num text-base font-semibold text-[#B91C1C] dark:text-[#FCA5A5] mt-0.5">
                      {portfolio.totalContractValueAtRisk !== null ? (
                        <AnimatedNumber value={portfolio.totalContractValueAtRisk} prefix="$" />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex items-center justify-between text-xs">
                <span className="text-[#6B7280] dark:text-[#8FB8A2]">Total contracted value</span>
                <span className="font-mono-num font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  {totalContractedValue > 0 ? formatCurrencyUSD(totalContractedValue) : '—'}
                </span>
              </div>
            </section>
          </div>

          {/* Model Row 2: Credit Volume Pipeline + Exposure by Methodology */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 glass-surface rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  Credit volume pipeline
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                  Buyer obligations, expectations, deliverable supply, and issuance.
                </p>
              </div>

              <div className="space-y-4">
                {[
                  {
                    label: 'Buyer Commitments',
                    value: portfolio.totalBuyerCommitments,
                    barColor: 'bg-[#9CA3AF] dark:bg-[#3B624C]',
                  },
                  {
                    label: 'Originally Expected',
                    value: hasExpected ? totalExpected : null,
                    barColor: 'bg-[#CBD5E1] dark:bg-[#234F37]',
                  },
                  {
                    label: 'Forecast Deliverable',
                    value: portfolio.totalForecastCredits,
                    barColor: 'bg-[#166534] dark:bg-[#4ADE80]',
                  },
                  {
                    label: 'Officially Issued',
                    value: hasIssued ? totalIssued : null,
                    barColor: 'bg-[#22C55E] dark:bg-[#86EFAC]',
                  },
                ].map((row, idx) => {
                  const maxBase = Math.max(
                    portfolio.totalBuyerCommitments ?? 0,
                    portfolio.totalForecastCredits ?? 0,
                    hasExpected ? totalExpected : 0,
                    1,
                  );
                  const widthPct =
                    row.value !== null ? Math.min(100, Math.round((row.value / maxBase) * 100)) : 0;

                  return (
                    <div key={row.label}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#374151] dark:text-[#D1FAE5]">
                          {row.label}
                        </span>
                        <span className="font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                          {row.value !== null ? `${formatCredits(row.value)} credits` : 'Not specified'}
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-[#F3F4F6] dark:bg-[#06160E] rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${widthPct}%` }}
                          transition={{ duration: 0.5, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                          className={`h-full rounded-full ${row.barColor}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 glass-surface rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                  Exposure by project type
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mb-4">
                  Contract value at risk by carbon methodology.
                </p>

                <div className="divide-y divide-[#E2E6DF]/70 dark:divide-[#1E4D34]/60">
                  {typeRows.map((item) => (
                    <div key={item.type} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-[#111827] dark:text-[#ECFDF5]">
                          {item.type}
                        </p>
                        <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                          {item.count} {item.count === 1 ? 'project' : 'projects'} ·{' '}
                          {formatCredits(item.forecast)} / {formatCredits(item.commitments)} credits
                        </p>
                      </div>
                      <p
                        className={`font-mono-num text-sm font-semibold ${
                          item.risk > 0
                            ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                            : 'text-[#166534] dark:text-[#4ADE80]'
                        }`}
                      >
                        {formatCurrencyUSD(item.risk)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex items-center justify-between text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                <span>Confirmed projects</span>
                <span className="font-mono-num font-medium text-[#111827] dark:text-[#ECFDF5]">
                  {portfolio.analysedProjectCount}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Portfolio Supply Stress Slider + Deterministic Stress Matrix */}
          <section className="glass-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    Supply sensitivity simulator
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                    Slide supply output from -30% to +30% to model real-time portfolio risk.
                  </p>
                </div>
                {stressDeltaPct !== 0 && (
                  <button
                    type="button"
                    onClick={() => setStressDeltaPct(0)}
                    className="text-xs font-medium text-[#166534] dark:text-[#4ADE80] hover:underline cursor-pointer"
                  >
                    Reset to 0%
                  </button>
                )}
              </div>

              <div className="glass-subtle rounded-xl p-4 grid lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#374151] dark:text-[#D1FAE5]">
                      Supply variance shift
                    </span>
                    <span className="font-mono-num font-semibold text-[#0B2B1C] dark:text-[#4ADE80]">
                      {stressDeltaPct > 0 ? `+${stressDeltaPct}%` : `${stressDeltaPct}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={5}
                    value={stressDeltaPct}
                    onChange={(e) => setStressDeltaPct(Number(e.target.value))}
                    aria-label="Supply variance percentage"
                    className="w-full accent-[#166534] dark:accent-[#4ADE80] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono-num text-[#6B7280] dark:text-[#8FB8A2]">
                    <span>-30%</span>
                    <span>0%</span>
                    <span>+30%</span>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-3 gap-4 text-xs">
                  <div>
                    <p className="text-[#6B7280] dark:text-[#8FB8A2]">Adjusted supply</p>
                    <p className="font-mono-num text-lg font-semibold text-[#111827] dark:text-[#ECFDF5] mt-0.5">
                      <AnimatedNumber value={liveStress.forecastSum} durationMs={260} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B7280] dark:text-[#8FB8A2]">Simulated shortfall</p>
                    <p
                      className={`font-mono-num text-lg font-semibold mt-0.5 ${
                        liveStress.shortfallSum > 0
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#166534] dark:text-[#4ADE80]'
                      }`}
                    >
                      <AnimatedNumber value={liveStress.shortfallSum} durationMs={260} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B7280] dark:text-[#8FB8A2]">Simulated exposure</p>
                    <p
                      className={`font-mono-num text-lg font-semibold mt-0.5 ${
                        liveStress.riskSum > 0
                          ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          : 'text-[#166534] dark:text-[#4ADE80]'
                      }`}
                    >
                      <AnimatedNumber value={liveStress.riskSum} prefix="$" durationMs={260} />
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 bg-[#FAFBF9]/60 dark:bg-[#06160E]/50 text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2]">
                    <th className="py-3 px-6">Scenario</th>
                    <th className="py-3 px-4 text-right">Adjusted Forecast</th>
                    <th className="py-3 px-4 text-right">Resulting Shortfall</th>
                    <th className="py-3 px-6 text-right">Projected Exposure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6DF]/60 dark:divide-[#1E4D34]/50 text-sm">
                  {sensitivityScenarios.map((row) => (
                    <tr
                      key={row.label}
                      className={
                        row.isBaseline
                          ? 'bg-[#ECFDF5]/60 dark:bg-[#143624]/60 font-medium'
                          : 'hover:bg-white/50 dark:hover:bg-[#143624]/30 transition-colors'
                      }
                    >
                      <td className="py-3.5 px-6 text-[#111827] dark:text-[#ECFDF5]">
                        <span>{row.label}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#111827] dark:text-[#ECFDF5]">
                        {formatCredits(row.forecastSum)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono-num ${
                          row.shortfallSum > 0
                            ? 'text-[#B45309] dark:text-[#FBBF24]'
                            : 'text-[#166534] dark:text-[#4ADE80]'
                        }`}
                      >
                        {formatCredits(row.shortfallSum)}
                      </td>
                      <td
                        className={`py-3.5 px-6 text-right font-mono-num ${
                          row.riskSum > 0
                            ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                            : 'text-[#166534] dark:text-[#4ADE80]'
                        }`}
                      >
                        {formatCurrencyUSD(row.riskSum)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Open Compliance & Delivery Findings */}
          <section className="glass-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  Active compliance & delivery findings
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                  Prioritized gaps across analysed documentation.
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#4B5563] dark:text-[#8FB8A2]">
                {sortedIssues.length} {sortedIssues.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {sortedIssues.length === 0 ? (
              <div className="p-8 text-sm text-[#166534] dark:text-[#4ADE80]">
                No open compliance issues across your analysed projects.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E6DF]/60 dark:divide-[#1E4D34]/50">
                {sortedIssues.map((item, idx) => {
                  const badge = getSeverityBadgeStyle(item.severity);
                  return (
                    <button
                      key={`${item.projectId}-${idx}`}
                      type="button"
                      onClick={() => onSelectProject(item.projectId)}
                      className="w-full px-6 py-4 text-left hover:bg-white/60 dark:hover:bg-[#143624]/40 transition-colors flex items-start justify-between gap-4 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <ShieldAlert
                            className={`w-4 h-4 shrink-0 ${
                              item.severity === 'high'
                                ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                : item.severity === 'medium'
                                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                                  : 'text-[#6B7280] dark:text-[#8FB8A2]'
                            }`}
                          />
                          <span className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
                            {item.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-medium rounded ${badge.badgeClass}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-xs text-[#166534] dark:text-[#4ADE80] font-medium">
                            {item.projectName}
                          </span>
                        </div>
                        <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] pl-6">
                          Recommended action: {item.action}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[#9CA3AF] dark:text-[#8FB8A2] shrink-0 mt-0.5" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </motion.div>
  );
}

