import type { ModelCapabilities, ModelDescriptor, ModelModality, ProviderConfig, SyncedComfyWorkflow } from '../../shared/types.ts';
import { COMFY_WORKFLOW_MODEL_PREFIX } from '../../shared/comfy-workflow-models.ts';
import { BUILTIN_COMFY_WORKFLOWS, type BuiltinComfyWorkflow } from './comfyui-builtin-workflows.ts';
import { findComfyWorkflowVoiceControl } from './comfyui-workflow-voice.ts';

interface ComfyInputs {
  required?: Record<string, unknown>;
  optional?: Record<string, unknown>;
}

interface ComfyNodeInfo {
  input?: ComfyInputs;
  output?: unknown[];
}

interface UiInput {
  name?: string;
  type?: string;
  link?: number | null;
  widget?: { name?: string };
}

interface UiNode {
  id?: number | string;
  type?: string;
  mode?: number;
  inputs?: UiInput[];
  outputs?: Array<{ type?: string }>;
  widgets_values?: unknown;
}

export interface ComfyWorkflowConversion {
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>;
  modality: ModelModality;
  promptNodeId: string;
  promptInput: string;
  mode: string;
  defaultDurationSec?: number;
  minReferenceImages?: number;
  /** Reduced API graphs for each accepted reference count below the maximum. */
  referenceVariants?: Record<string, Record<string, { class_type: string; inputs: Record<string, unknown> }>>;
  /** PickReferenceMedia can leave trailing image/video/audio slots empty. */
  acceptsPartialReferenceMedia?: boolean;
}

function inputSpecs(info: ComfyNodeInfo | undefined): Record<string, unknown> {
  return {
    ...(info?.input?.required && typeof info.input.required === 'object' ? info.input.required : {}),
    ...(info?.input?.optional && typeof info.input.optional === 'object' ? info.input.optional : {}),
  };
}

function isWidgetSpec(spec: unknown): boolean {
  if (!Array.isArray(spec)) return false;
  const type = spec[0];
  const meta = spec[1] && typeof spec[1] === 'object' ? spec[1] as { forceInput?: boolean } : undefined;
  if (meta?.forceInput === true) return false;
  const isPrimitive = typeof type === 'string' &&
    /^(?:STRING|INT|FLOAT|BOOLEAN|COMBO|COMFY_DYNAMICCOMBO_V3)(?:\s*,\s*(?:STRING|INT|FLOAT|BOOLEAN|COMBO))*$/i.test(type);
  return Array.isArray(type) || isPrimitive;
}

function widgetInputNames(info: ComfyNodeInfo | undefined): string[] {
  const ordered = [
    ...Object.entries(info?.input?.required && typeof info.input.required === 'object' ? info.input.required : {}),
    ...Object.entries(info?.input?.optional && typeof info.input.optional === 'object' ? info.input.optional : {}),
  ];
  const names: string[] = [];
  for (const [name, spec] of ordered) {
    if (isWidgetSpec(spec)) names.push(name);
  }
  return names;
}

function widgetChoices(spec: unknown): string[] | undefined {
  if (!Array.isArray(spec)) return undefined;
  const type = spec[0];
  if (Array.isArray(type)) return type.filter((item): item is string => typeof item === 'string');
  if (typeof type === 'string' && type.toUpperCase() === 'COMBO') {
    const meta = spec[1] && typeof spec[1] === 'object' ? spec[1] as { options?: unknown } : undefined;
    if (Array.isArray(meta?.options)) {
      return meta.options.filter((item): item is string => typeof item === 'string');
    }
  }
  return undefined;
}

function isLinkValue(value: unknown): value is [string, number] {
  return Array.isArray(value) && value.length === 2 &&
    (typeof value[0] === 'string' || typeof value[0] === 'number') &&
    typeof value[1] === 'number';
}

function stringWidgetField(node: { inputs: Record<string, unknown> } | undefined): string | null {
  if (!node) return null;
  for (const key of ['prompt', 'text', 'value', 'string']) {
    if (typeof node.inputs[key] === 'string') return key;
  }
  const strings = Object.keys(node.inputs).filter((key) => typeof node.inputs[key] === 'string');
  return strings.length === 1 ? strings[0] : null;
}

const AUDIO_SAVE = /SaveAudio/i;
const IMAGE_SAVE = /^SaveImage/i;
const VIDEO_SAVE = /^(?:SaveVideo|SaveVideoAdvanced|VHS_VideoCombine|.*VideoOutput)$/i;
const MEDIA_LOADER = /^(?:LoadAudio|LoadImage|LoadImageMask|LoadVideo|LoadLatent|VHS_LoadVideo|VHS_LoadAudioUpload)$/i;
// `media_files` bypasses the typed PickReferenceMedia slots and has no upload
// contract yet; keep rejecting just that field.
const UNSAFE_REF_FIELD = /^media_files$/i;
// Saved graph references models that the remote loader currently cannot open
// (for example its VAE file is missing even though the catalog lists it).
const EXCLUDED_WORKFLOW_PREFIXES = ['C08-', 'C09-', 'C10-', 'C11-', 'C13-', 'Z11-', 'U48-P-H3'];

function mediaSaveModality(classType: string): ModelModality | undefined {
  if (AUDIO_SAVE.test(classType)) return 'audio';
  if (IMAGE_SAVE.test(classType)) return 'image';
  if (VIDEO_SAVE.test(classType)) return 'video';
  return undefined;
}

function promptCandidateOnNode(node: { class_type?: string; inputs: Record<string, unknown> } | undefined): string | null {
  if (!node) return null;
  for (const key of ['prompt', 'text', 'positive_prompt', 'caption', 'tags']) {
    // Only a literal text widget can be replaced with {{PROMPT}}. A linked
    // "prompt" input points at a prompt-producing node (for example the H3
    // reference picker's prompt-refinement output); keep following that link
    // so the user's text is written into the actual text source.
    if (typeof node.inputs[key] === 'string') return key;
  }
  return null;
}

/** Follow upstream links from a conditioner to the text widget that feeds it. */
function findUpstreamPrompt(
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>,
  startId: string,
): { nodeId: string; input: string } | null {
  const seen = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = workflow[id];
    if (!node) continue;
    const field = promptCandidateOnNode(node);
    if (field) return { nodeId: id, input: field };
    for (const [key, value] of Object.entries(node.inputs)) {
      if (/(?:negative|neg)/i.test(key)) continue;
      if (isLinkValue(value)) queue.push(String(value[0]));
    }
  }
  return null;
}

/**
 * Find the positive conditioning prompt by locating a sampler's `positive`
 * input and following that branch only. This avoids grabbing the negative one.
 */
function findMediaPrompt(
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>,
  startId: string,
): { nodeId: string; input: string } | null {
  const seen = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = workflow[id];
    if (!node) continue;
    const positive = node.inputs.positive;
    if (isLinkValue(positive)) {
      const found = findUpstreamPrompt(workflow, String(positive[0]));
      if (found) return found;
    }
    for (const [key, value] of Object.entries(node.inputs)) {
      if (/(?:negative|neg)/i.test(key)) continue;
      if (isLinkValue(value)) queue.push(String(value[0]));
    }
  }
  return null;
}

function pruneToSaveNodes(
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>,
  saveIds: string[],
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const keep = new Set<string>();
  const queue = [...saveIds];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (keep.has(id) || !workflow[id]) continue;
    keep.add(id);
    for (const value of Object.values(workflow[id].inputs)) {
      if (isLinkValue(value)) queue.push(String(value[0]));
    }
  }
  return Object.fromEntries(Object.entries(workflow).filter(([id]) => keep.has(id)));
}

/**
 * H3 FL2VA graphs take two distinct media tokens on first_frame / last_frame.
 * Keep that semantic mode instead of treating them as generic references.
 */
function hasFirstLastFrameInputs(
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>,
): boolean {
  const carriesReferenceToken = (node: { inputs: Record<string, unknown> } | undefined): boolean =>
    Boolean(node && Object.values(node.inputs).some((value) =>
      typeof value === 'string' && /\{\{REF_IMAGE_\d+\}\}/.test(value)));
  for (const node of Object.values(workflow)) {
    const first = node.inputs.first_frame;
    const last = node.inputs.last_frame;
    if (!isLinkValue(first) || !isLinkValue(last)) continue;
    if (carriesReferenceToken(workflow[String(first[0])]) && carriesReferenceToken(workflow[String(last[0])])) {
      return true;
    }
  }
  return false;
}

/**
 * Build the graph variant for a smaller reference-image count by following
 * links from unused LoadImage nodes. An optional input disconnects that branch;
 * a required input makes its consumer unusable, so the whole branch is
 * removed. Returns null when the save node itself would disappear.
 */
function withoutOptionalReferenceBranches(
  workflow: Record<string, { class_type: string; inputs: Record<string, unknown> }>,
  objectInfo: Record<string, ComfyNodeInfo>,
  saveIds: string[],
  providedReferences: number,
): Record<string, { class_type: string; inputs: Record<string, unknown> }> | null {
  const isMissingReference = (value: unknown): boolean => typeof value === 'string' &&
    [...value.matchAll(/\{\{REF_IMAGE_(\d+)\}\}/g)].some((match) => Number(match[1]) > providedReferences);
  const candidate = JSON.parse(JSON.stringify(workflow)) as typeof workflow;
  const removed = new Set<string>();
  for (const [id, node] of Object.entries(candidate)) {
    if (Object.values(node.inputs).some(isMissingReference)) removed.add(id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, node] of Object.entries(candidate)) {
      if (removed.has(id)) continue;
      const info = objectInfo[node.class_type];
      const required = info?.input?.required && typeof info.input.required === 'object' ? info.input.required : {};
      const optional = info?.input?.optional && typeof info.input.optional === 'object' ? info.input.optional : {};
      for (const [name, value] of Object.entries(node.inputs)) {
        if (!isLinkValue(value) || !removed.has(String(value[0]))) continue;
        const rootName = name.includes('.') ? name.slice(0, name.indexOf('.')) : name;
        let canOmit = rootName in optional && !(rootName in required);
        if (!canOmit && name.includes('.')) {
          // A COMFY_AUTOGROW_V3 socket group flattens to names such as
          // images.image_3. The whole group is required, but trailing slots
          // are optional up to the group's declared minimum.
          const spec = (required[rootName] ?? optional[rootName]) as unknown;
          if (Array.isArray(spec) && typeof spec[0] === 'string' && spec[0].toUpperCase() === 'COMFY_AUTOGROW_V3') {
            const meta = spec[1] && typeof spec[1] === 'object'
              ? spec[1] as { template?: { min?: unknown } }
              : undefined;
            const minimum = typeof meta?.template?.min === 'number' ? meta.template.min : 0;
            canOmit = providedReferences >= minimum;
          }
        }
        if (canOmit) {
          delete node.inputs[name];
          changed = true;
        } else {
          removed.add(id);
          changed = true;
          break;
        }
      }
    }
  }
  if (saveIds.some((id) => removed.has(id) || !candidate[id])) return null;
  const pruned = pruneToSaveNodes(candidate, saveIds);
  if (saveIds.some((id) => !pruned[id])) return null;
  if (Object.values(pruned).some((node) => Object.values(node.inputs).some(isMissingReference))) return null;
  return pruned;
}

/**
 * Convert a ComfyUI UI-format workflow (nodes + links + widget arrays) into the
 * API prompt accepted by POST /prompt. Returns null for graphs this sync does
 * not understand instead of storing an option that would fail later.
 */
export function convertUiWorkflowToApi(
  rawWorkflow: unknown,
  objectInfo: Record<string, ComfyNodeInfo>,
): ComfyWorkflowConversion | null {
  if (!rawWorkflow || typeof rawWorkflow !== 'object' || Array.isArray(rawWorkflow)) return null;
  const ui = rawWorkflow as { nodes?: unknown; links?: unknown };
  if (!Array.isArray(ui.nodes)) return null;

  const links = new Map<number, { originId: string; originSlot: number }>();
  for (const rawLink of Array.isArray(ui.links) ? ui.links : []) {
    if (Array.isArray(rawLink) && rawLink.length >= 5) {
      const id = Number(rawLink[0]);
      const originSlot = Number(rawLink[2]);
      if (Number.isFinite(id) && Number.isFinite(originSlot)) {
        links.set(id, { originId: String(rawLink[1]), originSlot });
      }
    }
  }

  const converted: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {};
  for (const rawNode of ui.nodes as UiNode[]) {
    if (!rawNode || typeof rawNode !== 'object' || typeof rawNode.type !== 'string') return null;
    if (rawNode.id === undefined || rawNode.id === null) return null;
    const info = objectInfo[rawNode.type];
    if (!info) continue; // frontend-only Label / Note nodes are not submitted to ComfyUI
    if (rawNode.mode === 2 || rawNode.mode === 4) continue; // muted or bypassed in the saved graph
    const specs = inputSpecs(info);
    const requiredSpecs = info.input?.required && typeof info.input.required === 'object' ? info.input.required : {};
    const inputs: Record<string, unknown> = {};
    const widgetValues = Array.isArray(rawNode.widgets_values) ? rawNode.widgets_values : [];
    let widgetIndex = 0;
    for (const name of widgetInputNames(info)) {
      let value: unknown;
      if (widgetIndex >= widgetValues.length) {
        const meta = Array.isArray(specs[name]) && specs[name][1] && typeof specs[name][1] === 'object'
          ? specs[name][1] as { default?: unknown }
          : undefined;
        if (meta && 'default' in meta) value = meta.default;
        else if (!(name in requiredSpecs)) continue;
        else if ((rawNode.inputs ?? []).some((uiInput) => uiInput?.name === name && uiInput.link !== null && uiInput.link !== undefined)) continue;
        else return null;
      } else {
        value = widgetValues[widgetIndex++];
      }
      inputs[name] = value;
      const rawSpec = specs[name];
      const choices = widgetChoices(rawSpec);
      if (choices && typeof value === 'string' && !choices.includes(value)) return null;
      const type = Array.isArray(rawSpec) ? rawSpec[0] : undefined;
      if (typeof type === 'string' && type.toUpperCase() === 'COMFY_DYNAMICCOMBO_V3') {
        const meta = Array.isArray(rawSpec) && rawSpec[1] && typeof rawSpec[1] === 'object'
          ? rawSpec[1] as { options?: Array<{ key?: unknown; inputs?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }> }
          : undefined;
        const selected = meta?.options?.find((option) => option.key === value);
        if (meta?.options && !selected) return null;
        const nestedRequired = selected?.inputs?.required ?? {};
        const nestedOptional = selected?.inputs?.optional ?? {};
        for (const [subName, subSpec] of [
          ...Object.entries(nestedRequired),
          ...Object.entries(nestedOptional),
        ]) {
          if (!isWidgetSpec(subSpec)) continue;
          let subValue: unknown;
          if (widgetIndex >= widgetValues.length) {
            const meta = Array.isArray(subSpec) && subSpec[1] && typeof subSpec[1] === 'object'
              ? subSpec[1] as { default?: unknown }
              : undefined;
            if (meta && 'default' in meta) subValue = meta.default;
            else if (subName in nestedRequired) return null;
            else continue;
          } else {
            subValue = widgetValues[widgetIndex++];
          }
          // ComfyUI's API prompt flattens dynamic sub-widgets as "<name>.<subName>".
          const subChoices = widgetChoices(subSpec);
          if (subChoices && typeof subValue === 'string' && !subChoices.includes(subValue)) return null;
          inputs[`${name}.${subName}`] = subValue;
        }
      }
      // Seed-style widgets are serialized with an extra frontend-only
      // control_after_generate entry ("randomize", "fixed", ...). It is not an
      // API input, but it sits between widget values in the saved array.
      const meta = Array.isArray(specs[name]) ? specs[name][1] : undefined;
      if ((meta && typeof meta === 'object' && (meta as { control_after_generate?: boolean }).control_after_generate === true) ||
        /seed/i.test(name)) {
        const next = widgetValues[widgetIndex];
        if (typeof next === 'string' && ['fixed', 'increment', 'decrement', 'randomize'].includes(next)) widgetIndex++;
      }
    }
    while (widgetIndex < widgetValues.length && typeof widgetValues[widgetIndex] === 'string' &&
      ['fixed', 'increment', 'decrement', 'randomize'].includes(widgetValues[widgetIndex] as string)) {
      widgetIndex++;
    }
    // Saved workflows often select flash_attention_2, but the remote ComfyUI
    // Python environment may not ship the optional flash-attn package. PyTorch
    // SDPA is offered by the same loader and runs on every supported GPU.
    if (inputs.attn_implementation === 'flash_attention_2') {
      const spec = specs.attn_implementation;
      const options = Array.isArray(spec) && Array.isArray(spec[0]) ? spec[0] : [];
      if (options.includes('sdpa')) inputs.attn_implementation = 'sdpa';
    }
    // UI widget arrays can carry trailing frontend-only values after every API
    // widget has been mapped. They are not sent as API inputs; real required
    // API inputs are still checked below.
    if (widgetIndex > widgetValues.length) return null;
    converted[String(rawNode.id)] = { class_type: rawNode.type, inputs };
  }

  const rawById = new Map<string, UiNode>();
  for (const rawNode of ui.nodes as UiNode[]) {
    if (rawNode && typeof rawNode === 'object' && rawNode.id !== undefined && rawNode.id !== null) {
      rawById.set(String(rawNode.id), rawNode);
    }
  }

  // rgthree's SetNode/GetNode and ComfyUI's Reroute are frontend-only wiring
  // helpers: they never reach /prompt. Resolve their values inside the UI graph
  // so workflows that use them still convert to a runnable API prompt.
  const setNodeByKey = new Map<string, UiNode>();
  for (const rawNode of ui.nodes as UiNode[]) {
    if (!rawNode || rawNode.type !== 'SetNode' || !Array.isArray(rawNode.widgets_values)) continue;
    const key = rawNode.widgets_values[0];
    if (typeof key === 'string' && key && !setNodeByKey.has(key)) setNodeByKey.set(key, rawNode);
  }
  const resolveVirtualOrigin = (link: { originId: string; originSlot: number }) => {
    const origin = rawById.get(link.originId);
    if (origin?.type === 'Reroute' || origin?.type === 'Reroute (rgthree)') {
      const passThrough = (origin.inputs ?? []).find(
        (candidate) => candidate?.link !== null && candidate?.link !== undefined,
      );
      return passThrough ? links.get(Number(passThrough.link)) ?? null : null;
    }
    if (origin?.type === 'GetNode') {
      const key = Array.isArray(origin.widgets_values) ? origin.widgets_values[0] : undefined;
      const setNode = typeof key === 'string' ? setNodeByKey.get(key) : undefined;
      const source = (setNode?.inputs ?? []).find(
        (candidate) => candidate?.link !== null && candidate?.link !== undefined,
      );
      return source ? links.get(Number(source.link)) ?? null : null;
    }
    return link;
  };

  for (const rawNode of ui.nodes as UiNode[]) {
    if (!rawNode || typeof rawNode !== 'object' || typeof rawNode.type !== 'string') continue;
    if (rawNode.id === undefined || rawNode.id === null) continue;
    const node = converted[String(rawNode.id)];
    if (!node) continue;
    const specs = inputSpecs(objectInfo[rawNode.type]);
    for (const uiInput of Array.isArray(rawNode.inputs) ? rawNode.inputs : []) {
      if (uiInput?.link === null || uiInput?.link === undefined) continue;
      const name = uiInput.name;
      const rootName = name?.includes('.') ? name.slice(0, name.indexOf('.')) : name;
      if (!name || !rootName || !(rootName in specs)) continue;
      let link = links.get(Number(uiInput.link));
      if (!link) return null;
      // A bypassed UI node is not sent to /prompt. Its downstream links are
      // rewired by ComfyUI's frontend to the matching input of the node behind
      // it (for example a disabled RTX super-resolution step).
      let hops = 0;
      while (true) {
        const originRaw = rawById.get(link.originId);
        if (originRaw?.type === 'Reroute' || originRaw?.type === 'Reroute (rgthree)' ||
          originRaw?.type === 'GetNode') {
          const resolved = resolveVirtualOrigin(link);
          if (!resolved) return null;
          link = resolved;
        } else if (originRaw?.mode === 4) {
          const outputType = originRaw.outputs?.[link.originSlot]?.type;
          const passThrough = (originRaw.inputs ?? []).find(
            (candidate) => candidate?.link !== null && candidate?.link !== undefined &&
              (!outputType || candidate.type === outputType),
          );
          if (!passThrough) {
            const anyLinked = (originRaw.inputs ?? []).find((candidate) => candidate?.link !== null && candidate?.link !== undefined);
            if (!anyLinked) return null;
            const next = links.get(Number(anyLinked.link));
            if (!next) return null;
            link = next;
          } else {
            const next = links.get(Number(passThrough.link));
            if (!next) return null;
            link = next;
          }
        } else {
          break;
        }
        if (++hops > 32) return null;
      }
      if (!converted[link.originId]) {
        // ComfyUI's frontend-side PrimitiveNode is not sent to /prompt; the
        // frontend normally substitutes its widget value into the linked input.
        const origin = rawById.get(link.originId);
        if (origin?.type === 'PrimitiveNode' && Array.isArray(origin.widgets_values) &&
          origin.widgets_values.length > 0) {
          node.inputs[name] = origin.widgets_values[0];
          continue;
        }
        return null;
      }
      node.inputs[name] = [link.originId, link.originSlot];
    }
  }

  for (const node of Object.values(converted)) {
    const required = objectInfo[node.class_type]?.input?.required;
    if (!required || typeof required !== 'object') continue;
    for (const name of Object.keys(required)) {
      if (!(name in node.inputs) && !Object.keys(node.inputs).some((key) => key.startsWith(`${name}.`))) return null;
    }
  }

  const savesByModality: Record<'audio' | 'image' | 'video', Array<[string, { class_type: string; inputs: Record<string, unknown> }]>> = {
    audio: [], image: [], video: [],
  };
  for (const entry of Object.entries(converted)) {
    const modality = mediaSaveModality(entry[1].class_type);
    if (modality === 'audio' || modality === 'image' || modality === 'video') savesByModality[modality].push(entry);
  }
  const modalities = (['audio', 'image', 'video'] as const).filter((item) => savesByModality[item].length > 0);
  if (modalities.length !== 1) return null;
  const modality = modalities[0];
  const saveNodes = savesByModality[modality];
  const saveEntry = saveNodes[0][1];
  const mediaLink = Object.values(saveEntry.inputs).find(isLinkValue);
  if (!mediaLink) return null;

  let binding: { nodeId: string; input: string } | null = null;
  let mode = modality === 'image' ? 'text-to-image' : modality === 'video' ? 'text-to-video' : 'text-to-speech';
  if (modality === 'audio') {
    // TTS graphs (for example Qwen3-TTS VoiceDesign) have no sampler
    // `positive` input, while music/SFX diffusion graphs do. Prefer the
    // sampler's positive branch when one exists so the user's text never lands
    // in the negative conditioner.
    binding = findMediaPrompt(converted, String(mediaLink[0]));
  }
  if (modality === 'audio' && !binding) {
    const visited = new Set<string>();
    const queue: string[] = [String(mediaLink[0])];
    while (queue.length > 0 && !binding) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const node = converted[id];
      if (!node) continue;
      for (const key of ['text', 'prompt', 'positive_prompt']) {
        const value = node.inputs[key];
        if (typeof value === 'string') {
          binding = { nodeId: id, input: key };
          break;
        }
        if (isLinkValue(value)) {
          const upstreamId = String(value[0]);
          const field = stringWidgetField(converted[upstreamId]);
          if (field) {
            binding = { nodeId: upstreamId, input: field };
            break;
          }
        }
      }
      for (const value of Object.values(node.inputs)) {
        if (isLinkValue(value)) queue.push(String(value[0]));
      }
    }
    if (!binding) {
      // Music encoders commonly separate the style description from the lyrics.
      // OpenTV audio nodes expose one prompt, so use it as the style description
      // and clear the sample lyrics to generate an instrumental take.
      for (const [id, node] of Object.entries(converted)) {
        const styleKey = typeof node.inputs.tags === 'string'
          ? 'tags'
          : typeof node.inputs.caption === 'string'
            ? 'caption'
            : undefined;
        if (!styleKey || typeof node.inputs.lyrics !== 'string') continue;
        node.inputs[styleKey] = '{{PROMPT}}';
        node.inputs.lyrics = '';
        binding = { nodeId: id, input: styleKey };
        mode = 'text-to-music';
        break;
      }
    }
  } else if (modality !== 'audio') {
    binding = findMediaPrompt(converted, String(mediaLink[0]));
    if (!binding) binding = findUpstreamPrompt(converted, String(mediaLink[0]));
  }
  if (!binding) return null;

  if (modality === 'audio') {
    const boundNode = converted[binding.nodeId];
    if (boundNode && (binding.input === 'tags' || binding.input === 'caption') &&
      typeof boundNode.inputs.lyrics === 'string') {
      boundNode.inputs.lyrics = '';
      mode = 'text-to-music';
    } else if (mode === 'text-to-speech' &&
      !Object.values(converted).some((node) => /tts|voice(?:design|clone)?|fishs2|speech/i.test(node.class_type))) {
      mode = 'text-to-music';
    }
  }

  if (modality === 'image') {
    // Image-editing graphs load their source picture through LoadImage. Keep the
    // saved sample filename as a model input token and upload the user's image
    // at execution time instead.
    let referenceImageCount = 0;
    for (const node of Object.values(converted)) {
      if (node.class_type !== 'LoadImage') continue;
      if (typeof node.inputs.image !== 'string' || !node.inputs.image.trim()) return null;
      referenceImageCount += 1;
      node.inputs.image = `{{REF_IMAGE_${referenceImageCount}}}`;
    }
    if (referenceImageCount > 0) mode = 'image-to-image';
  }

  if (modality === 'video') {
    // MiniMax H3's picker stores the saved sample files in its widget values.
    // Count populated slots here to detect the mode and to keep FL2VA graphs on
    // their first/last image inputs. Reference workflows expose every slot as a
    // model input after first-last-frame detection below.
    let referenceImageCount = 0;
    let hasPopulatedReferenceMedia = false;
    for (const node of Object.values(converted)) {
      if (!/PickReferenceMedia/i.test(node.class_type)) continue;
      for (const [key, value] of Object.entries(node.inputs)) {
        if (UNSAFE_REF_FIELD.test(key) && typeof value === 'string' &&
          value.trim() !== '' && value.trim() !== '[]') return null;
        if (/^ref_(?:image|video|audio)_\d+$/i.test(key) && typeof value === 'string' &&
          value.trim() !== '') {
          hasPopulatedReferenceMedia = true;
        }
        if (/^ref_image_\d+$/i.test(key) && typeof value === 'string' && value.trim() !== '') {
          referenceImageCount += 1;
          node.inputs[key] = `{{REF_IMAGE_${referenceImageCount}}}`;
        }
      }
    }
    if (referenceImageCount > 0 || hasPopulatedReferenceMedia) mode = 'reference-to-video';
  }
  for (const node of Object.values(converted)) {
    // needs an uploaded/media source we cannot supply as a text model
    if (MEDIA_LOADER.test(node.class_type) && !(modality === 'image' && node.class_type === 'LoadImage')) return null;
  }
  let workflow = pruneToSaveNodes(converted, saveNodes.map(([id]) => id));

  const target = workflow[binding.nodeId];
  if (!target) return null;
  target.inputs[binding.input] = '{{PROMPT}}';
  let defaultDurationSec: number | undefined;
  if (mode === 'text-to-music') {
    for (const node of Object.values(workflow)) {
      for (const key of ['duration', 'seconds', 'max_duration']) {
        const value = node.inputs[key];
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          if (defaultDurationSec === undefined) defaultDurationSec = value;
          node.inputs[key] = '{{DURATION}}';
        }
      }
    }
  }
  if (modality === 'video') {
    // H3 video length is driven by the reference picker's `seconds` widget;
    // downstream frames/latents read that output. Expose it as the workflow's
    // duration input instead of keeping the author's sample length.
    for (const node of Object.values(workflow)) {
      if (!/PickReferenceMedia/i.test(node.class_type)) continue;
      if (typeof node.inputs.seconds === 'number' && Number.isFinite(node.inputs.seconds) &&
        node.inputs.seconds > 0) {
        if (defaultDurationSec === undefined) defaultDurationSec = node.inputs.seconds;
        node.inputs.seconds = '{{DURATION}}';
      }
    }
  }
  if (modality !== 'audio') {
    // Keep the saved seed as the default inside the token; when the node
    // supplies a seed, every seed widget uses it for one reproducible take.
    for (const node of Object.values(workflow)) {
      for (const [key, value] of Object.entries(node.inputs)) {
        if (/seed/i.test(key) && typeof value === 'number' && Number.isFinite(value)) {
          node.inputs[key] = `{{SEED:${value}}}`;
        }
      }
    }
  }
  if (modality === 'video' && mode === 'reference-to-video' && hasFirstLastFrameInputs(workflow)) {
    mode = 'first-last-frame';
  }
  let minReferenceImages: number | undefined;
  let referenceVariants: Record<string, Record<string, { class_type: string; inputs: Record<string, unknown> }>> | undefined;
  let acceptsPartialReferenceMedia = false;
  if (modality === 'image') {
    const referenceIndexes = [...new Set(
      [...JSON.stringify(workflow).matchAll(/\{\{REF_IMAGE_(\d+)\}\}/g)].map((match) => Number(match[1])),
    )];
    const maxReferences = referenceIndexes.length > 0 ? Math.max(...referenceIndexes) : 0;
    if (maxReferences > 1) {
      const saveIds = [...new Set(saveNodes.map(([id]) => id))];
      const candidates: Record<string, ReturnType<typeof pruneToSaveNodes> | null> = {};
      for (let count = 1; count < maxReferences; count++) {
        candidates[String(count)] = withoutOptionalReferenceBranches(workflow, objectInfo, saveIds, count);
      }
      // Only accept a contiguous range below the maximum. A gap means that
      // count cannot be represented by simply omitting optional branches.
      for (let start = 1; start < maxReferences; start++) {
        const variants: Record<string, ReturnType<typeof pruneToSaveNodes>> = {};
        let contiguous = true;
        for (let count = start; count < maxReferences; count++) {
          const variant = candidates[String(count)];
          if (!variant) { contiguous = false; break; }
          variants[String(count)] = variant;
        }
        if (contiguous) {
          referenceVariants = variants;
          minReferenceImages = start;
          break;
        }
      }
    }
  } else if (modality === 'video' && mode === 'reference-to-video') {
    // A saved picker only keeps sample file names in the slots its author
    // populated. Expose every image, video and audio slot as a model input;
    // unused trailing slots may stay empty, so one workflow serves any mix
    // within the model limits instead of exactly the saved samples.
    const pickers = Object.values(workflow).filter((node) => /PickReferenceMedia/i.test(node.class_type));
    if (pickers.length === 1) {
      const picker = pickers[0];
      const assignTokens = (pattern: RegExp, prefix: string): number => {
        const keys = Object.keys(picker.inputs)
          .filter((key) => pattern.test(key) && typeof picker.inputs[key] === 'string')
          .sort((a, b) => Number(a.slice(a.lastIndexOf('_') + 1)) - Number(b.slice(b.lastIndexOf('_') + 1)));
        keys.forEach((key, index) => {
          picker.inputs[key] = `{{${prefix}${index + 1}}}`;
        });
        return keys.length;
      };
      const images = assignTokens(/^ref_image_\d+$/i, 'REF_IMAGE_');
      const videos = assignTokens(/^ref_video_\d+$/i, 'REF_VIDEO_');
      const audios = assignTokens(/^ref_audio_\d+$/i, 'REF_AUDIO_');
      if (images + videos + audios > 0) acceptsPartialReferenceMedia = true;
    }
  }
  return {
    workflow,
    modality,
    promptNodeId: binding.nodeId,
    promptInput: binding.input,
    mode,
    defaultDurationSec,
    ...(minReferenceImages !== undefined ? { minReferenceImages } : {}),
    ...(referenceVariants ? { referenceVariants } : {}),
    ...(acceptsPartialReferenceMedia ? { acceptsPartialReferenceMedia: true } : {}),
  };
}

export function comfyWorkflowCatalogSource(
  provider: Pick<ProviderConfig, 'baseUrl'>,
  engine: string,
): string {
  return `workflow|${engine}|${(provider.baseUrl ?? '').trim().replace(/\/+$/, '')}`;
}

export function comfyWorkflowDescriptor(
  workflow: SyncedComfyWorkflow,
  providerId: string,
): ModelDescriptor {
  const mode = workflow.mode ??
    (workflow.modality === 'image' ? 'text-to-image' : workflow.modality === 'video' ? 'text-to-video' : 'text-to-speech');
  const referenceImageCount = new Set(
    [...JSON.stringify(workflow.workflow).matchAll(/\{\{REF_IMAGE_(\d+)\}\}/g)].map((match) => match[1]),
  ).size;
  const referenceVideoCount = new Set(
    [...JSON.stringify(workflow.workflow).matchAll(/\{\{REF_VIDEO_(\d+)\}\}/g)].map((match) => match[1]),
  ).size;
  const referenceAudioCount = new Set(
    [...JSON.stringify(workflow.workflow).matchAll(/\{\{REF_AUDIO_(\d+)\}\}/g)].map((match) => match[1]),
  ).size;
  const hasReferenceInputs = referenceImageCount + referenceVideoCount + referenceAudioCount > 0;
  const voiceControl = workflow.modality === 'audio'
    ? findComfyWorkflowVoiceControl(workflow.workflow, {
        promptNodeId: workflow.promptNodeId,
        promptInput: workflow.promptInput,
      })
    : undefined;
  const capabilities: ModelCapabilities = {
    ...(voiceControl?.kind === 'id' ? { acceptsVoiceId: true } : {}),
    ...(voiceControl?.kind === 'description' ? { acceptsVoiceDescription: true } : {}),
    ...(voiceControl?.value.trim() ? { defaultVoice: voiceControl.value.trim() } : {}),
    ...(referenceImageCount > 0 ? { maxInputImages: referenceImageCount } : {}),
    ...(referenceVideoCount > 0 ? { maxInputVideos: referenceVideoCount } : {}),
    ...(referenceAudioCount > 0 ? { maxInputAudios: referenceAudioCount } : {}),
    ...(workflow.acceptsPartialReferenceMedia ? { maxTotalReferenceMedia: 12 } : {}),
  };
  return {
    id: workflow.id,
    name: workflow.name,
    displayName: workflow.name,
    providerId,
    providerKind: 'local-video',
    modality: workflow.modality,
    categories: ['COMFYUI', 'WORKFLOW', mode.toUpperCase()],
    description: `Synced from remote ComfyUI workflow "${workflow.path}". The prompt is filled into the workflow's text input and its generated media is returned.`,
    costTier: 'budget-10x',
    priceUsd: 0,
    priceLabel: 'ComfyUI workflow',
    supportedModes: [mode],
    ...(hasReferenceInputs
      ? mode === 'first-last-frame' ? { supportsFirstLastFrame: true } : { supportsReferenceImages: true }
      : {}),
    ...(Object.keys(capabilities).length > 0 ? { capabilities } : {}),
    available: true,
  };
}

interface ComfyProbeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Receives every successfully fetched workflow, including non-model ones. */
  onRawWorkflows?: (entries: Array<{ path: string; workflow: unknown }>) => void | Promise<void>;
}

function comfyHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'OpenTV/1.0' };
  if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
  return headers;
}

export interface EnsureComfyWorkflowsOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Override for tests and callers that manage their own workflow set. */
  workflows?: readonly BuiltinComfyWorkflow[];
}

export interface EnsureComfyWorkflowsResult {
  /** Workflows uploaded to the remote ComfyUI during this call. */
  installed: string[];
  /** Workflows left untouched, with the reason. */
  skipped: Array<{ path: string; reason: string }>;
}

/**
 * Make sure the workflows OpenTV ships for remote ComfyUI exist in the
 * server's saved-workflow library. A missing workflow is only installed when
 * the remote object_info can convert its graph, so unsupported nodes or
 * missing model files do not leave broken entries behind.
 */
export async function ensureBuiltinRemoteComfyWorkflows(
  provider: Pick<ProviderConfig, 'id' | 'baseUrl' | 'apiKey'>,
  opts: EnsureComfyWorkflowsOptions = {},
): Promise<EnsureComfyWorkflowsResult> {
  const baseUrl = (provider.baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Remote ComfyUI requires an HTTP(S) base URL.');
  const workflows = opts.workflows ?? BUILTIN_COMFY_WORKFLOWS;
  const result: EnsureComfyWorkflowsResult = { installed: [], skipped: [] };
  if (workflows.length === 0) return result;
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 60_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const headers = comfyHeaders(provider.apiKey);

  const infoRes = await fetch(`${baseUrl}/object_info`, { method: 'GET', headers, signal });
  if (!infoRes.ok) throw new Error(`Remote ComfyUI /object_info returned HTTP ${infoRes.status}.`);
  const objectInfo = (await infoRes.json()) as Record<string, ComfyNodeInfo>;

  const listRes = await fetch(`${baseUrl}/userdata?dir=workflows&recurse=true`, { method: 'GET', headers, signal });
  if (!listRes.ok) throw new Error(`Remote ComfyUI /userdata returned HTTP ${listRes.status}.`);
  const rawNames = (await listRes.json()) as unknown;
  const existing = new Set(
    Array.isArray(rawNames) ? rawNames.filter((name): name is string => typeof name === 'string') : [],
  );

  for (const builtin of workflows) {
    if (existing.has(builtin.path)) {
      result.skipped.push({ path: builtin.path, reason: 'already exists' });
      continue;
    }
    let converted: ComfyWorkflowConversion | null;
    try {
      converted = convertUiWorkflowToApi(builtin.workflow, objectInfo);
    } catch (error) {
      console.warn('[OpenTV] Failed to check built-in ComfyUI workflow:', error instanceof Error ? error.message : error);
      converted = null;
    }
    if (!converted) {
      result.skipped.push({
        path: builtin.path,
        reason: 'the remote ComfyUI does not provide the nodes or model files required by this workflow',
      });
      continue;
    }
    const writeRes = await fetch(
      `${baseUrl}/userdata/${encodeURIComponent(`workflows/${builtin.path}`)}?overwrite=false`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(builtin.workflow),
        signal,
      },
    );
    if (writeRes.status === 409) {
      result.skipped.push({ path: builtin.path, reason: 'already exists' });
      continue;
    }
    if (!writeRes.ok) {
      throw new Error(
        `Remote ComfyUI rejected the built-in workflow "${builtin.path}" (HTTP ${writeRes.status}).`,
      );
    }
    existing.add(builtin.path);
    result.installed.push(builtin.path);
  }
  return result;
}

/**
 * Read the remote ComfyUI saved workflows and return only the ones that can be
 * invoked as a text-to-media model: a valid API graph with one output modality,
 * a text prompt input, and no required uploaded media.
 */
export async function discoverRemoteComfyWorkflows(
  provider: Pick<ProviderConfig, 'id' | 'baseUrl' | 'apiKey'>,
  opts: ComfyProbeOptions = {},
): Promise<SyncedComfyWorkflow[]> {
  const baseUrl = (provider.baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Remote ComfyUI requires an HTTP(S) base URL.');
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 60_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const headers = comfyHeaders(provider.apiKey);

  const infoRes = await fetch(`${baseUrl}/object_info`, { method: 'GET', headers, signal });
  if (!infoRes.ok) throw new Error(`Remote ComfyUI /object_info returned HTTP ${infoRes.status}.`);
  const objectInfo = (await infoRes.json()) as Record<string, ComfyNodeInfo>;

  const listRes = await fetch(`${baseUrl}/userdata?dir=workflows&recurse=true`, { method: 'GET', headers, signal });
  if (!listRes.ok) throw new Error(`Remote ComfyUI /userdata returned HTTP ${listRes.status}.`);
  const rawNames = (await listRes.json()) as unknown;
  const names = Array.isArray(rawNames)
    ? rawNames.filter((name): name is string => typeof name === 'string')
    : [];

  const fetched = await Promise.all(names.map(async (relativePath) => {
    try {
      const res = await fetch(`${baseUrl}/userdata/${encodeURIComponent(`workflows/${relativePath}`)}`, {
        method: 'GET', headers, signal,
      });
      if (!res.ok) return null;
      return { relativePath, workflow: (await res.json()) as unknown };
    } catch {
      opts.signal?.throwIfAborted();
      return null;
    }
  }));

  if (opts.onRawWorkflows) {
    await opts.onRawWorkflows(fetched
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => ({ path: item.relativePath.replace(/\\/g, '/'), workflow: item.workflow })));
  }

  const found: SyncedComfyWorkflow[] = [];
  for (const item of fetched) {
    if (!item) continue;
    const conversion = convertUiWorkflowToApi(item.workflow, objectInfo);
    if (!conversion) continue;
    const relativePath = item.relativePath.replace(/\\/g, '/');
    const fileName = relativePath.split('/').pop() ?? relativePath;
    const name = fileName.replace(/\.json$/i, '');
    if (EXCLUDED_WORKFLOW_PREFIXES.some((prefix) => name.startsWith(prefix))) continue;
    found.push({
      id: `${COMFY_WORKFLOW_MODEL_PREFIX}${relativePath.replace(/\.json$/i, '')}`,
      name,
      path: relativePath,
      modality: conversion.modality,
      mode: conversion.mode,
      ...(conversion.defaultDurationSec !== undefined ? { defaultDurationSec: conversion.defaultDurationSec } : {}),
      ...(conversion.minReferenceImages !== undefined ? { minReferenceImages: conversion.minReferenceImages } : {}),
      ...(conversion.referenceVariants ? { referenceVariants: conversion.referenceVariants } : {}),
      ...(conversion.acceptsPartialReferenceMedia ? { acceptsPartialReferenceMedia: true } : {}),
      promptNodeId: conversion.promptNodeId,
      promptInput: conversion.promptInput,
      workflow: conversion.workflow,
    });
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
}
