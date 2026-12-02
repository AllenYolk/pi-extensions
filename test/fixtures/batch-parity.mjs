// One host, in its own process: does Batch draw exactly what this host's own picker draws?
//
// The extension is loaded against the host under test, so its `@earendil-works/pi-*` imports
// resolve to that host — the same binding Pi's own loader gives an extension at runtime.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.env.PI_PARITY_ROOT;
const hostDir = process.env.PI_PARITY_HOST;

// A disposable profile: neither the oracle nor the extension may read the user's own.
const profile = mkdtempSync(join(tmpdir(), "pi-batch-parity-"));
process.env.PI_CODING_AGENT_DIR = profile;
process.on("exit", () => rmSync(profile, { recursive: true, force: true }));

const entryOf = (packageDir) => {
  const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  return join(packageDir, manifest.exports?.["."]?.import ?? manifest.main);
};
/** The host's own copy of a package, found the way Node resolves it from that host. */
const hostCopy = (name) => {
  for (let dir = hostDir; dir !== dirname(dir); dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return entryOf(candidate);
  }
  throw new Error(`${hostDir} has no ${name}`);
};

const hostEntry = entryOf(hostDir);
const tuiEntry = hostCopy("@earendil-works/pi-tui");
const extensionSource = pathToFileURL(join(root, "packages/pi-delete/src/")).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(extensionSource)) {
      if (specifier === "@earendil-works/pi-coding-agent") return { url: pathToFileURL(hostEntry).href, shortCircuit: true };
      if (specifier === "@earendil-works/pi-tui") return { url: pathToFileURL(tuiEntry).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { initTheme, SessionSelectorComponent } = await import(pathToFileURL(hostEntry).href);
const { stripTerminalSequences } = await import(pathToFileURL(tuiEntry).href);
const { default: sessionDelete } = await import(pathToFileURL(join(root, "packages/pi-delete/src/index.ts")).href);
initTheme("dark");

const warnings = [];
const handlers = new Map();
sessionDelete({ on: (event, fn) => handlers.set(event, fn), registerCommand() {} });
handlers.get("session_start")({}, {
  mode: "tui", hasUI: true,
  ui: { theme: { bold: (text) => text, fg: (_color, text) => text }, notify: (text, level) => warnings.push([text, level]) },
});

const day = 86_400_000;
/** Message text a token reaches exactly, through an older token or only scattered, plus a self-parent. */
const pool = () => {
  const now = Date.now();
  const session = (id, text, days, extra = {}) => ({
    id, path: `/${id}.jsonl`, cwd: "/project", created: new Date(now),
    modified: new Date(now - days * day), messageCount: 2, firstMessage: text, allMessagesText: text, ...extra,
  });
  return [
    session("exact", "alpha_beta", 5),
    session("second", "note alpha_beta again", 4),
    session("old", "alpha_old_beta", 9),
    session("scattered", "a l p h a _ b e t a", 1),
    session("unrelated", "nothing to see", 2),
    session("self", "self parented", 3, { parentSessionPath: "/self.jsonl" }),
  ];
};
const pickerOver = (sessions, active) => new SessionSelectorComponent(
  async () => sessions, async () => [], () => {}, () => {}, () => {}, () => {}, undefined, active);
const label = (session) => session.name ?? session.firstMessage;

/** Every row a Batch frame draws: the session, its mark and whether it is highlighted. */
const drawnRows = (frame, sessions) => stripTerminalSequences(frame).split("\n")
  .filter((line) => /\[[ x-]\]/.test(line))
  .map((line) => ({
    label: sessions.map(label).sort((a, b) => b.length - a.length).find((text) => line.includes(text)),
    mark: /\[[ x-]\]/.exec(line)[0],
    highlight: line.startsWith("\u203a"),
  }));

/** The same shape from the host's own list: what Batch has to draw for this picker state. */
const hostRows = (picker, marked = []) => picker.sessionList.filteredSessions.map((row, index) => ({
  label: label(row.session),
  mark: picker.sessionList.isCurrentSessionPath(row.session.path) ? "[-]"
    : marked.includes(row.session.path) ? "[x]" : "[ ]",
  highlight: index === picker.sessionList.selectedIndex,
}));

const sessions = pool();
const frameOf = (picker) => picker.render(100).join("\n");

// 1. ctrl+x keeps the picker's sessions, their order and its highlighted row.
const entry = pickerOver(sessions, "/exact.jsonl");
await Promise.resolve();
entry.handleInput("alpha_beta");
entry.handleInput("\x1b[B");
const entryExpected = hostRows(entry);
assert.ok(entryExpected.length > 1 && entryExpected[1].highlight, "the fixture must keep a nonfirst cursor");
entry.handleInput("\x18");
assert.deepEqual(drawnRows(frameOf(entry), sessions), entryExpected, "ctrl+x must keep the host's list");

// 2. An edited query highlights what the host's own search box highlights, and keeps the mark.
const edit = pickerOver(sessions, "/exact.jsonl");
await Promise.resolve();
edit.handleInput("alpha");
edit.handleInput("\x1b[B");
const inherited = edit.sessionList.filteredSessions[edit.sessionList.selectedIndex].session.path;
edit.handleInput("\x18");
edit.handleInput(" ");
for (const key of ["/", "\x7f", "\r"]) edit.handleInput(key);
const oracle = pickerOver(sessions, "/exact.jsonl");
await Promise.resolve();
oracle.handleInput("alpha");
oracle.handleInput("\x1b[B");
oracle.handleInput("\x7f");
const editExpected = hostRows(oracle, [inherited]);
assert.deepEqual(drawnRows(frameOf(edit), sessions), editExpected, "an edited query must follow the host's cursor rule");

// 3. A cleared query keeps the row index the host keeps.
const cleared = pickerOver(sessions);
await Promise.resolve();
cleared.handleInput("alpha");
cleared.handleInput("\x1b[B");
cleared.handleInput("\x18");
for (const key of ["/", "\x15", "\r"]) cleared.handleInput(key);
const clearedOracle = pickerOver(sessions);
await Promise.resolve();
clearedOracle.handleInput("alpha");
clearedOracle.handleInput("\x1b[B");
clearedOracle.handleInput("\x15");
assert.deepEqual(drawnRows(frameOf(cleared), sessions), hostRows(clearedOracle), "a cleared query must keep the host's index");

// 4. A session the picker hides in an unsearched list stays out of Batch and out of a select-all.
const tree = pickerOver(sessions);
await Promise.resolve();
tree.handleInput("\x18");
const treeExpected = hostRows(tree);
assert.ok(!treeExpected.some(({ label: text }) => text === "self parented"), "the host hides a session that is its own parent");
assert.deepEqual(drawnRows(frameOf(tree), sessions), treeExpected, "the unsearched list must be the host's own");
tree.handleInput("a");
assert.deepEqual(drawnRows(frameOf(tree), sessions),
  treeExpected.map((row) => (row.mark === "[-]" ? row : { ...row, mark: "[x]" })), "select-all must mark the host's selectable rows");

// 5. A mid-string edit: the caret moves to the start, then a forward delete changes the query.
const mid = pickerOver(sessions, "/exact.jsonl");
await Promise.resolve();
mid.handleInput("alpha_beta");
mid.handleInput("\x1b[B");
mid.handleInput("\x18");
for (const key of ["/", "\x01", "\x1b[3~", "\r"]) mid.handleInput(key);
const midOracle = pickerOver(sessions, "/exact.jsonl");
await Promise.resolve();
midOracle.handleInput("alpha_beta");
midOracle.handleInput("\x1b[B");
midOracle.handleInput("\x01");
midOracle.handleInput("\x1b[3~");
const midExpected = hostRows(midOracle);
assert.deepEqual(drawnRows(frameOf(mid), sessions), midExpected, "a mid-string edit must follow the host's cursor rule");

assert.deepEqual(warnings, [], "the patch must not report a host mismatch");
console.log(JSON.stringify({
  host: JSON.parse(readFileSync(join(hostDir, "package.json"), "utf8")).version,
  editResetsToBestMatch: editExpected[0].highlight,
  midStringResetsToBestMatch: midExpected[0].highlight,
  hiddenSessionListed: false,
}));
