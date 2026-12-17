// Tests for lib/crawler/personio.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parsePersonio, personio, readPersonioFeed, readPersonioPage } from "../../lib/crawler/personio";
import { BoardNotFoundError } from "../../lib/crawler/fetch";
import { fakeGet } from "./helpers";

// Shaped like a real feed (ottonova, 16 Dec 2026), cut down to the parts we read.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
  <position>
    <id>2888695</id>
    <subcompany>ottonova Krankenversicherung AG - 9698</subcompany>
    <office>München</office>
    <additionalOffices/>
    <department>Customer Care</department>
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
    <employmentType>permanent</employmentType>
    <seniority>entry-level</seniority>
    <createdAt>2026-12-01T09:30:00+00:00</createdAt>
    <applyUrl>https://ottonova.jobs.personio.de/job/2888695</applyUrl>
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
    <employmentType>working_student</employmentType>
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
  test("joins description sections as titled plain text, with HTML escapes decoded", () => {
    assert.equal(
      positions[0].description,
      'Dein Team\nDEIN TEAM\n\nBei ottonova & H&M, "5 < 6", &lt;\n\nDeine Aufgaben\n- Kunden beraten',
    );
    assert.equal(positions[1].description, "");
  });
  test("reads ID, department, employment type, seniority, date and link", () => {
    assert.equal(positions[0].id, "2888695");
    assert.equal(positions[0].department, "Customer Care");
    assert.equal(positions[0].employmentType, "permanent");
    assert.equal(positions[0].seniority, "entry-level");
    assert.equal(positions[0].createdAt, "2026-12-01T09:30:00+00:00");
    assert.equal(positions[0].applyUrl, "https://ottonova.jobs.personio.de/job/2888695");
    assert.equal(positions[1].employmentType, "working_student");
    assert.equal(positions[1].applyUrl, "");
  });
  test("an empty feed has no positions", () => {
    assert.deepEqual(readPersonioFeed("<workzag-jobs></workzag-jobs>"), []);
  });
  test("a feed with one position still gives a list", () => {
    const one = readPersonioFeed("<workzag-jobs><position><office>Paris</office></position></workzag-jobs>");
    assert.equal(one.length, 1);
    assert.deepEqual(one[0].offices, ["Paris"]);
  });
  test("throws on something that isn't a Personio feed", () => {
    assert.throws(() => readPersonioFeed("<html><body>Not found</body></html>"), /unexpected response shape/);
  });
});

describe("parsePersonio", () => {
  const [first, second] = parsePersonio(FEED, "ottonova");

  test("maps a position to a FeedJob", () => {
    assert.equal(first.externalId, "2888695");
    assert.equal(first.title, "(Junior) Customer Support Agent");
    assert.equal(first.url, "https://ottonova.jobs.personio.de/job/2888695");
    assert.equal(first.location, "München");
    assert.equal(first.department, "Customer Care");
    assert.equal(first.employmentType, "permanent");
    assert.equal(first.seniority, "entry-level");
    assert.deepEqual(first.countries, ["DE"]);
    assert.equal(first.postedAt, "2026-12-01T09:30:00.000Z");
    assert.ok(first.description?.startsWith("Dein Team\n"));
  });
  test("builds the link when the feed has none, and an empty description is null", () => {
    assert.equal(second.url, "https://ottonova.jobs.personio.de/job/2888696");
    assert.equal(second.location, "Köln; Berlin; Amsterdam");
    assert.deepEqual(second.countries, ["DE", "NL"]);
    assert.equal(second.description, null);
  });
  test("a position without an ID makes the whole feed fail", () => {
    assert.throws(
      () => parsePersonio("<workzag-jobs><position><name>X</name></position></workzag-jobs>", "ottonova"),
      /a job has no id/,
    );
  });
});

describe("personio.listJobs", () => {
  const url = "https://ottonova.jobs.personio.de/xml";

  test("reads the board's XML feed", async () => {
    const { get, urls } = fakeGet({ [url]: FEED });
    assert.equal((await personio.listJobs("ottonova", get)).length, 2);
    assert.deepEqual(urls, [url]);
  });
  test("a feed that's switched off (404) is BoardNotFoundError", async () => {
    await assert.rejects(personio.listJobs("ottonova", fakeGet({}).get), BoardNotFoundError);
  });
});

// Shaped like a real posting page (personio.jobs.personio.de, 17 Dec 2026),
// cut down: a script, a menu, the header, two description sections,
// "About us" and the apply form. Class names as on the real page.
const PAGE = `<!DOCTYPE html><html><head><title>Working Student Partnerships</title>
<script>self.__next_f.push([1,"jobDescriptions"])</script></head>
<body><nav><a href="/">All jobs</a></nav><main>
<h1>Working Student Partnerships (d/f/m)</h1><p>Munich · Intern / Student</p>
<div class="page_jobDescription__1wA05 detail-content-block detail-content-block-conditions">
  <div class="page_jobDescriptionItem__eMzRv jb-description-item">
    <h2 class="page_jobDescriptionItemTitle__uE_cg detail-block-title">Role Responsibilities: What you&#x27;ll do</h2>
    <div class="page_richTextContent__Bei8q rich-text-content detail-block-description"><ul><li>Drive <strong>strategic</strong> projects</li><li>Support partners</li></ul></div>
  </div>
  <div class="page_jobDescriptionItem__eMzRv jb-description-item">
    <h2 class="page_jobDescriptionItemTitle__uE_cg detail-block-title">Location</h2>
    <div class="page_richTextContent__Bei8q rich-text-content detail-block-description"><p>Office-based, 2&ndash;3 days a week.</p></div>
  </div>
</div>
<div class="detail-content-block detail-content-block-about-us">
  <h2 class="detail-block-title">About us</h2>
  <div class="rich-text-content detail-block-description"><p>An equal opportunities employer.</p></div>
</div>
<form><label>First name</label><input name="first_name"><label>Are you a student?</label></form>
</main></body></html>`;

describe("readPersonioPage", () => {
  test("reads the job's sections, then About us, as titled plain text in page order", () => {
    assert.equal(
      readPersonioPage(PAGE),
      "Role Responsibilities: What you'll do\n- Drive strategic projects\n- Support partners\n\n" +
        "Location\nOffice-based, 2–3 days a week.\n\n" +
        "About us\nAn equal opportunities employer.",
    );
  });
  test("leaves out the rest of the page: script, menu, header, apply form", () => {
    const text = readPersonioPage(PAGE) ?? "";
    for (const outside of ["jobDescriptions", "All jobs", "Munich ·", "First name", "student?"]) {
      assert.ok(!text.includes(outside), `"${outside}" should be left out`);
    }
  });
  test("a page without job sections gives null, even with About us", () => {
    assert.equal(readPersonioPage("<html><body><h1>Job not found</h1></body></html>"), null);
    assert.equal(readPersonioPage(""), null);
    const aboutOnly = `<div class="detail-content-block detail-content-block-about-us"><h2 class="detail-block-title">About us</h2>
      <div class="detail-block-description"><p>We build software.</p></div></div>`;
    assert.equal(readPersonioPage(aboutOnly), null);
  });
});

describe("personio.fetchDescription", () => {
  // A feed whose link points to the company's own site.
  const [job] = parsePersonio(
    `<workzag-jobs><position><id>2919785</id><name>Working Student Partnerships</name><office>München</office>
     <applyUrl>https://careers.example.com/jobs/2919785</applyUrl><jobDescriptions/></position></workzag-jobs>`,
    "personio",
  );
  const pageUrl = "https://personio.jobs.personio.de/job/2919785";

  test("opens the job's page on the board's Personio address, not the feed's link", async () => {
    const { get, urls } = fakeGet({ [pageUrl]: PAGE });
    const text = await personio.fetchDescription!("personio", job, get);
    assert.ok(text?.startsWith("Role Responsibilities"));
    assert.deepEqual(urls, [pageUrl]);
  });
  test("a page that's gone (404) throws, so the crawler counts a failed fetch", async () => {
    await assert.rejects(personio.fetchDescription!("personio", job, fakeGet({}).get), /404/);
  });
});
