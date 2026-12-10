import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { MotionConfig } from 'motion/react';
import { AppShell, type AppDestination } from './components/AppShell.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ForecastsPage } from './components/ForecastsPage.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { NewProjectModal } from './components/NewProjectModal.tsx';
import { OverviewDashboard } from './components/OverviewDashboard.tsx';
import { ProjectDetail } from './components/ProjectDetail.tsx';
import { ProjectsList } from './components/ProjectsList.tsx';
import { SettingsPage } from './components/SettingsPage.tsx';
import { StatisticsPage } from './components/StatisticsPage.tsx';
import {
  clearLocalAuthSession,
  getLocalSessionToken,
  type LocalSessionUser,
} from './lib/authSession.ts';
import { OperationType, auth, db, handleFirestoreError } from './lib/firebase.ts';
import {
  createProject,
  deleteProjectRecord,
  ensureUserProfile,
  getIntegrationSettings,
  subscribeUserProjects,
} from './lib/firestoreService.ts';
import { useWorkspaceTheme } from './lib/theme.ts';
import type { CarbonProject, IntegrationSettings, UserProfile } from './types/carbonflow.ts';

type RootView = 'landing' | 'auth' | 'app';

function CarbonFlowApp() {
  const { theme, setTheme, toggleTheme } = useWorkspaceTheme();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalSessionUser | null>(null);
  const [view, setView] = useState<RootView>('landing');
  const [destination, setDestination] = useState<AppDestination>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [integrationSettings, setIntegrationSettings] = useState<IntegrationSettings | null>(null);
  const [slackConnected, setSlackConnected] = useState(false);
  const [projects, setProjects] = useState<CarbonProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const activeUser: User | null = useMemo(() => {
    if (localUser) {
      return {
        uid: localUser.uid,
        email: localUser.email,
        displayName: localUser.displayName,
        emailVerified: true,
        providerData: [],
      } as unknown as User;
    }
    return firebaseUser;
  }, [localUser, firebaseUser]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);

      if (getLocalSessionToken()) {
        return;
      }

      if (fbUser && fbUser.emailVerified) {
        setView((prev) => (prev === 'auth' ? 'app' : prev));
      } else if (fbUser && !fbUser.emailVerified) {
        setView('auth');
      } else {
        setProjects([]);
        setProfile(null);
        setIntegrationSettings(null);
        setSelectedProjectId(null);
        setView((prev) => (prev === 'app' ? 'landing' : prev));
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const isLocal = Boolean(localUser && getLocalSessionToken());
    if (!isLocal && (!authReady || !firebaseUser || !firebaseUser.emailVerified)) {
      setProjectsLoading(false);
      return;
    }

    if (!activeUser) {
      setProjectsLoading(false);
      return;
    }

    setProjectsLoading(true);
    setFirestoreError(null);

    let cancelled = false;

    const unsubProjects = subscribeUserProjects(
      activeUser.uid,
      (list) => {
        if (!cancelled) {
          setProjects(list);
          setProjectsLoading(false);
        }
      },
      (err) => {
        if (!cancelled) {
          setFirestoreError(err.message);
          setProjectsLoading(false);
        }
      },
    );

    let unsubSettings: (() => void) | undefined;

    if (isLocal) {
      void Promise.all([
        ensureUserProfile(activeUser).then((p) => {
          if (!cancelled) setProfile(p);
        }),
        getIntegrationSettings(activeUser.uid).then((s) => {
          if (!cancelled && s) setIntegrationSettings(s);
        }),
      ]).catch((err) => {
        if (!cancelled) console.error(err);
      });
    } else {
      const settingsPath = `users/${activeUser.uid}/settings/integrations`;
      unsubSettings = onSnapshot(
        doc(db, 'users', activeUser.uid, 'settings', 'integrations'),
        (snap) => {
          if (!cancelled && snap.exists()) {
            setIntegrationSettings(snap.data() as IntegrationSettings);
          }
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, settingsPath);
          } catch (wrapped) {
            console.error(wrapped);
          }
        },
      );

      void ensureUserProfile(activeUser)
        .then((userProfile) => {
          if (!cancelled) setProfile(userProfile);
        })
        .catch((err) => {
          if (!cancelled) {
            console.error(err);
          }
        });
    }

    void fetch('/api/oauth/slack/status', { credentials: 'include' })
      .then(async (slResp) => {
        if (!slResp.ok || !(slResp.headers.get('content-type') || '').includes('application/json')) {
          return;
        }
        const slData = (await slResp.json()) as { connected?: boolean };
        if (!cancelled) setSlackConnected(Boolean(slData.connected));
      })
      .catch(() => {
        // Non-blocking status check
      });

    return () => {
      cancelled = true;
      unsubProjects();
      if (unsubSettings) unsubSettings();
    };
  }, [authReady, activeUser?.uid, activeUser?.emailVerified, localUser]);

  const getIdToken = async (): Promise<string> => {
    const localToken = getLocalSessionToken();
    if (localToken) return localToken;
    if (!auth.currentUser) throw new Error('Session expired. Please sign in again.');
    return auth.currentUser.getIdToken();
  };

  const handleGetStarted = () => {
    if (activeUser && activeUser.emailVerified) {
      setView('app');
      setDestination('overview');
    } else {
      setView('auth');
    }
  };

  const handleSignOut = async () => {
    clearLocalAuthSession();
    setLocalUser(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setProjects([]);
    setProfile(null);
    setIntegrationSettings(null);
    setView('landing');
    setDestination('overview');
    setSelectedProjectId(null);
  };

  const handleCreateProject = async (input: {
    name: string;
    location: string;
    projectType: string;
  }) => {
    if (!activeUser) return;
    const newId = await createProject({
      ownerId: activeUser.uid,
      name: input.name,
      location: input.location,
      projectType: input.projectType,
    });
    setNewProjectOpen(false);
    setDestination('projects');
    setSelectedProjectId(newId);
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteProjectRecord(projectId);
    if (selectedProjectId === projectId) {
      setSelectedProjectId(null);
    }
  };

  const handleSelectProject = (projectId: string) => {
    setDestination('projects');
    setSelectedProjectId(projectId);
  };

  const handleProfileUpdated = (updates: Partial<UserProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  if (!authReady && !localUser) {
    return (
      <div className="min-h-screen bg-canopy-mesh flex items-center justify-center">
        <div className="text-sm text-[#6B7280] dark:text-[#8FB8A2]">Loading CarbonFlow...</div>
      </div>
    );
  }

  if (view === 'landing') {
    return (
      <LandingPage
        isAuthenticated={Boolean(activeUser && activeUser.emailVerified)}
        onGetStarted={handleGetStarted}
        onSignIn={handleGetStarted}
      />
    );
  }

  if (view === 'auth' || !activeUser || !activeUser.emailVerified) {
    return (
      <AuthPage
        currentUser={activeUser}
        onBackToLanding={() => setView('landing')}
        onVerifiedSuccess={() => {
          setView('app');
          setDestination('overview');
        }}
        onLocalSessionLogin={(sessionUser) => {
          setLocalUser(sessionUser);
          setView('app');
          setDestination('overview');
        }}
      />
    );
  }

  const activeProject =
    selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

  return (
    <>
      <AppShell
        user={activeUser}
        profile={profile}
        theme={theme}
        activeDestination={destination}
        breadcrumbDetail={destination === 'projects' && activeProject ? activeProject.name : null}
        onClearBreadcrumbDetail={() => setSelectedProjectId(null)}
        onNavigate={(dest) => {
          setDestination(dest);
          if (dest !== 'projects') setSelectedProjectId(null);
        }}
        onNewProject={() => setNewProjectOpen(true)}
        onToggleTheme={toggleTheme}
        onSignOut={handleSignOut}
      >
        {firestoreError && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-[#FEF2F2] dark:bg-[#3F1515]/80 border border-[#FECACA] dark:border-[#991B1B] text-xs text-[#991B1B] dark:text-[#FCA5A5]"
          >
            Unable to sync workspace data: {firestoreError}
          </div>
        )}

        {destination === 'overview' && (
          <OverviewDashboard
            projects={projects}
            loading={projectsLoading}
            onNewProject={() => setNewProjectOpen(true)}
            onSelectProject={handleSelectProject}
          />
        )}

        {destination === 'projects' &&
          (activeProject ? (
            <ProjectDetail
              key={activeProject.id}
              project={activeProject}
              integrationSettings={integrationSettings}
              slackConnected={slackConnected}
              getIdToken={getIdToken}
              onBack={() => setSelectedProjectId(null)}
              onOpenSettings={() => {
                setSelectedProjectId(null);
                setDestination('settings');
              }}
            />
          ) : (
            <ProjectsList
              projects={projects}
              loading={projectsLoading}
              onNewProject={() => setNewProjectOpen(true)}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onDeleteProject={handleDeleteProject}
            />
          ))}

        {destination === 'forecasts' && (
          <ForecastsPage
            projects={projects}
            loading={projectsLoading}
            onNewProject={() => setNewProjectOpen(true)}
            onSelectProject={handleSelectProject}
          />
        )}

        {destination === 'statistics' && (
          <StatisticsPage
            projects={projects}
            loading={projectsLoading}
            onSelectProject={handleSelectProject}
            onNewProject={() => setNewProjectOpen(true)}
          />
        )}

        {destination === 'settings' && (
          <SettingsPage
            user={activeUser}
            profile={profile}
            settings={integrationSettings}
            theme={theme}
            onSetTheme={setTheme}
            getIdToken={getIdToken}
            onProfileUpdated={handleProfileUpdated}
            onSignOut={handleSignOut}
            onSlackStatusChange={setSlackConnected}
          />
        )}
      </AppShell>

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateProject}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <CarbonFlowApp />
      </MotionConfig>
    </ErrorBoundary>
  );
}
