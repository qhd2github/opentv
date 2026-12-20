import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { agentInvocation, dshDesktopCliCandidates } from '../server/agents/invocation.ts';

test('finds the installed DSH desktop CLI without PATH or a user shim', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\new-user\\AppData\\Local' };
  assert.deepEqual(
    dshDesktopCliCandidates(env, 'win32'),
    [path.join(env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')],
  );
  assert.deepEqual(dshDesktopCliCandidates(env, 'linux'), []);
});

test('runs the official DSH Electron-hosted CLI directly without cmd.exe argument loss', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'opentv-dsh-native-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const runtimeBin = path.join(dir, 'resources', 'runtime', 'cli', 'bin');
  await mkdir(runtimeBin, { recursive: true });
  await writeFile(path.join(dir, 'DeepSeek Harness.exe'), 'fixture executable');
  await writeFile(path.join(dir, 'resources', 'app.asar'), 'fixture asar archive');
  const shim = path.join(runtimeBin, 'dsh.cmd');
  await writeFile(shim, [
    '@echo off',
    'setlocal DisableDelayedExpansion',
    'set "ELECTRON_RUN_AS_NODE=1"',
    '"%~dp0..\\..\\..\\..\\DeepSeek Harness.exe" --expose-internals "%~dp0..\\..\\..\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh-desktop-host\\lib\\cli.js" %*',
    'exit /b %errorlevel%',
    '',
  ].join('\r\n'));
  const args = ['--profile', 'headless', '--patch', 'C:\\Temp\\with space\\opentv.patch.yml', '--json', '第一行\n第二行 "quoted" & %PATH%'];
  const invocation = await agentInvocation(shim, args);
  assert.equal(invocation.bin, path.join(dir, 'DeepSeek Harness.exe'));
  assert.deepEqual(invocation.args, [
    '--expose-internals',
    path.join(dir, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'),
    ...args,
  ]);
  assert.deepEqual(invocation.spawnOptions, { env: { ELECTRON_RUN_AS_NODE: '1' } });
});

test('keeps rejecting arbitrary batch shims', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'opentv-dsh-unsafe-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const shim = path.join(dir, 'dsh.cmd');
  await writeFile(shim, '@echo off\r\necho arbitrary wrapper %*\r\n');
  await assert.rejects(agentInvocation(shim, ['hello']), /Unsupported CLI shim dsh\.cmd/);
});
