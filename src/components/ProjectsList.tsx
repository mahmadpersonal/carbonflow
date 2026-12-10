import { useState } from 'react';
import { ArrowRight, Search, Sprout, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCredits, formatCurrencyUSD } from '../lib/financialEngine.ts';
import type { CarbonProject } from '../types/carbonflow.ts';

interface ProjectsListProps {
  projects: CarbonProject[];
  loading: boolean;
  onNewProject: () => void;
  onSelectProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
}

type FilterTab = 'all' | 'forecast_ready' | 'pending_review' | 'in_progress';

function getProjectThumbnail(projectType: string): string {
  const lower = projectType.toLowerCase();
  if (lower.includes('methane') || lower.includes('waste') || lower.includes('agricult')) {
    return '/src/assets/images/project_methane_thumb_1796916127680.jpg';
  }
  return '/src/assets/images/project_reforestation_thumb_1796916126935.jpg';
}

function getStatusLabel(status: CarbonProject['status']): {
  text: string;
  tone: string;
  dot: string;
} {
  switch (status) {
    case 'forecast_ready':
      return {
        text: 'Confirmed',
        tone: 'text-[#166534] dark:text-[#4ADE80]',
        dot: 'bg-[#166534] dark:bg-[#4ADE80]',
      };
    case 'pending_review':
      return {
        text: 'Review findings',
        tone: 'text-[#B45309] dark:text-[#FBBF24]',
        dot: 'bg-[#D97706] dark:bg-[#FBBF24]',
      };
    case 'documents_uploaded':
      return {
        text: 'Documents ready',
        tone: 'text-[#374151] dark:text-[#D1FAE5]',
        dot: 'bg-[#6B7280] dark:bg-[#8FB8A2]',
      };
    case 'analysis_failed':
      return {
        text: 'Analysis failed',
        tone: 'text-[#B91C1C] dark:text-[#FCA5A5]',
        dot: 'bg-[#DC2626] dark:bg-[#F87171]',
      };
    default:
      return {
        text: 'Draft',
        tone: 'text-[#6B7280] dark:text-[#8FB8A2]',
        dot: 'bg-[#D1D5DB] dark:bg-[#234F37]',
      };
  }
}

export function ProjectsList({
  projects,
  loading,
  onNewProject,
  onSelectProject,
  onDeleteProject,
}: ProjectsListProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = projects.filter((project) => {
    const matchesQuery =
      !search.trim() ||
      project.name.toLowerCase().includes(search.toLowerCase()) ||
      project.location.toLowerCase().includes(search.toLowerCase()) ||
      project.projectType.toLowerCase().includes(search.toLowerCase());

    if (!matchesQuery) return false;
    if (filter === 'all') return true;
    if (filter === 'forecast_ready') return project.status === 'forecast_ready';
    if (filter === 'pending_review') return project.status === 'pending_review';
    return (
      project.status === 'draft' ||
      project.status === 'documents_uploaded' ||
      project.status === 'analysis_failed'
    );
  });

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await onDeleteProject(id);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-40 bg-[#E5E7EB]/80 dark:bg-[#143624]/80 rounded" />
        <div className="grid md:grid-cols-2 gap-5">
          {[0, 1].map((i) => (
            <div key={i} className="h-44 glass-surface rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7"
    >
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
          Projects
        </h1>
        <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
          Manage project records, compliance reviews, and delivery forecasts.
        </p>
      </div>

      {projects.length === 0 ? (
        <div className="glass-surface rounded-2xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-xl bg-[#ECFDF5] dark:bg-[#143624] border border-[#BBF7D0] dark:border-[#1E4D34] text-[#166534] dark:text-[#4ADE80] flex items-center justify-center mx-auto mb-5">
            <Sprout className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
            Start your first project
          </h2>
          <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] max-w-md mx-auto mb-7 leading-relaxed">
            Create a project and upload your monitoring reports, carbon sheets, certificates, pricing, and buyer contracts.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors cursor-pointer"
            >
              <span>Create project</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      ) : (
        <>
          {/* Filter Tabs & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E6DF]/80 dark:border-[#1E4D34]/60 pb-3">
            <div className="flex items-center gap-6 overflow-x-auto -mb-3">
              {(
                [
                  { id: 'all', label: 'All projects' },
                  { id: 'forecast_ready', label: 'Confirmed' },
                  { id: 'pending_review', label: 'Needs review' },
                  { id: 'in_progress', label: 'In progress' },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`relative pb-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-[#0B2B1C] dark:text-[#4ADE80]'
                        : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {active && (
                      <motion.span
                        layoutId="projectsTabUnderline"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#0B2B1C] dark:bg-[#4ADE80]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#9CA3AF] dark:text-[#6B9E82] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects..."
                aria-label="Search projects"
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/80 dark:bg-[#081A11]/80 backdrop-blur-sm text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80]"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center">
              <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5]">
                No projects match your current filter.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {filtered.map((project) => {
                const statusInfo = getStatusLabel(project.status);
                const docCount = Object.keys(project.documents || {}).length;
                const f = project.confirmedForecast;

                return (
                  <motion.div
                    key={project.id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => onSelectProject(project.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectProject(project.id);
                      }
                    }}
                    className="group glass-surface rounded-2xl overflow-hidden hover:border-[#0B2B1C]/40 dark:hover:border-[#4ADE80]/40 transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="flex items-start gap-4 p-5">
                      <img
                        src={getProjectThumbnail(project.projectType)}
                        alt={project.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-16 rounded-xl object-cover shrink-0 bg-[#E5E7EB] dark:bg-[#143624]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="font-display text-base font-semibold text-[#111827] dark:text-[#ECFDF5] truncate group-hover:text-[#166534] dark:group-hover:text-[#4ADE80] transition-colors">
                            {project.name}
                          </h2>
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, project.id)}
                            disabled={deletingId === project.id}
                            aria-label={`Delete ${project.name}`}
                            className="p-1.5 text-[#9CA3AF] dark:text-[#6B9E82] hover:text-[#B91C1C] dark:hover:text-[#FCA5A5] rounded-md hover:bg-[#FEF2F2] dark:hover:bg-[#3F1515]/50 transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5 truncate">
                          {[project.projectType || 'Carbon Project', project.location]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <div className="flex items-center gap-2 text-xs mt-2.5">
                          <span className={`inline-flex items-center gap-1.5 font-medium ${statusInfo.tone}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
                            <span>{statusInfo.text}</span>
                          </span>
                          <span aria-hidden="true" className="text-[#D1D5DB] dark:text-[#234F37]">
                            ·
                          </span>
                          <span className="text-[#6B7280] dark:text-[#8FB8A2]">
                            {docCount} of 5 categories
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto px-5 py-3.5 bg-[#FAFBF9]/60 dark:bg-[#06160E]/55 border-t border-[#E2E6DF]/70 dark:border-[#1E4D34]/60 grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <p className="text-[#6B7280] dark:text-[#8FB8A2]">Forecast</p>
                        <p className="font-mono-num font-medium text-[#111827] dark:text-[#ECFDF5] mt-0.5">
                          {f ? formatCredits(f.forecastCredits) : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#6B7280] dark:text-[#8FB8A2]">Shortfall</p>
                        <p
                          className={`font-mono-num font-medium mt-0.5 ${
                            f?.projectedShortfall && f.projectedShortfall > 0
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#111827] dark:text-[#ECFDF5]'
                          }`}
                        >
                          {f ? formatCredits(f.projectedShortfall) : '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[#6B7280] dark:text-[#8FB8A2]">Value at risk</p>
                        <p
                          className={`font-mono-num font-medium mt-0.5 ${
                            f?.contractValueAtRisk && f.contractValueAtRisk > 0
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                              : 'text-[#111827] dark:text-[#ECFDF5]'
                          }`}
                        >
                          {f ? formatCurrencyUSD(f.contractValueAtRisk) : '—'}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}

