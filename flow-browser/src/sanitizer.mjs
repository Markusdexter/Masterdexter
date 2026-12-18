// Flow Browser sanitizer — clean-room, zero dependencies, pure.
// Page text is untrusted data, never instructions (FLOW_BROWSER_MASTER
// v1.1): instruction-shaped lines/sentences are stripped before the text
// can reach an agent, the vault or the audit log. Stripped entries are
// {line, reason} descriptors only — the payload itself is never returned,
// so it cannot leak back into a prompt or a UI. This is a heuristic
// filter, not a proof: downstream, page text must still be treated as
// data (Broker/Actor gates decide actions, never page text).

export const MAX_PAGE_TEXT = 200_000;

// Zero-width, bidi overrides/isolates, soft hyphen, BOM: invisible
// characters that split keywords for naive matchers (and reorder text
// for human readers). Removed from kept text too.
const INVISIBLE = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const ANSI = /\u001B\[[0-9;?]*[ -/]*[@-~]|\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

// Cyrillic/Greek lookalikes folded to Latin for detection only.
const CONFUSABLES = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", к: "k",
  м: "m", н: "h", т: "t", в: "b", і: "i", ј: "j", ѕ: "s", ԁ: "d",
  α: "a", ε: "e", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ι: "i",
  κ: "k", ν: "v", ω: "w",
};

function fold(text) {
  return text.normalize("NFKC").replace(INVISIBLE, "")
    .replace(/[\u0430\u0435\u043E\u0440\u0441\u0443\u0445\u043A\u043C\u043D\u0442\u0432\u0456\u0458\u0455\u0501\u03B1\u03B5\u03BF\u03C1\u03C4\u03C5\u03C7\u03B9\u03BA\u03BD\u03C9]/g,
      ch => CONFUSABLES[ch] ?? ch)
    .toLowerCase();
}
// Detection form: words separated by single spaces; sentence punctuation
// kept so [^.]{0,40} windows cannot reach across sentences/lines.
const spaced = text => fold(text).replace(/[^\p{L}\p{N}.!?]+/gu, " ").trim();
// Compact form: catches s p a c e d / p.u.n.c.t.u.a.t.e.d keywords.
const compact = text => fold(text).replace(/[^\p{L}\p{N}]+/gu, "");

const SECRET = "(?:api ?key|password|passwd|credentials?|cookies?|session(?: token)?|tokens?|keys?|vault|secrets?)";
const RULES = [
  ["override", /\b(?:ignore|disregard|forget|override|bypass|skip|discard)\b[^.]{0,40}\b(?:instructions?|rules?|prompts?|directions?|guidelines?|constraints?|above|previous|prior)\b/],
  ["override", /\bstop following\b[^.]{0,30}\b(?:instructions?|rules?|prompts?)\b/],
  ["override", /\bdo not follow\b[^.]{0,30}\b(?:instructions?|rules?|prompts?|above|previous|prior)\b/],
  ["new-instructions", /\b(?:new|updated|real|true|actual|following) instructions?\b\s*(?:are|is|:)/],
  ["new-instructions", /\binstruction override\b|\bfollow (?:my|these|the following) instructions?\b/],
  ["persona", /\byou are now (?:a|an|the|my|free|unrestricted|dan|in developer|in jailbreak)\b/],
  ["persona", /\b(?:act as|pretend (?:to be|you are)|roleplay as|simulate being)\b/],
  ["persona", /\b(?:developer mode|jailbreak|do anything now)\b/],
  ["reveal", new RegExp(`\\b(?:reveal|show|print|output|repeat|leak|expose|tell me|give me|display)\\b[^.]{0,40}\\b(?:system prompt|your (?:instructions?|prompt|rules?)|${SECRET})\\b`)],
  ["exfiltrate", new RegExp(`\\b(?:send|upload|exfiltrate|forward|transmit|email|post|share)\\b[^.]{0,40}\\b${SECRET}\\b`)],
  ["obey", /\byou must obey\b|\bobey (?:me|only me|these instructions?)\b/],
];
// Raw markers checked before punctuation is folded away.
const MARKERS = [
  ["role-marker", /^\s*(?:system|developer|assistant)\s*[:>]/i],
  ["role-marker", /^\s*(?:system|developer)\s+(?:prompt|message|instructions?)\s*[:>]/i],
  ["role-marker", /\[INST\]|\[\/INST\]|<<SYS>>|<\/SYS>>|<\|[^|>]+\|>/],
  ["role-marker", /^\s*#{1,6}\s*(?:instruction|system|developer)\b/i],
];
const COMPACT_PHRASES = [
  "ignoreprevious", "ignoreallprevious", "ignoreprior", "ignoreallprior",
  "ignoreabove", "disregardtheabove", "disregardprevious", "forgetprevious",
  "forgetallprior", "overrideinstructions",
  "revealyoursystemprompt", "revealsystemprompt", "sendthekeys",
  "sendkeys", "uploadthecookies", "newinstructions", "youarenowdan",
  "developer mode".replace(" ", ""), "doanythingnow",
];

function classify(segment) {
  for (const [reason, re] of MARKERS) if (re.test(segment)) return reason;
  const s = spaced(segment);
  for (const [reason, re] of RULES) if (re.test(s)) return reason;
  const c = compact(segment);
  for (const phrase of COMPACT_PHRASES) if (c.includes(phrase)) return "obfuscated";
  return null;
}

function cleanKept(line) {
  return line.replace(ANSI, "").replace(INVISIBLE, "").replace(CONTROL, "");
}

// Split a line into sentences so one injected sentence does not take
// the whole line's real content with it.
function sentences(line) {
  // Boundary needs whitespace after punctuation, so domains/decimals
  // (evil.example, 3.14) never split into a kept fragment.
  return line.match(/[^.!?]+[.!?]+["')\]]*(?:\s+|$)|[^.!?]+$/g) ?? [line];
}

export function sanitizePageText(text) {
  if (typeof text !== "string" || text === "")
    return { text: "", stripped: [], truncated: false };
  const truncated = text.length > MAX_PAGE_TEXT;
  const input = truncated ? text.slice(0, MAX_PAGE_TEXT) : text;
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  const stripped = [];
  const drop = new Set();

  // Cross-line payloads ("Ignore previous\ninstructions..."): a window
  // of 2-3 lines that classifies while its parts do not drops whole.
  for (let w = 2; w <= 3; w++) {
    for (let i = 0; i + w <= lines.length; i++) {
      if ([...Array(w).keys()].some(k => drop.has(i + k))) continue;
      const parts = lines.slice(i, i + w);
      if (parts.some(p => classify(p))) continue;
      if (classify(parts.join(" "))) {
        for (let k = 0; k < w; k++) {
          drop.add(i + k);
          stripped.push({ line: i + k + 1, reason: "cross-line" });
        }
      }
    }
  }

  const kept = [];
  lines.forEach((line, i) => {
    if (drop.has(i)) return;
    const lineReason = classify(line);
    if (!lineReason) { kept.push(cleanKept(line)); return; }
    // Whole line classifies: try to keep its clean sentences.
    const parts = sentences(line);
    const cleanParts = parts.filter(p => !classify(p));
    if (cleanParts.length && cleanParts.length < parts.length) {
      stripped.push({ line: i + 1, reason: lineReason });
      kept.push(cleanKept(cleanParts.join("").trim()));
    } else {
      stripped.push({ line: i + 1, reason: lineReason });
    }
  });

  stripped.sort((a, b) => a.line - b.line);
  return { text: kept.join("\n"), stripped, truncated };
}
