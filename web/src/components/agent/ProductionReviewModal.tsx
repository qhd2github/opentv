import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from 'open-design-ui/button';
import type { ProductionArtifactReview, ProductionReviewOverview, ProductionStage } from '@shared/production';
import { api } from '../../api/client';
import { useI18n } from '../../store/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { formatUserError } from '../../utils/errorDisplay';
import { LazyStyle } from '../common/LazyStyle';
import reviewCss from './production-review.css?inline';

type Row = Record<string, unknown>;
type RowList = Row[];

function isRow(value: unknown): value is Row {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function row(value: unknown): Row {
  return isRow(value) ? value : {};
}

function rows(value: unknown): RowList {
  return Array.isArray(value) ? value.filter(isRow) : [];
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback;
}

const COMMANDS: Record<Exclude<ProductionStage, 'character-refs'>, string> = {
  outline: '/novel-outline',
  characters: '/novel-characters',
  art: '/novel-art',
  script: '/novel-script',
  staging: '/novel-staging',
  storyboard: '/novel-storyboard',
};

function secondsOf(cut: Row): number {
  const n = Number(cut.seconds);
  return Number.isFinite(n) ? n : 0;
}

function formatSeconds(total: number): string {
  return Number.isInteger(total) ? String(total) : total.toFixed(1);
}

interface ProductionReviewModalProps {
  projectId: string;
  onClose: () => void;
  onUseAgentPrompt: (prompt: string) => void;
}

export function ProductionReviewModal({ projectId, onClose, onUseAgentPrompt }: ProductionReviewModalProps) {
  const t = useI18n().production.review;
  const stagesText = useI18n().production.stages;
  const locale = useAppStore((state) => state.locale);
  const pushToast = useAppStore((state) => state.pushToast);
  const [overview, setOverview] = useState<ProductionReviewOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<ProductionStage>('storyboard');
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await api.getProductionReview(projectId);
      setOverview(next);
      setActiveStage((current) => next.artifacts.some((item) => item.stage === current)
        ? current
        : next.artifacts.at(-1)?.stage ?? 'storyboard');
    } catch (failure) {
      setError(formatUserError(failure instanceof Error ? failure.message : String(failure), locale));
    } finally {
      setLoading(false);
    }
  }, [locale, projectId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const artifact = overview?.artifacts.find((item) => item.stage === activeStage) ?? null;
  useEffect(() => { setShowNote(false); setNote(''); }, [activeStage, artifact?.id]);

  const decide = async (decision: 'approved' | 'changes_requested', changeNote?: string) => {
    if (!artifact) return;
    setBusy(true);
    try {
      const next = await api.reviewProductionArtifact(projectId, artifact.stage, artifact.id, decision, changeNote);
      setOverview(next);
      setShowNote(false);
      pushToast(t.decisionSaved, 'success');
    } catch (failure) {
      pushToast(`${t.decisionFailed} ${formatUserError(failure instanceof Error ? failure.message : String(failure), locale)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const allArtifacts = overview?.artifacts ?? [];
  const characters = row(allArtifacts.find((item) => item.stage === 'characters')?.data);
  const art = row(allArtifacts.find((item) => item.stage === 'art')?.data);
  const characterNames = new Map(rows(characters.characters).map((item) => [text(item.id), text(item.name)]));
  const sceneNames = new Map(rows(art.scenes).map((item) => [text(item.id), text(item.name)]));
  const propNames = new Map(rows(art.props).map((item) => [text(item.id), text(item.name)]));

  const feedbackPrompt = artifact?.review?.note
    ? t.feedbackPrompt(
        artifact.stage === 'character-refs' ? '/novel-characters' : COMMANDS[artifact.stage],
        stagesText[artifact.stage],
        artifact.id,
        artifact.review.note,
      )
    : '';

  return createPortal(
    <div className="otv-review-backdrop" role="dialog" aria-modal="true" aria-labelledby="otv-review-title" data-testid="production-review-modal">
      <LazyStyle id="production-review" css={reviewCss} />
      <div className="otv-review-panel">
        <header className="otv-review-header">
          <div>
            <h2 id="otv-review-title" className="otv-review-title">{t.title}</h2>
            <p className="otv-review-subtitle">{t.subtitle}</p>
          </div>
          <div className="otv-review-header-actions">
            <Button type="button" variant="ghost" size="sm" disabled={loading || busy} onClick={() => void load()}>{t.refresh}</Button>
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>{t.close}</Button>
          </div>
        </header>

        <nav className="otv-review-stage-tabs" aria-label={t.chooseStage}>
          {allArtifacts.map((item) => (
            <Button
              key={item.stage}
              type="button"
              variant="ghost"
              size="sm"
              className="otv-review-stage-tab"
              data-active={item.stage === activeStage || undefined}
              data-testid={`production-review-tab-${item.stage}`}
              onClick={() => setActiveStage(item.stage)}
            >
              <span>{stagesText[item.stage]}</span>
              <span className="otv-review-stage-state" data-decision={item.review?.decision ?? 'pending'}>
                {item.review?.decision === 'approved' ? t.approved : item.review?.decision === 'changes_requested' ? t.changesRequested : t.pending}
              </span>
            </Button>
          ))}
        </nav>

        <div className="otv-review-scroll">
          {loading && !overview && <div className="otv-review-empty">{t.loading}</div>}
          {error && <div className="otv-review-error" role="alert">{t.loadFailed} {error}</div>}
          {overview && allArtifacts.length === 0 && <div className="otv-review-empty">{t.empty}</div>}
          {!loading && !error && overview && allArtifacts.length > 0 && !artifact && <div className="otv-review-empty">{t.empty}</div>}
          {artifact && (
            <>
              <div className="otv-review-artifact-bar">
                <span className="otv-review-badge">{t.accepted} · {t.backend}: {artifact.backendId} · {artifact.backendVersion}</span>
                <code>{artifact.id}</code>
                <span>{t.generatedAt}: {new Date(artifact.createdAt).toLocaleString(locale)}</span>
              </div>
              {artifact.stage === 'storyboard'
                ? <StoryboardReview artifact={artifact} t={t} characterNames={characterNames} sceneNames={sceneNames} propNames={propNames} />
                : <StageSummary artifact={artifact} t={t} />}
              <details className="otv-review-validator">
                <summary>{t.validationOutput}</summary>
                <pre>{artifact.output || t.accepted}</pre>
              </details>
              <div className="otv-review-decision">
                <div className="otv-review-decision-buttons">
                  <Button type="button" variant={artifact.review?.decision === 'approved' ? 'primary' : 'secondary'} size="sm" disabled={busy} onClick={() => void decide('approved')}>{t.approve}</Button>
                  <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setShowNote(true)}>{t.requestChanges}</Button>
                </div>
                {artifact.review?.decision === 'changes_requested' && (
                  <div className="otv-review-saved-note">
                    <strong>{t.changesRequested}:</strong> {artifact.review.note || t.noNote}
                    {feedbackPrompt && (
                      <Button type="button" variant="primary" size="sm" onClick={() => { onUseAgentPrompt(feedbackPrompt); onClose(); }}>{t.bringToAgent}</Button>
                    )}
                  </div>
                )}
                {showNote && (
                  <div className="otv-review-note-editor">
                    <label htmlFor="otv-review-note">{t.noteTitle}</label>
                    <textarea id="otv-review-note" className="otv-sc-input" rows={3} value={note} placeholder={t.notePlaceholder} onChange={(event) => setNote(event.target.value)} />
                    <div className="otv-review-decision-buttons">
                      <Button type="button" variant="primary" size="sm" disabled={busy || !note.trim()} onClick={() => void decide('changes_requested', note)}>{t.submitChange}</Button>
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setShowNote(false)}>{t.cancel}</Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

type ReviewCopy = ReturnType<typeof useI18n>['production']['review'];

function StageSummary({ artifact, t }: { artifact: ProductionArtifactReview; t: ReviewCopy }) {
  const data = row(artifact.data);
  const source = text(data.source);
  const episodes = rows(data.episodes);
  const characters = rows(data.characters);
  const scenes = rows(data.scenes);
  const props = rows(data.props);
  const counts: string[] = [];
  if (episodes.length) counts.push(`${episodes.length} ${t.episodeCount}`);
  if (scenes.length) counts.push(`${scenes.length} ${t.scene}`);
  if (characters.length) counts.push(`${characters.length} ${t.characters}`);
  if (props.length) counts.push(`${props.length} ${t.props}`);
  return (
    <div className="otv-review-summary">
      <div className="otv-review-source">{source}</div>
      <div className="otv-review-chips">{counts.map((item) => <span key={item} className="otv-review-chip">{item}</span>)}</div>
      {artifact.stage === 'outline' && episodes.map((item) => (
        <article key={text(item.ep)} className="otv-review-episode-card">
          <strong>{t.episode} {text(item.ep)}</strong>
          <p>{text(item.synopsis)}</p>
          {text(item.hook) && <p><b>{text(item.hook)}</b></p>}
        </article>
      ))}
      {artifact.stage === 'characters' && characters.map((item) => (
        <article key={text(item.id)} className="otv-review-episode-card">
          <strong>{text(item.id)} · {text(item.name)}</strong>
          <p>{text(item.oneLiner) || text(row(item.persona).identity) || text(item.identity)}</p>
        </article>
      ))}
      {artifact.stage === 'art' && scenes.map((item) => (
        <article key={text(item.id)} className="otv-review-episode-card">
          <strong>{text(item.id)} · {text(item.name)}</strong>
          <p>{rows(item.anchors).map((anchor) => text(anchor.name)).join(' · ')}</p>
        </article>
      ))}
      {artifact.stage === 'script' && episodes.map((item) => (
        <article key={text(item.ep)} className="otv-review-episode-card">
          <strong>{t.episode} {text(item.ep)} · {text(item.targetSeconds)} {t.seconds}</strong>
          <p>{text(item.hook)}</p>
        </article>
      ))}
      {artifact.stage === 'staging' && rows(data.scenes).map((item, index) => (
        <article key={index} className="otv-review-episode-card">
          <strong>{t.episode} {text(item.ep)} · {t.scene} {text(item.sceneId)} · {text(item.lighting)}</strong>
          <p>{text(item.why)}</p>
        </article>
      ))}
      {!episodes.length && !characters.length && !scenes.length && !props.length && (
        <details><summary>{t.artifact}</summary><pre>{JSON.stringify(data, null, 2)}</pre></details>
      )}
    </div>
  );
}

interface StoryboardProps {
  artifact: ProductionArtifactReview;
  t: ReviewCopy;
  characterNames: Map<string, string>;
  sceneNames: Map<string, string>;
  propNames: Map<string, string>;
}

function StoryboardReview({ artifact, t, characterNames, sceneNames, propNames }: StoryboardProps) {
  const data = row(artifact.data);
  const episodes = rows(data.episodes);
  const allSegments = episodes.flatMap((episode) => rows(episode.segments).map((segment) => ({ episode: text(episode.ep), segment })));
  const allCuts = allSegments.flatMap(({ segment }) => rows(segment.cuts));
  const totalSeconds = allCuts.reduce((total, cut) => total + secondsOf(cut), 0);
  const resolveNames = (values: unknown, names: Map<string, string>, unknownLabel: string): string[] => {
    const ids = Array.isArray(values) ? values.map((value) => text(value)).filter(Boolean) : [];
    return ids.map((id) => names.get(id) || id || unknownLabel);
  };
  return (
    <div className="otv-review-storyboard">
      <div className="otv-review-story-header">
        <div className="otv-review-source">{text(data.source, t.storyboard)}</div>
        <div className="otv-review-chips">
          <span className="otv-review-chip">{text(data.aspectRatio)}</span>
          <span className="otv-review-chip">{episodes.length} {t.episodeCount}</span>
          <span className="otv-review-chip">{allSegments.length} {t.segmentCount}</span>
          <span className="otv-review-chip">{allCuts.length} {t.cutCount}</span>
          <span className="otv-review-chip">{t.total} {formatSeconds(totalSeconds)} {t.seconds}</span>
        </div>
      </div>
      {!episodes.length && <div className="otv-review-empty">{t.noStoryboard}</div>}
      {episodes.map((episode, epIndex) => {
        const segments = rows(episode.segments);
        return (
          <section key={text(episode.ep) || epIndex} className="otv-review-episode">
            <h3>{t.episode} {text(episode.ep)}</h3>
            {segments.map((segment, segmentIndex) => {
              const cuts = rows(segment.cuts);
              const segmentSeconds = cuts.reduce((total, cut) => total + secondsOf(cut), 0);
              const sceneId = String(text(segment.sceneId) || (typeof segment.sceneIndex === 'number' ? `S0${segment.sceneIndex}` : ''));
              return (
                <article key={text(segment.id) || segmentIndex} className="otv-review-segment" data-testid={`review-segment-${text(segment.id)}`}>
                  <header className="otv-review-segment-head">
                    <strong>{text(segment.id, `${epIndex + 1}-${segmentIndex + 1}`)}</strong>
                    <span>{t.scene} {sceneNames.get(sceneId) || sceneId || '—'}</span>
                    <span>{formatSeconds(segmentSeconds)} {t.seconds}</span>
                    <span>{cuts.length} {t.shot}</span>
                  </header>
                  {text(segment.blocking) && <p className="otv-review-blocking"><b>{t.blocking}: </b>{text(segment.blocking)}</p>}
                  <div className="otv-review-cuts">
                    {cuts.map((cut, cutIndex) => {
                      const people = resolveNames(cut.characters, characterNames, t.noCharacters);
                      const props = resolveNames(cut.props, propNames, t.props);
                      return (
                        <article key={`${text(segment.id)}-${cutIndex}`} className="otv-review-cut" data-testid={`review-cut-${cutIndex + 1}`}>
                          <div className="otv-review-cut-head">
                            <span className="otv-review-cut-number">{t.shot} {cutIndex + 1}</span>
                            <span className="otv-review-seconds">{secondsOf(cut)} {t.seconds}</span>
                            <span>{text(cut.size)} · {text(cut.camera)}</span>
                          </div>
                          <p className="otv-review-shot-action">{text(cut.shot) || '—'}</p>
                          <div className="otv-review-references">
                            {people.length > 0 && <span><b>{t.characters}: </b>{people.join(', ')}</span>}
                            {props.length > 0 && <span><b>{t.props}: </b>{props.join(', ')}</span>}
                          </div>
                          <details className="otv-review-prompt">
                            <summary>{t.framePrompt}</summary>
                            <p>{text(cut.frame)}</p>
                            {(text(cut.lens) || text(cut.cameraPosition) || text(cut.composition) || text(cut.eyeline) || text(cut.focus)) && (
                              <div className="otv-review-references">
                                <span>{[text(cut.lens), text(cut.cameraPosition), text(cut.composition), text(cut.eyeline), text(cut.focus)].filter(Boolean).join(' · ')}</span>
                              </div>
                            )}
                          </details>
                        </article>
                      );
                    })}
                  </div>
                  {(text(segment.soundscape) || text(segment.music) || text(segment.h3Prompt)) && (
                    <details className="otv-review-segment-details">
                      <summary>{t.referencePlan} / {t.soundscape} / {t.music} / {t.videoPrompt}</summary>
                      {text(segment.h3Prompt) && <><b>{t.videoPrompt}</b><pre>{text(segment.h3Prompt)}</pre></>}
                      {text(segment.soundscape) && <p><b>{t.soundscape}: </b>{text(segment.soundscape)}</p>}
                      {text(segment.music) && <p><b>{t.music}: </b>{text(segment.music)}</p>}
                    </details>
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
