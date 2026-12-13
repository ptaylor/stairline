import { test } from "node:test";
import assert from "node:assert/strict";

import { prepareTimeline } from "../js/timeline-model.js";
import { fitView } from "../js/viewer/geometry.js";
import { hitTest, layoutViewer } from "../js/viewer/layout.js";

function smallData() {
  return {
    meta: { bounds: { start_year: 1600, end_year: 1900 } },
    content: {
      tracks: [
        {
          id: "t1",
          name: "A",
          group_id: "g1",
          order: 0,
          color: "gold",
          start: { year: 1600, precision: "year" },
          end: { year: 1800, precision: "year" },
        },
        { id: "t2", name: "B", group_id: "g1", order: 1, color: "blue" },
      ],
      groups: [{ id: "g1", name: "Group" }],
      events: [
        {
          id: "e1",
          track_id: "t1",
          title: "One",
          start: { year: 1700, precision: "year" },
          importance: 4,
          source: { label: "X", url: "https://example.com" },
        },
        {
          id: "e2",
          track_id: "t2",
          title: "Two",
          start: { year: 1750, precision: "year" },
          importance: 3,
        },
      ],
    },
  };
}

function layout(prepared, overrides = {}) {
  return layoutViewer({
    prepared,
    view: fitView(prepared.bounds),
    width: 1000,
    height: 500,
    gutter: 180,
    axisHeight: 38,
    laneHeight: 44,
    groupHeaderHeight: 28,
    scrollTop: 0,
    collapsedGroups: new Set(),
    selectedKey: null,
    hoverKey: null,
    searchKeys: new Set(),
    maxLabels: 50,
    ...overrides,
  });
}

test("layout builds group, lanes, marks, labels and hit boxes", () => {
  const prepared = prepareTimeline(smallData());
  const result = layout(prepared);
  assert.equal(result.totalHeight, 28 + 44 + 44);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0].type, "group");
  assert.ok(result.marks.some((mark) => mark.type === "track-span"));
  assert.equal(result.hitBoxes.length, 2);
  assert.equal(result.labels.length, 2);
  const hit = hitTest(result, result.hitBoxes[0].x + 4, result.hitBoxes[0].y + 4);
  assert.ok(hit && hit.event);
});

test("collapsing a group removes its tracks from the layout", () => {
  const prepared = prepareTimeline(smallData());
  const result = layout(prepared, { collapsedGroups: new Set(["g1"]) });
  assert.equal(result.totalHeight, 28);
  assert.equal(result.rows.length, 1);
  assert.equal(result.hitBoxes.length, 0);
  assert.equal(result.groupHitBoxes.length, 1);
});

test("a dense track becomes density marks rather than individual marks", () => {
  const events = Array.from({ length: 300 }, (_, index) => ({
    id: `e${index}`,
    track_id: "t1",
    title: `Event ${index}`,
    start: { year: 1600 + index, precision: "year" },
    importance: 3,
  }));
  const prepared = prepareTimeline({
    meta: { bounds: { start_year: 1600, end_year: 1900 } },
    content: {
      tracks: [{ id: "t1", name: "Dense", color: "gold" }],
      groups: [],
      events,
    },
  });
  const result = layoutViewer({
    prepared,
    view: fitView(prepared.bounds),
    width: 800,
    height: 500,
    gutter: 180,
    axisHeight: 38,
    laneHeight: 44,
    groupHeaderHeight: 28,
    scrollTop: 0,
    collapsedGroups: new Set(),
    selectedKey: null,
    hoverKey: null,
    searchKeys: new Set(),
    maxLabels: 50,
  });
  assert.ok(result.marks.some((mark) => mark.type === "density"));
  assert.equal(result.hitBoxes.length, 0);
});

test("a 200-track/2000-event timeline lays out within a generous budget", () => {
  const tracks = Array.from({ length: 200 }, (_, index) => ({
    id: `t${index}`,
    name: `Track ${index}`,
    order: index,
    color: "gold",
  }));
  const events = [];
  for (let track = 0; track < 200; track += 1) {
    for (let index = 0; index < 10; index += 1) {
      events.push({
        id: `e${track}_${index}`,
        track_id: `t${track}`,
        title: `Event ${track}-${index}`,
        start: { year: 1600 + ((track * 7 + index * 13) % 300), precision: "year" },
        importance: 3,
      });
    }
  }
  const preparedStart = performance.now();
  const prepared = prepareTimeline({
    meta: { bounds: { start_year: 1600, end_year: 1900 } },
    content: { tracks, groups: [], events },
  });
  const preparedTime = performance.now() - preparedStart;
  const layoutStart = performance.now();
  const result = layoutViewer({
    prepared,
    view: fitView(prepared.bounds),
    width: 1200,
    height: 760,
    gutter: 200,
    axisHeight: 38,
    laneHeight: 44,
    groupHeaderHeight: 28,
    scrollTop: 0,
    collapsedGroups: new Set(),
    selectedKey: null,
    hoverKey: null,
    searchKeys: new Set(),
    maxLabels: 120,
  });
  const layoutTime = performance.now() - layoutStart;
  assert.equal(prepared.events.length, 2000);
  assert.ok(result.rows.length > 0);
  assert.ok(preparedTime < 1500, `prepare took ${preparedTime.toFixed(1)}ms`);
  assert.ok(layoutTime < 1500, `layout took ${layoutTime.toFixed(1)}ms`);
  test.diagnostic?.(`prepare ${preparedTime.toFixed(1)}ms, layout ${layoutTime.toFixed(1)}ms`);
});
