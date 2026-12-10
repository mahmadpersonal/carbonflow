import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import OpenAI from 'openai';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import type {
  CarbonProject,
  ConfirmedForecast,
  DocumentCategoryKey,
  ExtractedDraft,
  ManualRevenuePricing,
  ProjectStatus,
  UploadedDocumentRecord,
} from './src/types/carbonflow.ts';
import {
  deleteDbOpenAIKey,
  deleteDbProject,
  getDbOpenAIKey,
  getDbProjectById,
  getDbWorkspaceBootstrap,
  insertDbProject,
  listDbProjects,
  registerDbCredential,
  saveDbOpenAIKey,
  updateDbOpenAIModel,
  updateDbProfile,
  updateDbProject,
  updateDbSettings,
  verifyDbCredential,
} from './server/db.ts';
import { normalizeOpenAIModel } from './src/lib/deterministicAnalysis.ts';
import { analyzeProjectDocuments } from './server/analysisEngine.ts';
import { parseUploadedBuffer, type ParsedDocumentContent } from './server/documentParser.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSlackSession,
  getRedirectUri,
  getSlackSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSlackSession,
} from './server/oauthHelpers.ts';

dotenv.config();

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

const VALID_CATEGORIES = new Set<DocumentCategoryKey>([
  'projectReports',
  'carbonData',
  'certificatesEvidence',
  'revenuePricing',
  'buyerAgreements',
]);

const CATEGORY_EXTENSIONS: Record<DocumentCategoryKey, Set<string>> = {
  projectReports: new Set(['.pdf', '.docx']),
  carbonData: new Set(['.xlsx', '.xls', '.csv']),
  certificatesEvidence: new Set(['.pdf', '.jpg', '.jpeg', '.png']),
  revenuePricing: new Set(['.xlsx', '.xls', '.csv']),
  buyerAgreements: new Set(['.pdf', '.docx']),
};

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB per file
const UPLOAD_ROOT = path.resolve(process.cwd(), '.carbonflow_uploads');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

// Server-side in-memory caches (API keys are encrypted in SQLite via server/db.ts)
const globalStores = globalThis as typeof globalThis & {
  __cfAuthCache?: Map<string, { user: VerifiedUser; expiresAt: number }>;
  __cfParsedDocs?: Map<string, Map<DocumentCategoryKey, ParsedDocumentContent>>;
  __cfRateLimits?: Map<string, { count: number; resetAt: number }>;
  __cfSessionSecret?: string;
};

const authCache = (globalStores.__cfAuthCache ??= new Map());
const parsedDocsStore = (globalStores.__cfParsedDocs ??= new Map());
const rateLimits = (globalStores.__cfRateLimits ??= new Map());
const sessionSecret = (globalStores.__cfSessionSecret ??=
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex'));

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 12) return '••••••••';
  return `${trimmed.slice(0, 7)}••••••••••••${trimmed.slice(-4)}`;
}

function isSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(id);
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw).replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_').trim();
  return (base || 'document').slice(0, 180);
}

function sanitizeManualPricing(raw: unknown): ManualRevenuePricing | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const cleanNum = (v: unknown): number | null => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
    return Math.min(v, 1e12);
  };
  return {
    expectedCredits: cleanNum(obj['expectedCredits']),
    expectedPricePerCredit: cleanNum(obj['expectedPricePerCredit']),
    estimatedProjectCosts: cleanNum(obj['estimatedProjectCosts']),
  };
}

function getProjectUploadDir(uid: string, projectId: string): string {
  if (!isSafeId(uid) || !isSafeId(projectId)) {
    throw new Error('Invalid identifier');
  }
  const target = path.resolve(UPLOAD_ROOT, uid, projectId);
  if (!target.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return target;
}

function extractJwtExpiryMs(idToken: string): number {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3 || !parts[1]) return 60_000;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      exp?: number;
    };
    if (typeof payload.exp === 'number') {
      const remaining = payload.exp * 1000 - Date.now() - 15_000;
      return Math.max(5_000, Math.min(5 * 60_000, remaining));
    }
  } catch {
    // Fall back to short TTL if token is opaque
  }
  return 60_000;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = authCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(8000),
    },
  );

  if (!resp.ok) {
    throw new Error('Authentication token is invalid or expired.');
  }

  const data = (await resp.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const account = data.users?.[0];
  if (!account?.localId) {
    throw new Error('Authenticated user record not found.');
  }

  const user: VerifiedUser = {
    uid: account.localId,
    email: account.email || '',
    emailVerified: Boolean(account.emailVerified),
  };

  if (authCache.size > 1500) authCache.clear();
  authCache.set(tokenHash, { user, expiresAt: Date.now() + extractJwtExpiryMs(idToken) });
  return user;
}

function sendAuthError(req: Request, res: Response, status: number, message: string): void {
  const send = () => {
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  };
  // Drain incoming multipart/upload stream before responding so Chromium XHR does not abort with a network error.
  if (!req.readableEnded && req.method !== 'GET' && req.method !== 'HEAD') {
    req.resume();
    req.once('end', send);
    req.once('error', send);
    setTimeout(send, 1500);
  } else {
    send();
  }
}

function signServerSessionToken(user: VerifiedUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: user.uid,
      email: user.email,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('hex');
  return `cfsess.${payload}.${sig}`;
}

function verifyServerSessionToken(token: string): VerifiedUser | null {
  if (!token.startsWith('cfsess.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null;

  const expectedSig = crypto.createHmac('sha256', sessionSecret).update(parts[1]).digest('hex');
  const sigBuf = Buffer.from(parts[2], 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      uid?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

async function requireVerifiedAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    sendAuthError(req, res, 401, 'Authentication required. Please sign in again.');
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    sendAuthError(req, res, 401, 'Authentication token missing.');
    return;
  }

  if (token.startsWith('cfsess.')) {
    const serverUser = verifyServerSessionToken(token);
    if (!serverUser) {
      sendAuthError(req, res, 401, 'Session expired. Please sign in again.');
      return;
    }
    req.user = serverUser;
    next();
    return;
  }

  try {
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      sendAuthError(req, res, 403, 'Please verify your email address before continuing.');
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    sendAuthError(
      req,
      res,
      401,
      err instanceof Error ? err.message : 'Session expired. Please sign in again.',
    );
  }
}

function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const identity = req.user?.uid || req.ip || 'anonymous';
    const key = `${bucket}:${identity}`;
    const now = Date.now();

    if (rateLimits.size > 5000) {
      for (const [k, entry] of rateLimits.entries()) {
        if (entry.resetAt <= now) rateLimits.delete(k);
      }
    }

    const current = rateLimits.get(key);
    if (!current || current.resetAt <= now) {
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (current.count >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests in a short period. Please wait a few seconds and retry.',
      });
      return;
    }

    current.count += 1;
    next();
  };
}

function isRestrictedIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  if (
    normalized === '127.0.0.1' ||
    normalized === '0.0.0.0' ||
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  ) {
    return true;
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (
      parts[0] === 0 ||
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
    ) {
      return true;
    }
  }
  return false;
}

async function isPublicWebhookUrl(rawUrl: string): Promise<{ valid: boolean; reason?: string }> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Webhook URL must use HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal' ||
      host === '169.254.169.254'
    ) {
      return { valid: false, reason: 'Local or internal hostnames are not permitted.' };
    }

    if (net.isIP(host)) {
      if (isRestrictedIpAddress(host)) {
        return { valid: false, reason: 'Private or loopback IP addresses are not permitted.' };
      }
      return { valid: true };
    }

    const records = await dns.lookup(host, { all: true });
    if (records.length === 0 || records.some((r) => isRestrictedIpAddress(r.address))) {
      return { valid: false, reason: 'Webhook host resolves to a restricted network address.' };
    }

    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid or unreachable webhook URL.' };
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '30mb' }));
app.use(cookieParser());

const uploadLimiter = createRateLimiter('upload', 45, 60_000);
const analyzeLimiter = createRateLimiter('analyze', 20, 60_000);
const integrationLimiter = createRateLimiter('integration', 25, 60_000);
const authLimiter = createRateLimiter('auth', 20, 60_000);

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// --- 1. Health Check & Database Credential Auth ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/login', authLimiter, (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const check = verifyDbCredential(email, password);
  if (check.status === 'not_found') {
    res.status(404).json({ code: 'use_firebase', error: 'Account uses standard provider.' });
    return;
  }

  if (check.status === 'invalid_password') {
    res.status(401).json({ error: 'Incorrect email address or password.' });
    return;
  }

  const verifiedUser: VerifiedUser = {
    uid: check.user.uid,
    email: check.user.email,
    emailVerified: true,
  };
  const token = signServerSessionToken(verifiedUser);

  res.json({
    token,
    user: {
      uid: check.user.uid,
      email: check.user.email,
      displayName: check.user.displayName,
      emailVerified: true,
    },
  });
});

app.post('/api/auth/register', authLimiter, (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : '';

  const created = registerDbCredential({ email, password, displayName });
  if (created.ok === false) {
    res.status(400).json({ error: created.error });
    return;
  }

  const verifiedUser: VerifiedUser = {
    uid: created.user.uid,
    email: created.user.email,
    emailVerified: true,
  };
  const token = signServerSessionToken(verifiedUser);

  res.status(201).json({
    token,
    user: {
      uid: created.user.uid,
      email: created.user.email,
      displayName: created.user.displayName,
      emailVerified: true,
    },
  });
});

// --- 1b. Persistent SQLite Workspace API ---
app.get('/api/workspace/bootstrap', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const ws = getDbWorkspaceBootstrap(req.user!.uid, req.user!.email);
  res.json(ws);
});

app.get('/api/workspace/projects', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const projects = listDbProjects(req.user!.uid);
  res.json({ projects });
});

app.post('/api/workspace/projects', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 160) : '';
  const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 160) : '';
  const projectType = typeof req.body?.projectType === 'string' ? req.body.projectType.trim().slice(0, 80) : '';

  if (!name) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const project: CarbonProject = {
    id: `proj_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    ownerId: uid,
    name,
    location,
    projectType,
    status: 'draft',
    documents: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  insertDbProject(project);
  res.json({ project });
});

app.patch('/api/workspace/projects/:projectId', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const projectId = String(req.params['projectId'] || '');
  if (!isSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project identifier.' });
    return;
  }

  const current = getDbProjectById(projectId, uid);
  if (!current) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const updated = updateDbProject({
    ...current,
    ...(typeof body['name'] === 'string' ? { name: body['name'].trim().slice(0, 160) } : {}),
    ...(typeof body['location'] === 'string' ? { location: body['location'].trim().slice(0, 160) } : {}),
    ...(typeof body['projectType'] === 'string' ? { projectType: body['projectType'].trim().slice(0, 80) } : {}),
    ...(typeof body['status'] === 'string' ? { status: body['status'] as ProjectStatus } : {}),
    ...(typeof body['lastError'] === 'string' ? { lastError: body['lastError'].slice(0, 500) } : {}),
    ...(body['documents'] && typeof body['documents'] === 'object'
      ? { documents: body['documents'] as Partial<Record<DocumentCategoryKey, UploadedDocumentRecord>> }
      : {}),
    ...(body['manualRevenuePricing'] !== undefined
      ? { manualRevenuePricing: sanitizeManualPricing(body['manualRevenuePricing']) }
      : {}),
    ...(body['extractedDraft'] && typeof body['extractedDraft'] === 'object'
      ? { extractedDraft: body['extractedDraft'] as ExtractedDraft }
      : {}),
    ...(body['confirmedForecast'] && typeof body['confirmedForecast'] === 'object'
      ? { confirmedForecast: body['confirmedForecast'] as ConfirmedForecast }
      : {}),
  });

  res.json({ project: updated });
});

app.delete('/api/workspace/projects/:projectId', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const projectId = String(req.params['projectId'] || '');
  if (!isSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid project identifier.' });
    return;
  }

  deleteDbProject(projectId, uid);
  res.json({ ok: true });
});

app.patch('/api/workspace/profile', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const body = (req.body || {}) as Record<string, unknown>;
  const profile = updateDbProfile(uid, {
    ...(typeof body['displayName'] === 'string' ? { displayName: body['displayName'] } : {}),
    ...(typeof body['companyName'] === 'string' ? { companyName: body['companyName'] } : {}),
    ...(typeof body['roleTitle'] === 'string' ? { roleTitle: body['roleTitle'] } : {}),
    ...(typeof body['teamStatus'] === 'string' ? { teamStatus: body['teamStatus'] } : {}),
  });
  if (!profile) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }
  res.json({ profile });
});

app.patch('/api/workspace/settings', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const body = (req.body || {}) as Record<string, unknown>;
  const settings = updateDbSettings(uid, {
    ...(typeof body['openaiConnected'] === 'boolean' ? { openaiConnected: body['openaiConnected'] } : {}),
    ...(typeof body['openaiMaskedKey'] === 'string' ? { openaiMaskedKey: body['openaiMaskedKey'].slice(0, 64) } : {}),
    ...(typeof body['openaiModel'] === 'string' ? { openaiModel: normalizeOpenAIModel(body['openaiModel']) } : {}),
    ...(typeof body['slackConnected'] === 'boolean' ? { slackConnected: body['slackConnected'] } : {}),
    ...(typeof body['slackWorkspaceName'] === 'string' ? { slackWorkspaceName: body['slackWorkspaceName'].slice(0, 160) } : {}),
    ...(typeof body['slackChannelName'] === 'string' ? { slackChannelName: body['slackChannelName'].slice(0, 120) } : {}),
    ...(typeof body['slackNotifyOnShortfall'] === 'boolean' ? { slackNotifyOnShortfall: body['slackNotifyOnShortfall'] } : {}),
    ...(typeof body['makeWebhookUrl'] === 'string' ? { makeWebhookUrl: body['makeWebhookUrl'].slice(0, 500) } : {}),
    ...(typeof body['makeNotifyOnAnalysis'] === 'boolean' ? { makeNotifyOnAnalysis: body['makeNotifyOnAnalysis'] } : {}),
  });
  res.json({ settings });
});

// --- 2. Document Upload & Removal ---
async function processAndSaveUploadedDocument(params: {
  uid: string;
  projectId: string;
  category: DocumentCategoryKey;
  fileName: string;
  mimeType: string;
  fileSize: number;
  buffer: Buffer;
}) {
  const { uid, projectId, category, mimeType, fileSize, buffer } = params;
  const safeDisplayFileName = sanitizeFileName(params.fileName);

  if (!isSafeId(projectId) || !VALID_CATEGORIES.has(category)) {
    throw new Error('Invalid project or document category.');
  }

  const ext = path.extname(safeDisplayFileName).toLowerCase();
  if (!CATEGORY_EXTENSIONS[category].has(ext)) {
    throw new Error(
      `Unsupported file format "${ext || 'unknown'}". Accepted formats: ${Array.from(
        CATEGORY_EXTENSIONS[category],
      ).join(', ')}`,
    );
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 15 MB upload limit.');
  }

  const parsed = await parseUploadedBuffer({
    category,
    fileName: safeDisplayFileName,
    mimeType,
    buffer,
  });

  const storeKey = `${uid}:${projectId}`;
  const projectMap =
    parsedDocsStore.get(storeKey) ?? new Map<DocumentCategoryKey, ParsedDocumentContent>();
  projectMap.set(category, parsed);
  parsedDocsStore.set(storeKey, projectMap);

  const dir = getProjectUploadDir(uid, projectId);
  fs.mkdirSync(dir, { recursive: true });
  const safeFileName = `${category}${ext}`;
  const targetPath = path.resolve(dir, safeFileName);
  if (!targetPath.startsWith(dir + path.sep)) {
    throw new Error('Invalid file path.');
  }
  for (const existingFile of fs.readdirSync(dir)) {
    if (existingFile.startsWith(`${category}.`)) {
      fs.unlinkSync(path.join(dir, existingFile));
    }
  }
  fs.writeFileSync(targetPath, buffer);

  const summaryPreview = parsed.extractedText
    ? `${parsed.extractedText.slice(0, 120).replace(/\s+/g, ' ')}...`
    : 'Ready for analysis';

  return {
    category,
    fileName: safeDisplayFileName,
    fileSize,
    mimeType,
    uploadedAt: new Date().toISOString(),
    status: 'provided' as const,
    extractedSummary: summaryPreview,
  };
}

app.post(
  '/api/documents/upload',
  requireVerifiedAuth,
  uploadLimiter,
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'File exceeds the 15 MB upload limit.' });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const projectId = String(req.body?.projectId || '');
      const category = String(req.body?.category || '') as DocumentCategoryKey;
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: 'No file was provided.' });
        return;
      }

      const record = await processAndSaveUploadedDocument({
        uid,
        projectId,
        category,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        buffer: file.buffer,
      });

      res.json(record);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to process uploaded document.',
      });
    }
  },
);

app.post(
  '/api/documents/upload-base64',
  requireVerifiedAuth,
  uploadLimiter,
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const projectId = String(req.body?.projectId || '');
      const category = String(req.body?.category || '') as DocumentCategoryKey;
      const fileName = String(req.body?.fileName || '');
      const mimeType = String(req.body?.mimeType || '');
      const base64Data = String(req.body?.base64Data || '');

      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'Missing file content.' });
        return;
      }

      const buffer = Buffer.from(base64Data, 'base64');
      const record = await processAndSaveUploadedDocument({
        uid,
        projectId,
        category,
        fileName,
        mimeType,
        fileSize: buffer.length,
        buffer,
      });

      res.json(record);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to process uploaded document.',
      });
    }
  },
);

app.delete(
  '/api/documents/:projectId/:category',
  requireVerifiedAuth,
  (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const projectId = String(req.params['projectId'] || '');
      const category = String(req.params['category'] || '') as DocumentCategoryKey;
      if (!isSafeId(projectId) || !VALID_CATEGORIES.has(category)) {
        res.status(400).json({ error: 'Invalid project or category.' });
        return;
      }

      const storeKey = `${uid}:${projectId}`;
      parsedDocsStore.get(storeKey)?.delete(category);

      const dir = getProjectUploadDir(uid, projectId);
      if (fs.existsSync(dir)) {
        for (const f of fs.readdirSync(dir)) {
          if (f.startsWith(`${category}.`)) {
            fs.unlinkSync(path.join(dir, f));
          }
        }
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove document.' });
    }
  },
);

// --- 3. Run Analysis ---
app.post(
  '/api/analyze',
  requireVerifiedAuth,
  analyzeLimiter,
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const projectId = String(req.body?.projectId || '');
      const projectName = String(req.body?.projectName || 'Untitled Project').slice(0, 160);
      const manualRevenuePricing = sanitizeManualPricing(req.body?.manualRevenuePricing);

      if (!isSafeId(projectId)) {
        res.status(400).json({ error: 'Invalid project identifier.' });
        return;
      }

      const storeKey = `${uid}:${projectId}`;
      let docsMap = parsedDocsStore.get(storeKey);

      // Hydrate from disk if server restarted
      if (!docsMap || docsMap.size === 0) {
        const dir = getProjectUploadDir(uid, projectId);
        if (fs.existsSync(dir)) {
          const hydrated = new Map<DocumentCategoryKey, ParsedDocumentContent>();
          for (const file of fs.readdirSync(dir)) {
            const cat = file.split('.')[0] as DocumentCategoryKey;
            if (!VALID_CATEGORIES.has(cat)) continue;
            const filePath = path.resolve(dir, file);
            if (!filePath.startsWith(dir + path.sep)) continue;
            const buffer = fs.readFileSync(filePath);
            const parsed = await parseUploadedBuffer({
              category: cat,
              fileName: file,
              mimeType: '',
              buffer,
            });
            hydrated.set(cat, parsed);
          }
          docsMap = hydrated;
          parsedDocsStore.set(storeKey, hydrated);
        }
      }

      const docs: ParsedDocumentContent[] = docsMap
        ? (Array.from(docsMap.values()) as ParsedDocumentContent[])
        : [];
      const hasManualPricing =
        manualRevenuePricing &&
        (manualRevenuePricing.expectedCredits !== null ||
          manualRevenuePricing.expectedPricePerCredit !== null ||
          manualRevenuePricing.estimatedProjectCosts !== null);

      if (docs.length === 0 && !hasManualPricing) {
        res.status(400).json({
          error: 'Upload at least one document or enter Revenue & Pricing values before running analysis.',
        });
        return;
      }

      const userOpenai = getDbOpenAIKey(uid);
      const activeApiKey = userOpenai?.apiKey || process.env['OPENAI_API_KEY'] || undefined;
      const activeModel =
        userOpenai?.model ||
        normalizeOpenAIModel(getDbWorkspaceBootstrap(uid, req.user!.email).settings.openaiModel);

      const draft = await analyzeProjectDocuments({
        projectName,
        docs,
        manualRevenuePricing,
        openaiApiKey: activeApiKey,
        openaiModel: activeModel,
      });

      res.json({ draft });
    } catch (err) {
      console.error('Analysis error:', err);
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Document analysis could not be completed. Please review your files and retry.',
      });
    }
  },
);

// --- 4. OpenAI Integration Endpoints ---
app.get('/api/integrations/openai/status', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const userCfg = getDbOpenAIKey(uid);
  if (userCfg) {
    res.json({
      connected: true,
      maskedKey: userCfg.maskedKey,
      model: userCfg.model,
      source: 'user',
    });
    return;
  }

  const envKey = process.env['OPENAI_API_KEY'];
  if (envKey && envKey.trim().length > 10) {
    const ws = getDbWorkspaceBootstrap(uid, req.user!.email);
    res.json({
      connected: true,
      maskedKey: maskApiKey(envKey),
      model: normalizeOpenAIModel(ws.settings.openaiModel),
      source: 'environment',
    });
    return;
  }

  const ws = getDbWorkspaceBootstrap(uid, req.user!.email);
  res.json({
    connected: false,
    maskedKey: '',
    model: normalizeOpenAIModel(ws.settings.openaiModel),
    source: 'none',
  });
});

app.post(
  '/api/integrations/openai/connect',
  requireVerifiedAuth,
  integrationLimiter,
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const apiKey = String(req.body?.apiKey || '').trim();
      const model = normalizeOpenAIModel(req.body?.model);

      if (!apiKey || !apiKey.startsWith('sk-')) {
        res.status(400).json({ error: 'Enter a valid OpenAI API key starting with "sk-".' });
        return;
      }

      const client = new OpenAI({ apiKey, timeout: 10000 });
      await client.models.list();

      const maskedKey = maskApiKey(apiKey);
      const saved = saveDbOpenAIKey(uid, apiKey, maskedKey, model);

      res.json({ connected: true, maskedKey: saved.maskedKey, model: saved.model, source: 'user' });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? `OpenAI verification failed: ${err.message}`
            : 'Unable to verify OpenAI API key.',
      });
    }
  },
);

app.patch(
  '/api/integrations/openai/model',
  requireVerifiedAuth,
  integrationLimiter,
  (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const model = normalizeOpenAIModel(req.body?.model);
    const updated = updateDbOpenAIModel(uid, model);
    res.json({ ok: true, model: normalizeOpenAIModel(updated.openaiModel) });
  },
);

app.post(
  '/api/integrations/openai/test',
  requireVerifiedAuth,
  integrationLimiter,
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const userCfg = getDbOpenAIKey(uid);
      const activeKey = userCfg?.apiKey || process.env['OPENAI_API_KEY'] || '';
      if (!activeKey) {
        res.status(400).json({ error: 'No OpenAI API key is currently connected.' });
        return;
      }

      const client = new OpenAI({ apiKey: activeKey, timeout: 10000 });
      await client.models.list();
      res.json({ ok: true, message: 'OpenAI API connection verified successfully.' });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? `OpenAI connection test failed: ${err.message}` : 'Connection test failed.',
      });
    }
  },
);

app.delete('/api/integrations/openai', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  deleteDbOpenAIKey(uid);
  res.json({ connected: false, maskedKey: '', source: 'none' });
});

// --- 5. Slack OAuth 2.0 Integration ---
app.get('/api/oauth/slack/status', (req: Request, res: Response) => {
  const configured = Boolean(process.env['SLACK_CLIENT_ID'] && process.env['SLACK_CLIENT_SECRET']);
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSlackSession(sid);
  res.json({
    configured,
    connected: Boolean(session),
    workspaceName: session?.workspaceName || '',
    channelName: session?.channelName || '',
  });
});

app.get('/api/oauth/slack/url', requireVerifiedAuth, (req: AuthedRequest, res: Response) => {
  const clientId = process.env['SLACK_CLIENT_ID'];
  const clientSecret = process.env['SLACK_CLIENT_SECRET'];
  if (!clientId || !clientSecret) {
    res.status(400).json({
      configured: false,
      error:
        'Slack integration is not configured in this environment. Add SLACK_CLIENT_ID and SLACK_CLIENT_SECRET in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState(req.user!.uid);
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    scope: 'incoming-webhook,chat:write,channels:read',
    redirect_uri: getRedirectUri('/auth/callback'),
    state,
  });

  res.json({ url: `https://slack.com/oauth/v2/authorize?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateResult = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateResult.valid) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: process.env['SLACK_CLIENT_ID'] || '',
        client_secret: process.env['SLACK_CLIENT_SECRET'] || '',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
      signal: AbortSignal.timeout(10000),
    });

    const tokenData = (await tokenResp.json()) as {
      ok?: boolean;
      error?: string;
      access_token?: string;
      team?: { name?: string };
      incoming_webhook?: { channel?: string; channel_id?: string; url?: string };
    };

    if (!tokenResp.ok || !tokenData.ok || !tokenData.access_token) {
      throw new Error(tokenData.error || 'Slack token exchange failed');
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSlackSession(sessionId, {
      accessToken: tokenData.access_token,
      workspaceName: tokenData.team?.name || 'Connected Workspace',
      channelName: tokenData.incoming_webhook?.channel || '#carbon-forecasts',
      channelId: tokenData.incoming_webhook?.channel_id || '',
      incomingWebhookUrl: tokenData.incoming_webhook?.url,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Slack OAuth callback error:', err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Slack authorization failed'));
  }
});

app.post('/api/oauth/slack/logout', (req: Request, res: Response) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSlackSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post(
  '/api/integrations/slack/notify',
  requireVerifiedAuth,
  integrationLimiter,
  async (req: AuthedRequest, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSlackSession(sid);
    if (!session) {
      res.status(400).json({ error: 'Slack is not connected. Connect Slack in Settings first.' });
      return;
    }

    try {
      const {
        projectName,
        forecastCredits,
        buyerCommitments,
        projectedShortfall,
        contractValueAtRisk,
        projectUrl,
      } = req.body as Record<string, unknown>;

      const messageText = [
        `*CarbonFlow Forecast Update — ${String(projectName || 'Project').slice(0, 160)}*`,
        `• Forecast Credits: ${String(forecastCredits ?? 'Pending').slice(0, 80)}`,
        `• Buyer Commitments: ${String(buyerCommitments ?? 'Pending').slice(0, 80)}`,
        `• Projected Shortfall: ${String(projectedShortfall ?? 'Pending').slice(0, 80)}`,
        `• Contract Value at Risk: ${String(contractValueAtRisk ?? 'Pending').slice(0, 80)}`,
        projectUrl ? `• Review project: ${String(projectUrl).slice(0, 200)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      if (session.incomingWebhookUrl) {
        const hookResp = await fetch(session.incomingWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: messageText }),
          signal: AbortSignal.timeout(10000),
        });
        if (!hookResp.ok) throw new Error('Slack webhook delivery failed.');
      } else if (session.channelId) {
        const postResp = await fetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ channel: session.channelId, text: messageText }),
          signal: AbortSignal.timeout(10000),
        });
        const postData = (await postResp.json()) as { ok?: boolean; error?: string };
        if (!postData.ok) throw new Error(postData.error || 'Slack message delivery failed.');
      } else {
        throw new Error('No Slack channel was authorized during OAuth.');
      }

      res.json({ ok: true, workspaceName: session.workspaceName, channelName: session.channelName });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to send Slack alert.' });
    }
  },
);

// --- 6. Make.com Webhook Dispatch ---
app.post(
  '/api/integrations/make/dispatch',
  requireVerifiedAuth,
  integrationLimiter,
  async (req: AuthedRequest, res: Response) => {
    try {
      const webhookUrl = String(req.body?.webhookUrl || '').trim();
      const payload = req.body?.payload as Record<string, unknown> | undefined;

      const validation = await isPublicWebhookUrl(webhookUrl);
      if (!validation.valid) {
        res.status(400).json({ error: validation.reason || 'Invalid webhook URL.' });
        return;
      }

      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'CarbonFlow',
          triggeredAt: new Date().toISOString(),
          ...(payload || {}),
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!resp.ok) {
        res.status(400).json({ error: `Webhook returned HTTP ${resp.status}.` });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook request failed.' });
    }
  },
);

// Return clean JSON 404 for any unmatched /api route
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// --- 7. Vite Dev Middleware / Production Static Server ---
async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CarbonFlow server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
