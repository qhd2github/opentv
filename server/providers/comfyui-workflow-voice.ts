/**
 * Find the voice control in a normalized ComfyUI API graph.
 *
 * Voice-design graphs usually keep their description in a small text node
 * wired into a TTS node (for example `instruct` <- `CR Prompt Text.prompt`).
 * Other TTS nodes expose a direct `voice` / `speaker` widget. OpenTV only
 * changes the text source, so the rest of the graph stays byte-for-byte as
 * the workflow author saved it.
 */
export interface ComfyWorkflowVoiceControl {
  nodeId: string;
  input: string;
  /** Value stored by the workflow author; used when the caller omits a voice. */
  value: string;
  kind: 'id' | 'description';
}

interface ComfyGraphNode {
  class_type?: unknown;
  inputs?: unknown;
}

interface StringSource {
  nodeId: string;
  input: string;
  value: string;
}

const VOICE_NODE = /(?:tts|voice|speech|vocal|fishs2|cosyvoice|indextts|index_tts|chattts|f5tts|sparktts)/i;
const STRING_INPUT_ORDER = ['prompt', 'text', 'value', 'string', 'instruct'];
const VOICE_CONTROLS: Readonly<Record<string, { kind: 'id' | 'description'; rank: number }>> = {
  voiceid: { kind: 'id', rank: 120 },
  voice: { kind: 'id', rank: 110 },
  voicename: { kind: 'id', rank: 105 },
  voicepreset: { kind: 'id', rank: 100 },
  speakerid: { kind: 'id', rank: 115 },
  speaker: { kind: 'id', rank: 95 },
  speakername: { kind: 'id', rank: 90 },
  timbre: { kind: 'id', rank: 90 },
  instruct: { kind: 'description', rank: 80 },
  voicedescription: { kind: 'description', rank: 110 },
  voicedesc: { kind: 'description', rank: 105 },
  voiceprompt: { kind: 'description', rank: 100 },
  timbredescription: { kind: 'description', rank: 105 },
  timbredesc: { kind: 'description', rank: 100 },
  timbreprompt: { kind: 'description', rank: 95 },
};

function graphNode(graph: Record<string, unknown>, nodeId: string): ComfyGraphNode | undefined {
  const raw = graph[nodeId];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return raw as ComfyGraphNode;
}

function inputRecord(node: ComfyGraphNode | undefined): Record<string, unknown> | undefined {
  return node?.inputs && typeof node.inputs === 'object' && !Array.isArray(node.inputs)
    ? node.inputs as Record<string, unknown>
    : undefined;
}

function isLink(value: unknown): value is [string | number, number] {
  return Array.isArray(value) && value.length === 2 &&
    (typeof value[0] === 'string' || typeof value[0] === 'number') &&
    typeof value[1] === 'number';
}

function controlFor(inputName: string): { kind: 'id' | 'description'; rank: number } | undefined {
  const key = inputName.replace(/[\s_-]+/g, '').toLowerCase();
  return VOICE_CONTROLS[inputName.toLowerCase()] ?? VOICE_CONTROLS[key];
}

function directString(inputs: Record<string, unknown>): { input: string; value: string } | undefined {
  for (const name of STRING_INPUT_ORDER) {
    const value = inputs[name];
    if (typeof value === 'string') return { input: name, value };
  }
  const first = Object.entries(inputs).find(([, value]) => typeof value === 'string');
  return first ? { input: first[0], value: first[1] as string } : undefined;
}

function resolveStringSource(
  graph: Record<string, unknown>,
  nodeId: string,
  inputName: string,
  rawValue: unknown,
): StringSource | undefined {
  if (typeof rawValue === 'string') return { nodeId, input: inputName, value: rawValue };
  if (!isLink(rawValue)) return undefined;
  const seen = new Set<string>([nodeId]);
  const queue = [String(rawValue[0])];
  while (queue.length > 0) {
    const sourceId = queue.shift()!;
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const node = graphNode(graph, sourceId);
    const inputs = inputRecord(node);
    if (!inputs) continue;
    const direct = directString(inputs);
    if (direct) return { nodeId: sourceId, ...direct };
    for (const [name, value] of Object.entries(inputs)) {
      if (/(?:negative|neg)/i.test(name) || !isLink(value)) continue;
      queue.push(String(value[0]));
    }
  }
  return undefined;
}

/**
 * Return the workflow's strongest voice control, or undefined for graphs that
 * have no TTS voice input. The prompt binding is excluded because a graph may
 * reuse its speech-text node for both inputs; changing that node would replace
 * the dialogue instead of the voice.
 */
export function findComfyWorkflowVoiceControl(
  workflow: Record<string, unknown>,
  opts?: { promptNodeId?: string; promptInput?: string },
): ComfyWorkflowVoiceControl | undefined {
  let best: (ComfyWorkflowVoiceControl & { rank: number }) | undefined;
  for (const nodeId of Object.keys(workflow)) {
    const node = graphNode(workflow, nodeId);
    if (!node || typeof node.class_type !== 'string' || !VOICE_NODE.test(node.class_type)) continue;
    const inputs = inputRecord(node);
    if (!inputs) continue;
    for (const [inputName, rawValue] of Object.entries(inputs)) {
      const control = controlFor(inputName);
      if (!control) continue;
      const source = resolveStringSource(workflow, nodeId, inputName, rawValue);
      if (!source) continue;
      if (source.value === '{{PROMPT}}') continue;
      if (source.nodeId === opts?.promptNodeId && source.input === opts?.promptInput) continue;
      if (!best || control.rank > best.rank) {
        best = { ...source, kind: control.kind, rank: control.rank };
      }
    }
  }
  if (!best) return undefined;
  return { nodeId: best.nodeId, input: best.input, value: best.value, kind: best.kind };
}

export function setComfyWorkflowVoiceControl(
  workflow: Record<string, unknown>,
  control: Pick<ComfyWorkflowVoiceControl, 'nodeId' | 'input'>,
  voice: string,
): boolean {
  const inputs = inputRecord(graphNode(workflow, control.nodeId));
  if (!inputs || !(control.input in inputs)) return false;
  inputs[control.input] = voice;
  return true;
}
