import { useCallback, useEffect, useState } from 'react';
import { Button } from 'open-design-ui/button';
import type {
  ProductionBackendInfo,
  ProductionOverview,
  ProductionSelection,
  ProductionSettingsRecord,
  ProductionStage,
} from '@shared/production';
import { api } from '../../api/client';
import { useI18n } from '../../store/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { formatUserError } from '../../utils/errorDisplay';

function toSelection(record: ProductionSettingsRecord | null | undefined): ProductionSelection {
  return {
    defaultBackend: record?.defaultBackend ?? null,
    stages: record ? { ...record.stages } : {},
  };
}

function backendLabel(backend: ProductionBackendInfo): string {
  return `${backend.name} · ${backend.version}`;
}

export function ProductionBackendSettingsSection() {
  const t = useI18n().production;
  const locale = useAppStore((state) => state.locale);
  const projects = useAppStore((state) => state.projects);
  const pushToast = useAppStore((state) => state.pushToast);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [overview, setOverview] = useState<ProductionOverview | null>(null);
  const [globalDraft, setGlobalDraft] = useState<ProductionSelection>({ defaultBackend: null, stages: {} });
  const [projectDraft, setProjectDraft] = useState<ProductionSelection>({ defaultBackend: null, stages: {} });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'global' | 'project' | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await api.getProductionOverview(selectedProjectId || undefined);
      setOverview(next);
      setGlobalDraft(toSelection(next.global));
      setProjectDraft(toSelection(next.project));
    } catch (error) {
      setLoadError(formatUserError(error instanceof Error ? error.message : String(error), locale));
    } finally {
      setLoading(false);
    }
  }, [locale, selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) setSelectedProjectId(projects[0]!.id);
  }, [projects, selectedProjectId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const backends = overview?.backends ?? [];
  const stages = overview?.stages ?? [];
  const effective = overview?.effective ?? [];
  const effectiveByStage = Object.fromEntries(effective.map((item) => [item.stage, item])) as Partial<
    Record<ProductionStage, ProductionOverview['effective'][number]>
  >;
  const availableBackends = backends.filter((backend) => backend.available);
  const defaultChoices = availableBackends;
  const stageChoices = (stage: ProductionStage) =>
    availableBackends.filter((backend) => backend.capabilities.includes(stage));

  const saveGlobal = async (next: ProductionSelection) => {
    setSaving('global');
    setGlobalDraft(next);
    try {
      await api.updateProductionGlobalSettings(next);
      const refreshed = await api.getProductionOverview(selectedProjectId || undefined);
      setOverview(refreshed);
      setGlobalDraft(toSelection(refreshed.global));
      setProjectDraft(toSelection(refreshed.project));
      pushToast(t.saved, 'success');
    } catch (error) {
      pushToast(`${t.saveFailed} ${formatUserError(error instanceof Error ? error.message : String(error), locale)}`, 'error');
      if (overview) setGlobalDraft(toSelection(overview.global));
    } finally {
      setSaving(null);
    }
  };

  const saveProject = async (next: ProductionSelection) => {
    if (!selectedProjectId) return;
    setSaving('project');
    setProjectDraft(next);
    try {
      const refreshed = await api.updateProductionProjectSettings(selectedProjectId, next);
      setOverview(refreshed);
      setProjectDraft(toSelection(refreshed.project));
      pushToast(t.saved, 'success');
    } catch (error) {
      pushToast(`${t.saveFailed} ${formatUserError(error instanceof Error ? error.message : String(error), locale)}`, 'error');
      if (overview) setProjectDraft(toSelection(overview.project));
    } finally {
      setSaving(null);
    }
  };

  const updateGlobalStage = (stage: ProductionStage, value: string) => {
    void saveGlobal({ defaultBackend: globalDraft.defaultBackend, stages: { ...globalDraft.stages, [stage]: value || null } });
  };

  const updateProjectStage = (stage: ProductionStage, value: string) => {
    void saveProject({ defaultBackend: projectDraft.defaultBackend, stages: { ...projectDraft.stages, [stage]: value || null } });
  };

  return (
    <div className="otv-sc-page" data-testid="production-backend-settings">
      <div className="otv-sc-page-inner">
        <div className="otv-sc-page-header">
          <h1 className="otv-sc-page-title">{t.title}</h1>
          <p className="otv-sc-page-desc">{t.description}</p>
          <p className="otv-sc-page-desc">{t.triggerHint}</p>
        </div>

        {loadError && (
          <div className="otv-sc-card otv-sc-card-pad" role="alert">
            <strong>{t.loadFailed}</strong>
            <span className="otv-sc-row-desc">{loadError}</span>
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={() => void loadOverview()}>{t.retry}</Button>
            </div>
          </div>
        )}

        {!overview && loading && <div className="otv-sc-card otv-sc-card-pad" aria-busy="true">{t.loading}</div>}

        {overview && (
          <>
            <div className="otv-sc-card">
              <div className="otv-sc-card-head">
                <div>
                  <h2 className="otv-sc-card-title">{t.globalTitle}</h2>
                  <p className="otv-sc-card-sub">{t.globalDescription}</p>
                </div>
              </div>
              <div className="otv-sc-row">
                <div className="otv-sc-row-info">
                  <label className="otv-sc-row-label" htmlFor="production-global-default">{t.defaultEngine}</label>
                </div>
                <select
                  id="production-global-default"
                  className="otv-sc-input"
                  style={{ maxWidth: 300, minWidth: 180 }}
                  value={globalDraft.defaultBackend ?? ''}
                  disabled={saving !== null || loading}
                  onChange={(event) => void saveGlobal({ ...globalDraft, defaultBackend: event.target.value || null })}
                >
                  <option value="">{t.automatic}</option>
                  {defaultChoices.map((backend) => (
                    <option key={backend.id} value={backend.id}>{backendLabel(backend)}</option>
                  ))}
                </select>
              </div>
              <details style={{ padding: '0 var(--od-space-18) var(--od-space-14)' }}>
                <summary className="otv-sc-row-label" style={{ cursor: 'pointer', padding: 'var(--od-space-12) 0' }}>{t.stageOverrides}</summary>
                <p className="otv-sc-row-desc" style={{ marginBottom: 'var(--od-space-10)' }}>{t.stageOverridesHint}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--od-space-8)' }}>
                  {stages.map((stage) => (
                    <div key={stage} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--od-space-12)', flexWrap: 'wrap' }}>
                      <span className="otv-sc-row-label">{t.stages[stage]}</span>
                      <select
                        className="otv-sc-input"
                        style={{ maxWidth: 300, minWidth: 180 }}
                        aria-label={`${t.stageOverrides}: ${t.stages[stage]}`}
                        value={globalDraft.stages[stage] ?? ''}
                        disabled={saving !== null || loading}
                        onChange={(event) => updateGlobalStage(stage, event.target.value)}
                      >
                        <option value="">{t.inherit}</option>
                        {stageChoices(stage).map((backend) => (
                          <option key={backend.id} value={backend.id}>{backendLabel(backend)}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </details>
            </div>

            <div className="otv-sc-card">
              <div className="otv-sc-card-head">
                <div>
                  <h2 className="otv-sc-card-title">{t.projectTitle}</h2>
                  <p className="otv-sc-card-sub">{t.projectDescription}</p>
                </div>
              </div>
              {projects.length === 0 ? (
                <div className="otv-sc-card-pad otv-sc-row-desc">{t.noProjects}</div>
              ) : (
                <>
                  <div className="otv-sc-row">
                    <div className="otv-sc-row-info">
                      <label className="otv-sc-row-label" htmlFor="production-project-choice">{t.projectLabel}</label>
                    </div>
                    <select
                      id="production-project-choice"
                      className="otv-sc-input"
                      style={{ maxWidth: 300, minWidth: 180 }}
                      value={selectedProjectId}
                      disabled={saving !== null}
                      onChange={(event) => setSelectedProjectId(event.target.value)}
                    >
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="otv-sc-row">
                    <div className="otv-sc-row-info">
                      <label className="otv-sc-row-label" htmlFor="production-project-default">{t.projectDefault}</label>
                    </div>
                    <select
                      id="production-project-default"
                      className="otv-sc-input"
                      style={{ maxWidth: 300, minWidth: 180 }}
                      value={projectDraft.defaultBackend ?? ''}
                      disabled={saving !== null || loading}
                      onChange={(event) => void saveProject({ ...projectDraft, defaultBackend: event.target.value || null })}
                    >
                      <option value="">{t.inheritGlobal}</option>
                      {defaultChoices.map((backend) => (
                        <option key={backend.id} value={backend.id}>{backendLabel(backend)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="otv-sc-card-pad" style={{ paddingTop: 0 }}>
                    <h3 className="otv-sc-row-label" style={{ margin: 0 }}>{t.stageOverrides}</h3>
                    <p className="otv-sc-row-desc" style={{ margin: 0 }}>{t.stageOverridesHint}</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--od-space-8)' }}>
                      {stages.map((stage) => {
                        const current = effectiveByStage[stage];
                        return (
                          <div key={stage} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--od-space-12)', flexWrap: 'wrap' }}>
                            <div className="otv-sc-row-info">
                              <span className="otv-sc-row-label">{t.stages[stage]}</span>
                              <span className="otv-sc-row-desc">
                                {t.effective}: {current?.backendId
                                  ? `${current.backendName} · ${t.source[current.source]}${current.available ? '' : ` · ${t.unavailable}`}`
                                  : `${t.engineFallback} · ${t.source.unassigned}`}
                              </span>
                            </div>
                            <select
                              className="otv-sc-input"
                              style={{ maxWidth: 300, minWidth: 180 }}
                              aria-label={`${t.stageOverrides}: ${t.stages[stage]}`}
                              value={projectDraft.stages[stage] ?? ''}
                              disabled={saving !== null || loading}
                              onChange={(event) => updateProjectStage(stage, event.target.value)}
                            >
                              <option value="">{t.inherit}</option>
                              {stageChoices(stage).map((backend) => (
                                <option key={backend.id} value={backend.id}>{backendLabel(backend)}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="otv-sc-card">
              <div className="otv-sc-card-head">
                <div>
                  <h2 className="otv-sc-card-title">{t.installedEngines}</h2>
                </div>
              </div>
              {backends.map((backend) => (
                <div key={backend.id} className="otv-sc-row" data-testid={`production-backend-${backend.id}`}>
                  <div className="otv-sc-row-info">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--od-space-8)', flexWrap: 'wrap' }}>
                      <span className="otv-sc-row-label">{backend.name}</span>
                      <span className="otv-sc-pill">{backend.available ? t.available : t.unavailable}</span>
                      <span className="otv-sc-row-desc">{backend.license}</span>
                    </div>
                    <span className="otv-sc-row-desc">{backend.summary}</span>
                    <span className="otv-sc-row-desc">{t.fixedRevision}: {backend.sourceRevision ?? backend.version} · {t.capabilities}: {backend.capabilities.map((stage) => t.stages[stage]).join(' / ')}</span>
                    <span className="otv-sc-row-desc">{t.validated}: {backend.validationStages.map((stage) => t.stages[stage]).join(' / ')}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
