import { useCallback, useEffect, useState } from 'react';
import RiArrowDownSLine from 'open-design-ui/icons/arrow-down-s-line';
import RiArrowUpSLine from 'open-design-ui/icons/arrow-up-s-line';
import RiLoader4Line from 'open-design-ui/icons/loader-4-line';
import { Button } from 'open-design-ui/button';
import { IconButton } from 'open-design-ui/icon-button';
import type {
  ProductionArtifactRecord,
  ProductionProgressOverview,
  ProductionStepRunView,
  ProductionStepStage,
} from '@shared/production';
import { api } from '../../api/client';
import { useI18n } from '../../store/useI18n';
import { LazyStyle } from '../common/LazyStyle';
import reviewCss from './production-step-review.css?inline';

interface ProductionStepReviewProps {
  projectId: string;
  sessionId: string;
  isRunning: boolean;
  sending: boolean;
  sessionUpdatedAt?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onVisibilityChange: (visible: boolean) => void;
  onRunActiveChange: (active: boolean) => void;
  onApprove: (run: ProductionStepRunView, stage: ProductionStepStage) => Promise<void>;
  onRevise: (run: ProductionStepRunView, stage: ProductionStepStage, feedback: string) => Promise<void>;
  onRetry: (run: ProductionStepRunView, stage: ProductionStepStage, feedback: string) => Promise<void>;
  onCancel: (run: ProductionStepRunView) => Promise<void>;
}

type StageRunAction = 'approve' | 'revise' | 'retry' | 'cancel';

export function ProductionStepReview({
  projectId,
  sessionId,
  isRunning,
  sending,
  sessionUpdatedAt,
  collapsed,
  onToggleCollapsed,
  onVisibilityChange,
  onRunActiveChange,
  onApprove,
  onRevise,
  onRetry,
  onCancel,
}: ProductionStepReviewProps) {
  const t = useI18n();
  const copy = t.production.stageRun;
  const progressCopy = t.production.progress;
  const stageLabels = t.production.stages;
  const [progress, setProgress] = useState<ProductionProgressOverview | null>(null);
  const [artifact, setArtifact] = useState<ProductionArtifactRecord | null>(null);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState<StageRunAction | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const next = await api.getProductionProgress(projectId);
      setProgress(next);
    } catch (failure) {
      console.warn('[OpenTV] Failed to refresh staged production review:', failure instanceof Error ? failure.message : failure);
    }
  }, [projectId]);

  useEffect(() => {
    setProgress(null);
    setArtifact(null);
    setFeedback('');
    setBusy(null);
    setError('');
    void refresh();
  }, [projectId, sessionId, refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh, sessionUpdatedAt]);

  const run = progress?.stageRun ?? null;
  const scopedRun = run && run.sessionId === sessionId ? run : null;
  const anyActive = Boolean(run && run.status !== 'complete');
  const reviewVisible = Boolean(scopedRun);

  useEffect(() => {
    onRunActiveChange(anyActive);
  }, [anyActive, onRunActiveChange]);

  useEffect(() => {
    onVisibilityChange(reviewVisible);
  }, [onVisibilityChange, reviewVisible]);

  useEffect(() => {
    if (!(sending || isRunning || anyActive)) return;
    const interval = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(interval);
  }, [anyActive, isRunning, refresh, sending]);

  const currentStage = scopedRun?.currentStage ?? null;
  const reviewStage = scopedRun?.status === 'review' ? currentStage : null;
  const currentStageView = reviewStage
    ? scopedRun?.stages.find((item) => item.stage === reviewStage)
    : undefined;
  const currentArtifactId = currentStageView?.artifactId;
  const currentIndex = currentStage && scopedRun
    ? scopedRun.stages.findIndex((item) => item.stage === currentStage)
    : -1;
  const nextStage = currentIndex >= 0 && scopedRun
    ? scopedRun.stages[currentIndex + 1]?.stage
    : undefined;
  const approvedCount = scopedRun?.stages.filter((item) => item.approved).length ?? 0;
  const validatedCount = scopedRun?.stages.filter((item) => item.accepted).length ?? 0;
  const stageLabel = useCallback(
    (stage: ProductionStepStage) => stageLabels[stage] ?? stage,
    [stageLabels],
  );
  const fillStage = useCallback(
    (template: string, stage: ProductionStepStage) => template.replaceAll('{stage}', stageLabel(stage)),
    [stageLabel],
  );

  useEffect(() => {
    if (!reviewStage) {
      setArtifact(null);
      return;
    }
    let disposed = false;
    api.getProductionStageArtifact(projectId, reviewStage)
      .then((result) => {
        if (!disposed) setArtifact(result.artifact);
      })
      .catch((failure) => {
        console.warn('[OpenTV] Failed to load staged production artifact:', failure instanceof Error ? failure.message : failure);
        if (!disposed) setArtifact(null);
      });
    return () => {
      disposed = true;
    };
  }, [projectId, reviewStage, currentArtifactId]);

  const runAction = useCallback(async (kind: StageRunAction, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    setError('');
    try {
      await action();
      if (kind === 'revise' || kind === 'retry') setFeedback('');
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : copy.actionFailed);
    } finally {
      setBusy(null);
    }
  }, [busy, copy.actionFailed, refresh]);

  const progressText = copy.progress
    .replace('{approved}', String(approvedCount))
    .replace('{total}', String(scopedRun?.stages.length ?? 0));
  const canvas = progress?.canvas;
  const canvasText = !canvas
    ? ''
    : canvas.total === 0
      ? progressCopy.canvasEmpty
      : `${progressCopy.canvasSummary}: ${canvas.total} ${progressCopy.total}`
        + (canvas.pending ? ` · ${canvas.pending} ${progressCopy.pending}` : '')
        + (canvas.running ? ` · ${canvas.running} ${progressCopy.running}` : '')
        + (canvas.completed ? ` · ${canvas.completed} ${progressCopy.completed}` : '')
        + (canvas.failed ? ` · ${canvas.failed} ${progressCopy.failed}` : '');
  const validatedText = `${validatedCount}/${scopedRun?.stages.length ?? 0} ${progressCopy.accepted}`;
  const busyBlocked = busy !== null || sending;

  if (!scopedRun) return null;

  return (
    <section
      className="otv-stage-review"
      data-testid="production-step-review"
      data-collapsed={collapsed ? 'true' : undefined}
      aria-live="polite"
    >
      <LazyStyle id="production-step-review" css={reviewCss} />
      <div className="otv-stage-review-head">
        <span className="otv-stage-review-title">{copy.title}</span>
        <span className="otv-stage-review-count">{progressText}</span>
        {collapsed && currentStage && (
          <span className="otv-stage-review-head-stage">{stageLabel(currentStage)}</span>
        )}
        <IconButton
          type="button"
          variant="secondary"
          size="xs"
          className="otv-stage-review-toggle"
          data-testid="production-step-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? copy.expand : copy.collapse}
          title={collapsed ? copy.expand : copy.collapse}
          icon={collapsed ? <RiArrowDownSLine size={13} aria-hidden="true" /> : <RiArrowUpSLine size={13} aria-hidden="true" />}
          onClick={onToggleCollapsed}
        />
        {!collapsed && scopedRun.status !== 'complete' && (
          <Button
            type="button"
            variant="plain"
            size="xs"
            className="otv-stage-review-cancel"
            data-testid="production-step-cancel"
            disabled={busy !== null || isRunning || sending}
            loading={busy === 'cancel'}
            onClick={() => void runAction('cancel', () => onCancel(scopedRun))}
          >
            {copy.cancel}
          </Button>
        )}
      </div>
      {!collapsed && (
        <div className="otv-stage-review-scroll">
      <ol className="otv-stage-review-stages">
        {scopedRun.stages.map((stageView) => {
          const state = stageView.approved
            ? 'done'
            : stageView.stage === currentStage
              ? scopedRun.status === 'review' ? 'review' : 'current'
              : stageView.accepted ? 'accepted' : 'pending';
          return (
            <li
              key={stageView.stage}
              className="otv-stage-review-stage"
              data-state={state}
              title={stageView.artifactId}
            >
              {stageLabel(stageView.stage)}
            </li>
          );
        })}
      </ol>

      {scopedRun.status === 'complete' ? (
        <div className="otv-stage-review-note" data-state="done">{copy.complete}</div>
      ) : currentStage ? (
        <div className="otv-stage-review-body">
          {scopedRun.status === 'review' ? (
            <>
              <div className="otv-stage-review-current">
                {fillStage(copy.reviewTitle, currentStage)}
              </div>
              <div className="otv-stage-review-hint">
                {isRunning || sending ? fillStage(copy.running, currentStage) : copy.reviewHint}
              </div>
              {artifact && (
                <details className="otv-stage-review-artifact">
                  <summary>{copy.showArtifact}</summary>
                  <pre>{JSON.stringify(artifact.data, null, 2)}</pre>
                </details>
              )}
            </>
          ) : (
            <div className="otv-stage-review-current" data-testid="production-step-running">
              {isRunning || sending ? (
                <>
                  <RiLoader4Line size={13} className="otv-spin" aria-hidden="true" />
                  <span>{fillStage(copy.running, currentStage)}</span>
                </>
              ) : (
                copy.noArtifact
              )}
            </div>
          )}
          <label className="otv-stage-review-feedback">
            <span>{copy.feedbackLabel}</span>
            <textarea
              rows={2}
              value={feedback}
              disabled={busyBlocked}
              placeholder={copy.feedbackPlaceholder}
              onChange={(event) => setFeedback(event.target.value)}
            />
          </label>
          {error && <div className="otv-stage-review-error" role="alert">{error}</div>}
          <div className="otv-stage-review-actions">
            {scopedRun.status === 'review' ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="production-step-revise"
                  disabled={busyBlocked || isRunning}
                  loading={busy === 'revise'}
                  onClick={() => void runAction('revise', () => onRevise(scopedRun, currentStage, feedback))}
                >
                  {copy.revise}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  data-testid="production-step-approve"
                  disabled={busyBlocked || isRunning}
                  loading={busy === 'approve'}
                  onClick={() => void runAction('approve', () => onApprove(scopedRun, currentStage))}
                >
                  {nextStage ? fillStage(copy.approveNext, nextStage) : copy.approveFinal}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="production-step-retry"
                disabled={busyBlocked || isRunning}
                loading={busy === 'retry'}
                onClick={() => void runAction('retry', () => onRetry(scopedRun, currentStage, feedback))}
              >
                {copy.retry}
              </Button>
            )}
          </div>
        </div>
      ) : null}
          <div className="otv-stage-review-progress-line" data-testid="production-step-progress-line">
            <span>{validatedText}</span>
            {canvasText && <span>{canvasText}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
