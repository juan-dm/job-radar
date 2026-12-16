// Tests for lib/personio.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readPersonioFeed } from "../lib/personio";

// Shaped like a real feed (ottonova, 16 Dec 2026), cut down to the parts we read.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
  <position>
    <id>2888695</id>
    <subcompany>ottonova Krankenversicherung AG - 9698</subcompany>
    <office>München</office>
    <additionalOffices/>
    <name>(Junior) Customer Support Agent</name>
    <jobDescriptions>
      <jobDescription>
        <name>Dein Team</name>
        <value><![CDATA[<h1>DEIN TEAM</h1><p>Bei <b>ottonova</b>&nbsp;&amp; H&amp;M, &quot;5 &lt; 6&quot;, &amp;lt;</p>]]></value>
      </jobDescription>
      <jobDescription>
        <name>Deine Aufgaben</name>
        <value><![CDATA[<ul><li>Kunden beraten</li></ul>]]></value>
      </jobDescription>
    </jobDescriptions>
  </position>
  <position>
    <id>2888696</id>
    <subcompany>ottonova Technology Services GmbH</subcompany>
    <office>Köln</office>
    <additionalOffices>
      <office>Berlin</office>
      <office>Amsterdam</office>
    </additionalOffices>
    <name>Working Student Data</name>
    <jobDescriptions/>
  </position>
</workzag-jobs>`;

describe("readPersonioFeed", () => {
  const positions = readPersonioFeed(FEED);

  test("reads every position with its title", () => {
    assert.deepEqual(
      positions.map((position) => position.title),
      ["(Junior) Customer Support Agent", "Working Student Data"],
    );
  });
  test("puts the main office first, then additional offices", () => {
    assert.deepEqual(positions[0].offices, ["München"]);
    assert.deepEqual(positions[1].offices, ["Köln", "Berlin", "Amsterdam"]);
  });
  test("keeps the subcompany as written", () => {
    assert.equal(positions[0].subcompany, "ottonova Krankenversicherung AG - 9698");
  });
  test("joins description sections as plain text, with HTML escapes decoded", () => {
    assert.equal(positions[0].description, 'DEIN TEAM Bei ottonova & H&M, "5 < 6", &lt;\nKunden beraten');
    assert.equal(positions[1].description, "");
  });
  test("an empty feed has no positions", () => {
    assert.deepEqual(readPersonioFeed("<workzag-jobs></workzag-jobs>"), []);
  });
  test("a feed with one position still gives a list", () => {
    const one = readPersonioFeed("<workzag-jobs><position><office>Paris</office></position></workzag-jobs>");
    assert.deepEqual(one, [{ title: "", offices: ["Paris"], subcompany: "", description: "" }]);
  });
  test("throws on something that isn't a Personio feed", () => {
    assert.throws(() => readPersonioFeed("<html><body>Not found</body></html>"), /unexpected response shape/);
  });
});
