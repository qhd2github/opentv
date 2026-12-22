import type { ModelModality, UserSettingsConfig } from './types.ts';

export const DEFAULT_MODEL_BY_MODALITY: Record<ModelModality, string> = {
  text: 'deepseek-ai/deepseek-v4.1-flash',
  image: 'google/nano-banana-3/text-to-image',
  video: 'minimax/h3-developer/image-to-video',
  audio: 'google/gemini-2.5-flash-tts',
};

/** User-selectable generation types, grouped by the modality they create. */
export const MODEL_DEFAULT_MODES = {
  image: ['text-to-image', 'image-to-image', 'upscale'],
  video: [
    'text-to-video', 'image-to-video', 'first-last-frame', 'reference-to-video',
    'video-extend', 'video-to-video', 'lipsync', 'upscale',
  ],
  audio: ['text-to-speech', 'text-to-music', 'text-to-sfx'],
} as const;

export type ModelDefaultModality = keyof typeof MODEL_DEFAULT_MODES;
export type ModelDefaultMode = typeof MODEL_DEFAULT_MODES[ModelDefaultModality][number];

export const MODEL_DEFAULT_MODE_FIELDS = {
  image: 'imageModes',
  video: 'videoModes',
  audio: 'audioModes',
} as const;

/**
 * Resolve the explicit default for a generation type, falling back to the
 * modality-level preference saved by older clients.
 */
export function defaultModelForMode(
  defaults: UserSettingsConfig['defaultModels'],
  modality: ModelDefaultModality,
  mode: string,
): string | undefined {
  const modeMap = defaults?.[MODEL_DEFAULT_MODE_FIELDS[modality]] as Record<string, string> | undefined;
  const scoped = modeMap?.[mode]?.trim();
  if (scoped) return scoped;
  return defaults?.[modality]?.trim() || undefined;
}
