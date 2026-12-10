import { useState } from 'react';
import {
  ChevronLeft,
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
import { AnimatePresence, motion } from 'motion/react';
import type { WorkspaceTheme } from '../lib/theme.ts';
import type { UserProfile } from '../types/carbonflow.ts';
import type { AppDestination } from './AppShell.tsx';
import { BrandMark } from './BrandMark.tsx';

interface MobileWorkspaceShellProps {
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
}

const MOBILE_NAV_ITEMS: { id: AppDestination; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'forecasts', label: 'Forecasts', icon: TrendingUp },
  { id: 'statistics', label: 'Statistics', icon: PieChart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function MobileWorkspaceShell({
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
}: MobileWorkspaceShellProps) {
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  const userInitial = (profile?.displayName || user.displayName || user.email || 'U')
    .charAt(0)
    .toUpperCase();
  const displayName = profile?.displayName || user.displayName || 'CarbonFlow User';
  const roleLabel = profile?.roleTitle || 'Sustainability Lead';
  const statusLabel = profile?.teamStatus || 'Active';

  return (
    <div className="lg:hidden">
      {/* Non-sticky mobile top header keeps fixed viewport chrome well under 10% */}
      <header className="relative z-20 bg-white/80 dark:bg-[#0B2216]/80 backdrop-blur-xl border-b border-[#E2E6DF]/80 dark:border-[#163B27]/85 px-4 h-14 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onNavigate('overview');
            setAccountSheetOpen(false);
          }}
          className="cursor-pointer shrink-0"
        >
          <BrandMark size="sm" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark-green' ? 'Switch to Light mode' : 'Switch to Dark Green mode'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg glass-subtle text-[#374151] dark:text-[#A7F3D0] cursor-pointer"
          >
            {theme === 'dark-green' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onNewProject}
            className="h-9 inline-flex items-center gap-1 px-3 text-xs font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>

          <button
            type="button"
            onClick={() => setAccountSheetOpen((prev) => !prev)}
            aria-label="Toggle account menu"
            className="w-9 h-9 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#0B2B1C] dark:text-[#4ADE80] text-xs font-semibold flex items-center justify-center cursor-pointer"
          >
            {userInitial}
          </button>
        </div>
      </header>

      {/* Expandable Account Quick Card */}
      <AnimatePresence>
        {accountSheetOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="bg-white/90 dark:bg-[#0B2216]/90 backdrop-blur-xl border-b border-[#E2E6DF] dark:border-[#163B27] px-4 py-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#111827] dark:text-[#ECFDF5] truncate">
                  {displayName}
                </p>
                <p className="text-[11px] text-[#166534] dark:text-[#4ADE80] truncate">
                  {roleLabel} · {statusLabel}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccountSheetOpen(false);
                  onNavigate('settings');
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-[#0B2B1C] dark:text-[#ECFDF5] glass-subtle rounded-lg shrink-0 cursor-pointer"
              >
                Manage profile
              </button>
            </div>

            <div className="pt-2 border-t border-[#EEF1EC] dark:border-[#163B27] flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#6B7280] dark:text-[#8FB8A2]">
                Theme: {theme === 'dark-green' ? 'Dark Forest Green' : 'Light'}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Project Back Strip */}
      {breadcrumbDetail && (
        <div className="glass-subtle px-4 py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onClearBreadcrumbDetail?.()}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#166534] dark:text-[#4ADE80] cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>All projects</span>
          </button>
          <span className="text-xs font-medium text-[#111827] dark:text-[#ECFDF5] truncate">
            {breadcrumbDetail}
          </span>
        </div>
      )}

      {/* Fixed Frosted Glass Thumb Navigation Bar */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed bottom-0 inset-x-0 z-30 h-14 bg-white/85 dark:bg-[#0B2216]/85 backdrop-blur-xl border-t border-[#E2E6DF]/85 dark:border-[#163B27]/90 px-1 grid grid-cols-5"
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeDestination === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setAccountSheetOpen(false);
                onNavigate(item.id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-[#0B2B1C] dark:text-[#4ADE80]'
                  : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobileNavIndicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#0B2B1C] dark:bg-[#4ADE80]"
                />
              )}
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
