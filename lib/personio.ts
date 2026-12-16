/**
 * Reading a Personio job feed: https://<board>.jobs.personio.de/xml
 *
 * Personio publishes XML, not JSON, and has no country field. Each
 * <position> has an <office> (a city in the local language, e.g.
 * "München"), maybe <additionalOffices>, a <subcompany> (the legal
 * entity, e.g. "ottonova Krankenversicherung AG - 9698") and
 * <jobDescriptions> whose values are HTML.
 */
import { XMLParser } from "fast-xml-parser";

export type PersonioPosition = {
  title: string;
  // Main office first, then any additional offices.
  offices: string[];
  subcompany: string;
  // Every description section as plain text (see toPlainText).
  description: string;
};

// The parts of the XML we read, as fast-xml-parser returns them.
// An empty element (e.g. <additionalOffices/>) comes back as "".
type RawDescription = { name?: string; value?: string };
type RawPosition = {
  name?: string;
  office?: string[];
  additionalOffices?: { office?: string[] } | "";
  subcompany?: string;
  jobDescriptions?: { jobDescription?: RawDescription[] } | "";
};

const parser = new XMLParser({
  // Keep every value as text, so an office called "2026" stays a string.
  parseTagValue: false,
  // These can appear once or many times; always give back a list.
  isArray: (tagName) => ["position", "office", "jobDescription"].includes(tagName),
});

// The HTML inside a description is kept as written (it's in a CDATA
// section), so "H&M" arrives as "H&amp;M". These are the escapes that
// matter for finding a company name; "&amp;" goes last so "&amp;lt;"
// becomes "&lt;", not "<".
const ENTITIES: [RegExp, string][] = [
  [/&nbsp;/g, " "],
  [/&lt;/g, "<"],
  [/&gt;/g, ">"],
  [/&quot;/g, '"'],
  [/&#0*39;|&apos;/g, "'"],
  [/&amp;/g, "&"],
];

/** HTML → plain text: tags become spaces, common escapes are decoded. */
function toPlainText(html: string): string {
  let text = html.replace(/<[^>]*>/g, " ");
  for (const [entity, character] of ENTITIES) text = text.replace(entity, character);
  return text.replace(/\s+/g, " ").trim();
}

/** Turns a Personio XML feed into a list of positions. Throws if it isn't one. */
export function readPersonioFeed(xml: string): PersonioPosition[] {
  const root: unknown = parser.parse(xml)["workzag-jobs"];
  if (root === undefined) throw new Error("unexpected response shape");
  // A feed with no open jobs is just <workzag-jobs></workzag-jobs>.
  if (root === "") return [];
  const positions = (root as { position?: RawPosition[] }).position ?? [];

  return positions.map((position) => {
    const extra = position.additionalOffices === "" ? [] : (position.additionalOffices?.office ?? []);
    const sections = position.jobDescriptions === "" ? [] : (position.jobDescriptions?.jobDescription ?? []);
    return {
      title: (position.name ?? "").trim(),
      offices: [...(position.office ?? []), ...extra].map((office) => office.trim()).filter((office) => office !== ""),
      subcompany: (position.subcompany ?? "").trim(),
      description: sections.map((section) => toPlainText(section.value ?? "")).join("\n"),
    };
  });
}
