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
