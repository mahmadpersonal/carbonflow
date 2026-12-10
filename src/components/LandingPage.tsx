import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedNumber } from './AnimatedNumber.tsx';
import { BrandMark } from './BrandMark.tsx';

interface LandingPageProps {
  isAuthenticated: boolean;
  onGetStarted: () => void;
  onSignIn: () => void;
}

interface PortfolioScenario {
  id: string;
  label: string;
  agreement: string;
  forecastCredits: number;
  buyerCommitments: number;
  projectedShortfall: number;
  valueAtRisk: number;
  coveragePct: number;
  hasRisk: boolean;
  findingNote: string;
}

const PORTFOLIO_SCENARIOS: PortfolioScenario[] = [
  {
    id: 'methane',
    label: 'Methane Recovery',
    agreement: 'Methane capture agreement ($20/credit)',
    forecastCredits: 4000,
    buyerCommitments: 10000,
    projectedShortfall: 6000,
    valueAtRisk: 120000,
    coveragePct: 40,
    hasRisk: true,
    findingNote: 'High priority: Missing Q3 gas flow logs cut verified supply by 6,000 tCO2e.',
  },
  {
    id: 'forestry',
    label: 'Forestry Buffer',
    agreement: 'Reforestation offtake ($28/credit)',
    forecastCredits: 18500,
    buyerCommitments: 16000,
    projectedShortfall: 0,
    valueAtRisk: 0,
    coveragePct: 100,
    hasRisk: false,
    findingNote: 'Covered: Field biomass records exceed buyer delivery by 2,500 credits.',
  },
  {
    id: 'solar',
    label: 'Solar Registry',
    agreement: 'Grid solar PPA ($16/credit)',
    forecastCredits: 11200,
    buyerCommitments: 14000,
    projectedShortfall: 2800,
    valueAtRisk: 44800,
    coveragePct: 80,
    hasRisk: true,
    findingNote: 'Medium priority: August telemetry gap reduces issuance before delivery deadline.',
  },
];

const WORKFLOW_STEPS = [
  {
    num: '01.',
    title: 'Upload project records',
    description:
      'Drop monitoring reports, carbon sheets, certificates, pricing, and buyer agreements into five fixed folders.',
    footerIcon: FileText,
    footerText: 'PDF, DOCX, XLSX, CSV, JPG, PNG',
    detailTitle: 'Isolated five-category vault',
    detailText:
      'Every project keeps reports, carbon data, certificates, pricing, and buyer contracts separated with zero cross-contamination.',
  },
  {
    num: '02.',
    title: 'Confirm extracted figures',
    description:
      'Cross-check every document, spot missing evidence early, and approve extracted volumes in plain English.',
    footerIcon: CheckCircle2,
    footerText: 'Source-referenced review',
    detailTitle: 'Verify before locking forecasts',
    detailText:
      'Inspect every figure next to its source file, adjust missing assumptions manually, and review prioritized findings.',
  },
  {
    num: '03.',
    title: 'Act on revenue exposure',
    description:
      'Track deterministic shortfalls, dollar exposure, and stress scenarios—then export PDFs or alert Slack.',
    footerIcon: ShieldAlert,
    footerText: 'Deterministic risk math',
    detailTitle: 'Executive briefings and live alerts',
    detailText:
      'Model supply shifts from -30% to +30%, download PDF/CSV reports, and route instant alerts to Slack or Make.',
  },
] as const;

export function LandingPage({ isAuthenticated, onGetStarted, onSignIn }: LandingPageProps) {
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('methane');
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);

  const scenario =
    PORTFOLIO_SCENARIOS.find((item) => item.id === selectedScenarioId) ?? PORTFOLIO_SCENARIOS[0];
  const activeStep = WORKFLOW_STEPS[activeStepIdx] ?? WORKFLOW_STEPS[0];

  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - scenario.coveragePct / 100);

  return (
    <div className="min-h-screen bg-canopy-mesh text-[#111827] dark:text-[#ECFDF5] flex flex-col transition-colors duration-200">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#F7F8F5]/75 dark:bg-[#06160E]/75 backdrop-blur-xl border-b border-[#E2E6DF]/80 dark:border-[#1E4D34]/60">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="focus-visible:outline-2 focus-visible:outline-[#166534] rounded">
            <BrandMark />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B5563] dark:text-[#A7C4B5]">
            <a
              href="#the-problem"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors whitespace-nowrap shrink-0"
            >
              The problem
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#capabilities"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Open workspace' : 'Sign in'}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={onGetStarted}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Go to dashboard' : 'Get started'}
            </motion.button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1240px] mx-auto px-6 pt-12 pb-16 lg:pt-18 lg:pb-22">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs font-medium tracking-wide text-[#166534] dark:text-[#4ADE80] mb-4">
                Carbon credit forecasting & contractual risk
              </p>
              <h1
                className="font-display font-semibold tracking-tight text-[#0B2B1C] dark:text-[#ECFDF5] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Know your carbon revenue risk before it happens.
              </h1>
              <p className="text-base sm:text-lg text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed max-w-xl mb-8">
                Turn scattered monitoring records and buyer contracts into clear delivery forecasts and dollar exposure in minutes.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <motion.button
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.985 }}
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center px-5 py-3 text-sm font-medium text-[#0B2B1C] dark:text-[#ECFDF5] glass-subtle rounded-lg hover:border-[#0B2B1C]/40 dark:hover:border-[#4ADE80]/40 transition-colors whitespace-nowrap shrink-0"
                >
                  See how it works
                </a>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <div className="group relative w-full rounded-2xl overflow-hidden border border-[#DCE2D9] dark:border-[#1E4D34]/70 bg-[#0B2B1C] min-h-[340px] lg:min-h-[430px] shadow-[0_24px_48px_-20px_rgba(11,43,28,0.28)]">
                <img
                  src="/src/assets/images/hero_carbon_landscape_1796916126598.jpg"
                  alt="Methane capture and forestry carbon project landscape"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#061A10]/90 via-[#061A10]/30 to-transparent" />

                {/* Floating Frosted Glass HUD synchronized with Scenario Switcher */}
                <div className="absolute bottom-5 left-5 right-5 rounded-xl bg-[#061A10]/70 backdrop-blur-md border border-white/15 p-4 sm:p-5 text-white shadow-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#86EFAC] tracking-wide">
                        {scenario.label} · Forecast position
                      </p>
                      <p className="font-mono-num text-xl sm:text-2xl font-semibold text-white mt-0.5">
                        <AnimatedNumber value={scenario.valueAtRisk} prefix="$" />{' '}
                        <span className="text-xs font-sans font-normal text-white/70">at risk</span>
                      </p>
                      <p className="text-xs text-white/80 mt-1 truncate">
                        {scenario.forecastCredits.toLocaleString('en-US')} forecast vs{' '}
                        {scenario.buyerCommitments.toLocaleString('en-US')} committed
                      </p>
                    </div>

                    <div className="relative w-14 h-14 shrink-0">
                      <svg viewBox="0 0 60 60" className="w-full h-full -rotate-90">
                        <circle
                          cx="30"
                          cy="30"
                          r={ringRadius}
                          fill="none"
                          stroke="rgba(255,255,255,0.16)"
                          strokeWidth="5"
                        />
                        <motion.circle
                          cx="30"
                          cy="30"
                          r={ringRadius}
                          fill="none"
                          strokeWidth="5"
                          strokeDasharray={ringCircumference}
                          animate={{ strokeDashoffset: ringOffset }}
                          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                          strokeLinecap="round"
                          stroke={scenario.hasRisk ? '#FBBF24' : '#4ADE80'}
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-mono-num text-[11px] font-semibold text-white">
                        {scenario.coveragePct}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Interactive Frosted Glass Exposure Strip directly below hero split */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="mt-10 glass-surface rounded-2xl p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E2E6DF]/70 dark:border-[#1E4D34]/60">
              <span className="text-xs font-medium text-[#4B5563] dark:text-[#A7C4B5]">
                Portfolio forecast model — {scenario.agreement}
              </span>

              <div
                className="relative inline-flex items-center p-0.5 bg-[#F3F4F6]/80 dark:bg-[#06160E]/80 border border-[#E2E6DF] dark:border-[#1E4D34] rounded-lg"
                role="tablist"
                aria-label="Portfolio forecast scenarios"
              >
                {PORTFOLIO_SCENARIOS.map((item) => {
                  const active = item.id === scenario.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedScenarioId(item.id)}
                      className={`relative px-3 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        active
                          ? 'text-[#0B2B1C] dark:text-[#ECFDF5]'
                          : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="landingScenarioTab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 bg-white dark:bg-[#166534] rounded-md shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mb-1">
                    Forecast Credits
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    <AnimatedNumber value={scenario.forecastCredits} />
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mb-1">
                    Buyer Commitments
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    <AnimatedNumber value={scenario.buyerCommitments} />
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mb-1">
                    Projected Shortfall
                  </p>
                  <p
                    className={`font-mono-num text-2xl sm:text-3xl font-semibold ${
                      scenario.hasRisk
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-[#166534] dark:text-[#4ADE80]'
                    }`}
                  >
                    <AnimatedNumber value={scenario.projectedShortfall} />
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mb-1">
                    Contract Value at Risk
                  </p>
                  <p
                    className={`font-mono-num text-2xl sm:text-3xl font-semibold ${
                      scenario.hasRisk
                        ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                        : 'text-[#166534] dark:text-[#4ADE80]'
                    }`}
                  >
                    <AnimatedNumber value={scenario.valueAtRisk} prefix="$" />
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 max-w-md space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                    <span>Delivery coverage</span>
                    <span className="font-mono-num font-semibold text-[#111827] dark:text-[#ECFDF5]">
                      <AnimatedNumber value={scenario.coveragePct} suffix="%" />
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#EEF1EC] dark:bg-[#06160E] rounded-full overflow-hidden">
                    <motion.div
                      animate={{ width: `${scenario.coveragePct}%` }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      className={`h-full rounded-full ${
                        scenario.hasRisk
                          ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                          : 'bg-[#166534] dark:bg-[#4ADE80]'
                      }`}
                    />
                  </div>
                </div>
                <AnimatePresence mode="wait">
                  <motion.p
                    key={scenario.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="text-xs text-[#4B5563] dark:text-[#A7C4B5] sm:text-right max-w-md"
                  >
                    {scenario.findingNote}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </section>

        {/* The Business Problem */}
        <section
          id="the-problem"
          className="border-t border-[#E2E6DF]/80 dark:border-[#1E4D34]/50 bg-white/65 dark:bg-[#0B2216]/65 backdrop-blur-md py-16 lg:py-20"
        >
          <div className="max-w-[1240px] mx-auto px-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="grid lg:grid-cols-12 gap-10 items-start"
            >
              <div className="lg:col-span-5">
                <p className="text-xs font-medium text-[#166534] dark:text-[#4ADE80] mb-3">
                  The business problem
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0B2B1C] dark:text-[#ECFDF5] leading-snug">
                  Shortfalls surface months after contracts are signed.
                </h2>
              </div>
              <div className="lg:col-span-7 space-y-5 text-[#4B5563] dark:text-[#A7C4B5] text-[15px] leading-relaxed">
                <p>
                  Monitoring reports, spreadsheets, verification certificates, and buyer agreements sit across disconnected folders—hiding credit deficits until issuance deadlines are already missed.
                </p>
                <div className="grid sm:grid-cols-2 gap-4 pt-1">
                  <div className="glass-subtle rounded-xl p-4">
                    <p className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                      Fragmented records
                    </p>
                    <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed">
                      Mismatches between carbon sheets and monitoring reports slip past manual checks.
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-4">
                    <p className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                      Unquantified exposure
                    </p>
                    <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed">
                      Missing evidence is rarely tied to exact credit shortfalls and dollar exposure.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* How CarbonFlow Works */}
        <section id="how-it-works" className="max-w-[1240px] mx-auto px-6 py-16 lg:py-22">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-[#166534] dark:text-[#4ADE80] mb-3">
              How CarbonFlow works
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0B2B1C] dark:text-[#ECFDF5]">
              From project documents to financial exposure in three steps.
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {WORKFLOW_STEPS.map((step, index) => {
              const Icon = step.footerIcon;
              const isSelected = activeStepIdx === index;
              return (
                <motion.button
                  key={step.num}
                  type="button"
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.28, delay: index * 0.06, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => setActiveStepIdx(index)}
                  onMouseEnter={() => setActiveStepIdx(index)}
                  className="relative text-left glass-surface rounded-2xl p-7 flex flex-col justify-between cursor-pointer"
                >
                  {isSelected && (
                    <motion.span
                      layoutId="workflowActiveRing"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-2xl border-2 border-[#166534] dark:border-[#4ADE80] pointer-events-none"
                    />
                  )}
                  <div>
                    <p className="font-mono-num text-xs font-semibold text-[#166534] dark:text-[#4ADE80] mb-3.5">
                      {step.num}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
                      {step.title}
                    </h3>
                    <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                    <Icon
                      className={`w-4 h-4 ${
                        index === 2
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#166534] dark:text-[#4ADE80]'
                      }`}
                    />
                    <span>{step.footerText}</span>
                  </div>
                </motion.button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeStep.num}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="mt-6 glass-surface rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#166534] dark:text-[#4ADE80]">
                  {activeStep.num} {activeStep.detailTitle}
                </p>
                <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] max-w-3xl">
                  {activeStep.detailText}
                </p>
              </div>
              <button
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B2B1C] dark:text-[#4ADE80] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Try this workflow</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          </AnimatePresence>
        </section>

        {/* Core Product Capabilities */}
        <section
          id="capabilities"
          className="border-t border-[#E2E6DF]/80 dark:border-[#1E4D34]/50 bg-white/65 dark:bg-[#0B2216]/65 backdrop-blur-md py-16 lg:py-22"
        >
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-medium text-[#166534] dark:text-[#4ADE80] mb-3">
                Core capabilities
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0B2B1C] dark:text-[#ECFDF5]">
                Built for commercial clarity.
              </h2>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="grid lg:grid-cols-12 gap-6"
            >
              <div className="lg:col-span-7 glass-surface rounded-2xl p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#166534] dark:text-[#4ADE80] mb-3">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Structured cross-document review</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mb-3">
                    Five permanent categories across every project
                  </h3>
                  <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed max-w-xl mb-6">
                    Reports, carbon data, certificates, pricing, and buyer contracts remain strictly isolated per project while surfacing missing evidence immediately.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 text-xs text-[#374151] dark:text-[#D1FAE5]">
                  <div className="glass-subtle rounded-xl p-3.5">
                    <p className="font-semibold text-[#111827] dark:text-[#ECFDF5] mb-0.5">
                      Independent project books
                    </p>
                    <p className="text-[#6B7280] dark:text-[#8FB8A2]">
                      Surpluses never hide another project&apos;s shortfall.
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3.5">
                    <p className="font-semibold text-[#111827] dark:text-[#ECFDF5] mb-0.5">
                      Manual pricing option
                    </p>
                    <p className="text-[#6B7280] dark:text-[#8FB8A2]">
                      Enter credits, price, and costs directly when needed.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 glass-dark-card rounded-2xl p-8 flex flex-col justify-between text-white">
                <div>
                  <p className="text-xs font-medium text-[#86EFAC] mb-3">
                    Decision-grade reporting
                  </p>
                  <h3 className="font-display text-xl font-semibold text-white mb-3">
                    Executive PDFs, CSV exports & team alerts
                  </h3>
                  <p className="text-sm text-white/85 leading-relaxed mb-6">
                    Export board-ready PDF briefings and Excel CSV sheets with deterministic credit math, findings, and Slack or Make alerts.
                  </p>
                </div>
                <div className="pt-4 border-t border-white/15 flex items-center justify-between text-xs text-white/80">
                  <span>PDF & CSV exports</span>
                  <span>Slack & Make.com ready</span>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Final Call to Action */}
        <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.35 }}
            className="glass-dark-card rounded-2xl p-8 sm:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-8 text-white"
          >
            <div className="max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mb-3">
                See your delivery position clearly before issuance.
              </h2>
              <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                Set up your first project in seconds and calculate contractual credit exposure from your own records.
              </p>
            </div>
            <div className="shrink-0">
              <motion.button
                whileHover={{ y: -1.5 }}
                whileTap={{ scale: 0.985 }}
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#0B2B1C] bg-[#4ADE80] rounded-lg hover:bg-[#34D399] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Get started</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </div>
          </motion.div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E6DF]/80 dark:border-[#1E4D34]/50 bg-white/70 dark:bg-[#0B2216]/70 backdrop-blur-md py-10">
        <div className="max-w-[1240px] mx-auto px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <BrandMark />
            <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
              CarbonFlow is a forecasting and decision-support platform. It does not issue carbon credits, officially certify projects, or guarantee revenue.
            </p>
          </div>
          <div className="flex items-center gap-6 text-xs text-[#4B5563] dark:text-[#A7C4B5]">
            <a
              href="#the-problem"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] whitespace-nowrap"
            >
              The problem
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] whitespace-nowrap"
            >
              How it works
            </a>
            <a
              href="#capabilities"
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] whitespace-nowrap"
            >
              Capabilities
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] whitespace-nowrap cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

