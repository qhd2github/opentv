import { useState, type ChangeEvent } from 'react';
import RiUploadLine from 'open-design-ui/icons/upload-line';
import RiDeleteBin6Line from 'open-design-ui/icons/delete-bin-6-line';
import { Button } from 'open-design-ui/button';
import type { LocalWorkflowTemplateKind, ProviderConfig } from '@shared/types';
import type { LocalH3WorkflowTemplatesCopy } from '../../i18n/local-h3';
import { api } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import { formatUserError } from '../../utils/errorDisplay';

interface LocalWorkflowTemplatesPanelProps {
  provider: ProviderConfig;
  copy: LocalH3WorkflowTemplatesCopy;
}

export function LocalWorkflowTemplatesPanel({ provider, copy }: LocalWorkflowTemplatesPanelProps) {
  const locale = useAppStore((s) => s.locale);
  const refreshProviders = useAppStore((s) => s.refreshProviders);
  const pushToast = useAppStore((s) => s.pushToast);
  const [busyKind, setBusyKind] = useState<LocalWorkflowTemplateKind | null>(null);

  const rows: Array<{ kind: LocalWorkflowTemplateKind; label: string; description: string }> = [
    { kind: 'image', label: copy.imageLabel, description: copy.imageDesc },
    { kind: 'video', label: copy.videoLabel, description: copy.videoDesc },
    { kind: 'reference', label: copy.referenceLabel, description: copy.referenceDesc },
  ];

  const upload = async (kind: LocalWorkflowTemplateKind, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusyKind(kind);
    try {
      await api.saveLocalH3WorkflowTemplate(kind, file.name, await file.text());
      await refreshProviders();
      pushToast(copy.saved, 'success');
    } catch (error) {
      pushToast(formatUserError(error instanceof Error ? error.message : String(error), locale), 'error');
    } finally {
      setBusyKind(null);
    }
  };

  const remove = async (kind: LocalWorkflowTemplateKind) => {
    setBusyKind(kind);
    try {
      await api.deleteLocalH3WorkflowTemplate(kind);
      await refreshProviders();
      pushToast(copy.removed, 'success');
    } catch (error) {
      pushToast(formatUserError(error instanceof Error ? error.message : String(error), locale), 'error');
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <div className="otv-h3-reqs" data-testid="local-h3-workflow-templates">
      <div className="otv-h3-reqs-header">
        <span className="otv-h3-reqs-title">
          <RiUploadLine size={13} aria-hidden="true" className="otv-accent-text" />
          <span>{copy.title}</span>
          <span className="otv-badge" style={{ fontSize: 'var(--od-text-xs)', padding: '0 var(--od-space-5)' }}>
            {copy.badge}
          </span>
        </span>
      </div>
      <div className="otv-muted" style={{ fontSize: 'var(--od-text-xs)', lineHeight: 1.5 }}>
        {copy.description}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--od-space-8)' }}>
        {rows.map(({ kind, label, description }) => {
          const template = provider.workflowTemplates?.[kind];
          return (
            <div
              key={kind}
              data-testid={`local-h3-workflow-template-${kind}`}
              style={{
                display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--od-space-8)',
                padding: 'var(--od-space-8) var(--od-space-10)', borderRadius: 'var(--otv-radius-sm)',
                background: 'var(--otv-inset)', border: '1px solid var(--otv-border-subtle)',
              }}
            >
              <div style={{ flex: '1 1 230px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--od-space-6)', flexWrap: 'wrap' }}>
                  <strong>{label}</strong>
                  <span className={`otv-badge ${template ? 'otv-badge-success' : ''}`}>
                    {template ? copy.configured : copy.notConfigured}
                  </span>
                </div>
                <div className="otv-muted" style={{ fontSize: 'var(--od-text-xs)', overflowWrap: 'anywhere' }}>
                  {description}
                </div>
                {template && (
                  <div className="otv-badge" style={{ marginTop: 'var(--od-space-4)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
                    {template.name}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--od-space-6)', flexWrap: 'wrap' }}>
                <input
                  type="file"
                  accept=".json,application/json"
                  aria-label={`${label}: ${template ? copy.replaceFile : copy.chooseFile}`}
                  disabled={busyKind !== null}
                  onChange={(event) => void upload(kind, event)}
                  style={{ maxWidth: 230 }}
                />
                {template && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKind !== null}
                    icon={<RiDeleteBin6Line size={13} aria-hidden="true" />}
                    onClick={() => void remove(kind)}
                  >
                    <span>{copy.remove}</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
