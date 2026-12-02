// The host picker's own search, ordering and cursor rule, for tests that need the real thing
// rather than a reimplementation of it: a real `SessionSelectorComponent` answers.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Never the user's own profile, whatever the environment says.
const profile = mkdtempSync(join(tmpdir(), "pi-delete-host-rows-"));
process.env.PI_CODING_AGENT_DIR = profile;
process.on("exit", () => rmSync(profile, { recursive: true, force: true }));

const { SessionSelectorComponent } = await import("@earendil-works/pi-coding-agent");

/** A copy of the host's list that answers questions without touching the one it came from. */
const scratchList = (list, sessions, sortMode) => {
  const scratch = Object.assign(Object.create(Object.getPrototypeOf(list)), list);
  for (const [name, value] of Object.entries(scratch)) {
    if (name.startsWith("on") && typeof value === "function") delete scratch[name];
  }
  scratch.searchInput = new list.searchInput.constructor();
  scratch.allSessions = sessions;
  scratch.nameFilter = "all";
  scratch.sortMode = sortMode;
  scratch.filteredSessions = [];
  return scratch;
};

/**
 * The host's own list for a query, through the host's own search handling. The returned function
 * has the shape the Batch picker hands to `projectBatchRows`.
 */
export function hostRows() {
  const list = new SessionSelectorComponent(
    async () => [], async () => [], () => {}, () => {}, () => {}, () => {},
  ).sessionList;
  return (sessions, query, sortMode, change) => {
    const scratch = scratchList(list, sessions, sortMode);
    if (change) {
      scratch.selectedIndex = change.index;
      scratch.searchInput.setValue(change.before);
      const input = scratch.searchInput;
      const handleInput = input.handleInput;
      input.handleInput = () => input.setValue(query);
      try {
        if (typeof scratch.handleSearchInput === "function") scratch.handleSearchInput("");
        else scratch.filterSessions(query);
      } finally {
        input.handleInput = handleInput;
      }
    } else {
      scratch.filterSessions(query);
    }
    return { rows: scratch.filteredSessions, cursor: change ? scratch.selectedIndex : undefined };
  };
}
