import { test } from "node:test";
import assert from "node:assert/strict";

import { prepareTimeline } from "../js/timeline-model.js";
import { fold, searchEvents, searchTracks } from "../js/viewer/search.js";

function sampleData() {
  return {
    meta: {
      name: "Test",
      bounds: { start_year: 1600, end_year: 1800 },
      counts: { tracks: 2, events: 3 },
    },
    content: {
      tracks: [
        { id: "t1", name: "J. S. Bach", color: "gold" },
        { id: "t2", name: "Mozart", color: "blue" },
      ],
      groups: [],
      events: [
        {
          id: "e1",
          track_id: "t1",
          title: "Café music",
          description: "A café piece",
          start: { year: 1700, precision: "year" },
        },
        {
          id: "e2",
          track_id: "t1",
          title: "Passion",
          start: { year: 1727, precision: "year" },
        },
        {
          id: "e3",
          track_id: "t2",
          title: "Later work",
          start: { year: 2000, precision: "year" },
        },
      ],
    },
  };
}

test("fold removes accents, case and punctuation", () => {
  assert.equal(fold("Café — Music!"), "cafe music");
});

test("prepareTimeline indexes events, tracks and out-of-range dates", () => {
  const prepared = prepareTimeline(sampleData());
  assert.equal(prepared.tracks.length, 2);
  assert.equal(prepared.events.length, 3);
  assert.equal(prepared.eventsByTrack.get("t1").length, 2);
  assert.equal(prepared.outside.length, 1);
  assert.equal(prepared.outside[0].id, "e3");
  assert.equal(prepared.undated.length, 0);
  assert.equal(prepared.eventsByTrack.get("t1")[1].title, "Passion");
});

test("search matches titles, descriptions, track names and accents", () => {
  const prepared = prepareTimeline(sampleData());
  assert.deepEqual(searchEvents(prepared, "cafe").map((e) => e.id), ["e1"]);
  assert.deepEqual(searchEvents(prepared, "passion").map((e) => e.id), ["e2"]);
  assert.deepEqual(searchEvents(prepared, "bach").map((e) => e.id), ["e1", "e2"]);
  assert.deepEqual(searchEvents(prepared, ""), []);
  assert.deepEqual(searchEvents(prepared, "nothing"), []);
});

test("ongoing and theme tracks still get a visible span", () => {
  const prepared = prepareTimeline(sampleData());
  const inferred = prepared.trackSpan(prepared.tracks[0]);
  assert.deepEqual(inferred, [1700, 1728]);
  const data = sampleData();
  data.content.tracks[0].start = { year: 1700, precision: "year" };
  const ongoing = prepareTimeline(data);
  const span = ongoing.trackSpan(ongoing.tracks[0]);
  assert.equal(span[0], 1700);
  assert.ok(span[1] >= 1801);
});

test("prepareTimeline indexes merge and split links with both endpoints", () => {
  const data = sampleData();
  data.content.links = [
    {
      id: "l1",
      type: "merge",
      from_track: "t2",
      to_track: "t1",
      date: { year: 1750, precision: "year" },
      label: "Mozart merged into Bach",
    },
  ];
  const prepared = prepareTimeline(data);
  assert.equal(prepared.links.length, 1);
  assert.equal(prepared.links[0].fromTrack.id, "t2");
  assert.equal(prepared.links[0].toTrack.id, "t1");
  assert.equal(prepared.links[0].range[0], 1750);
  assert.equal(prepared.linksByTrack.get("t1").length, 1);
  assert.equal(prepared.linksByTrack.get("t2").length, 1);
});

test("track search matches the track directly, including accents", () => {
  const prepared = prepareTimeline(sampleData());
  assert.deepEqual(searchTracks(prepared, "bach").map((t) => t.id), ["t1"]);
  assert.deepEqual(searchTracks(prepared, "mozart").map((t) => t.id), ["t2"]);
  assert.deepEqual(searchTracks(prepared, ""), []);
  assert.deepEqual(searchTracks(prepared, "nothing"), []);
});
