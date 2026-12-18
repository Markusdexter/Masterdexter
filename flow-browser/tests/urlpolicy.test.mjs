// Oracle for src/urlpolicy.mjs — written before implementation (RED first).
import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyAddress, stripTrackerParams, displayHostFor,
  isLocalhostHost, isPrivateIpHost, agentFetchDecision,
  TRACKER_PARAMS, ALLOWED_ABOUT,
} from "../src/urlpolicy.mjs";

const nav = (input, opts) => classifyAddress(input, opts);

test("https/http allowed; bare domain upgraded to https; http warned", () => {
  assert.equal(nav("https://example.com/a").url, "https://example.com/a");
  assert.equal(nav("example.com").url, "https://example.com/");
  assert.equal(nav("example.com/path?q=1#frag").url, "https://example.com/path?q=1#frag");
  const http = nav("http://example.com/");
  assert.equal(http.action, "navigate");
  assert.ok(http.warnings.includes("insecure-http"));
  assert.equal(nav("HTTPS://EXAMPLE.COM:443/A").url, "https://example.com/A");
  assert.equal(nav("//example.com/x").url, "https://example.com/x");
  assert.equal(nav("example.com.").url, "https://example.com/");
});

test("deny-by-default schemes refused, incl. obfuscated", () => {
  for (const bad of [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)",
    "java\nscript:alert(1)", "  javascript:alert(1)", "\x01javascript:alert(1)",
    "data:text/html,<script>1</script>", "data:,hello",
    "blob:https://example.com/1234", "vbscript:msgbox(1)",
    "chrome://settings", "view-source:https://example.com/",
    "ftp://example.com/file", "ws://example.com/", "wss://example.com/",
    "mailto:a@example.com", "tel:+123", "ssh://example.com/", "intent://x",
    "file:///etc/passwd", "file://host/share", "about:config", "about:flags",
  ]) {
    const r = nav(bad);
    assert.equal(r.action, "refuse", bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.url, undefined, bad);
  }
});

test("about:blank only; file only with explicit opt-in", () => {
  assert.deepEqual([...ALLOWED_ABOUT], ["about:blank"]);
  assert.equal(nav("about:blank").action, "navigate");
  assert.equal(nav("file:///home/user/doc.html").action, "refuse");
  const f = nav("file:///home/user/doc.html", { allowFile: true });
  assert.equal(f.action, "navigate");
  assert.ok(f.warnings.includes("local-file"));
});

test("credentials stripped, warned, never echoed anywhere", () => {
  const r = nav("https://alice:s3cr3t@example.com/account");
  assert.equal(r.action, "navigate");
  assert.equal(r.url, "https://example.com/account");
  assert.equal(r.removedCredentials, true);
  assert.ok(r.warnings.includes("credentials-in-url"));
  assert.ok(!JSON.stringify(r).includes("s3cr3t"));
  assert.ok(!JSON.stringify(r).includes("alice"));
  // userinfo host-spoof: real host is evil.example, trusted name is userinfo
  const spoof = nav("https://example.com@evil.example/");
  assert.equal(spoof.host, "evil.example");
  assert.ok(spoof.warnings.includes("credentials-in-url"));
});

test("tracker params stripped (documented list), others preserved in order", () => {
  const r = nav("https://example.com/p?utm_source=x&id=42&fbclid=abc&UTM_MEDIUM=y&gclid=z&id=43");
  assert.equal(r.url, "https://example.com/p?id=42&id=43");
  assert.deepEqual(r.strippedParams.sort(), ["UTM_MEDIUM", "fbclid", "gclid", "utm_source"]);
  for (const p of ["fbclid", "gclid", "msclkid", "mc_eid", "igshid", "_ga", "yclid", "twclid", "ttclid"])
    assert.ok(TRACKER_PARAMS.includes(p), p);
  // utm_* stripped by documented prefix rule, incl. invented utm_ keys
  assert.equal(nav("https://example.com/?utm_whatever=x&a=1").url, "https://example.com/?a=1");
  // functional params untouched; opt-out works
  assert.equal(nav("https://example.com/?ref=nav&page=2").url, "https://example.com/?ref=nav&page=2");
  assert.equal(nav("https://example.com/?utm_source=x", { stripTrackers: false }).url,
    "https://example.com/?utm_source=x");
  const s = stripTrackerParams("https://example.com/?utm_campaign=c&a=1");
  assert.equal(s.url, "https://example.com/?a=1");
  assert.deepEqual(s.stripped, ["utm_campaign"]);
});

test("search query vs URL discrimination", () => {
  for (const q of ["hello world", "example", "what is 3.14?", "a.b", "example.c", "3.14", "how to cook rice"]) {
    const r = nav(q);
    assert.equal(r.action, "search", q);
    assert.ok(r.url.startsWith("https://duckduckgo.com/?q="), q);
    assert.equal(r.query, q);
  }
  assert.equal(nav("hello world").url, "https://duckduckgo.com/?q=hello%20world");
  assert.equal(nav("example.com").action, "navigate");
  assert.equal(nav("sub.example.co.uk/path").action, "navigate");
  // custom template; template must be https or it is refused as config error
  assert.equal(nav("hi there", { searchTemplate: "https://search.example/?q=%s" }).url,
    "https://search.example/?q=hi%20there");
  assert.equal(nav("hi there", { searchTemplate: "http://search.example/?q=%s" }).action, "refuse");
});

test("localhost policy: http default, flagged, agent fetch denied", () => {
  for (const input of ["localhost", "localhost:3000/app", "http://localhost:8080/",
                       "127.0.0.1:5173", "http://127.1/", "http://0x7f000001/",
                       "http://2130706433/", "http://[::1]:3000/", "dev.localhost:3000"]) {
    const r = nav(input);
    assert.equal(r.action, "navigate", input);
    assert.equal(r.isLocalhost, true, input);
    assert.ok(r.url.startsWith("http://"), input);
    assert.ok(!r.warnings.includes("insecure-http"), input); // secure context
    assert.equal(agentFetchDecision(r.url).allowed, false, input);
  }
  assert.equal(isLocalhostHost("localhost"), true);
  assert.equal(isLocalhostHost("example.com"), false);
  assert.equal(isLocalhostHost("localhost.evil.example"), false);
  assert.equal(nav("localhost", { allowLocalhost: false }).action, "refuse");
});

test("private / link-local IPs flagged; public IP not; agent fetch denied", () => {
  for (const ip of ["10.0.0.5", "172.16.0.1", "172.31.255.1", "192.168.1.1",
                    "169.254.169.254", "[fe80::1]", "[fd00::1]", "[::ffff:7f00:1]"]) {
    const r = nav(`http://${ip}/`);
    assert.equal(r.action, "navigate", ip);
    assert.equal(r.isPrivateIp, true, ip);
    assert.ok(r.warnings.includes("private-network"), ip);
    assert.equal(agentFetchDecision(r.url).allowed, false, ip);
  }
  const pub = nav("https://8.8.8.8/");
  assert.equal(pub.isPrivateIp, false);
  assert.equal(isPrivateIpHost("172.32.0.1"), false); // just outside /12
  assert.equal(agentFetchDecision("https://example.com/").allowed, true);
  assert.equal(agentFetchDecision("http://example.com/").allowed, false); // agent: https only
  assert.equal(agentFetchDecision("file:///etc/passwd").allowed, false);
  assert.equal(agentFetchDecision("javascript:alert(1)").allowed, false);
});

test("IDN/punycode: ascii canonical, unicode display, both shown, homograph flag", () => {
  const r = nav("https://münchen.de/");
  assert.equal(r.url, "https://xn--mnchen-3ya.de/");
  assert.equal(r.asciiHost, "xn--mnchen-3ya.de");
  assert.equal(r.displayHost, "münchen.de");
  assert.ok(r.warnings.includes("idn"));
  const r2 = nav("https://xn--mnchen-3ya.de/path");
  assert.equal(r2.displayHost, "münchen.de");
  assert.equal(displayHostFor("xn--bcher-kva.example"), "bücher.example");
  assert.equal(displayHostFor("example.com"), "example.com");
  assert.equal(displayHostFor("xn--.example"), "xn--.example"); // degenerate: ascii shown
  // Cyrillic а mixed into Latin label = possible homograph
  const h = nav("https://pаypal.example/"); // а = U+0430
  assert.ok(h.warnings.includes("possible-homograph"), JSON.stringify(h));
});

test("hostile inputs refused or safely normalized, never crash", () => {
  for (const bad of ["", "   ", null, undefined, 42, {}, "https://", "https://:443/",
                     "https://example.com:0/", "https://example.com:99999/",
                     "https://exa mple.com/", "exam\u202Eple.com", "https://example.com/\x00",
                     "x".repeat(9000), "https://[::1", "://example.com"]) {
    const r = nav(bad);
    assert.equal(r.action, "refuse", String(bad).slice(0, 40));
    assert.equal(r.ok, false);
  }
  // backslash confusion normalized by URL parser to real host, not smuggled
  const bs = nav("https:\\\\example.com\\path");
  assert.equal(bs.host, "example.com");
  // percent-encoded host decodes to real host
  assert.equal(nav("https://%65xample.com/").host, "example.com");
});

test("determinism + metamorphic: re-classifying output is a fixed point", () => {
  for (const input of ["example.com/a?utm_source=x&b=1", "https://user:pw@example.com/",
                       "localhost:3000", "https://münchen.de/", "http://192.168.0.1/x?gclid=y"]) {
    const once = nav(input);
    const twice = nav(once.url);
    assert.equal(twice.url, once.url, input);
    assert.deepEqual(nav(input), once, input); // deterministic
  }
});

test("presence/efficacy: every result carries action+warnings; no silent pass-through", () => {
  for (const input of ["example.com", "hello world", "javascript:x", "about:blank"]) {
    const r = nav(input);
    assert.ok(["navigate", "search", "refuse"].includes(r.action));
    assert.ok(Array.isArray(r.warnings));
    if (r.action === "refuse") assert.ok(typeof r.reason === "string" && r.reason.length > 0);
  }
});
