// Tests for lib/crawler/places.ts. Run: npm test
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { keepDescription, placeJob } from "../../lib/crawler/places";

describe("placeJob", () => {
  test("a country code decides first", () => {
    assert.deepEqual(placeJob([{ code: "de", text: "Remote" }]), { countries: ["DE"], elsewhere: false });
    assert.deepEqual(placeJob([{ code: "BR", text: "Berlin" }]), { countries: [], elsewhere: true });
  });
  test("a country name comes next, then free text", () => {
    assert.deepEqual(placeJob([{ country: "Spain", text: "Barcelona Office" }]), { countries: ["ES"], elsewhere: false });
    assert.deepEqual(placeJob([{ text: "Berlin, hybrid" }]), { countries: ["DE"], elsewhere: false });
    assert.deepEqual(placeJob([{ text: "San Francisco, CA" }]), { countries: [], elsewhere: true });
  });
  test("several places: ours and elsewhere can both be true", () => {
    assert.deepEqual(placeJob([{ code: "US" }, { text: "London" }]), { countries: ["GB"], elsewhere: true });
  });
  test("vague or missing places are neither ours nor elsewhere", () => {
    assert.deepEqual(placeJob([{ text: "Remote (Europe)" }, { code: "" }, {}]), { countries: [], elsewhere: false });
    assert.deepEqual(placeJob([]), { countries: [], elsewhere: false });
  });
  test("an unknown code isn't counted as elsewhere, and the words decide instead", () => {
    assert.deepEqual(placeJob([{ code: "QQ" }]), { countries: [], elsewhere: false });
    assert.deepEqual(placeJob([{ code: "EU", text: "Berlin" }]), { countries: ["DE"], elsewhere: false });
  });
  test("a country name that places nothing leaves it to the text (Ashby's \"European Union\")", () => {
    assert.deepEqual(placeJob([{ country: "European Union", text: "Berlin / London / Remote" }]), {
      countries: ["GB", "DE"],
      elsewhere: false,
    });
    assert.deepEqual(placeJob([{ country: "European Union", text: "Anywhere in France, Belgium, Spain" }]), {
      countries: ["ES", "FR"],
      elsewhere: true, // Belgium
    });
  });
  test("a country name that does place the job wins over the text", () => {
    assert.deepEqual(placeJob([{ country: "United States", text: "Paris" }]), { countries: [], elsewhere: true });
  });
});

describe("keepDescription", () => {
  test("keeps ours and unplaced jobs, drops jobs clearly elsewhere", () => {
    assert.equal(keepDescription({ countries: ["FR"], elsewhere: true }), true);
    assert.equal(keepDescription({ countries: [], elsewhere: false }), true);
    assert.equal(keepDescription({ countries: [], elsewhere: true }), false);
  });
});
