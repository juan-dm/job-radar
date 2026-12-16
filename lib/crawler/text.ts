/**
 * Turning a job description's HTML into plain text that keeps its shape:
 * paragraphs and headings on their own lines, list items as "- item".
 * The AI extraction (step 4) reads this text, and line breaks help it
 * tell sections apart ("Requirements", "What we offer").
 */

// Named escapes that turn up in job descriptions. Common accented
// letters (&eacute; &uuml; ...) are handled by ACCENTS below instead of
// a list; rarer names (&eth;) stay as written.
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  laquo: "«", raquo: "»", hellip: "…", bull: "•", middot: "·",
  euro: "€", pound: "£", copy: "©", reg: "®", trade: "™", deg: "°",
  szlig: "ß", aelig: "æ", AElig: "Æ", oslash: "ø", Oslash: "Ø", iexcl: "¡", iquest: "¿",
};

// "&eacute;" is "e" plus an acute accent. Unicode can write that as the
// letter followed by a combining accent, which normalize("NFC") joins
// into one character: "é".
const ACCENTS: Record<string, string> = {
  acute: "́", grave: "̀", circ: "̂", tilde: "̃",
  uml: "̈", ring: "̊", cedil: "̧",
};

/**
 * Decodes HTML escapes: "&amp;" → "&", "&#233;" → "é", "&eacute;" → "é".
 * One pass, so "&amp;lt;" becomes "&lt;", not "<". Unknown names stay as written.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      // 0xD800-0xDFFF are half-characters (surrogates) that can't stand
      // alone; Postgres would refuse to store them.
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : whole;
    }
    // hasOwn, not `in`: `in` also finds names every object inherits, like "constructor".
    if (Object.hasOwn(NAMED, name)) return NAMED[name];
    const accent = /^([a-z])(acute|grave|circ|tilde|uml|ring|cedil)$/i.exec(name);
    if (accent) return (accent[1] + ACCENTS[accent[2].toLowerCase()]).normalize("NFC");
    return whole;
  });
}

// Tags that start a new line where they open or close.
const BLOCK = "p|div|section|article|header|footer|h[1-6]|ul|ol|table|tr|blockquote|pre";

/** HTML → plain text with line breaks. Safe on text that has no HTML. */
export function htmlToText(html: string): string {
  const text = html
    // Scripts and styles hold code, not words.
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    // A list item starts its own line; its closing tag adds nothing.
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(new RegExp(`</?(${BLOCK})\\b[^>]*>`, "gi"), "\n")
    // Every other tag (<strong>, <a href=...>, <span>) just goes. Only
    // "<" followed by a letter, "/" or "!" starts a tag, so "1 < 2" stays.
    // (A ">" inside an attribute value would end the tag early; rare.)
    .replace(/<\/?[a-z!][^>]*>/gi, "");
  return (
    decodeEntities(text)
      .split("\n")
      // Within a line, any run of spaces, tabs or no-break spaces becomes
      // one space. (\s matches the no-break space too.)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .join("\n")
      // At most one empty line between blocks.
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** A date as the board writes it → ISO ("2026-12-11T10:13:47.000Z"), or null if it isn't a date. */
export function isoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** Trims a value from a feed; empty or missing becomes null. */
export function textOrNull(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

/**
 * Joins the non-empty texts once each: several locations become
 * "Berlin; Munich", or with separator ", " a city and country become
 * "Berlin, Germany". Null if there are none.
 */
export function joinTexts(parts: (string | null | undefined)[], separator = "; "): string | null {
  const clean = [...new Set(parts.map((part) => (part ?? "").trim()).filter((part) => part !== ""))];
  return clean.length > 0 ? clean.join(separator) : null;
}
