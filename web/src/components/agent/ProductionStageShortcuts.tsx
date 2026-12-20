import { useEffect, useState } from 'react';
import { Button } from 'open-design-ui/button';
import type { ProductionOverview } from '@shared/production';
import { api } from '../../api/client';
import { useI18n } from '../../store/useI18n';

const SHORTCUT_STAGES = ['outline', 'characters', 'art', 'script', 'staging', 'storyboard'] as const;
type ShortcutStage = (typeof SHORTCUT_STAGES)[number];

const COMMANDS: Record<ShortcutStage, string> = {
  outline: '/novel-outline',
  characters: '/novel-characters',
  art: '/novel-art',
  script: '/novel-script',
  staging: '/novel-staging',
  storyboard: '/novel-storyboard',
};

interface ProductionStageShortcutsProps {
  projectId: string;
  disabled: boolean;
  onPick: (command: string, starterPrompt: string) => void;
  onOpenReview: () => void;
}

/**
 * A stage launcher for the selected production backend. It only fills the
 * composer with an explicit slash stage command; the user still reviews and
 * sends it. Showing one stage per button prevents a vague "continue" from
 * authorizing the whole downstream pipeline by accident.
 */
export function ProductionStageShortcuts({ projectId, disabled, onPick, onOpenReview }: ProductionStageShortcutsProps) {
  const t = useI18n().production;
  const [stages, setStages] = useState<ShortcutStage[]>([]);

  useEffect(() => {
    let cancelled = false;
    void api.getProductionOverview(projectId)
      .then((overview: ProductionOverview) => {
        if (cancelled) return;
        const active = new Set(overview.effective
          .filter((item) => item.available && item.backendId === 'shuohao')
          .map((item) => item.stage));
        setStages(SHORTCUT_STAGES.filter((stage) => active.has(stage)));
      })
      .catch(() => {
        if (!cancelled) setStages([]);
      });
    return () => { cancelled = true; };
  }, [projectId]);

  if (!stages.length) return null;

  return (
    <div className="otv-production-shortcuts" data-testid="production-stage-shortcuts">
      <div className="otv-production-shortcuts-head">
        <div className="otv-production-shortcuts-heading">
          <span className="otv-production-shortcuts-title">{t.shortcuts.title}</span>
          <Button type="button" variant="ghost" size="sm" data-testid="open-production-review" onClick={onOpenReview}>
            {t.review.open}
          </Button>
        </div>
        <span className="otv-production-shortcuts-hint">{t.shortcuts.hint}</span>
        {disabled && <span className="otv-production-shortcuts-disabled">{t.shortcuts.disabled}</span>}
      </div>
      <div className="otv-production-shortcuts-grid" role="group" aria-label={t.shortcuts.title}>
        {stages.map((stage, index) => {
          const command = COMMANDS[stage];
          return (
            <Button
              key={stage}
              type="button"
              variant="secondary"
              size="sm"
              className="otv-production-shortcut"
              data-testid={`production-shortcut-${stage}`}
              disabled={disabled}
              title={`${command} — ${t.shortcuts[stage]}`}
              onClick={() => onPick(command, t.shortcuts[stage])}
            >
              <span className="otv-production-shortcut-step">{index + 1}</span>
              <span className="otv-production-shortcut-label">{t.stages[stage]}</span>
              <code className="otv-production-shortcut-command">{command}</code>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
