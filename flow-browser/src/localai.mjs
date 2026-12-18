// Flow Browser local analysis — clean-room, zero dependencies, pure.
// Hour-07: NO AI model is connected (no Ollama/llama.cpp reachable or
// wired; verified on the build VM 2026-12-18, Manager PC still deciding).
// Replies therefore report only measured facts about sanitized page text
// and name their limits: no semantic summary, no explanation of meaning,
// no fact-check verdict. Credentials are redacted before measuring so a
// secret can never surface as a quoted sentence or a "top term", input
// shapes fail closed instead of throwing, and every echo is bounded.
import { sanitizePageText } from "./sanitizer.mjs";
import { redactAuditText } from "./audit.mjs";

export const MAX_COMPARE_TABS = 10;
const MAX_ECHO = 200, MAX_SOURCE = 200, MAX_TITLE = 80, MAX_SENTENCE = 200;

// Function words are not a topic. Conservative EN+SV list: content words
// like here/now/today stay measurable.
const STOPWORDS = new Set(("the and for with that this from are was were have has had not but all can will its "
  + "och det som för med till från inte har var den ett").split(" "));
const ABBREV = new Set(["dr", "mr", "mrs", "ms", "prof", "sr", "jr", "vs", "etc", "e.g", "i.e"]);

const asText = v => (typeof v === "string" ? v : "");
const bounded = (text, max) => {
  const clean = redactAuditText(text).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}… [truncated ${clean.length - max} chars]` : clean;
};

function firstSentence(clean) {
  const text = clean.trim();
  for (let i = 0; i < text.length; i++) {
    if (!".!?".includes(text[i])) continue;
    const next = text[i + 1];
    if (next !== undefined && !/[\s"')\]]/.test(next)) continue; // 3.14, evil.example
    const prevWord = (text.slice(0, i).match(/[\p{L}.]+$/u)?.[0] ?? "").toLowerCase();
    if (text[i] === "." && (ABBREV.has(prevWord) || /^[a-zåäö]$/.test(prevWord))) continue;
    return bounded(text.slice(0, i + 1), MAX_SENTENCE);
  }
  return bounded(text, MAX_SENTENCE);
}

export function analyzeText(text) {
  // Redact before measuring: secrets must not become terms or quotes.
  const clean = redactAuditText(sanitizePageText(asText(text)).text);
  const words = clean.match(/[\p{L}\p{N}']+/gu) ?? [];
  const counts = new Map();
  for (const w of words) {
    const t = w.toLowerCase();
    if (t.length > 2 && !STOPWORDS.has(t) && t !== "redacted" && !/^\p{N}+$/u.test(t))
      counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const topTerms = [...counts.entries()].map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0)).slice(0, 5);
  return { words: words.length,
    readingMinutes: words.length ? Math.ceil(words.length / 200) : 0,
    topTerms, firstSentence: firstSentence(clean) };
}

// Whole-word mode detection; earliest mention wins. Substrings inside
// other words ("unexplained", "factuality") must not switch modes.
function detectMode(message) {
  const m = message.toLowerCase();
  const hits = [["compare", /\bcompare\b/], ["fact-check", /\bfact[-\s]?check\b/],
    ["explain", /\bexplain\b/], ["summarize", /\bsummar(?:ize|ise|y)\b/]]
    .map(([mode, re]) => [mode, m.search(re)]).filter(([, i]) => i >= 0)
    .sort((a, b) => a[1] - b[1]);
  return hits[0]?.[0] ?? "ask";
}

// D15: source label is origin+path only — a reply persisted in chat
// must not copy the tab URL's query (search terms/tokens) or userinfo.
const sourceOf = tab => {
  const url = asText(tab?.url);
  if (!url) return "unknown source";
  if (url === "about:blank") return url;
  try { const u = new URL(url); return bounded(u.origin + u.pathname, MAX_SOURCE); }
  catch { return "unknown source"; }
};
const termsOf = a => a.topTerms.map(t => `${t.term}×${t.count}`).join(", ") || "none";

export function localReply(input) {
  const { message, tab, tabs, cloudEnabled } = (input && typeof input === "object") ? input : {};
  const msg = asText(message);
  const mode = detectMode(msg);
  // Strictly boolean: a truthy string like "false" must never read as ON.
  const cloud = cloudEnabled === true
    ? "Cloud opt-in ON but no cloud model connected in this build." : "cloud OFF";

  if (mode === "compare") {
    const list = Array.isArray(tabs) ? tabs : [];
    const rows = list.slice(0, MAX_COMPARE_TABS).map(t => {
      if (!t || typeof t !== "object") return "UNVERIFIED invalid tab entry";
      const label = `${bounded(asText(t.title), MAX_TITLE) || "Untitled tab"} (${sourceOf(t)})`;
      if (!asText(t.pageText).trim()) return `${label}: UNVERIFIED no page text`;
      const a = analyzeText(t.pageText);
      return a.words ? `${label}: ${a.words} words, top ${a.topTerms.map(x => x.term).join(",") || "none"}`
        : `${label}: UNVERIFIED no readable page text`;
    });
    if (list.length > MAX_COMPARE_TABS)
      rows.push(`… ${list.length - MAX_COMPARE_TABS} more tabs not shown`);
    return `Local compare (no AI model, ${cloud}):\n${rows.join("\n") || "No tabs."}`;
  }

  const pageText = asText(tab?.pageText);
  const a = analyzeText(pageText);
  if (!a.words) {
    const why = pageText.trim()
      ? "no readable page text remained after sanitizing"
      : `I cannot read ${sourceOf(tab)} cross-origin`;
    return `No AI model connected (local shell, ${cloud}). UNVERIFIED: ${why}, `
      + `so I will not invent a ${mode} answer. Paste page text and I will measure it locally. `
      + `You asked: "${bounded(msg, MAX_ECHO)}"`;
  }
  if (mode === "fact-check")
    return `Local fact-check limits (no AI model, ${cloud}): cannot verify claims against sources offline. `
      + `Measured ${a.words} words; claims need source check. First sentence: "${a.firstSentence}" `
      + `Top terms: ${termsOf(a)}. Source: ${sourceOf(tab)}`;
  if (mode === "explain")
    return `Local explain (no AI model, ${cloud}): cannot explain meaning without a model; `
      + `most frequent measured terms: ${a.topTerms.map(t => t.term).join(", ") || "none"}. `
      + `${a.words} words, ~${a.readingMinutes} min read. Opening: "${a.firstSentence}" Source: ${sourceOf(tab)}`;
  const limit = mode === "summarize"
    ? "Measured extract only, not a semantic summary."
    : "Measured extract only; no model to answer from meaning.";
  return `Local measured ${mode} (no AI model, ${cloud}): ${a.words} words, ~${a.readingMinutes} min read. `
    + `First sentence: "${a.firstSentence}" Top terms: ${termsOf(a)}. Source: ${sourceOf(tab)} ${limit}`;
}
