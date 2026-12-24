/**
 * Stable contracts for OpenTV's pre-production backends.
 *
 * A backend is an interchangeable implementation of one or more production
 * stages. Keep vendor-specific JSON/HTML at the adapter boundary; projects
 * depend on these stage identifiers and the versioned artifact envelope.
 */
export const PRODUCTION_STAGES = [
  'outline',
  'characters',
  'art',
  'script',
  'staging',
  'storyboard',
  'character-refs',
] as const;

export type ProductionStage = (typeof PRODUCTION_STAGES)[number];

/** The six text stages of the shuohao staged review workflow, in execution order. */
export const PRODUCTION_STEP_STAGES = [
  'outline',
  'characters',
  'art',
  'script',
  'staging',
  'storyboard',
] as const;

export type ProductionStepStage = (typeof PRODUCTION_STEP_STAGES)[number];
export type ProductionStepAction = 'start' | 'stage' | 'revise';

export interface ProductionStepRequest {
  action: ProductionStepAction;
  stage?: ProductionStage;
}

export interface ProductionStepApproval {
  artifactId: string;
  approvedAt: string;
}

export interface ProductionStepRunRecord {
  schemaVersion: 1;
  id: string;
  projectId: string;
  sessionId: string;
  currentStage: ProductionStepStage | null;
  approvals: Partial<Record<ProductionStepStage, ProductionStepApproval>>;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionStepRunStageView {
  stage: ProductionStepStage;
  accepted: boolean;
  artifactId?: string;
  acceptedAt?: string;
  approved: boolean;
  approvedAt?: string;
}

export interface ProductionStepRunView {
  id: string;
  projectId: string;
  sessionId: string;
  status: 'running' | 'review' | 'complete';
  currentStage: ProductionStepStage | null;
  stages: ProductionStepRunStageView[];
  startedAt: string;
  updatedAt: string;
}

export function isProductionStage(value: unknown): value is ProductionStage {
  return typeof value === 'string' && (PRODUCTION_STAGES as readonly string[]).includes(value);
}

export interface ProductionBackendInfo {
  id: string;
  name: string;
  /** Human-readable release identifier, e.g. a pinned upstream commit. */
  version: string;
  /** Full immutable upstream revision where available. */
  sourceRevision?: string;
  vendor: string;
  sourceUrl?: string;
  license: string;
  summary: string;
  available: boolean;
  availabilityReason?: string;
  /** Stages this backend can guide an Agent through. */
  capabilities: readonly ProductionStage[];
  /** Stages this backend can deterministically validate and normalize. */
  validationStages: readonly ProductionStage[];
}

/** A complete selection document. `null` means inherit the next scope. */
export interface ProductionSelection {
  defaultBackend: string | null;
  stages: Partial<Record<ProductionStage, string | null>>;
}

export interface ProductionSettingsRecord extends ProductionSelection {
  updatedAt: string | null;
}

export type ProductionEffectiveSource =
  | 'project-stage'
  | 'project-default'
  | 'global-stage'
  | 'global-default'
  | 'builtin-default'
  | 'unassigned';

export interface ProductionEffectiveStage {
  stage: ProductionStage;
  backendId: string | null;
  backendName: string | null;
  backendVersion: string | null;
  source: ProductionEffectiveSource;
  available: boolean;
}

export interface ProductionOverview {
  backends: ProductionBackendInfo[];
  stages: readonly ProductionStage[];
  global: ProductionSettingsRecord;
  projectId: string | null;
  project: ProductionSettingsRecord | null;
  effective: ProductionEffectiveStage[];
}

export interface ProductionValidationRequest {
  /** Vendor artifact as JSON. It is validated before it becomes an accepted artifact. */
  artifact: unknown;
  /** Optional upstream stage artifacts, keyed by the stage that produced them. */
  inputs?: Partial<Record<ProductionStage, unknown>>;
  /** Original prose for validators that require it (novel-characters). */
  sourceText?: string;
}

export interface ProductionValidationResult {
  runId: string;
  stage: ProductionStage;
  backendId: string;
  backendVersion: string;
  ok: boolean;
  exitCode: number | null;
  output: string;
  validatedAt: string;
  artifactId?: string;
  artifactHash?: string;
}

/**
 * Versioned envelope persisted after a backend accepts an artifact. `data`
 * remains the vendor payload in this MVP, while the surrounding fields make
 * it addressable and attributable independent of the producing backend.
 */
export interface ProductionArtifactRecord {
  schemaVersion: 1;
  id: string;
  projectId: string;
  stage: ProductionStage;
  createdAt: string;
  backend: {
    id: string;
    version: string;
    revision?: string;
  };
  artifactHash: string;
  data: unknown;
  validation: {
    passed: true;
    exitCode: 0;
    output: string;
    validatedAt: string;
  };
}

export interface ProductionProgressStage {
  stage: ProductionStage;
  accepted: boolean;
  artifactId?: string;
  acceptedAt?: string;
}

export interface ProductionCanvasProgress {
  total: number;
  pending: number;
  running: number;
  completed: number;
  failed: number;
}

export interface ProductionProgressOverview {
  projectId: string;
  usesShuohao: boolean;
  stages: ProductionProgressStage[];
  canvas: ProductionCanvasProgress;
  updatedAt: string;
  /** Active or latest forced stage-by-stage review run for this project. */
  stageRun?: ProductionStepRunView | null;
}

export interface ProductionRunRecord extends ProductionValidationResult {
  schemaVersion: 1;
  createdAt: string;
}

/**
 * Minimal prerequisite graph for a text stage. Optional art/character context
 * is not a hard dependency for validating a screenplay or storyboard.
 */
export const PRODUCTION_STAGE_PREREQUISITES: Record<ProductionStage, readonly ProductionStage[]> = {
  outline: [],
  characters: ['outline'],
  art: ['outline'],
  script: ['outline'],
  staging: ['script'],
  storyboard: ['script'],
  'character-refs': [],
};

const PRODUCTION_STAGE_MARKERS: ReadonlyArray<readonly [ProductionStage, string]> = [
  ['outline', '大纲|故事梗概|分集梗概|分集大纲|(?:adaptation )?outline'],
  ['characters', '角色设定|人物设定|角色小传|人物小传|角色画像|人物画像|角色表|人物表|character (?:bible|profile|profiles|roster)'],
  ['art', '美术设定|美术设计|美术圣经|场景设定|道具设定|场景概念|道具概念|art bible|(?:scene|prop) design'],
  ['script', '剧本|台词本|台本|screenplay|script'],
  ['staging', '开场站位|站位表|开场走位|场面调度|staging|blocking plan'],
  ['storyboard', '分镜|镜头脚本|镜头表|storyboard|shot list'],
];
const PRODUCTION_REQUEST_PATTERNS: ReadonlyArray<readonly [ProductionStage, RegExp]> = PRODUCTION_STAGE_MARKERS.map(
  ([stage, markers]) => [stage, new RegExp(
    `(?:(?:改编|写成|改成|转为|编写|写|编|做|出|生成|设计|整理|拆解|拆成|重写|重做|重新|规划|策划|打磨|帮我|给我|请)[^\\n]{0,16}(?:${markers}))`
    + `|(?:(?:${markers})[^\\n]{0,12}(?:写|生成|整理|拆解|规划|设计|做|出))`
    + `|(?:(?:write|draft|create|generate|make|produce|plan|design|break down|adapt|rewrite)[^\\n]{0,30}\\b(?:${markers})\\b)`,
    'i',
  )],
);
const EXPLICIT_PRODUCTION_COMMANDS: Readonly<Record<string, ProductionStage>> = {
  'novel-outline': 'outline',
  'novel-characters': 'characters',
  'novel-art': 'art',
  'novel-script': 'script',
  'novel-staging': 'staging',
  'novel-storyboard': 'storyboard',
};

/** Explicit backend mention always selects the complete shuohao blueprint flow. */
export function isProductionBlueprintRequest(messageText: string): boolean {
  return /\bshuohao\b|烁皓/i.test(messageText);
}

export function isProductionStatusQuestion(messageText: string): boolean {
  return /(?:检查|是否|有没有|哪里|为什么|怎么|有用到|用到了|用了(?:新|所选|这个)?\s*skill|实际(?:调用|使用)|\b(?:did|does|has|was).{0,24}\b(?:use|used|skill)\b|\bused\s+(?:a|the)\s+skill\b)/iu.test(messageText);
}

export function hasExplicitProductionCommand(messageText: string): boolean {
  return /(?:^|\s)\/novel-(?:outline|characters|art|script|staging|storyboard)(?=$|\s|[,.;:!?])/i.test(messageText);
}

/**
 * A request to execute media work, or to correct a production method that was
 * already chosen, is not a request for a new canvas-only shuohao blueprint.
 * Keep these out of the broad creative-intent path so an explicit generation
 * request never has its session mode silently overridden.
 */
export function isProductionExecutionRequest(messageText: string): boolean {
  if (/全能模式|全自动模式|自动模式|\b(?:auto|full)\s+mode\b/iu.test(messageText)) return true;
  if (/(?:不要|不用|不做|别|别再|不再|取消|去掉|删掉)[^\n]{0,12}(?:关键帧|首尾帧|拆分(?:成)?|拆成|每镜|逐镜)/u.test(messageText)) return true;
  const media = '(?:视频|成片|片段|图片|首帧|尾帧|首尾帧|关键帧|音频|配音|配乐|音乐)(?!提示词|脚本|方案|分镜|镜头|大纲|剧情|文案)';
  if (new RegExp(`(?:直接|立即|马上|先|只|开始)[^\\n]{0,12}(?:出|生成|做|跑|来)[^\\n]{0,10}${media}|(?:直接|立即|马上)[^\\n]{0,4}(?:出片|成片)`, 'u').test(messageText)) return true;
  return new RegExp(`(?:出|生成|跑|重跑|重出|补出|补生成|重新生成|重新出|重新制作|重做)[^\\n]{0,20}${media}`, 'u').test(messageText);
}

/** Broad creative intent used only when the configured backend already covers every text stage. */
export function isProductionCreativeRequest(messageText: string): boolean {
  if (isProductionStatusQuestion(messageText) || isProductionExecutionRequest(messageText)) return false;
  return /(?:(?:改编|改成|写成|做成|做|转为|重写|重做|重新|生成|制作|搭建|创建|设计|规划|拆解|写|拍成|来)[^\n]{0,24}(?:短剧|短片|动漫|动画|漫剧|故事|剧本|大纲|分镜|角色|美术|场景|道具|站位|成片|视频|画布|项目|节点))|(?:(?:make|create|generate|build|produce|adapt|rewrite|turn)\b[^\n]{0,40}\b(?:short drama|anime|animation|comic|story|script|screenplay|storyboard|outline|film|video|canvas|project|nodes?)\b)/iu.test(messageText);
}

/** Narrow intent routing: explicit stage names opt a turn into one or more specific stages. */
export function productionStagesFromRequest(messageText: string): ProductionStage[] {
  const explicit = new Set<ProductionStage>();
  for (const match of messageText.matchAll(/(?:^|\s)\/(novel-(?:outline|characters|art|script|staging|storyboard))(?=$|\s|[,.;:!?])/gi)) {
    const stage = EXPLICIT_PRODUCTION_COMMANDS[match[1]!.toLowerCase()];
    if (stage) explicit.add(stage);
  }
  if (explicit.size) return PRODUCTION_STAGES.filter((stage) => explicit.has(stage));
  // Polite requests ending in "吗？" are still requests; only status wording
  // suppresses automatic mounting.
  if (isProductionStatusQuestion(messageText)) return [];
  if (isProductionExecutionRequest(messageText)) return [];
  if (isProductionBlueprintRequest(messageText)) {
    return PRODUCTION_STAGES.filter((stage) => stage !== 'character-refs');
  }
  return PRODUCTION_REQUEST_PATTERNS
    .filter(([, pattern]) => pattern.test(messageText))
    .map(([stage]) => stage);
}
