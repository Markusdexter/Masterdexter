// Vault read-only Agent view (hour-05). Snapshot of real vault records
// only: frozen copies, no mutators, no history/bookmarks leak, cloud
// OFF, empty vault = empty results (never canned records). The Agent
// reads through this; writes stay with the user/Broker path.
import { searchRecords } from "./history.mjs";
import { sha256Hex } from "./core.mjs";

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

// hour-39: vault export, redacted metadata ONLY. A vault export proves
// what records exist (id/kind/createdAt + title/text lengths) without
// ever carrying record text or titles, so the file is safe to keep or
// share for inventory/backup-check purposes. Pure: no mutation, no
// dispatch/audit. Digest is tamper-evidence, not a signature; verify
// also refuses text/title/extra fields and duplicate ids even with a
// recomputed digest, so a forged file cannot smuggle content in.
const MAX_VAULT = 100_000, MAX_TITLE_CHARS = 300, MAX_TEXT_CHARS = 20_000;
const countsOf = records => Object.fromEntries(KINDS.map(k =>
  [k, records.filter(r => r.kind === k).length]));
export function buildVaultExport(state, now) {
  if (!state || typeof state !== "object" || !Array.isArray(state.vault)
      || state.vault.length > MAX_VAULT || state.cloudEnabled !== false
      || !state.vault.every(validRecord))
    return { ok: false, reason: "vault state invalid, refusing export" };
  if (!Number.isFinite(now) || now < 0)
    return { ok: false, reason: "export timestamp must be finite" };
  if (new Set(state.vault.map(r => r.id)).size !== state.vault.length)
    return { ok: false, reason: "duplicate vault record id, refusing export" };
  const records = state.vault.map(r => ({ id: r.id, kind: r.kind,
    createdAt: r.createdAt, titleChars: r.title.length,
    textChars: r.text.length }));
  const body = { format: "flow-browser-vault-export", version: 1,
    redacted: true, exportedAt: now, entries: records.length,
    counts: countsOf(records), digest: sha256Hex(JSON.stringify(records)),
    records };
  return { ok: true, entries: records.length, digest: body.digest,
    text: JSON.stringify(body, null, 2) };
}
export function verifyVaultExport(text) {
  let body;
  try { body = JSON.parse(text); } catch { return { ok: false, reason: "export is not JSON" }; }
  if (!body || typeof body !== "object" || Array.isArray(body)
      || body.format !== "flow-browser-vault-export" || body.version !== 1
      || body.redacted !== true || !Number.isFinite(body.exportedAt)
      || !Number.isInteger(body.entries) || body.entries < 0
      || typeof body.digest !== "string" || !Array.isArray(body.records)
      || body.records.length > MAX_VAULT
      || Object.keys(body).sort().join(",") !==
        "counts,digest,entries,exportedAt,format,records,redacted,version")
    return { ok: false, reason: "export shape malformed" };
  const ids = new Set();
  for (const r of body.records) {
    if (!r || typeof r !== "object" || Array.isArray(r)
        || Object.keys(r).sort().join(",") !==
          "createdAt,id,kind,textChars,titleChars"
        || typeof r.id !== "string" || !/^v-[0-9a-f]{16}$/.test(r.id)
        || !KINDS.includes(r.kind)
        || !Number.isFinite(r.createdAt) || r.createdAt < 0
        || !Number.isInteger(r.titleChars)
        || r.titleChars < 0 || r.titleChars > MAX_TITLE_CHARS
        || !Number.isInteger(r.textChars)
        || r.textChars < 1 || r.textChars > MAX_TEXT_CHARS
        || ids.has(r.id))
      return { ok: false, reason: "vault record metadata malformed (content field, bad kind/id, or duplicate)" };
    ids.add(r.id);
  }
  if (body.records.length !== body.entries)
    return { ok: false, reason: `entries ${body.records.length} != expected ${body.entries} (truncated or extended)` };
  if (JSON.stringify(body.counts) !== JSON.stringify(countsOf(body.records)))
    return { ok: false, reason: "kind counts do not match records" };
  if (sha256Hex(JSON.stringify(body.records)) !== body.digest)
    return { ok: false, reason: "export digest mismatch (tampered)" };
  return { ok: true, entries: body.entries, digest: body.digest };
}
