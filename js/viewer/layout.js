/** Layout packed track lanes, marks, labels and hit boxes for the canvas. Pure. */

import { xFor } from "./geometry.js";

function overlap(a, b, padding = 3) {
  return !(
    a.x + a.w + padding < b.x ||
    b.x + b.w + padding < a.x ||
    a.y + a.h + padding < b.y ||
    b.y + b.h + padding < a.y
  );
}

function trackExtent(prepared, track) {
  let start = null;
  let end = null;
  const span = prepared.trackSpan(track);
  if (span) {
    start = span[0];
    end = span[1];
  }
  for (const event of prepared.eventsByTrack.get(track.id) || []) {
    if (!event.range) continue;
    start = start === null ? event.range[0] : Math.min(start, event.range[0]);
    end = end === null ? event.range[1] : Math.max(end, event.range[1]);
  }
  if (start === null) {
    start = prepared.bounds[0];
    end = start;
  }
  return [start, end];
}

/**
 * Pack tracks into rows by their lifespan (and event extent). Two tracks share
 * a row when the first ends before the second begins. The old one-lane-per-track
 * layout, with a fixed name gutter, is deliberately gone: a person's label sits
 * at the start of that person's line and the row is reused after the line ends.
 */
export function layoutViewer({
  prepared,
  view,
  width,
  height,
  axisHeight,
  laneHeight,
  topPadding = 20,
  scrollTop = 0,
  selectedKey = null,
  selectedTrackKey = null,
  selectedLinkKey = null,
  hoverKey = null,
  searchKeys = new Set(),
  searchTrackKeys = new Set(),
  maxLabels = 120,
}) {
  const gutter = 0;
  const plotWidth = Math.max(1, width);
  const overscan = laneHeight;
  const rows = [];
  const marks = [];
  const labels = [];
  const trackLabels = [];
  const trackLabelHitBoxes = [];
  const linkLabels = [];
  const hitBoxes = [];
  const trackHitBoxes = [];
  const linkHitBoxes = [];
  const trackGeometry = new Map();
  const candidates = [];
  let visibleEventCount = 0;

  const eventsInView = (track) =>
    (prepared.eventsByTrack.get(track.id) || []).filter(
      (event) =>
        !event.undated &&
        !event.outside &&
        event.range &&
        event.range[1] >= view.start &&
        event.range[0] <= view.end,
    );

  const entries = prepared.tracks
    .map((track, order) => {
      const [start, end] = trackExtent(prepared, track);
      return { track, order, start, end, lane: 0 };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end || a.order - b.order);

  const laneEnds = [];
  for (const entry of entries) {
    let lane = laneEnds.findIndex((end) => end <= entry.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(entry.end);
    } else {
      laneEnds[lane] = Math.max(laneEnds[lane], entry.end);
    }
    entry.lane = lane;
  }

  const selectedEntry = selectedTrackKey
    ? entries.find((entry) => entry.track.id === selectedTrackKey) || null
    : null;
  const selectedVisibleCount = selectedEntry
    ? eventsInView(selectedEntry.track).length
    : 0;
  const expandedHeight = selectedVisibleCount
    ? Math.min(
        440,
        laneHeight + Math.max(1, Math.ceil(selectedVisibleCount / 2)) * 2 * 20 + 48,
      )
    : laneHeight;
  const laneHeights = laneEnds.map((_, lane) =>
    selectedEntry && lane === selectedEntry.lane ? expandedHeight : laneHeight,
  );
  const laneOffsets = [];
  let runningHeight = topPadding;
  for (const height of laneHeights) {
    laneOffsets.push(runningHeight);
    runningHeight += height;
  }

  const placed = [];
  for (const entry of entries) {
    const track = entry.track;
    const rowHeight = laneHeights[entry.lane] || laneHeight;
    const rowY = laneOffsets[entry.lane] || 0;
    const screenY = axisHeight + rowY - scrollTop;
    const visible =
      screenY + rowHeight > axisHeight - overscan && screenY < height + overscan;
    const centerY = screenY + rowHeight / 2;
    trackGeometry.set(track.id, { screenY, centerY, rowHeight, visible });
    if (!visible) continue;
    const isTrackSelected = track.id === selectedTrackKey;
    const isTrackSearch = searchTrackKeys.has(track.id);

    const extentX1 = xFor(Math.max(entry.start, view.start), view, plotWidth, gutter);
    const extentX2 = xFor(Math.min(entry.end, view.end), view, plotWidth, gutter);
    rows.push({
      type: "track",
      track,
      lane: entry.lane,
      y: rowY,
      height: rowHeight,
      screenY,
      selected: isTrackSelected,
      x1: Math.max(0, extentX1 - 6),
      x2: Math.min(width, extentX2 + 6),
    });
    const visibleEvents = eventsInView(track);
    visibleEventCount += visibleEvents.length;

    const spanRange = prepared.trackSpan(track);
    if (spanRange && spanRange[1] >= view.start && spanRange[0] <= view.end) {
      const x1 = xFor(Math.max(spanRange[0], view.start), view, plotWidth, gutter);
      const x2 = xFor(Math.min(spanRange[1], view.end), view, plotWidth, gutter);
      if (x2 > 0 && x1 < width) {
        marks.push({
          type: "track-span",
          x1,
          x2,
          y: centerY,
          color: track.color,
          selected: isTrackSelected,
          search: isTrackSearch,
          inferred: !track.start,
        });
      }
    }

    if (extentX2 >= extentX1) {
      trackHitBoxes.push({
        x: Math.max(0, extentX1 - 10),
        y: screenY,
        w: Math.max(48, extentX2 - extentX1 + 20),
        h: rowHeight,
        track,
      });
    }

    const dense = visibleEvents.length > plotWidth / 8;
    if (dense) {
      const buckets = new Map();
      for (const event of visibleEvents) {
        const x = xFor(event.nominal ?? event.range[0], view, plotWidth, gutter);
        if (x < 0 || x > width) continue;
        const bucket = Math.floor(x / 4);
        buckets.set(bucket, (buckets.get(bucket) || 0) + 1);
      }
      for (const [bucket, count] of buckets) {
        marks.push({
          type: "density",
          x: bucket * 4 + 2,
          y: centerY,
          count,
          color: track.color,
        });
      }
    }

    const importanceThreshold =
      visibleEvents.length > 40 ? 4 : visibleEvents.length > 15 ? 3 : 2;

    for (const [eventIndex, event] of visibleEvents.entries()) {
      const isSelected = event.key === selectedKey;
      const isHover = event.key === hoverKey;
      const isSearch = searchKeys.has(event.key);
      const priority = isSelected
        ? 100
        : isSearch
          ? 90
          : isHover
            ? 80
            : isTrackSelected
              ? 70
              : event.importance * 10;
      if (dense && !isSelected && !isHover && !isSearch && !isTrackSelected) continue;

      const x1 = xFor(event.range[0], view, plotWidth, gutter);
      const x2 = xFor(event.range[1], view, plotWidth, gutter);
      if (x2 < 0 || x1 > width) continue;
      const clampedX1 = Math.max(0, x1);
      const clampedX2 = Math.min(width, x2);
      const mark = {
        type: event.end ? "span" : "point",
        x1: clampedX1,
        x2: clampedX2,
        x: (clampedX1 + clampedX2) / 2,
        y: centerY,
        event,
        track,
        color: track.color,
        selected: isSelected,
        hovered: isHover,
        search: isSearch,
      };
      marks.push(mark);

      const hitW = Math.max(18, clampedX2 - clampedX1 + 18);
      const hitH = Math.max(28, laneHeight - 8);
      hitBoxes.push({
        x: (clampedX1 + clampedX2) / 2 - hitW / 2,
        y: centerY - hitH / 2,
        w: hitW,
        h: hitH,
        event,
        track,
      });

      if (
        isSelected ||
        isHover ||
        isSearch ||
        isTrackSelected ||
        (!dense && event.importance >= importanceThreshold)
      ) {
        candidates.push({
          event,
          mark,
          centerY,
          priority,
          trackSelected: isTrackSelected,
          trackIndex: eventIndex,
        });
      }
    }

    // The track name sits immediately to the left of its own line. It claims
    // its box before event labels and link labels are placed.
    if (entry.start <= view.end && entry.end >= view.start) {
      const text = track.name;
      const desired = Math.min(240, text.length * 6.8 + 14);
      const startX = xFor(Math.max(entry.start, view.start), view, plotWidth, gutter);
      const startedBeforeView = entry.start < view.start;
      const y = centerY;
      if (y - 8 > axisHeight) {
        let minX = 4;
        if (!startedBeforeView) {
          for (const other of placed) {
            if (other.y + other.h + 4 < y - 8 || other.y > y + 8 + 4) continue;
            minX = Math.max(minX, other.x + other.w + 6);
          }
        }
        const available = startedBeforeView ? desired : Math.max(0, startX - 6 - minX);
        let labelWidth = Math.min(desired, available || 0);
        let atLeftEdge = startedBeforeView;
        if (labelWidth < 12 && startX < 60) {
          // No padding on the left (for example a fixture fitted exactly to its
          // bounds): keep the name visible at the edge rather than dropping it.
          labelWidth = desired;
          atLeftEdge = true;
        }
        if (labelWidth >= 12) {
          const x = atLeftEdge
            ? 4
            : Math.max(minX, startX - 6 - labelWidth);
          const box = { x, y: y - 8, w: labelWidth, h: 16 };
          if (x + labelWidth <= width - 4 && !placed.some((other) => overlap(other, box))) {
            trackLabels.push({
              x,
              y,
              text,
              track,
              width: labelWidth,
              selected: isTrackSelected,
              search: isTrackSearch,
            });
            trackLabelHitBoxes.push({
              x,
              y: y - 8,
              w: labelWidth,
              h: 16,
              track,
            });
            placed.push(box);
          }
        }
      }
    }
  }

  for (const link of prepared.links || []) {
    const fromGeom = trackGeometry.get(link.from_track);
    const toGeom = trackGeometry.get(link.to_track);
    if (!fromGeom || !toGeom || !fromGeom.visible || !toGeom.visible) continue;
    if (link.range[1] < view.start || link.range[0] > view.end) continue;
    const x = xFor(link.nominal, view, plotWidth, gutter);
    if (x < 0 || x > width) continue;
    const toX = Math.max(0, Math.min(width - 2, x + 10));
    const fromY = fromGeom.centerY;
    const toY = toGeom.centerY;
    const selected = link.key === selectedLinkKey;
    marks.push({
      type: "link",
      link,
      fromX: x,
      fromY,
      toX,
      toY,
      x,
      y: (fromY + toY) / 2,
      color: link.toTrack.color,
      selected,
    });
    linkHitBoxes.push({
      x: Math.min(x, toX) - 10,
      y: Math.min(fromY, toY) - 10,
      w: Math.abs(toX - x) + 20,
      h: Math.max(24, Math.abs(toY - fromY) + 20),
      link,
    });
    const text = link.label || (link.type === "merge" ? "Merge" : "Split");
    const labelWidth = Math.min(180, text.length * 6.2 + 14);
    let lx = Math.max(4, Math.min(width - labelWidth - 4, x + 14));
    const ly = Math.max(axisHeight + 10, Math.min(height - 10, (fromY + toY) / 2));
    let box = { x: lx, y: ly - 10, w: labelWidth, h: 14 };
    for (let guard = 0; guard < 4; guard += 1) {
      const blocker = placed.find((other) => overlap(other, box));
      if (!blocker) break;
      lx = blocker.x + blocker.w + 6;
      box = { x: lx, y: ly - 10, w: labelWidth, h: 14 };
    }
    if (lx + labelWidth <= width - 4 && !placed.some((other) => overlap(other, box))) {
      linkLabels.push({ x: lx, y: ly, text, link, width: labelWidth, selected });
      placed.push(box);
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || a.mark.x - b.mark.x);
  for (const candidate of candidates) {
    if (labels.length >= maxLabels) break;
    const text = candidate.event.title;
    const labelWidth = Math.min(240, text.length * 6.4 + 12);
    const x = Math.max(
      4 + labelWidth / 2,
      Math.min(width - labelWidth / 2 - 4, candidate.mark.x),
    );
    // Prefer below the line: the track name already uses the space above it.
    // A selected track expands its row and may use tiers above and below,
    // alternating so dense events do not all stack on one side.
    let positions;
    if (candidate.trackSelected) {
      const belowFirst = candidate.trackIndex % 2 === 0;
      const base = belowFirst ? candidate.centerY + 30 : candidate.centerY - 26;
      const step = belowFirst ? 18 : -18;
      positions = Array.from({ length: 14 }, (_, tier) => base + tier * step);
    } else {
      positions = [candidate.centerY + 22, candidate.centerY - 22];
    }
    let chosen = null;
    for (const y of positions) {
      if (y - 10 < axisHeight + 2 || y + 4 > height - 2) continue;
      const box = { x: x - labelWidth / 2, y: y - 10, w: labelWidth, h: 14 };
      if (!placed.some((other) => overlap(other, box))) {
        placed.push(box);
        chosen = y;
        break;
      }
    }
    if (chosen === null) continue;
    labels.push({
      x,
      y: chosen,
      text,
      event: candidate.event,
      track: candidate.event.track,
      selected: candidate.mark.selected,
      search: candidate.mark.search,
      leader: candidate.trackSelected,
      markX: candidate.mark.x,
      markY: candidate.centerY,
      color: candidate.mark.color,
    });
  }

  return {
    rows,
    marks,
    labels,
    trackLabels,
    trackLabelHitBoxes,
    linkLabels,
    hitBoxes,
    trackHitBoxes,
    linkHitBoxes,
    groupHitBoxes: [],
    totalHeight: Math.max(1, runningHeight),
    plotWidth,
    axisHeight,
    laneHeight,
    gutter,
    visibleEventCount,
  };
}

export function hitTest(layout, x, y) {
  for (let index = layout.hitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.hitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { event: box.event, track: box.track, box };
    }
  }
  for (let index = layout.trackLabelHitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.trackLabelHitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { track: box.track, label: true, box };
    }
  }
  for (let index = layout.linkHitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.linkHitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { link: box.link, box };
    }
  }
  for (let index = layout.trackHitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.trackHitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { track: box.track, box };
    }
  }
  return null;
}
