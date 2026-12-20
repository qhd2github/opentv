import type {
  ProductionBackendInfo,
  ProductionStage,
  ProductionValidationRequest,
} from '../../shared/production.ts';

export interface AdapterValidationResult {
  ok: boolean;
  exitCode: number | null;
  output: string;
}

export interface AdapterValidationInput {
  stage: ProductionStage;
  request: ProductionValidationRequest;
}

export interface ProductionAgentPromptInput {
  stages: readonly ProductionStage[];
  /** One-prompt flow: validate everything, then build a complete pending canvas blueprint. */
  blueprint?: boolean;
  /** Latest accepted artifacts available as upstream inputs, as project-relative or absolute paths. */
  acceptedArtifacts: ReadonlyArray<{ stage: ProductionStage; artifactId: string; path: string }>;
}

/**
 * Server-side implementation seam. A future skill only needs to provide this
 * object (descriptor plus deterministic operations); settings, routing, UI and
 * artifact storage stay untouched.
 */
export interface ProductionBackend {
  readonly info: ProductionBackendInfo;
  /**
   * Build the authoritative instructions that OpenTV mounts for a stage turn.
   * The adapter must point at its real skill files and explain its validation
   * protocol; it may rely on the shared opentv_production_validate_artifact tool.
   */
  buildAgentPrompt?(input: ProductionAgentPromptInput): Promise<string>;
  validate?(input: AdapterValidationInput): Promise<AdapterValidationResult>;
}

export class ProductionBackendError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'ProductionBackendError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
