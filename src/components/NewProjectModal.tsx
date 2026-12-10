import { useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PROJECT_TYPES } from '../types/carbonflow.ts';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; location: string; projectType: string }) => Promise<void>;
}

export function NewProjectModal({ open, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [projectType, setProjectType] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter a project name to continue.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        name: name.trim(),
        location: location.trim(),
        projectType: projectType.trim(),
      });
      setName('');
      setLocation('');
      setProjectType('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-[#081A11]/85 text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80] focus:ring-2 focus:ring-[#166534]/15';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 bg-[#0B2B1C]/50 dark:bg-[#030D08]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="glass-surface rounded-2xl max-w-md w-full p-6 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2
                  id="new-project-title"
                  className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5]"
                >
                  Create project
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                  Document details can be confirmed after upload.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="p-1.5 text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#143624] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-[#FEF2F2] dark:bg-[#3F1515]/80 border border-[#FECACA] dark:border-[#991B1B] text-xs text-[#991B1B] dark:text-[#FCA5A5]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="proj-name"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5"
                >
                  Project name
                </label>
                <input
                  id="proj-name"
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Cedar Valley Methane Recovery"
                  maxLength={160}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="proj-location"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5"
                >
                  Location <span className="text-[#9CA3AF] dark:text-[#6B9E82] font-normal">(optional)</span>
                </label>
                <input
                  id="proj-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Oregon, USA"
                  maxLength={160}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="proj-type"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5"
                >
                  Project type{' '}
                  <span className="text-[#9CA3AF] dark:text-[#6B9E82] font-normal">(optional)</span>
                </label>
                <select
                  id="proj-type"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Select project type</option>
                  {PROJECT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-[#4B5563] dark:text-[#A7C4B5] hover:text-[#111827] dark:hover:text-[#ECFDF5] rounded-lg hover:bg-[#F3F4F6] dark:hover:bg-[#143624] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Create project</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

