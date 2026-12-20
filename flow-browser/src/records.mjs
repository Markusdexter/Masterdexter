// Records export-all bundle (hour-49): one user-initiated file carrying
// the four existing section exports — audit chain, tab history,
// bookmarks, vault redacted metadata — each built and re-verified by
// its own module, so every section keeps its redaction/forgery rules
// (vault text/titles and URL secrets never enter the bundle). Pure: no
// mutation, dispatch or audit, so exporting cannot stale anything.
// All-or-nothing: any section refusing refuses the whole bundle, never
// a silently partial file. Every section must carry the bundle's
// exportedAt, so sections from different instants cannot be mixed.
// Honest limit: digests are tamper-evidence, not signatures.
import { buildHistoryExport, verifyHistoryExport, sha256Hex } from "./core.mjs";
import { buildAuditExport, verifyAuditExport } from "./audit.mjs";
import { buildBookmarksExport, verifyBookmarksExport } from "./history.mjs";
import { buildVaultExport, verifyVaultExport } from "./vault.mjs";

const SECTIONS = ["audit", "history", "bookmarks", "vault"];
const VERIFIERS = { audit: verifyAuditExport, history: verifyHistoryExport,
  bookmarks: verifyBookmarksExport, vault: verifyVaultExport };
export const MAX_RECORDS_EXPORT_CHARS = 32_000_000;
const bundleDigest = (entries, sections) =>
  sha256Hex(JSON.stringify({ entries, sections }));

export function buildRecordsExport(shell, records, now) {
  if (!shell || typeof shell !== "object" || !Array.isArray(shell.audit)
      || !records || typeof records !== "object")
    return { ok: false, reason: "shell/records state invalid, refusing export" };
  if (!Number.isFinite(now) || now < 0)
    return { ok: false, reason: "export timestamp must be finite" };
  const built = { audit: buildAuditExport(shell.audit, now),
    history: buildHistoryExport(shell, now),
    bookmarks: buildBookmarksExport(records, now),
    vault: buildVaultExport(records, now) };
  for (const name of SECTIONS)
    if (!built[name].ok)
      return { ok: false, reason: `${name} section refused: ${built[name].reason}` };
  const sections = Object.fromEntries(SECTIONS.map(n =>
    [n, JSON.parse(built[n].text)]));
  const entries = Object.fromEntries(SECTIONS.map(n => [n, built[n].entries]));
  const body = { format: "flow-browser-records-export", version: 1,
    exportedAt: now, entries, digest: bundleDigest(entries, sections),
    sections };
  return { ok: true, entries, digest: body.digest,
    text: JSON.stringify(body, null, 2) };
}

export function verifyRecordsExport(text) {
  if (typeof text !== "string" || text.length > MAX_RECORDS_EXPORT_CHARS)
    return { ok: false, reason: "export missing or too large" };
  let body;
  try { body = JSON.parse(text); } catch { return { ok: false, reason: "export is not JSON" }; }
  if (!body || typeof body !== "object" || Array.isArray(body)
      || body.format !== "flow-browser-records-export" || body.version !== 1
      || !Number.isFinite(body.exportedAt) || body.exportedAt < 0
      || typeof body.digest !== "string"
      || !body.entries || typeof body.entries !== "object"
      || Array.isArray(body.entries)
      || !body.sections || typeof body.sections !== "object"
      || Array.isArray(body.sections)
      || Object.keys(body).sort().join(",") !==
        "digest,entries,exportedAt,format,sections,version"
      || Object.keys(body.entries).sort().join(",") !==
        "audit,bookmarks,history,vault"
      || Object.keys(body.sections).sort().join(",") !==
        "audit,bookmarks,history,vault")
    return { ok: false, reason: "export shape malformed" };
  for (const name of SECTIONS) {
    const section = body.sections[name];
    if (!section || typeof section !== "object" || Array.isArray(section)
        || section.exportedAt !== body.exportedAt)
      return { ok: false, reason: `${name} section missing or from a different export instant` };
    const check = VERIFIERS[name](JSON.stringify(section));
    if (!check.ok)
      return { ok: false, reason: `${name} section refused: ${check.reason}` };
    if (body.entries[name] !== check.entries)
      return { ok: false, reason: `${name} entries ${body.entries[name]} != section ${check.entries}` };
  }
  if (bundleDigest(body.entries, body.sections) !== body.digest)
    return { ok: false, reason: "export digest mismatch (tampered)" };
  return { ok: true, entries: body.entries, digest: body.digest };
}
