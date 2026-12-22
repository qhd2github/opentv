import { useEffect, useState } from 'react';
import RiLoader4Line from 'open-design-ui/icons/loader-4-line';
import type { AgentTurnActivity } from '@shared/agent-types';
import type { ProductionProgressOverview } from '@shared/production';
import { api } from '../../api/client';
import { useI18n } from '../../store/useI18n';
import { LazyStyle } from '../common/LazyStyle';
import progressCss from './production-progress.css?inline';

interface ProductionLiveProgressProps {
  projectId: string;
  sessionId: string;
  active: boolean;
  activity?: AgentTurnActivity;
  sessionCreatedAt?: string;
}

function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function ProductionLiveProgress({
  projectId, sessionId, active, activity, sessionCreatedAt,
}: ProductionLiveProgressProps) {
  const t = useI18n().production;
  const [progress, setProgress] = useState<ProductionProgressOverview | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let disposed = false;
    const poll = async () => {
      try {
        const next = await api.getProductionProgress(projectId);
        if (!disposed) setProgress(next);
      } catch (error) {
        // Keep the last known progress while the server briefly reconnects.
        console.warn('[OpenTV] Failed to refresh production progress:', error instanceof Error ? error.message : error);
      }
    };
    void poll();
    const interval = active ? window.setInterval(() => void poll(), 1500) : undefined;
    return () => {
      disposed = true;
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [active, projectId, sessionId]);

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [active]);

  if (!progress?.usesShuohao) return null;
  const stageRun = progress.stageRun ?? null;
  const accepted = progress.stages.filter((stage) => stage.accepted).length;
  const allAccepted = stageRun
    ? stageRun.status === 'complete'
    : accepted === progress.stages.length && progress.stages.length > 0;
  if (!active && accepted === 0 && progress.canvas.total === 0) return null;

  const currentStage = stageRun?.currentStage ?? progress.stages.find((stage) => !stage.accepted)?.stage;
  const stageText = allAccepted ? t.progress.buildingCanvas : currentStage ? t.stages[currentStage] : t.progress.waiting;
  const shortTool = (activity?.activeToolName ?? '')
    .replace(/^mcp__opentv__opentv_/, '')
    .replace(/^mcp__opentv__/, '');
  const activityMap = t.progress.activity as Record<string, string>;
  const rawLabel = activity?.label ?? '';
  const described = /validate|校验/i.test(rawLabel)
    ? t.progress.activity.validate
    : activityMap[shortTool] ?? (rawLabel && rawLabel !== activity?.activeToolName ? rawLabel : t.progress.waiting);
  const startedAt = typeof activity?.startedAt === 'number'
    ? activity.startedAt
    : sessionCreatedAt ? Date.parse(sessionCreatedAt) : now;
  const canvas = progress.canvas;

  return (
    <section className="otv-production-progress" data-testid="production-live-progress" aria-live="polite">
      <LazyStyle id="production-progress" css={progressCss} />
      <div className="otv-production-progress-head">
        <span className="otv-production-progress-title">
          {active && <RiLoader4Line size={13} className="otv-spin" />}
          {t.progress.title}
        </span>
        <span className="otv-production-progress-count">{accepted}/{progress.stages.length} {t.progress.accepted}</span>
        <span className="otv-production-progress-elapsed">{t.progress.elapsed} {formatElapsed(now - startedAt)}</span>
      </div>
      <div className="otv-production-progress-now">
        <span className="otv-production-progress-now-label">{active ? t.progress.currentStage : allAccepted ? t.progress.allStagesReady : t.progress.waiting}</span>
        <strong>{active ? stageText : allAccepted ? t.progress.allStagesReady : t.progress.waiting}</strong>
        {active && <span className="otv-production-progress-activity">{described}</span>}
      </div>
      <ol className="otv-production-progress-stages">
        {progress.stages.map((stage) => (
          <li
            key={stage.stage}
            className="otv-production-progress-stage"
            data-state={stage.accepted ? 'done' : stage.stage === currentStage && active ? 'current' : 'pending'}
            title={stage.artifactId}
          >
            {t.stages[stage.stage]}
          </li>
        ))}
      </ol>
      <div className="otv-production-progress-canvas">
        {canvas.total === 0
          ? t.progress.canvasEmpty
          : `${t.progress.canvasSummary}: ${canvas.total} ${t.progress.total}`
            + (canvas.pending ? ` · ${canvas.pending} ${t.progress.pending}` : '')
            + (canvas.running ? ` · ${canvas.running} ${t.progress.running}` : '')
            + (canvas.completed ? ` · ${canvas.completed} ${t.progress.completed}` : '')
            + (canvas.failed ? ` · ${canvas.failed} ${t.progress.failed}` : '')}
      </div>
    </section>
  );
}
