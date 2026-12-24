import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  PRODUCTION_STAGES,
  PRODUCTION_STEP_STAGES,
  PRODUCTION_STAGE_PREREQUISITES,
  hasExplicitProductionCommand,
  isProductionBlueprintRequest,
  isProductionCreativeRequest,
  isProductionExecutionRequest,
  isProductionStatusQuestion,
  isProductionStage,
  productionStagesFromRequest,
  type ProductionArtifactRecord,
  type ProductionBackendInfo,
  type ProductionEffectiveSource,
  type ProductionEffectiveStage,
  type ProductionOverview,
  type ProductionProgressOverview,
  type ProductionProgressStage,
  type ProductionRunRecord,
  type ProductionSelection,
  type ProductionSettingsRecord,
  type ProductionStage,
  type ProductionStepAction,
  type ProductionStepApproval,
  type ProductionStepRequest,
  type ProductionStepRunRecord,
  type ProductionStepRunStageView,
  type ProductionStepRunView,
  type ProductionStepStage,
  type ProductionValidationRequest,
  type ProductionValidationResult,
} from '../../shared/production.ts';
import { ProductionBackendError, type AdapterValidationResult } from './backend.ts';
import type { ProductionRegistry } from './registry.ts';
import { writeJsonAtomic, type ProjectStore } from '../projects/store.ts';

export interface ProductionServiceOptions {
  /** Global production selection JSON. Defaults to `production-settings.json` beside OpenTV's config file. */
  settingsPath: string;
  registry: ProductionRegistry;
}

export interface ProductionAgentContext {
  backendIds: string[];
  stages: ProductionStage[];
  prompt: string;
  executionMode?: 'canvas-only';
}

function emptyRecord(): ProductionSettingsRecord {
  return { defaultBackend: null, stages: {}, updatedAt: null };
}

function asNullableBackendId(value: unknown, field: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') {
    throw new ProductionBackendError('PRODUCTION_SETTINGS_INVALID', `${field} must be a backend id string or null.`);
  }
  const id = value.trim();
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(id)) {
    throw new ProductionBackendError('PRODUCTION_SETTINGS_INVALID', `${field} is not a valid backend id.`);
  }
  return id;
}

/** Parse an untrusted settings payload into the complete, canonical selection shape. */
export function parseProductionSelection(raw: unknown): ProductionSelection {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ProductionBackendError('PRODUCTION_SETTINGS_INVALID', 'Production selection must be a JSON object.');
  }
  const body = raw as Record<string, unknown>;
  const defaultBackend = asNullableBackendId(body.defaultBackend, 'defaultBackend');
  const rawStages = body.stages ?? {};
  if (!rawStages || typeof rawStages !== 'object' || Array.isArray(rawStages)) {
    throw new ProductionBackendError('PRODUCTION_SETTINGS_INVALID', 'stages must be an object.');
  }
  const stages: Partial<Record<ProductionStage, string | null>> = {};
  for (const [stage, value] of Object.entries(rawStages as Record<string, unknown>)) {
    if (!isProductionStage(stage)) {
      throw new ProductionBackendError('PRODUCTION_SETTINGS_INVALID', `Unknown production stage: ${stage}`);
    }
    stages[stage] = asNullableBackendId(value, `stages.${stage}`);
  }
  return { defaultBackend, stages };
}

function normalizedRecord(raw: unknown): ProductionSettingsRecord | null {
  if (raw === null) return null;
  const record = parseProductionSelection(raw);
  const updatedAtRaw = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).updatedAt : undefined;
  return {
    ...record,
    updatedAt: typeof updatedAtRaw === 'string' && Number.isFinite(Date.parse(updatedAtRaw)) ? updatedAtRaw : null,
  };
}

async function readJsonOrNull(filePath: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as unknown;
  } catch (error) {
    const failure = error as NodeJS.ErrnoException;
    if (failure?.code === 'ENOENT') return null;
    throw new ProductionBackendError(
      'PRODUCTION_SETTINGS_INVALID',
      `Cannot read production settings (${failure?.code ?? 'invalid JSON'}).`,
      500,
    );
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function shortText(text: string, max = 120_000): string {
  return text.length > max ? `${text.slice(0, max)}\n...[truncated]` : text;
}

/**
 * Owns production selection and artifact provenance. Project data lives inside
 * each project's own directory; only global defaults live beside OpenTV config.
 * No model calls or image generation happen here: those stay in Agent/provider
 * code, so switching a production backend never changes billing or media logic.
 */
export class ProductionService {
  readonly settingsPath: string;
  readonly registry: ProductionRegistry;
  private readonly store: ProjectStore;
  private readonly stepRunQueues = new Map<string, Promise<unknown>>();

  constructor(store: ProjectStore, options: ProductionServiceOptions) {
    this.store = store;
    this.registry = options.registry;
    this.settingsPath = path.resolve(options.settingsPath);
  }

  listBackends(): ProductionBackendInfo[] {
    return this.registry.list();
  }

  private assertSelectable(id: string, stage?: ProductionStage): void {
    const backend = this.registry.get(id);
    if (!backend) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_UNKNOWN', `Unknown production backend: ${id}`);
    }
    if (!backend.info.available) {
      throw new ProductionBackendError(
        'PRODUCTION_BACKEND_UNAVAILABLE',
        backend.info.availabilityReason ?? `Production backend is unavailable: ${id}`,
        409,
      );
    }
    if (stage && !backend.info.capabilities.includes(stage)) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_UNSUPPORTED',
        `Production backend ${id} does not support the ${stage} stage.`,
      );
    }
  }

  private validateSelection(raw: unknown): ProductionSelection {
    const selection = parseProductionSelection(raw);
    if (selection.defaultBackend) this.assertSelectable(selection.defaultBackend);
    for (const stage of PRODUCTION_STAGES) {
      const id = selection.stages[stage];
      if (id) this.assertSelectable(id, stage);
    }
    return selection;
  }

  async getGlobalSettings(): Promise<ProductionSettingsRecord> {
    return normalizedRecord(await readJsonOrNull(this.settingsPath)) ?? emptyRecord();
  }

  getProjectSettingsPath(projectRoot: string): string {
    return path.join(projectRoot, 'production', 'settings.json');
  }

  async getProjectSettings(projectId: string): Promise<ProductionSettingsRecord> {
    const project = await this.store.getProject(projectId);
    return normalizedRecord(await readJsonOrNull(this.getProjectSettingsPath(project.rootDir))) ?? emptyRecord();
  }

  private resolveStage(
    stage: ProductionStage,
    global: ProductionSettingsRecord,
    project: ProductionSettingsRecord | null,
  ): ProductionEffectiveStage {
    const candidates: Array<{ id: string | null | undefined; source: ProductionEffectiveSource }> = [
      { id: project?.stages[stage], source: 'project-stage' },
      { id: project?.defaultBackend, source: 'project-default' },
      { id: global.stages[stage], source: 'global-stage' },
      { id: global.defaultBackend, source: 'global-default' },
    ];
    for (const candidate of candidates) {
      if (!candidate.id) continue;
      const backend = this.registry.get(candidate.id);
      // An old/default backend that does not cover this stage is skipped, so a
      // partial backend can be used where it fits without blocking other stages.
      if (!backend || !backend.info.capabilities.includes(stage)) continue;
      return {
        stage,
        backendId: backend.info.id,
        backendName: backend.info.name,
        backendVersion: backend.info.version,
        source: candidate.source,
        available: backend.info.available,
      };
    }
    for (const backend of this.registry.list()) {
      if (!backend.capabilities.includes(stage)) continue;
      return {
        stage,
        backendId: backend.id,
        backendName: backend.name,
        backendVersion: backend.version,
        source: 'builtin-default',
        available: backend.available,
      };
    }
    return {
      stage,
      backendId: null,
      backendName: null,
      backendVersion: null,
      source: 'unassigned',
      available: false,
    };
  }

  // Serialize read-modify-write transitions of the staged review run per project.
  private withStepRunLock<T>(projectId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.stepRunQueues.get(projectId) ?? Promise.resolve();
    const next = previous.catch(() => {
      // fail-open: a failed earlier transition must not block later transitions for the same project.
      return undefined;
    }).then(run);
    this.stepRunQueues.set(projectId, next);
    void next.finally(() => {
      if (this.stepRunQueues.get(projectId) === next) this.stepRunQueues.delete(projectId);
    }).catch(() => {
      // fail-open: removing the finished queue entry is best-effort cleanup.
      return undefined;
    });
    return next;
  }

  getStepRunPath(projectRoot: string): string {
    return path.join(projectRoot, 'production', 'step-run.json');
  }

  private normalizeStepRunRecord(raw: unknown, projectId: string): ProductionStepRunRecord {
    const invalid = () => new ProductionBackendError(
      'PRODUCTION_STAGE_RUN_INVALID',
      'The saved staged production run is invalid.',
      500,
    );
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
    const body = raw as Record<string, unknown>;
    if (
      body.schemaVersion !== 1 ||
      typeof body.id !== 'string' || !body.id ||
      typeof body.projectId !== 'string' || body.projectId !== projectId ||
      typeof body.sessionId !== 'string' || !body.sessionId ||
      (body.currentStage !== null && (
        typeof body.currentStage !== 'string' ||
        !PRODUCTION_STEP_STAGES.includes(body.currentStage as ProductionStepStage)
      )) ||
      !body.approvals || typeof body.approvals !== 'object' || Array.isArray(body.approvals) ||
      typeof body.createdAt !== 'string' || !Number.isFinite(Date.parse(body.createdAt)) ||
      typeof body.updatedAt !== 'string' || !Number.isFinite(Date.parse(body.updatedAt))
    ) {
      throw invalid();
    }
    const approvals: Partial<Record<ProductionStepStage, ProductionStepApproval>> = {};
    for (const [stage, value] of Object.entries(body.approvals as Record<string, unknown>)) {
      if (!PRODUCTION_STEP_STAGES.includes(stage as ProductionStepStage)) continue;
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const record = value as Record<string, unknown>;
      if (
        typeof record.artifactId !== 'string' || !record.artifactId ||
        typeof record.approvedAt !== 'string' || !Number.isFinite(Date.parse(record.approvedAt))
      ) continue;
      approvals[stage as ProductionStepStage] = {
        artifactId: record.artifactId,
        approvedAt: record.approvedAt,
      };
    }
    return {
      schemaVersion: 1,
      id: body.id,
      projectId: body.projectId,
      sessionId: body.sessionId,
      currentStage: body.currentStage as ProductionStepStage | null,
      approvals,
      createdAt: body.createdAt,
      updatedAt: body.updatedAt,
    };
  }

  private async readStepRunRecord(projectRoot: string, projectId: string): Promise<ProductionStepRunRecord | null> {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(this.getStepRunPath(projectRoot), 'utf8')) as unknown;
    } catch (error) {
      const failure = error as NodeJS.ErrnoException;
      if (failure?.code === 'ENOENT') return null;
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_RUN_INVALID',
        'Cannot read the saved staged production run.',
        500,
      );
    }
    return this.normalizeStepRunRecord(raw, projectId);
  }

  private async writeStepRunRecord(projectRoot: string, record: ProductionStepRunRecord): Promise<void> {
    const file = this.getStepRunPath(projectRoot);
    await mkdir(path.dirname(file), { recursive: true });
    await writeJsonAtomic(file, record);
  }

  private normalizeStepRequest(request: ProductionStepRequest): {
    action: ProductionStepAction;
    stage: ProductionStepStage;
  } {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new ProductionBackendError('PRODUCTION_STAGE_INVALID', 'Invalid staged production request.', 400);
    }
    const action = request.action;
    if (action !== 'start' && action !== 'stage' && action !== 'revise') {
      throw new ProductionBackendError('PRODUCTION_STAGE_INVALID', 'Invalid staged production action.', 400);
    }
    const rawStage = request.stage;
    if (action === 'start') {
      if (rawStage !== undefined && rawStage !== 'outline') {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_INVALID',
          'A staged production run starts at the outline stage.',
          400,
        );
      }
      return { action, stage: 'outline' };
    }
    if (
      typeof rawStage !== 'string' ||
      !PRODUCTION_STEP_STAGES.includes(rawStage as ProductionStepStage)
    ) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_INVALID',
        'The staged production action requires one of the six shuohao text stages.',
        400,
      );
    }
    return { action, stage: rawStage as ProductionStepStage };
  }

  /** True while a staged run tied to this conversation still has stages to review. */
  async hasActiveStageRun(projectId: string, sessionId: string): Promise<boolean> {
    const project = await this.store.getProject(projectId);
    const record = await this.readStepRunRecord(project.rootDir, projectId);
    return Boolean(record && record.currentStage !== null && record.sessionId === sessionId);
  }

  /**
   * Validate a forced staged turn before it is prepared. The start action only
   * checks state here; the run is created when the turn actually begins.
   */
  async validateStepRunTurn(
    projectId: string,
    sessionId: string,
    request: ProductionStepRequest,
  ): Promise<{ action: ProductionStepAction; stage: ProductionStepStage }> {
    const step = this.normalizeStepRequest(request);
    const project = await this.store.getProject(projectId);
    const record = await this.readStepRunRecord(project.rootDir, projectId);
    if (step.action === 'start') {
      if (record && record.currentStage !== null) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_RUN_ACTIVE',
          'A staged production run is already in progress. Review or end it before starting a new one.',
          409,
        );
      }
      return step;
    }
    if (!record) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_RUN_REQUIRED',
        'Start the staged shuohao run first.',
        409,
      );
    }
    if (record.currentStage === null) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_RUN_COMPLETE',
        'This staged production run is already complete.',
        409,
      );
    }
    if (record.sessionId !== sessionId) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_RUN_SESSION',
        'The staged production run belongs to another conversation.',
        409,
      );
    }
    if (record.currentStage !== step.stage) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_OUT_OF_ORDER',
        `The current stage is ${record.currentStage}. Approve it before continuing to ${step.stage}.`,
        409,
      );
    }
    const latest = await this.latestAcceptedArtifact(project.rootDir, step.stage, 'shuohao');
    const approved = Boolean(latest && record.approvals[step.stage]?.artifactId === latest.id);
    if (step.action === 'stage' && latest && !approved) {
      throw new ProductionBackendError(
        'PRODUCTION_STAGE_REVIEW_REQUIRED',
        `The ${step.stage} stage is awaiting user review. Approve it or request changes before continuing.`,
        409,
      );
    }
    if (step.action === 'revise') {
      if (!latest) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_NOT_REVIEWABLE',
          `The ${step.stage} stage has no validated artifact to revise yet.`,
          409,
        );
      }
      if (approved) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_REVIEW_REQUIRED',
          `The ${step.stage} stage is already approved.`,
          409,
        );
      }
    }
    return step;
  }

  /** Live review state for the forced stage-by-stage workflow. */
  async getStepRunView(projectId: string): Promise<ProductionStepRunView | null> {
    const project = await this.store.getProject(projectId);
    const record = await this.readStepRunRecord(project.rootDir, projectId);
    if (!record) return null;
    const stages: ProductionStepRunStageView[] = [];
    let currentAwaitingReview = false;
    for (const stage of PRODUCTION_STEP_STAGES) {
      const latest = await this.latestAcceptedArtifact(project.rootDir, stage, 'shuohao');
      const approval = record.approvals[stage];
      const approved = Boolean(latest && approval && approval.artifactId === latest.id);
      if (stage === record.currentStage && latest && !approved) currentAwaitingReview = true;
      stages.push({
        stage,
        accepted: Boolean(latest),
        ...(latest ? { artifactId: latest.id, acceptedAt: latest.createdAt } : {}),
        approved,
        ...(approved && approval ? { approvedAt: approval.approvedAt } : {}),
      });
    }
    return {
      id: record.id,
      projectId,
      sessionId: record.sessionId,
      status: record.currentStage === null ? 'complete' : currentAwaitingReview ? 'review' : 'running',
      currentStage: record.currentStage,
      stages,
      startedAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  /**
   * Record an explicit user approval of the current stage's latest validated
   * artifact and advance the review pointer to the next stage.
   */
  async approveStepRun(
    projectId: string,
    input: { sessionId: string; stage: ProductionStage; artifactId?: string },
  ): Promise<ProductionStepRunView | null> {
    return this.withStepRunLock(projectId, async () => {
      const project = await this.store.getProject(projectId);
      const record = await this.readStepRunRecord(project.rootDir, projectId);
      if (!record) {
        throw new ProductionBackendError('PRODUCTION_STAGE_RUN_REQUIRED', 'Start the staged shuohao run first.', 409);
      }
      if (!PRODUCTION_STEP_STAGES.includes(input.stage as ProductionStepStage)) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_INVALID',
          'Only the six shuohao text stages can be approved.',
          400,
        );
      }
      const stage = input.stage as ProductionStepStage;
      if (record.currentStage === null) {
        throw new ProductionBackendError('PRODUCTION_STAGE_RUN_COMPLETE', 'This staged production run is already complete.', 409);
      }
      if (record.sessionId !== input.sessionId) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_RUN_SESSION',
          'The staged production run belongs to another conversation.',
          409,
        );
      }
      const latest = await this.latestAcceptedArtifact(project.rootDir, stage, 'shuohao');
      if (latest && record.approvals[stage]?.artifactId === latest.id) {
        return this.getStepRunView(projectId);
      }
      if (record.currentStage !== stage) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_OUT_OF_ORDER',
          `The current stage is ${record.currentStage}. Approve it before ${stage}.`,
          409,
        );
      }
      if (!latest) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_NOT_ACCEPTED',
          `The ${stage} stage has no validated artifact to approve yet.`,
          409,
        );
      }
      if (input.artifactId && input.artifactId !== latest.id) {
        throw new ProductionBackendError(
          'PRODUCTION_ARTIFACT_CHANGED',
          'The stage artifact changed. Review the latest artifact before approving.',
          409,
        );
      }
      const now = new Date().toISOString();
      const index = PRODUCTION_STEP_STAGES.indexOf(stage);
      const nextStage = PRODUCTION_STEP_STAGES[index + 1] ?? null;
      await this.writeStepRunRecord(project.rootDir, {
        ...record,
        approvals: { ...record.approvals, [stage]: { artifactId: latest.id, approvedAt: now } },
        currentStage: nextStage,
        updatedAt: now,
      });
      return this.getStepRunView(projectId);
    });
  }

  /** End a staged run so the user can leave or restart it without approving the current stage. */
  async cancelStepRun(projectId: string, sessionId: string): Promise<boolean> {
    return this.withStepRunLock(projectId, async () => {
      const project = await this.store.getProject(projectId);
      const record = await this.readStepRunRecord(project.rootDir, projectId);
      if (!record) return false;
      if (record.sessionId !== sessionId) {
        throw new ProductionBackendError(
          'PRODUCTION_STAGE_RUN_SESSION',
          'The staged production run belongs to another conversation.',
          409,
        );
      }
      await rm(this.getStepRunPath(project.rootDir), { force: true });
      return true;
    });
  }

  async getLatestStageArtifact(projectId: string, stage: ProductionStage): Promise<ProductionArtifactRecord | null> {
    const project = await this.store.getProject(projectId);
    return this.latestAcceptedArtifact(project.rootDir, stage, 'shuohao');
  }

  /**
   * Force one shuohao stage turn for the staged review workflow. The stage is
   * chosen by the persisted run state, never by message-text heuristics.
   */
  async buildStagedAgentContext(
    projectId: string,
    sessionId: string,
    request: ProductionStepRequest,
  ): Promise<ProductionAgentContext> {
    const step = this.normalizeStepRequest(request);
    let record: ProductionStepRunRecord;
    if (step.action === 'start') {
      record = await this.withStepRunLock(projectId, async () => {
        const project = await this.store.getProject(projectId);
        const existing = await this.readStepRunRecord(project.rootDir, projectId);
        if (existing && existing.currentStage !== null) {
          throw new ProductionBackendError(
            'PRODUCTION_STAGE_RUN_ACTIVE',
            'A staged production run is already in progress. Review or end it before starting a new one.',
            409,
          );
        }
        const now = new Date().toISOString();
        const next: ProductionStepRunRecord = {
          schemaVersion: 1,
          id: `step-${randomUUID()}`,
          projectId,
          sessionId,
          currentStage: 'outline',
          approvals: {},
          createdAt: now,
          updatedAt: now,
        };
        await this.writeStepRunRecord(project.rootDir, next);
        return next;
      });
    } else {
      await this.validateStepRunTurn(projectId, sessionId, request);
      const project = await this.store.getProject(projectId);
      const existing = await this.readStepRunRecord(project.rootDir, projectId);
      if (!existing) {
        throw new ProductionBackendError('PRODUCTION_STAGE_RUN_REQUIRED', 'Start the staged shuohao run first.', 409);
      }
      record = existing;
    }
    const project = await this.store.getProject(projectId);
    const backend = this.registry.get('shuohao');
    if (!backend?.info.available || !backend.buildAgentPrompt) {
      throw new ProductionBackendError(
        'PRODUCTION_BACKEND_UNAVAILABLE',
        backend?.info.availabilityReason ?? 'shuohao is unavailable.',
        409,
      );
    }
    const acceptedArtifacts: Array<{ stage: ProductionStage; artifactId: string; path: string }> = [];
    for (const stage of PRODUCTION_STEP_STAGES) {
      if (stage === step.stage) continue;
      const approval = record.approvals[stage];
      if (!approval) continue;
      const latest = await this.latestAcceptedArtifact(project.rootDir, stage, 'shuohao');
      if (!latest || latest.id !== approval.artifactId) continue;
      acceptedArtifacts.push({
        stage,
        artifactId: latest.id,
        path: path.join(project.rootDir, 'production', 'artifacts', stage, `${latest.id}.json`).replaceAll('\\', '/'),
      });
    }
    const index = PRODUCTION_STEP_STAGES.indexOf(step.stage);
    const basePrompt = await backend.buildAgentPrompt({
      stages: [step.stage],
      acceptedArtifacts,
      blueprint: false,
    });
    const reviewGate = [
      `<production_review_gate stage="${step.stage}" index="${index + 1}" total="${PRODUCTION_STEP_STAGES.length}">`,
      `STAGED REVIEW MODE: execute ONLY the ${step.stage} stage and its validation in this turn.`,
      'After opentv_production_validate_artifact returns ok:true with an artifactId, stop immediately and report the artifactId with a brief review summary.',
      'Do not start any later stage, do not build later-stage canvas nodes, do not call run_node/run_workflow or any media generation, and do not try to skip the user review.',
      'If the user requested changes to this stage, update only this stage, validate it again, and stop for review again.',
      'The user must approve this stage in OpenTV before the next stage is sent.',
      '</production_review_gate>',
    ].join('\n');
    return {
      backendIds: [backend.info.id],
      stages: [step.stage],
      prompt: `${basePrompt}\n\n${reviewGate}`,
      executionMode: 'canvas-only',
    };
  }

  effectiveSelection(
    global: ProductionSettingsRecord,
    project: ProductionSettingsRecord | null,
  ): ProductionEffectiveStage[] {
    return PRODUCTION_STAGES.map((stage) => this.resolveStage(stage, global, project));
  }

  private async latestAcceptedArtifact(
    projectRoot: string,
    stage: ProductionStage,
    backendId: string,
  ): Promise<ProductionArtifactRecord | null> {
    const dir = path.join(projectRoot, 'production', 'artifacts', stage);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw error;
    }
    let latest: ProductionArtifactRecord | null = null;
    for (const name of names.filter((item) => item.endsWith('.json'))) {
      try {
        const record = JSON.parse(await readFile(path.join(dir, name), 'utf8')) as ProductionArtifactRecord;
        if (record.schemaVersion !== 1 || record.stage !== stage || record.backend.id !== backendId || !record.validation?.passed) continue;
        if (!latest || Date.parse(record.createdAt) > Date.parse(latest.createdAt)) latest = record;
      } catch (error) {
        console.warn(`[OpenTV] Ignoring unreadable production artifact ${stage}/${name}:`, error instanceof Error ? error.message : error);
      }
    }
    return latest;
  }

  /**
   * Route explicit production-stage requests to the effective backend's real
   * skill files. Missing prerequisites are included; accepted upstream
   * artifacts are referenced instead of regenerating them.
   */
  async buildAgentContext(
    projectId: string,
    messageText: string,
    previousUserMessages: readonly string[] = [],
  ): Promise<ProductionAgentContext | null> {
    // A click or quick "继续" turn carries no intent by itself. Inherit the
    // nearest previous real user request so it is still routed through the
    // selected engine instead of falling back to the generic Agent pipeline.
    const isContinuation = /^\s*(?:请)?(?:继续|接着|往下|continue\b|go on\b|proceed\b)/iu.test(messageText);
    const inherited = isContinuation
      ? [...previousUserMessages].reverse().find((text) => text.trim() && !/^\s*(?:请)?(?:继续|接着|往下|continue\b|go on\b|proceed\b)/iu.test(text))
      : undefined;
    const routingText = inherited ?? messageText;
    const explicitCommand = hasExplicitProductionCommand(routingText);
    const mentionsBackend = isProductionBlueprintRequest(routingText);
    const creativeRequest = isProductionCreativeRequest(routingText);
    const executionRequest = isProductionExecutionRequest(routingText);
    const statusQuestion = isProductionStatusQuestion(routingText);
    if (statusQuestion && !explicitCommand) return null;
    if (executionRequest && !explicitCommand) return null;
    if (!explicitCommand && !mentionsBackend && !creativeRequest) return null;
    const project = await this.store.getProject(projectId);
    const global = await this.getGlobalSettings();
    const projectSettings = normalizedRecord(await readJsonOrNull(this.getProjectSettingsPath(project.rootDir))) ?? emptyRecord();
    const effective = (stage: ProductionStage) => this.resolveStage(stage, global, projectSettings);
    const textStages = PRODUCTION_STAGES.filter((stage) => stage !== 'character-refs');
    // Selecting shuohao as the project's real default applies to every
    // pre-production text stage. Ordinary creative requests then get the full
    // pipeline and a pending-only canvas blueprint without needing magic words.
    const configuredShuohaoDefault = textStages.every((stage) => {
      const resolved = effective(stage);
      return resolved.backendId === 'shuohao' && resolved.available;
    });
    const blueprint = !explicitCommand && (mentionsBackend || (configuredShuohaoDefault && creativeRequest));
    const requested = blueprint
      ? textStages
      : productionStagesFromRequest(routingText).filter((stage) => stage !== 'character-refs');
    if (!requested.length) return null;
    const selected = new Set<ProductionStage>(requested);
    const accepted = new Map<ProductionStage, { record: ProductionArtifactRecord; backendId: string; path: string }>();
    const expanded = new Set<ProductionStage>();
    const addPrerequisites = async (stage: ProductionStage): Promise<void> => {
      if (expanded.has(stage)) return;
      expanded.add(stage);
      for (const prerequisite of PRODUCTION_STAGE_PREREQUISITES[stage]) {
        if (!selected.has(prerequisite)) {
          const prerequisiteBackend = effective(prerequisite).backendId;
          const latest = prerequisiteBackend
            ? await this.latestAcceptedArtifact(project.rootDir, prerequisite, prerequisiteBackend)
            : null;
          if (latest && prerequisiteBackend) {
            accepted.set(prerequisite, {
              record: latest,
              backendId: prerequisiteBackend,
              path: path.join(project.rootDir, 'production', 'artifacts', prerequisite, `${latest.id}.json`),
            });
          } else {
            selected.add(prerequisite);
          }
        }
        await addPrerequisites(prerequisite);
      }
    };
    for (const stage of requested) await addPrerequisites(stage);
    // Optional cross-stage inputs (art/cast for a screenplay, art/cast for
    // storyboard) are not hard prerequisites, but accepted ones should still
    // reach the adapter when they exist and are not being regenerated.
    for (const stage of PRODUCTION_STAGES) {
      if (selected.has(stage)) continue;
      const backendId = effective(stage).backendId;
      if (!backendId) continue;
      const latest = await this.latestAcceptedArtifact(project.rootDir, stage, backendId);
      if (!latest) continue;
      accepted.set(stage, {
        record: latest,
        backendId,
        path: path.join(project.rootDir, 'production', 'artifacts', stage, `${latest.id}.json`),
      });
    }

    const grouped = new Map<string, ProductionStage[]>();
    for (const stage of PRODUCTION_STAGES) {
      if (!selected.has(stage)) continue;
      const backendId = effective(stage).backendId;
      if (!backendId) continue;
      const group = grouped.get(backendId) ?? [];
      group.push(stage);
      grouped.set(backendId, group);
    }
    const prompts: string[] = [];
    const activeBackendIds: string[] = [];
    for (const [backendId, stages] of grouped) {
      const backend = this.registry.get(backendId);
      if (!backend?.info.available || !backend.buildAgentPrompt) continue;
      const acceptedArtifacts = [...accepted.entries()]
        .filter(([, item]) => item.backendId === backendId)
        .map(([stage, item]) => ({
          stage,
          artifactId: item.record.id,
          path: item.path.replaceAll('\\', '/'),
        }));
      prompts.push(await backend.buildAgentPrompt({ stages, acceptedArtifacts, blueprint }));
      activeBackendIds.push(backendId);
    }
    return prompts.length
      ? {
          backendIds: activeBackendIds,
          stages: PRODUCTION_STAGES.filter((stage) => selected.has(stage)),
          prompt: prompts.join('\n\n'),
          ...(blueprint ? { executionMode: 'canvas-only' as const } : {}),
        }
      : null;
  }

  async overview(projectId?: string | null): Promise<ProductionOverview> {
    const global = await this.getGlobalSettings();
    const project = projectId ? await this.getProjectSettings(projectId) : null;
    return {
      backends: this.listBackends(),
      stages: PRODUCTION_STAGES,
      global,
      projectId: projectId || null,
      project,
      effective: this.effectiveSelection(global, project),
    };
  }

  async updateGlobalSettings(raw: unknown): Promise<ProductionSettingsRecord> {
    const selection = this.validateSelection(raw);
    const record: ProductionSettingsRecord = { ...selection, updatedAt: new Date().toISOString() };
    await writeJsonAtomic(this.settingsPath, record);
    return record;
  }

  async updateProjectSettings(projectId: string, raw: unknown): Promise<ProductionSettingsRecord> {
    const selection = this.validateSelection(raw);
    const project = await this.store.getProject(projectId);
    const record: ProductionSettingsRecord = { ...selection, updatedAt: new Date().toISOString() };
    await writeJsonAtomic(this.getProjectSettingsPath(project.rootDir), record);
    return record;
  }

  /**
   * Validate a caller-supplied artifact with the effective backend. Only a
   * backend-accepted artifact becomes immutable project history. Failed runs
   * are recorded too, so provenance never hides a rejected submission.
   */
  async validateArtifact(
    projectId: string,
    stage: ProductionStage,
    request: ProductionValidationRequest,
  ): Promise<ProductionValidationResult> {
    const project = await this.store.getProject(projectId);
    const global = await this.getGlobalSettings();
    const projectSettings = normalizedRecord(await readJsonOrNull(this.getProjectSettingsPath(project.rootDir))) ?? emptyRecord();
    const selected = this.resolveStage(stage, global, projectSettings);
    if (!selected.backendId) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_NOT_SELECTED', `No production backend is assigned to the ${stage} stage.`, 409);
    }
    const backend = this.registry.get(selected.backendId);
    if (!backend) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_NOT_SELECTED', `Production backend ${selected.backendId} is not registered.`, 409);
    }
    if (!backend.info.available) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_UNAVAILABLE', backend.info.availabilityReason ?? 'Production backend is unavailable.', 409);
    }
    if (!backend.info.validationStages.includes(stage) || !backend.validate) {
      throw new ProductionBackendError(
        'PRODUCTION_OPERATION_UNSUPPORTED',
        `Production backend ${backend.info.id} cannot validate the ${stage} stage.`,
      );
    }
    if (!request || typeof request !== 'object' || request.artifact === undefined) {
      throw new ProductionBackendError('PRODUCTION_ARTIFACT_REQUIRED', 'A JSON artifact is required for validation.');
    }
    const validatedAt = new Date().toISOString();
    const adapterResult: AdapterValidationResult = await backend.validate({ stage, request });
    const runId = randomUUID();
    const artifactHash = sha256(JSON.stringify(request.artifact));
    const artifactId = adapterResult.ok ? `${stage}-${artifactHash.slice(0, 16)}` : undefined;
    const result: ProductionValidationResult = {
      runId,
      stage,
      backendId: backend.info.id,
      backendVersion: backend.info.version,
      ok: adapterResult.ok,
      exitCode: adapterResult.exitCode,
      output: shortText(adapterResult.output),
      validatedAt,
      ...(artifactId ? { artifactId, artifactHash } : {}),
    };
    const productionDir = path.join(project.rootDir, 'production');
    if (artifactId) {
      const dir = path.join(productionDir, 'artifacts', stage);
      const file = path.join(dir, `${artifactId}.json`);
      if (!existsSync(file)) {
        const record: ProductionArtifactRecord = {
          schemaVersion: 1,
          id: artifactId,
          projectId,
          stage,
          createdAt: validatedAt,
          backend: {
            id: backend.info.id,
            version: backend.info.version,
            ...(backend.info.sourceRevision ? { revision: backend.info.sourceRevision } : {}),
          },
          artifactHash,
          data: request.artifact,
          validation: {
            passed: true,
            exitCode: 0,
            output: shortText(adapterResult.output),
            validatedAt,
          },
        };
        await mkdir(dir, { recursive: true });
        try {
          await writeFile(file, JSON.stringify(record, null, 2), { encoding: 'utf8', flag: 'wx' });
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== 'EEXIST') throw error;
        }
      }
    }
    const runRecord: ProductionRunRecord = { schemaVersion: 1, createdAt: validatedAt, ...result };
    await writeJsonAtomic(path.join(productionDir, 'runs', `${runId}.json`), runRecord);
    return result;
  }

  /** Lightweight live progress read model for the Agent panel. It only
   * aggregates accepted artifacts and canvas node states; no prompts or
   * artifact payloads are sent to the browser. */
  async getProgressOverview(projectId: string): Promise<ProductionProgressOverview> {
    const project = await this.store.getProject(projectId);
    const global = await this.getGlobalSettings();
    const projectSettings = normalizedRecord(await readJsonOrNull(this.getProjectSettingsPath(project.rootDir))) ?? emptyRecord();
    const textStages = PRODUCTION_STAGES.filter((stage) => stage !== 'character-refs');
    const usesShuohao = textStages.every((stage) => {
      const resolved = this.resolveStage(stage, global, projectSettings);
      return resolved.backendId === 'shuohao' && resolved.available;
    });
    const stages: ProductionProgressStage[] = [];
    if (usesShuohao) {
      for (const stage of textStages) {
        let latest: ProductionArtifactRecord | null = null;
        const dir = path.join(project.rootDir, 'production', 'artifacts', stage);
        let names: string[] = [];
        try {
          names = (await readdir(dir)).filter((name) => name.endsWith('.json'));
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
        }
        for (const name of names) {
          try {
            const record = JSON.parse(await readFile(path.join(dir, name), 'utf8')) as ProductionArtifactRecord;
            if (record.schemaVersion !== 1 || record.stage !== stage || !record.validation?.passed) continue;
            if (!latest || Date.parse(record.createdAt) > Date.parse(latest.createdAt)) latest = record;
          } catch (error) {
            console.warn('[OpenTV] Ignoring unreadable production progress artifact:', error instanceof Error ? error.message : error);
          }
        }
        stages.push({
          stage,
          accepted: Boolean(latest),
          ...(latest ? { artifactId: latest.id, acceptedAt: latest.createdAt } : {}),
        });
      }
    }
    let canvas = { total: 0, pending: 0, running: 0, completed: 0, failed: 0 };
    if (usesShuohao) {
      try {
        const document = await this.store.getCanvas(project.id);
        for (const node of document.nodes) {
          const status = (node.data as { status?: unknown } | undefined)?.status;
          canvas.total += 1;
          if (status === 'running' || status === 'queued' || status === 'starting') canvas.running += 1;
          else if (status === 'completed' || status === 'success') canvas.completed += 1;
          else if (status === 'error' || status === 'failed') canvas.failed += 1;
          else canvas.pending += 1;
        }
      } catch (error) {
        console.warn('[OpenTV] Failed to read canvas progress:', error instanceof Error ? error.message : error);
      }
    }
    let stageRun: ProductionStepRunView | null = null;
    try {
      stageRun = await this.getStepRunView(projectId);
    } catch (error) {
      console.warn('[OpenTV] Failed to read staged production progress:', error instanceof Error ? error.message : error);
    }
    return { projectId, usesShuohao, stages, canvas, stageRun, updatedAt: new Date().toISOString() };
  }
}
