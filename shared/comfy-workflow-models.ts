/** Model IDs for selectable pipelines discovered from remote ComfyUI workflows. */
export const COMFY_WORKFLOW_MODEL_PREFIX = 'comfy-workflow:';

export function isComfyWorkflowModelId(modelId?: string | null): boolean {
  return typeof modelId === 'string' && modelId.trim().startsWith(COMFY_WORKFLOW_MODEL_PREFIX);
}
