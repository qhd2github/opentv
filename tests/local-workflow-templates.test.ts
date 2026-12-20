import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateLocalWorkflowTemplate } from '../server/providers/local-video.ts';
import { ProviderService } from '../server/providers/store.ts';

const imageTemplate = '{ "1": { "class_type": "SaveImage", "inputs": { "text": "{{PROMPT}}", "width": {{WIDTH}}, "height": {{HEIGHT}}, "seed": {{SEED}} } } }';
const videoTemplate = '{ "1": { "class_type": "Video", "inputs": { "prompt": "{{PROMPT}}", "first": "{{FIRST_FRAME}}", "last": "{{LAST_FRAME}}", "frames": {{FRAMES}}, "fps": {{FPS}} } } }';
const referenceTemplate = '{ "1": { "class_type": "ReferenceVideo", "inputs": { "prompt": "{{PROMPT}}", "ref": "{{REF_IMAGE_1}}", "frames": {{FRAMES}} } } }';
const validationError = (result: ReturnType<typeof validateLocalWorkflowTemplate>) => result.ok ? '' : result.error;

test('validates page-imported ComfyUI templates with supported typed placeholders', () => {
  const image = validateLocalWorkflowTemplate('image', imageTemplate);
  assert.equal(image.ok, true);
  if (image.ok) assert.deepEqual(image.tokens, ['HEIGHT', 'PROMPT', 'SEED', 'WIDTH']);

  const video = validateLocalWorkflowTemplate('video', videoTemplate);
  assert.equal(video.ok, true);
  if (video.ok) assert.ok(video.tokens.includes('FIRST_FRAME') && video.tokens.includes('LAST_FRAME'));

  const reference = validateLocalWorkflowTemplate('reference', referenceTemplate);
  assert.equal(reference.ok, true);
  if (reference.ok) assert.ok(reference.tokens.includes('REF_IMAGE_1'));
});

test('rejects templates that cannot be safely substituted or are for the wrong kind', () => {
  assert.deepEqual(validateLocalWorkflowTemplate('image', '{}'), {
    ok: false, error: 'Workflow must contain the {{PROMPT}} placeholder.',
  });
  assert.match(validationError(validateLocalWorkflowTemplate('reference', imageTemplate)), /REF_IMAGE_1/);
  assert.match(validationError(validateLocalWorkflowTemplate('video', '{"prompt":"{{PROMPT}}","bad":"{{NOT_A_TOKEN}}"}')), /NOT_A_TOKEN/);
  assert.match(validationError(validateLocalWorkflowTemplate('image', '{ broken JSON "{{PROMPT}}"')), /API-format/);
});

test('persists imported templates on the local-video provider and keeps them across settings updates', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'opentv-workflow-template-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'config.json');
  await writeFile(file, '{}');
  const service = new ProviderService(file);
  const template = { name: 'my-video.json', text: videoTemplate, updatedAt: '2026-12-20T00:00:00.000Z' };
  await service.upsertProvider({
    id: 'local-minimax-h3', kind: 'local-video', name: 'H3', enabled: true,
    baseUrl: 'https://comfy.example.test', notes: 'engine=comfyui', workflowTemplates: { video: template },
  });
  await service.upsertProvider({
    id: 'local-minimax-h3', kind: 'local-video', notes: 'engine=comfyui', defaultVideoModel: 'local/minimax-h3-fl2va',
  });
  const provider = (await service.listProviders()).find(p => p.id === 'local-minimax-h3');
  assert.deepEqual(provider?.workflowTemplates?.video, template);
  assert.equal(provider?.hasApiKey, false);
});
