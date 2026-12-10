export type DocumentCategoryKey =
  | 'projectReports'
  | 'carbonData'
  | 'certificatesEvidence'
  | 'revenuePricing'
  | 'buyerAgreements';

export type ProjectStatus =
  | 'draft'
  | 'documents_uploaded'
  | 'pending_review'
  | 'forecast_ready'
  | 'analysis_failed';

export type IssueSeverity = 'high' | 'medium' | 'low';

export interface DocumentCategoryMeta {
  key: DocumentCategoryKey;
  indexLabel: string;
  title: string;
  description: string;
  acceptedExtensions: string[];
  acceptAttr: string;
  allowsManualEntry?: boolean;
}

export interface UploadedDocumentRecord {
  category: DocumentCategoryKey;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  status: 'provided' | 'requires_attention';
  extractedSummary?: string;
}

export interface ManualRevenuePricing {
  expectedCredits: number | null;
  expectedPricePerCredit: number | null;
  estimatedProjectCosts: number | null;
}

export interface ProjectIssue {
  id: string;
  title: string;
  explanation: string;
  impact: string;
  recommendedAction: string;
  sourceDocument?: string;
  severity: IssueSeverity;
}

export interface SourceReferenceMap {
  forecastCredits?: string;
  committedCredits?: string;
  contractPricePerCredit?: string;
  deliveryDate?: string;
  estimatedProjectCosts?: string;
  buyerName?: string;
}

export interface ExtractedDraft {
  forecastCredits: number | null;
  committedCredits: number | null;
  contractPricePerCredit: number | null;
  deliveryDate: string;
  estimatedProjectCosts: number | null;
  originallyExpectedCredits: number | null;
  issuedCredits: number | null;
  buyerName: string;
  extractionEngine: 'openai' | 'deterministic';
  uncertaintyNotes: string[];
  sourceReferences: SourceReferenceMap;
  issues: ProjectIssue[];
  analyzedAt: string;
}

export interface ConfirmedForecast {
  forecastCredits: number | null;
  buyerCommitments: number | null;
  projectedShortfall: number | null;
  contractValueAtRisk: number | null;
  contractPricePerCredit: number | null;
  estimatedProjectCosts: number | null;
  originallyExpectedCredits: number | null;
  issuedCredits: number | null;
  deliveryDate: string;
  buyerName: string;
  incompleteWarning: string | null;
  issues: ProjectIssue[];
  assumptions: string[];
  confirmedAt: string;
}

export interface CarbonProject {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  projectType: string;
  status: ProjectStatus;
  documents: Partial<Record<DocumentCategoryKey, UploadedDocumentRecord>>;
  manualRevenuePricing?: ManualRevenuePricing;
  extractedDraft?: ExtractedDraft;
  confirmedForecast?: ConfirmedForecast;
  lastError?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  companyName?: string;
  roleTitle?: string;
  teamStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IntegrationSettings {
  uid: string;
  openaiConnected: boolean;
  openaiMaskedKey?: string;
  openaiModel?: string;
  slackConnected: boolean;
  slackWorkspaceName?: string;
  slackChannelName?: string;
  slackNotifyOnShortfall?: boolean;
  makeWebhookUrl?: string;
  makeNotifyOnAnalysis?: boolean;
  updatedAt?: unknown;
}

export interface PortfolioMetrics {
  totalForecastCredits: number | null;
  totalBuyerCommitments: number | null;
  totalProjectedShortfall: number | null;
  totalContractValueAtRisk: number | null;
  analysedProjectCount: number;
  pendingProjectCount: number;
  lastUpdatedAt: string | null;
}

export const DOCUMENT_CATEGORIES: DocumentCategoryMeta[] = [
  {
    key: 'projectReports',
    indexLabel: '01',
    title: 'Project Reports',
    description: 'Upload your environmental monitoring reports.',
    acceptedExtensions: ['.pdf', '.docx'],
    acceptAttr: '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  {
    key: 'carbonData',
    indexLabel: '02',
    title: 'Carbon Data',
    description: 'Upload your emission reduction and measurement records.',
    acceptedExtensions: ['.xlsx', '.xls', '.csv'],
    acceptAttr:
      '.xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    key: 'certificatesEvidence',
    indexLabel: '03',
    title: 'Certificates & Evidence',
    description: 'Upload supporting certificates and verification documents.',
    acceptedExtensions: ['.pdf', '.jpg', '.jpeg', '.png'],
    acceptAttr: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
  },
  {
    key: 'revenuePricing',
    indexLabel: '04',
    title: 'Revenue & Pricing',
    description: 'Add expected carbon credits, selling prices and project costs.',
    acceptedExtensions: ['.xlsx', '.xls', '.csv'],
    acceptAttr:
      '.xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowsManualEntry: true,
  },
  {
    key: 'buyerAgreements',
    indexLabel: '05',
    title: 'Buyer Agreements',
    description: 'Upload customer contracts and delivery commitments.',
    acceptedExtensions: ['.pdf', '.docx'],
    acceptAttr: '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
];

export const PROJECT_TYPES = [
  'Reforestation',
  'Methane capture',
  'Renewable energy',
  'Improved agricultural practices',
  'Waste management',
  'Forest conservation',
] as const;
