import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const profile = mkdtempSync(join(tmpdir(), "pi-batch-selector-"));
process.env.PI_CODING_AGENT_DIR = profile;
after(() => rmSync(profile, { recursive: true, force: true }));
const { initTheme, SessionSelectorComponent } = await import("@earendil-works/pi-coding-agent");
const { stripTerminalSequences } = await import("@earendil-works/pi-tui");
const { default: sessionDelete } = await import("../src/index.ts");
initTheme("dark");

const selector = () => new SessionSelectorComponent(async () => [], async () => [], () => {}, () => {}, () => {}, () => {});
const prototype = SessionSelectorComponent.prototype;
const headerPrototype = Object.getPrototypeOf(selector().header);
const originalSelector = Object.getOwnPropertyDescriptors(prototype);
const originalHeader = Object.getOwnPropertyDescriptors(headerPrototype);

function start(t) {
  const handlers = new Map();
  const warnings = [];
  sessionDelete({ on: (event, fn) => handlers.set(event, fn), registerCommand() {} });
  handlers.get("session_start")({}, {
    mode: "tui", hasUI: true,
    ui: { theme: { bold: (text) => text, fg: (_color, text) => text }, notify: (text, level) => warnings.push([text, level]) },
  });
  const shutdown = handlers.get("session_shutdown");
  t.after(shutdown);
  return { shutdown, warnings };
}

test("an incompatible picker forwards ctrl+x unchanged and warns only once", (t) => {
  const { warnings } = start(t);
  const forwarded = [];
  const malformed = selector();
  malformed.sessionList.selectedIndex = "not an index";
  malformed.sessionList.handleInput = (key) => forwarded.push(key);
  malformed.handleInput("\x18");
  malformed.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18", "\x18"]);
  assert.deepEqual(warnings, [["pi-delete: session picker internals changed; Batch mode disabled", "warning"]]);
  assert.doesNotMatch(malformed.render(80).join("\n"), /Batch Delete/);
});

const day = 86_400_000;
/**
 * Message text a token can reach exactly, through an older token or only scattered, plus a
 * session that is its own parent. Incoming order is deliberately not newest-first.
 */
const searchPool = () => {
  const now = Date.now();
  const session = (id, text, days, extra = {}) => ({
    id, path: `/${id}.jsonl`, cwd: "/project", created: new Date(now),
    modified: new Date(now - days * day), messageCount: 2, firstMessage: text, allMessagesText: text, ...extra,
  });
  return [
    session("exact", "alpha_beta", 5),
    session("old", "alpha_old_beta", 9),
    session("scattered", "a l p h a _ b e t a", 1),
    session("unrelated", "nothing to see", 2),
    session("self", "self parented", 3, { parentSessionPath: "/self.jsonl" }),
  ];
};
const pickerOver = (sessions, active) => new SessionSelectorComponent(
  async () => sessions, async () => [], () => {}, () => {}, () => {}, () => {}, undefined, active);
const label = (session) => session.name ?? session.firstMessage;

/** Every row a Batch frame draws: the session, how it is marked, and whether it is highlighted. */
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

test("Batch draws the host picker's list exactly: same sessions, order and highlighted row", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions, "/exact.jsonl");
  await Promise.resolve();
  picker.handleInput("alpha_beta");
  picker.handleInput("\x1b[B");
  const expected = hostRows(picker);
  assert.ok(expected.length > 1 && expected[1].highlight, "the fixture must keep a nonfirst cursor");

  picker.handleInput("\x18");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), expected);
});

test("Batch keeps the host's Recent order instead of re-sorting the matches by date", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions);
  await Promise.resolve();
  picker.toggleSortMode();
  assert.equal(picker.sortMode, "recent");
  picker.handleInput("alpha");
  const expected = hostRows(picker);

  picker.handleInput("\x18");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), expected);
});

test("editing the query inside Batch searches and highlights the way the host does, keeping marks", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions, "/exact.jsonl");
  await Promise.resolve();
  picker.handleInput("alpha");
  picker.handleInput("\x1b[B");
  const inherited = picker.sessionList.filteredSessions[picker.sessionList.selectedIndex].session.path;
  picker.handleInput("\x18");
  picker.handleInput(" ");
  for (const key of ["/", "\x7f", "\r"]) picker.handleInput(key); // alpha becomes alph

  const oracle = pickerOver(sessions, "/exact.jsonl");
  await Promise.resolve();
  oracle.handleInput("alpha");
  oracle.handleInput("\x1b[B");
  oracle.handleInput("\x7f");
  const expected = hostRows(oracle, [inherited]);
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), expected,
    "an edited query highlights what the host's own search box highlights, and keeps the mark");
});

test("a mid-string edit highlights what the host's own search box highlights", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions, "/exact.jsonl");
  await Promise.resolve();
  picker.handleInput("alpha_beta");
  picker.handleInput("\x1b[B");
  picker.handleInput("\x18");
  // Caret to the start, then a forward delete: the query changes in the middle, not at the end.
  for (const key of ["/", "\x01", "\x1b[3~", "\r"]) picker.handleInput(key);

  const oracle = pickerOver(sessions, "/exact.jsonl");
  await Promise.resolve();
  oracle.handleInput("alpha_beta");
  oracle.handleInput("\x1b[B");
  oracle.handleInput("\x01");
  oracle.handleInput("\x1b[3~");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), hostRows(oracle),
    "a caret move and a forward delete must leave the cursor where the host leaves it");
});

test("clearing the query inside Batch keeps the row index the host keeps", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions);
  await Promise.resolve();
  picker.handleInput("alpha");
  picker.handleInput("\x1b[B");
  picker.handleInput("\x18");
  for (const key of ["/", "\x15", "\r"]) picker.handleInput(key);

  const oracle = pickerOver(sessions);
  await Promise.resolve();
  oracle.handleInput("alpha");
  oracle.handleInput("\x1b[B");
  oracle.handleInput("\x15");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), hostRows(oracle));
});

test("a session the picker hides stays out of Batch and out of a select-all", async (t) => {
  start(t);
  const sessions = searchPool();
  const picker = pickerOver(sessions);
  await Promise.resolve();
  picker.handleInput("\x18");
  const expected = hostRows(picker);
  assert.ok(!expected.some(({ label: text }) => text === "self parented"), "the host hides a session that is its own parent");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions), expected);

  picker.handleInput("a");
  const marked = expected.filter(({ mark }) => mark !== "[-]");
  assert.deepEqual(drawnRows(picker.render(100).join("\n"), sessions),
    expected.map((row) => (row.mark === "[-]" ? row : { ...row, mark: "[x]" })));
  assert.match(picker.render(100).join("\n"), new RegExp(`Batch Delete \u00b7 ${marked.length} selected`));
});

test("a picker without the host's own search falls back to native input and warns once", (t) => {
  const picker = selector();
  const native = picker.sessionList.filterSessions;
  // Restored before the patch's own teardown, which still filters through the host list.
  t.after(() => { picker.sessionList.filterSessions = native; });
  const { warnings } = start(t);
  picker.sessionList.filterSessions = undefined;
  const forwarded = [];
  picker.sessionList.handleInput = (key) => forwarded.push(key);
  picker.handleInput("\x18");
  picker.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18", "\x18"]);
  assert.deepEqual(warnings, [["pi-delete: session picker internals changed; Batch mode disabled", "warning"]]);
});

test("a host search that no longer answers with rows falls back to native input", (t) => {
  const picker = selector();
  const native = picker.sessionList.filterSessions;
  t.after(() => { picker.sessionList.filterSessions = native; });
  const { warnings } = start(t);
  picker.sessionList.filterSessions = () => { throw new Error("changed"); };
  const forwarded = [];
  picker.sessionList.handleInput = (key) => forwarded.push(key);
  picker.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18"]);
  assert.deepEqual(warnings, [["pi-delete: session picker internals changed; Batch mode disabled", "warning"]]);
  assert.doesNotMatch(picker.render(80).join("\n"), /Batch Delete/);
});

test("a host that stops writing its rows cannot pass the picker's own rows off as an answer", (t) => {
  const picker = selector();
  const native = picker.sessionList.filterSessions;
  t.after(() => { picker.sessionList.filterSessions = native; });
  const { warnings } = start(t);
  // The list keeps the rows it already had, the shape that used to look like a successful answer.
  picker.sessionList.filterSessions = () => {};
  const forwarded = [];
  picker.sessionList.handleInput = (key) => forwarded.push(key);
  picker.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18"]);
  assert.deepEqual(warnings, [["pi-delete: session picker internals changed; Batch mode disabled", "warning"]]);
  assert.doesNotMatch(picker.render(80).join("\n"), /Batch Delete/);
});

test("a missing scope toggle keeps Batch disabled without intercepting native input", (t) => {
  const { warnings } = start(t);
  const picker = selector();
  const forwarded = [];
  picker.toggleScope = undefined;
  picker.sessionList.handleInput = (key) => forwarded.push(key);
  picker.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18"]);
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(picker.render(80).join("\n"), /Batch Delete/);
});

test("Batch follows Pi's async scope progress and returns to the loaded native scope", async (t) => {
  start(t);
  const now = new Date();
  const session = (id) => ({
    id, path: `/${id}.jsonl`, cwd: "/project", created: now, modified: now,
    messageCount: 2, firstMessage: id, allMessagesText: id,
  });
  const current = session("current-row");
  const partial = session("first-other-row");
  const complete = session("second-other-row");
  let reportProgress, finish;
  let picker;
  let frame;
  picker = new SessionSelectorComponent(async () => [current], (progress) => {
    reportProgress = progress;
    return new Promise((resolve) => { finish = resolve; });
  }, () => {}, () => {}, () => {}, () => { frame = picker?.render(100).join("\n"); });
  await Promise.resolve();
  picker.handleInput("\x18");
  picker.handleInput("\t");
  assert.match(frame, /All Folders/);
  assert.match(frame, /Loading sessions…/);
  assert.doesNotMatch(frame, /current-row/);
  reportProgress(1, 2, [partial]);
  assert.match(frame, /Loading sessions… 1\/2/);
  assert.match(frame, /first-other-row/);
  assert.doesNotMatch(frame, /second-other-row/);
  picker.handleInput("\t");
  assert.match(frame, /current-row/);
  assert.doesNotMatch(frame, /Loading sessions|first-other-row/);
  picker.handleInput("\t");
  finish([partial, complete]);
  await Promise.resolve();
  assert.match(frame, /second-other-row/);
  assert.doesNotMatch(frame, /Loading sessions/);
  picker.handleInput("\x1b");
  assert.match(frame, /Resume Session \(All\)/);
  assert.match(frame, /second-other-row/);
  assert.doesNotMatch(frame, /Batch Delete/);
});

test("Batch shows a failed scope load and can return to the working scope", async (t) => {
  start(t);
  const picker = new SessionSelectorComponent(async () => [], async () => { throw new Error("fixture unavailable"); },
    () => {}, () => {}, () => {}, () => {});
  await Promise.resolve();
  picker.handleInput("\x18");
  picker.handleInput("\t");
  await Promise.resolve();
  assert.match(picker.render(100).join("\n"), /Failed to load sessions: fixture unavailable/);
  picker.handleInput("\t");
  assert.match(picker.render(100).join("\n"), /Current Folder/);
  picker.handleInput("\x1b");
  picker.handleInput("\x1b");
});

test("a layout hook that rejects the Batch body falls back to native input and keeps the picker usable", (t) => {
  const { warnings } = start(t);
  const picker = selector();
  const forwarded = [];
  picker.sessionList.handleInput = (key) => forwarded.push(key);
  const layout = picker.buildBaseLayout;
  picker.buildBaseLayout = function (body, options) {
    // A future host may accept only its native components and reject a custom layout.
    if (body !== this.sessionList) {
      this.clear();
      throw new TypeError("unrecognized body");
    }
    return layout.call(this, body, options);
  };
  picker.handleInput("\x18");
  assert.deepEqual(forwarded, ["\x18"]);
  assert.equal(warnings.length, 1);
  assert.match(picker.render(80).join("\n"), /re:<pattern>/);
});

test("the native cascade hint still attaches on input without buildBaseLayout", (t) => {
  const picker = selector();
  delete prototype.buildBaseLayout;
  t.after(() => Object.defineProperty(prototype, "buildBaseLayout", originalSelector.buildBaseLayout));
  const { warnings } = start(t);
  picker.handleInput("\x18");
  assert.deepEqual(warnings, [["pi-delete: session picker internals changed; Batch mode disabled", "warning"]]);

  picker.sessionList.setConfirmingDeletePath("/synthetic.jsonl");
  assert.match(picker.header.render(100)[1], /Delete session\?.*subtree/);
});

test("shutdown restores the live layout and both native prototypes", (t) => {
  const { shutdown } = start(t);
  const picker = selector();
  assert.match(picker.header.render(80)[1], /ctrl\+x/);
  assert.doesNotMatch(picker.header.render(50)[1], /ctrl\+x/);
  picker.sessionList.setConfirmingDeletePath("/synthetic.jsonl");
  assert.match(picker.header.render(100)[1], /Delete session\?.*subtree/);
  assert.doesNotMatch(picker.header.render(100)[1], /ctrl\+x/);
  picker.sessionList.setConfirmingDeletePath(null);

  picker.handleInput("\x18");
  assert.match(picker.render(80).join("\n"), /Batch Delete/);
  shutdown();
  assert.deepEqual(Object.getOwnPropertyDescriptors(prototype), originalSelector);
  assert.deepEqual(Object.getOwnPropertyDescriptors(headerPrototype), originalHeader);
  assert.match(picker.render(80).join("\n"), /re:<pattern>/);
  assert.doesNotMatch(picker.render(80).join("\n"), /Batch Delete|ctrl\+x/);
});
