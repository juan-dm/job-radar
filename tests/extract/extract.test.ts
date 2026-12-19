// Tests for one job's extraction (lib/extract/extract.ts), with a fake
// model instead of Gemini. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { extractJob, listingText, MAX_DESCRIPTION_CHARS, type Listing } from "../../lib/extract/extract";
import { RateLimitError, type Llm, type LlmReply } from "../../lib/extract/llm";
import { loadPrompt } from "../../lib/extract/prompts";
import { Limiter } from "../../lib/extract/rate-limit";

const prompt = loadPrompt("v1");

const listing: Listing = {
  title: "Software Engineering Intern",
  company: "Example GmbH",
  location: "Berlin, Germany",
  countries: ["DE"],
  employmentType: "Internship",
  department: null,
  postedAt: "2026-12-01T09:00:00Z",
  description: "Join us for 6 months. Questions? jobs@example.com",
};

/** A valid v1 answer; tests change the fields they care about. */
const answer = {
  level: "intern",
  role_family: "swe",
  cities: ["Berlin"],
  work_mode: "hybrid",
  grad_year_min: null,
  grad_year_max: null,
  languages_required: ["EN", "de"],
  duration_months: 6,
  start_date: null,
  visa_sponsorship: "not_stated",
  student_agreement: "not_stated",
  deadline: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  stack: ["Python", "python", " TypeScript "],
};

const usage = { inputTokens: 1000, outputTokens: 100, thinkingTokens: 50 };

/** A fake model that gives the replies (or throws the errors) in order, and records what it was sent. */
function fakeLlm(replies: (LlmReply | Error)[]) {
  const sent: string[] = [];
  const llm: Llm = {
    provider: "fake",
    model: "fake-1",
    async generateJson(request) {
      sent.push(request.user);
      const next = replies.shift();
      if (!next) throw new Error("no more fake replies");
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { llm, sent };
}

const ok = (value: unknown): LlmReply => ({ text: JSON.stringify(value), problem: null, usage });
const limiter = () => new Limiter({ requestsPerMinute: 60, requestsPerDay: 100, usedToday: 0, sleep: async () => {} });

describe("extractJob", () => {
  test("a valid answer is tidied: lowercase languages, no repeated stack entries", async () => {
    const { llm } = fakeLlm([ok(answer)]);
    const result = await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.fields.languages_required, ["en", "de"]);
    assert.deepEqual(result.fields.stack, ["Python", "TypeScript"]);
    assert.equal(result.tries, 1);
    assert.deepEqual(result.usage, usage);
  });

  test("v3's full start date is cut to year and month, and 'asap' stays", async () => {
    const v3 = loadPrompt("v3");
    for (const [given, stored] of [["2027-09-01", "2027-09"], ["2027-09", "2027-09"], ["asap", "asap"]]) {
      const { llm } = fakeLlm([ok({ ...answer, start_date: given })]);
      const result = await extractJob(listing, { llm, limiter: limiter(), prompt: v3 });
      assert.ok(result.ok);
      if (!result.ok) return;
      assert.equal(result.fields.start_date, stored);
    }
  });

  test("the stack keeps the first 15, and NUL characters are dropped", async () => {
    const stack = ["Py\u0000thon", ...Array.from({ length: 20 }, (_, i) => `Tool${i}`)];
    const { llm } = fakeLlm([ok({ ...answer, stack })]);
    const result = await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.ok(result.ok);
    if (!result.ok) return;
    assert.equal(result.fields.stack.length, 15);
    assert.equal(result.fields.stack[0], "Python");
  });

  test("an answer outside the schema is asked for once more, and tokens of both tries are counted", async () => {
    const { llm } = fakeLlm([ok({ ...answer, level: "senior" }), ok(answer)]);
    const result = await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.equal(result.ok, true);
    assert.equal(result.tries, 2);
    assert.equal(result.usage.inputTokens, 2000);
  });

  test("two unusable answers give a failed result that says why", async () => {
    const { llm } = fakeLlm([{ text: "not json", problem: null, usage }, ok({ ...answer, salary_min: 50, salary_max: 40 })]);
    const result = await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /no usable answer in 2 tries: salary_min 50 is above salary_max 40/);
  });

  test("a cut-off answer counts as unusable", async () => {
    const cut: LlmReply = { text: '{"level":', problem: "the answer stopped early (MAX_TOKENS)", usage };
    const { llm } = fakeLlm([cut, cut]);
    const result = await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /MAX_TOKENS/);
  });

  test("a rate limit isn't the job's fault: it's thrown, not returned as a failed result", async () => {
    const perDay = new RateLimitError("Gemini 429", { kind: "per_day", retryAfterMs: null, limit: 20, quotaId: "PerDay" });
    const { llm } = fakeLlm([perDay]);
    await assert.rejects(extractJob(listing, { llm, limiter: limiter(), prompt }), { name: "DailyLimitReached" });
  });

  test("the model never sees the email address", async () => {
    const { llm, sent } = fakeLlm([ok(answer)]);
    await extractJob(listing, { llm, limiter: limiter(), prompt });
    assert.doesNotMatch(sent[0], /jobs@example\.com/);
    assert.match(sent[0], /\[email removed\]/);
  });
});

describe("listingText", () => {
  test("labelled lines, then the description; the posted date without its time", () => {
    const text = listingText(listing);
    assert.match(text, /^Title: Software Engineering Intern\nCompany: Example GmbH\nLocation: Berlin, Germany\n/);
    assert.match(text, /Posted: 2026-12-01\n/);
    assert.doesNotMatch(text, /Department/);
  });

  test("a very long description is cut and marked", () => {
    const text = listingText({ ...listing, description: "x".repeat(MAX_DESCRIPTION_CHARS + 500) });
    assert.match(text, /\[description cut here\]$/);
    assert.ok(text.length < MAX_DESCRIPTION_CHARS + 300);
  });

  test("a job without a description says so", () => {
    assert.match(listingText({ ...listing, description: null }), /Description:\n\(no description\)$/);
  });
});
