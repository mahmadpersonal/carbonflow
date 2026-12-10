import { buildConfirmedForecast } from './financialEngine.ts';
import type {
  CarbonProject,
  DocumentCategoryKey,
  ExtractedDraft,
  ProjectIssue,
  UploadedDocumentRecord,
} from '../types/carbonflow.ts';

function docRecord(
  category: DocumentCategoryKey,
  fileName: string,
  fileSize: number,
  mimeType: string,
  uploadedAt: string,
  extractedSummary: string,
): UploadedDocumentRecord {
  return {
    category,
    fileName,
    fileSize,
    mimeType,
    uploadedAt,
    status: 'provided',
    extractedSummary,
  };
}

export function buildHistoricalProjects(ownerId: string): Omit<CarbonProject, 'createdAt' | 'updatedAt'>[] {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  // 1. Guizhou Biogas Methane Capture — active project with Q4 digester calibration shortfall
  const guizhouIssues: ProjectIssue[] = [
    {
      id: 'guizhou-digester-calibration',
      title: 'Q4 anaerobic digester flow calibration shortfall',
      explanation:
        'Verified gas destruction records support 74,200 deliverable credits compared to 92,000 contracted under the Mercuria forward schedule.',
      impact: 'Exposes $409,400 in forward contractual revenue across a 17,800 tCO2e delivery gap.',
      recommendedAction:
        'Submit re-calibrated flare telemetry logs to Gold Standard VVB or allocate reserve pool credits prior to June settlement.',
      sourceDocument: 'Methane_Flare_Telemetry_2025.xlsx',
      severity: 'high',
    },
    {
      id: 'guizhou-issuance-clearance',
      title: 'Registry issuance clearance pending for 22,800 credits',
      explanation: '51,400 credits are currently issued in the Gold Standard registry against 74,200 forecast credits.',
      impact: 'Remaining 22,800 forecast credits require batch verification sign-off before Jun 30, 2026.',
      recommendedAction: 'Confirm final desk review milestone with assigned Gold Standard auditor.',
      sourceDocument: 'GoldStandard_Registry_Statement.pdf',
      severity: 'medium',
    },
  ];

  const guizhouDraft: ExtractedDraft = {
    forecastCredits: 74200,
    committedCredits: 92000,
    contractPricePerCredit: 23,
    deliveryDate: 'Jun 30, 2026',
    estimatedProjectCosts: 985000,
    originallyExpectedCredits: 94000,
    issuedCredits: 51400,
    buyerName: 'Mercuria Energy Trading',
    extractionEngine: 'deterministic',
    uncertaintyNotes: [],
    sourceReferences: {
      forecastCredits: 'Methane_Flare_Telemetry_2025.xlsx',
      committedCredits: 'Mercuria_Forward_ERPA_2025.pdf',
      contractPricePerCredit: 'Mercuria_Forward_ERPA_2025.pdf',
      deliveryDate: 'Mercuria_Forward_ERPA_2025.pdf',
      estimatedProjectCosts: 'Biogas_Offtake_Pricing_2025.xlsx',
      buyerName: 'Mercuria_Forward_ERPA_2025.pdf',
    },
    issues: guizhouIssues,
    analyzedAt: daysAgo(12),
  };

  // 2. Rimbo Valley REDD+ Forestry — fully covered flagship forestry project
  const rimboIssues: ProjectIssue[] = [
    {
      id: 'rimbo-batch-settlement',
      title: 'Final 36,500 credits queued in Verra Q1 issuance batch',
      explanation: '112,000 credits are already issued and held in escrow; field plots confirm 148,500 total deliverable volume.',
      impact: 'Full 140,000 tCO2e Vitol tranche is covered with an 8,500 credit delivery buffer.',
      recommendedAction: 'Complete custody transfer confirmation upon Verra registry batch release.',
      sourceDocument: 'Verra_VCS2104_Issuance_Cert.pdf',
      severity: 'low',
    },
  ];

  const rimboDraft: ExtractedDraft = {
    forecastCredits: 148500,
    committedCredits: 140000,
    contractPricePerCredit: 19,
    deliveryDate: 'Mar 31, 2026',
    estimatedProjectCosts: 1640000,
    originallyExpectedCredits: 145000,
    issuedCredits: 112000,
    buyerName: 'Vitol Environmental Markets',
    extractionEngine: 'deterministic',
    uncertaintyNotes: [],
    sourceReferences: {
      forecastCredits: 'Kampar_Biomass_Plots_2025.xlsx',
      committedCredits: 'Vitol_ERPA_Tranche_A.pdf',
      contractPricePerCredit: 'Vitol_ERPA_Tranche_A.pdf',
      deliveryDate: 'Vitol_ERPA_Tranche_A.pdf',
      estimatedProjectCosts: 'Rimbo_Unit_Economics_2025.xlsx',
      buyerName: 'Vitol_ERPA_Tranche_A.pdf',
    },
    issues: rimboIssues,
    analyzedAt: daysAgo(28),
  };

  // 3. Cauca Mangroves Blue Carbon — coastal restoration project
  const caucaIssues: ProjectIssue[] = [
    {
      id: 'cauca-tranche-coverage',
      title: 'Buyer tranche obligations fully covered',
      explanation: 'Tidal sediment and canopy plot measurements confirm 61,800 deliverable credits against 58,000 contracted.',
      impact: 'Maintains a 3,800 tCO2e buffer margin ahead of September delivery.',
      recommendedAction: 'Monitor rainy-season plot audit upload prior to final issuance.',
      sourceDocument: 'Mangrove_Carbon_Ledger_2025.csv',
      severity: 'low',
    },
  ];

  const caucaDraft: ExtractedDraft = {
    forecastCredits: 61800,
    committedCredits: 58000,
    contractPricePerCredit: 31.5,
    deliveryDate: 'Sep 15, 2026',
    estimatedProjectCosts: 1120000,
    originallyExpectedCredits: 60000,
    issuedCredits: 48200,
    buyerName: 'Climate Impact X',
    extractionEngine: 'deterministic',
    uncertaintyNotes: [],
    sourceReferences: {
      forecastCredits: 'Mangrove_Carbon_Ledger_2025.csv',
      committedCredits: 'CIX_Spot_Offtake_Contract.pdf',
      contractPricePerCredit: 'CIX_Spot_Offtake_Contract.pdf',
      deliveryDate: 'CIX_Spot_Offtake_Contract.pdf',
      estimatedProjectCosts: 'Cauca_Revenue_Schedule_2025.xlsx',
      buyerName: 'CIX_Spot_Offtake_Contract.pdf',
    },
    issues: caucaIssues,
    analyzedAt: daysAgo(45),
  };

  return [
    {
      id: 'proj_guizhou_biogas_2025',
      ownerId,
      name: 'Guizhou Biogas Methane Capture',
      location: 'Guizhou Province, China',
      projectType: 'Methane capture',
      status: 'forecast_ready',
      documents: {
        projectReports: docRecord(
          'projectReports',
          'Guizhou_Digester_Audit_2025.pdf',
          2_418_200,
          'application/pdf',
          daysAgo(14),
          'Annual anaerobic digester verification narrative covering 14 rural agricultural sites.',
        ),
        carbonData: docRecord(
          'carbonData',
          'Methane_Flare_Telemetry_2025.xlsx',
          684_120,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          daysAgo(14),
          '74,200 tCO2e verified methane abatement across Q1–Q4 flare meters.',
        ),
        certificatesEvidence: docRecord(
          'certificatesEvidence',
          'GoldStandard_Registry_Statement.pdf',
          1_120_450,
          'application/pdf',
          daysAgo(13),
          '51,400 credits issued; 22,800 pending Gold Standard VVB batch sign-off.',
        ),
        revenuePricing: docRecord(
          'revenuePricing',
          'Biogas_Offtake_Pricing_2025.xlsx',
          318_900,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          daysAgo(13),
          'Contracted price $23.00/credit with $985,000 operating and MRV cost schedule.',
        ),
        buyerAgreements: docRecord(
          'buyerAgreements',
          'Mercuria_Forward_ERPA_2025.pdf',
          1_890_300,
          'application/pdf',
          daysAgo(13),
          'Mercuria Energy Trading 92,000 tCO2e forward delivery commitment due Jun 30, 2026.',
        ),
      },
      extractedDraft: guizhouDraft,
      confirmedForecast: {
        ...buildConfirmedForecast({
          forecastCredits: 74200,
          committedCredits: 92000,
          contractPricePerCredit: 23,
          estimatedProjectCosts: 985000,
          originallyExpectedCredits: 94000,
          issuedCredits: 51400,
          deliveryDate: 'Jun 30, 2026',
          buyerName: 'Mercuria Energy Trading',
          issues: guizhouIssues,
          uncertaintyNotes: [],
        }),
        confirmedAt: daysAgo(12),
      },
    },
    {
      id: 'proj_rimbo_valley_2025',
      ownerId,
      name: 'Rimbo Valley REDD+ Forestry',
      location: 'Kampar Peninsula, Indonesia',
      projectType: 'Forest conservation',
      status: 'forecast_ready',
      documents: {
        projectReports: docRecord(
          'projectReports',
          'Rimbo_Valley_Monitoring_2025.pdf',
          3_640_110,
          'application/pdf',
          daysAgo(30),
          'Peatland forest conservation monitoring report across 42,000 hectares.',
        ),
        carbonData: docRecord(
          'carbonData',
          'Kampar_Biomass_Plots_2025.xlsx',
          912_400,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          daysAgo(30),
          '148,500 tCO2e net emissions reductions confirmed across permanent monitoring plots.',
        ),
        certificatesEvidence: docRecord(
          'certificatesEvidence',
          'Verra_VCS2104_Issuance_Cert.pdf',
          1_405_000,
          'application/pdf',
          daysAgo(29),
          '112,000 VCS credits issued; remaining 36,500 cleared for Q1 batch minting.',
        ),
        revenuePricing: docRecord(
          'revenuePricing',
          'Rimbo_Unit_Economics_2025.xlsx',
          402_800,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          daysAgo(29),
          '$19.00/credit realized price with $1,640,000 community & patrol operating budget.',
        ),
        buyerAgreements: docRecord(
          'buyerAgreements',
          'Vitol_ERPA_Tranche_A.pdf',
          2_115_600,
          'application/pdf',
          daysAgo(29),
          'Vitol Environmental Markets 140,000 tCO2e tranche due Mar 31, 2026.',
        ),
      },
      extractedDraft: rimboDraft,
      confirmedForecast: {
        ...buildConfirmedForecast({
          forecastCredits: 148500,
          committedCredits: 140000,
          contractPricePerCredit: 19,
          estimatedProjectCosts: 1640000,
          originallyExpectedCredits: 145000,
          issuedCredits: 112000,
          deliveryDate: 'Mar 31, 2026',
          buyerName: 'Vitol Environmental Markets',
          issues: rimboIssues,
          uncertaintyNotes: [],
        }),
        confirmedAt: daysAgo(28),
      },
    },
    {
      id: 'proj_cauca_mangroves_2025',
      ownerId,
      name: 'Cauca Mangroves Blue Carbon',
      location: 'Valle del Cauca, Colombia',
      projectType: 'Reforestation',
      status: 'forecast_ready',
      documents: {
        projectReports: docRecord(
          'projectReports',
          'Cauca_Coastal_Monitoring_2025.pdf',
          2_875_000,
          'application/pdf',
          daysAgo(47),
          'Coastal mangrove restoration and blue carbon soil core survey.',
        ),
        carbonData: docRecord(
          'carbonData',
          'Mangrove_Carbon_Ledger_2025.csv',
          284_500,
          'text/csv',
          daysAgo(47),
          '61,800 tCO2e sequestered across 6,400 hectares of restored mangroves.',
        ),
        certificatesEvidence: docRecord(
          'certificatesEvidence',
          'VVB_Validation_Statement_2025.pdf',
          1_090_000,
          'application/pdf',
          daysAgo(46),
          '48,200 blue carbon credits issued; 13,600 verified for final issuance.',
        ),
        revenuePricing: docRecord(
          'revenuePricing',
          'Cauca_Revenue_Schedule_2025.xlsx',
          355_200,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          daysAgo(46),
          '$31.50/credit contracted price and $1,120,000 cumulative operating expenditure.',
        ),
        buyerAgreements: docRecord(
          'buyerAgreements',
          'CIX_Spot_Offtake_Contract.pdf',
          1_640_900,
          'application/pdf',
          daysAgo(46),
          'Climate Impact X 58,000 tCO2e offtake commitment scheduled Sep 15, 2026.',
        ),
      },
      extractedDraft: caucaDraft,
      confirmedForecast: {
        ...buildConfirmedForecast({
          forecastCredits: 61800,
          committedCredits: 58000,
          contractPricePerCredit: 31.5,
          estimatedProjectCosts: 1120000,
          originallyExpectedCredits: 60000,
          issuedCredits: 48200,
          deliveryDate: 'Sep 15, 2026',
          buyerName: 'Climate Impact X',
          issues: caucaIssues,
          uncertaintyNotes: [],
        }),
        confirmedAt: daysAgo(45),
      },
    },
  ];
}
