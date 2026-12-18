// Hour-07 oracle: local-AI measured reply limits. No model is connected,
// so replies may only report measured facts, must say so, and must never
// crash, leak credentials, echo unbounded input, or claim meaning.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeText, localReply, MAX_COMPARE_TABS } from "../src/localai.mjs";
import * as core from "../src/core.mjs";

const TAB = { title: "T", url: "https://example.com/", pageText: "Alpha beta gamma. Delta epsilon zeta eta theta." };

test("presence: core re-exports the strict localai module", () => {
  assert.equal(core.localReply, localReply);
  assert.equal(core.analyzeText, analyzeText);
});

test("efficacy: measured values, stopwords are not a topic", () => {
  const a = analyzeText("the the the and and for for with with alpha alpha beta.");
  assert.equal(a.words, 12);
  assert.deepEqual(a.topTerms.map(t => t.term), ["alpha", "beta"]);
  const r = localReply({ message: "explain", tab: { ...TAB, pageText: "the the the and and alpha." } });
  assert.doesNotMatch(r, /this text is about/);
  assert.match(r, /most frequent measured terms: alpha/);
  assert.match(r, /cannot explain meaning without a model/);
});

test("efficacy: first sentence survives abbreviations and decimals", () => {
  const a = analyzeText("Dr. Smith paid 3.14 dollars today. Next sentence here.");
  assert.equal(a.firstSentence, "Dr. Smith paid 3.14 dollars today.");
  assert.equal(analyzeText("").words, 0);
  assert.equal(analyzeText("one two three.").readingMinutes, 1);
});

test("leak: credentials never reach reply, quote, source or top terms", () => {
  const r = localReply({ message: "summarize password=hunter2", tab: {
    url: "https://user:hunter2@example.com/?token=abc123",
    pageText: "The password=hunter2 is here. Bearer xyz789 follows now." } });
  assert.doesNotMatch(r, /hunter2|abc123|xyz789/);
  assert.match(r, /\[redacted\]/);
  const echo = localReply({ message: "hi token=abc123", tab: { url: "https://e.com/", pageText: "" } });
  assert.doesNotMatch(echo, /abc123/);
});

test("fail-closed: garbage shapes never throw, never invent", () => {
  for (const input of [undefined, null, {}, { message: 42, tab: "x", tabs: "y" },
    { message: "summarize", tab: { pageText: 123 } },
    { message: "compare", tabs: [null, 7, { pageText: [] }] }]) {
    const r = localReply(input);
    assert.equal(typeof r, "string");
    assert.match(r, /no AI model|No AI model/);
    assert.doesNotMatch(r, /undefined|NaN|\[object/);
  }
  assert.deepEqual(analyzeText(123), { words: 0, readingMinutes: 0, topTerms: [], firstSentence: "" });
});

test("cloud is strictly boolean true; string 'false' stays OFF", () => {
  const off = localReply({ message: "hi", tab: TAB, cloudEnabled: "false" });
  assert.match(off, /cloud OFF/);
  const on = localReply({ message: "hi", tab: TAB, cloudEnabled: true });
  assert.match(on, /Cloud opt-in ON but no cloud model connected in this build/);
});

test("bounded: message echo and compare rows are capped with counts", () => {
  const echo = localReply({ message: "x".repeat(100_000), tab: { url: "https://e.com/", pageText: "" } });
  assert.ok(echo.length < 1000, `echo bounded, got ${echo.length}`);
  assert.match(echo, /truncated/);
  const tabs = Array.from({ length: 25 }, (_, i) => ({ title: `T${i}`, url: "https://e.com/", pageText: "alpha beta gamma." }));
  const cmp = localReply({ message: "compare tabs", tabs });
  assert.equal(cmp.split("\n").filter(l => l.includes("words")).length, MAX_COMPARE_TABS);
  assert.match(cmp, /15 more tabs not shown/);
});

test("mode detection is word-boundary, not substring", () => {
  const ask = localReply({ message: "unexplained factuality incomparable", tab: TAB });
  assert.match(ask, /^Local measured ask/);
  assert.match(localReply({ message: "fact check this", tab: TAB }), /^Local fact-check limits/);
  assert.match(localReply({ message: "summarise this", tab: TAB }), /^Local measured summarize/);
});

test("whitespace page text is UNVERIFIED; missing source is named honestly", () => {
  const cmp = localReply({ message: "compare", tabs: [{ title: "T", url: "https://e.com/", pageText: "   " }] });
  assert.match(cmp, /UNVERIFIED no page text/);
  const r = localReply({ message: "summarize", tab: { pageText: "alpha beta gamma." } });
  assert.match(r, /Source: unknown source/);
  const empty = localReply({ message: "hello", tab: { url: "https://example.com/", pageText: "" } });
  assert.match(empty, /No AI model connected/);
  assert.match(empty, /UNVERIFIED/);
});

test("summarize/ask wording: measured extract, min read, not a semantic summary", () => {
  const r = localReply({ message: "summarize", tab: TAB });
  assert.match(r, /^Local measured summarize \(no AI model, cloud OFF\): 8 words, ~1 min read\. First sentence: "Alpha beta gamma\."/);
  assert.match(r, /not a semantic summary/);
});

test("bounded cost: 100k single-word input is not quadratic", () => {
  const t0 = Date.now();
  assert.equal(analyzeText("x".repeat(100_000)).words, 1);
  localReply({ message: "x".repeat(100_000), tab: { url: "https://e.com/", pageText: "" } });
  assert.ok(Date.now() - t0 < 10_000, `took ${Date.now() - t0}ms`);
});
