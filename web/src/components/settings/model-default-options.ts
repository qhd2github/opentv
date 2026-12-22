import {
  canonicalizeAudioRequest,
  canonicalizeImageMode,
  canonicalizeVideoMode,
  modelMatchesMediaMode,
} from '@shared/model-capabilities';
import { MODEL_DEFAULT_MODES, type ModelDefaultMode } from '@shared/model-defaults';
import type { ModelDescriptor } from '@shared/types';

/** Generation types a model can actually run, in the settings display order. */
export function modelGenerationModes(model: ModelDescriptor): ModelDefaultMode[] {
  if (model.modality === 'text') return [];
  const modality = model.modality;
  if (modality !== 'image' && modality !== 'video' && modality !== 'audio') return [];
  const candidates = MODEL_DEFAULT_MODES[modality] as readonly string[];
  const explicit = new Set<string>();
  for (const raw of model.supportedModes ?? []) {
    const canonical = modality === 'image'
      ? canonicalizeImageMode(raw)
      : modality === 'video'
        ? canonicalizeVideoMode(raw)
        : canonicalizeAudioRequest(raw);
    if (canonical) explicit.add(canonical);
  }
  return candidates.filter((mode) =>
    explicit.has(mode) || modelMatchesMediaMode(model, modality, mode),
  ) as ModelDefaultMode[];
}
