/** Normalise a stored timeline for the viewer. Pure; no DOM. */

import { astroYear, dateRange, formatDate } from "./date-model.js";
import { fold } from "./viewer/search.js";

export function prepareTimeline(data) {
  const meta = data.meta || {};
  const content = data.content || {};
  const groups = new Map();
  for (const group of content.groups || []) groups.set(group.id, group);

  const tracks = (content.tracks || [])
    .slice()
    .sort(
      (a, b) =>
        Number(a.order || 0) - Number(b.order || 0) ||
        String(a.name).localeCompare(String(b.name)),
    );

  let bounds;
  const startYear = Number(meta.bounds && meta.bounds.start_year);
  const endYear = Number(meta.bounds && meta.bounds.end_year);
  if (Number.isFinite(startYear) && Number.isFinite(endYear) && startYear !== 0 && endYear !== 0) {
    bounds = [astroYear(startYear), astroYear(endYear) + 1];
  } else {
    bounds = [1, 2];
  }

  const eventsByTrack = new Map(tracks.map((track) => [track.id, []]));
  const trackById = new Map(tracks.map((track) => [track.id, track]));
  const allEvents = [];
  for (const raw of content.events || []) {
    const track = trackById.get(raw.track_id);
    if (!track) continue;
    const startRange = dateRange(raw.start);
    const endRange = raw.end ? dateRange(raw.end) : null;
    const range = startRange
      ? endRange
        ? [startRange[0], Math.max(endRange[1], startRange[1])]
        : startRange
      : null;
    const undated = !range;
    const outside = range
      ? range[0] < bounds[0] || range[1] > bounds[1]
      : false;
    const event = {
      ...raw,
      key: raw.id,
      track,
      trackId: raw.track_id,
      range,
      sortStart: range ? range[0] : Infinity,
      nominal: range ? (range[0] + range[1]) / 2 : null,
      undated,
      outside,
    };
    event.searchText = fold(
      [
        raw.title,
        raw.description,
        track.name,
        ...(Array.isArray(raw.tags) ? raw.tags : []),
        formatDate(raw.start, { short: true }),
      ].join(" "),
    );
    eventsByTrack.get(track.id).push(event);
    allEvents.push(event);
  }

  for (const list of eventsByTrack.values()) {
    list.sort((a, b) => a.sortStart - b.sortStart);
  }
  allEvents.sort((a, b) => a.sortStart - b.sortStart);

  const eventExtentByTrack = new Map();
  for (const [trackId, list] of eventsByTrack) {
    let first = null;
    let last = null;
    for (const event of list) {
      if (!event.range) continue;
      first = first === null ? event.range[0] : Math.min(first, event.range[0]);
      last = last === null ? event.range[1] : Math.max(last, event.range[1]);
    }
    if (first !== null && last !== null) eventExtentByTrack.set(trackId, [first, last]);
  }

  const links = [];
  const linksByTrack = new Map(tracks.map((track) => [track.id, []]));
  for (const raw of content.links || []) {
    const fromTrack = trackById.get(raw.from_track);
    const toTrack = trackById.get(raw.to_track);
    const range = raw.date ? dateRange(raw.date) : null;
    if (!fromTrack || !toTrack || !range) continue;
    const link = {
      ...raw,
      key: raw.id,
      fromTrack,
      toTrack,
      range,
      nominal: (range[0] + range[1]) / 2,
      outside: range[0] < bounds[0] || range[1] > bounds[1],
    };
    links.push(link);
    linksByTrack.get(fromTrack.id).push(link);
    linksByTrack.get(toTrack.id).push(link);
  }

  return {
    meta,
    tracks,
    groups,
    eventsByTrack,
    events: allEvents,
    links,
    linksByTrack,
    undated: allEvents.filter((event) => event.undated),
    outside: allEvents.filter((event) => !event.undated && event.outside),
    bounds,
    trackSpan: (track) => {
      if (!track.start) {
        // A theme without a lifespan still deserves a visible line between
        // its first and last dated event. The caller marks it as inferred.
        return eventExtentByTrack.get(track.id) || null;
      }
      const start = dateRange(track.start);
      if (!start) return null;
      const end = track.end ? dateRange(track.end) : null;
      // No end means the subject is ongoing: draw it to the end of the
      // timeline (the present in a well-bounded brief), never a lone point.
      return end
        ? [start[0], Math.max(end[1], start[0])]
        : [start[0], Math.max(start[1], bounds[1])];
    },
  };
}

export function eventDateLabel(event) {
  return formatDate(event && event.start);
}

export function eventReference(event) {
  const source = event && event.source;
  if (!source || !source.url) return null;
  return source;
}
