// Tests for lib/crawler/text.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { decodeEntities, htmlToText, isoDate, joinTexts, textOrNull } from "../../lib/crawler/text";

describe("decodeEntities", () => {
  test("decodes named, numeric and accented escapes", () => {
    assert.equal(decodeEntities("H&amp;M &lt;3 &quot;ok&quot; &#39;x&#x27;"), `H&M <3 "ok" 'x'`);
    assert.equal(decodeEntities("M&uuml;nchen, Gen&egrave;ve, Espa&ntilde;a, Fran&ccedil;ais"), "München, Genève, España, Français");
    assert.equal(decodeEntities("&euro;50k &ndash; &rsquo;"), "€50k – ’");
  });
  test("decodes once, so an escaped escape stays escaped", () => {
    assert.equal(decodeEntities("&amp;lt;b&amp;gt;"), "&lt;b&gt;");
  });
  test("leaves unknown names and bare ampersands alone", () => {
    assert.equal(decodeEntities("R&D &madeup; Q&A"), "R&D &madeup; Q&A");
  });
  test("handles capitals, inherited names and invalid codes safely", () => {
    assert.equal(decodeEntities("&EACUTE; &Auml;"), "É Ä");
    assert.equal(decodeEntities("&constructor; &toString;"), "&constructor; &toString;");
    assert.equal(decodeEntities("&#xD800; &#0; &#x110000;"), "&#xD800; &#0; &#x110000;");
  });
});

describe("htmlToText", () => {
  test("keeps paragraphs, headings and list items on their own lines", () => {
    const html =
      "<h2>About the role</h2><p>You will <strong>build</strong> things.</p>" +
      "<ul><li>TypeScript</li><li>SQL &amp; Postgres</li></ul><p>Apply<br>now</p>";
    assert.equal(htmlToText(html), "About the role\n\nYou will build things.\n\n- TypeScript\n- SQL & Postgres\n\nApply\nnow");
  });
  test("collapses spaces, including no-break spaces, and drops scripts", () => {
    assert.equal(htmlToText("<p>a&nbsp;&nbsp; b\t c</p><script>var x = 1;</script>"), "a b c");
  });
  test("keeps a lone < that doesn't start a tag", () => {
    assert.equal(htmlToText("<p>1 < 2 and a <b>bold</b> word</p>"), "1 < 2 and a bold word");
  });
  test("keeps escaped tags as text", () => {
    assert.equal(htmlToText("<p>Use &lt;div&gt; tags</p>"), "Use <div> tags");
  });
  test("passes plain text through", () => {
    assert.equal(htmlToText("Just text"), "Just text");
  });
});

describe("isoDate", () => {
  test("reads the date formats our feeds use", () => {
    assert.equal(isoDate("2025-12-11 10:13:47 UTC"), "2025-12-11T10:13:47.000Z"); // Recruitee
    assert.equal(isoDate("Mon, 07 Sep 2026 14:27:25 +0200"), "2026-09-07T12:27:25.000Z"); // Teamtailor
    assert.equal(isoDate("2026-09-22T07:39:25-04:00"), "2026-09-22T11:39:25.000Z"); // Greenhouse
    assert.equal(isoDate(1794303783661), "2026-11-10T09:43:03.661Z"); // Lever, milliseconds
    assert.equal(isoDate("2026-12-11"), "2026-12-11T00:00:00.000Z"); // Workable
  });
  test("gives null for missing or broken dates", () => {
    assert.equal(isoDate(null), null);
    assert.equal(isoDate(""), null);
    assert.equal(isoDate("soon"), null);
  });
});

describe("textOrNull", () => {
  test("trims, and turns empty or non-text values into null", () => {
    assert.equal(textOrNull("  Sales "), "Sales");
    assert.equal(textOrNull(42), "42");
    assert.equal(textOrNull("  "), null);
    assert.equal(textOrNull(undefined), null);
    assert.equal(textOrNull({}), null);
  });
});

describe("joinTexts", () => {
  test("joins non-empty texts once each", () => {
    assert.equal(joinTexts(["Berlin", " Munich ", "", null, "Berlin"]), "Berlin; Munich");
    assert.equal(joinTexts([undefined, " "]), null);
    assert.equal(joinTexts(["Berlin", "Germany"], ", "), "Berlin, Germany");
  });
});
