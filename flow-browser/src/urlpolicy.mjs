// Flow Browser URL/address policy — clean-room, zero dependencies, pure.
// Deny-by-default: only https, http (warned), about:blank, and file:///
// with explicit opt-in may navigate from the address bar. Everything else
// (javascript:, data:, blob:, vbscript:, chrome:, view-source:, ftp:, ws:,
// mailto:, intent:, unknown schemes) is refused, including tab/newline/
// leading-control obfuscation that WHATWG URL parsing would otherwise hide.
//
// Warning codes: insecure-http, credentials-in-url, idn,
// possible-homograph, localhost, private-network, local-file,
// trackers-stripped, sensitive-params-stripped.
// Credentials in a URL are stripped and never echoed in any result field.
// D16: secret-bearing query/fragment parameters (token/password/secret/
// api-key/auth/session family) are stripped the same way, with a warning,
// so they never reach history, persistence, the address bar or audit.
// Ordinary parameters (id, page, author, tokenizer, ...) are preserved
// byte-for-byte; a signed link that needs its token will not work here —
// that breakage is disclosed by the warning, never silent.
// Tracker stripping removes exactly TRACKER_PARAMS plus any utm_* key
// (case-insensitive); all other query segments are preserved byte-for-byte
// in original order, so signed/functional parameters are untouched.
// Localhost (*.localhost, 127.0.0.0/8, ::1, incl. 0x/decimal/octal forms
// after URL normalization) defaults to http (secure context, no warning).
// Private/link-local IPs navigate when the user types them but are flagged;
// agentFetchDecision() denies localhost/private/non-https for the Actor.

export const ALLOWED_ABOUT = Object.freeze(["about:blank"]);

export const TRACKER_PARAMS = Object.freeze([
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid",
  "twclid", "ttclid", "li_fat_id", "igshid", "mc_cid", "mc_eid", "_ga",
  "_gl", "hsa_acc", "hsa_cam", "hsa_grp", "hsa_ad", "hsa_src", "hsa_tgt",
  "hsa_kw", "hsa_mt", "hsa_net", "hsa_ver", "vero_id", "wickedid",
  "oly_anon_id", "oly_enc_id", "__s", "rb_clickid", "s_cid", "mkt_tok",
  "trk_contact", "trk_msg", "trk_module", "trk_sid", "pk_campaign",
  "pk_kwd", "piwik_campaign", "piwik_kwd", "mtm_campaign", "mtm_keyword",
  "mtm_source", "mtm_medium", "mtm_content", "mtm_cid", "mtm_group",
  "mtm_placement", "spm", "scm", "ef_id", "s_kwcid",
  // utm_source/utm_medium/utm_campaign/utm_term/utm_content/utm_id and any
  // other utm_* key are stripped by prefix rule, not listed individually.
]);
const TRACKER_SET = new Set(TRACKER_PARAMS);
const isTrackerKey = key => {
  const k = key.toLowerCase();
  return k.startsWith("utm_") || TRACKER_SET.has(k);
};

const MAX_INPUT = 8192;
const refuse = reason => ({ ok: false, action: "refuse", reason, warnings: [] });

// --- Punycode decode (RFC 3492), pure JS so this runs in browser + Node ---
function punycodeDecodeLabel(label) {
  const input = label.slice(4); // strip "xn--"
  const output = [];
  const lastDelim = input.lastIndexOf("-");
  let idx = 0;
  if (lastDelim >= 0) {
    for (const ch of input.slice(0, lastDelim)) output.push(ch.codePointAt(0));
    idx = lastDelim + 1;
  }
  let n = 128, i = 0, bias = 72;
  const digit = c => c >= 97 && c <= 122 ? c - 97
    : c >= 65 && c <= 90 ? c - 65
    : c >= 48 && c <= 57 ? c - 48 + 26 : -1;
  const adapt = (delta, numPoints, first) => {
    delta = first ? Math.floor(delta / 700) : delta >> 1;
    delta += Math.floor(delta / numPoints);
    let k = 0;
    while (delta > 455) { delta = Math.floor(delta / 35); k += 36; }
    return k + Math.floor(36 * delta / (delta + 38));
  };
  while (idx < input.length) {
    const oldi = i;
    let w = 1;
    for (let k = 36; ; k += 36) {
      if (idx >= input.length) throw new Error("bad punycode");
      const d = digit(input.charCodeAt(idx++));
      if (d < 0) throw new Error("bad punycode");
      i += d * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (d < t) break;
      w *= 36 - t;
    }
    const len = output.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff) throw new Error("bad punycode");
    output.splice(i, 0, n);
    i++;
  }
  return String.fromCodePoint(...output);
}

export function displayHostFor(asciiHost) {
  const host = String(asciiHost ?? "").replace(/^\[|\]$/g, "");
  if (!host.includes("xn--")) return host;
  return host.split(".").map(label => {
    if (!label.toLowerCase().startsWith("xn--")) return label;
    try {
      const decoded = punycodeDecodeLabel(label.toLowerCase());
      // Reject empty/control/separator decodings: show ascii, never invent.
      return decoded && !/[\x00-\x20./\\@:]/.test(decoded) ? decoded : label;
    } catch { return label; }
  }).join(".");
}

function mixedScript(displayHost) {
  const scriptsOf = ch => {
    const c = ch.codePointAt(0);
    if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) ||
        (c >= 0xc0 && c <= 0x24f)) return "latin";
    if (c >= 0x400 && c <= 0x4ff) return "cyrillic";
    if (c >= 0x370 && c <= 0x3ff) return "greek";
    return null;
  };
  return displayHost.split(".").some(label => {
    const seen = new Set([...label].map(scriptsOf).filter(Boolean));
    return seen.size > 1;
  });
}

// --- Host classification ---
const bareHost = h => String(h ?? "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");

function ipv4Parts(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every(p => p <= 255) ? parts : null;
}

function mappedIpv4(host) { // ::ffff:a.b.c.d or URL-normalized ::ffff:7f00:1
  const m = /^::ffff:(.+)$/.exec(host);
  if (!m) return null;
  if (ipv4Parts(m[1])) return ipv4Parts(m[1]);
  const h = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(m[1]);
  if (!h) return null;
  const hi = parseInt(h[1], 16), lo = parseInt(h[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255];
}

export function isLocalhostHost(host) {
  const h = bareHost(host);
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "::1") return true;
  const v4 = ipv4Parts(h) ?? mappedIpv4(h);
  return !!v4 && v4[0] === 127;
}

export function isPrivateIpHost(host) {
  const h = bareHost(host);
  const v4 = ipv4Parts(h) ?? mappedIpv4(h);
  if (v4) {
    const [a, b] = v4;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0;
  }
  if (h.includes(":")) { // IPv6 literal
    if (h === "::1" || h === "::") return true;
    const first = parseInt(h.split(":")[0] || "0", 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80; // fc00::/7, fe80::/10
  }
  return false;
}

// --- Tracker stripping (raw query surgery; other segments byte-preserved) ---
export function stripTrackerParams(urlString) {
  let u;
  try { u = new URL(String(urlString)); } catch { return { url: String(urlString), stripped: [] }; }
  if (!u.search) return { url: u.href, stripped: [] };
  const kept = [], stripped = [];
  for (const segment of u.search.slice(1).split("&")) {
    const rawKey = segment.split("=")[0];
    let key = rawKey;
    try { key = decodeURIComponent(rawKey.replace(/\+/g, " ")); } catch { /* keep raw */ }
    if (isTrackerKey(key)) stripped.push(key); else kept.push(segment);
  }
  u.search = kept.length ? `?${kept.join("&")}` : "";
  return { url: u.href, stripped };
}

// --- Sensitive-parameter stripping (D16, raw segment surgery) ---
const SENSITIVE_KEYS = new Set(["token", "auth", "password", "passwd",
  "secret", "apikey", "session", "sessionid", "privatekey",
  "credential", "credentials"]);
const isSensitiveKey = key => {
  const k = String(key).toLowerCase().replace(/[-_]/g, "");
  return SENSITIVE_KEYS.has(k) || k.endsWith("token") ||
    k.endsWith("secret") || k.endsWith("password") || k.endsWith("apikey");
};
function stripSegments(paramString, isBad) {
  const kept = [], stripped = [];
  for (const segment of paramString.split("&")) {
    const rawKey = segment.split("=")[0];
    let key = rawKey;
    try { key = decodeURIComponent(rawKey.replace(/\+/g, " ")); } catch { /* keep raw */ }
    if (segment.includes("=") && isBad(key)) stripped.push(key);
    else kept.push(segment);
  }
  return { kept, stripped };
}
export function stripSensitiveParams(urlString) {
  let u;
  try { u = new URL(String(urlString)); } catch { return { url: String(urlString), stripped: [] }; }
  const stripped = [];
  if (u.search) {
    const r = stripSegments(u.search.slice(1), isSensitiveKey);
    stripped.push(...r.stripped);
    u.search = r.kept.length ? `?${r.kept.join("&")}` : "";
  }
  if (u.hash.length > 1 && u.hash.includes("=")) {
    const r = stripSegments(u.hash.slice(1), isSensitiveKey);
    stripped.push(...r.stripped);
    u.hash = r.kept.length ? `#${r.kept.join("&")}` : "";
  }
  return { url: u.href, stripped };
}
// Clean a stored URL for display/persistence: userinfo + sensitive
// params removed. Returns null for anything not http/https/about:blank
// so callers can fail closed instead of rendering it.
export function redactUrlSecrets(urlString) {
  if (urlString === "about:blank") return urlString;
  let u;
  try { u = new URL(String(urlString)); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol) || !u.hostname) return null;
  u.username = ""; u.password = "";
  return stripSensitiveParams(u.href).url;
}

// --- Main entry ---
export function classifyAddress(input, options = {}) {
  const {
    allowFile = false, allowLocalhost = true, stripTrackers = true,
    searchTemplate = "https://duckduckgo.com/?q=%s",
  } = options ?? {};
  if (typeof input !== "string") return refuse("address must be text");
  if (input.length > MAX_INPUT) return refuse("address too long");
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(input)) return refuse("control characters not allowed");
  if (/[\u202a-\u202e\u2066-\u2069]/.test(input)) return refuse("bidi override characters not allowed");
  // WHATWG strips tab/LF/CR anywhere and leading C0/space; mirror that
  // before scheme detection so obfuscation cannot smuggle a scheme past us.
  const raw = input.replace(/[\t\r\n]/g, "").trim();
  if (!raw) return refuse("empty address");

  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(raw);
  const hostPortLike = schemeMatch &&
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\d+([/?#]|$)/.test(raw) &&
    (schemeMatch[1].includes(".") || schemeMatch[1].toLowerCase() === "localhost");
  const scheme = schemeMatch && !hostPortLike ? schemeMatch[1].toLowerCase() : null;

  if (scheme === "about") {
    return ALLOWED_ABOUT.includes(raw.toLowerCase())
      ? { ok: true, action: "navigate", url: "about:blank", displayUrl: "about:blank",
          scheme, host: "", warnings: [], strippedParams: [] }
      : refuse("about: page not allowed");
  }
  if (scheme === "file") {
    if (!allowFile) return refuse("file: URLs refused by default");
    let u; try { u = new URL(raw); } catch { return refuse("invalid file URL"); }
    if (u.hostname && u.hostname !== "localhost") return refuse("file: network host refused");
    return { ok: true, action: "navigate", url: u.href, displayUrl: u.href, scheme,
      host: u.hostname, warnings: ["local-file"], strippedParams: [] };
  }
  if (scheme && scheme !== "http" && scheme !== "https") {
    return refuse(`scheme not allowed: ${scheme}:`);
  }

  // Decide navigate vs search for scheme-less input.
  let candidate = raw;
  if (!scheme) {
    if (/^[/\\]{2}/.test(raw)) {
      candidate = `https://${raw.replace(/^[/\\]+/, "")}`;
    } else if (/\s/.test(raw)) {
      return searchResult(raw, searchTemplate);
    } else {
      const hostPart = raw.split(/[/?#]/)[0];
      const hostOnly = hostPart.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
      const labels = hostOnly.replace(/\.$/, "").split(".");
      const tld = labels[labels.length - 1] ?? "";
      const isDomain = labels.length >= 2 &&
        labels.every(l => /^[\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(l)) &&
        (/^[\p{L}]{2,}$/u.test(tld) || /^xn--/i.test(tld));
      const isIp = !!ipv4Parts(hostOnly) || hostOnly.includes(":");
      if (isLocalhostHost(hostOnly) || isIp) candidate = `http://${raw}`;
      else if (isDomain) candidate = `https://${raw}`;
      else return searchResult(raw, searchTemplate);
    }
  } else if (/\s/.test(raw)) {
    return refuse("spaces not allowed in URL");
  }

  let u;
  try { u = new URL(candidate); } catch { return refuse("invalid address"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") return refuse("scheme not allowed");
  if (!u.hostname) return refuse("missing host");
  if (u.port === "0") return refuse("port 0 not allowed");

  const warnings = [];
  const host = bareHost(u.hostname);
  const localhost = isLocalhostHost(host);
  const privateIp = isPrivateIpHost(host);
  if (localhost && !allowLocalhost) return refuse("localhost refused by policy");
  if (localhost) warnings.push("localhost");
  if (privateIp) warnings.push("private-network");
  if (u.protocol === "http:" && !localhost) warnings.push("insecure-http");

  const authority = candidate.split("://")[1]?.split(/[/?#]/)[0] ?? "";
  const removedCredentials = Boolean(u.username || u.password || authority.includes("@"));
  if (removedCredentials) {
    u.username = ""; u.password = "";
    warnings.push("credentials-in-url");
  }
  if (u.hostname.endsWith(".")) u.hostname = host; // canonical: no trailing dot

  let url = u.href, strippedParams = [];
  if (stripTrackers) {
    ({ url, stripped: strippedParams } = stripTrackerParams(url));
    if (strippedParams.length) warnings.push("trackers-stripped");
  }
  const sensitive = stripSensitiveParams(url);
  url = sensitive.url;
  if (sensitive.stripped.length) warnings.push("sensitive-params-stripped");

  const asciiHost = host;
  const displayHost = displayHostFor(asciiHost);
  if (asciiHost.includes("xn--")) warnings.push("idn");
  if (mixedScript(displayHost)) warnings.push("possible-homograph");

  return {
    ok: true, action: "navigate", url, displayUrl: url,
    scheme: u.protocol.slice(0, -1), host: asciiHost, asciiHost, displayHost,
    isLocalhost: localhost, isPrivateIp: privateIp,
    removedCredentials, strippedParams,
    strippedSensitiveParams: sensitive.stripped, warnings,
  };
}

function searchResult(query, template) {
  if (typeof template !== "string" || !template.startsWith("https://") || !template.includes("%s")) {
    return refuse("search template must be an https URL containing %s");
  }
  const url = template.replace("%s", encodeURIComponent(query));
  return { ok: true, action: "search", url, displayUrl: url, query,
    scheme: "https", warnings: [], strippedParams: [] };
}

// Actor/agent fetch gate: stricter than user navigation. https only, no
// credentials, never localhost/private/link-local (SSRF guard).
export function agentFetchDecision(urlString) {
  const deny = reason => ({ allowed: false, reason });
  let u;
  try { u = new URL(String(urlString)); } catch { return deny("invalid URL"); }
  if (u.protocol !== "https:") return deny("agent fetch is https only");
  if (u.username || u.password) return deny("credentials in URL");
  if (!u.hostname) return deny("missing host");
  if (isLocalhostHost(u.hostname)) return deny("localhost denied for agent");
  if (isPrivateIpHost(u.hostname)) return deny("private network denied for agent");
  return { allowed: true, reason: "public https" };
}

// hour-73: downloads refusal. The framed-page sandbox deliberately has
// no allow-downloads, so navigating the frame to a file download fails
// silently as a blank frame. Direct navigation whose URL *path* ends in
// a known non-renderable download extension is refused up front with
// the reason shown. This is an extension heuristic, labelled as such:
// the server decides by Content-Disposition/MIME, so a download served
// from an extension-less URL inside a framed page is still blocked by
// the sandbox (frame status says so), and a renderable type (pdf,
// html, images, text) is never refused here. Query/fragment mentions
// do not count. The result carries the extension only — never the URL,
// credentials, query or fragment.
export const DOWNLOAD_EXTENSIONS = Object.freeze([
  "zip", "tar", "gz", "tgz", "bz2", "xz", "zst", "7z", "rar",
  "exe", "msi", "dmg", "pkg", "deb", "rpm", "apk", "appimage",
  "iso", "img", "bin", "jar", "wasm",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp",
  "epub", "mobi",
]);
const DOWNLOAD_EXT_SET = new Set(DOWNLOAD_EXTENSIONS);
export function downloadRefusalFor(urlString) {
  let u;
  try { u = new URL(String(urlString ?? "")); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol)) return null;
  const last = u.pathname.split("/").pop() ?? "";
  const dot = last.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = last.slice(dot + 1).toLowerCase();
  if (!DOWNLOAD_EXT_SET.has(extension)) return null;
  return { download: true, extension,
    reason: `download refused: this address ends in .${extension}, which looks like a file download — this shell cannot download files (framed pages are sandboxed without downloads); open the site's page instead, or use a full browser for the file` };
}
