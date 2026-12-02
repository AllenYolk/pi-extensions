import type { SessionInfo } from "@earendil-works/pi-coding-agent";
import type { BatchRow } from "./batch-selection.ts";

export interface BatchFilters {
  nameFilter: "all" | "unnamed" | "named";
  sortMode: "threaded" | "recent" | "relevance";
  olderThanDays: 0 | 7 | 30;
  shortOnly: boolean;
}

/**
 * What the host's own list shows for a query: its rows, and — when the query changed — where its
 * cursor lands. Batch never matches sessions itself: which sessions a query reaches, in what
 * order, and what a changed query does to the cursor all belong to the picker the user sees.
 */
export interface HostList {
  rows: readonly BatchRow[];
  /** Only for a changed query; undefined leaves the cursor to Batch. */
  cursor?: number;
}

export type HostRows = (
  sessions: readonly SessionInfo[],
  query: string,
  sortMode: BatchFilters["sortMode"],
  /** The query before the change, and the row the cursor was on. */
  change?: { before: string; index: number },
) => HostList;

export function projectBatchRows(
  sessions: readonly SessionInfo[],
  filters: BatchFilters,
  query: string,
  hostRows: HostRows,
  now = Date.now(),
  change?: { before: string; index: number },
) {
  const { nameFilter, olderThanDays, shortOnly, sortMode } = filters;
  const ageMs = olderThanDays * 86_400_000;
  const cutoff = now - ageMs;
  let validUntil = Infinity;
  const filtered: SessionInfo[] = [];
  for (const session of sessions) {
    if (nameFilter !== "all" && Boolean(session.name?.trim()) !== (nameFilter === "named")) continue;
    if (shortOnly && session.messageCount > 2) continue;
    const modified = session.modified.getTime();
    if (olderThanDays && modified >= cutoff) {
      validUntil = Math.min(validUntil, modified + ageMs + 1);
    } else filtered.push(session);
  }
  // Batch's own filters narrow the candidates; which of them the list shows, and in what order,
  // is the running host's answer — the threaded tree included, so a session the picker hides
  // stays out of Batch and out of a select-all.
  const { rows, cursor } = hostRows(filtered, query, sortMode, change);
  return { rows, cursor, validUntil };
}
