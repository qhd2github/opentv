// Standard option labels used by ComfyUI's ResolutionSelector and the
// MiniMax-H3 picker node. The workflow keeps these labels as its widget values,
// so a requested ratio has to be mapped back to the workflow's own vocabulary.
const COMFY_ASPECT_RATIO_OPTIONS: Readonly<Record<string, string>> = {
  '1:1': '1:1 (Square)',
  '2:3': '2:3 (Portrait Photo)',
  '3:2': '3:2 (Photo)',
  '4:3': '4:3 (Standard)',
  '3:4': '3:4 (Portrait Standard)',
  '16:9': '16:9 (Widescreen)',
  '9:16': '9:16 (Portrait Widescreen)',
  '21:9': '21:9 (Ultrawide)',
};

function aspectRatioKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^\s*(\d{1,2}):(\d{1,2})(?=\s|\(|$)/.exec(value);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? `${width}:${height}` : undefined;
}

function requestedWorkflowAspectRatio(current: unknown, requested?: string): string | undefined {
  if (typeof current !== 'string') return undefined;
  const currentRatio = aspectRatioKey(current);
  if (!currentRatio) return undefined;
  const asked = requested?.trim();
  if (!asked || asked === 'auto') return undefined;
  if (current.trim() === asked) return asked;
  if (current.includes('(')) return COMFY_ASPECT_RATIO_OPTIONS[asked];
  return current.trim() === currentRatio ? asked : undefined;
}

function targetWorkflowMegapixels(aspectRatio: string | undefined, resolution: string | undefined): number | undefined {
  if (!aspectRatio || !resolution) return undefined;
  const normalizedResolution = resolution.trim().toLowerCase();
  const shortEdge = normalizedResolution === '480p'
    ? 480
    : normalizedResolution === '1080p'
      ? 1080
      : normalizedResolution === '720p'
        ? 720
        : undefined;
  if (!shortEdge) return undefined;
  const match = /^(\d+):(\d+)$/.exec(aspectRatio);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!(width > 0 && height > 0)) return undefined;
  const pixels = shortEdge * shortEdge * Math.max(width, height) / Math.min(width, height);
  return Math.round(pixels / 100) / 10_000;
}

export function applyWorkflowSizeControls(
  workflow: Record<string, unknown>,
  opts: { aspectRatio?: string; resolution?: string },
): Record<string, unknown> {
  for (const rawNode of Object.values(workflow)) {
    const node = rawNode as { inputs?: Record<string, unknown> } | null;
    if (!node?.inputs || typeof node.inputs !== 'object') continue;
    const currentAspect = node.inputs.aspect_ratio;
    if (typeof currentAspect !== 'string') continue;
    const nextAspect = requestedWorkflowAspectRatio(currentAspect, opts.aspectRatio);
    if (nextAspect) node.inputs.aspect_ratio = nextAspect;
    if (typeof node.inputs.megapixels !== 'number') continue;
    const megapixels = targetWorkflowMegapixels(
      aspectRatioKey(node.inputs.aspect_ratio),
      opts.resolution,
    );
    if (megapixels !== undefined) node.inputs.megapixels = megapixels;
  }
  return workflow;
}
