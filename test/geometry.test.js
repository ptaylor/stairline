import { test } from "node:test";
import assert from "node:assert/strict";

import {
  clampView,
  fitView,
  pan,
  presetView,
  tickStep,
  ticksFor,
  visibleSpanLabel,
  xFor,
  yearAt,
  zoomAt,
} from "../js/viewer/geometry.js";

test("fit and clamping keep the view inside the timeline", () => {
  assert.deepEqual(fitView([1600, 1900]), { start: 1600, end: 1900 });
  assert.deepEqual(clampView({ start: -10, end: 10 }, [0, 100]), { start: 0, end: 20 });
  assert.deepEqual(clampView({ start: 95, end: 120 }, [0, 100]), { start: 75, end: 100 });
  assert.deepEqual(pan({ start: 20, end: 40 }, -5, [0, 100]), { start: 15, end: 35 });
});

test("zoom keeps the anchor in place and respects the minimum span", () => {
  const zoomed = zoomAt({ start: 1600, end: 1900 }, 2, 1750, [1600, 1900]);
  assert.ok(zoomed.end - zoomed.start < 300);
  assert.ok(zoomed.start <= 1750 && zoomed.end >= 1750);
  const tiny = zoomAt({ start: 1600, end: 1601 }, 1000, 1600.5, [1600, 1900]);
  assert.ok(tiny.end - tiny.start >= 0.5);
});

test("presets choose year, decade, century and fit windows", () => {
  const view = { start: 1600, end: 1900 };
  assert.deepEqual(presetView(view, [1600, 1900], "fit"), { start: 1600, end: 1900 });
  const year = presetView(view, [1600, 1900], "year", 1789);
  assert.equal(year.end - year.start, 1);
  const decade = presetView(view, [1600, 1900], "decade", 1789);
  assert.equal(decade.end - decade.start, 10);
  const century = presetView(view, [1600, 1900], "century", 1789);
  assert.equal(century.end - century.start, 100);
});

test("ticks are aligned and labelled", () => {
  assert.equal(tickStep(300, 620), 50);
  const ticks = ticksFor({ start: 1600, end: 1900 }, 800, 180);
  assert.ok(ticks.length >= 5);
  assert.equal(ticks[0].label, "1600");
  assert.ok(ticks.every((tick) => tick.x >= 180));
  const bce = ticksFor({ start: -400, end: 100 }, 800, 180);
  assert.ok(bce.some((tick) => tick.label.includes("BCE")));
  assert.ok(bce.some((tick) => tick.label.includes("CE")));
  assert.ok(!bce.some((tick) => tick.label === "0"));
});

test("screen and year mapping round-trip", () => {
  const view = { start: 1600, end: 1900 };
  assert.equal(xFor(1600, view, 620, 180), 180);
  assert.equal(xFor(1900, view, 620, 180), 800);
  assert.ok(Math.abs(yearAt(490, view, 620, 180) - 1750) < 0.01);
  assert.equal(visibleSpanLabel({ start: 1567, end: 1911 }), "1567–1910");
});
