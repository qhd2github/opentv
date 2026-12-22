import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { BUILTIN_COMFY_WORKFLOWS } from '../server/providers/comfyui-builtin-workflows.ts';
import { ProviderService } from '../server/providers/store.ts';
import {
  comfyWorkflowDescriptor,
  convertUiWorkflowToApi,
  ensureBuiltinRemoteComfyWorkflows,
} from '../server/providers/comfyui-workflows.ts';
import { generateLocalWorkflowMedia } from '../server/providers/local-video.ts';
import { modelMatchesMediaMode, selectMediaModel } from '../shared/model-capabilities.ts';
import { canUseBuiltInVoice } from '../shared/speech-selection.ts';
import type { ModelDescriptor, ProviderConfig } from '../shared/types.ts';

const MODEL_ID = 'comfy-workflow:N声音类/N06-Qwen3TTS音频创造';
const WORKFLOW_PATH = 'N声音类/N06-Qwen3TTS音频创造.json';
const SYNTHETIC_WAV = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary');

const OBJECT_INFO = {
  'CR Prompt Text': {
    input: { required: { prompt: ['STRING', { default: 'prompt' }] } },
    output: ['STRING', 'STRING'],
  },
  TDQwen3TTSModelLoader: {
    input: {
      required: {
        model_path: [['Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign'], {}],
        precision: [['bf16', 'fp16', 'fp32'], {}],
        device: [['cuda', 'cpu'], {}],
        attn_implementation: [['sdpa', 'flash_attention_2', 'eager'], {}],
        auto_download: ['BOOLEAN', {}],
        download_source: [['ModelScope', 'HuggingFace'], {}],
      },
    },
    output: ['QWEN3_TTS_MODEL'],
  },
  TDQwen3TTSVoiceDesign: {
    input: {
      required: {
        model: ['QWEN3_TTS_MODEL', {}],
        text: ['STRING', {}],
        instruct: ['STRING', {}],
        language: [['Auto', 'Chinese', 'English'], {}],
      },
    },
    output: ['AUDIO'],
  },
  SaveAudio: {
    input: {
      required: {
        audio: ['AUDIO', {}],
        filename_prefix: ['STRING', { default: 'audio/ComfyUI' }],
      },
    },
    output: ['AUDIO'],
  },
};

function uiWorkflow() {
  return {
    nodes: [
      {
        id: 25, type: 'CR Prompt Text', mode: 0,
        inputs: [{ name: 'prompt', type: 'STRING', link: null, widget: { name: 'prompt' } }],
        widgets_values: ['一个年轻女性的声音，语气愉快。'],
      },
      {
        id: 23, type: 'CR Prompt Text', mode: 0,
        inputs: [{ name: 'prompt', type: 'STRING', link: null, widget: { name: 'prompt' } }],
        widgets_values: ['啊哈，是关中王来了'],
      },
      {
        id: 24, type: 'TDQwen3TTSVoiceDesign', mode: 0,
        inputs: [
          { name: 'model', type: 'QWEN3_TTS_MODEL', link: 32 },
          { name: 'text', type: 'STRING', link: 30, widget: { name: 'text' } },
          { name: 'instruct', type: 'STRING', link: 31, widget: { name: 'instruct' } },
          { name: 'language', type: 'COMBO', link: null, widget: { name: 'language' } },
        ],
        widgets_values: ['这是一个语音设计测试。', '一个年轻女性的声音，语气愉快。', 'Chinese'],
      },
      {
        id: 15, type: 'TDQwen3TTSModelLoader', mode: 0,
        inputs: [
          { name: 'model_path', type: 'COMBO', widget: { name: 'model_path' } },
          { name: 'precision', type: 'COMBO', widget: { name: 'precision' } },
          { name: 'device', type: 'COMBO', widget: { name: 'device' } },
          { name: 'attn_implementation', type: 'COMBO', widget: { name: 'attn_implementation' } },
          { name: 'auto_download', type: 'BOOLEAN', widget: { name: 'auto_download' } },
          { name: 'download_source', type: 'COMBO', widget: { name: 'download_source' } },
        ],
        widgets_values: ['Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', 'bf16', 'cuda', 'flash_attention_2', false, 'ModelScope'],
      },
      {
        id: 21, type: 'SaveAudio', mode: 0,
        inputs: [
          { name: 'audio', type: 'AUDIO', link: 28 },
          { name: 'filename_prefix', type: 'STRING', widget: { name: 'filename_prefix' } },
          { name: 'audioUI', type: 'AUDIO_UI', widget: { name: 'audioUI' } },
        ],
        widgets_values: ['comfyui'],
      },
      { id: 28, type: 'Label (rgthree)', mode: 0, widgets_values: null, inputs: [] },
    ],
    links: [
      [28, 24, 0, 21, 0, 'AUDIO'],
      [30, 23, 0, 24, 1, 'STRING'],
      [31, 25, 0, 24, 2, 'STRING'],
      [32, 15, 0, 24, 0, 'QWEN3_TTS_MODEL'],
    ],
  };
}

describe('Remote ComfyUI workflows as models', () => {
  const tempDirs: string[] = [];
  const servers: http.Server[] = [];
  after(async () => {
    for (const server of servers) await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const dir of tempDirs) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  });

  it('converts a validated text-to-speech UI graph into an API prompt with a prompt placeholder', () => {
    const converted = convertUiWorkflowToApi(uiWorkflow(), OBJECT_INFO);
    assert.ok(converted);
    assert.equal(converted.promptNodeId, '23');
    assert.equal(converted.promptInput, 'prompt');
    assert.equal(converted.workflow['23'].inputs.prompt, '{{PROMPT}}');
    assert.deepEqual(converted.workflow['21'].inputs.audio, ['24', 0]);
    assert.equal(converted.workflow['15'].inputs.model_path, 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign');
    assert.equal(converted.workflow['15'].inputs.attn_implementation, 'sdpa');
    assert.equal(converted.workflow['24'].inputs.language, 'Chinese');
    assert.equal(converted.workflow['28'], undefined, 'frontend-only label nodes are not submitted');
    assert.equal(JSON.stringify(converted.workflow).includes('audioUI'), false);

    const descriptor = comfyWorkflowDescriptor({
      id: MODEL_ID, name: 'N06-Qwen3TTS音频创造', path: WORKFLOW_PATH, modality: 'audio',
      promptNodeId: '23', promptInput: 'prompt', workflow: converted.workflow,
    }, 'local-minimax-h3');
    assert.equal(descriptor.id, MODEL_ID);
    assert.equal(descriptor.modality, 'audio');
    assert.equal(descriptor.providerKind, 'local-video');
    assert.deepEqual(descriptor.supportedModes, ['text-to-speech']);
    assert.equal(modelMatchesMediaMode(descriptor, 'audio', 'text-to-speech'), true);
    assert.equal(canUseBuiltInVoice(descriptor), true);

    const trailingUiValue = uiWorkflow();
    trailingUiValue.nodes[0].widgets_values = ['sample', 'frontend-only-trailing-value'];
    const tolerated = convertUiWorkflowToApi(trailingUiValue, OBJECT_INFO);
    assert.ok(tolerated);
    assert.equal(tolerated.workflow['25'].inputs.prompt, 'sample');
  });

  it('syncs only the validated workflow as an audio option and runs it end-to-end through /prompt', async () => {
    type CapturedNode = { class_type?: string; inputs?: Record<string, unknown> };
    const captured: { prompt?: Record<string, CapturedNode> } = {};
    let servedWorkflow = uiWorkflow();
    const requests: string[] = [];
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      requests.push(`${req.method} ${url.pathname}`);
      if (req.method === 'GET' && url.pathname === '/object_info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(OBJECT_INFO));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/userdata' && url.searchParams.get('dir') === 'workflows') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([WORKFLOW_PATH]));
        return;
      }
      if (req.method === 'GET' && decodeURIComponent(url.pathname).startsWith('/userdata/workflows/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(servedWorkflow));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/prompt') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { prompt?: Record<string, CapturedNode> };
          captured.prompt = body.prompt;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ prompt_id: 'speech-prompt-1' }));
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/history/speech-prompt-1') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          'speech-prompt-1': {
            status: { status_str: 'success', completed: true },
            outputs: { '21': { audio: [{ filename: 'opentv_speech.wav', subfolder: '', type: 'output' }] } },
          },
        }));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/view') {
        assert.equal(url.searchParams.get('filename'), 'opentv_speech.wav');
        res.writeHead(200, { 'Content-Type': 'audio/wav' });
        res.end(SYNTHETIC_WAV);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const dir = await mkdtemp(path.join(tmpdir(), 'opentv-comfy-workflow-'));
    tempDirs.push(dir);
    const configPath = path.join(dir, 'config.json');
    await writeFile(configPath, JSON.stringify({
      providers: [{
        id: 'local-minimax-h3', kind: 'local-video', name: 'Local MiniMax H3 (Free)',
        enabled: true, baseUrl, apiKey: 'remote-comfy-key', notes: 'engine=comfyui',
      }],
    }));
    const service = new ProviderService(configPath);

    const initial = await service.listModels({ providerId: 'local-minimax-h3' });
    assert.equal(initial.some((model) => model.id === MODEL_ID), false);
    assert.equal(requests.length, 0);

    const synced = await service.listModels({ providerId: 'local-minimax-h3', refresh: true, retry: 'manual' });
    const audioOption = synced.find((model) => model.id === MODEL_ID);
    assert.equal(audioOption?.modality, 'audio');
    assert.equal(audioOption?.providerKind, 'local-video');
    assert.equal(synced.some((model) => model.modality === 'audio' && model.id !== MODEL_ID), false);
    assert.ok(requests.includes('GET /object_info'));
    assert.ok(requests.includes('GET /userdata'));

    const saved = JSON.parse(await readFile(configPath, 'utf8')) as { providers: ProviderConfig[] };
    const provider = saved.providers.find((item) => item.id === 'local-minimax-h3');
    assert.equal(provider?.syncedWorkflows?.length, 1);
    assert.equal(provider?.syncedWorkflows?.[0].id, MODEL_ID);
    assert.equal(provider?.syncedWorkflowsSource, `workflow|comfyui|${baseUrl}`);
    assert.ok(provider?.syncedWorkflowsAt);
    const archived = JSON.parse(await readFile(path.join(dir, 'comfy-workflows', 'catalog.json'), 'utf8')) as {
      count: number;
      workflows: Array<{ path: string; workflow: unknown }>;
    };
    assert.equal(archived.count, 1);
    assert.equal(archived.workflows[0].path, WORKFLOW_PATH);

    // A later manual sync replaces the stored API graph with the workflow's
    // current remote content, so edited workflow defaults take effect.
    servedWorkflow.nodes[0].widgets_values = ['一个年轻女性的声音，语气温柔。'];
    await service.listModels({ providerId: 'local-minimax-h3', refresh: true, retry: 'manual' });
    const updated = JSON.parse(await readFile(configPath, 'utf8')) as { providers: ProviderConfig[] };
    const updatedWorkflow = updated.providers.find((item) => item.id === 'local-minimax-h3')?.syncedWorkflows?.[0];
    assert.equal(updatedWorkflow?.workflow['25'] && (updatedWorkflow.workflow['25'] as { inputs?: Record<string, unknown> }).inputs?.prompt, '一个年轻女性的声音，语气温柔。');

    const generated = await service.generateAudio({
      model: MODEL_ID,
      providerId: 'local-minimax-h3',
      prompt: '掩耳盗铃的故事，从这里开始。',
      onProgress: () => {},
    });
    assert.equal(generated.outputs.length, 1);
    assert.equal(generated.outputs[0].mimeType, 'audio/wav');
    assert.deepEqual(generated.outputs[0].buffer, SYNTHETIC_WAV);
    assert.equal(generated.providerId, 'local-minimax-h3');
    const graph = captured.prompt;
    assert.ok(graph);
    assert.equal(graph['23'].inputs?.prompt, '掩耳盗铃的故事，从这里开始。');
    assert.equal(JSON.stringify(graph).includes('{{PROMPT}}'), false);
    assert.equal(String(graph['25'].inputs?.prompt).includes('语气温柔'), true);
    assert.equal(graph['21'].class_type, 'SaveAudio');
    assert.ok(requests.includes('POST /prompt'));
    assert.ok(requests.includes('GET /history/speech-prompt-1'));
    assert.ok(requests.includes('GET /view'));

    // An app restart keeps the synced workflow usable without another discovery.
    const reloaded = new ProviderService(configPath);
    const afterRestart = await reloaded.listModels({ providerId: 'local-minimax-h3' });
    assert.ok(afterRestart.some((model) => model.id === MODEL_ID));

    // Removing a broken synced workflow hides it and keeps future manual syncs
    // from re-importing the same remote path.
    assert.equal(await reloaded.removeSyncedComfyWorkflow('local-minimax-h3', MODEL_ID), true);
    const afterDelete = await reloaded.listModels({ providerId: 'local-minimax-h3' });
    assert.equal(afterDelete.some((model) => model.id === MODEL_ID), false);
    const afterResync = await reloaded.listModels({ providerId: 'local-minimax-h3', refresh: true, retry: 'manual' });
    assert.equal(afterResync.some((model) => model.id === MODEL_ID), false);
    const dismissed = JSON.parse(await readFile(configPath, 'utf8')) as { providers: ProviderConfig[] };
    assert.deepEqual(
      dismissed.providers.find((item) => item.id === 'local-minimax-h3')?.dismissedComfyWorkflowPaths,
      [WORKFLOW_PATH],
    );
  });

  it('turns a music encoder workflow into a text-to-music model with a duration placeholder', () => {
    const musicInfo = {
      'TextEncodeAceStepAudio1.5': {
        input: {
          required: {
            tags: ['STRING', {}],
            lyrics: ['STRING', {}],
            seed: ['INT', { control_after_generate: true }],
            duration: ['FLOAT', {}],
          },
        },
        output: ['AUDIO'],
      },
      SaveAudioMP3: {
        input: {
          required: {
            audio: ['AUDIO', {}],
            filename_prefix: ['STRING', {}],
            quality: ['COMBO', {}],
          },
        },
        output: ['AUDIO'],
      },
    };
    const musicUi = {
      nodes: [
        {
          id: 1, type: 'TextEncodeAceStepAudio1.5', mode: 0, inputs: [],
          widgets_values: ['late night trap', '[Verse]\nOld sample lyrics', 7, 'randomize', 120],
        },
        {
          id: 2, type: 'SaveAudioMP3', mode: 0,
          inputs: [{ name: 'audio', link: 1 }],
          widgets_values: ['audio/test', 'V0'],
        },
      ],
      links: [[1, 1, 0, 2, 0, 'AUDIO']],
    };
    const converted = convertUiWorkflowToApi(musicUi, musicInfo);
    assert.ok(converted);
    assert.equal(converted.mode, 'text-to-music');
    assert.equal(converted.defaultDurationSec, 120);
    assert.equal(converted.promptNodeId, '1');
    assert.equal(converted.promptInput, 'tags');
    assert.equal(converted.workflow['1'].inputs.tags, '{{PROMPT}}');
    assert.equal(converted.workflow['1'].inputs.lyrics, '');
    assert.equal(converted.workflow['1'].inputs.duration, '{{DURATION}}');
    assert.equal(converted.workflow['1'].inputs.seed, 7);
    const descriptor = comfyWorkflowDescriptor({
      id: 'comfy-workflow:music', name: 'music', path: 'music.json', modality: 'audio', mode: converted.mode,
      defaultDurationSec: converted.defaultDurationSec, promptNodeId: converted.promptNodeId,
      promptInput: converted.promptInput, workflow: converted.workflow,
    }, 'local-minimax-h3');
    assert.deepEqual(descriptor.supportedModes, ['text-to-music']);
    assert.equal(descriptor.categories.includes('TEXT-TO-MUSIC'), true);
  });

  it('binds the positive prompt of an image workflow without touching the negative prompt', () => {
    const imageInfo = {
      CLIPTextEncode: { input: { required: { text: ['STRING', {}] } }, output: ['CONDITIONING'] },
      FakeSampler: { input: { required: { positive: ['CONDITIONING', {}], negative: ['CONDITIONING', {}] } }, output: ['LATENT'] },
      FakeDecoder: { input: { required: { samples: ['LATENT', {}] } }, output: ['IMAGE'] },
      SaveImage: { input: { required: { images: ['IMAGE', {}], filename_prefix: ['STRING', {}] } }, output: ['IMAGE'] },
    };
    const imageUi = {
      nodes: [
        { id: 1, type: 'CLIPTextEncode', mode: 0, inputs: [], widgets_values: ['a lantern by the river'] },
        { id: 2, type: 'CLIPTextEncode', mode: 0, inputs: [], widgets_values: ['blurry, text'] },
        {
          id: 3, type: 'FakeSampler', mode: 0,
          inputs: [{ name: 'positive', link: 10 }, { name: 'negative', link: 11 }],
          widgets_values: [],
        },
        { id: 4, type: 'FakeDecoder', mode: 0, inputs: [{ name: 'samples', link: 12 }], widgets_values: [] },
        {
          id: 5, type: 'SaveImage', mode: 0, inputs: [{ name: 'images', link: 13 }],
          widgets_values: ['out/test', 'extra-frontend-value'],
        },
      ],
      links: [
        [10, 1, 0, 3, 0, 'CONDITIONING'],
        [11, 2, 0, 3, 1, 'CONDITIONING'],
        [12, 3, 0, 4, 0, 'LATENT'],
        [13, 4, 0, 5, 0, 'IMAGE'],
      ],
    };
    const converted = convertUiWorkflowToApi(imageUi, imageInfo);
    assert.ok(converted);
    assert.equal(converted.modality, 'image');
    assert.equal(converted.mode, 'text-to-image');
    assert.equal(converted.promptNodeId, '1');
    assert.equal(converted.promptInput, 'text');
    assert.equal(converted.workflow['1'].inputs.text, '{{PROMPT}}');
    assert.equal(converted.workflow['2'].inputs.text, 'blurry, text');
    assert.equal(converted.workflow['5'].inputs.filename_prefix, 'out/test');

    const descriptor = comfyWorkflowDescriptor({
      id: 'comfy-workflow:image', name: 'image', path: 'image.json', modality: converted.modality,
      mode: converted.mode, promptNodeId: converted.promptNodeId, promptInput: converted.promptInput,
      workflow: converted.workflow,
    }, 'local-minimax-h3');
    assert.equal(descriptor.modality, 'image');
    assert.deepEqual(descriptor.supportedModes, ['text-to-image']);
  });

  it('never falls back to a text-to-image workflow when an image-edit mode is requested', () => {
    const textOnly: ModelDescriptor = {
      id: 'comfy-workflow:A图像类/T01', name: 'T01', displayName: 'T01',
      providerId: 'local-minimax-h3', providerKind: 'local-video', modality: 'image',
      categories: ['COMFYUI', 'WORKFLOW', 'TEXT-TO-IMAGE'], costTier: 'budget-10x',
      supportedModes: ['text-to-image'], available: true,
    };
    const provider = { id: 'local-minimax-h3', kind: 'local-video', name: 'Local H3', enabled: true } as ProviderConfig;
    assert.equal(selectMediaModel([textOnly], [provider], false, 'image', undefined, 'image-to-image'), undefined);
    assert.equal(selectMediaModel([textOnly], [provider], false, 'image', undefined, 'text-to-image'), textOnly);
  });

  it('turns a LoadImage-based image-edit graph into an image-to-image model', () => {
    const editInfo = {
      LoadImage: { input: { required: { image: [['sample.png'], {}] } }, output: ['IMAGE', 'MASK'] },
      CLIPTextEncode: { input: { required: { text: ['STRING', {}] } }, output: ['CONDITIONING'] },
      FakeEditor: { input: { required: { positive: ['CONDITIONING', {}], image: ['IMAGE', {}] } }, output: ['IMAGE'] },
      SaveImage: { input: { required: { images: ['IMAGE', {}], filename_prefix: ['STRING', {}] } }, output: ['IMAGE'] },
    };
    const editUi = {
      nodes: [
        { id: 1, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        { id: 2, type: 'CLIPTextEncode', mode: 0, inputs: [], widgets_values: ['edit instruction'] },
        {
          id: 3, type: 'FakeEditor', mode: 0,
          inputs: [{ name: 'positive', link: 10 }, { name: 'image', link: 11 }],
          widgets_values: [],
        },
        { id: 5, type: 'SaveImage', mode: 0, inputs: [{ name: 'images', link: 12 }], widgets_values: ['out/edit'] },
      ],
      links: [
        [10, 2, 0, 3, 0, 'CONDITIONING'],
        [11, 1, 0, 3, 1, 'IMAGE'],
        [12, 3, 0, 5, 0, 'IMAGE'],
      ],
    };
    const converted = convertUiWorkflowToApi(editUi, editInfo);
    assert.ok(converted);
    assert.equal(converted.mode, 'image-to-image');
    assert.equal(converted.workflow['1'].inputs.image, '{{REF_IMAGE_1}}');
    const descriptor = comfyWorkflowDescriptor({
      id: 'comfy-workflow:edit', name: 'edit', path: 'edit.json', modality: converted.modality,
      mode: converted.mode, promptNodeId: converted.promptNodeId, promptInput: converted.promptInput,
      workflow: converted.workflow,
    }, 'local-minimax-h3');
    assert.equal(descriptor.supportsReferenceImages, true);
    assert.equal(descriptor.capabilities?.maxInputImages, 1);
    assert.equal(modelMatchesMediaMode(descriptor, 'image', 'image-to-image'), true);
  });

  it('marks trailing optional image reference slots so 1-3 images can share one workflow', () => {
    const multiInfo = {
      LoadImage: { input: { required: { image: [['sample.png'], {}] } }, output: ['IMAGE', 'MASK'] },
      CLIPTextEncode: { input: { required: { text: ['STRING', {}] } }, output: ['CONDITIONING'] },
      FakeMultiEditor: {
        input: {
          required: { positive: ['CONDITIONING', {}], image1: ['IMAGE', {}] },
          optional: { image2: ['IMAGE', {}], image3: ['IMAGE', {}] },
        },
        output: ['IMAGE'],
      },
      SaveImage: { input: { required: { images: ['IMAGE', {}], filename_prefix: ['STRING', {}] } }, output: ['IMAGE'] },
    };
    const multiUi = {
      nodes: [
        { id: 1, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        { id: 2, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        { id: 3, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        { id: 4, type: 'CLIPTextEncode', mode: 0, inputs: [], widgets_values: ['edit instruction'] },
        {
          id: 5, type: 'FakeMultiEditor', mode: 0,
          inputs: [
            { name: 'positive', link: 10 }, { name: 'image1', link: 11 },
            { name: 'image2', link: 12 }, { name: 'image3', link: 13 },
          ],
          widgets_values: [],
        },
        { id: 6, type: 'SaveImage', mode: 0, inputs: [{ name: 'images', link: 14 }], widgets_values: ['out/edit'] },
      ],
      links: [
        [10, 4, 0, 5, 0, 'CONDITIONING'],
        [11, 1, 0, 5, 1, 'IMAGE'],
        [12, 2, 0, 5, 2, 'IMAGE'],
        [13, 3, 0, 5, 3, 'IMAGE'],
        [14, 5, 0, 6, 0, 'IMAGE'],
      ],
    };
    const converted = convertUiWorkflowToApi(multiUi, multiInfo);
    assert.ok(converted);
    assert.equal(converted.minReferenceImages, 1);
    assert.deepEqual(converted.workflow['5'].inputs.image2, ['2', 0]);
    assert.deepEqual(converted.workflow['5'].inputs.image3, ['3', 0]);
    assert.deepEqual(Object.keys(converted.referenceVariants ?? {}).sort(), ['1', '2']);
    const one = converted.referenceVariants?.['1'];
    assert.ok(one);
    assert.equal(one['2'], undefined);
    assert.equal(one['3'], undefined);
    assert.equal('image2' in one['5'].inputs, false);
    assert.equal('image3' in one['5'].inputs, false);
    assert.deepEqual(one['5'].inputs.image1, ['1', 0]);
    const two = converted.referenceVariants?.['2'];
    assert.ok(two);
    assert.equal(two['2'] !== undefined, true);
    assert.equal(two['3'], undefined);
    assert.equal('image2' in two['5'].inputs, true);
    assert.equal('image3' in two['5'].inputs, false);
    const descriptor = comfyWorkflowDescriptor({
      id: 'comfy-workflow:multi-edit', name: 'multi-edit', path: 'multi-edit.json', modality: converted.modality,
      mode: converted.mode, promptNodeId: converted.promptNodeId, promptInput: converted.promptInput,
      workflow: converted.workflow, minReferenceImages: converted.minReferenceImages,
    }, 'local-minimax-h3');
    assert.equal(descriptor.capabilities?.maxInputImages, 3);
  });

  it('enforces the min/max reference range for optional-slot workflows', async () => {
    const workflow = {
      id: 'comfy-workflow:optional', name: 'optional', path: 'optional.json',
      modality: 'image' as const, mode: 'image-to-image', minReferenceImages: 1,
      promptNodeId: '1', promptInput: 'prompt',
      workflow: {
        '1': { class_type: 'FakeEditor', inputs: { image1: '{{REF_IMAGE_1}}', image2: '{{REF_IMAGE_2}}', image3: '{{REF_IMAGE_3}}', prompt: '{{PROMPT}}' } },
        '2': { class_type: 'SaveImage', inputs: { images: ['1', 0] } },
      },
    };
    const png = Buffer.from('not-read-before-validation');
    await assert.rejects(
      generateLocalWorkflowMedia({ baseUrl: 'http://127.0.0.1:1', notes: 'engine=comfyui', workflow, prompt: 'x', referenceImages: [] }),
      /accepts 1-3 reference images; received 0/,
    );
    await assert.rejects(
      generateLocalWorkflowMedia({ baseUrl: 'http://127.0.0.1:1', notes: 'engine=comfyui', workflow, prompt: 'x', referenceImages: [png, png, png, png] }),
      /accepts 1-3 reference images; received 4/,
    );
  });

  it('treats trailing autogrow image slots as optional when the group minimum is zero', () => {
    const autogrowInfo = {
      LoadImage: { input: { required: { image: [['sample.png'], {}] } }, output: ['IMAGE', 'MASK'] },
      FakeAutogrowEncoder: {
        input: {
          required: {
            prompt: ['STRING', {}],
            images: ['COMFY_AUTOGROW_V3', {
              template: { input: { required: { image: ['IMAGE', {}] } }, names: ['image_1', 'image_2'], min: 0 },
            }],
          },
        },
        output: ['CONDITIONING'],
      },
      SaveImage: { input: { required: { images: ['IMAGE', {}], filename_prefix: ['STRING', {}] } }, output: ['IMAGE'] },
    };
    const autogrowUi = {
      nodes: [
        { id: 1, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        { id: 2, type: 'LoadImage', mode: 0, inputs: [], widgets_values: ['sample.png', 'image'] },
        {
          id: 3, type: 'FakeAutogrowEncoder', mode: 0,
          inputs: [
            { name: 'prompt', type: 'STRING', link: null, widget: { name: 'prompt' } },
            { name: 'images.image_1', type: 'IMAGE', link: 10 },
            { name: 'images.image_2', type: 'IMAGE', link: 11 },
          ],
          widgets_values: ['edit instruction'],
        },
        { id: 4, type: 'SaveImage', mode: 0, inputs: [{ name: 'images', link: 12 }], widgets_values: ['out/edit'] },
      ],
      links: [
        [10, 1, 0, 3, 1, 'IMAGE'],
        [11, 2, 0, 3, 2, 'IMAGE'],
        [12, 3, 0, 4, 0, 'CONDITIONING'],
      ],
    };
    const converted = convertUiWorkflowToApi(autogrowUi, autogrowInfo);
    assert.ok(converted);
    assert.equal(converted.minReferenceImages, 1);
    assert.deepEqual(converted.workflow['3'].inputs['images.image_1'], ['1', 0]);
    assert.deepEqual(converted.workflow['3'].inputs['images.image_2'], ['2', 0]);
    const one = converted.referenceVariants?.['1'];
    assert.ok(one);
    assert.equal('images.image_2' in one['3'].inputs, false);
    assert.equal(one['2'], undefined);
  });

  it('registers all three multi-reference keyframe workflows', () => {
    const expected = new Map([
      ['OpenTV/OpenTV-Keyframe-MultiRef-Qwen-Image-Edit-2511.json', 3],
      ['OpenTV/OpenTV-Keyframe-MultiRef-Qwen-Image-2.1.json', 10],
      ['OpenTV/OpenTV-Keyframe-MultiRef-Flux-2-Klein-9B.json', 4],
    ]);
    assert.equal(BUILTIN_COMFY_WORKFLOWS.length, 3);
    for (const builtin of BUILTIN_COMFY_WORKFLOWS) {
      const loadCount = (builtin.workflow as { nodes: Array<{ type?: string }> }).nodes
        .filter((node) => node.type === 'LoadImage').length;
      assert.equal(loadCount, expected.get(builtin.path));
      assert.equal(expected.delete(builtin.path), true);
    }
    assert.equal(expected.size, 0);
  });

  it('advertises first-last-frame mode for FL2VA workflows instead of generic references', () => {
    const descriptor = comfyWorkflowDescriptor({
      id: 'comfy-workflow:flf', name: 'flf', path: 'flf.json', modality: 'video', mode: 'first-last-frame',
      promptNodeId: '1', promptInput: 'prompt',
      workflow: {
        '1': { class_type: 'MiniMaxH3ImageToVideo', inputs: { first_frame: '{{REF_IMAGE_1}}', last_frame: '{{REF_IMAGE_2}}' } },
      },
    }, 'local-minimax-h3');
    assert.deepEqual(descriptor.supportedModes, ['first-last-frame']);
    assert.equal(descriptor.supportsFirstLastFrame, true);
    assert.equal(descriptor.supportsReferenceImages, undefined);
    assert.equal(descriptor.capabilities?.maxInputImages, 2);
    assert.equal(modelMatchesMediaMode(descriptor, 'video', 'first-last-frame'), true);
    assert.equal(modelMatchesMediaMode(descriptor, 'video', 'reference-to-video'), false);
  });

  it('uploads missing built-in workflows once and keeps existing remote files untouched', async () => {
    const existing = new Set<string>();
    const writes: Array<{ path: string; overwrite: string | null; auth: string | undefined; body: string }> = [];
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/object_info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(OBJECT_INFO));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/userdata' && url.searchParams.get('dir') === 'workflows') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([...existing]));
        return;
      }
      if (req.method === 'POST' && decodeURIComponent(url.pathname).startsWith('/userdata/workflows/')) {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const relative = decodeURIComponent(url.pathname).slice('/userdata/workflows/'.length);
          writes.push({
            path: relative,
            overwrite: url.searchParams.get('overwrite'),
            auth: req.headers.authorization,
            body: Buffer.concat(chunks).toString('utf8'),
          });
          existing.add(relative);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(`workflows/${relative}`));
        });
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const provider = { id: 'local-minimax-h3', baseUrl, apiKey: 'remote-comfy-key' };
    const builtins = [{
      path: 'OpenTV/OpenTV-test-workflow.json',
      label: 'test workflow',
      workflow: uiWorkflow(),
    }];

    const first = await ensureBuiltinRemoteComfyWorkflows(provider, { workflows: builtins });
    assert.deepEqual(first.installed, ['OpenTV/OpenTV-test-workflow.json']);
    assert.deepEqual(first.skipped, []);
    assert.equal(writes.length, 1);
    assert.equal(writes[0]!.path, 'OpenTV/OpenTV-test-workflow.json');
    assert.equal(writes[0]!.overwrite, 'false');
    assert.equal(writes[0]!.auth, 'Bearer remote-comfy-key');
    assert.equal(JSON.parse(writes[0]!.body).nodes.length, uiWorkflow().nodes.length);

    const second = await ensureBuiltinRemoteComfyWorkflows(provider, { workflows: builtins });
    assert.deepEqual(second.installed, []);
    assert.deepEqual(second.skipped, [{ path: 'OpenTV/OpenTV-test-workflow.json', reason: 'already exists' }]);
    assert.equal(writes.length, 1);

    const unsupported = await ensureBuiltinRemoteComfyWorkflows(provider, {
      workflows: [{ ...builtins[0]!, path: 'OpenTV/unsupported.json', workflow: { nodes: [], links: [] } }],
    });
    assert.deepEqual(unsupported.installed, []);
    assert.equal(unsupported.skipped[0]?.path, 'OpenTV/unsupported.json');
    assert.match(unsupported.skipped[0]?.reason ?? '', /does not provide/);
    assert.equal(writes.length, 1);
  });
});
