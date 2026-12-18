// Vault read-only Agent view (hour-05). Snapshot of real vault records
// only: frozen copies, no mutators, no history/bookmarks leak, cloud
// OFF, empty vault = empty results (never canned records). The Agent
// reads through this; writes stay with the user/Broker path.
import { searchRecords } from "./history.mjs";

const KINDS = ["message", "audit", "approval", "build", "note"];
const validRecord = r => r && typeof r === "object" &&
  typeof r.id === "string" && /^v-[0-9a-f]{16}$/.test(r.id) &&
  KINDS.includes(r.kind) && typeof r.title === "string" &&
  typeof r.text === "string" && r.text.length > 0 &&
  Number.isFinite(r.createdAt) && r.createdAt >= 0 &&
  Object.keys(r).length === 5;

export function createVaultReader(state) {
  if (!state || typeof state !== "object" || !Array.isArray(state.vault) ||
      state.cloudEnabled !== false || !state.vault.every(validRecord))
    return Object.freeze({ ok: false, readOnly: true, cloudEnabled: false,
      error: "vault state invalid, refusing reader" });
  // Deep snapshot: later writes to the store never appear here, and
  // nothing handed out can mutate the store.
  const snapshot = Object.freeze(state.vault.map(r => Object.freeze({ ...r })));
  const frozenHits = hits => Object.freeze(hits.map(h =>
    Object.freeze({ collection: "vault", record: Object.freeze({ ...h.record }) })));
  return Object.freeze({
    ok: true, readOnly: true, cloudEnabled: false,
    count: () => snapshot.length,
    list: (opts) => {
      const kinds = Array.isArray(opts?.kinds)
        ? opts.kinds.filter(k => KINDS.includes(k)) : KINDS;
      const limit = Math.min(100, Math.max(1, Math.trunc(opts?.limit ?? 50) || 50));
      return frozenHits(snapshot.filter(r => kinds.includes(r.kind))
        .slice(-limit).map(record => ({ record })));
    },
    search: (query, opts) => {
      const kinds = Array.isArray(opts?.kinds)
        ? opts.kinds.filter(k => KINDS.includes(k)) : null;
      if (kinds && !kinds.length) return Object.freeze([]);
      const hits = searchRecords({ vault: snapshot }, query,
        { collections: ["vault"], limit: opts?.limit });
      return frozenHits(kinds ? hits.filter(h => kinds.includes(h.record.kind)) : hits);
    },
  });
}
