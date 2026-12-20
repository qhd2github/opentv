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

/**
 * Server-side implementation seam. A future skill only needs to provide this
 * object (descriptor plus deterministic operations); settings, routing, UI and
 * artifact storage stay untouched.
 */
export interface ProductionBackend {
  readonly info: ProductionBackendInfo;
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
