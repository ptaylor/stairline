import { test } from "node:test";
import assert from "node:assert/strict";

import {
  astroYear,
  historicalYear,
  dateRange,
  formatAstroYear,
  formatDate,
  parseYearQuery,
} from "../js/date-model.js";

test("astronomical and historical years", () => {
  assert.equal(astroYear(-1), 0);
  assert.equal(astroYear(1), 1);
  assert.equal(astroYear(-384), -383);
  assert.equal(historicalYear(0), -1);
  assert.equal(historicalYear(-383), -384);
});

test("decade and century ranges on both sides of the era", () => {
  assert.deepEqual(dateRange({ year: 1950, precision: "decade" }), [1950, 1960]);
  assert.deepEqual(dateRange({ year: -384, precision: "decade" }), [-388, -378]);
  assert.deepEqual(dateRange({ year: 1789, precision: "century" }), [1701, 1801]);
  assert.deepEqual(dateRange({ year: -384, precision: "century" }), [-399, -299]);
  assert.equal(dateRange({ precision: "unknown" }), null);
});

test("date labels state certainty", () => {
  assert.equal(formatDate({ year: 1685, precision: "year" }), "1685");
  assert.equal(formatDate({ year: -384, precision: "year" }), "384 BCE");
  assert.equal(
    formatDate({ year: 1685, month: 3, day: 31, precision: "day" }),
    "31 March 1685",
  );
  assert.equal(
    formatDate({ year: 1789, precision: "year", certainty: "approximate" }),
    "c. 1789",
  );
  assert.equal(
    formatDate({ year: 1789, precision: "century", certainty: "disputed" }),
    "18th century (disputed)",
  );
  assert.equal(formatDate({ precision: "unknown" }), "date unknown");
});

test("astronomical tick labels never print year zero", () => {
  assert.equal(formatAstroYear(0), "1 BCE");
  assert.equal(formatAstroYear(-383), "384 BCE");
  assert.equal(formatAstroYear(1, true), "1 CE");
  assert.equal(formatAstroYear(1789), "1789");
});

test("parseYearQuery handles years, decades and centuries", () => {
  assert.deepEqual(parseYearQuery("1789"), { start: 1789, end: 1790 });
  assert.deepEqual(parseYearQuery("384 BCE"), { start: -383, end: -382 });
  assert.deepEqual(parseYearQuery("1780s"), { start: 1780, end: 1790 });
  assert.deepEqual(parseYearQuery("18th century"), { start: 1701, end: 1801 });
  assert.deepEqual(parseYearQuery("5th century BCE"), { start: -499, end: -399 });
  assert.equal(parseYearQuery("not a year"), null);
});
