import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  PRODUCTION_STAGES,
  productionStagesFromRequest,
  type ProductionOverview,
  type ProductionProgressOverview,
  type ProductionBackendInfo,
  type ProductionValidationResult,
  type ProductionSelection,
  type ProductionStage,
} from '../shared/production.ts';
import { ProjectStore } from '../server/projects/store.ts';
import {
  ProductionBackendError,
  type ProductionBackend,
} from '../server/production/backend.ts';
import { createProductionRegistry } from '../server/production/registry.ts';
import { ProductionService } from '../server/production/service.ts';
import { SHUOHAO_SOURCE_REVISION } from '../server/production/shuohao.ts';
import { createServer as createFixtureServer } from './fixtures/server.ts';
import { OPENTV_MCP_TOOL_MAP } from '../server/mcp/tools.ts';
import { AgentRuntime } from '../server/agents/runtime.ts';
import { ProviderService } from '../server/providers/store.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHUOHAO_ROOT = path.join(REPO_ROOT, 'production-backends', 'shuohao', 'skills');

describe('OpenTV production backend contract and switching', () => {
  const tempDirs: string[] = [];

  async function makeTempDir(prefix: string): Promise<string> {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  async function makeService() {
    const root = await makeTempDir('opentv-production-');
    const store = new ProjectStore(path.join(root, 'projects'));
    const { project } = await store.createProject({ name: 'Production test', kind: 'short-drama' });
    const registry = createProductionRegistry();
    const service = new ProductionService(store, {
      settingsPath: path.join(root, 'production-settings.json'),
      registry,
    });
    return { root, store, project, registry, service };
  }

  after(async () => {
    for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
  });

  it('describes the pinned shuohao backend and its deterministic validation boundary', async () => {
    const { service, project } = await makeService();
    const overview = await service.overview(project.id);
    const backend = overview.backends.find((item) => item.id === 'shuohao');
    assert.ok(backend);
    assert.equal(backend.available, true);
    assert.equal(backend.license, 'Apache-2.0');
    assert.equal(backend.sourceRevision, SHUOHAO_SOURCE_REVISION);
    assert.deepEqual(backend.capabilities, PRODUCTION_STAGES);
    assert.deepEqual(backend.validationStages, PRODUCTION_STAGES.filter((stage) => stage !== 'character-refs'));
    assert.deepEqual(overview.stages, PRODUCTION_STAGES);
    assert.ok(overview.effective.every((item) => item.backendId === 'shuohao' && item.source === 'builtin-default'));
  });

  it('reports concrete live production progress from accepted artifacts and pending canvas node states', async () => {
    const { store, project, service } = await makeService();
    const before = await service.getProgressOverview(project.id);
    assert.equal(before.usesShuohao, true);
    assert.deepEqual(before.stages.map((item) => item.stage), ['outline', 'characters', 'art', 'script', 'staging', 'storyboard']);
    assert.equal(before.stages.some((item) => item.accepted), false);
    assert.equal(before.canvas.total, 0);

    const outline = JSON.parse(await readFile(path.join(SHUOHAO_ROOT, 'novel-outline', 'examples', '渡口-outline.json'), 'utf8')) as Record<string, unknown>;
    const accepted = await service.validateArtifact(project.id, 'outline', { artifact: outline });
    assert.equal(accepted.ok, true);
    const canvas = await store.getCanvas(project.id);
    await store.updateCanvas(project.id, canvas.id, { nodes: [
      { id: 'script-main', type: 'script', position: { x: 0, y: 0 }, data: { label: 'Script', nodeType: 'script', status: 'idle' } },
      { id: 'shot1-img', type: 'image', position: { x: 0, y: 100 }, data: { label: 'Shot 1', nodeType: 'image', status: 'completed' } },
      { id: 'shot1-vid', type: 'video', position: { x: 200, y: 100 }, data: { label: 'Shot 1 video', nodeType: 'video', status: 'running' } },
      { id: 'shot1-audio', type: 'audio', position: { x: 200, y: 200 }, data: { label: 'Shot 1 audio', nodeType: 'audio', status: 'error' } },
    ] });
    const after = await service.getProgressOverview(project.id);
    assert.equal(after.stages.find((item) => item.stage === 'outline')?.accepted, true);
    assert.equal(after.stages.find((item) => item.stage === 'outline')?.artifactId, accepted.artifactId);
    assert.equal(after.stages.find((item) => item.stage === 'characters')?.accepted, false);
    assert.deepEqual(after.canvas, { total: 4, pending: 1, running: 1, completed: 1, failed: 1 });
  });

  it('resolves project stage > project default > global stage > global default and persists it', async () => {
    const { root, store, project, registry, service } = await makeService();
    const alternate: ProductionBackend = {
      info: {
        id: 'alternate-skill',
        name: 'alternate-skill',
        version: '1.0.0',
        vendor: 'test',
        license: 'Apache-2.0',
        summary: 'test alternate',
        available: true,
        capabilities: [...PRODUCTION_STAGES],
        validationStages: [],
      },
    };
    registry.register(alternate);

    const globalSelection: ProductionSelection = {
      defaultBackend: 'alternate-skill',
      stages: { script: 'shuohao' },
    };
    await service.updateGlobalSettings(globalSelection);

    const global = await service.overview(project.id);
    const byStage = Object.fromEntries(global.effective.map((item) => [item.stage, item]));
    assert.equal(byStage.outline?.backendId, 'alternate-skill');
    assert.equal(byStage.outline?.source, 'global-default');
    assert.equal(byStage.script?.backendId, 'shuohao');
    assert.equal(byStage.script?.source, 'global-stage');

    const projectSelection: ProductionSelection = {
      defaultBackend: 'shuohao',
      stages: { storyboard: 'alternate-skill' },
    };
    await service.updateProjectSettings(project.id, projectSelection);
    const effective = await service.overview(project.id);
    const resolved = Object.fromEntries(effective.effective.map((item) => [item.stage, item]));
    assert.equal(resolved.storyboard?.backendId, 'alternate-skill');
    assert.equal(resolved.storyboard?.source, 'project-stage');
    assert.equal(resolved.outline?.backendId, 'shuohao');
    assert.equal(resolved.outline?.source, 'project-default');
    assert.equal(resolved.script?.backendId, 'shuohao');
    assert.equal(resolved.script?.source, 'project-default');

    // A fresh service instance reads the persisted scopes from disk.
    const restarted = new ProductionService(store, { settingsPath: path.join(root, 'production-settings.json'), registry });
    const reloaded = await restarted.overview(project.id);
    assert.deepEqual(reloaded.effective.map((item) => [item.stage, item.backendId, item.source]), effective.effective.map((item) => [item.stage, item.backendId, item.source]));
    assert.deepEqual(reloaded.project?.stages, projectSelection.stages);
    assert.ok(reloaded.global.updatedAt && reloaded.project?.updatedAt);
  });

  it('supports partial backends and rejects unknown or unsupported selections', async () => {
    const { project, registry, service } = await makeService();
    const storyboardOnly: ProductionBackend = {
      info: {
        id: 'storyboard-lab',
        name: 'storyboard-lab',
        version: '0.1.0',
        vendor: 'test',
        license: 'MIT',
        summary: 'test partial backend',
        available: true,
        capabilities: ['storyboard'],
        validationStages: [],
      },
    };
    registry.register(storyboardOnly);
    await service.updateGlobalSettings({ defaultBackend: 'storyboard-lab', stages: {} });
    const overview = await service.overview(project.id);
    const byStage = Object.fromEntries(overview.effective.map((item) => [item.stage, item]));
    assert.equal(byStage.storyboard?.backendId, 'storyboard-lab');
    assert.equal(byStage.storyboard?.source, 'global-default');
    assert.equal(byStage.outline?.backendId, 'shuohao');
    assert.equal(byStage.outline?.source, 'builtin-default');

    for (const bad of [
      { defaultBackend: 'missing-skill', stages: {} },
      { defaultBackend: 'shuohao', stages: { outline: 'storyboard-lab' } },
      { defaultBackend: 'shuohao', stages: { notAStage: 'shuohao' } },
    ]) {
      await assert.rejects(
        () => service.updateGlobalSettings(bad),
        (error: unknown) => error instanceof ProductionBackendError && ['PRODUCTION_BACKEND_UNKNOWN', 'PRODUCTION_STAGE_UNSUPPORTED', 'PRODUCTION_STAGE_INVALID', 'PRODUCTION_SETTINGS_INVALID'].includes(error.code),
      );
    }
    assert.equal((await service.getGlobalSettings()).defaultBackend, 'storyboard-lab');
    assert.deepEqual(registry.forStage('outline').map((item) => item.id), ['shuohao']);
  });

  it('validates every single-artifact shuohao stage with the real pinned validators and records provenance', async () => {
    const { service, project } = await makeService();
    const readExample = async (skill: string, file: string) =>
      JSON.parse(await readFile(path.join(SHUOHAO_ROOT, skill, 'examples', file), 'utf8')) as unknown;
    const outline = await readExample('novel-outline', '渡口-outline.json');
    const characters = await readExample('novel-characters', '渡口-cast.json');
    const art = await readExample('novel-art', '渡口-art.json');
    const script = await readExample('novel-script', '渡口-script.json');
    const staging = await readExample('novel-staging', '渡口-staging.json');
    const storyboard = await readExample('novel-storyboard', '渡口-storyboard.json');
    const sourceText = await readFile(path.join(SHUOHAO_ROOT, 'novel-characters', 'examples', '渡口.txt'), 'utf8');

    const cases: Array<{ stage: ProductionStage; artifact: unknown; inputs?: Partial<Record<ProductionStage, unknown>>; sourceText?: string }> = [
      { stage: 'outline', artifact: outline },
      { stage: 'characters', artifact: characters, sourceText },
      { stage: 'art', artifact: art, inputs: { characters } },
      { stage: 'script', artifact: script, inputs: { outline, art } },
      { stage: 'staging', artifact: staging, inputs: { script, art } },
      { stage: 'storyboard', artifact: storyboard, inputs: { outline, characters, art, script } },
    ];
    for (const testCase of cases) {
      const result = await service.validateArtifact(project.id, testCase.stage, {
        artifact: testCase.artifact,
        ...(testCase.inputs ? { inputs: testCase.inputs } : {}),
        ...(testCase.sourceText ? { sourceText: testCase.sourceText } : {}),
      });
      assert.equal(result.ok, true, `${testCase.stage}: ${result.output}`);
      assert.equal(result.exitCode, 0);
      assert.equal(result.backendId, 'shuohao');
      assert.equal(result.backendVersion, SHUOHAO_SOURCE_REVISION.slice(0, 7));
      assert.match(result.output, /通过校验|通过|PASS/u);
      assert.ok(result.artifactId);
      assert.match(result.artifactHash ?? '', /^[a-f0-9]{64}$/);
      const artifactFile = path.join(project.rootDir, 'production', 'artifacts', testCase.stage, `${result.artifactId}.json`);
      assert.equal(existsSync(artifactFile), true);
      const record = JSON.parse(await readFile(artifactFile, 'utf8')) as {
        backend: { id: string; revision: string };
        validation: { passed: boolean };
        data: unknown;
      };
      assert.equal(record.backend.id, 'shuohao');
      assert.equal(record.backend.revision, SHUOHAO_SOURCE_REVISION);
      assert.equal(record.validation.passed, true);
      assert.deepEqual(record.data, testCase.artifact);
      const runFile = path.join(project.rootDir, 'production', 'runs', `${result.runId}.json`);
      assert.equal(existsSync(runFile), true);
    }
  });

  it('records rejected validation without publishing an artifact and rejects unsupported character-refs validation', async () => {
    const { service, project } = await makeService();
    const result = await service.validateArtifact(project.id, 'outline', { artifact: {} });
    assert.equal(result.ok, false);
    assert.equal(result.exitCode, 1);
    assert.equal(result.artifactId, undefined);
    assert.ok(result.output.length > 0);
    assert.equal(existsSync(path.join(project.rootDir, 'production', 'artifacts', 'outline')), false);
    assert.equal(existsSync(path.join(project.rootDir, 'production', 'runs', `${result.runId}.json`)), true);

    await assert.rejects(
      () => service.validateArtifact(project.id, 'character-refs', { artifact: {} }),
      (error: unknown) => error instanceof ProductionBackendError && error.code === 'PRODUCTION_OPERATION_UNSUPPORTED',
    );
  });

  it('rejects a second registration of the same backend id', async () => {
    const registry = createProductionRegistry();
    const info: ProductionBackendInfo = {
      id: 'shuohao', name: 'duplicate', version: '0', vendor: 'test', license: 'MIT', summary: 'duplicate', available: true,
      capabilities: ['outline'], validationStages: [],
    };
    assert.throws(
      () => registry.register({ info }),
      (error: unknown) => error instanceof ProductionBackendError && error.code === 'PRODUCTION_BACKEND_DUPLICATE',
    );
  });

  it('exposes the typed switching and validation contract through the local HTTP API', async () => {
    const root = await makeTempDir('opentv-production-api-');
    const server = await createFixtureServer({
      port: 0,
      host: '127.0.0.1',
      projectsDir: path.join(root, 'projects'),
      configPath: path.join(root, 'config.json'),
      webDistDir: path.join(REPO_ROOT, 'web', 'dist'),
      enableWatcher: false,
      writeRuntimeState: false,
    });
    try {
      const project = await server.store.createProject({ name: 'Production API test', kind: 'short-drama' });
      const getOverview = await server.app.request(`/api/production/overview?projectId=${encodeURIComponent(project.project.id)}`);
      assert.equal(getOverview.status, 200);
      const initial = await getOverview.json() as ProductionOverview;
      assert.equal(initial.backends[0]?.id, 'shuohao');
      assert.equal(initial.projectId, project.project.id);

      const savedGlobal = await server.app.request('/api/production/settings/global', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultBackend: 'shuohao', stages: {} }),
      });
      assert.equal(savedGlobal.status, 200);
      const savedProject = await server.app.request(`/api/production/projects/${encodeURIComponent(project.project.id)}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultBackend: 'shuohao', stages: { script: 'shuohao' } }),
      });
      assert.equal(savedProject.status, 200);
      const projectOverview = await savedProject.json() as ProductionOverview;
      assert.equal(projectOverview.effective.find((item) => item.stage === 'script')?.source, 'project-stage');

      const rejected = await server.app.request('/api/production/settings/global', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultBackend: 'does-not-exist', stages: {} }),
      });
      assert.equal(rejected.status, 400);
      assert.equal((await rejected.json() as { code?: string }).code, 'PRODUCTION_BACKEND_UNKNOWN');

      const staged = await server.production.buildStagedAgentContext(project.project.id, 'sess-api', { action: 'start' });
      assert.equal(staged.executionMode, 'canvas-only');
      const progressBefore = await (await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/progress`,
      )).json() as ProductionProgressOverview;
      assert.equal(progressBefore.stageRun?.currentStage, 'outline');
      assert.equal(progressBefore.stageRun?.status, 'running');

      const outline = JSON.parse(await readFile(path.join(SHUOHAO_ROOT, 'novel-outline', 'examples', '渡口-outline.json'), 'utf8')) as unknown;
      const validated = await server.app.request(`/api/production/projects/${encodeURIComponent(project.project.id)}/stages/outline/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artifact: outline }),
      });
      assert.equal(validated.status, 200);
      const result = await validated.json() as ProductionValidationResult;
      assert.equal(result.ok, true);
      assert.equal(result.backendId, 'shuohao');
      assert.ok(result.artifactId);

      const reviewProgress = await (await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/progress`,
      )).json() as ProductionProgressOverview;
      assert.equal(reviewProgress.stageRun?.status, 'review');
      const artifactResponse = await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/stages/outline/artifact`,
      );
      assert.equal(artifactResponse.status, 200);
      assert.deepEqual(
        ((await artifactResponse.json()) as { artifact: { data: unknown } }).artifact.data,
        outline,
      );
      const approved = await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/stage-run/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: 'sess-api', stage: 'outline', artifactId: result.artifactId }),
        },
      );
      assert.equal(approved.status, 200);
      const approvedBody = await approved.json() as { run: { currentStage: string | null; stages: Array<{ stage: string; approved: boolean }> } };
      assert.equal(approvedBody.run.currentStage, 'characters');
      assert.equal(approvedBody.run.stages.find((item) => item.stage === 'outline')?.approved, true);
      const outOfOrder = await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/stage-run/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: 'sess-api', stage: 'characters' }),
        },
      );
      assert.equal(outOfOrder.status, 409);
      assert.equal((await outOfOrder.json() as { code?: string }).code, 'PRODUCTION_STAGE_NOT_ACCEPTED');
      const cancelled = await server.app.request(
        `/api/production/projects/${encodeURIComponent(project.project.id)}/stage-run?sessionId=sess-api`,
        { method: 'DELETE' },
      );
      assert.deepEqual(await cancelled.json(), { ok: true });
    } finally {
      await server.close();
    }
  });

  it('routes explicit screenplay/storyboard requests to shuohao with prerequisites and real skill files', async () => {
    const { service, project } = await makeService();
    assert.deepEqual(productionStagesFromRequest('帮我根据掩耳盗铃的故事改编成剧本，并拆解分镜'), ['script', 'storyboard']);
    assert.deepEqual(productionStagesFromRequest('这个镜头1的场景不对，请重出图片'), []);
    assert.deepEqual(productionStagesFromRequest('检查下目前生成的分镜有用到新的skill吗'), []);
    assert.deepEqual(productionStagesFromRequest('可以帮我写个剧本吗？'), ['script']);
    assert.deepEqual(productionStagesFromRequest('/novel-storyboard'), ['storyboard']);
    assert.deepEqual(productionStagesFromRequest('请重新生成分镜'), ['storyboard']);
    assert.deepEqual(productionStagesFromRequest('把这部小说改成剧本，再出分镜'), ['script', 'storyboard']);
    assert.deepEqual(productionStagesFromRequest('write a screenplay and design the art bible'), ['art', 'script']);
    assert.equal(await service.buildAgentContext(project.id, '你好'), null);

    const context = await service.buildAgentContext(project.id, '/novel-script /novel-storyboard');
    assert.ok(context);
    assert.deepEqual(context.backendIds, ['shuohao']);
    assert.deepEqual(context.stages, ['outline', 'script', 'storyboard']);
    assert.equal(context.executionMode, undefined);
    assert.doesNotMatch(context.prompt, /<production_blueprint/);
    assert.match(context.prompt, /opentv_production_validate_artifact/);
    assert.match(context.prompt, /<production_skill stage="outline" skillDir="[^"]*novel-outline">/);
    assert.match(context.prompt, /<production_skill stage="script" skillDir="[^"]*novel-script">/);
    assert.match(context.prompt, /<production_skill stage="storyboard" skillDir="[^"]*novel-storyboard">/);
    assert.match(context.prompt, /novel-outline\.mjs|skills\/novel-outline|references\/schema\.md/);
    assert.match(context.prompt, /Do not present a stage as validated|Do not skip validation/i);
    assert.match(context.prompt, new RegExp(SHUOHAO_SOURCE_REVISION));
    assert.ok(context.prompt.length > 10_000);
  });

  it('uses the complete shuohao pipeline for one ordinary creative prompt when it is the selected default, and enforces idle canvas-only execution', async () => {
    const { service, project } = await makeService();
    const context = await service.buildAgentContext(project.id, '根据掩耳盗铃的故事帮我改编成一个喜剧3D动漫');
    assert.ok(context, 'a normal creative prompt should not need to name a stage or the backend');
    assert.deepEqual(context.backendIds, ['shuohao']);
    assert.deepEqual(context.stages, ['outline', 'characters', 'art', 'script', 'staging', 'storyboard']);
    assert.equal(context.executionMode, 'canvas-only');
    assert.match(context.prompt, /<production_blueprint mode="canvas-only">/);
    assert.match(context.prompt, /DO NOT call run_node/i);
    assert.match(context.prompt, /leave every generation node idle\/pending/i);
    assert.match(context.prompt, /<production_skill stage="characters"/);
    assert.match(context.prompt, /<production_skill stage="art"/);
    assert.match(context.prompt, /<production_skill stage="staging"/);
    assert.match(context.prompt, /<production_skill stage="storyboard"/);

    assert.deepEqual(productionStagesFromRequest('用 shuohao 生成所有待执行画布项目').length, 6);
    assert.equal(await service.buildAgentContext(project.id, '你好'), null);
    assert.equal(await service.buildAgentContext(project.id, '这个镜头1的场景不对，请重出图片'), null);
    assert.equal(await service.buildAgentContext(project.id, '检查下目前生成的分镜有用到 shuohao 吗'), null);
    for (const executionRequest of [
      '改成全能模式重新制作第一集所有分镜',
      '不要拆分成3个分镜，每段用一个分镜直接生成',
      '不做关键帧了，直接出视频，一段一个视频',
      '重新生成E01-02分镜1的首尾帧，主角应该面向场景中的王座，大殿两侧站立着文武官员',
      '直接生成一个视频',
    ]) {
      assert.equal(
        await service.buildAgentContext(project.id, executionRequest),
        null,
        `an execution or method-correction request must not mount the canvas-only blueprint: ${executionRequest}`,
      );
      assert.deepEqual(productionStagesFromRequest(executionRequest), [], executionRequest);
    }

    // Common conversational phrasing uses bare 做 rather than 做成/制作.
    const bare = await service.buildAgentContext(project.id, '我要做一个掩耳盗铃的故事');
    assert.ok(bare, 'a bare 做...故事 request should mount the complete pipeline');
    assert.deepEqual(bare.stages, ['outline', 'characters', 'art', 'script', 'staging', 'storyboard']);
    assert.equal(bare.executionMode, 'canvas-only');
    const bareContinuation = await service.buildAgentContext(
      project.id,
      '继续完成刚才的任务',
      ['我要做一个掩耳盗铃的故事'],
    );
    assert.ok(bareContinuation, 'continuing a bare creative request must inherit its blueprint intent');
    assert.equal(bareContinuation.executionMode, 'canvas-only');

    const explicit = await service.buildAgentContext(project.id, '/novel-outline 给我一个60秒剧本');
    assert.ok(explicit);
    assert.deepEqual(explicit.stages, ['outline']);
    assert.equal(explicit.executionMode, undefined);
    assert.doesNotMatch(explicit.prompt, /<production_blueprint/);

    const continued = await service.buildAgentContext(
      project.id,
      '继续完成刚才的任务',
      ['用掩耳盗铃改编一个故事'],
    );
    assert.ok(continued, 'a continuation must inherit the previous creative request');
    assert.deepEqual(continued.stages, ['outline', 'characters', 'art', 'script', 'staging', 'storyboard']);
    assert.equal(continued.executionMode, 'canvas-only');
    assert.match(continued.prompt, /<production_blueprint mode="canvas-only">/);
  });

  it('forces a staged shuohao run with explicit per-stage review and approval gates', async () => {
    const { service, project } = await makeService();
    const readExample = async (skill: string, file: string) =>
      JSON.parse(await readFile(path.join(SHUOHAO_ROOT, skill, 'examples', file), 'utf8')) as unknown;
    const outline = await readExample('novel-outline', '渡口-outline.json');
    const characters = await readExample('novel-characters', '渡口-cast.json');
    const art = await readExample('novel-art', '渡口-art.json');
    const script = await readExample('novel-script', '渡口-script.json');
    const staging = await readExample('novel-staging', '渡口-staging.json');
    const storyboard = await readExample('novel-storyboard', '渡口-storyboard.json');
    const sourceText = await readFile(path.join(SHUOHAO_ROOT, 'novel-characters', 'examples', '渡口.txt'), 'utf8');
    const sessionId = 'sess-staged';
    const isCode = (code: string) => (error: unknown) =>
      error instanceof ProductionBackendError && error.code === code;

    const first = await service.buildStagedAgentContext(project.id, sessionId, { action: 'start' });
    assert.equal(first.executionMode, 'canvas-only');
    assert.deepEqual(first.stages, ['outline']);
    assert.match(first.prompt, /<production_skill stage="outline"/);
    assert.doesNotMatch(first.prompt, /<production_skill stage="characters"/);
    assert.match(first.prompt, /<production_review_gate stage="outline" index="1" total="6">/);
    assert.match(first.prompt, /STAGED REVIEW MODE/);
    assert.equal(await service.hasActiveStageRun(project.id, sessionId), true);
    let view = await service.getStepRunView(project.id);
    assert.equal(view?.status, 'running');
    assert.equal(view?.currentStage, 'outline');

    await assert.rejects(
      () => service.buildStagedAgentContext(project.id, sessionId, { action: 'start' }),
      isCode('PRODUCTION_STAGE_RUN_ACTIVE'),
    );
    await assert.rejects(
      () => service.buildStagedAgentContext(project.id, sessionId, { action: 'stage', stage: 'characters' }),
      isCode('PRODUCTION_STAGE_OUT_OF_ORDER'),
    );

    const outlineResult = await service.validateArtifact(project.id, 'outline', { artifact: outline });
    assert.equal(outlineResult.ok, true);
    view = await service.getStepRunView(project.id);
    assert.equal(view?.status, 'review');
    assert.equal(view?.stages.find((item) => item.stage === 'outline')?.approved, false);
    await assert.rejects(
      () => service.buildStagedAgentContext(project.id, sessionId, { action: 'stage', stage: 'outline' }),
      isCode('PRODUCTION_STAGE_REVIEW_REQUIRED'),
    );
    await assert.rejects(
      () => service.approveStepRun(project.id, { sessionId, stage: 'characters' }),
      isCode('PRODUCTION_STAGE_OUT_OF_ORDER'),
    );
    await assert.rejects(
      () => service.approveStepRun(project.id, { sessionId, stage: 'outline', artifactId: 'not-the-latest' }),
      isCode('PRODUCTION_ARTIFACT_CHANGED'),
    );

    const afterOutline = await service.approveStepRun(project.id, { sessionId, stage: 'outline' });
    assert.equal(afterOutline?.status, 'running');
    assert.equal(afterOutline?.currentStage, 'characters');
    assert.equal(afterOutline?.stages.find((item) => item.stage === 'outline')?.approved, true);

    const second = await service.buildStagedAgentContext(project.id, sessionId, { action: 'stage', stage: 'characters' });
    assert.deepEqual(second.stages, ['characters']);
    assert.match(second.prompt, /<production_skill stage="characters"/);
    assert.doesNotMatch(second.prompt, /<production_skill stage="outline"/);
    assert.match(second.prompt, new RegExp(outlineResult.artifactId ?? ''));
    assert.match(second.prompt, /<production_review_gate stage="characters" index="2" total="6">/);
    await assert.rejects(
      () => service.approveStepRun(project.id, { sessionId, stage: 'characters' }),
      isCode('PRODUCTION_STAGE_NOT_ACCEPTED'),
    );

    const remaining: Array<{
      stage: ProductionStage;
      artifact: unknown;
      inputs?: Partial<Record<ProductionStage, unknown>>;
      sourceText?: string;
    }> = [
      { stage: 'characters', artifact: characters, sourceText },
      { stage: 'art', artifact: art, inputs: { characters } },
      { stage: 'script', artifact: script, inputs: { outline, art } },
      { stage: 'staging', artifact: staging, inputs: { script, art } },
      { stage: 'storyboard', artifact: storyboard, inputs: { outline, characters, art, script } },
    ];
    for (const item of remaining) {
      const nextContext = await service.buildStagedAgentContext(project.id, sessionId, {
        action: 'stage', stage: item.stage,
      });
      assert.equal(nextContext.executionMode, 'canvas-only');
      assert.deepEqual(nextContext.stages, [item.stage]);
      assert.match(nextContext.prompt, new RegExp(`<production_skill stage="${item.stage}"`));
      const validated = await service.validateArtifact(project.id, item.stage, {
        artifact: item.artifact,
        ...(item.inputs ? { inputs: item.inputs } : {}),
        ...(item.sourceText ? { sourceText: item.sourceText } : {}),
      });
      assert.equal(validated.ok, true, `${item.stage}: ${validated.output}`);
      const approved = await service.approveStepRun(project.id, { sessionId, stage: item.stage });
      assert.equal(approved?.stages.find((entry) => entry.stage === item.stage)?.approved, true);
    }

    view = await service.getStepRunView(project.id);
    assert.equal(view?.status, 'complete');
    assert.equal(view?.currentStage, null);
    assert.equal(view?.stages.every((item) => item.approved), true);
    assert.equal(await service.hasActiveStageRun(project.id, sessionId), false);
    const latest = await service.getLatestStageArtifact(project.id, 'storyboard');
    assert.ok(latest);
    assert.deepEqual(latest.data, storyboard);

    // Completing the six reviews unlocks a fresh staged run.
    const restarted = await service.buildStagedAgentContext(project.id, sessionId, { action: 'start' });
    assert.deepEqual(restarted.stages, ['outline']);
    view = await service.getStepRunView(project.id);
    assert.equal(view?.currentStage, 'outline');
    assert.equal(view?.stages.some((item) => item.approved), false);
    assert.equal(await service.cancelStepRun(project.id, sessionId), true);
    assert.equal(await service.getStepRunView(project.id), null);
  });

  it('reuses accepted shuohao prerequisites instead of re-mounting them and points at their envelopes', async () => {
    const { service, project } = await makeService();
    const readExample = async (skill: string, file: string) => JSON.parse(await readFile(path.join(SHUOHAO_ROOT, skill, 'examples', file), 'utf8')) as Record<string, unknown>;
    const outline = await readExample('novel-outline', '渡口-outline.json');
    const script = await readExample('novel-script', '渡口-script.json');
    const outlineResult = await service.validateArtifact(project.id, 'outline', { artifact: outline });
    assert.equal(outlineResult.ok, true);
    const scriptResult = await service.validateArtifact(project.id, 'script', { artifact: script, inputs: { outline } });
    assert.equal(scriptResult.ok, true);
    const art = await readExample('novel-art', '渡口-art.json');
    const artResult = await service.validateArtifact(project.id, 'art', { artifact: art });
    assert.equal(artResult.ok, true);

    const context = await service.buildAgentContext(project.id, '/novel-storyboard');
    assert.ok(context);
    assert.deepEqual(context.stages, ['storyboard']);
    assert.match(context.prompt, /<production_skill stage="storyboard"/);
    assert.doesNotMatch(context.prompt, /<production_skill stage="script"/);
    assert.match(context.prompt, /Accepted upstream artifacts already exist/);
    assert.match(context.prompt, new RegExp(`script-${scriptResult.artifactHash?.slice(0, 16)}`));
    assert.match(context.prompt, new RegExp(`art-${artResult.artifactHash?.slice(0, 16)}`));
    assert.match(context.prompt, /production\/artifacts\/script|production\\artifacts\\script/i);
  });

  it('registers the shared MCP validation tool and calls the effective backend with project-bound output', async () => {
    const { service, project, store, registry } = await makeService();
    const tool = OPENTV_MCP_TOOL_MAP.get('opentv_production_validate_artifact');
    assert.ok(tool);
    assert.equal(tool.readOnlyHint, false);
    assert.deepEqual(Object.keys(tool.inputShape).sort(), ['artifact', 'inputs', 'projectId', 'sourceText', 'stage']);
    const outline = JSON.parse(await readFile(path.join(SHUOHAO_ROOT, 'novel-outline', 'examples', '渡口-outline.json'), 'utf8')) as Record<string, unknown>;
    const server = await createFixtureServer({
      port: 0,
      host: '127.0.0.1',
      projectsDir: store.projectsRoot,
      configPath: path.join(path.dirname(service.settingsPath), 'mcp-config.json'),
      webDistDir: path.join(REPO_ROOT, 'web', 'dist'),
      enableWatcher: false,
      writeRuntimeState: false,
    });
    try {
      const result = await tool.handler(
        { projectId: project.id, stage: 'outline', artifact: outline },
        { projectStore: store, providers: server.providers, executor: server.executor, production: service, state: {} },
      );
      assert.equal(result.ok, true);
      assert.equal(result.backendId, 'shuohao');
      assert.match(String(result.artifactId), /^outline-[a-f0-9]{16}$/);
      assert.ok(existsSync(path.join(project.rootDir, 'production', 'artifacts', 'outline', `${String(result.artifactId)}.json`)));
      assert.ok(registry.get('shuohao'));
    } finally {
      await server.close();
    }
  });

  it('injects the selected backend real skill files into an actual Agent model turn, but not into a status question', async (t) => {
    const env = Reflect.get(Reflect.get(globalThis, 'process') as object, 'env') as NodeJS.ProcessEnv;
    const previous = env.OPENTV_PI_AGENT;
    env.OPENTV_PI_AGENT = '0';
    const { root, store, project, service } = await makeService();
    const providers = new ProviderService(path.join(root, 'config.json'));
    const runtime = new AgentRuntime({ projectStore: store, providers, production: service });
    t.after(async () => {
      if (previous === undefined) delete env.OPENTV_PI_AGENT;
      else env.OPENTV_PI_AGENT = previous;
      await runtime.close();
    });
    t.mock.method(providers, 'listModels', async () => []);
    const requests: string[] = [];
    t.mock.method(providers, 'generateText', async (request: { messages: Array<{ content?: string | null }> }) => {
      requests.push(request.messages.map((message) => message.content ?? '').join('\n'));
      return { modelId: 'test', content: 'ok', toolCalls: [] };
    });
    const session = await runtime.createSession(project.id, { agentId: 'opentv-native', modelId: 'test' });
    await runtime.sendMessage(project.id, session.id, { content: '帮我根据这个故事改编成剧本，并拆解分镜' });
    assert.equal(requests.length, 1);
    assert.match(requests[0]!, /&lt;production_backend id="shuohao"/);
    assert.match(requests[0]!, /&lt;production_skill stage="outline"/);
    assert.match(requests[0]!, /&lt;production_skill stage="script"/);
    assert.match(requests[0]!, /&lt;production_skill stage="storyboard"/);
    assert.match(requests[0]!, /&lt;production_skill stage="characters"/);
    assert.match(requests[0]!, /&lt;production_skill stage="art"/);
    assert.match(requests[0]!, /&lt;production_skill stage="staging"/);
    assert.match(requests[0]!, /&lt;production_blueprint mode="canvas-only"&gt;/);
    assert.match(requests[0]!, /DO NOT call run_node/);
    assert.match(requests[0]!, /opentv_production_validate_artifact/);

    await runtime.sendMessage(project.id, session.id, { content: '继续完成刚才的任务' });
    assert.equal(requests.length, 2);
    assert.match(requests[1]!, /&lt;production_blueprint mode="canvas-only"&gt;/);
    assert.match(requests[1]!, /&lt;production_skill stage="storyboard"/);

    const questionSession = await runtime.createSession(project.id, { agentId: 'opentv-native', modelId: 'test' });
    await runtime.sendMessage(project.id, questionSession.id, { content: '检查下目前生成的分镜有用到新的skill吗' });
    assert.equal(requests.length, 3);
    assert.doesNotMatch(requests[2]!, /&lt;production_backend/);
    assert.doesNotMatch(requests[2]!, /opentv_production_validate_artifact/);

    const stagedSession = await runtime.createSession(project.id, { agentId: 'opentv-native', modelId: 'test' });
    await runtime.sendMessage(project.id, stagedSession.id, {
      content: 'Start the staged workflow',
      productionStep: { action: 'start' },
    });
    assert.equal(requests.length, 4);
    assert.match(requests[3]!, /&lt;production_skill stage="outline"/);
    assert.match(requests[3]!, /&lt;production_review_gate stage="outline" index="1" total="6"&gt;/);
    assert.match(requests[3]!, /STAGED REVIEW MODE/);
    assert.doesNotMatch(requests[3]!, /&lt;production_skill stage="characters"/);
    assert.doesNotMatch(requests[3]!, /&lt;production_blueprint/);

    const executionSession = await runtime.createSession(project.id, { agentId: 'opentv-native', modelId: 'test' });
    await runtime.sendMessage(project.id, executionSession.id, { content: '不做关键帧了，直接出视频，一段一个视频' });
    assert.equal(requests.length, 5);
    assert.doesNotMatch(requests[4]!, /&lt;production_backend/);
    assert.doesNotMatch(requests[4]!, /opentv_production_validate_artifact/);
    assert.doesNotMatch(requests[4]!, /&lt;production_blueprint/);
  });
});
