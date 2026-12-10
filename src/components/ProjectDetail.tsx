import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Loader2, Play, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { auth } from '../lib/firebase.ts';
import {
  saveConfirmedProjectForecast,
  saveProjectAnalysisError,
  saveProjectExtractedDraft,
  updateProjectDocumentRecord,
} from '../lib/firestoreService.ts';
import {
  decodeViteSessionUid,
  isApiUnavailableResponse,
  isViteSessionToken,
  viteDeleteParsedDoc,
  viteRunAnalysis,
} from '../lib/viteFallbackEngine.ts';
import {
  DOCUMENT_CATEGORIES,
  type CarbonProject,
  type ConfirmedForecast,
  type DocumentCategoryKey,
  type ExtractedDraft,
  type IntegrationSettings,
  type ManualRevenuePricing,
  type UploadedDocumentRecord,
} from '../types/carbonflow.ts';
import { DocumentCategoryCard } from './DocumentCategoryCard.tsx';
import { ForecastReviewPanel } from './ForecastReviewPanel.tsx';
import { ProjectForecastView } from './ProjectForecastView.tsx';

type ProjectStage = 'documents' | 'review' | 'forecast';

interface ProjectDetailProps {
  project: CarbonProject;
  integrationSettings: IntegrationSettings | null;
  slackConnected: boolean;
  getIdToken: () => Promise<string>;
  onBack: () => void;
  onOpenSettings: () => void;
}

const ANALYSIS_STAGES = [
  'Reading documents',
  'Checking project records',
  'Reviewing buyer agreements',
  'Preparing your forecast',
];

function resolveStageForProject(project: CarbonProject): ProjectStage {
  if (project.status === 'forecast_ready' && project.confirmedForecast) return 'forecast';
  if (project.status === 'pending_review' && project.extractedDraft) return 'review';
  return 'documents';
}

export function ProjectDetail({
  project,
  integrationSettings,
  slackConnected,
  getIdToken,
  onBack,
  onOpenSettings,
}: ProjectDetailProps) {
  const [stage, setStage] = useState<ProjectStage>(() => resolveStageForProject(project));
  const [manualPricing, setManualPricing] = useState<ManualRevenuePricing>(
    project.manualRevenuePricing ?? {
      expectedCredits: null,
      expectedPricePerCredit: null,
      estimatedProjectCosts: null,
    },
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [analysisError, setAnalysisError] = useState<string | null>(
    project.status === 'analysis_failed' && project.lastError ? project.lastError : null,
  );
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setStage(resolveStageForProject(project));
    setAnalysisError(
      project.status === 'analysis_failed' && project.lastError ? project.lastError : null,
    );
    setManualPricing(
      project.manualRevenuePricing ?? {
        expectedCredits: null,
        expectedPricePerCredit: null,
        estimatedProjectCosts: null,
      },
    );
  }, [project.id]);

  useEffect(() => {
    if (!analyzing) return;
    setStageIndex(0);
    const interval = window.setInterval(() => {
      setStageIndex((prev) => (prev < ANALYSIS_STAGES.length - 1 ? prev + 1 : prev));
    }, 1400);
    return () => window.clearInterval(interval);
  }, [analyzing]);

  const handleUploaded = async (
    category: DocumentCategoryKey,
    record: UploadedDocumentRecord,
  ) => {
    setAnalysisError(null);
    const nextDocs = {
      ...(project.documents || {}),
      [category]: record,
    };
    await updateProjectDocumentRecord({
      projectId: project.id,
      documents: nextDocs,
      manualRevenuePricing: manualPricing,
      status: 'documents_uploaded',
    });
  };

  const handleRemoved = async (category: DocumentCategoryKey) => {
    setAnalysisError(null);
    const token = await getIdToken();
    const browserUid = decodeViteSessionUid(token) || auth.currentUser?.uid || 'cf_local_user';

    if (isViteSessionToken(token)) {
      viteDeleteParsedDoc(browserUid, project.id, category);
    } else {
      try {
        const resp = await fetch(
          `/api/documents/${encodeURIComponent(project.id)}/${encodeURIComponent(category)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (isApiUnavailableResponse(resp)) {
          viteDeleteParsedDoc(browserUid, project.id, category);
        }
      } catch {
        viteDeleteParsedDoc(browserUid, project.id, category);
      }
    }

    const nextDocs = { ...(project.documents || {}) };
    delete nextDocs[category];
    const hasAnyDocs = Object.keys(nextDocs).length > 0;
    await updateProjectDocumentRecord({
      projectId: project.id,
      documents: nextDocs,
      manualRevenuePricing: manualPricing,
      status: hasAnyDocs ? 'documents_uploaded' : 'draft',
    });
  };

  const handleManualPricingChange = (next: ManualRevenuePricing) => {
    setManualPricing(next);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void updateProjectDocumentRecord({
        projectId: project.id,
        documents: project.documents || {},
        manualRevenuePricing: next,
        status:
          Object.keys(project.documents || {}).length > 0 ||
          next.expectedCredits !== null ||
          next.expectedPricePerCredit !== null ||
          next.estimatedProjectCosts !== null
            ? 'documents_uploaded'
            : 'draft',
      });
    }, 900);
  };

  const handleRunAnalysis = async () => {
    setAnalysisError(null);
    setAnalyzing(true);
    try {
      const token = await getIdToken();
      const browserUid = decodeViteSessionUid(token) || auth.currentUser?.uid || 'cf_local_user';

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        await updateProjectDocumentRecord({
          projectId: project.id,
          documents: project.documents || {},
          manualRevenuePricing: manualPricing,
          status: 'documents_uploaded',
        });
      }

      let draft: ExtractedDraft;
      if (isViteSessionToken(token)) {
        draft = await viteRunAnalysis({
          uid: browserUid,
          projectId: project.id,
          projectName: project.name,
          manualRevenuePricing: manualPricing,
        });
      } else {
        let resp: Response | null = null;
        try {
          resp = await fetch('/api/analyze', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              projectId: project.id,
              projectName: project.name,
              manualRevenuePricing: manualPricing,
            }),
          });
        } catch {
          resp = null;
        }

        if (!resp || isApiUnavailableResponse(resp)) {
          draft = await viteRunAnalysis({
            uid: browserUid,
            projectId: project.id,
            projectName: project.name,
            manualRevenuePricing: manualPricing,
          });
        } else {
          const data = (await resp.json()) as { draft?: ExtractedDraft; error?: string };
          if (!resp.ok || !data.draft) {
            throw new Error(data.error || 'Document analysis failed.');
          }
          draft = data.draft;
        }
      }

      await saveProjectExtractedDraft({
        projectId: project.id,
        extractedDraft: draft,
      });
      setStage('review');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document analysis could not be completed.';
      setAnalysisError(msg);
      await saveProjectAnalysisError({
        projectId: project.id,
        errorMessage: msg,
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmForecast = async (
    confirmed: ConfirmedForecast,
    updatedDraft: ExtractedDraft,
  ) => {
    await saveConfirmedProjectForecast({
      projectId: project.id,
      confirmedForecast: confirmed,
      extractedDraft: updatedDraft,
    });

    if (integrationSettings?.makeNotifyOnAnalysis && integrationSettings?.makeWebhookUrl) {
      try {
        const token = await getIdToken();
        await fetch('/api/integrations/make/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            webhookUrl: integrationSettings.makeWebhookUrl,
            payload: {
              event: 'forecast.confirmed',
              projectId: project.id,
              projectName: project.name,
              forecastCredits: confirmed.forecastCredits,
              buyerCommitments: confirmed.buyerCommitments,
              projectedShortfall: confirmed.projectedShortfall,
              contractValueAtRisk: confirmed.contractValueAtRisk,
            },
          }),
        });
      } catch {
        // Non-blocking background webhook dispatch
      }
    }

    setStage('forecast');
  };

  const hasDocumentsOrManual =
    Object.keys(project.documents || {}).length > 0 ||
    manualPricing.expectedCredits !== null ||
    manualPricing.expectedPricePerCredit !== null ||
    manualPricing.estimatedProjectCosts !== null;

  const stageItems = [
    { id: 'documents', label: '1. Upload documents', disabled: false },
    { id: 'review', label: '2. Review findings', disabled: !project.extractedDraft },
    { id: 'forecast', label: '3. View forecast', disabled: !project.confirmedForecast },
  ] as const;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-7"
    >
      {/* Breadcrumb & Project Heading */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] dark:text-[#8FB8A2] hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Projects</span>
        </button>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E6DF]/80 dark:border-[#1E4D34]/60 pb-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#ECFDF5]">
              {project.name}
            </h1>
            {(project.projectType || project.location) && (
              <p className="text-sm text-[#6B7280] dark:text-[#8FB8A2] mt-1">
                {[project.projectType, project.location].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-6 overflow-x-auto -mb-4">
            {stageItems.map((item) => {
              const active = stage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => setStage(item.id)}
                  className={`relative pb-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#0B2B1C] dark:text-[#ECFDF5] cursor-pointer'
                      : item.disabled
                        ? 'text-[#9CA3AF] dark:text-[#3B624C] cursor-not-allowed'
                        : 'text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <motion.span
                      layoutId="projectStageUnderline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#0B2B1C] dark:bg-[#4ADE80]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {stage === 'documents' && (
          <motion.div
            key="stage-documents"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {analyzing ? (
              <div className="glass-surface rounded-2xl p-10 sm:p-12 text-center max-w-xl mx-auto">
                <Loader2 className="w-8 h-8 text-[#166534] dark:text-[#4ADE80] animate-spin mx-auto mb-5" />
                <h2 className="font-display text-lg font-semibold text-[#111827] dark:text-[#ECFDF5] mb-2">
                  {ANALYSIS_STAGES[stageIndex]}
                </h2>
                <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] mb-6">
                  Cross-checking project records, measurements, and buyer agreements.
                </p>
                <div className="flex items-center justify-center gap-2 text-xs text-[#6B7280]">
                  {ANALYSIS_STAGES.map((label, idx) => (
                    <span
                      key={label}
                      className={`h-1.5 w-8 rounded-full transition-colors ${
                        idx <= stageIndex ? 'bg-[#166534] dark:bg-[#4ADE80]' : 'bg-[#E5E7EB] dark:bg-[#163B27]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <>
                {analysisError && (
                  <div
                    role="alert"
                    className="p-4 rounded-xl bg-[#FEF2F2] dark:bg-[#3F1515] border border-[#FECACA] dark:border-[#7F1D1D] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Analysis could not be completed</p>
                        <p className="mt-0.5">{analysisError}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunAnalysis}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] bg-white dark:bg-[#0B2216] border border-[#FECACA] dark:border-[#7F1D1D] rounded-lg hover:bg-[#FEE2E2] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry analysis</span>
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  {DOCUMENT_CATEGORIES.map((meta) => (
                    <DocumentCategoryCard
                      key={meta.key}
                      meta={meta}
                      projectId={project.id}
                      record={project.documents?.[meta.key]}
                      manualPricing={meta.allowsManualEntry ? manualPricing : undefined}
                      getIdToken={getIdToken}
                      onUploaded={handleUploaded}
                      onRemoved={handleRemoved}
                      onManualPricingChange={
                        meta.allowsManualEntry ? handleManualPricingChange : undefined
                      }
                    />
                  ))}
                </div>

                <div className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#111827] dark:text-[#ECFDF5]">
                      Ready to evaluate this project
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-[#8FB8A2] mt-0.5">
                      Missing files never block analysis—gaps are flagged automatically.
                    </p>
                  </div>

                  <motion.button
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.985 }}
                    type="button"
                    disabled={!hasDocumentsOrManual || analyzing}
                    onClick={handleRunAnalysis}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>Run analysis</span>
                  </motion.button>
                </div>
              </>
            )}
          </motion.div>
        )}

        {stage === 'review' && project.extractedDraft && (
          <motion.div
            key="stage-review"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
          >
            <ForecastReviewPanel
              draft={project.extractedDraft}
              onConfirm={handleConfirmForecast}
              onBackToDocuments={() => setStage('documents')}
            />
          </motion.div>
        )}

        {stage === 'forecast' && (
          <motion.div
            key="stage-forecast"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
          >
            <ProjectForecastView
              project={project}
              slackConnected={slackConnected}
              getIdToken={getIdToken}
              onOpenSettings={onOpenSettings}
              onEditDocuments={() => setStage('documents')}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

