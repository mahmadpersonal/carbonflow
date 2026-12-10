import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  getLocalSessionToken,
  getLocalSessionUser,
  notifyLocalProjectsChanged,
  subscribeLocalProjectsChanged,
} from './authSession.ts';
import { OperationType, db, handleFirestoreError } from './firebase.ts';
import { buildHistoricalProjects } from './historicalProjects.ts';
import {
  decodeViteSessionUid,
  isViteSessionToken,
  viteCreateProject,
  viteDeleteProject,
  viteGetBootstrap,
  viteListProjects,
  viteUpdateProfile,
  viteUpdateProject,
  viteUpdateSettings,
} from './viteFallbackEngine.ts';
import type {
  CarbonProject,
  ConfirmedForecast,
  DocumentCategoryKey,
  ExtractedDraft,
  IntegrationSettings,
  ManualRevenuePricing,
  ProjectStatus,
  UploadedDocumentRecord,
  UserProfile,
} from '../types/carbonflow.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

function getActiveViteUid(): string | null {
  const token = getLocalSessionToken();
  if (!isViteSessionToken(token)) return null;
  return decodeViteSessionUid(token);
}

async function apiWorkspaceFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getLocalSessionToken();
  if (!token) {
    throw new Error('Session expired. Please sign in again.');
  }
  const resp = await fetch(endpoint, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const data = (await resp.json()) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Workspace request failed.');
  }
  return data;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    const email = getLocalSessionUser()?.email || user.email || '';
    return viteGetBootstrap(viteUid, email).profile;
  }

  if (getLocalSessionToken()) {
    const data = await apiWorkspaceFetch<{ profile: UserProfile }>('/api/workspace/bootstrap');
    return data.profile;
  }

  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const email = (user.email || '').slice(0, 254);
    const displayName = (user.displayName || '').slice(0, 120);
    await setDoc(ref, {
      uid,
      email,
      displayName,
      companyName: '',
      roleTitle: 'Sustainability Lead',
      teamStatus: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Also initialize non-secret integration settings doc
    const settingsRef = doc(db, 'users', uid, 'settings', 'integrations');
    await setDoc(settingsRef, {
      uid,
      openaiConnected: false,
      openaiMaskedKey: '',
      openaiModel: 'gpt-4o-mini',
      slackConnected: false,
      slackWorkspaceName: '',
      slackChannelName: '',
      slackNotifyOnShortfall: true,
      makeWebhookUrl: '',
      makeNotifyOnAnalysis: false,
      updatedAt: serverTimestamp(),
    });

    // Seed initial historical completed portfolio projects once for newly created workspaces
    const initialProjects = buildHistoricalProjects(uid);
    await Promise.all(
      initialProjects.map((proj) => {
        const { id: suffix, ...fields } = proj;
        const docId = sanitizeId(`${uid.slice(0, 16)}_${suffix}`);
        return setDoc(doc(db, 'projects', docId), {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );

    return {
      uid,
      email,
      displayName,
      companyName: '',
      roleTitle: 'Sustainability Lead',
      teamStatus: 'Active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: { displayName?: string; companyName?: string; roleTitle?: string; teamStatus?: string },
): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateProfile(viteUid, updates);
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch('/api/workspace/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return;
  }

  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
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
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getIntegrationSettings(uid: string): Promise<IntegrationSettings | null> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    const email = getLocalSessionUser()?.email || '';
    return viteGetBootstrap(viteUid, email).settings;
  }

  if (getLocalSessionToken()) {
    const data = await apiWorkspaceFetch<{ settings: IntegrationSettings }>('/api/workspace/bootstrap');
    return data.settings;
  }

  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/settings/integrations`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'settings', 'integrations'));
    return snap.exists() ? (snap.data() as IntegrationSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveIntegrationSettings(
  uid: string,
  updates: Partial<
    Pick<
      IntegrationSettings,
      | 'openaiConnected'
      | 'openaiMaskedKey'
      | 'openaiModel'
      | 'slackConnected'
      | 'slackWorkspaceName'
      | 'slackChannelName'
      | 'slackNotifyOnShortfall'
      | 'makeWebhookUrl'
      | 'makeNotifyOnAnalysis'
    >
  >,
): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateSettings(viteUid, updates);
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch('/api/workspace/settings', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return;
  }

  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/settings/integrations`;
  try {
    const ref = doc(db, 'users', safeUid, 'settings', 'integrations');
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.openaiConnected !== undefined) payload['openaiConnected'] = updates.openaiConnected;
    if (updates.openaiMaskedKey !== undefined)
      payload['openaiMaskedKey'] = updates.openaiMaskedKey.slice(0, 64);
    if (updates.openaiModel !== undefined) payload['openaiModel'] = updates.openaiModel.slice(0, 64);
    if (updates.slackConnected !== undefined) payload['slackConnected'] = updates.slackConnected;
    if (updates.slackWorkspaceName !== undefined)
      payload['slackWorkspaceName'] = updates.slackWorkspaceName.slice(0, 160);
    if (updates.slackChannelName !== undefined)
      payload['slackChannelName'] = updates.slackChannelName.slice(0, 120);
    if (updates.slackNotifyOnShortfall !== undefined)
      payload['slackNotifyOnShortfall'] = updates.slackNotifyOnShortfall;
    if (updates.makeWebhookUrl !== undefined)
      payload['makeWebhookUrl'] = updates.makeWebhookUrl.slice(0, 500);
    if (updates.makeNotifyOnAnalysis !== undefined)
      payload['makeNotifyOnAnalysis'] = updates.makeNotifyOnAnalysis;

    if (!existing.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        openaiConnected: false,
        slackConnected: false,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProjects(
  uid: string,
  onData: (projects: CarbonProject[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    let active = true;
    const loadVite = () => {
      try {
        const list = viteListProjects(viteUid);
        if (active) onData(list);
      } catch (err) {
        if (active) onError(err instanceof Error ? err : new Error(String(err)));
      }
    };
    loadVite();
    const unsub = subscribeLocalProjectsChanged(loadVite);
    return () => {
      active = false;
      unsub();
    };
  }

  if (getLocalSessionToken()) {
    let active = true;
    const load = async () => {
      try {
        const data = await apiWorkspaceFetch<{ projects: CarbonProject[] }>('/api/workspace/projects');
        if (active) onData(data.projects);
      } catch (err) {
        if (active) onError(err instanceof Error ? err : new Error(String(err)));
      }
    };
    void load();
    const unsub = subscribeLocalProjectsChanged(() => {
      void load();
    });
    return () => {
      active = false;
      unsub();
    };
  }

  const safeUid = sanitizeId(uid);
  const path = 'projects';
  const q = query(
    collection(db, path),
    where('ownerId', '==', safeUid),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CarbonProject[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CarbonProject, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createProject(params: {
  ownerId: string;
  name: string;
  location?: string;
  projectType?: string;
}): Promise<string> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    const project = viteCreateProject(viteUid, {
      name: params.name,
      location: params.location || '',
      projectType: params.projectType || '',
    });
    notifyLocalProjectsChanged();
    return project.id;
  }

  if (getLocalSessionToken()) {
    const data = await apiWorkspaceFetch<{ project: CarbonProject }>('/api/workspace/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: params.name,
        location: params.location || '',
        projectType: params.projectType || '',
      }),
    });
    notifyLocalProjectsChanged();
    return data.project.id;
  }

  const safeUid = sanitizeId(params.ownerId);
  const projectId = `proj_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const path = `projects/${projectId}`;

  try {
    await setDoc(doc(db, 'projects', projectId), {
      ownerId: safeUid,
      name: params.name.trim().slice(0, 160),
      location: (params.location || '').trim().slice(0, 160),
      projectType: (params.projectType || '').trim().slice(0, 80),
      status: 'draft' as ProjectStatus,
      documents: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectDocumentRecord(params: {
  projectId: string;
  documents: Partial<Record<DocumentCategoryKey, UploadedDocumentRecord>>;
  manualRevenuePricing?: ManualRevenuePricing;
  status: ProjectStatus;
}): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateProject(viteUid, sanitizeId(params.projectId), {
      documents: params.documents,
      ...(params.manualRevenuePricing !== undefined
        ? { manualRevenuePricing: params.manualRevenuePricing }
        : {}),
      status: params.status,
      lastError: '',
    });
    notifyLocalProjectsChanged();
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch(`/api/workspace/projects/${sanitizeId(params.projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        documents: params.documents,
        ...(params.manualRevenuePricing !== undefined
          ? { manualRevenuePricing: params.manualRevenuePricing }
          : {}),
        status: params.status,
        lastError: '',
      }),
    });
    notifyLocalProjectsChanged();
    return;
  }

  const safeId = sanitizeId(params.projectId);
  const path = `projects/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      documents: params.documents,
      status: params.status,
      lastError: '',
      updatedAt: serverTimestamp(),
    };
    if (params.manualRevenuePricing !== undefined) {
      payload['manualRevenuePricing'] = params.manualRevenuePricing;
    }
    await updateDoc(doc(db, 'projects', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveProjectExtractedDraft(params: {
  projectId: string;
  extractedDraft: ExtractedDraft;
}): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateProject(viteUid, sanitizeId(params.projectId), {
      extractedDraft: params.extractedDraft,
      status: 'pending_review',
      lastError: '',
    });
    notifyLocalProjectsChanged();
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch(`/api/workspace/projects/${sanitizeId(params.projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        extractedDraft: params.extractedDraft,
        status: 'pending_review',
        lastError: '',
      }),
    });
    notifyLocalProjectsChanged();
    return;
  }

  const safeId = sanitizeId(params.projectId);
  const path = `projects/${safeId}`;
  try {
    await updateDoc(doc(db, 'projects', safeId), {
      extractedDraft: params.extractedDraft,
      status: 'pending_review' as ProjectStatus,
      lastError: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveProjectAnalysisError(params: {
  projectId: string;
  errorMessage: string;
}): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateProject(viteUid, sanitizeId(params.projectId), {
      status: 'analysis_failed',
      lastError: params.errorMessage.slice(0, 500),
    });
    notifyLocalProjectsChanged();
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch(`/api/workspace/projects/${sanitizeId(params.projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'analysis_failed',
        lastError: params.errorMessage.slice(0, 500),
      }),
    });
    notifyLocalProjectsChanged();
    return;
  }

  const safeId = sanitizeId(params.projectId);
  const path = `projects/${safeId}`;
  try {
    await updateDoc(doc(db, 'projects', safeId), {
      status: 'analysis_failed' as ProjectStatus,
      lastError: params.errorMessage.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveConfirmedProjectForecast(params: {
  projectId: string;
  confirmedForecast: ConfirmedForecast;
  extractedDraft: ExtractedDraft;
}): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteUpdateProject(viteUid, sanitizeId(params.projectId), {
      confirmedForecast: params.confirmedForecast,
      extractedDraft: params.extractedDraft,
      status: 'forecast_ready',
      lastError: '',
    });
    notifyLocalProjectsChanged();
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch(`/api/workspace/projects/${sanitizeId(params.projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        confirmedForecast: params.confirmedForecast,
        extractedDraft: params.extractedDraft,
        status: 'forecast_ready',
        lastError: '',
      }),
    });
    notifyLocalProjectsChanged();
    return;
  }

  const safeId = sanitizeId(params.projectId);
  const path = `projects/${safeId}`;
  try {
    await updateDoc(doc(db, 'projects', safeId), {
      confirmedForecast: params.confirmedForecast,
      extractedDraft: params.extractedDraft,
      status: 'forecast_ready' as ProjectStatus,
      lastError: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectRecord(projectId: string): Promise<void> {
  const viteUid = getActiveViteUid();
  if (viteUid) {
    viteDeleteProject(viteUid, sanitizeId(projectId));
    notifyLocalProjectsChanged();
    return;
  }

  if (getLocalSessionToken()) {
    await apiWorkspaceFetch(`/api/workspace/projects/${sanitizeId(projectId)}`, {
      method: 'DELETE',
    });
    notifyLocalProjectsChanged();
    return;
  }

  const safeId = sanitizeId(projectId);
  const path = `projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
