import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  clearDefaultModelReference,
  effectiveModelDefaults,
  recordModelChoices,
} from '../server/providers/model-preferences.ts';
import { ProviderService } from '../server/providers/store.ts';
import { defaultModelForMode } from '../shared/model-defaults.ts';

const tempDirs: string[] = [];
after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('default models by generation type', () => {
  it('resolves a mode-specific default before the legacy modality fallback', () => {
    const defaults = {
      image: 'legacy-image',
      imageModes: { 'text-to-image': 'specific-text-to-image' },
    };
    assert.equal(defaultModelForMode(defaults, 'image', 'text-to-image'), 'specific-text-to-image');
    assert.equal(defaultModelForMode(defaults, 'image', 'image-to-image'), 'legacy-image');
    assert.equal(defaultModelForMode(defaults, 'video', 'first-last-frame'), undefined);
  });

  it('merges mode maps without dropping legacy values or other modes', () => {
    const saved = {
      image: 'legacy-image',
      videoModes: { 'image-to-video': 'old-image-to-video' as const },
    };
    const merged = effectiveModelDefaults(saved, {
      imageModes: { 'text-to-image': 'new-text-to-image' },
    });
    assert.equal(merged.image, 'legacy-image');
    assert.equal(merged.imageModes?.['text-to-image'], 'new-text-to-image');
    assert.equal(merged.videoModes?.['image-to-video'], 'old-image-to-video');

    const choices = recordModelChoices(saved, undefined, {
      imageModes: { 'text-to-image': 'another-text-to-image' },
    });
    assert.equal(choices.imageModes?.['text-to-image'], 'another-text-to-image');
    assert.equal(choices.videoModes?.['image-to-video'], 'old-image-to-video');
  });

  it('clears every mode slot that referenced a removed workflow', () => {
    const cleared = clearDefaultModelReference({
      image: 'removed',
      imageModes: { 'image-to-image': 'removed', 'text-to-image': 'kept' },
      videoModes: { 'image-to-video': 'removed' },
    }, 'removed');
    assert.equal(cleared?.image, undefined);
    assert.equal(cleared?.imageModes?.['image-to-image'], undefined);
    assert.equal(cleared?.imageModes?.['text-to-image'], 'kept');
    assert.equal(cleared?.videoModes?.['image-to-video'], undefined);
  });

  it('removes a synced workflow from the catalog and remembers its path', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'opentv-default-modes-'));
    tempDirs.push(dir);
    const configPath = path.join(dir, 'config.json');
    const workflowId = 'comfy-workflow:OpenTV/test.json';
    await writeFile(configPath, JSON.stringify({
      providers: [{
        id: 'local-minimax-h3', kind: 'local-video', name: 'test provider', enabled: true,
        syncedWorkflows: [{
          id: workflowId, name: 'test', path: 'OpenTV/test.json', modality: 'image',
          mode: 'image-to-image', promptNodeId: '1', promptInput: 'prompt', workflow: {},
        }],
      }],
      settings: {
        defaultModels: {
          text: 'some-text-model',
          imageModes: { 'image-to-image': workflowId },
          video: 'some-video-model',
        },
      },
    }));
    const service = new ProviderService(configPath);
    assert.equal(await service.removeSyncedComfyWorkflow('local-minimax-h3', workflowId), true);
    const saved = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(saved.providers[0].syncedWorkflows, []);
    assert.deepEqual(saved.providers[0].dismissedComfyWorkflowPaths, ['OpenTV/test.json']);
    assert.equal(saved.settings.defaultModels.imageModes?.['image-to-image'], undefined);
    assert.equal(saved.settings.defaultModels.video, 'some-video-model');
    assert.equal(await service.removeSyncedComfyWorkflow('local-minimax-h3', workflowId), false);
  });
});
