/**
 * The five countries Job Radar covers, and helpers that find them in
 * job-board location data. Used by scripts/check-boards.ts and by the
 * crawler (lib/crawler/places.ts) for each job's location.
 */

export const COUNTRIES = ["GB", "ES", "DE", "FR", "NL"] as const;
export type Country = (typeof COUNTRIES)[number];

function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

/** Puts countries in the fixed order GB, ES, DE, FR, NL, without repeats. */
export function orderCountries(found: Iterable<Country>): Country[] {
  const set = new Set(found);
  return COUNTRIES.filter((country) => set.has(country));
}

/** A 2-letter code ("gb", "FR", or "UK" for GB) → our country, or null. */
export function countryFromCode(code: string | null | undefined): Country | null {
  const upper = (code ?? "").trim().toUpperCase();
  if (upper === "UK") return "GB";
  return isCountry(upper) ? upper : null;
}

// Whole words or phrases that place a location in one of our countries.
// Texts are lowercased and stripped of accents before matching, so
// "München" is written "munchen" here.
//
// Left out on purpose, because they cause false matches:
// - 2-letter codes other than uk/gb: "DE" is also Delaware ("Wilmington, DE").
// - "england" and "wales": "New England" and "New South Wales".
// - Cities that share a name with a US or Australian city, or with a
//   common word: Cambridge (MA), Birmingham (AL), Newcastle (NSW),
//   Reading, Nice.
// - Plain "ireland": Dublin isn't one of our countries, but
//   "northern ireland" is GB.
const KEYWORDS: Record<Country, string[]> = {
  GB: [
    "united kingdom", "uk", "gb", "britain", "scotland", "northern ireland",
    "london", "manchester", "edinburgh", "glasgow", "bristol", "leeds",
    "cardiff", "belfast", "oxford", "sheffield", "nottingham", "brighton", "liverpool",
  ],
  ES: [
    "spain", "espana",
    "madrid", "barcelona", "valencia", "malaga", "seville", "sevilla", "bilbao", "zaragoza",
  ],
  DE: [
    "germany", "deutschland",
    "berlin", "munich", "munchen", "hamburg", "frankfurt", "cologne", "koln",
    "stuttgart", "dusseldorf", "leipzig", "dresden", "karlsruhe", "nuremberg", "nurnberg",
  ],
  FR: [
    "france",
    "paris", "lyon", "toulouse", "nantes", "bordeaux", "lille", "marseille",
    "montpellier", "grenoble", "rennes", "strasbourg", "sophia antipolis",
  ],
  NL: [
    "netherlands", "nederland", "holland",
    "amsterdam", "rotterdam", "utrecht", "eindhoven", "the hague", "den haag", "delft", "groningen",
  ],
};

// One regular expression per country. \b means "word boundary", so "uk"
// matches "Remote (UK)" but not "Ukraine".
const PATTERNS = COUNTRIES.map((country) => ({
  country,
  pattern: new RegExp(`\\b(${KEYWORDS[country].join("|")})\\b`),
}));

/** "München" → "munchen": lowercase, accents removed. */
function normalise(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// A text can list several places: "Barcelona; Cardiff, London or Remote (UK)".
// We split it into parts and check each part on its own.
const PART_SEPARATOR = /[;|•/]|\bor\b/;

// Parts in the US or Canada are ignored, so "Paris, TX" or
// "London, Ontario" don't count as France or the UK.
const NORTH_AMERICA_WORD = /\b(us|usa|united states|canada|ontario)\b/;
// US states and Canadian provinces by name, used only to spot jobs
// elsewhere ("Seattle, Washington"). Not used to ignore a part when
// matching our countries: "London, New York" must still count as the UK.
// Maine is left out: it's also part of French place names (Maine-et-Loire).
// Known cost: a UK town with a US name and no "UK" in the text
// ("Washington, Tyne and Wear", "Boston, Lincolnshire") counts as
// elsewhere and loses its description. It never loses a country: this
// list only marks jobs as elsewhere.
const NORTH_AMERICA_REGIONS = [
  "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut",
  "delaware", "florida", "georgia", "hawaii", "idaho", "illinois", "indiana", "iowa",
  "kansas", "kentucky", "louisiana", "maryland", "massachusetts", "michigan",
  "minnesota", "mississippi", "missouri", "montana", "nebraska", "nevada",
  "new hampshire", "new jersey", "new mexico", "new york", "north carolina",
  "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania", "rhode island",
  "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont",
  "virginia", "washington", "west virginia", "wisconsin", "wyoming",
  "ontario", "quebec", "british columbia", "alberta", "manitoba", "saskatchewan",
  "nova scotia", "new brunswick", "newfoundland",
];
const NORTH_AMERICA_REGION = new RegExp(`\\b(${NORTH_AMERICA_REGIONS.join("|")})\\b`);
// State and province codes after a comma, e.g. "Manchester, NH".
// DE is left out: "Berlin, DE" means Germany more often than Delaware.
const NORTH_AMERICA_CODE =
  /,\s*(AL|AK|AZ|AR|CA|CO|CT|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|ON|QC|BC|AB)\b/;

/**
 * Our countries named in a free-text location, e.g.
 * "Barcelona; Cardiff, London or Remote (UK)" → ["GB", "ES"].
 * Vague texts ("Remote - EMEA", "Europe") give [] on purpose: we don't guess.
 */
export function countriesInText(text: string): Country[] {
  const found: Country[] = [];
  for (const part of text.split(PART_SEPARATOR)) {
    const clean = normalise(part);
    // The code check runs on the original part: state codes are uppercase.
    if (NORTH_AMERICA_WORD.test(clean) || NORTH_AMERICA_CODE.test(part)) continue;
    for (const { country, pattern } of PATTERNS) {
      if (pattern.test(clean)) found.push(country);
    }
  }
  return orderCountries(found);
}


// ---------- Places outside our countries ----------
// The crawler stores a job's description only when the job is in one of
// our countries or can't be placed at all ("Remote", "EMEA"). These
// helpers spot jobs that are clearly somewhere else.

// Codes Node gives a name to that aren't other countries: groups (EU,
// Eurozone, United Nations, Outlying Oceania), test codes (XA, XB, and
// ZZ "Unknown Region"), and parts of Spain with their own code (IC Canary
// Islands, EA Ceuta and Melilla).
const NOT_OTHER_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "IC", "EA"]);
const LANGUAGES = ["en", "de", "fr", "es", "nl"];

/** Every 2-letter region code Node knows a name for, minus ours, their aliases and the codes above. */
function otherCountryCodes(): string[] {
  const english = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const ourNames = new Set(COUNTRIES.map((code) => english.of(code)));
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const codes: string[] = [];
  for (const first of letters) {
    for (const second of letters) {
      const code = first + second;
      const name = english.of(code);
      // Old codes for our countries have the same name: DD (East Germany) is
      // "Germany", FX is "France", UK is "United Kingdom".
      if (name === undefined || ourNames.has(name) || NOT_OTHER_COUNTRIES.has(code)) continue;
      codes.push(code);
    }
  }
  return codes;
}

const OTHER_CODES = new Set(otherCountryCodes());

/** True if a 2-letter code is a real country other than ours, e.g. "US" or "ch". */
export function isOtherCountryCode(code: string | null | undefined): boolean {
  return OTHER_CODES.has((code ?? "").trim().toUpperCase());
}

// The names of those countries in our five languages, normalised, e.g.
// "switzerland", "schweiz", "suisse", "suiza", "zwitserland". They come
// from the country data built into Node, which changes now and then
// (newer versions say "Türkiye", not "Turkey"), so common older or short
// names are added by hand.
const EXTRA_NAMES = ["turkey", "czech republic", "ivory coast", "uae", "macedonia", "swaziland", "burma"];
const OTHER_NAMES = (() => {
  const names = new Set<string>(EXTRA_NAMES);
  for (const language of LANGUAGES) {
    const display = new Intl.DisplayNames([language], { type: "region", fallback: "none" });
    for (const code of OTHER_CODES) {
      const name = display.of(code);
      if (name) names.add(normalise(name));
    }
  }
  return [...names];
})();
// Names can contain characters that mean something in a regular
// expression ("Bosnia & Herzegovina", "St. Lucia"), so they're escaped.
// Big tech cities outside our countries, which feeds often give without
// a country ("San Francisco", "Tokyo", "Dublin"). Normalised like the
// names above. Most cities aren't listed, so those jobs stay unplaced.
const OTHER_CITIES = [
  "san francisco", "mountain view", "palo alto", "chicago", "seattle", "boston",
  "los angeles", "austin", "denver", "toronto", "vancouver", "montreal",
  "tokyo", "seoul", "shanghai", "beijing", "shenzhen", "hong kong", "bangalore",
  "bengaluru", "mumbai", "sydney", "melbourne", "sao paulo", "tel aviv", "dubai",
  "dublin", "zurich", "geneva", "stockholm", "copenhagen", "oslo", "helsinki",
  "warsaw", "krakow", "prague", "vienna", "budapest", "bucharest", "lisbon",
  "milan", "rome", "brussels", "bruxelles", "prishtina",
];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const OTHER_NAME_PATTERN = new RegExp(`\\b(${[...OTHER_NAMES, ...OTHER_CITIES].map(escape).join("|")})\\b`);

// Another country's code after a comma, ending the part: "Dublin, IE",
// "Zürich, CH". It must end the part, so "Berlin, AI Lab" isn't Anguilla
// (but "Remote, IT" does count as Italy).
const OTHER_CODE_AFTER_COMMA = /,\s*([A-Z]{2})\s*$/;

/**
 * True if a free-text location names a place outside our countries:
 * another country ("Zurich, Switzerland", "Polen", "Dublin, IE"), the US
 * or Canada ("Remote - US", "Austin, TX", "Seattle, Washington"), or a
 * big tech city outside them ("Tokyo"). Other places, like most cities,
 * give false: the job is then treated as unplaced.
 */
export function elsewhereInText(text: string): boolean {
  return text.split(PART_SEPARATOR).some((part) => {
    // "Northern Ireland" is in the UK: remove it so "ireland" doesn't match.
    const clean = normalise(part).replace(/\bnorthern ireland\b/g, "");
    const code = OTHER_CODE_AFTER_COMMA.exec(part.trim())?.[1];
    return (
      NORTH_AMERICA_WORD.test(clean) ||
      NORTH_AMERICA_REGION.test(clean) ||
      NORTH_AMERICA_CODE.test(part) ||
      OTHER_NAME_PATTERN.test(clean) ||
      (code !== undefined && OTHER_CODES.has(code))
    );
  });
}
