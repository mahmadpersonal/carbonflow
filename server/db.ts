import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeOpenAIModel } from '../src/lib/deterministicAnalysis.ts';
import { buildHistoricalProjects } from '../src/lib/historicalProjects.ts';
import type { CarbonProject, IntegrationSettings, UserProfile } from '../src/types/carbonflow.ts';

const DB_DIR = path.resolve(process.cwd(), '.carbonflow_db');
fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = path.resolve(DB_DIR, 'carbonflow.sqlite');
const MASTER_KEY_PATH = path.resolve(DB_DIR, '.master.key');
if (!DB_PATH.startsWith(DB_DIR + path.sep) || !MASTER_KEY_PATH.startsWith(DB_DIR + path.sep)) {
  throw new Error('Invalid database file path.');
}

// Precomputed salted scrypt digest for initial superuser@carbonflow.com DB credential
const SUPERUSER_UID = 'cf_superuser_admin';
const SUPERUSER_EMAIL = 'superuser@carbonflow.com';
const SUPERUSER_SCRYPT_SALT = '805bdaafdc00ea9d06be5740d9ae2293';
const SUPERUSER_SCRYPT_HASH =
  '8cfda0371508768a6155721866156fa7d6cfc3d6312d84f0cb23e3cf8cc7313c9abff5c09a5dc3453d028727e206c6d0159cb8dac78c0872d971b643dbb8db69';

const globalDbHolder = globalThis as typeof globalThis & {
  __cfSqliteDb?: DatabaseSync;
  __cfMasterCipherKey?: Buffer;
};

function getMasterCipherKey(): Buffer {
  if (globalDbHolder.__cfMasterCipherKey) {
    return globalDbHolder.__cfMasterCipherKey;
  }

  let rawSecret = process.env['SESSION_SECRET']?.trim() || '';
  if (!rawSecret) {
    if (fs.existsSync(MASTER_KEY_PATH)) {
      rawSecret = fs.readFileSync(MASTER_KEY_PATH, 'utf8').trim();
    }
    if (!rawSecret) {
      rawSecret = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(MASTER_KEY_PATH, rawSecret, { encoding: 'utf8', mode: 0o600 });
    }
  }

  const key = crypto.createHash('sha256').update(rawSecret, 'utf8').digest();
  globalDbHolder.__cfMasterCipherKey = key;
  return key;
}

function encryptSecret(plaintext: string): string {
  const key = getMasterCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload: string): string | null {
  try {
    const parts = payload.split(':');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const ciphertext = Buffer.from(parts[2], 'hex');
    const key = getMasterCipherKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function getDb(): DatabaseSync {
  if (globalDbHolder.__cfSqliteDb) {
    return globalDbHolder.__cfSqliteDb;
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS credentials (
      uid TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      company_name TEXT NOT NULL DEFAULT '',
      role_title TEXT NOT NULL DEFAULT '',
      team_status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      uid TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS openai_keys (
      uid TEXT PRIMARY KEY,
      encrypted_key TEXT NOT NULL,
      masked_key TEXT NOT NULL,
      model TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_projects_owner_updated
      ON projects(owner_id, updated_at DESC);
  `);

  globalDbHolder.__cfSqliteDb = db;
  seedSuperuserCredentialIfMissing(db);
  return db;
}

function seedAccountWorkspaceData(
  db: DatabaseSync,
  params: {
    uid: string;
    email: string;
    displayName: string;
    companyName: string;
    roleTitle: string;
  },
): void {
  const nowIso = new Date().toISOString();

  const existingProfile = db.prepare('SELECT uid FROM profiles WHERE uid = ?').get(params.uid);
  if (!existingProfile) {
    db.prepare(
      `INSERT INTO profiles (uid, email, display_name, company_name, role_title, team_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      params.uid,
      params.email,
      params.displayName,
      params.companyName,
      params.roleTitle,
      'Active',
      nowIso,
      nowIso,
    );
  }

  const existingSettings = db.prepare('SELECT uid FROM settings WHERE uid = ?').get(params.uid);
  if (!existingSettings) {
    const defaultSettings: IntegrationSettings = {
      uid: params.uid,
      openaiConnected: false,
      openaiMaskedKey: '',
      openaiModel: 'gpt-4o-mini',
      slackConnected: false,
      slackWorkspaceName: '',
      slackChannelName: '',
      slackNotifyOnShortfall: true,
      makeWebhookUrl: '',
      makeNotifyOnAnalysis: false,
      updatedAt: nowIso,
    };
    db.prepare('INSERT INTO settings (uid, data_json, updated_at) VALUES (?, ?, ?)').run(
      params.uid,
      JSON.stringify(defaultSettings),
      nowIso,
    );
  }

  const existingProjectCount = db
    .prepare('SELECT COUNT(*) as cnt FROM projects WHERE owner_id = ?')
    .get(params.uid) as { cnt?: number } | undefined;

  if ((existingProjectCount?.cnt ?? 0) === 0) {
    const historical = buildHistoricalProjects(params.uid);
    const insertProject = db.prepare(
      'INSERT INTO projects (id, owner_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    );
    historical.forEach((proj, index) => {
      const uniqueId =
        params.uid === SUPERUSER_UID
          ? proj.id
          : `${params.uid.slice(0, 14)}_${proj.id}`;
      const createdAt = new Date(Date.now() - (45 - index * 10) * 86_400_000).toISOString();
      const updatedAt = new Date(Date.now() - (12 + index * 14) * 86_400_000).toISOString();
      const fullProject: CarbonProject = {
        ...proj,
        id: uniqueId,
        createdAt,
        updatedAt,
      };
      insertProject.run(uniqueId, params.uid, JSON.stringify(fullProject), createdAt, updatedAt);
    });
  }
}

function seedSuperuserCredentialIfMissing(db: DatabaseSync): void {
  const existing = db
    .prepare('SELECT uid FROM credentials WHERE email = ?')
    .get(SUPERUSER_EMAIL) as { uid?: string } | undefined;

  const nowIso = new Date().toISOString();
  if (!existing) {
    db.prepare(
      `INSERT INTO credentials (uid, email, password_salt, password_hash, display_name, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      SUPERUSER_UID,
      SUPERUSER_EMAIL,
      SUPERUSER_SCRYPT_SALT,
      SUPERUSER_SCRYPT_HASH,
      'Alex Mercer',
      'admin',
      nowIso,
      nowIso,
    );
  }

  seedAccountWorkspaceData(db, {
    uid: SUPERUSER_UID,
    email: SUPERUSER_EMAIL,
    displayName: 'Alex Mercer',
    companyName: 'CarbonFlow Capital',
    roleTitle: 'Portfolio Administrator',
  });
}

export interface DbCredentialUser {
  uid: string;
  email: string;
  displayName: string;
  role: string;
}

export function verifyDbCredential(
  rawEmail: string,
  password: string,
): { status: 'ok'; user: DbCredentialUser } | { status: 'invalid_password' } | { status: 'not_found' } {
  const db = getDb();
  const email = rawEmail.trim().toLowerCase();
  if (!email) return { status: 'not_found' };

  const row = db
    .prepare(
      'SELECT uid, email, password_salt, password_hash, display_name, role FROM credentials WHERE email = ?',
    )
    .get(email) as
    | {
        uid: string;
        email: string;
        password_salt: string;
        password_hash: string;
        display_name: string;
        role: string;
      }
    | undefined;

  if (!row) {
    return { status: 'not_found' };
  }

  const derived = crypto.scryptSync(password, row.password_salt, 64);
  const stored = Buffer.from(row.password_hash, 'hex');
  if (derived.length !== stored.length || !crypto.timingSafeEqual(derived, stored)) {
    return { status: 'invalid_password' };
  }

  return {
    status: 'ok',
    user: {
      uid: row.uid,
      email: row.email,
      displayName: row.display_name || 'CarbonFlow User',
      role: row.role,
    },
  };
}

export function registerDbCredential(params: {
  email: string;
  password: string;
  displayName?: string;
}): { ok: true; user: DbCredentialUser } | { ok: false; error: string } {
  const db = getDb();
  const email = params.email.trim().toLowerCase().slice(0, 254);
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }

  const existing = db.prepare('SELECT uid FROM credentials WHERE email = ?').get(email);
  if (existing) {
    return { ok: false, error: 'An account with this email already exists. Sign in instead.' };
  }

  const uid = `cf_user_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(params.password, salt, 64).toString('hex');
  const displayName = (params.displayName || email.split('@')[0] || 'CarbonFlow User')
    .trim()
    .slice(0, 120);
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO credentials (uid, email, password_salt, password_hash, display_name, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(uid, email, salt, hash, displayName, 'member', nowIso, nowIso);

  seedAccountWorkspaceData(db, {
    uid,
    email,
    displayName,
    companyName: '',
    roleTitle: 'Sustainability Lead',
  });

  return {
    ok: true,
    user: { uid, email, displayName, role: 'member' },
  };
}

export function getDbWorkspaceBootstrap(uid: string, fallbackEmail: string): {
  profile: UserProfile;
  settings: IntegrationSettings;
  projects: CarbonProject[];
} {
  const db = getDb();
  seedAccountWorkspaceData(db, {
    uid,
    email: fallbackEmail,
    displayName: 'CarbonFlow User',
    companyName: '',
    roleTitle: 'Sustainability Lead',
  });

  const pRow = db.prepare('SELECT * FROM profiles WHERE uid = ?').get(uid) as {
    uid: string;
    email: string;
    display_name: string;
    company_name: string;
    role_title: string;
    team_status: string;
    created_at: string;
    updated_at: string;
  };

  const sRow = db.prepare('SELECT data_json FROM settings WHERE uid = ?').get(uid) as {
    data_json: string;
  };

  const projRows = db
    .prepare('SELECT data_json FROM projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 50')
    .all(uid) as Array<{ data_json: string }>;

  return {
    profile: {
      uid: pRow.uid,
      email: pRow.email,
      displayName: pRow.display_name,
      companyName: pRow.company_name,
      roleTitle: pRow.role_title,
      teamStatus: pRow.team_status,
      createdAt: pRow.created_at,
      updatedAt: pRow.updated_at,
    },
    settings: JSON.parse(sRow.data_json) as IntegrationSettings,
    projects: projRows.map((r) => JSON.parse(r.data_json) as CarbonProject),
  };
}

export function listDbProjects(uid: string): CarbonProject[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT data_json FROM projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 50')
    .all(uid) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as CarbonProject);
}

export function insertDbProject(project: CarbonProject): CarbonProject {
  const db = getDb();
  const createdAt = String(project.createdAt || new Date().toISOString());
  const updatedAt = String(project.updatedAt || createdAt);
  db.prepare(
    'INSERT INTO projects (id, owner_id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(project.id, project.ownerId, JSON.stringify(project), createdAt, updatedAt);
  return project;
}

export function getDbProjectById(projectId: string, ownerId: string): CarbonProject | null {
  const db = getDb();
  const row = db
    .prepare('SELECT data_json FROM projects WHERE id = ? AND owner_id = ?')
    .get(projectId, ownerId) as { data_json: string } | undefined;
  return row ? (JSON.parse(row.data_json) as CarbonProject) : null;
}

export function updateDbProject(project: CarbonProject): CarbonProject {
  const db = getDb();
  const updatedAt = new Date().toISOString();
  const next: CarbonProject = { ...project, updatedAt };
  db.prepare('UPDATE projects SET data_json = ?, updated_at = ? WHERE id = ? AND owner_id = ?').run(
    JSON.stringify(next),
    updatedAt,
    next.id,
    next.ownerId,
  );
  return next;
}

export function deleteDbProject(projectId: string, ownerId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM projects WHERE id = ? AND owner_id = ?').run(projectId, ownerId);
}

export function updateDbProfile(
  uid: string,
  updates: { displayName?: string; companyName?: string; roleTitle?: string; teamStatus?: string },
): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM profiles WHERE uid = ?').get(uid) as
    | {
        uid: string;
        email: string;
        display_name: string;
        company_name: string;
        role_title: string;
        team_status: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;

  const displayName =
    updates.displayName !== undefined ? updates.displayName.trim().slice(0, 120) : row.display_name;
  const companyName =
    updates.companyName !== undefined ? updates.companyName.trim().slice(0, 160) : row.company_name;
  const roleTitle =
    updates.roleTitle !== undefined ? updates.roleTitle.trim().slice(0, 80) : row.role_title;
  const teamStatus =
    updates.teamStatus !== undefined ? updates.teamStatus.trim().slice(0, 60) : row.team_status;
  const updatedAt = new Date().toISOString();

  db.prepare(
    `UPDATE profiles
     SET display_name = ?, company_name = ?, role_title = ?, team_status = ?, updated_at = ?
     WHERE uid = ?`,
  ).run(displayName, companyName, roleTitle, teamStatus, updatedAt, uid);

  return {
    uid: row.uid,
    email: row.email,
    displayName,
    companyName,
    roleTitle,
    teamStatus,
    createdAt: row.created_at,
    updatedAt,
  };
}

export function updateDbSettings(
  uid: string,
  updates: Partial<IntegrationSettings>,
): IntegrationSettings {
  const db = getDb();
  const row = db.prepare('SELECT data_json FROM settings WHERE uid = ?').get(uid) as
    | { data_json: string }
    | undefined;
  const current: IntegrationSettings = row
    ? (JSON.parse(row.data_json) as IntegrationSettings)
    : {
        uid,
        openaiConnected: false,
        slackConnected: false,
      };
  const updatedAt = new Date().toISOString();
  const next: IntegrationSettings = {
    ...current,
    ...updates,
    uid,
    updatedAt,
  };
  db.prepare(
    `INSERT INTO settings (uid, data_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(uid) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
  ).run(uid, JSON.stringify(next), updatedAt);
  return next;
}

export interface StoredDbOpenAIConfig {
  apiKey: string;
  maskedKey: string;
  model: string;
  updatedAt: string;
}

export function saveDbOpenAIKey(
  uid: string,
  apiKey: string,
  maskedKey: string,
  rawModel: string,
): StoredDbOpenAIConfig {
  const db = getDb();
  const model = normalizeOpenAIModel(rawModel);
  const encryptedKey = encryptSecret(apiKey);
  const updatedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO openai_keys (uid, encrypted_key, masked_key, model, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(uid) DO UPDATE SET
       encrypted_key = excluded.encrypted_key,
       masked_key = excluded.masked_key,
       model = excluded.model,
       updated_at = excluded.updated_at`,
  ).run(uid, encryptedKey, maskedKey, model, updatedAt);

  updateDbSettings(uid, {
    openaiConnected: true,
    openaiMaskedKey: maskedKey,
    openaiModel: model,
  });

  return { apiKey, maskedKey, model, updatedAt };
}

export function getDbOpenAIKey(uid: string): StoredDbOpenAIConfig | null {
  const db = getDb();
  const row = db
    .prepare('SELECT encrypted_key, masked_key, model, updated_at FROM openai_keys WHERE uid = ?')
    .get(uid) as
    | {
        encrypted_key: string;
        masked_key: string;
        model: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;
  const apiKey = decryptSecret(row.encrypted_key);
  if (!apiKey) return null;

  return {
    apiKey,
    maskedKey: row.masked_key,
    model: normalizeOpenAIModel(row.model),
    updatedAt: row.updated_at,
  };
}

export function updateDbOpenAIModel(uid: string, rawModel: string): IntegrationSettings {
  const db = getDb();
  const model = normalizeOpenAIModel(rawModel);
  const updatedAt = new Date().toISOString();

  db.prepare('UPDATE openai_keys SET model = ?, updated_at = ? WHERE uid = ?').run(
    model,
    updatedAt,
    uid,
  );

  return updateDbSettings(uid, { openaiModel: model });
}

export function deleteDbOpenAIKey(uid: string): void {
  const db = getDb();
  db.prepare('DELETE FROM openai_keys WHERE uid = ?').run(uid);
  updateDbSettings(uid, {
    openaiConnected: false,
    openaiMaskedKey: '',
  });
}
