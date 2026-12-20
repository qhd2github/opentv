import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PRODUCTION_STAGES, type ProductionStage } from '../../shared/production.ts';
import { REPO_ROOT } from '../paths.ts';
import { runCommand } from '../child-processes.ts';
import {
  ProductionBackendError,
  type ProductionAgentPromptInput,
  type AdapterValidationInput,
  type AdapterValidationResult,
  type ProductionBackend,
} from './backend.ts';

export const SHUOHAO_BACKEND_ID = 'shuohao';
export const SHUOHAO_SOURCE_URL = 'https://github.com/eternityspring/shuohao-skills';
/** Code-reviewed upstream snapshot vendored under production-backends/shuohao. */
export const SHUOHAO_SOURCE_REVISION = 'd40251d278d60b0e88c812685fb005e835334125';
export const SHUOHAO_BACKEND_VERSION = 'd40251d';

const VALIDATION_STAGES: readonly ProductionStage[] = PRODUCTION_STAGES.filter((stage) => stage !== 'character-refs');
const SKILL_DIRS: Record<ProductionStage, string> = {
  outline: 'novel-outline',
  characters: 'novel-characters',
  art: 'novel-art',
  script: 'novel-script',
  staging: 'novel-staging',
  storyboard: 'novel-storyboard',
  'character-refs': 'character-refs',
};
const SCRIPT_FILES: Record<ProductionStage, string> = {
  outline: 'novel-outline.mjs',
  characters: 'novel-characters.mjs',
  art: 'novel-art.mjs',
  script: 'novel-script.mjs',
  staging: 'novel-staging.mjs',
  storyboard: 'novel-storyboard.mjs',
  'character-refs': 'character-refs.mjs',
};
const ARTIFACT_FILES: Record<Exclude<ProductionStage, 'character-refs'>, string> = {
  outline: 'outline.json',
  characters: 'cast.json',
  art: 'art.json',
  script: 'script.json',
  staging: 'staging.json',
  storyboard: 'storyboard.json',
};
const VALIDATION_TIMEOUT_MS = 60_000;
const VALIDATION_OUTPUT_LIMIT = 120_000;

function combineOutput(stdout: unknown, stderr: unknown): string {
  const output = [stdout, stderr]
    .map((part) => typeof part === 'string' ? part.trim() : '')
    .filter(Boolean)
    .join('\n');
  return output.length > VALIDATION_OUTPUT_LIMIT ? `${output.slice(0, VALIDATION_OUTPUT_LIMIT)}\n...[truncated]` : output;
}

function missingInput(stage: ProductionStage, input: string): ProductionBackendError {
  return new ProductionBackendError(
    'PRODUCTION_VALIDATION_INPUT_MISSING',
    `shuohao ${stage} validation requires the "${input}" upstream input.`,
    400,
  );
}

/**
 * Adapter for the pinned shuohao-skills bundle.
 *
 * Text authoring belongs to an Agent following the upstream SKILL.md files;
 * this adapter owns the deterministic validation boundary. Every validation
 * runs the reviewed upstream Node script in a fresh temp directory and never
 * accepts a claimed pass from the caller.
 */
export function createShuohaoBackend(options: { skillsRoot?: string } = {}): ProductionBackend {
  const skillsRoot = path.resolve(options.skillsRoot ?? path.join(REPO_ROOT, 'production-backends', 'shuohao', 'skills'));
  const missing = PRODUCTION_STAGES.filter((stage) =>
    !existsSync(path.join(skillsRoot, SKILL_DIRS[stage], 'SKILL.md')) ||
    !existsSync(path.join(skillsRoot, SKILL_DIRS[stage], 'scripts', SCRIPT_FILES[stage])));
  const available = missing.length === 0;
  const info = {
    id: SHUOHAO_BACKEND_ID,
    name: 'shuohao-skills',
    version: SHUOHAO_BACKEND_VERSION,
    sourceRevision: SHUOHAO_SOURCE_REVISION,
    vendor: 'eternityspring',
    sourceUrl: SHUOHAO_SOURCE_URL,
    license: 'Apache-2.0',
    summary: 'Pinned short-drama pre-production pipeline with six deterministic artifact validators.',
    available,
    ...(available ? {} : { availabilityReason: `Bundled skill files are missing for: ${missing.join(', ')}` }),
    capabilities: PRODUCTION_STAGES,
    validationStages: VALIDATION_STAGES,
  } as const;

  return {
    info,
    async buildAgentPrompt(input: ProductionAgentPromptInput): Promise<string> {
      if (!available) throw new ProductionBackendError('PRODUCTION_BACKEND_UNAVAILABLE', info.availabilityReason ?? 'shuohao is unavailable.', 409);
      const stages = input.stages.filter((stage) => stage !== 'character-refs');
      if (!stages.length) {
        throw new ProductionBackendError('PRODUCTION_STAGE_UNSUPPORTED', 'No shuohao text-stage skill was selected for this turn.');
      }
      const accepted = input.acceptedArtifacts.length
        ? [
            'Accepted upstream artifacts already exist in this project. Read the envelope file, then pass its JSON "data" field as the matching inputs entry when validating:',
            ...input.acceptedArtifacts.map((artifact) => `- ${artifact.stage}: ${artifact.path} (${artifact.artifactId})`),
          ].join('\n')
        : 'No accepted upstream artifacts exist yet. Produce the required prerequisites listed below first.';
      const rows = [
        `<production_backend id="shuohao" name="shuohao-skills" version="${SHUOHAO_BACKEND_VERSION}" revision="${SHUOHAO_SOURCE_REVISION}" required="true">`,
        'OpenTV selected the pinned shuohao-skills production backend for this turn. Actually use these staged skills; do not merely imitate a storyboard template.',
        'Before drafting, read the complete SKILL.md for every listed stage and the references/schema it tells you to load. Resolve every {baseDir} token to that stage\'s absolute skill directory. File tools may read these bundled paths; do not edit the bundled skill files.',
        'You may use the official Node scripts in the skill directories to seed, check, render, or export. The OpenTV tool opentv_production_validate_artifact is authoritative for recording a stage.',
        accepted,
        `Stages to execute in dependency order this turn: ${stages.join(' -> ')}.`,
        'Mandatory output protocol for each text stage except character-refs:',
        '1. Author the complete JSON artifact exactly in the upstream schema. Keep the artifact compact enough for one tool call (omit optional padding when necessary).',
        '2. Call opentv_production_validate_artifact with {"stage":"...","artifact":{...},"inputs":{...}}. Include every required/available upstream input artifact (for example storyboard needs inputs.script; include inputs.outline, inputs.cast and inputs.art when available). characters also requires sourceText with the original prose.',
        '3. If the result has ok:false or the tool reports an error, fix the artifact and call the validator again. Do not present a stage as validated or build its final canvas nodes until the tool returns ok:true with an artifactId.',
        '4. Only after ok:true, use the validated artifact as the source for OpenTV canvas nodes/tools. Preserve its shot order, durations, beat coverage and prompts. Do not skip validation or invent a different storyboard after validation.',
        '5. In the final response, tell the user the stage artifactId(s), backend/version, and validation result. These accepted artifacts are the provenance for this generation.',
        '</production_backend>',
      ];
      if (input.blueprint) {
        rows.push(
          '<production_blueprint mode="canvas-only">',
          'This is the one-prompt full pre-production workflow selected by the project production engine. Execute ALL six stages listed above in dependency order within this turn; do not ask the user to manually continue each stage.',
          'After every artifact has passed opentv_production_validate_artifact, build the complete pending canvas blueprint for the whole production: script/document nodes, character turnaround reference nodes, scene and prop reference nodes, one keyframe image node per storyboard cut with its validated frame prompt and reference wiring, video nodes per storyboard shot or segment with its validated video prompt, grouped dialogue TTS nodes, BGM and SFX nodes, and one final editor node wired from all video/audio nodes.',
          'Use the available model catalog and existing workspace tools to bind compatible models, aspect ratio, resolution, reference images and node parameters, but leave every generation node idle/pending for the user to inspect and edit. Add the blueprint alongside existing user nodes; do not delete user work.',
          'MANDATORY STOP BOUNDARY: DO NOT call run_node, opentv_run_node, run_workflow, opentv_run_workflow, any media generation API, or any other paid/consuming execution. This turn is canvas-only and OpenTV enforces that boundary. Do not generate images, audio or video; the user will review and execute from the canvas afterwards.',
          'In the final response report all artifactIds plus the number and kinds of pending canvas nodes you created.',
          '</production_blueprint>',
        );
      }
      for (const stage of stages) {
        const skillDir = path.join(skillsRoot, SKILL_DIRS[stage]);
        const instructions = await readFile(path.join(skillDir, 'SKILL.md'), 'utf8');
        rows.push(
          `<production_skill stage="${stage}" skillDir="${skillDir.replaceAll('\\', '/')}">\n${instructions}\n</production_skill>`,
        );
      }
      return rows.join('\n\n');
    },
    async validate(input: AdapterValidationInput): Promise<AdapterValidationResult> {
      const { stage, request } = input;
      if (!available) {
        throw new ProductionBackendError('PRODUCTION_BACKEND_UNAVAILABLE', info.availabilityReason ?? `Backend ${info.id} is unavailable.`, 409);
      }
      if (stage === 'character-refs') {
        throw new ProductionBackendError(
          'PRODUCTION_OPERATION_UNSUPPORTED',
          'shuohao character-refs is a multi-file image asset and has no single-artifact validator in this MVP.',
          400,
        );
      }
      const workDir = await mkdtemp(path.join(os.tmpdir(), 'opentv-shuohao-'));
      try {
        const artifactPath = path.join(workDir, ARTIFACT_FILES[stage]);
        await writeFile(artifactPath, JSON.stringify(request.artifact, null, 2), 'utf8');
        const inputs = request.inputs ?? {};
        const inputPath = async (needed: ProductionStage): Promise<string> => {
          const value = inputs[needed];
          if (value === undefined) throw missingInput(stage, needed);
          const file = path.join(workDir, ARTIFACT_FILES[needed as Exclude<ProductionStage, 'character-refs'>]);
          await writeFile(file, JSON.stringify(value, null, 2), 'utf8');
          return file;
        };
        const scriptPath = path.join(skillsRoot, SKILL_DIRS[stage], 'scripts', SCRIPT_FILES[stage]);
        const args = [scriptPath, 'validate', artifactPath];
        if (stage === 'characters') {
          if (typeof request.sourceText !== 'string' || request.sourceText.trim().length === 0) {
            throw missingInput(stage, 'sourceText');
          }
          const bookPath = path.join(workDir, 'book.txt');
          await writeFile(bookPath, request.sourceText, 'utf8');
          args.push(bookPath);
        }
        if (stage === 'art' && inputs.characters !== undefined) {
          args.push('--cast', await inputPath('characters'));
        }
        if (stage === 'script') {
          if (inputs.outline !== undefined) args.push('--outline', await inputPath('outline'));
          if (inputs.art !== undefined) args.push('--art', await inputPath('art'));
        }
        if (stage === 'staging') {
          args.push('--script', await inputPath('script'));
          if (inputs.art !== undefined) args.push('--art', await inputPath('art'));
        }
        if (stage === 'storyboard') {
          args.push('--script', await inputPath('script'));
          if (inputs.outline !== undefined) args.push('--outline', await inputPath('outline'));
          if (inputs.characters !== undefined) args.push('--cast', await inputPath('characters'));
          if (inputs.art !== undefined) args.push('--art', await inputPath('art'));
        }
        args.push('--no-log');
        try {
          const { stdout, stderr } = await runCommand(process.execPath, args, {
            cwd: workDir,
            timeout: VALIDATION_TIMEOUT_MS,
            maxBuffer: 8 * 1024 * 1024,
          });
          return { ok: true, exitCode: 0, output: combineOutput(stdout, stderr) };
        } catch (error) {
          const failure = error as { code?: unknown; stdout?: unknown; stderr?: unknown };
          if (typeof failure?.code === 'number') {
            return {
              ok: false,
              exitCode: failure.code,
              output: combineOutput(failure.stdout, failure.stderr) || `shuohao validator exited with code ${failure.code}.`,
            };
          }
          throw error;
        }
      } finally {
        try {
          await rm(workDir, { recursive: true, force: true });
        } catch (error) {
          console.warn('[OpenTV] Failed to remove shuohao validation workspace:', error instanceof Error ? error.message : error);
        }
      }
    },
  };
}
