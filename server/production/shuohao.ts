import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PRODUCTION_STAGES, type ProductionStage } from '../../shared/production.ts';
import { REPO_ROOT } from '../paths.ts';
import { runCommand } from '../child-processes.ts';
import {
  ProductionBackendError,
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
