import { z } from 'zod';
import { PRODUCTION_STAGES } from '../../shared/production.ts';
import type { McpToolDefinition } from '../mcp/tools.ts';

/**
 * Shared by embedded Studio Agents and external MCP clients. The effective
 * backend is always resolved server-side from the project settings; the model
 * cannot choose or spoof a backend in this call.
 */
export function createProductionMcpTools(): McpToolDefinition[] {
  return [
    {
      name: 'opentv_production_validate_artifact',
      title: 'Validate and accept a pre-production artifact',
      description:
        'Validate a structured pre-production artifact with the project\'s currently selected production backend, then persist its provenance. Use the skill instructions already mounted for this turn. Returns ok:true with artifactId only when the real backend validator passes; on ok:false, read output and fix the JSON before calling again. This does not generate media or edit the canvas.',
      inputShape: {
        projectId: z.string().optional(),
        stage: z.enum(PRODUCTION_STAGES),
        artifact: z.record(z.string(), z.unknown()),
        inputs: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
        sourceText: z.string().optional(),
      },
      readOnlyHint: false,
      handler: async (args, deps) => {
        if (!deps.production) throw new Error('Production backend service is unavailable.');
        const projectId = typeof args.projectId === 'string' ? args.projectId : undefined;
        if (!projectId) throw new Error('Select a project before validating a production artifact.');
        const stage = args.stage as (typeof PRODUCTION_STAGES)[number];
        const result = await deps.production.validateArtifact(projectId, stage, {
          artifact: args.artifact,
          ...(args.inputs ? { inputs: args.inputs } : {}),
          ...(args.sourceText ? { sourceText: args.sourceText } : {}),
        });
        return { ...result };
      },
    },
  ];
}
