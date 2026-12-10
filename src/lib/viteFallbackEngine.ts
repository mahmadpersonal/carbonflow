import type { LocalSessionUser } from './authSession.ts';
import { parseBrowserFile } from './browserDocumentParser.ts';
import {
  buildComplianceIssues,
  normalizeOpenAIModel,
  runDeterministicExtraction,
  type ParsedDocumentContent,
} from './deterministicAnalysis.ts';
import { buildHistoricalProjects } from './historicalProjects.ts';
import type {
  CarbonProject,
  ConfirmedForecast,
  DocumentCategoryKey,
  ExtractedDraft,
  IntegrationSettings,
  ManualRevenuePricing,
  ProjectIssue,
  ProjectStatus,
  UploadedDocumentRecord,
  UserProfile,
} from '../types/carbonflow.ts';

// Precomputed salted SHA-256 digest for initial superuser@carbonflow.com credential
const SUPERUSER_UID = 'cf_superuser_admin';
const SUPERUSER_EMAIL = 'superuser@carbonflow.com';
const SUPERUSER_DISPLAY_NAME = 'Alex Mercer';
const SUPERUSER_SALT = '0f80751f00988fb5eb9313d014358871';
const SUPERUSER_SHA256 = 'a7b4df83320ca425b67ebc31e0c9ad24748d48abbea6ee093e2e4258fd41124c';

const CREDENTIALS_STORAGE_KEY = 'cf_vite_credentials_v1';
const WORKSPACE_STORAGE_PREFIX = 'cf_vite_workspace_v1_';
const OPENAI_STORAGE_PREFIX = 'cf_vite_openai_v1_';
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const CATEGORY_EXTENSIONS: Record<DocumentCategoryKey, string[]> = {
  projectReports: ['.pdf', '.docx'],
  carbonData: ['.xlsx', '.xls', '.csv'],
  certificatesEvidence: ['.pdf', '.jpg', '.jpeg', '.png'],
  revenuePricing: ['.xlsx', '.xls', '.csv'],
  buyerAgreements: ['.pdf', '.docx'],
};

interface StoredBrowserCredential {
  uid: string;
  email: string;
  displayName: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface StoredBrowserWorkspace {
  profile: UserProfile;
  settings: IntegrationSettings;
  projects: CarbonProject[];
  parsedDocs: Record<string, Partial<Record<DocumentCategoryKey, ParsedDocumentContent>>>;
}

interface StoredBrowserOpenAI {
  apiKey: string;
  maskedKey: string;
  model: string;
  updatedAt: string;
}

export function isApiUnavailableResponse(resp: Response): boolean {
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  return resp.status === 404 || resp.status === 405 || !contentType.includes('application/json');
}

export function isViteSessionToken(token: string | null | undefined): boolean {
  return Boolean(token && token.startsWith('cfvite.'));
}

export function decodeViteSessionUid(token: string | null | undefined): string | null {
  if (!token || !token.startsWith('cfvite.')) return null;
  try {
    const encoded = token.slice('cfvite.'.length);
    const parsed = JSON.parse(atob(encoded)) as { uid?: string; exp?: number };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function createViteSessionToken(uid: string, email: string): string {
  const payload = btoa(
    JSON.stringify({
      uid,
      email,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
  );
  return `cfvite.${payload}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 12) return '••••••••';
  return `${trimmed.slice(0, 7)}••••••••••••${trimmed.slice(-4)}`;
}

function loadStoredCredentials(): StoredBrowserCredential[] {
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredBrowserCredential[]) : [];
  } catch {
    return [];
  }
}

function saveStoredCredentials(list: StoredBrowserCredential[]): void {
  window.localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(list));
}

function createInitialWorkspace(
  uid: string,
  email: string,
  displayName?: string,
): StoredBrowserWorkspace {
  const nowIso = new Date().toISOString();
  const isSuperuser = uid === SUPERUSER_UID;
  const historical = buildHistoricalProjects(uid).map((proj, index) => {
    const uniqueId = isSuperuser ? proj.id : `${uid.slice(0, 14)}_${proj.id}`;
    const createdAt = new Date(Date.now() - (45 - index * 10) * 86_400_000).toISOString();
    const updatedAt = new Date(Date.now() - (12 + index * 14) * 86_400_000).toISOString();
    return {
      ...proj,
      id: uniqueId,
      createdAt,
      updatedAt,
    };
  });

  const savedKey = viteGetStoredOpenAI(uid);

  return {
    profile: {
      uid,
      email,
      displayName: isSuperuser
        ? SUPERUSER_DISPLAY_NAME
        : displayName || email.split('@')[0] || 'CarbonFlow User',
      companyName: isSuperuser ? 'CarbonFlow Capital' : '',
      roleTitle: isSuperuser ? 'Portfolio Administrator' : 'Sustainability Lead',
      teamStatus: 'Active',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    settings: {
      uid,
      openaiConnected: Boolean(savedKey),
      openaiMaskedKey: savedKey?.maskedKey || '',
      openaiModel: savedKey?.model || 'gpt-4o-mini',
      slackConnected: false,
      slackWorkspaceName: '',
      slackChannelName: '',
      slackNotifyOnShortfall: true,
      makeWebhookUrl: '',
      makeNotifyOnAnalysis: false,
      updatedAt: nowIso,
    },
    projects: historical,
    parsedDocs: {},
  };
}

function readWorkspace(uid: string, fallbackEmail = ''): StoredBrowserWorkspace {
  const key = `${WORKSPACE_STORAGE_PREFIX}${uid}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredBrowserWorkspace;
      if (parsed && parsed.profile && parsed.settings && Array.isArray(parsed.projects)) {
        const storedOpenAI = viteGetStoredOpenAI(uid);
        if (storedOpenAI) {
          parsed.settings = {
            ...parsed.settings,
            openaiConnected: true,
            openaiMaskedKey: storedOpenAI.maskedKey,
            openaiModel: storedOpenAI.model,
          };
        }
        return parsed;
      }
    }
  } catch {
    // Re-seed corrupted local workspace cleanly
  }
  const initial = createInitialWorkspace(uid, fallbackEmail);
  writeWorkspace(uid, initial);
  return initial;
}

function writeWorkspace(uid: string, workspace: StoredBrowserWorkspace): void {
  const key = `${WORKSPACE_STORAGE_PREFIX}${uid}`;
  window.localStorage.setItem(key, JSON.stringify(workspace));
}

export async function viteLogin(
  rawEmail: string,
  password: string,
): Promise<
  | { status: 'ok'; token: string; user: LocalSessionUser }
  | { status: 'invalid_password' }
  | { status: 'not_found' }
> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) return { status: 'not_found' };

  if (email === SUPERUSER_EMAIL) {
    const digest = await sha256Hex(`${SUPERUSER_SALT}:${password}`);
    if (!constantTimeEqual(digest, SUPERUSER_SHA256)) {
      return { status: 'invalid_password' };
    }
    const ws = readWorkspace(SUPERUSER_UID, SUPERUSER_EMAIL);
    const user: LocalSessionUser = {
      uid: SUPERUSER_UID,
      email: SUPERUSER_EMAIL,
      displayName: ws.profile.displayName || SUPERUSER_DISPLAY_NAME,
      emailVerified: true,
    };
    return {
      status: 'ok',
      token: createViteSessionToken(user.uid, user.email),
      user,
    };
  }

  const creds = loadStoredCredentials();
  const match = creds.find((c) => c.email === email);
  if (!match) {
    return { status: 'not_found' };
  }

  const digest = await sha256Hex(`${match.salt}:${password}`);
  if (!constantTimeEqual(digest, match.hash)) {
    return { status: 'invalid_password' };
  }

  const ws = readWorkspace(match.uid, match.email);
  const user: LocalSessionUser = {
    uid: match.uid,
    email: match.email,
    displayName: ws.profile.displayName || match.displayName || 'CarbonFlow User',
    emailVerified: true,
  };

  return {
    status: 'ok',
    token: createViteSessionToken(user.uid, user.email),
    user,
  };
}

export async function viteRegister(params: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<
  { ok: true; token: string; user: LocalSessionUser } | { ok: false; error: string }
> {
  const email = params.email.trim().toLowerCase().slice(0, 254);
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }

  const existing = loadStoredCredentials();
  if (email === SUPERUSER_EMAIL || existing.some((c) => c.email === email)) {
    return { ok: false, error: 'An account with this email already exists. Sign in instead.' };
  }

  const uid = `cf_user_${randomHex(9)}`;
  const salt = randomHex(16);
  const hash = await sha256Hex(`${salt}:${params.password}`);
  const displayName = (params.displayName || email.split('@')[0] || 'CarbonFlow User')
    .trim()
    .slice(0, 120);
  const nowIso = new Date().toISOString();

  existing.push({
    uid,
    email,
    displayName,
    salt,
    hash,
    createdAt: nowIso,
  });
  saveStoredCredentials(existing);

  const initial = createInitialWorkspace(uid, email, displayName);
  writeWorkspace(uid, initial);

  const user: LocalSessionUser = {
    uid,
    email,
    displayName,
    emailVerified: true,
  };

  return {
    ok: true,
    token: createViteSessionToken(uid, email),
    user,
  };
}

export function viteGetBootstrap(uid: string, fallbackEmail: string) {
  const ws = readWorkspace(uid, fallbackEmail);
  return {
    profile: ws.profile,
    settings: ws.settings,
    projects: ws.projects,
  };
}

export function viteListProjects(uid: string): CarbonProject[] {
  const ws = readWorkspace(uid);
  return [...ws.projects].sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
  );
}

export function viteCreateProject(
  uid: string,
  input: { name: string; location: string; projectType: string },
): CarbonProject {
  const ws = readWorkspace(uid);
  const nowIso = new Date().toISOString();
  const project: CarbonProject = {
    id: `proj_${randomHex(10)}`,
    ownerId: uid,
    name: input.name.trim().slice(0, 160),
    location: input.location.trim().slice(0, 160),
    projectType: input.projectType.trim().slice(0, 80),
    status: 'draft',
    documents: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  ws.projects = [project, ...ws.projects];
  writeWorkspace(uid, ws);
  return project;
}

export function viteUpdateProject(
  uid: string,
  projectId: string,
  patch: {
    documents?: Partial<Record<DocumentCategoryKey, UploadedDocumentRecord>>;
    manualRevenuePricing?: ManualRevenuePricing;
    extractedDraft?: ExtractedDraft;
    confirmedForecast?: ConfirmedForecast;
    status?: ProjectStatus;
    lastError?: string;
  },
): void {
  const ws = readWorkspace(uid);
  const updatedAt = new Date().toISOString();
  ws.projects = ws.projects.map((p) => {
    if (p.id !== projectId) return p;
    return {
      ...p,
      ...patch,
      updatedAt,
    };
  });
  writeWorkspace(uid, ws);
}

export function viteDeleteProject(uid: string, projectId: string): void {
  const ws = readWorkspace(uid);
  ws.projects = ws.projects.filter((p) => p.id !== projectId);
  if (ws.parsedDocs && ws.parsedDocs[projectId]) {
    delete ws.parsedDocs[projectId];
  }
  writeWorkspace(uid, ws);
}

export function viteUpdateProfile(
  uid: string,
  updates: { displayName?: string; companyName?: string; roleTitle?: string; teamStatus?: string },
): UserProfile {
  const ws = readWorkspace(uid);
  const updatedAt = new Date().toISOString();
  ws.profile = {
    ...ws.profile,
    ...(updates.displayName !== undefined
      ? { displayName: updates.displayName.trim().slice(0, 120) }
      : {}),
    ...(updates.companyName !== undefined
      ? { companyName: updates.companyName.trim().slice(0, 160) }
      : {}),
    ...(updates.roleTitle !== undefined
      ? { roleTitle: updates.roleTitle.trim().slice(0, 80) }
      : {}),
    ...(updates.teamStatus !== undefined
      ? { teamStatus: updates.teamStatus.trim().slice(0, 60) }
      : {}),
    updatedAt,
  };
  writeWorkspace(uid, ws);
  return ws.profile;
}

export function viteUpdateSettings(
  uid: string,
  updates: Partial<IntegrationSettings>,
): IntegrationSettings {
  const ws = readWorkspace(uid);
  const updatedAt = new Date().toISOString();
  ws.settings = {
    ...ws.settings,
    ...updates,
    ...(updates.openaiModel !== undefined
      ? { openaiModel: normalizeOpenAIModel(updates.openaiModel) }
      : {}),
    uid,
    updatedAt,
  };
  writeWorkspace(uid, ws);
  return ws.settings;
}

// --- OpenAI Key Storage (Persisted per user account until removed) ---
function viteGetStoredOpenAI(uid: string): StoredBrowserOpenAI | null {
  try {
    const raw = window.localStorage.getItem(`${OPENAI_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredBrowserOpenAI;
    if (!parsed?.apiKey) return null;
    return {
      ...parsed,
      model: normalizeOpenAIModel(parsed.model),
    };
  } catch {
    return null;
  }
}

export function viteGetOpenAIStatus(uid: string): {
  connected: boolean;
  maskedKey: string;
  model: string;
  source: string;
} {
  const stored = viteGetStoredOpenAI(uid);
  const ws = readWorkspace(uid);
  if (stored) {
    return {
      connected: true,
      maskedKey: stored.maskedKey,
      model: stored.model,
      source: 'user',
    };
  }
  return {
    connected: false,
    maskedKey: '',
    model: normalizeOpenAIModel(ws.settings.openaiModel),
    source: 'none',
  };
}

async function verifyOpenAIKeyLive(apiKey: string): Promise<void> {
  const resp = await fetch('https://api.openai.com/v1/models', {
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(errBody.error?.message || `OpenAI verification failed (HTTP ${resp.status}).`);
  }
}

export async function viteConnectOpenAI(
  uid: string,
  params: { apiKey: string; model: string },
): Promise<{ connected: boolean; maskedKey: string; model: string; source: string }> {
  const apiKey = params.apiKey.trim();
  const model = normalizeOpenAIModel(params.model);
  if (!apiKey || !apiKey.startsWith('sk-')) {
    throw new Error('Enter a valid OpenAI API key starting with "sk-".');
  }

  await verifyOpenAIKeyLive(apiKey);

  const maskedKey = maskApiKey(apiKey);
  const updatedAt = new Date().toISOString();
  const stored: StoredBrowserOpenAI = {
    apiKey,
    maskedKey,
    model,
    updatedAt,
  };
  window.localStorage.setItem(`${OPENAI_STORAGE_PREFIX}${uid}`, JSON.stringify(stored));
  viteUpdateSettings(uid, {
    openaiConnected: true,
    openaiMaskedKey: maskedKey,
    openaiModel: model,
  });

  return { connected: true, maskedKey, model, source: 'user' };
}

export function viteUpdateOpenAIModel(uid: string, rawModel: string): string {
  const model = normalizeOpenAIModel(rawModel);
  const stored = viteGetStoredOpenAI(uid);
  if (stored) {
    const next: StoredBrowserOpenAI = {
      ...stored,
      model,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(`${OPENAI_STORAGE_PREFIX}${uid}`, JSON.stringify(next));
  }
  viteUpdateSettings(uid, { openaiModel: model });
  return model;
}

export async function viteTestOpenAI(uid: string): Promise<{ ok: boolean; message: string }> {
  const stored = viteGetStoredOpenAI(uid);
  if (!stored?.apiKey) {
    throw new Error('No OpenAI API key is currently connected.');
  }
  await verifyOpenAIKeyLive(stored.apiKey);
  return { ok: true, message: 'OpenAI API connection verified successfully.' };
}

export function viteDisconnectOpenAI(uid: string): void {
  window.localStorage.removeItem(`${OPENAI_STORAGE_PREFIX}${uid}`);
  viteUpdateSettings(uid, {
    openaiConnected: false,
    openaiMaskedKey: '',
  });
}

// --- Browser Document Parsing & Analysis ---
export async function viteUploadDocument(params: {
  uid: string;
  projectId: string;
  category: DocumentCategoryKey;
  file: File;
}): Promise<UploadedDocumentRecord> {
  const { uid, projectId, category, file } = params;
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  const allowed = CATEGORY_EXTENSIONS[category];
  if (!allowed || !allowed.includes(ext)) {
    throw new Error(
      `Unsupported file format "${ext || 'unknown'}". Accepted: ${allowed?.join(', ') || ''}`,
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 15 MB upload limit.');
  }

  const parsed = await parseBrowserFile({ category, file });
  const ws = readWorkspace(uid);
  if (!ws.parsedDocs) ws.parsedDocs = {};
  if (!ws.parsedDocs[projectId]) ws.parsedDocs[projectId] = {};
  ws.parsedDocs[projectId][category] = parsed;
  writeWorkspace(uid, ws);

  const summaryPreview = parsed.extractedText
    ? `${parsed.extractedText.slice(0, 120).replace(/\s+/g, ' ')}...`
    : 'Ready for analysis';

  return {
    category,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || '',
    uploadedAt: new Date().toISOString(),
    status: 'provided',
    extractedSummary: summaryPreview,
  };
}

export function viteDeleteParsedDoc(
  uid: string,
  projectId: string,
  category: DocumentCategoryKey,
): void {
  const ws = readWorkspace(uid);
  if (ws.parsedDocs?.[projectId]) {
    delete ws.parsedDocs[projectId][category];
    writeWorkspace(uid, ws);
  }
}

async function runBrowserOpenAIAnalysis(params: {
  apiKey: string;
  model: string;
  projectName: string;
  docs: ParsedDocumentContent[];
  manualRevenuePricing?: ManualRevenuePricing;
}): Promise<ExtractedDraft> {
  const { apiKey, projectName, docs, manualRevenuePricing } = params;
  const requestedModel = normalizeOpenAIModel(params.model);

  const documentSections = docs.map((d) => ({
    category: d.category,
    fileName: d.fileName,
    contentPreview: d.extractedText.slice(0, 18000),
  }));

  const userContent: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [
    {
      type: 'text',
      text: `You are an expert carbon credit compliance and contract analyst.
Analyze the following project records for "${projectName}".

STRICT RULES:
1. Extract ONLY figures explicitly supported by the documents or manual revenue/pricing entry. NEVER invent or guess numbers. If a figure is absent or ambiguous, return null.
2. Distinguish carefully between:
   - forecastCredits: currently forecast deliverable carbon credits
   - committedCredits: contractually committed buyer credits
   - originallyExpectedCredits: originally expected credits from commercial projections
   - issuedCredits: officially issued or verified credits on certificates
3. Do NOT invent issue-specific dollar amounts unless directly calculated from stated unit prices.
4. Identify compliance gaps, missing categories, verification delays, or cross-document discrepancies in "issues".

Manual Revenue & Pricing Entry:
${JSON.stringify(manualRevenuePricing ?? null)}

Uploaded Documents:
${JSON.stringify(documentSections, null, 2)}

Return strict JSON matching this exact shape:
{
  "forecastCredits": number | null,
  "committedCredits": number | null,
  "contractPricePerCredit": number | null,
  "deliveryDate": string,
  "estimatedProjectCosts": number | null,
  "originallyExpectedCredits": number | null,
  "issuedCredits": number | null,
  "buyerName": string,
  "uncertaintyNotes": string[],
  "sourceReferences": {
    "forecastCredits": string,
    "committedCredits": string,
    "contractPricePerCredit": string,
    "deliveryDate": string,
    "estimatedProjectCosts": string,
    "buyerName": string
  },
  "issues": [
    {
      "id": string,
      "title": string,
      "explanation": string,
      "impact": string,
      "recommendedAction": string,
      "sourceDocument": string,
      "severity": "high" | "medium" | "low"
    }
  ]
}`,
    },
  ];

  for (const d of docs) {
    if (d.imageDataUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: d.imageDataUrl },
      });
    }
  }

  const callChatCompletion = async (targetModel: string) => {
    return fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You extract structured carbon credit compliance and contract figures accurately in JSON without inventing missing values.',
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
      }),
    });
  };

  let resp = await callChatCompletion(requestedModel);
  if (!resp.ok && requestedModel === 'gpt-luna') {
    const errText = await resp.text();
    const lower = errText.toLowerCase();
    if (resp.status === 404 || lower.includes('model_not_found') || lower.includes('does not exist')) {
      resp = await callChatCompletion('gpt-4o');
    } else {
      throw new Error(`OpenAI analysis failed (HTTP ${resp.status}).`);
    }
  }

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(errBody.error?.message || `OpenAI analysis failed (HTTP ${resp.status}).`);
  }

  const completion = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = completion.choices?.[0]?.message?.content;
  if (!raw) {
    throw new Error('OpenAI returned an empty analysis response.');
  }

  const parsed = JSON.parse(raw) as Partial<ExtractedDraft>;
  const docsByCat: Partial<Record<DocumentCategoryKey, ParsedDocumentContent>> = {};
  for (const d of docs) docsByCat[d.category] = d;

  const toNullableNum = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, v);
    return null;
  };

  const forecastCredits = toNullableNum(parsed.forecastCredits);
  const committedCredits = toNullableNum(parsed.committedCredits);
  const contractPricePerCredit =
    toNullableNum(parsed.contractPricePerCredit) ??
    toNullableNum(manualRevenuePricing?.expectedPricePerCredit);
  const estimatedProjectCosts =
    toNullableNum(parsed.estimatedProjectCosts) ??
    toNullableNum(manualRevenuePricing?.estimatedProjectCosts);
  const originallyExpectedCredits =
    toNullableNum(parsed.originallyExpectedCredits) ??
    toNullableNum(manualRevenuePricing?.expectedCredits);
  const issuedCredits = toNullableNum(parsed.issuedCredits);

  const aiIssues: ProjectIssue[] = Array.isArray(parsed.issues)
    ? parsed.issues.slice(0, 12).map((issue, idx) => ({
        id: typeof issue.id === 'string' && issue.id ? issue.id : `issue-${idx + 1}`,
        title: String(issue.title || 'Compliance review item').slice(0, 140),
        explanation: String(issue.explanation || '').slice(0, 400),
        impact: String(issue.impact || '').slice(0, 300),
        recommendedAction: String(issue.recommendedAction || '').slice(0, 300),
        sourceDocument: typeof issue.sourceDocument === 'string' ? issue.sourceDocument : undefined,
        severity:
          issue.severity === 'high' || issue.severity === 'medium' || issue.severity === 'low'
            ? issue.severity
            : 'medium',
      }))
    : [];

  const deterministicChecks = buildComplianceIssues({
    docsByCat,
    forecastCredits,
    committedCredits,
    originallyExpectedCredits,
    issuedCredits,
    contractPricePerCredit,
    deliveryDate: typeof parsed.deliveryDate === 'string' ? parsed.deliveryDate : '',
  });

  const mergedIssues = [...aiIssues];
  for (const det of deterministicChecks) {
    if (!mergedIssues.some((m) => m.title.toLowerCase() === det.title.toLowerCase())) {
      mergedIssues.push(det);
    }
  }

  return {
    forecastCredits,
    committedCredits,
    contractPricePerCredit,
    deliveryDate: typeof parsed.deliveryDate === 'string' ? parsed.deliveryDate.slice(0, 60) : '',
    estimatedProjectCosts,
    originallyExpectedCredits,
    issuedCredits,
    buyerName: typeof parsed.buyerName === 'string' ? parsed.buyerName.slice(0, 100) : '',
    extractionEngine: 'openai',
    uncertaintyNotes: Array.isArray(parsed.uncertaintyNotes)
      ? parsed.uncertaintyNotes.map((s) => String(s).slice(0, 250))
      : [],
    sourceReferences: parsed.sourceReferences ?? {},
    issues: mergedIssues,
    analyzedAt: new Date().toISOString(),
  };
}

export async function viteRunAnalysis(params: {
  uid: string;
  projectId: string;
  projectName: string;
  manualRevenuePricing?: ManualRevenuePricing;
}): Promise<ExtractedDraft> {
  const { uid, projectId, projectName, manualRevenuePricing } = params;
  const ws = readWorkspace(uid);
  const projectDocsMap = ws.parsedDocs?.[projectId] || {};
  const docs = Object.values(projectDocsMap).filter(Boolean) as ParsedDocumentContent[];

  const hasManualPricing =
    manualRevenuePricing &&
    (manualRevenuePricing.expectedCredits !== null ||
      manualRevenuePricing.expectedPricePerCredit !== null ||
      manualRevenuePricing.estimatedProjectCosts !== null);

  if (docs.length === 0 && !hasManualPricing) {
    throw new Error(
      'Upload at least one document or enter Revenue & Pricing values before running analysis.',
    );
  }

  const storedOpenAI = viteGetStoredOpenAI(uid);
  if (!storedOpenAI?.apiKey) {
    return runDeterministicExtraction({
      docs,
      manualRevenuePricing,
      projectName,
      openaiNote: docs.some((d) => Boolean(d.imageDataUrl))
        ? 'Image-based certificates require an active OpenAI connection in Settings for automated visual reading.'
        : undefined,
    });
  }

  return runBrowserOpenAIAnalysis({
    apiKey: storedOpenAI.apiKey,
    model: storedOpenAI.model,
    projectName,
    docs,
    manualRevenuePricing,
  });
}
