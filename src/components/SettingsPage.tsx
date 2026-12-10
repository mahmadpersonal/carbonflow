import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sendPasswordResetEmail, type User } from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
  Unplug,
} from 'lucide-react';
import { motion } from 'motion/react';
import { OPENAI_MODEL_OPTIONS, normalizeOpenAIModel } from '../lib/deterministicAnalysis.ts';
import { auth } from '../lib/firebase.ts';
import { saveIntegrationSettings, updateUserProfile } from '../lib/firestoreService.ts';
import type { WorkspaceTheme } from '../lib/theme.ts';
import {
  isApiUnavailableResponse,
  isViteSessionToken,
  viteConnectOpenAI,
  viteDisconnectOpenAI,
  viteGetOpenAIStatus,
  viteTestOpenAI,
  viteUpdateOpenAIModel,
} from '../lib/viteFallbackEngine.ts';
import type { IntegrationSettings, UserProfile } from '../types/carbonflow.ts';

interface SettingsPageProps {
  user: User;
  profile: UserProfile | null;
  settings: IntegrationSettings | null;
  theme: WorkspaceTheme;
  onSetTheme: (theme: WorkspaceTheme) => void;
  getIdToken: () => Promise<string>;
  onProfileUpdated: (updates: Partial<UserProfile>) => void;
  onSignOut: () => void;
  onSlackStatusChange: (connected: boolean) => void;
}

const ROLE_OPTIONS = [
  'Sustainability Lead',
  'Carbon Finance Manager',
  'Project Developer',
  'Compliance Analyst',
  'Operations Director',
  'Portfolio Risk Lead',
] as const;

const TEAM_STATUS_OPTIONS = [
  'Active',
  'Reviewing forecasts',
  'Audit preparation',
  'Out of office',
] as const;

export function SettingsPage({
  user,
  profile,
  settings,
  theme,
  onSetTheme,
  getIdToken,
  onProfileUpdated,
  onSignOut,
  onSlackStatusChange,
}: SettingsPageProps) {
  // Account & profile state
  const [displayName, setDisplayName] = useState(profile?.displayName || user.displayName || '');
  const [companyName, setCompanyName] = useState(profile?.companyName || '');
  const [roleTitle, setRoleTitle] = useState(profile?.roleTitle || 'Sustainability Lead');
  const [teamStatus, setTeamStatus] = useState(profile?.teamStatus || 'Active');
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Sync profile fields when profile loads asynchronously
  useEffect(() => {
    if (!profile) return;
    if (profile.displayName !== undefined) setDisplayName(profile.displayName);
    if (profile.companyName !== undefined) setCompanyName(profile.companyName);
    if (profile.roleTitle) setRoleTitle(profile.roleTitle);
    if (profile.teamStatus) setTeamStatus(profile.teamStatus);
  }, [profile]);

  // OpenAI state
  const [openaiKeyInput, setOpenaiKeyInput] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [openaiModel, setOpenaiModel] = useState(normalizeOpenAIModel(settings?.openaiModel));
  const [openaiStatus, setOpenaiStatus] = useState<{
    connected: boolean;
    maskedKey: string;
    source: string;
  }>({
    connected: Boolean(settings?.openaiConnected),
    maskedKey: settings?.openaiMaskedKey || '',
    source: settings?.openaiConnected ? 'user' : 'none',
  });
  const [openaiLoading, setOpenaiLoading] = useState(false);
  const [openaiMessage, setOpenaiMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!settings) return;
    if (settings.openaiModel) {
      setOpenaiModel(normalizeOpenAIModel(settings.openaiModel));
    }
    if (settings.openaiConnected && !openaiStatus.connected) {
      setOpenaiStatus({
        connected: true,
        maskedKey: settings.openaiMaskedKey || '',
        source: 'user',
      });
    }
  }, [settings]);

  // Slack OAuth state
  const [slackConfigured, setSlackConfigured] = useState(true);
  const [slackStatus, setSlackStatus] = useState<{
    connected: boolean;
    workspaceName: string;
    channelName: string;
  }>({
    connected: false,
    workspaceName: '',
    channelName: '',
  });
  const [slackConnecting, setSlackConnecting] = useState(false);
  const [slackMessage, setSlackMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Make.com webhook state
  const [makeWebhookUrl, setMakeWebhookUrl] = useState(settings?.makeWebhookUrl || '');
  const [makeNotifyOnAnalysis, setMakeNotifyOnAnalysis] = useState(
    Boolean(settings?.makeNotifyOnAnalysis),
  );
  const [makeSaving, setMakeSaving] = useState(false);
  const [makeMessage, setMakeMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const refreshServerIntegrations = async () => {
    try {
      const token = await getIdToken();

      if (isViteSessionToken(token)) {
        const localOa = viteGetOpenAIStatus(user.uid);
        setOpenaiStatus({
          connected: localOa.connected,
          maskedKey: localOa.maskedKey,
          source: localOa.source,
        });
        setOpenaiModel(normalizeOpenAIModel(localOa.model));
      } else {
        try {
          const oaRes = await fetch('/api/integrations/openai/status', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (oaRes.ok && !isApiUnavailableResponse(oaRes)) {
            const oa = (await oaRes.json()) as {
              connected: boolean;
              maskedKey: string;
              model: string;
              source: string;
            };
            setOpenaiStatus({
              connected: oa.connected,
              maskedKey: oa.maskedKey,
              source: oa.source,
            });
            if (oa.model) setOpenaiModel(normalizeOpenAIModel(oa.model));
          } else {
            const localOa = viteGetOpenAIStatus(user.uid);
            setOpenaiStatus({
              connected: localOa.connected,
              maskedKey: localOa.maskedKey,
              source: localOa.source,
            });
            setOpenaiModel(normalizeOpenAIModel(localOa.model));
          }
        } catch {
          const localOa = viteGetOpenAIStatus(user.uid);
          setOpenaiStatus({
            connected: localOa.connected,
            maskedKey: localOa.maskedKey,
            source: localOa.source,
          });
          setOpenaiModel(normalizeOpenAIModel(localOa.model));
        }
      }

      try {
        const slRes = await fetch('/api/oauth/slack/status', { credentials: 'include' });
        if (slRes.ok && !isApiUnavailableResponse(slRes)) {
          const sl = (await slRes.json()) as {
            configured: boolean;
            connected: boolean;
            workspaceName: string;
            channelName: string;
          };
          setSlackConfigured(sl.configured);
          setSlackStatus({
            connected: sl.connected,
            workspaceName: sl.workspaceName,
            channelName: sl.channelName,
          });
          onSlackStatusChange(sl.connected);
        } else {
          setSlackConfigured(false);
        }
      } catch {
        setSlackConfigured(false);
      }
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    void refreshServerIntegrations();
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setSlackConnecting(false);
        setSlackMessage({ type: 'ok', text: 'Slack workspace authorized and connected.' });
        void refreshServerIntegrations();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setSlackConnecting(false);
        setSlackMessage({
          type: 'err',
          text: event.data.error || 'Slack authorization was not completed.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, []);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountSaving(true);
    setAccountFeedback(null);
    try {
      await updateUserProfile(user.uid, {
        displayName,
        companyName,
        roleTitle,
        teamStatus,
      });
      onProfileUpdated({
        displayName: displayName.trim().slice(0, 120),
        companyName: companyName.trim().slice(0, 160),
        roleTitle: roleTitle.trim().slice(0, 80),
        teamStatus: teamStatus.trim().slice(0, 60),
      });
      setAccountFeedback({ type: 'ok', text: 'Profile and account settings saved.' });
    } catch (err) {
      setAccountFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save account details.',
      });
    } finally {
      setAccountSaving(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user.email) return;
    setAccountFeedback(null);
    try {
      await sendPasswordResetEmail(auth, user.email);
      setAccountFeedback({
        type: 'ok',
        text: `Password reset instructions sent to ${user.email}.`,
      });
    } catch (err) {
      setAccountFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send password reset email.',
      });
    }
  };

  const handleConnectOpenAI = async (e: FormEvent) => {
    e.preventDefault();
    setOpenaiMessage(null);
    setOpenaiLoading(true);
    try {
      const token = await getIdToken();
      const normalizedModel = normalizeOpenAIModel(openaiModel);
      let result: { connected?: boolean; maskedKey?: string; model?: string; source?: string };

      if (isViteSessionToken(token)) {
        result = await viteConnectOpenAI(user.uid, {
          apiKey: openaiKeyInput,
          model: normalizedModel,
        });
      } else {
        let resp: Response | null = null;
        try {
          resp = await fetch('/api/integrations/openai/connect', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ apiKey: openaiKeyInput, model: normalizedModel }),
          });
        } catch {
          resp = null;
        }

        if (!resp || isApiUnavailableResponse(resp)) {
          result = await viteConnectOpenAI(user.uid, {
            apiKey: openaiKeyInput,
            model: normalizedModel,
          });
        } else {
          const data = (await resp.json()) as {
            connected?: boolean;
            maskedKey?: string;
            model?: string;
            source?: string;
            error?: string;
          };
          if (!resp.ok || !data.connected) {
            throw new Error(data.error || 'Unable to verify OpenAI API key.');
          }
          result = data;
        }
      }

      setOpenaiKeyInput('');
      setOpenaiStatus({
        connected: true,
        maskedKey: result.maskedKey || '',
        source: result.source || 'user',
      });
      setOpenaiModel(normalizeOpenAIModel(result.model || normalizedModel));
      await saveIntegrationSettings(user.uid, {
        openaiConnected: true,
        openaiMaskedKey: result.maskedKey || '',
        openaiModel: normalizeOpenAIModel(result.model || normalizedModel),
      });
      setOpenaiMessage({
        type: 'ok',
        text: 'OpenAI API key verified and saved to your account.',
      });
    } catch (err) {
      setOpenaiMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'OpenAI connection failed.',
      });
    } finally {
      setOpenaiLoading(false);
    }
  };

  const handleModelChange = async (nextRawModel: string) => {
    const nextModel = normalizeOpenAIModel(nextRawModel);
    setOpenaiModel(nextModel);
    if (!openaiStatus.connected) return;

    setOpenaiMessage(null);
    try {
      const token = await getIdToken();
      if (isViteSessionToken(token)) {
        viteUpdateOpenAIModel(user.uid, nextModel);
      } else {
        try {
          const resp = await fetch('/api/integrations/openai/model', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ model: nextModel }),
          });
          if (isApiUnavailableResponse(resp)) {
            viteUpdateOpenAIModel(user.uid, nextModel);
          }
        } catch {
          viteUpdateOpenAIModel(user.uid, nextModel);
        }
      }
      await saveIntegrationSettings(user.uid, { openaiModel: nextModel });
      setOpenaiMessage({
        type: 'ok',
        text: `Active model switched to ${nextModel}.`,
      });
    } catch (err) {
      setOpenaiMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update model selection.',
      });
    }
  };

  const handleTestOpenAI = async () => {
    setOpenaiMessage(null);
    setOpenaiLoading(true);
    try {
      const token = await getIdToken();
      if (isViteSessionToken(token)) {
        const res = await viteTestOpenAI(user.uid);
        setOpenaiMessage({ type: 'ok', text: res.message });
        return;
      }

      let resp: Response | null = null;
      try {
        resp = await fetch('/api/integrations/openai/test', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        resp = null;
      }

      if (!resp || isApiUnavailableResponse(resp)) {
        const res = await viteTestOpenAI(user.uid);
        setOpenaiMessage({ type: 'ok', text: res.message });
        return;
      }

      const data = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Connection test failed.');
      setOpenaiMessage({ type: 'ok', text: data.message || 'Connection verified.' });
    } catch (err) {
      setOpenaiMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setOpenaiLoading(false);
    }
  };

  const handleDisconnectOpenAI = async () => {
    setOpenaiMessage(null);
    setOpenaiLoading(true);
    try {
      const token = await getIdToken();
      if (isViteSessionToken(token)) {
        viteDisconnectOpenAI(user.uid);
      } else {
        try {
          const resp = await fetch('/api/integrations/openai', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (isApiUnavailableResponse(resp)) {
            viteDisconnectOpenAI(user.uid);
          }
        } catch {
          viteDisconnectOpenAI(user.uid);
        }
      }
      setOpenaiStatus({ connected: false, maskedKey: '', source: 'none' });
      await saveIntegrationSettings(user.uid, {
        openaiConnected: false,
        openaiMaskedKey: '',
      });
      setOpenaiMessage({ type: 'ok', text: 'OpenAI API key removed from your account.' });
    } finally {
      setOpenaiLoading(false);
    }
  };

  const handleConnectSlack = async () => {
    setSlackMessage(null);
    setSlackConnecting(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/oauth/slack/url', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (isApiUnavailableResponse(resp)) {
        throw new Error('Slack OAuth requires a running backend server.');
      }
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Slack OAuth is not configured.');
      }

      const popup = window.open(data.url, 'slack_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setSlackConnecting(false);
        setSlackMessage({
          type: 'err',
          text: 'Please allow popups for this site to authorize Slack.',
        });
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setSlackConnecting(false);
        await refreshServerIntegrations();
      }, 500);
    } catch (err) {
      setSlackConnecting(false);
      setSlackMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to start Slack authorization.',
      });
    }
  };

  const handleDisconnectSlack = async () => {
    setSlackMessage(null);
    try {
      await fetch('/api/oauth/slack/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore if backend unavailable
    }
    setSlackStatus({ connected: false, workspaceName: '', channelName: '' });
    onSlackStatusChange(false);
    await saveIntegrationSettings(user.uid, {
      slackConnected: false,
      slackWorkspaceName: '',
      slackChannelName: '',
    });
    setSlackMessage({ type: 'ok', text: 'Slack workspace disconnected.' });
  };

  const handleSaveMake = async (e: FormEvent) => {
    e.preventDefault();
    setMakeMessage(null);
    setMakeSaving(true);
    try {
      await saveIntegrationSettings(user.uid, {
        makeWebhookUrl: makeWebhookUrl.trim(),
        makeNotifyOnAnalysis,
      });
      setMakeMessage({ type: 'ok', text: 'Automation webhook preferences saved.' });
    } catch (err) {
      setMakeMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save webhook settings.',
      });
    } finally {
      setMakeSaving(false);
    }
  };

  const handleTestMake = async () => {
    setMakeMessage(null);
    setMakeSaving(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/integrations/make/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          webhookUrl: makeWebhookUrl.trim(),
          payload: { event: 'carbonflow.webhook_test', userEmail: user.email },
        }),
      });
      if (isApiUnavailableResponse(resp)) {
        throw new Error('Live webhook dispatch requires a backend server. Preferences are saved.');
      }
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Webhook test failed.');
      setMakeMessage({ type: 'ok', text: 'Test event delivered to Make.com webhook.' });
    } catch (err) {
      setMakeMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Webhook test failed.',
      });
    } finally {
      setMakeSaving(false);
    }
  };

  const providers = Array.isArray(user.providerData) ? user.providerData : [];
  const isGoogleAccount = providers.some((p) => p.providerId === 'google.com');
  const isPasswordAccount = providers.some((p) => p.providerId === 'password');
  const authProviderLabel = isGoogleAccount
    ? 'Google Account (OAuth)'
    : isPasswordAccount
      ? 'Email & Password'
      : 'Workspace Credentials';

  const inputClass =
    'w-full px-3.5 py-2 text-sm bg-white dark:bg-[#081A11] text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      <div className="pb-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
          Settings
        </h1>
        <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
          Profile, workspace appearance, API credentials, and team notifications.
        </p>
      </div>

      {/* Account & Profile Management */}
      <section className="grid lg:grid-cols-12 gap-6 py-6 border-t border-[#E2E6DF] dark:border-[#163B27]">
        <div className="lg:col-span-4 space-y-2">
          <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
            Account & profile
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
            Manage your workspace identity, role assignment, and sign-in method for{' '}
            <span className="font-medium text-[#111827] dark:text-[#ECFDF5]">{user.email}</span>.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#166534]/40 dark:border-[#4ADE80]/40 bg-[#ECFDF5] dark:bg-[#143624] text-[#166534] dark:text-[#4ADE80] font-medium">
              <ShieldCheck className="w-3 h-3" />
              <span>{authProviderLabel}</span>
            </span>
            {user.emailVerified && (
              <span className="px-2 py-0.5 rounded border border-[#DCE2D9] dark:border-[#1E4D34] text-[#4B5563] dark:text-[#A7C4B5] font-medium">
                Verified
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6">
          {accountFeedback && (
            <div
              className={`mb-4 p-3 rounded-lg border text-xs ${
                accountFeedback.type === 'ok'
                  ? 'bg-[#ECFDF5] dark:bg-[#143624] border-[#A7F3D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80]'
                  : 'bg-[#FEF2F2] dark:bg-[#3F1515]/80 border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {accountFeedback.text}
            </div>
          )}

          <form onSubmit={handleSaveAccount} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={120}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                  Organization
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Your company name"
                  maxLength={160}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                  Role in team
                </label>
                <select
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className={inputClass}
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                  Availability status
                </label>
                <select
                  value={teamStatus}
                  onChange={(e) => setTeamStatus(e.target.value)}
                  className={inputClass}
                >
                  {TEAM_STATUS_OPTIONS.map((statusOption) => (
                    <option key={statusOption} value={statusOption}>
                      {statusOption}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF1EC] dark:border-[#163B27]">
              <div className="flex items-center gap-4">
                {isPasswordAccount && (
                  <button
                    type="button"
                    onClick={handleSendPasswordReset}
                    className="text-xs font-medium text-[#166534] dark:text-[#4ADE80] hover:underline cursor-pointer"
                  >
                    Send password reset email
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer"
                >
                  Sign out
                </button>
              </div>

              <button
                type="submit"
                disabled={accountSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] disabled:opacity-50 cursor-pointer"
              >
                {accountSaving ? 'Saving...' : 'Save profile'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Workspace Appearance */}
      <section className="grid lg:grid-cols-12 gap-6 py-6 border-t border-[#E2E6DF] dark:border-[#163B27]">
        <div className="lg:col-span-4 space-y-1">
          <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
            Appearance
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
            Switch between daylight editorial mode and Dark Forest Green workspace surfaces.
          </p>
        </div>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6">
          <div className="grid sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onSetTheme('light')}
              className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                theme === 'light'
                  ? 'border-[#0B2B1C] bg-white/90 ring-2 ring-[#166534]/15'
                  : 'glass-subtle hover:border-[#166534]/40'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Sun className="w-4 h-4 text-[#166534] dark:text-[#4ADE80]" />
                  <span className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    Light mode
                  </span>
                </div>
                {theme === 'light' && (
                  <span className="px-2 py-0.5 text-[10px] font-medium rounded border border-[#166534] text-[#166534]">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                Crisp neutral surfaces designed for daylight spreadsheet and contract reviews.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSetTheme('dark-green')}
              className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                theme === 'dark-green'
                  ? 'border-[#4ADE80] bg-[#081A11] ring-2 ring-[#4ADE80]/20'
                  : 'border-[#E2E6DF] dark:border-[#163B27] bg-[#0B2216]/5 hover:border-[#166534]/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Moon className="w-4 h-4 text-[#166534] dark:text-[#4ADE80]" />
                  <span className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
                    Dark Forest Green
                  </span>
                </div>
                {theme === 'dark-green' && (
                  <span className="px-2 py-0.5 text-[10px] font-medium rounded border border-[#4ADE80] text-[#4ADE80]">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                Deep evergreen surfaces with emerald contrast tailored for low-glare sessions.
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* OpenAI Integration */}
      <section className="grid lg:grid-cols-12 gap-6 py-6 border-t border-[#E2E6DF] dark:border-[#163B27]">
        <div className="lg:col-span-4 space-y-1.5">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
              OpenAI document analysis
            </h2>
            <span
              className={`text-xs font-medium ${
                openaiStatus.connected
                  ? 'text-[#166534] dark:text-[#4ADE80]'
                  : 'text-[#6B7280] dark:text-[#8FB8A2]'
              }`}
            >
              · {openaiStatus.connected ? 'Connected' : 'Not connected'}
            </span>
          </div>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
            Connect an OpenAI API key to extract credit volumes and contract clauses from unstructured PDFs, DOCX files, and certificate images.
          </p>
        </div>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6">
          {openaiMessage && (
            <div
              role="status"
              className={`mb-4 p-3 rounded-lg border text-xs ${
                openaiMessage.type === 'ok'
                  ? 'bg-[#ECFDF5] dark:bg-[#143624] border-[#A7F3D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80]'
                  : 'bg-[#FEF2F2] dark:bg-[#3F1515]/80 border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {openaiMessage.text}
            </div>
          )}

          {openaiStatus.connected ? (
            <div className="p-4 rounded-xl glass-subtle space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#166534] dark:text-[#4ADE80] shrink-0" />
                  <div>
                    <p className="text-xs font-medium text-[#111827] dark:text-[#ECFDF5]">
                      {openaiStatus.source === 'environment'
                        ? 'Environment OpenAI key active'
                        : 'Saved in account'}
                    </p>
                    <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] mt-0.5 tabular-nums">
                      {openaiStatus.maskedKey}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="OpenAI model"
                    value={openaiModel}
                    onChange={(e) => void handleModelChange(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-white dark:bg-[#0B2216] text-[#111827] dark:text-[#ECFDF5] border border-[#D4DDD1] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
                  >
                    {OPENAI_MODEL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleTestOpenAI}
                    disabled={openaiLoading}
                    className="px-3 py-1.5 text-xs font-medium text-[#111827] dark:text-[#ECFDF5] bg-white dark:bg-[#0B2216] border border-[#D4DDD1] dark:border-[#1E4D34] rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#143624] disabled:opacity-50 cursor-pointer"
                  >
                    {openaiLoading ? 'Testing...' : 'Test connection'}
                  </button>
                  {openaiStatus.source !== 'environment' && (
                    <button
                      type="button"
                      onClick={handleDisconnectOpenAI}
                      disabled={openaiLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] bg-white dark:bg-[#0B2216] border border-[#FECACA] dark:border-[#991B1B] rounded-lg hover:bg-[#FEF2F2] dark:hover:bg-[#3F1515]/50 cursor-pointer"
                    >
                      <Unplug className="w-3.5 h-3.5" />
                      <span>Remove key</span>
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                This key remains stored in your account across sign-ins until you click Remove key.
              </p>
            </div>
          ) : (
            <form onSubmit={handleConnectOpenAI} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                    OpenAI API key
                  </label>
                  <div className="relative">
                    <input
                      type={showKeyInput ? 'text' : 'password'}
                      required
                      value={openaiKeyInput}
                      onChange={(e) => setOpenaiKeyInput(e.target.value)}
                      placeholder="sk-..."
                      className={`${inputClass} pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyInput((prev) => !prev)}
                      aria-label={showKeyInput ? 'Hide API key' : 'Show API key'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer"
                    >
                      {showKeyInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                    Model
                  </label>
                  <select
                    value={openaiModel}
                    onChange={(e) => setOpenaiModel(e.target.value)}
                    className={inputClass}
                  >
                    {OPENAI_MODEL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                  Once verified, your API key stays saved in your account until you remove it.
                </p>
                <button
                  type="submit"
                  disabled={openaiLoading || !openaiKeyInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {openaiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>Save & connect</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Slack Integration */}
      <section className="grid lg:grid-cols-12 gap-6 py-6 border-t border-[#E2E6DF] dark:border-[#163B27]">
        <div className="lg:col-span-4 space-y-1.5">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
              Slack alerts
            </h2>
            <span
              className={`text-xs font-medium ${
                slackStatus.connected
                  ? 'text-[#166534] dark:text-[#4ADE80]'
                  : 'text-[#6B7280] dark:text-[#8FB8A2]'
              }`}
            >
              · {slackStatus.connected ? 'Connected' : slackConfigured ? 'Not connected' : 'Unconfigured'}
            </span>
          </div>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
            Authorize a Slack workspace channel to share concise project forecast summaries and shortfall alerts.
          </p>
        </div>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6">
          {slackMessage && (
            <div
              role="status"
              className={`mb-4 p-3 rounded-lg border text-xs ${
                slackMessage.type === 'ok'
                  ? 'bg-[#ECFDF5] dark:bg-[#143624] border-[#A7F3D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80]'
                  : 'bg-[#FEF2F2] dark:bg-[#3F1515]/80 border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {slackMessage.text}
            </div>
          )}

          {slackStatus.connected ? (
            <div className="p-4 rounded-xl glass-subtle flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#111827] dark:text-[#ECFDF5]">
                  {slackStatus.workspaceName}
                </p>
                <p className="text-xs text-[#4B5563] dark:text-[#A7C4B5] mt-0.5">
                  Channel: {slackStatus.channelName || 'Authorized channel'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDisconnectSlack}
                className="px-3 py-1.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] bg-white dark:bg-[#0B2216] border border-[#FECACA] dark:border-[#991B1B] rounded-lg hover:bg-[#FEF2F2] dark:hover:bg-[#3F1515]/50 cursor-pointer"
              >
                Disconnect Slack
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {!slackConfigured && (
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
                  To enable Slack authorization, add{' '}
                  <span className="font-medium text-[#111827] dark:text-[#ECFDF5]">SLACK_CLIENT_ID</span> and{' '}
                  <span className="font-medium text-[#111827] dark:text-[#ECFDF5]">SLACK_CLIENT_SECRET</span> in Secrets, and register{' '}
                  <span className="font-medium text-[#111827] dark:text-[#ECFDF5] break-all">
                    {`${window.location.origin}/auth/callback`}
                  </span>{' '}
                  as your Slack Redirect URL.
                </p>
              )}
              <button
                type="button"
                onClick={handleConnectSlack}
                disabled={slackConnecting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] disabled:opacity-50 cursor-pointer"
              >
                {slackConnecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{slackConnecting ? 'Waiting for authorization...' : 'Connect Slack'}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Make.com Webhook Compatibility */}
      <section className="grid lg:grid-cols-12 gap-6 py-6 border-t border-[#E2E6DF] dark:border-[#163B27]">
        <div className="lg:col-span-4 space-y-1">
          <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
            Automation webhook (Make.com)
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] leading-relaxed">
            Optionally trigger a Make.com scenario whenever a project forecast is confirmed.
          </p>
        </div>

        <div className="lg:col-span-8 glass-surface rounded-2xl p-6">
          {makeMessage && (
            <div
              role="status"
              className={`mb-4 p-3 rounded-lg border text-xs ${
                makeMessage.type === 'ok'
                  ? 'bg-[#ECFDF5] dark:bg-[#143624] border-[#A7F3D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80]'
                  : 'bg-[#FEF2F2] dark:bg-[#3F1515]/80 border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {makeMessage.text}
            </div>
          )}

          <form onSubmit={handleSaveMake} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5">
                Make.com HTTPS webhook URL
              </label>
              <input
                type="url"
                value={makeWebhookUrl}
                onChange={(e) => setMakeWebhookUrl(e.target.value)}
                placeholder="https://hook.us1.make.com/..."
                maxLength={500}
                className={inputClass}
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#374151] dark:text-[#D1FAE5] cursor-pointer">
              <input
                type="checkbox"
                checked={makeNotifyOnAnalysis}
                onChange={(e) => setMakeNotifyOnAnalysis(e.target.checked)}
                className="rounded border-[#D1D5DB] dark:border-[#1E4D34] text-[#0B2B1C] dark:text-[#4ADE80] focus:ring-[#166534]"
              />
              <span>Send forecast event automatically when a forecast is confirmed</span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {makeWebhookUrl.trim() && (
                <button
                  type="button"
                  onClick={handleTestMake}
                  disabled={makeSaving}
                  className="px-3.5 py-2 text-xs font-medium text-[#374151] dark:text-[#ECFDF5] bg-white dark:bg-[#081A11] border border-[#D4DDD1] dark:border-[#1E4D34] rounded-lg hover:bg-[#F7F8F5] dark:hover:bg-[#143624] cursor-pointer"
                >
                  Send test event
                </button>
              )}
              <button
                type="submit"
                disabled={makeSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] disabled:opacity-50 cursor-pointer"
              >
                {makeSaving ? 'Saving...' : 'Save webhook'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </motion.div>
  );
}
