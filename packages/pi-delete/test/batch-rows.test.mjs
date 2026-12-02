import assert from "node:assert/strict";
import { test } from "node:test";
import { projectBatchRows } from "../src/batch-rows.ts";
import { hostRows } from "./host-rows.mjs";

const host = hostRows();
const rowsOf = (result) => result.rows;
const batchRows = (...args) => rowsOf(projectBatchRows(...args));

const day = 86_400_000;
const now = 100 * day;
const session = (path, { days = 0, text = "", ...fields } = {}) => ({
  path, id: path, cwd: "/project", modified: new Date(now - days * day), messageCount: 2,
  firstMessage: text, allMessagesText: text, ...fields,
});
const paths = (matches) => matches.map(({ session }) => session.path);
const filters = (sortMode) => ({ nameFilter: "all", sortMode, olderThanDays: 0, shortOnly: false });

test("a search takes its matches and their order from the running host, for every sort mode", () => {
  // Deliberately not newest-first: a re-sorted list must not pass by accident.
  const pool = [
    session("exact", { days: 5, text: "alpha_beta" }),
    session("old", { days: 9, text: "alpha_old_beta" }),
    session("scattered", { days: 1, text: "a l p h a _ b e t a" }),
    session("unrelated", { days: 2, text: "nothing to see" }),
  ];
  for (const sortMode of ["threaded", "recent", "relevance"]) {
    for (const query of ["alpha_beta", "alpha", '"alpha_beta"', "re:alpha_beta", "re:[", "  "]) {
      assert.deepEqual(
        paths(batchRows(pool, filters(sortMode), query, host, now)),
        paths(host(pool, query, sortMode).rows),
        `${sortMode} search for ${JSON.stringify(query)}`,
      );
    }
  }
});

test("Batch filters the candidates it hands the host, and keeps the host's order for what is left", () => {
  const pool = [
    session("keep", { days: 40, text: "needle" }),
    session("named", { days: 40, name: "Keep", text: "needle" }),
    session("long", { days: 40, text: "needle", messageCount: 3 }),
    session("recent", { days: 1, text: "needle" }),
    session("other", { days: 40, text: "haystack" }),
  ];
  const cleanup = { nameFilter: "unnamed", sortMode: "recent", olderThanDays: 30, shortOnly: true };
  assert.deepEqual(paths(batchRows(pool, cleanup, "needle", host, now)), ["keep"]);
  // The host sees only the survivors, so its own ordering of them is what Batch shows.
  const seen = [];
  const record = (sessions, query, sortMode, change) => {
    seen.push([sessions.map(({ path }) => path), query, sortMode, change]);
    return host(sessions, query, sortMode, change);
  };
  assert.deepEqual(paths(rowsOf(projectBatchRows(pool, cleanup, "needle", record, now))), ["keep"]);
  assert.deepEqual(seen, [[["keep", "other"], "needle", "recent", undefined]]);
});

test("cleanup filters compose, with strict age cutoffs and a clock independent of the system date", () => {
  const sessions = [
    session("older", { days: 31, name: "  ", text: "needle" }),
    session("month", { days: 30, text: "needle" }),
    session("week", { days: 7, text: "needle" }),
    session("long", { days: 8, text: "needle", messageCount: 3 }),
    session("named", { days: 9, name: "Keep", text: "needle" }),
    session("different", { days: 40, text: "haystack" }),
  ];
  const cleanup = { nameFilter: "unnamed", sortMode: "recent", olderThanDays: 7, shortOnly: true };
  assert.deepEqual(paths(batchRows(sessions, cleanup, '"needle"', host, now)), ["older", "month"]);
  assert.deepEqual(paths(batchRows(sessions, { ...cleanup, olderThanDays: 30 }, "needle", host, now)), ["older"]);
  assert.deepEqual(paths(batchRows(sessions, { ...cleanup, nameFilter: "named" }, "", host, now)), ["named"]);
});

test("an unsearched list is the host's own, including the sessions it hides", () => {
  const sessions = [
    session("root", { days: 9 }),
    session("older-child", { days: 8, parentSessionPath: "root" }),
    session("branch", { days: 7, parentSessionPath: "root" }),
    session("newest", { parentSessionPath: "branch" }),
    session("recent-root", { days: 1 }),
    session("filtered-parent", { days: 10, name: "hidden" }),
    session("promoted", { days: 3, parentSessionPath: "filtered-parent" }),
    session("self", { days: 5, parentSessionPath: "self" }),
  ];
  const cleanup = { nameFilter: "unnamed", olderThanDays: 0, shortOnly: false };
  const unnamed = sessions.filter(({ name }) => !name?.trim());
  for (const sortMode of ["threaded", "recent", "relevance"]) {
    const rows = batchRows(sessions, { ...cleanup, sortMode }, "", host, now);
    assert.deepEqual(paths(rows), paths(host(unnamed, "", sortMode).rows), `${sortMode} list without a search`);
  }
  // The picker hides a session that is its own parent; Batch must not offer it to a select-all.
  assert.ok(!paths(batchRows(sessions, { ...cleanup, sortMode: "threaded" }, "", host, now)).includes("self"));
});
