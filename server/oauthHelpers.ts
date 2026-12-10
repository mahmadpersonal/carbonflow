import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  uid: string;
  expiresAt: number;
}

export interface SlackSessionEntry {
  accessToken: string;
  workspaceName: string;
  channelName: string;
  channelId: string;
  incomingWebhookUrl?: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __slackPendingStates?: Map<string, PendingStateEntry>;
  __slackSessions?: Map<string, SlackSessionEntry>;
};

const pendingStates = (globalStore.__slackPendingStates ??= new Map());
const slackSessions = (globalStore.__slackSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin() || originHeader === 'http://localhost:3000';
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(uid: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    uid,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; uid?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const matches =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  return matches ? { valid: true, uid: entry.uid } : { valid: false };
}

export function saveSlackSession(
  sessionId: string,
  data: Omit<SlackSessionEntry, 'expiresAt'>,
): void {
  const now = Date.now();
  for (const [key, entry] of slackSessions.entries()) {
    if (entry.expiresAt <= now) slackSessions.delete(key);
  }
  while (slackSessions.size >= MAX_SESSIONS) {
    const oldestKey = slackSessions.keys().next().value;
    if (!oldestKey) break;
    slackSessions.delete(oldestKey);
  }
  slackSessions.set(sessionId, { ...data, expiresAt: now + SESSION_TTL_MS });
}

export function getSlackSession(sessionId: string | undefined): SlackSessionEntry | null {
  if (!sessionId) return null;
  const entry = slackSessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    slackSessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSlackSession(sessionId: string | undefined): void {
  if (sessionId) slackSessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Slack connected. This window will close automatically.'
    : 'Slack authorization failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>CarbonFlow — Slack Authorization</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; color: #111827;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
