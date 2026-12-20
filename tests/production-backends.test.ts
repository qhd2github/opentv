import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  PRODUCTION_STAGES,
  type ProductionOverview,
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
    } finally {
      await server.close();
    }
  });
});
