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

export interface ProductionRunRecord extends ProductionValidationResult {
  schemaVersion: 1;
  createdAt: string;
}

export type ProductionReviewDecision = 'approved' | 'changes_requested';

export interface ProductionStageReview {
  artifactId: string;
  decision: ProductionReviewDecision;
  note?: string;
  decidedAt: string;
}

/** Latest accepted artifact for a stage plus the human review attached to that exact version. */
export interface ProductionArtifactReview {
  id: string;
  stage: ProductionStage;
  createdAt: string;
  backendId: string;
  backendVersion: string;
  sourceRevision?: string;
  artifactHash: string;
  data: unknown;
  output: string;
  review: ProductionStageReview | null;
}

export interface ProductionReviewOverview {
  projectId: string;
  artifacts: ProductionArtifactReview[];
  updatedAt: string | null;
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

/** Narrow intent routing: only explicit names of production stages opt a turn into a backend. */
export function productionStagesFromRequest(messageText: string): ProductionStage[] {
  const explicit = new Set<ProductionStage>();
  for (const match of messageText.matchAll(/(?:^|\s)\/(novel-(?:outline|characters|art|script|staging|storyboard))(?=$|\s|[,.;:!?])/gi)) {
    const stage = EXPLICIT_PRODUCTION_COMMANDS[match[1]!.toLowerCase()];
    if (stage) explicit.add(stage);
  }
  if (explicit.size) return PRODUCTION_STAGES.filter((stage) => explicit.has(stage));
  // Status questions must not mount a playbook or trigger provider calls.
  // Polite requests ending in "吗？" are still requests, so only interrogate
  // concrete provenance/status wording rather than every question mark.
  if (/(?:检查|是否|有没有|哪里|为什么|怎么|有用到|用到了|用了(?:新|所选|这个)?\s*skill|实际(?:调用|使用)|\b(?:did|does|has|was).{0,24}\b(?:use|used|skill)\b|\bused\s+(?:a|the)\s+skill\b)/iu.test(messageText)) return [];
  return PRODUCTION_REQUEST_PATTERNS
    .filter(([, pattern]) => pattern.test(messageText))
    .map(([stage]) => stage);
}
