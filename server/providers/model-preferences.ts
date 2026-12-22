import { DEFAULT_MODEL_BY_MODALITY, MODEL_DEFAULT_MODE_FIELDS } from '../../shared/model-defaults.ts';
import type { ModelModality, UserSettingsConfig } from '../../shared/types.ts';

type Defaults = NonNullable<UserSettingsConfig['defaultModels']>;
const modalities = Object.keys(DEFAULT_MODEL_BY_MODALITY) as ModelModality[];
const modeFields = Object.values(MODEL_DEFAULT_MODE_FIELDS);

type ModeField = typeof modeFields[number];

function configuredModeChoices(source?: Defaults): Partial<Record<ModeField, Record<string, string>>> {
  const result: Partial<Record<ModeField, Record<string, string>>> = {};
  for (const field of modeFields) {
    const entries = Object.entries((source?.[field] ?? {}) as Record<string, unknown>)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '');
    if (entries.length > 0) result[field] = Object.fromEntries(entries);
  }
  return result;
}

export function effectiveModelDefaults(saved?: Defaults, patch?: Defaults): Defaults {
  const result: Defaults = { ...DEFAULT_MODEL_BY_MODALITY };
  for (const key of modalities) result[key] = patch?.[key] ?? saved?.[key] ?? result[key];
  const savedModes = configuredModeChoices(saved);
  const patchModes = configuredModeChoices(patch);
  for (const field of modeFields) {
    const merged = {
      ...savedModes[field],
      ...patchModes[field],
    };
    if (Object.keys(merged).length > 0) result[field] = merged as never;
  }
  return result;
}

// Older settings writes materialized every fallback, even for unrelated changes.
// Never infer a billing preference from a legacy value identical to a preset.
export function configuredModelDefaults(saved?: Defaults, explicit?: Defaults): Defaults {
  const result: Defaults = {};
  for (const key of modalities) {
    const id = saved?.[key];
    if (id && (id !== DEFAULT_MODEL_BY_MODALITY[key] || explicit?.[key] === id)) result[key] = id;
  }
  for (const [field, value] of Object.entries(configuredModeChoices(saved))) {
    result[field as ModeField] = value as never;
  }
  return result;
}

// Current pickers send only the selected modality. Older clients echoed all four.
export function recordModelChoices(saved: Defaults | undefined, explicit: Defaults | undefined, patch: Defaults) {
  const choices = configuredModelDefaults(saved, explicit);
  const single = modalities.filter(key => patch[key] != null).length === 1;
  for (const key of modalities) {
    const id = patch[key];
    if (id && (single || id !== (saved?.[key] ?? DEFAULT_MODEL_BY_MODALITY[key]))) choices[key] = id;
  }
  for (const field of modeFields) {
    const incoming = patch[field] as Record<string, string> | undefined;
    if (!incoming) continue;
    const merged = { ...(choices[field] as Record<string, string> | undefined) };
    for (const [mode, id] of Object.entries(incoming)) {
      if (typeof id === 'string' && id.trim()) merged[mode] = id;
      else delete merged[mode];
    }
    if (Object.keys(merged).length > 0) choices[field] = merged as never;
    else delete choices[field];
  }
  return choices;
}

/** Remove every default-model slot that points at a model which is no longer available. */
export function clearDefaultModelReference(defaults: Defaults | undefined, modelId: string): Defaults | undefined {
  if (!defaults) return defaults;
  let changed = false;
  const result: Defaults = { ...defaults };
  for (const key of modalities) {
    if (result[key] === modelId) {
      delete result[key];
      changed = true;
    }
  }
  for (const field of modeFields) {
    const map = defaults[field] as Record<string, string> | undefined;
    if (!map) continue;
    const next = { ...map };
    for (const [mode, id] of Object.entries(next)) {
      if (id === modelId) {
        delete next[mode];
        changed = true;
      }
    }
    if (Object.keys(next).length > 0) result[field] = next as never;
    else delete result[field];
  }
  return changed ? result : defaults;
}
