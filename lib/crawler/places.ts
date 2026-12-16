/**
 * Placing a job: which of our countries it's in, and whether it's
 * clearly somewhere else. Each reader lists a job's places in whatever
 * form its feed gives them; this file turns them into the same answer.
 */
import {
  countriesInText,
  countryFromCode,
  elsewhereInText,
  isOtherCountryCode,
  orderCountries,
  type Country,
} from "../countries";

/**
 * One place a job is offered in. Feeds give a country code ("DE"), a
 * country name ("Germany"), free text ("Berlin, hybrid"), or a mix.
 * The most exact one present decides: a code we recognise, then the
 * country name, then the text.
 */
export type Place = { code?: string | null; country?: string | null; text?: string | null };

export type Placement = { countries: Country[]; elsewhere: boolean };

/** Our countries among a job's places, and whether any place is clearly outside them. */
export function placeJob(places: Place[]): Placement {
  const countries: Country[] = [];
  let elsewhere = false;
  for (const place of places) {
    const code = place.code?.trim();
    const country = place.country?.trim();
    const text = place.text?.trim();
    const ours = countryFromCode(code);
    if (ours) {
      countries.push(ours);
    } else if (isOtherCountryCode(code)) {
      elsewhere = true;
    } else if (country || text) {
      // No code, or one we don't recognise ("EU"): read the words instead.
      const words = (country || text) as string;
      countries.push(...countriesInText(words));
      if (elsewhereInText(words)) elsewhere = true;
    }
  }
  return { countries: orderCountries(countries), elsewhere };
}

/**
 * Whether to store a job's description: yes for jobs in our countries
 * and for jobs that can't be placed ("Remote", "EMEA"); no for jobs
 * clearly elsewhere, to save database space.
 */
export function keepDescription(placement: Placement): boolean {
  return placement.countries.length > 0 || !placement.elsewhere;
}

/** Joins a job's location texts for display: "Berlin; Munich". Null if there are none. */
export function joinLocations(parts: (string | null | undefined)[]): string | null {
  const clean = [...new Set(parts.map((part) => (part ?? "").trim()).filter((part) => part !== ""))];
  return clean.length > 0 ? clean.join("; ") : null;
}
