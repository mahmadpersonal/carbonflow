import type { ReactNode } from 'react';
import {
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Moon,
  PieChart,
  Plus,
  Settings,
  Sun,
  TrendingUp,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import type { WorkspaceTheme } from '../lib/theme.ts';
import type { UserProfile } from '../types/carbonflow.ts';
import { BrandMark } from './BrandMark.tsx';
import { MobileWorkspaceShell } from './MobileWorkspaceShell.tsx';

export type AppDestination = 'overview' | 'projects' | 'forecasts' | 'statistics' | 'settings';

interface AppShellProps {
  user: User;
  profile: UserProfile | null;
  theme: WorkspaceTheme;
  activeDestination: AppDestination;
  breadcrumbDetail?: string | null;
  onClearBreadcrumbDetail?: () => void;
  onNavigate: (dest: AppDestination) => void;
  onNewProject: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

const PRIMARY_NAV_ITEMS: { id: AppDestination; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'forecasts', label: 'Forecasts', icon: TrendingUp },
  { id: 'statistics', label: 'Statistics', icon: PieChart },
];

const SYSTEM_NAV_ITEMS: { id: AppDestination; label: string; icon: typeof Settings }[] = [
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DESTINATION_LABELS: Record<AppDestination, string> = {
  overview: 'Dashboard',
  projects: 'Projects',
  forecasts: 'Forecasts',
  statistics: 'Statistics',
  settings: 'Settings',
};

export function AppShell({
  user,
  profile,
  theme,
  activeDestination,
  breadcrumbDetail,
  onClearBreadcrumbDetail,
  onNavigate,
  onNewProject,
  onToggleTheme,
  onSignOut,
  children,
}: AppShellProps) {
  const displayName = profile?.displayName || user.displayName || 'CarbonFlow User';
  const userInitial = (displayName || user.email || 'U').charAt(0).toUpperCase();
  const roleTitle = profile?.roleTitle || 'Sustainability Lead';
  const teamStatus = profile?.teamStatus || 'Active';

  return (
    <div className="min-h-screen bg-[#F7F8F5] dark:bg-[#06160E] bg-canopy-mesh text-[#111827] dark:text-[#ECFDF5] flex flex-col lg:flex-row transition-colors duration-200">
      {/* Dedicated Mobile Interface */}
      <MobileWorkspaceShell
        user={user}
        profile={profile}
        theme={theme}
        activeDestination={activeDestination}
        breadcrumbDetail={breadcrumbDetail}
        onClearBreadcrumbDetail={onClearBreadcrumbDetail}
        onNavigate={onNavigate}
        onNewProject={onNewProject}
        onToggleTheme={onToggleTheme}
        onSignOut={onSignOut}
      />

      {/* Desktop Frosted Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white/80 dark:bg-[#0B2216]/78 backdrop-blur-xl border-r border-[#E2E6DF]/85 dark:border-[#163B27]/90">
        <div className="h-16 px-5 flex items-center border-b border-[#EEF1EC]/80 dark:border-[#163B27]/80">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#166534] rounded"
          >
            <BrandMark />
          </button>
        </div>

        <nav
          className="flex-1 px-3 py-5 flex flex-col justify-between"
          aria-label="Primary navigation"
        >
          <div className="space-y-1">
            <p className="px-3.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF] dark:text-[#6B9E82]">
              Workspace
            </p>
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeDestination === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white dark:text-[#ECFDF5]'
                      : 'text-[#4B5563] dark:text-[#A7C4B5] hover:bg-[#F3F4F6]/70 dark:hover:bg-[#143624]/60 hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktopNavIndicator"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#0B2B1C] dark:bg-[#166534] shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 w-4 h-4 shrink-0" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1 pt-4 border-t border-[#EEF1EC]/80 dark:border-[#163B27]/80">
            <p className="px-3.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF] dark:text-[#6B9E82]">
              Account
            </p>
            {SYSTEM_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeDestination === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white dark:text-[#ECFDF5]'
                      : 'text-[#4B5563] dark:text-[#A7C4B5] hover:bg-[#F3F4F6]/70 dark:hover:bg-[#143624]/60 hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktopNavIndicator"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#0B2B1C] dark:bg-[#166534] shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 w-4 h-4 shrink-0" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-3 border-t border-[#EEF1EC]/80 dark:border-[#163B27]/80 space-y-2">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="w-full text-left flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-[#FAFBF9]/80 dark:hover:bg-[#143624]/70 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#0B2B1C] dark:text-[#4ADE80] flex items-center justify-center text-xs font-semibold shrink-0">
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#111827] dark:text-[#ECFDF5] truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-[#166534] dark:text-[#4ADE80] truncate">
                {roleTitle} · {teamStatus}
              </p>
              <p className="text-[10px] text-[#6B7280] dark:text-[#8FB8A2] truncate">
                {user.email}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#4B5563] dark:text-[#A7C4B5] rounded-lg hover:bg-[#F3F4F6]/70 dark:hover:bg-[#143624]/60 hover:text-[#111827] dark:hover:text-[#ECFDF5] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Frosted Glass Top Bar */}
        <div className="hidden lg:flex sticky top-0 z-20 h-16 bg-white/75 dark:bg-[#0B2216]/75 backdrop-blur-xl border-b border-[#E2E6DF]/80 dark:border-[#163B27]/85 px-8 items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#8FB8A2] min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="hover:text-[#111827] dark:hover:text-[#ECFDF5] transition-colors cursor-pointer"
            >
              Workspace
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF] dark:text-[#6B9E82] shrink-0" />
            <button
              type="button"
              onClick={() => {
                if (breadcrumbDetail && onClearBreadcrumbDetail) {
                  onClearBreadcrumbDetail();
                } else {
                  onNavigate(activeDestination);
                }
              }}
              className={`transition-colors cursor-pointer ${
                breadcrumbDetail
                  ? 'hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                  : 'font-medium text-[#111827] dark:text-[#ECFDF5]'
              }`}
            >
              {DESTINATION_LABELS[activeDestination]}
            </button>
            {breadcrumbDetail && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF] dark:text-[#6B9E82] shrink-0" />
                <span className="font-medium text-[#111827] dark:text-[#ECFDF5] truncate max-w-sm">
                  {breadcrumbDetail}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark-green' ? 'Switch to Light mode' : 'Switch to Dark Forest Green mode'
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] dark:text-[#D1FAE5] glass-subtle rounded-lg hover:bg-white dark:hover:bg-[#143624] transition-colors whitespace-nowrap cursor-pointer"
            >
              {theme === 'dark-green' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>Light mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#166534]" />
                  <span>Dark green</span>
                </>
              )}
            </button>

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New project</span>
            </motion.button>
          </div>
        </div>

        <main className="flex-1 min-w-0">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-8 pt-6 pb-20 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
