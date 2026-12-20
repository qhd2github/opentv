import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export type AgentInvocation = {
  bin: string;
  args: string[];
  spawnOptions?: { windowsVerbatimArguments?: true; env?: NodeJS.ProcessEnv };
};

const processEnv = process.env;

/**
 * The installed DeepSeek Harness desktop app bundles its CLI under its
 * per-user program directory. It does not add that directory to PATH, so a
 * fresh OpenTV install must look for the official launcher itself.
 */
export function dshDesktopCliCandidates(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
): string[] {
  if (platform !== 'win32') return [];
  const suffix = path.join('DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd');
  return [...new Set([
    env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs', suffix) : '',
    env.ProgramFiles ? path.join(env.ProgramFiles, suffix) : '',
  ].filter(Boolean))];
}

const WINDOWS_BATCH_RE = /\.(?:cmd|bat)$/i;
const NODE_FLAG_RE = /^--?[a-zA-Z0-9][\w-]*(?:=[\w.,:@/+-]*)?$/;
const SHIM_SCRIPT_RE = /^%(?:~dp0|dp0%)\\?(.+)$/i;
const WINDOWS_ABS_PATH_RE = /^[a-zA-Z]:[\\/]/;

function batchTokens(line: string): { text: string; quoted: boolean }[] {
  return [...line.matchAll(/"([^"]*)"|([^\s"]+)/g)]
    .map((match) =>
      match[1] !== undefined
        ? { text: match[1], quoted: true }
        : { text: match[2].replace(/^@+/, ''), quoted: false },
    )
    .filter((token) => token.quoted || token.text);
}

const isNodeProgram = (value: string) => {
  const trimmed = value.trim();
  if (/^(?:%(?:~dp0|dp0%)\\?)?node(?:\.exe)?$/i.test(trimmed)) return true;
  if (/[%!"<>|]/.test(trimmed.replace(/^%(?:~dp0|dp0%)\\?/i, ''))) return false;
  return /(?:^|[\\/])node(?:\.exe)?$/i.test(trimmed);
};

function resolveShimPath(shim: string, token: { text: string; quoted: boolean }): string | null {
  if (!token.quoted) return null;
  const relative = token.text.match(SHIM_SCRIPT_RE)?.[1];
  if (relative) {
    if (/[%!"<>|]/.test(relative)) return null;
    return path.resolve(path.dirname(shim), ...relative.split(/[\\/]+/).filter(Boolean));
  }
  if (path.isAbsolute(token.text) || WINDOWS_ABS_PATH_RE.test(token.text)) {
    if (/[%!"<>|]/.test(token.text)) return null;
    return token.text;
  }
  return null;
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

// Electron exposes files inside app.asar through its patched fs, but OpenTV's
// plain Node process only sees the archive itself. The official DSH launcher
// points at a JS entry inside the archive, so verify the archive exists.
async function isFileOrAsarMember(file: string): Promise<boolean> {
  if (await isFile(file)) return true;
  const archive = /^(.*?\.asar)(?:[\\/]|$)/i.exec(file)?.[1];
  return archive ? isFile(archive) : false;
}

// The packaged Windows app is a GUI binary, so a script run by it has no
// console. Native CLIs it starts (codex.exe) then get a new visible console,
// shown by Windows Terminal. Prefer the console node.exe the shim would use.
async function windowsConsoleNode(): Promise<string | undefined> {
  if (process.platform !== 'win32') return undefined;
  for (const dir of (processEnv.PATH ?? '').split(path.delimiter)) {
    const candidate = dir.trim() && path.isAbsolute(dir.trim()) ? path.join(dir.trim(), 'node.exe') : '';
    if (candidate && await isFile(candidate)) return candidate;
  }
  return undefined;
}

type CmdShimTarget = { kind: 'node' | 'exe'; target: string; nodeArgs: string[]; nodeBin?: string };

async function resolveCmdShim(
  shim: string,
  source: string,
): Promise<CmdShimTarget | null> {
  const programs = [...source.matchAll(/SET\s+"?_prog=([^"\r\n]*)"?/gi)].map((m) => m[1]);
  const prefixIsNode = programs.length > 0 && programs.every(isNodeProgram);
  let found: CmdShimTarget | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (!line.includes('%*') || /^\s*@?\s*(?:rem\b|::|echo\b)/i.test(line)) continue;
    const segment = line.slice(line.lastIndexOf('&', line.lastIndexOf('%*')) + 1);
    const tokens = batchTokens(segment);
    const end = tokens.findIndex((token) => !token.quoted && token.text === '%*');
    if (end < 1) continue;
    const script = tokens[end - 1];
    const target = resolveShimPath(shim, script);
    if (!target || isNodeProgram(script.text)) continue;
    let index = end - 2;
    const nodeArgs: string[] = [];
    while (index >= 0 && !tokens[index].quoted && NODE_FLAG_RE.test(tokens[index].text)) {
      nodeArgs.unshift(tokens[index--].text);
    }
    if (index > 0) continue;
    const program = index === 0 ? tokens[0].text : undefined;
    let candidate: CmdShimTarget | null = null;
    if (program !== undefined && (isNodeProgram(program) || (/^%_prog%$/i.test(program) && prefixIsNode))) {
      const choices = isNodeProgram(program) ? [program] : programs;
      let nodeBin: string | undefined;
      for (const choice of choices) {
        const bundled = resolveShimPath(shim, { text: choice, quoted: true });
        if (bundled && (await isFile(bundled))) {
          nodeBin = bundled;
          break;
        }
      }
      candidate = { kind: 'node', target, nodeArgs, ...(nodeBin ? { nodeBin } : {}) };
    } else if (program === undefined && !nodeArgs.length && /\.(?:exe|com)$/i.test(target)) {
      candidate = { kind: 'exe', target, nodeArgs };
    } else if (program === undefined && !nodeArgs.length && /\.[cm]?js$/i.test(target)) {
      candidate = { kind: 'node', target, nodeArgs };
    }
    if (!candidate || !(await isFile(candidate.target))) continue;
    if (
      found &&
      (found.target !== candidate.target ||
        found.kind !== candidate.kind ||
        (found.nodeBin && candidate.nodeBin && found.nodeBin !== candidate.nodeBin))
    ) {
      return null;
    }
    if (!found?.nodeBin) found = candidate;
  }
  return found;
}

/**
 * Recognize the official DSH desktop launcher (`dsh.cmd`). It switches the
 * Electron executable into Node mode and runs the CLI entry inside app.asar.
 * cmd.exe cannot pass the large multiline prompts through safely, so resolve
 * the same official executable and script into a direct, argument-array spawn.
 */
async function resolveElectronCliShim(shim: string, source: string): Promise<AgentInvocation | null> {
  if (!/^\s*set\s+"ELECTRON_RUN_AS_NODE=1"\s*$/im.test(source)) return null;
  let found: AgentInvocation | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (!line.includes('%*') || /^\s*@?\s*(?:rem\b|::|echo\b)/i.test(line)) continue;
    const segment = line.slice(line.lastIndexOf('&', line.lastIndexOf('%*')) + 1);
    const tokens = batchTokens(segment);
    const end = tokens.findIndex((token) => !token.quoted && token.text === '%*');
    if (end < 1) continue;
    const scriptIndex = tokens.slice(0, end).findIndex((token) => token.quoted && /\.[cm]?js$/i.test(token.text));
    if (scriptIndex < 1) continue;
    const electronPath = resolveShimPath(shim, tokens[0]);
    const scriptPath = resolveShimPath(shim, tokens[scriptIndex]);
    if (!electronPath || !scriptPath || !/\.exe$/i.test(electronPath)) continue;
    if (!(await isFile(electronPath)) || !(await isFileOrAsarMember(scriptPath))) continue;
    const flags = tokens.slice(1, scriptIndex).map((token) => token.text);
    if (flags.some((flag) => !NODE_FLAG_RE.test(flag))) continue;
    const candidate: AgentInvocation = {
      bin: electronPath,
      args: [...flags, scriptPath],
      spawnOptions: { env: { ELECTRON_RUN_AS_NODE: '1' } },
    };
    if (found && JSON.stringify(found) !== JSON.stringify(candidate)) return null;
    found = candidate;
  }
  return found;
}

const CMD_META_RE = /([()\][%!^"`<>&|;, *?])/g;
const escapeCmdCommand = (value: string) => value.replace(CMD_META_RE, '^$1');
function escapeCmdArgument(value: string) {
  let arg = value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1');
  arg = `"${arg}"`.replace(CMD_META_RE, '^$1');
  return arg.replace(CMD_META_RE, '^$1');
}

export async function agentInvocation(
  bin: string,
  args: string[],
  options: { allowShell?: boolean } = {},
): Promise<AgentInvocation> {
  if (!WINDOWS_BATCH_RE.test(bin)) return { bin, args };
  // npm's own npx.cmd uses %NPX_CLI_JS%, unlike generated cmd-shim wrappers.
  const npmScript = path.join(path.dirname(bin), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  const node = path.join(path.dirname(bin), 'node.exe');
  const source = await readFile(bin, 'utf8');
  if (path.basename(bin).toLowerCase() === 'dsh.cmd') {
    const electron = await resolveElectronCliShim(bin, source);
    if (electron) return { ...electron, args: [...electron.args, ...args] };
  }
  const shim: CmdShimTarget | null = path.basename(bin).toLowerCase() === 'npx.cmd' && await isFile(npmScript)
    ? { kind: 'node', target: npmScript, nodeArgs: [], nodeBin: await isFile(node) ? node : undefined }
    : await resolveCmdShim(bin, source);
  if (shim?.kind === 'node') {
    const electron = !shim.nodeBin && (process.versions.electron || processEnv.ELECTRON_RUN_AS_NODE === '1');
    const nodeBin = shim.nodeBin ?? (electron ? await windowsConsoleNode() : undefined);
    return {
      bin: nodeBin ?? process.execPath, args: [...shim.nodeArgs, shim.target, ...args],
      ...(electron && !nodeBin ? { spawnOptions: { env: { ELECTRON_RUN_AS_NODE: '1' } } } : {}),
    };
  }
  if (shim?.kind === 'exe') return { bin: shim.target, args };
  if (options.allowShell) {
    const comspec = processEnv.ComSpec || processEnv.COMSPEC || 'cmd.exe';
    if ([bin, ...args].some((value) => /[\r\n\0%!^]/.test(value))) {
      throw new Error(`Unsupported CLI shim ${path.basename(bin)}; use the official executable`);
    }
    const line = [escapeCmdCommand(bin), ...args.map(escapeCmdArgument)].join(' ');
    return { bin: comspec, args: ['/d', '/s', '/c', `"${line}"`], spawnOptions: { windowsVerbatimArguments: true } };
  }
  throw new Error(`Unsupported CLI shim ${path.basename(bin)}; use the official executable`);
}
