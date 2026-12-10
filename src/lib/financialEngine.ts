import type {
  CarbonProject,
  ConfirmedForecast,
  ExtractedDraft,
  PortfolioMetrics,
  ProjectIssue,
} from '../types/carbonflow.ts';

function sanitizeNonNegativeNumber(value: number | null | undefined): number | null {
  if (value === null || value === undefined || typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.round(value * 100) / 100);
}

/**
 * Deterministic financial forecasting engine.
 * Never fabricates missing numbers and never offsets deficits across independent projects.
 */
export function buildConfirmedForecast(params: {
  forecastCredits: number | null;
  committedCredits: number | null;
  contractPricePerCredit: number | null;
  estimatedProjectCosts: number | null;
  originallyExpectedCredits: number | null;
  issuedCredits: number | null;
  deliveryDate: string;
  buyerName: string;
  issues: ProjectIssue[];
  uncertaintyNotes?: string[];
}): ConfirmedForecast {
  const forecastCredits = sanitizeNonNegativeNumber(params.forecastCredits);
  const buyerCommitments = sanitizeNonNegativeNumber(params.committedCredits);
  const contractPricePerCredit = sanitizeNonNegativeNumber(params.contractPricePerCredit);
  const estimatedProjectCosts = sanitizeNonNegativeNumber(params.estimatedProjectCosts);
  const originallyExpectedCredits = sanitizeNonNegativeNumber(params.originallyExpectedCredits);
  const issuedCredits = sanitizeNonNegativeNumber(params.issuedCredits);

  const projectedShortfall =
    forecastCredits !== null && buyerCommitments !== null
      ? Math.max(0, buyerCommitments - forecastCredits)
      : null;

  const contractValueAtRisk =
    projectedShortfall !== null && contractPricePerCredit !== null
      ? Math.round(projectedShortfall * contractPricePerCredit * 100) / 100
      : null;

  const missingFields: string[] = [];
  if (forecastCredits === null) missingFields.push('forecast deliverable credits');
  if (buyerCommitments === null) missingFields.push('buyer commitments');
  if (projectedShortfall !== null && projectedShortfall > 0 && contractPricePerCredit === null) {
    missingFields.push('contractual selling price per credit');
  }

  const incompleteWarning =
    missingFields.length > 0
      ? `Forecast calculation is incomplete because ${missingFields.join(', ')} could not be confirmed.`
      : null;

  const assumptions: string[] = [
    'Projected Shortfall equals max(0, Buyer Commitments - Forecast Credits).',
    'Contract Value at Risk equals Projected Shortfall multiplied by the confirmed contractual price per credit.',
  ];
  if (estimatedProjectCosts !== null) {
    assumptions.push(
      `Estimated project costs ($${estimatedProjectCosts.toLocaleString('en-US')}) are tracked separately and do not reduce contractual revenue exposure.`,
    );
  }
  if (params.uncertaintyNotes && params.uncertaintyNotes.length > 0) {
    assumptions.push(...params.uncertaintyNotes);
  }

  return {
    forecastCredits,
    buyerCommitments,
    projectedShortfall,
    contractValueAtRisk,
    contractPricePerCredit,
    estimatedProjectCosts,
    originallyExpectedCredits,
    issuedCredits,
    deliveryDate: params.deliveryDate.trim(),
    buyerName: params.buyerName.trim(),
    incompleteWarning,
    issues: params.issues,
    assumptions,
    confirmedAt: new Date().toISOString(),
  };
}

export function buildForecastFromDraft(draft: ExtractedDraft): ConfirmedForecast {
  return buildConfirmedForecast({
    forecastCredits: draft.forecastCredits,
    committedCredits: draft.committedCredits,
    contractPricePerCredit: draft.contractPricePerCredit,
    estimatedProjectCosts: draft.estimatedProjectCosts,
    originallyExpectedCredits: draft.originallyExpectedCredits,
    issuedCredits: draft.issuedCredits,
    deliveryDate: draft.deliveryDate,
    buyerName: draft.buyerName,
    issues: draft.issues,
    uncertaintyNotes: draft.uncertaintyNotes,
  });
}

/**
 * Computes combined portfolio metrics across analysed projects.
 * Never nets the surplus of one project against the deficit of another.
 * Unanalysed projects are excluded from totals and counted separately.
 */
export function calculatePortfolioMetrics(projects: CarbonProject[]): PortfolioMetrics {
  const analysed = projects.filter((p) => p.status === 'forecast_ready' && p.confirmedForecast);
  const pendingCount = projects.length - analysed.length;

  if (analysed.length === 0) {
    return {
      totalForecastCredits: null,
      totalBuyerCommitments: null,
      totalProjectedShortfall: null,
      totalContractValueAtRisk: null,
      analysedProjectCount: 0,
      pendingProjectCount: pendingCount,
      lastUpdatedAt: null,
    };
  }

  let hasForecast = false;
  let hasCommitments = false;
  let hasShortfall = false;
  let hasRisk = false;

  let totalForecastCredits = 0;
  let totalBuyerCommitments = 0;
  let totalProjectedShortfall = 0;
  let totalContractValueAtRisk = 0;
  let latestIso: string | null = null;

  for (const project of analysed) {
    const f = project.confirmedForecast!;
    if (f.forecastCredits !== null) {
      hasForecast = true;
      totalForecastCredits += f.forecastCredits;
    }
    if (f.buyerCommitments !== null) {
      hasCommitments = true;
      totalBuyerCommitments += f.buyerCommitments;
    }
    if (f.projectedShortfall !== null) {
      hasShortfall = true;
      totalProjectedShortfall += f.projectedShortfall;
    }
    if (f.contractValueAtRisk !== null) {
      hasRisk = true;
      totalContractValueAtRisk += f.contractValueAtRisk;
    }
    if (f.confirmedAt && (!latestIso || f.confirmedAt > latestIso)) {
      latestIso = f.confirmedAt;
    }
  }

  return {
    totalForecastCredits: hasForecast ? Math.round(totalForecastCredits * 100) / 100 : null,
    totalBuyerCommitments: hasCommitments ? Math.round(totalBuyerCommitments * 100) / 100 : null,
    totalProjectedShortfall: hasShortfall ? Math.round(totalProjectedShortfall * 100) / 100 : null,
    totalContractValueAtRisk: hasRisk ? Math.round(totalContractValueAtRisk * 100) / 100 : null,
    analysedProjectCount: analysed.length,
    pendingProjectCount: pendingCount,
    lastUpdatedAt: latestIso,
  };
}

export function formatCredits(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Pending';
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatCurrencyUSD(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Pending';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}
