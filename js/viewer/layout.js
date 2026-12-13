/** Layout visible lanes, marks, hit boxes and labels for the canvas. Pure. */

import { xFor } from "./geometry.js";

function overlap(a, b, padding = 3) {
  return !(
    a.x + a.w + padding < b.x ||
    b.x + b.w + padding < a.x ||
    a.y + a.h + padding < b.y ||
    b.y + b.h + padding < a.y
  );
}

export function layoutViewer({
  prepared,
  view,
  width,
  height,
  gutter,
  axisHeight,
  laneHeight,
  groupHeaderHeight = 28,
  scrollTop = 0,
  collapsedGroups = new Set(),
  selectedKey = null,
  hoverKey = null,
  searchKeys = new Set(),
  maxLabels = 120,
}) {
  const plotWidth = Math.max(1, width - gutter);
  const overscan = laneHeight * 2;
  const rows = [];
  const marks = [];
  const labels = [];
  const hitBoxes = [];
  const groupHitBoxes = [];
  const candidates = [];
  let visibleEventCount = 0;
  let contentY = 0;
  let currentGroup = null;
  let skipGroup = false;

  const addCandidate = (event, mark, centerY, priority) => {
    candidates.push({ event, mark, centerY, priority });
  };

  for (const track of prepared.tracks) {
    const groupId = track.group_id || null;
    if (groupId !== currentGroup) {
      currentGroup = groupId;
      skipGroup = false;
      if (groupId) {
        const group = prepared.groups.get(groupId) || { id: groupId, name: "Group" };
        const collapsed = collapsedGroups.has(groupId);
        const screenY = axisHeight + contentY - scrollTop;
        const visible =
          screenY + groupHeaderHeight > axisHeight - overscan && screenY < height + overscan;
        if (visible) {
          rows.push({
            type: "group",
            group,
            collapsed,
            y: contentY,
            height: groupHeaderHeight,
            screenY,
          });
          groupHitBoxes.push({
            x: 0,
            y: screenY,
            w: width,
            h: groupHeaderHeight,
            group,
            collapsed,
          });
        }
        contentY += groupHeaderHeight;
        if (collapsed) skipGroup = true;
      }
    }
    if (skipGroup) continue;

    const rowY = contentY;
    contentY += laneHeight;
    const screenY = axisHeight + rowY - scrollTop;
    const visible =
      screenY + laneHeight > axisHeight - overscan && screenY < height + overscan;
    if (!visible) continue;

    rows.push({ type: "track", track, y: rowY, height: laneHeight, screenY });
    const centerY = screenY + laneHeight / 2;
    const trackEvents = prepared.eventsByTrack.get(track.id) || [];
    const visibleEvents = trackEvents.filter(
      (event) =>
        !event.undated &&
        !event.outside &&
        event.range &&
        event.range[1] >= view.start &&
        event.range[0] <= view.end,
    );
    visibleEventCount += visibleEvents.length;

    const spanRange = prepared.trackSpan(track);
    if (spanRange && spanRange[1] >= view.start && spanRange[0] <= view.end) {
      const x1 = xFor(Math.max(spanRange[0], view.start), view, plotWidth, gutter);
      const x2 = xFor(Math.min(spanRange[1], view.end), view, plotWidth, gutter);
      if (x2 > gutter && x1 < width) {
        marks.push({ type: "track-span", x1, x2, y: centerY, color: track.color });
      }
    }

    const dense = visibleEvents.length > plotWidth / 8;
    if (dense) {
      const buckets = new Map();
      for (const event of visibleEvents) {
        const x = xFor(event.nominal ?? event.range[0], view, plotWidth, gutter);
        if (x < gutter || x > width) continue;
        const bucket = Math.floor((x - gutter) / 4);
        buckets.set(bucket, (buckets.get(bucket) || 0) + 1);
      }
      for (const [bucket, count] of buckets) {
        marks.push({
          type: "density",
          x: gutter + bucket * 4 + 2,
          y: centerY,
          count,
          color: track.color,
        });
      }
    }

    const importanceThreshold =
      visibleEvents.length > 40 ? 4 : visibleEvents.length > 15 ? 3 : 2;

    for (const event of visibleEvents) {
      const isSelected = event.key === selectedKey;
      const isHover = event.key === hoverKey;
      const isSearch = searchKeys.has(event.key);
      const priority = isSelected ? 100 : isSearch ? 90 : isHover ? 80 : event.importance * 10;
      if (dense && !isSelected && !isHover && !isSearch) continue;

      const x1 = xFor(event.range[0], view, plotWidth, gutter);
      const x2 = xFor(event.range[1], view, plotWidth, gutter);
      if (x2 < gutter || x1 > width) continue;
      const clampedX1 = Math.max(gutter, x1);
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
        (!dense && event.importance >= importanceThreshold)
      ) {
        addCandidate(event, mark, centerY, priority);
      }
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || a.mark.x - b.mark.x);
  const placed = [];
  for (const candidate of candidates) {
    if (labels.length >= maxLabels) break;
    const text = candidate.event.title;
    const labelWidth = Math.min(240, text.length * 6.4 + 12);
    const x = Math.max(
      gutter + labelWidth / 2 + 4,
      Math.min(width - labelWidth / 2 - 4, candidate.mark.x),
    );
    const positions = [candidate.centerY - 10, candidate.centerY + 18];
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
    });
  }

  return {
    rows,
    marks,
    labels,
    hitBoxes,
    groupHitBoxes,
    totalHeight: Math.max(1, contentY),
    plotWidth,
    axisHeight,
    laneHeight,
    gutter,
    visibleEventCount,
  };
}

export function hitTest(layout, x, y) {
  for (let index = layout.groupHitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.groupHitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { group: box.group, collapsed: box.collapsed, box };
    }
  }
  for (let index = layout.hitBoxes.length - 1; index >= 0; index -= 1) {
    const box = layout.hitBoxes[index];
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return { event: box.event, track: box.track, box };
    }
  }
  return null;
}
