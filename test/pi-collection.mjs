import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { findPackageJSON } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { SessionManager } from '@earendil-works/pi-coding-agent';
import { sandbox } from './sandbox.mjs';

const testDir = dirname(fileURLToPath(import.meta.url));
export const repoRoot = dirname(testDir);

const piHostDir = dirname(dirname(fileURLToPath(import.meta.resolve('@earendil-works/pi-coding-agent'))));
const piCli = join(piHostDir, 'dist/bundle/cli.js');
export const deleteEntry = join(repoRoot, 'packages/pi-delete/src/index.ts');
export const displayEntry = join(repoRoot, 'packages/pi-minimal-display/src/index.ts');
export const compactionEntry = join(repoRoot, 'packages/pi-compaction/src/index.ts');
export const compactionFixtures = join(repoRoot, 'packages/pi-compaction/test/fixtures');
const driver = join(testDir, 'pty-drive.py');

// Pi clones through git, which honours the developer's global proxy settings. The served
// repository is on loopback, so both the proxy and its git config override are cleared.
const loopbackGitEnv = {
  NO_PROXY: '127.0.0.1,localhost',
  no_proxy: '127.0.0.1,localhost',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'http.proxy',
  GIT_CONFIG_VALUE_0: '',
};

export function workspace(prefix) {
  return sandbox(prefix, join(repoRoot, 'work'));
}

/** A disposable Pi profile. Nothing here reads or writes the real ~/.pi directory. */
export function profile(prefix, settings = {}) {
  const dir = workspace(prefix);
  // Startup help stays on: the scripts wait for the `[Extensions]` block, which is the
  // first output that proves Pi finished loading its entries.
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({ theme: 'dark', showCacheMissNotices: false, ...settings }),
  );
  return dir;
}

export function activated(agent) {
  const resultFile = join(agent, 'loaded.json');
  const result = drivePi(
    ['-e', join(testDir, 'fixtures/loaded-probe.ts'),
     '--offline', '--no-session', '--no-context-files', '--no-skills', '--no-prompt-templates'],
    [{ expect: '[Extensions]', send: '/loaded-probe\r' }],
    { PI_CODING_AGENT_DIR: agent, PI_LOADED_PROBE_RESULT: resultFile },
    45,
  );
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stderr}\n${result.stdout.slice(-3000)}`);
  const report = JSON.parse(readFileSync(resultFile, 'utf8'));
  assert.equal(report.hasUI, true);
  return { delete: report.delete, display: report.display, compaction: report.compaction };
}

/**
 * A synthetic session tree: one root, two children, one grandchild. realpath matters —
 * a session whose recorded cwd differs from Pi's resolved cwd triggers the fork prompt.
 */
const readSessionId = (file) => JSON.parse(readFileSync(file, 'utf8').split('\n')[0]).id;

export function sessionTree(root, agentDir) {
  mkdirSync(root, { recursive: true });
  const base = realpathSync(root);
  const proj = join(base, 'proj');
  // Pi's All scope searches sibling project directories only with the default session layout.
  const sessionDir = (cwd) => agentDir
    ? join(agentDir, 'sessions', `--${cwd.replace(/^[/\\]/, '').replace(/[/\\:]/g, '-')}--`)
    : join(base, 'sessions');
  const sessions = sessionDir(proj);
  for (const dir of [proj, sessions]) mkdirSync(dir, { recursive: true });
  const usage = {
    input: 1, output: 1, cacheRead: 0, cacheWrite: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
  const make = (parentSession, text, dir, { cwd = proj, timestamp = Date.now() } = {}) => {
    const session = SessionManager.create(cwd, dir ?? sessionDir(cwd), parentSession ? { parentSession } : undefined);
    session.appendMessage({ role: 'user', content: text, timestamp });
    session.appendMessage({
      role: 'assistant', content: [{ type: 'text', text: 'ok' }], timestamp,
      provider: 'fixture', model: 'fixture', usage, stopReason: 'stop',
    });
    return session.getSessionFile();
  };
  const main = make(undefined, 'coexistence root session');
  const childA = make(main, 'synthetic child A');
  const childB = make(main, 'synthetic child B');
  const grandchild = make(childA, 'synthetic grandchild');
  // Subagent transcripts as pi-subagents writes them: in `<parent>/tasks/`, outside Pi's
  // listing, with the parent's session ID (not its path) in the header.
  const taskOf = (parent, text) =>
    make(readSessionId(parent), text, join(parent.slice(0, -'.jsonl'.length), 'tasks'));
  const mainTask = taskOf(main, 'hidden subagent of root');
  const childATask = taskOf(childA, 'hidden subagent of child A');
  return { proj, sessions, main, childA, childB, grandchild, mainTask, childATask, make, taskOf };
}

/** Run the real CLI under the PTY driver with the given expect/send script. */
export function drivePi(args, script, env = {}, timeoutSeconds = 60, cwd = repoRoot) {
  return driveHost(piCli, args, script, env, timeoutSeconds, cwd);
}

/**
 * The same driver against another host's CLI, for a package that certifies its own Pi version.
 * The repository-root checks resolve the root host; a package check resolves the host its own
 * workspace resolves, which is a different copy after npm hoisting.
 */
export function driveHost(cli, args, script, env = {}, timeoutSeconds = 60, cwd = repoRoot) {
  return spawnSync(
    'uv',
    ['run', '--no-project', '--python', '3.12', 'python', driver, process.execPath, cli, ...args],
    {
      cwd,
      env: {
        ...process.env,
        PI_OFFLINE: '1',
        PI_DRIVE_SCRIPT: JSON.stringify(script),
        PI_DRIVE_TIMEOUT: String(timeoutSeconds),
        ...loopbackGitEnv,
        ...env,
      },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: (timeoutSeconds + 15) * 1000,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
}

/**
 * Run a `pi` subcommand against a disposable profile. Offline mode is deliberately not set:
 * Pi skips git update checks when it is enabled, and these commands reach no model.
 */
export function runPi(agentDir, args, env = {}) {
  return spawnSync(process.execPath, [piCli, ...args], {
    cwd: repoRoot,
    env: { ...process.env, PI_CODING_AGENT_DIR: agentDir, ...loopbackGitEnv, ...env },
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 8 * 1024 * 1024,
  });
}

/** The package behind a CLI, or the repository's own host when the collection CLI runs. */
export const hostPackage = (cli) => (cli
  ? dirname(dirname(dirname(cli)))
  : dirname(dirname(fileURLToPath(import.meta.resolve('@earendil-works/pi-coding-agent')))));

/** A workspace's own host, named by the version it actually resolves. */
export const workspaceHost = (entry) => {
  const cli = join(dirname(findPackageJSON('@earendil-works/pi-coding-agent', pathToFileURL(entry))), 'dist/bundle/cli.js');
  const { version } = JSON.parse(readFileSync(join(hostPackage(cli), 'package.json'), 'utf8'));
  return [`Pi ${version}`, cli];
};

export function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 120000 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

/**
 * A synthetic long session, built through the host's own session manager — never hand-written
 * JSON. Every message carries a unique marker, so a caller can prove that everything above a
 * compaction's cut point was summarised and everything below it was kept.
 *
 * Each turn is a user message, an assistant message with `read`/`edit` tool calls, and one tool
 * result, sized so `turns` turns hold roughly `turns * turnTokens` host-estimated tokens — enough
 * to cross a real compaction trigger. `createSession` is the caller's own `SessionManager`, so the
 * file is written by the host that will read it.
 *
 * `completeResults` gives every tool call a result, so a caller can prove that nothing orphans a
 * tool call. It is off by default because the compaction fixtures are sized against the
 * single-result shape, and it changes the per-turn token split.
 */
export function longSession(createSession, {
  cwd,
  sessionDir,
  turns = 40,
  turnTokens = 1_500,
  readFilesPerTurn = 2,
  completeResults = false,
  usage: assistantUsage,
}) {
  mkdirSync(cwd, { recursive: true });
  mkdirSync(sessionDir, { recursive: true });
  const session = createSession.create(realpathSync(cwd), sessionDir);
  // The session records the model it was written with, the way a real one does, so a reader that
  // resolves the conversation model before anything selects one finds it.
  session.appendModelChange('minimax-cn', 'pi-compaction-conversation');
  const usage = assistantUsage ?? {
    input: 0, output: 0, cacheRead: 0, cacheWrite: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
  const markers = [];
  const files = { read: [], modified: [] };
  // Three messages per turn, each a third of the turn's tokens at four characters per token.
  const filler = (tokens, marker) => `${marker} ${'x'.repeat(Math.max(0, tokens * 4 - marker.length - 1))}`;

  for (let turn = 0; turn < turns; turn++) {
    const user = `MARK-u${turn}`;
    const assistant = `MARK-a${turn}`;
    markers.push(user, assistant);
    const reads = Array.from({ length: readFilesPerTurn }, (_, index) => `/fixture/read-${turn}-${index}.ts`);
    const edited = `/fixture/edit-${turn}.ts`;
    files.read.push(...reads);
    files.modified.push(edited);

    session.appendMessage({ role: 'user', content: filler(Math.floor(turnTokens / 3), user), timestamp: Date.now() });
    session.appendMessage({
      role: 'assistant',
      content: [
        { type: 'text', text: filler(Math.floor(turnTokens / 6), assistant) },
        ...reads.map((path, index) => ({ type: 'toolCall', id: `read-${turn}-${index}`, name: 'read', arguments: { path } })),
        { type: 'toolCall', id: `edit-${turn}`, name: 'edit', arguments: { path: edited, oldText: 'a', newText: 'b' } },
      ],
      timestamp: Date.now(),
      provider: 'minimax-cn',
      model: 'pi-compaction-conversation',
      usage,
      stopReason: 'toolUse',
    });
    const results = completeResults
      ? [
        ...reads.map((_, index) => ({ id: `read-${turn}-${index}`, name: 'read', marker: index === 0 ? `MARK-r${turn}` : `MARK-r${turn}-${index}` })),
        { id: `edit-${turn}`, name: 'edit', marker: `MARK-e${turn}` },
      ]
      : [{ id: `read-${turn}-0`, name: 'read', marker: `MARK-r${turn}` }];
    for (const result of results) {
      markers.push(result.marker);
      const body = filler(Math.floor(turnTokens / 2 / results.length), result.marker);
      session.appendMessage({
        role: 'toolResult',
        toolCallId: result.id,
        toolName: result.name,
        // The tail marker sits past any bounded excerpt a caller keeps, so a caller can prove a
        // result is gone from a request rather than merely shortened. Only the complete-results
        // shape carries it, which is the shape the prune checks use.
        content: [{ type: 'text', text: completeResults ? `${body} END-${result.marker}` : body }],
        isError: false,
        timestamp: Date.now(),
      });
    }
  }
  return { file: session.getSessionFile(), markers, files, session };
}

/**
 * Serve this repository over git's dumb HTTP protocol. Pi rejects filesystem paths as git
 * sources, so a real transport is the only way to check git installation, and loopback
 * HTTP keeps the check offline and independent of any hosting account. The server runs in
 * its own process because the checks drive Pi with spawnSync, which blocks this event loop.
 */
export async function serveRepository(prefix, source = repoRoot) {
  const dir = workspace(prefix);
  const bare = join(dir, 'AllenYolk/pi-extensions.git');
  mkdirSync(dirname(bare), { recursive: true });
  git(dir, 'clone', '--bare', '--quiet', source, bare);
  // Serve the reviewed checkout, including detached PR merge commits, rather than its main.
  git(bare, 'update-ref', 'refs/heads/main', git(source, 'rev-parse', 'HEAD'));
  git(bare, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  // Dumb HTTP reads static files, so every ref change has to be republished.
  const publish = () => git(bare, 'update-server-info');
  publish();

  const python = spawnSync('uv', ['python', 'find', '3.12'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(python.status, 0, python.stderr);
  const server = spawn(
    python.stdout.trim(),
    ['-u', '-c', `
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import sys
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=sys.argv[1]))
print(server.server_port, flush=True)
server.serve_forever()
`, dir],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const lines = createInterface({ input: server.stdout });
  try {
    const [port] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(10000) }),
      once(server, 'exit').then(([code]) => { throw new Error(`the git transport exited (${code}) before listening`); }),
    ]);
    return {
      bare,
      publish,
      url: `http://127.0.0.1:${port}/AllenYolk/pi-extensions.git`,
      close: () => server.kill('SIGTERM'),
    };
  } catch (error) {
    server.kill('SIGTERM');
    throw error;
  } finally {
    lines.close();
    server.stdout.destroy();
  }
}
