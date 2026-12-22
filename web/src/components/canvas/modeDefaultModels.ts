import { defaultModelForMode } from '@shared/model-defaults';
import { normalizeAudioMode, normalizeImageMode, normalizeVideoMode } from '@shared/node-validation';
import type { CanvasNodeData, UserSettingsConfig } from '@shared/types';

/**
 * The mode-switch helper historically reads one default per modality. Give it
 * the per-generation default for the mode being switched to, without changing
 * its established interface.
 */
export function modeScopedLegacyDefaults(
  defaults: UserSettingsConfig['defaultModels'],
  modality: 'image' | 'video' | 'audio',
  modeId: string,
  audioTrackKind?: CanvasNodeData['audioTrackKind'],
): Partial<Record<'text' | 'image' | 'video' | 'audio', string>> {
  const mode = modality === 'image'
    ? normalizeImageMode(modeId)
    : modality === 'video'
      ? normalizeVideoMode(modeId)
      : normalizeAudioMode(modeId, audioTrackKind);
  return { ...defaults, [modality]: defaultModelForMode(defaults, modality, mode) };
}
