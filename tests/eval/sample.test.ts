// Tests for the eval sample in lib/eval/sample.ts. Run: npm test
// The Supabase side (scripts/eval.ts) is checked with
// `npm run eval -- sample --dry-run` instead.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { capPerCompany, guessLanguage, pickExtra, pickSample, shareOut, withoutRepeats, type Language, type PoolJob } from "../../lib/eval/sample";

describe("guessLanguage", () => {
  const cases: [Language, string][] = [
    ["en", "We are looking for an intern to join our team. You will work with the data team and the product team."],
    ["de", "Wir suchen eine Werkstudentin für unser Team. Du arbeitest mit der Produktabteilung und die Daten sind dein Thema."],
    ["fr", "Nous recherchons un stagiaire pour notre équipe. Vous travaillerez avec les équipes produit et données dans nos bureaux."],
    ["es", "Buscamos un becario para nuestro equipo de datos. Trabajarás con los equipos de producto y las áreas del negocio."],
    ["nl", "Wij zoeken een stagiair voor het team. Je werkt met onze collega's bij het dataplatform en ook naar klanten."],
  ];
  for (const [language, text] of cases) {
    test(`a short ${language} text`, () => assert.equal(guessLanguage(text), language));
  }

  test("a mostly German listing with a short English part is German", () => {
    const text = `${cases[1][1]} ${cases[1][1]} About us: we are a team.`;
    assert.equal(guessLanguage(text), "de");
  });

  test("a text with none of the words counts as English", () => {
    assert.equal(guessLanguage("Python, SQL, Kubernetes"), "en");
  });

  test("words shared by two languages don't count: 'en' and 'que' alone stay English", () => {
    assert.equal(guessLanguage("en en en que que"), "en");
  });
});

describe("shareOut", () => {
  test("in proportion, in whole numbers", () => {
    assert.deepEqual(shareOut([25, 25], 10), [5, 5]);
    assert.deepEqual(shareOut([20, 30], 10), [4, 6]);
  });

  test("leftover places go to the largest fractions", () => {
    // Exact shares 3.33, 3.33, 3.33 → 3 each, and the place left goes to the first.
    assert.deepEqual(shareOut([10, 10, 10], 10), [4, 3, 3]);
    // Exact shares 1.5 and 8.5 → 1 and 8, then the tie goes to the first.
    assert.deepEqual(shareOut([3, 17], 10), [2, 8]);
  });

  test("never more than there is", () => {
    assert.deepEqual(shareOut([3, 2], 10), [3, 2]);
    assert.deepEqual(shareOut([0, 0], 10), [0, 0]);
  });
});

/**
 * `count` jobs from id `from`, in the same countries and language, each
 * with its own text and, unless `company` is given, its own company.
 */
function jobs(from: number, count: number, countries: string[], language: Language, company?: string): PoolJob[] {
  return Array.from({ length: count }, (_, i) => ({
    id: from + i,
    countries,
    language,
    company: company ?? `company ${from + i}`,
    sameTextKey: `text ${from + i}`,
  }));
}

describe("capPerCompany", () => {
  test("at most 5 listings per company; other companies untouched", () => {
    const pool = [...jobs(1, 12, ["GB"], "en", "Palantir"), ...jobs(100, 3, ["GB"], "en", "Stripe"), ...jobs(200, 4, ["GB"], "en")];
    const kept = capPerCompany(pool, "GB", 5, "seed");
    assert.equal(kept.filter((job) => job.company === "Palantir").length, 5);
    assert.equal(kept.filter((job) => job.company === "Stripe").length, 3);
    assert.equal(kept.length, 5 + 3 + 4);
  });

  test("keeps the country's own language first", () => {
    const pool = [...jobs(1, 6, ["FR"], "en", "Doctolib"), ...jobs(100, 4, ["FR"], "fr", "Doctolib")];
    const kept = capPerCompany(pool, "FR", 5, "seed");
    assert.equal(kept.length, 5);
    assert.equal(kept.filter((job) => job.language === "fr").length, 4);
  });
});

describe("withoutRepeats", () => {
  const job = (id: number, countries: string[], sameTextKey: string): PoolJob => ({
    id,
    countries,
    language: "en",
    company: "Celonis",
    sameTextKey,
  });

  test("listings with the same text count once: the lowest id in the same country", () => {
    const pool = [job(7, ["ES"], "a"), job(3, ["ES"], "a"), job(5, ["ES"], "b")];
    assert.deepEqual(
      withoutRepeats(pool).map((kept) => kept.id),
      [3, 5],
    );
  });

  test("across countries, the one in the scarcer country is kept", () => {
    // NL comes before GB in COUNTRY_ORDER, so job 9 (NL) is kept over job 2 (GB).
    const pool = [job(2, ["GB"], "a"), job(9, ["NL"], "a")];
    assert.deepEqual(
      withoutRepeats(pool).map((kept) => kept.id),
      [9],
    );
  });

  test("a job outside our countries is dropped, not kept over one inside", () => {
    const pool = [job(1, ["US"], "a"), job(2, ["DE"], "a")];
    assert.deepEqual(
      withoutRepeats(pool).map((kept) => kept.id),
      [2],
    );
  });
});

describe("pickSample", () => {
  const pool: PoolJob[] = [
    ...jobs(1, 30, ["GB"], "en"),
    ...jobs(100, 40, ["DE"], "de"),
    ...jobs(200, 80, ["DE"], "en"),
    ...jobs(300, 15, ["FR"], "fr"),
    ...jobs(400, 60, ["FR"], "en"),
    ...jobs(500, 12, ["NL"], "en"),
    ...jobs(600, 5, ["ES", "DE"], "en"),
  ];
  const sample = pickSample(pool);
  const inCountry = (country: string) => sample.filter((job) => job.country === country);

  test("takes every listing in GB, ES and NL", () => {
    assert.equal(inCountry("GB").length, 30);
    assert.equal(inCountry("NL").length, 12);
    assert.equal(inCountry("ES").length, 5);
  });

  test("a job in two countries counts once, for the one with fewer listings", () => {
    const job = sample.filter((picked) => picked.id === 600);
    assert.deepEqual(
      job.map((picked) => picked.country),
      ["ES"],
    );
  });

  test("DE: 50, of which 25 in German", () => {
    const de = inCountry("DE");
    assert.equal(de.length, 50);
    assert.equal(de.filter((job) => job.language === "de").length, 25);
  });

  test("FR: 50, with every French listing", () => {
    const fr = inCountry("FR");
    assert.equal(fr.length, 50);
    assert.equal(fr.filter((job) => job.language === "fr").length, 15);
  });

  test("10 dev per country, shared between languages in proportion; fewer if the country has fewer", () => {
    for (const country of ["GB", "DE", "FR", "NL"]) {
      assert.equal(inCountry(country).filter((job) => job.split === "dev").length, 10, country);
    }
    assert.equal(inCountry("ES").filter((job) => job.split === "dev").length, 5);
    const deDev = inCountry("DE").filter((job) => job.split === "dev");
    assert.equal(deDev.filter((job) => job.language === "de").length, 5);
    const frDev = inCountry("FR").filter((job) => job.split === "dev");
    assert.equal(frDev.filter((job) => job.language === "fr").length, 3); // 15 of 50 → 3 of 10
  });

  test("the same pool and seed give the same sample; another seed gives another", () => {
    assert.deepEqual(pickSample(pool), sample);
    const other = pickSample(pool, { seed: "another seed" });
    assert.notDeepEqual(
      other.filter((job) => job.country === "DE").map((job) => job.id),
      inCountry("DE").map((job) => job.id),
    );
  });

  test("if a country has fewer own-language listings than planned, others fill the places", () => {
    const small = pickSample([...jobs(1, 10, ["DE"], "de"), ...jobs(100, 60, ["DE"], "en")]);
    assert.equal(small.length, 50);
    assert.equal(small.filter((job) => job.language === "de").length, 10);
  });

  test("one company's listings in a country are capped before the quotas: DE still fills to 50", () => {
    const capped = pickSample([...jobs(1, 30, ["DE"], "de", "Enter"), ...jobs(100, 80, ["DE"], "en")]);
    assert.equal(capped.length, 50);
    assert.equal(capped.filter((job) => job.language === "de").length, 5);
  });

  test("jobs outside our 5 countries are left out", () => {
    assert.deepEqual(pickSample(jobs(1, 3, ["US"], "en")), []);
  });
});

describe("pickExtra (the second dev set)", () => {
  const job = (id: number, company: string, countries: string[], language: Language = "en", text = `t${id}`): PoolJob => ({
    id,
    countries,
    language,
    company,
    sameTextKey: `${company}\n${text}`,
  });
  const pool = [
    job(1, "a", ["DE"]),
    job(2, "b", ["DE"]),
    job(3, "c", ["DE"], "de"),
    job(4, "d", ["FR"], "fr"),
    job(5, "a", ["DE"], "en", "t1"), // the same text as job 1, at the same company
    job(6, "e", ["GB"]),
    job(7, "f", ["US"]),
  ];

  test("never picks what is already in the eval set, nor a repeat of its text", () => {
    const picked = pickExtra(pool, new Set([1, 2]), new Set());
    assert.deepEqual(picked.map((p) => p.id).sort((a, b) => a - b), [3, 4, 6]);
  });

  test("a repeat of the text of a closed job (not in the pool) is left out too", () => {
    const picked = pickExtra(pool, new Set(), new Set(["c\nt3"]));
    assert.equal(picked.some((p) => p.id === 3), false);
  });

  test("every pick is dev2, with the country it counts for", () => {
    const picked = pickExtra(pool, new Set(), new Set());
    assert.ok(picked.every((p) => p.split === "dev2"));
    assert.equal(picked.find((p) => p.id === 4)?.country, "FR");
    assert.equal(picked.some((p) => p.id === 7), false); // outside our countries
  });

  test("the same pool gives the same pick", () => {
    assert.deepEqual(pickExtra(pool, new Set([2]), new Set()), pickExtra(pool, new Set([2]), new Set()));
  });
});
