import { isProductionStage, type ProductionBackendInfo, type ProductionStage } from '../../shared/production.ts';
import { ProductionBackendError, type ProductionBackend } from './backend.ts';
import { SHUOHAO_BACKEND_ID, createShuohaoBackend } from './shuohao.ts';

/** Defaults to the only implementation shipped in this first release. */
export const DEFAULT_PRODUCTION_BACKEND_ID = SHUOHAO_BACKEND_ID;

/**
 * In-memory backend registry. It is intentionally tiny: adapters are chosen
 * by stable stage identifiers, and future skills register here without
 * changing settings, API routes, or UI code.
 */
export class ProductionRegistry {
  private readonly backends = new Map<string, ProductionBackend>();

  register(backend: ProductionBackend): void {
    const info = backend.info;
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(info.id)) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_INVALID', `Invalid production backend id: ${info.id}`);
    }
    if (this.backends.has(info.id)) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_DUPLICATE', `Production backend already registered: ${info.id}`);
    }
    if (!info.capabilities.length || info.capabilities.some((stage) => !isProductionStage(stage))) {
      throw new ProductionBackendError('PRODUCTION_BACKEND_INVALID', `Backend ${info.id} must declare valid production stages.`);
    }
    for (const stage of info.validationStages) {
      if (!info.capabilities.includes(stage)) {
        throw new ProductionBackendError('PRODUCTION_BACKEND_INVALID', `Backend ${info.id} validates a stage outside its capabilities: ${stage}`);
      }
      if (!backend.validate) {
        throw new ProductionBackendError('PRODUCTION_BACKEND_INVALID', `Backend ${info.id} advertises validators without a validate method.`);
      }
    }
    this.backends.set(info.id, backend);
  }

  list(): ProductionBackendInfo[] {
    return [...this.backends.values()]
      .map((backend) => backend.info)
      .sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
  }

  get(id: string): ProductionBackend | undefined {
    return this.backends.get(id);
  }

  /** Used by tests and future routing hints: available backend ids for a stage. */
  forStage(stage: ProductionStage): ProductionBackendInfo[] {
    return this.list().filter((backend) => backend.available && backend.capabilities.includes(stage));
  }
}

export function createProductionRegistry(options: { shuohaoSkillsRoot?: string } = {}): ProductionRegistry {
  const registry = new ProductionRegistry();
  registry.register(createShuohaoBackend(options.shuohaoSkillsRoot ? { skillsRoot: options.shuohaoSkillsRoot } : {}));
  return registry;
}
