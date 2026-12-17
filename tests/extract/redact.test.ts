// Tests for lib/extract/redact.ts: contact details go, job facts stay.
// Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { redact } from "../../lib/extract/redact";

describe("redact", () => {
  test("removes email addresses", () => {
    assert.equal(redact("Write to anna.schmidt+jobs@example.co.uk today"), "Write to [email removed] today");
  });

  test("removes international phone numbers", () => {
    assert.equal(redact("Call +44 20 7946 0958."), "Call [phone removed].");
    assert.equal(redact("Ruf an: +49 (0)30 1234567"), "Ruf an: [phone removed]");
    assert.equal(redact("ou le 0033 1 23 45 67 89"), "ou le [phone removed]");
  });

  test("removes labelled phone numbers in each language", () => {
    assert.equal(redact("Tel.: 089 1234 567"), "[phone removed]");
    assert.equal(redact("Telefon 030 123456"), "[phone removed]");
    assert.equal(redact("Téléphone : 01 23 45 67 89"), "[phone removed]");
    assert.equal(redact("Teléfono: 912 345 678"), "[phone removed]");
  });

  test("keeps salaries, dates, years of experience and graduation years", () => {
    const text = "€45,000 - €55,000 per year. Start 01.09.2027. 0-2 years. Graduating 2027/2028. Ref 2026-123456.";
    assert.equal(redact(text), text);
  });
});
