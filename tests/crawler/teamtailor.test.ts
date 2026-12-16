// Tests for lib/crawler/teamtailor.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseTeamtailor, readTeamtailorFeed, teamtailor } from "../../lib/crawler/teamtailor";
import { fakeGet } from "./helpers";

// Shaped like a real feed (PlayPlay, 16 Dec 2026), cut down to the parts we read.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations">
  <channel>
    <title>PlayPlay</title>
    <link>https://playplay.teamtailor.com/jobs</link>
    <item>
      <title>Stage - Product Designer</title>
      <description><![CDATA[<p>Rejoins PlayPlay</p><ul><li>Figma</li></ul>]]></description>
      <pubDate>Mon, 07 Sep 2026 14:27:25 +0200</pubDate>
      <link>https://playplay.teamtailor.com/jobs/123-stage-product-designer</link>
      <guid>27554077-65fd-425a-befc-e0e8f03e0cf2</guid>
      <tt:department>Design</tt:department>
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
      <title>Account Executive &amp; Partner</title>
      <description>&lt;p&gt;Escaped HTML, FP&amp;amp;A&lt;/p&gt;</description>
      <link>https://playplay.teamtailor.com/jobs/124-account-executive</link>
      <guid>made-up-guid-2</guid>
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
      ["Stage - Product Designer", "Account Executive & Partner"],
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
    assert.equal(one.company, "X");
    assert.deepEqual(one.jobs[0].places, [{ name: "", city: "", country: "Germany" }]);
  });
  test("a feed with no jobs has an empty list", () => {
    assert.deepEqual(readTeamtailorFeed("<rss><channel><title>X</title></channel></rss>").jobs, []);
  });
  test("throws on something that isn't an RSS feed", () => {
    assert.throws(() => readTeamtailorFeed("<html><body>Not found</body></html>"), /unexpected response shape/);
  });
});

describe("parseTeamtailor", () => {
  const [stage, sales] = parseTeamtailor(FEED);

  test("maps an item to a FeedJob", () => {
    assert.equal(stage.externalId, "27554077-65fd-425a-befc-e0e8f03e0cf2");
    assert.equal(stage.title, "Stage - Product Designer");
    assert.equal(stage.url, "https://playplay.teamtailor.com/jobs/123-stage-product-designer");
    assert.equal(stage.location, "Paris, France; Madrid, Spain");
    assert.equal(stage.department, "Design");
    assert.deepEqual(stage.countries, ["ES", "FR"]);
    assert.equal(stage.postedAt, "2026-09-07T12:27:25.000Z");
    assert.equal(stage.description, "Rejoins PlayPlay\n\n- Figma");
  });
  test("HTML escaped in the XML (not in CDATA) is decoded too", () => {
    assert.equal(sales.description, "Escaped HTML, FP&A");
    assert.equal(sales.location, null);
    assert.deepEqual(sales.countries, []);
  });
  test("an item without a link makes the whole feed fail", () => {
    assert.throws(() => parseTeamtailor("<rss><channel><item><title>A</title></item></channel></rss>"), /a job has no/);
  });
});

describe("teamtailor.listJobs", () => {
  const feed = "https://playplay.teamtailor.com/jobs.rss";
  /** An RSS feed with jobs named by the given IDs. */
  const rss = (ids: string[]) =>
    `<rss><channel><title>PlayPlay</title>${ids
      .map((id) => `<item><title>Job ${id}</title><link>https://playplay.teamtailor.com/jobs/${id}</link><guid>${id}</guid></item>`)
      .join("")}</channel></rss>`;

  test("asks for pages of 100 until one is empty", async () => {
    const { get, urls } = fakeGet({
      [`${feed}?per_page=100&offset=0`]: FEED,
      [`${feed}?per_page=100&offset=2`]: rss([]),
    });
    assert.equal((await teamtailor.listJobs("playplay", get)).length, 2);
    assert.deepEqual(urls, [`${feed}?per_page=100&offset=0`, `${feed}?per_page=100&offset=2`]);
  });

  test("exactly 100 jobs: one more request, which comes back empty", async () => {
    const { get, urls } = fakeGet({
      [`${feed}?per_page=100&offset=0`]: rss(Array.from({ length: 100 }, (_, i) => `a${i}`)),
      [`${feed}?per_page=100&offset=100`]: rss([]),
    });
    assert.equal((await teamtailor.listJobs("playplay", get)).length, 100);
    assert.equal(urls.length, 2);
  });

  test("a short page doesn't end the list on its own", async () => {
    const { get, urls } = fakeGet({
      [`${feed}?per_page=100&offset=0`]: rss(["a0", "a1"]),
      [`${feed}?per_page=100&offset=2`]: rss(["b0"]),
      [`${feed}?per_page=100&offset=3`]: rss([]),
    });
    assert.equal((await teamtailor.listJobs("playplay", get)).length, 3);
    assert.equal(urls.length, 3);
  });

  test("a failing second page fails the whole list", async () => {
    const { get } = fakeGet({ [`${feed}?per_page=100&offset=0`]: rss(["a0"]), [`${feed}?per_page=100&offset=1`]: 500 });
    await assert.rejects(teamtailor.listJobs("playplay", get), /HTTP 500/);
  });

  test("the same job on two pages (offset ignored) fails the whole list", async () => {
    const page = rss(Array.from({ length: 100 }, (_, i) => `a${i}`));
    const { get } = fakeGet({ [`${feed}?per_page=100&offset=0`]: page, [`${feed}?per_page=100&offset=100`]: page });
    await assert.rejects(teamtailor.listJobs("playplay", get), /came twice; paging failed/);
  });
});
