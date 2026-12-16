// Tests for lib/teamtailor.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readTeamtailorFeed } from "../lib/teamtailor";

// Shaped like a real feed (PlayPlay, 16 Dec 2026), cut down to the parts we read.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations">
  <channel>
    <title>PlayPlay</title>
    <link>https://playplay.teamtailor.com/jobs</link>
    <item>
      <title>Stage - Product Designer</title>
      <description><![CDATA[<p>Rejoins PlayPlay</p>]]></description>
      <tt:locations>
        <tt:location>
          <tt:name>Paris</tt:name>
          <tt:city>Paris</tt:city>
          <tt:country>France</tt:country>
        </tt:location>
        <tt:location>
          <tt:name>Madrid office</tt:name>
          <tt:city>Madrid</tt:city>
          <tt:country>Spain</tt:country>
        </tt:location>
      </tt:locations>
    </item>
    <item>
      <title>Account Executive</title>
      <tt:locations/>
    </item>
  </channel>
</rss>`;

describe("readTeamtailorFeed", () => {
  const feed = readTeamtailorFeed(FEED);

  test("reads the company name from the channel title", () => {
    assert.equal(feed.company, "PlayPlay");
  });
  test("reads every job with its title", () => {
    assert.deepEqual(
      feed.jobs.map((job) => job.title),
      ["Stage - Product Designer", "Account Executive"],
    );
  });
  test("reads every place of a job", () => {
    assert.deepEqual(feed.jobs[0].places, [
      { name: "Paris", city: "Paris", country: "France" },
      { name: "Madrid office", city: "Madrid", country: "Spain" },
    ]);
  });
  test("a job without places has an empty list", () => {
    assert.deepEqual(feed.jobs[1].places, []);
  });
  test("a feed with one job and one place still gives lists", () => {
    const one = readTeamtailorFeed(
      `<rss><channel><title>X</title><item><title>A</title><tt:locations><tt:location><tt:country>Germany</tt:country></tt:location></tt:locations></item></channel></rss>`,
    );
    assert.deepEqual(one, { company: "X", jobs: [{ title: "A", places: [{ name: "", city: "", country: "Germany" }] }] });
  });
  test("a feed with no jobs has an empty list", () => {
    assert.deepEqual(readTeamtailorFeed("<rss><channel><title>X</title></channel></rss>").jobs, []);
  });
  test("throws on something that isn't an RSS feed", () => {
    assert.throws(() => readTeamtailorFeed("<html><body>Not found</body></html>"), /unexpected response shape/);
  });
});
