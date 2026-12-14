import { getTimeline } from "../api.js";
import { formatDate, formatBounds, parseYearQuery } from "../date-model.js";
import { prepareTimeline } from "../timeline-model.js";
import {
  clampView,
  fitView,
  pan,
  panByPixels,
  presetView,
  span,
  visibleSpanLabel,
  yearAt,
  zoomAt,
} from "../viewer/geometry.js";
import { hitTest, layoutViewer } from "../viewer/layout.js";
import { drawViewer, resolveColors } from "../viewer/render.js";
import { searchEvents, searchTracks } from "../viewer/search.js";
import { renderTable } from "../viewer/table.js";
import {
  clear,
  debounce,
  el,
  errorMessage,
  formatCounts,
  toast,
} from "../ui.js";

const AXIS_HEIGHT = 38;

function summary(prepared) {
  const meta = prepared.meta;
  const counts = meta.counts || {
    tracks: prepared.tracks.length,
    events: prepared.events.length,
  };
  const unreferenced = prepared.events.filter((event) => !event.source?.url).length;
  const withoutLifespan = prepared.tracks.filter((track) => !track.start).length;
  const row = el(
    "div",
    { class: "metadata-summary" },
    el("span", { text: formatBounds(meta.bounds) }),
    el("span", { text: formatCounts(counts) }),
    withoutLifespan
      ? el("span", {
          text: `${withoutLifespan} ${withoutLifespan === 1 ? "track" : "tracks"} without lifespans`,
        })
      : null,
    prepared.undated.length
      ? el("span", { text: `${prepared.undated.length} undated` })
      : null,
    prepared.outside.length
      ? el("span", { text: `${prepared.outside.length} outside range` })
      : null,
    unreferenced
      ? el("span", { class: "viewer-warning", text: `${unreferenced} without references` })
      : null,
  );
  return row;
}

function detailsFor(event) {
  const reference =
    event.source && /^https?:\/\//i.test(event.source.url)
      ? el("a", {
          href: event.source.url,
          target: "_blank",
          rel: "noopener noreferrer",
          text: event.source.label || "Reference",
        })
      : el("span", { class: "preview-unreferenced", text: "No reference" });
  return el(
    "div",
    { class: "viewer-details-inner" },
    el(
      "div",
      { class: "viewer-details-head" },
      el("h2", { text: event.title }),
      el("button", {
        class: "btn btn-quiet",
        type: "button",
        text: "Close",
        onclick: (click) => {
          const panel = click.target.closest(".viewer-popover, .viewer-details");
          if (panel) panel.hidden = true;
        },
      }),
    ),
    el("p", {
      class: "viewer-details-meta",
      text: [
        event.track.name,
        formatDate(event.start),
        `certainty: ${(event.start && event.start.certainty) || "unknown"}`,
        `importance: ${event.importance || 3}`,
      ].join(" · "),
    }),
    event.description ? el("p", { text: event.description }) : null,
    el("p", { class: "viewer-details-reference" }, "Reference: ", reference),
    event.undated
      ? el("p", { class: "field-hint", text: "This event has no date, so it is not plotted on the axis." })
      : null,
    event.outside
      ? el("p", { class: "field-hint", text: "This event falls outside the confirmed timebounds." })
      : null,
  );
}

function detailsForTrack(track, prepared) {
  const events = prepared.eventsByTrack.get(track.id) || [];
  const start = track.start ? formatDate(track.start) : "no start date";
  const end = track.end ? formatDate(track.end) : "no end date";
  return el(
    "div",
    { class: "viewer-details-inner" },
    el(
      "div",
      { class: "viewer-details-head" },
      el("h2", { text: track.name }),
      el("button", {
        class: "btn btn-quiet",
        type: "button",
        text: "Close",
        onclick: (click) => {
          const panel = click.target.closest(".viewer-popover, .viewer-details");
          if (panel) panel.hidden = true;
        },
      }),
    ),
    el("p", {
      class: "viewer-details-meta",
      text: `${start} – ${end} · ${events.length} ${events.length === 1 ? "event" : "events"}`,
    }),
    track.description ? el("p", { text: track.description }) : null,
    el("p", {
      class: "field-hint",
      text: "The row is expanded so every event on this track has a label with a leader line.",
    }),
  );
}

function detailsForLink(link) {
  const heading = link.label || (link.type === "merge" ? "Merge" : "Split");
  const direction =
    link.type === "merge"
      ? `${link.fromTrack.name} merged into ${link.toTrack.name}`
      : `${link.toTrack.name} split from ${link.fromTrack.name}`;
  const reference =
    link.source && /^https?:\/\//i.test(link.source.url)
      ? el("a", {
          href: link.source.url,
          target: "_blank",
          rel: "noopener noreferrer",
          text: link.source.label || "Reference",
        })
      : el("span", { class: "preview-unreferenced", text: "No reference" });
  return el(
    "div",
    { class: "viewer-details-inner" },
    el(
      "div",
      { class: "viewer-details-head" },
      el("h2", { text: heading }),
      el("button", {
        class: "btn btn-quiet",
        type: "button",
        text: "Close",
        onclick: (click) => {
          const panel = click.target.closest(".viewer-popover, .viewer-details");
          if (panel) panel.hidden = true;
        },
      }),
    ),
    el("p", {
      class: "viewer-details-meta",
      text: `${link.type === "merge" ? "Merge" : "Split"} · ${formatDate(link.date)} · ${direction}`,
    }),
    link.description ? el("p", { text: link.description }) : null,
    el("p", { class: "viewer-details-reference" }, "Reference: ", reference),
  );
}

export function mountViewer(data, timelineId, root, options = {}) {
  const prepared = prepareTimeline(data);
  const dataBounds = prepared.bounds;
  const pad = Math.max(0.5, (dataBounds[1] - dataBounds[0]) * 0.15);
  const viewBounds = [dataBounds[0] - pad, dataBounds[1] + pad];
  const embedded = Boolean(options.embedded);
  const eventByKey = new Map(prepared.events.map((event) => [event.key, event]));
  let view = fitView(viewBounds);
  let selectedKey = null;
  let selectedTrackKey = null;
  let selectedLinkKey = null;
  let hoverKey = null;
  let query = "";
  let matches = [];
  let trackMatches = [];
  let matchIndex = 0;
  let currentLayout = null;
  let raf = 0;
  let scrollExpected = -1;
  let dragging = false;
  let pointerId = null;
  let dragStartX = 0;
  let dragLastX = 0;
  let dragStartY = 0;

  const section = el("section", {
    class: embedded ? "viewer-screen viewer-embedded" : "viewer-screen",
  });
  const searchInput = el("input", {
    class: "search-input viewer-search",
    type: "search",
    placeholder: "Search events, tracks and dates",
    "aria-label": "Search this timeline",
    autocomplete: "off",
  });
  const gotoInput = el("input", {
    class: "goto-input",
    type: "text",
    placeholder: "Go to year",
    "aria-label": "Go to a year, decade or century",
    autocomplete: "off",
  });
  const gotoButton = el("button", { class: "btn", type: "button", text: "Go" });
  const tableButton = el("button", {
    class: "btn",
    type: "button",
    text: "List view",
    "aria-expanded": "false",
  });
  const presetButtons = ["fit", "century", "decade", "year"].map((preset) =>
    el("button", {
      class: "btn btn-quiet viewer-preset",
      type: "button",
      text: preset === "fit" ? "Fit" : preset[0].toUpperCase() + preset.slice(1),
      "data-preset": preset,
    }),
  );
  const status = el("p", {
    class: "viewer-status",
    role: "status",
    "aria-live": "polite",
  });
  const results = el("div", { class: "viewer-results", hidden: true });
  const canvas = el("canvas", { class: "viewer-canvas", "aria-hidden": "true" });
  const spacer = el("div", { class: "viewer-spacer" });
  const scroller = el("div", {
    class: "viewer-scroll",
    tabindex: "0",
    "aria-label": `Timeline canvas for ${prepared.meta.name || "this timeline"}. Arrow keys pan; plus and minus zoom; slash searches.`,
  });
  scroller.append(spacer);
  const tooltip = el("div", { class: "viewer-tooltip", hidden: true });
  const stage = el("div", { class: "viewer-stage" }, canvas, scroller, tooltip);
  const hscroll = el("div", {
    class: "viewer-hscroll",
    tabindex: "0",
    "aria-label": "Scroll the timeline from left to right",
  });
  const hscrollInner = el("div", { class: "viewer-hscroll-inner" });
  hscroll.append(hscrollInner);
  const minimap = el("canvas", {
    class: "viewer-minimap",
    "aria-hidden": "true",
  });
  const minimapWrap = el(
    "div",
    { class: "viewer-minimap-wrap", title: "Click or drag to move the view" },
    minimap,
  );
  const details = el("div", { class: "viewer-details", hidden: true });
  const popover = el("div", {
    class: "viewer-popover",
    role: "dialog",
    "aria-label": "Timeline details",
    hidden: true,
  });
  const tablePanel = el("div", { class: "viewer-table", hidden: true });
  const trays = el("div", { class: "viewer-trays" });
  const ctx = canvas.getContext("2d");
  const miniCtx = minimap.getContext("2d");

  const head = el(
    "div",
    { class: "screen-head" },
    el(
      "div",
      {},
      el("p", { class: "eyebrow", text: "Timeline" }),
      el("h1", { text: prepared.meta.name || "Timeline" }),
    ),
    el(
      "div",
      { class: "head-actions" },
      timelineId
        ? el("a", {
            class: "btn",
            href: `#/t/${encodeURIComponent(timelineId)}/metadata`,
            text: "LLM metadata",
          })
        : null,
      el("a", { class: "btn", href: "#/", text: "All timelines" }),
    ),
  );

  const toolbar = el(
    "div",
    { class: "viewer-toolbar" },
    searchInput,
    el("div", { class: "viewer-presets", "aria-label": "Zoom presets" }, ...presetButtons),
    el("div", { class: "viewer-goto" }, gotoInput, gotoButton),
    tableButton,
  );

  section.append(
    ...(embedded
      ? []
      : [
          head,
          el("p", { class: "lede", text: prepared.meta.description || "" }),
          summary(prepared),
        ]),
    toolbar,
    results,
    status,
    minimapWrap,
    stage,
    hscroll,
    details,
    popover,
    trays,
    tablePanel,
  );

  function buildTrays() {
    clear(trays);
    const makeTray = (title, events) => {
      if (!events.length) return null;
      return el(
        "details",
        { class: "viewer-tray" },
        el("summary", { text: `${title} (${events.length})` }),
        el(
          "div",
          { class: "viewer-tray-list" },
          ...events.map((event) =>
            el(
              "button",
              {
                class: "viewer-tray-item",
                type: "button",
                onclick: () => selectEvent(event),
              },
              el("span", { class: "viewer-tray-title", text: event.title }),
              el("span", {
                class: "viewer-tray-meta",
                text: `${event.track.name} · ${formatDate(event.start, { short: true })}`,
              }),
            ),
          ),
        ),
      );
    };
    const undatedTray = makeTray("Undated", prepared.undated);
    const outsideTray = makeTray("Outside the range", prepared.outside);
    if (undatedTray) trays.append(undatedTray);
    if (outsideTray) trays.append(outsideTray);
    trays.hidden = !undatedTray && !outsideTray;
  }
  buildTrays();

  const selectedEvent = () => (selectedKey ? eventByKey.get(selectedKey) : null);

  let popoverMode = null;

  function hidePopover() {
    popoverMode = null;
    if (!popover.hidden) popover.hidden = true;
  }

  function positionPopover() {
    if (!popoverMode || !currentLayout || popover.hidden) return;
    const stageRect = stage.getBoundingClientRect();
    let anchorX;
    let anchorY;
    let belowY;
    if (popoverMode.type === "event") {
      const mark = currentLayout.marks.find(
        (item) => item.event && item.event.key === popoverMode.event.key,
      );
      if (!mark) return;
      anchorX = stageRect.left + mark.x;
      anchorY = stageRect.top + mark.y - 8;
      belowY = stageRect.top + mark.y + 18;
    } else if (popoverMode.type === "track") {
      const track = popoverMode.track;
      const label =
        popoverMode.labelHint &&
        popoverMode.labelHint.track &&
        popoverMode.labelHint.track.id === track.id
          ? popoverMode.labelHint
          : currentLayout.trackLabels.find((item) => item.track.id === track.id);
      if (label) {
        anchorX = stageRect.left + label.x + label.width / 2;
        anchorY = stageRect.top + label.y - 12;
        belowY = stageRect.top + label.y + 18;
      } else {
        const box = currentLayout.trackHitBoxes.find(
          (item) => item.track.id === track.id,
        );
        if (!box) return;
        anchorX = stageRect.left + box.x + box.w / 2;
        anchorY = stageRect.top + box.y + 2;
        belowY = stageRect.top + box.y + 24;
      }
    } else {
      return;
    }
    const rect = popover.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(window.innerWidth - rect.width - 8, anchorX - rect.width / 2),
    );
    let top = anchorY - rect.height - 10;
    if (top < 8) top = belowY;
    top = Math.max(8, Math.min(window.innerHeight - rect.height - 8, top));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function showEventPopover(event) {
    popoverMode = { type: "event", event };
    popover.replaceChildren(detailsFor(event));
    popover.hidden = false;
    positionPopover();
  }

  function showTrackPopover(track, labelHint = null) {
    popoverMode = { type: "track", track, labelHint };
    popover.replaceChildren(detailsForTrack(track, prepared));
    popover.hidden = false;
    positionPopover();
  }

  function updateStatus(layout) {
    const parts = [visibleSpanLabel(view)];
    if (layout) {
      parts.push(
        `${layout.visibleEventCount} visible ${layout.visibleEventCount === 1 ? "event" : "events"}`,
      );
    }
    if (query) {
      parts.push(
        `${trackMatches.length} track ${trackMatches.length === 1 ? "match" : "matches"}`,
        `${matches.length} event ${matches.length === 1 ? "match" : "matches"}`,
      );
    }
    if (prepared.undated.length) parts.push(`${prepared.undated.length} undated`);
    if (prepared.outside.length) parts.push(`${prepared.outside.length} outside range`);
    const selected = selectedEvent();
    if (selected) parts.push(`selected: ${selected.title}`);
    status.textContent = parts.join(" · ");
  }

  function syncHScroll() {
    if (!section.isConnected) return;
    const width = Math.max(1, hscroll.clientWidth);
    const total = Math.max(1e-9, viewBounds[1] - viewBounds[0]);
    const visible = Math.max(1e-9, span(view));
    const ratio = total / visible;
    const contentWidth = Math.max(width, Math.min(width * ratio, 2_000_000));
    hscrollInner.style.width = `${contentWidth}px`;
    const max = Math.max(0, contentWidth - width);
    hscroll.classList.toggle("is-idle", max <= 0.5);
    const travel = Math.max(0, total - visible);
    const target = travel > 0 ? ((view.start - viewBounds[0]) / travel) * max : 0;
    if (Math.abs(hscroll.scrollLeft - target) > 1) {
      scrollExpected = target;
      hscroll.scrollLeft = target;
    }
  }

  function drawMinimap() {
    if (!miniCtx || !section.isConnected) return;
    const rect = minimapWrap.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = 34;
    const dpr = window.devicePixelRatio || 1;
    if (minimap.width !== Math.round(width * dpr) || minimap.height !== Math.round(height * dpr)) {
      minimap.width = Math.round(width * dpr);
      minimap.height = Math.round(height * dpr);
    }
    miniCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    miniCtx.clearRect(0, 0, width, height);
    const colors = resolveColors();
    miniCtx.fillStyle = colors.bgSoft;
    miniCtx.fillRect(0, 0, width, height);

    const bounds = viewBounds;
    const total = Math.max(1e-9, bounds[1] - bounds[0]);
    const buckets = Math.max(1, Math.floor(width / 3));
    const density = new Array(buckets).fill(0);
    for (const event of prepared.events) {
      if (!event.range || event.outside) continue;
      const start = Math.max(bounds[0], event.range[0]);
      const end = Math.min(bounds[1], event.range[1]);
      if (end < start) continue;
      const first = Math.min(buckets - 1, Math.floor(((start - bounds[0]) / total) * buckets));
      const last = Math.min(buckets - 1, Math.floor(((end - bounds[0]) / total) * buckets));
      for (let index = first; index <= last; index += 1) density[index] += 1;
    }
    const peak = Math.max(1, ...density);
    miniCtx.fillStyle = colors.accent;
    miniCtx.globalAlpha = 0.55;
    const bucketWidth = width / buckets;
    for (let index = 0; index < buckets; index += 1) {
      if (!density[index]) continue;
      const barHeight = Math.max(2, (density[index] / peak) * (height - 8));
      miniCtx.fillRect(index * bucketWidth, height - barHeight, Math.max(1, bucketWidth - 1), barHeight);
    }
    miniCtx.globalAlpha = 1;

    const viewLeft = ((view.start - bounds[0]) / total) * width;
    const viewWidth = ((view.end - view.start) / total) * width;
    miniCtx.fillStyle = colors.surface;
    miniCtx.globalAlpha = 0.12;
    miniCtx.fillRect(viewLeft, 0, Math.max(2, viewWidth), height);
    miniCtx.globalAlpha = 1;
    miniCtx.strokeStyle = colors.accent;
    miniCtx.lineWidth = 1.5;
    miniCtx.strokeRect(
      Math.max(0.75, viewLeft),
      0.75,
      Math.min(width - 1.5, Math.max(2, viewWidth)),
      height - 1.5,
    );
  }

  function redraw() {
    if (!ctx || !section.isConnected) return;
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const laneHeight = width < 640 ? 48 : 56;
    const layout = layoutViewer({
      prepared,
      view,
      width,
      height,
      axisHeight: AXIS_HEIGHT,
      laneHeight,
      topPadding: width < 640 ? 16 : 24,
      scrollTop: scroller.scrollTop,
      selectedKey,
      selectedTrackKey,
      selectedLinkKey,
      hoverKey,
      searchKeys: new Set(matches.map((event) => event.key)),
      searchTrackKeys: new Set(trackMatches.map((track) => track.id)),
      maxLabels: width < 640 ? 40 : 120,
    });
    currentLayout = layout;
    spacer.style.height = `${layout.totalHeight}px`;
    const maxStage = width < 640 ? 600 : 760;
    const desiredStage = Math.min(
      maxStage,
      Math.max(260, layout.totalHeight + AXIS_HEIGHT + 4),
    );
    if (Math.abs(stage.clientHeight - desiredStage) > 1) {
      stage.style.height = `${desiredStage}px`;
    }
    drawViewer(ctx, {
      width,
      height,
      layout,
      view,
      prepared,
      colors: resolveColors(),
      selectedKey,
      hoverKey,
    });
    drawMinimap();
    syncHScroll();
    updateStatus(layout);
    positionPopover();
  }

  function scheduleRedraw() {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      redraw();
    });
  }

  function selectEvent(event, { center = true } = {}) {
    if (!event) return;
    selectedKey = event.key;
    selectedTrackKey = event.track ? event.track.id : null;
    selectedLinkKey = null;
    if (center && event.nominal !== null && event.nominal !== undefined) {
      if (event.undated || event.outside || event.nominal < view.start || event.nominal > view.end) {
        const size = Math.max(10, Math.min(span(view), 40));
        view = clampView(
          { start: event.nominal - size / 2, end: event.nominal + size / 2 },
          viewBounds,
          0.5,
        );
      }
    }
    clear(details);
    details.hidden = true;
    redraw();
    showEventPopover(event);
  }

  function selectTrack(track, { labelHint = null } = {}) {
    if (!track) return;
    const collapse = selectedTrackKey === track.id;
    selectedTrackKey = collapse ? null : track.id;
    selectedKey = null;
    selectedLinkKey = null;
    clear(details);
    details.hidden = true;
    redraw();
    if (!collapse) showTrackPopover(track, labelHint);
  }

  function selectLink(link) {
    if (!link) return;
    selectedLinkKey = link.key;
    selectedKey = null;
    selectedTrackKey = null;
    hidePopover();
    clear(details);
    details.append(detailsForLink(link));
    details.hidden = false;
    redraw();
  }

  function focusTrack(track) {
    if (!track) return;
    selectedTrackKey = track.id;
    selectedKey = null;
    selectedLinkKey = null;
    clear(details);
    details.hidden = true;
    const range = prepared.trackSpan(track);
    if (range) {
      const size = Math.max(12, range[1] - range[0]);
      const margin = Math.max(2, size * 0.12);
      view = clampView(
        { start: range[0] - margin, end: range[1] + margin },
        viewBounds,
        0.5,
      );
    }
    redraw();
    showTrackPopover(track);
  }

  function renderResults() {
    clear(results);
    if (!query) {
      results.hidden = true;
      return;
    }
    results.hidden = false;
    const next = el("button", {
      class: "btn btn-quiet",
      type: "button",
      text: "Next",
      disabled: matches.length === 0,
      onclick: () => {
        if (!matches.length) return;
        const event = matches[matchIndex % matches.length];
        matchIndex += 1;
        selectEvent(event);
      },
    });
    const list = el("div", { class: "viewer-results-list" });
    for (const track of trackMatches.slice(0, 20)) {
      const start = track.start ? formatDate(track.start, { short: true }) : "unknown";
      const end = track.end ? formatDate(track.end, { short: true }) : "present";
      const count = (prepared.eventsByTrack.get(track.id) || []).length;
      list.append(
        el(
          "button",
          {
            class: "viewer-result viewer-result-track",
            type: "button",
            onclick: () => focusTrack(track),
          },
          el("span", { class: "viewer-result-title", text: track.name }),
          el("span", {
            class: "viewer-result-meta",
            text: `Track · ${start}–${end} · ${count} ${count === 1 ? "event" : "events"}`,
          }),
        ),
      );
    }
    for (const event of matches.slice(0, 20)) {
      list.append(
        el(
          "button",
          {
            class: "viewer-result",
            type: "button",
            onclick: () => selectEvent(event),
          },
          el("span", { class: "viewer-result-title", text: event.title }),
          el("span", {
            class: "viewer-result-meta",
            text: `${event.track.name} · ${formatDate(event.start, { short: true })}`,
          }),
        ),
      );
    }
    results.append(
      el(
        "div",
        { class: "viewer-results-head" },
        el("span", {
          text: `${trackMatches.length + matches.length} ${
            trackMatches.length + matches.length === 1 ? "match" : "matches"
          }`,
        }),
        next,
      ),
      trackMatches.length || matches.length
        ? list
        : el("p", { class: "field-hint", text: "No event or track matches that search." }),
    );
  }

  const runSearch = debounce(() => {
    query = searchInput.value.trim();
    matches = query ? searchEvents(prepared, query, 200) : [];
    trackMatches = query ? searchTracks(prepared, query) : [];
    matchIndex = 0;
    if (!tablePanel.hidden) {
      tablePanel.dataset.limit = "";
      renderTable(tablePanel, prepared, query);
    }
    renderResults();
    scheduleRedraw();
  }, 100);

  searchInput.addEventListener("input", runSearch);
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      searchInput.value = "";
      query = "";
      matches = [];
      trackMatches = [];
      matchIndex = 0;
      renderResults();
      scheduleRedraw();
    } else if (event.key === "Enter" && matches.length) {
      event.preventDefault();
      const match = matches[matchIndex % matches.length];
      matchIndex += 1;
      selectEvent(match);
    } else if (event.key === "Enter" && trackMatches.length) {
      event.preventDefault();
      focusTrack(trackMatches[0]);
    }
  });

  function applyPreset(preset) {
    const selected = selectedEvent();
    const anchor = selected && selected.nominal !== null
      ? selected.nominal
      : (view.start + view.end) / 2;
    view = presetView(view, viewBounds, preset, anchor);
    redraw();
  }

  for (const button of presetButtons) {
    button.addEventListener("click", () => applyPreset(button.dataset.preset));
  }

  let miniDragging = false;
  function moveViewToMinimap(clientX) {
    const rect = minimapWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const year = viewBounds[0] + ratio * (viewBounds[1] - viewBounds[0]);
    const size = span(view);
    view = clampView(
      { start: year - size / 2, end: year + size / 2 },
      viewBounds,
      0.5,
    );
    scheduleRedraw();
  }
  minimapWrap.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    miniDragging = true;
    minimapWrap.setPointerCapture(event.pointerId);
    moveViewToMinimap(event.clientX);
    event.preventDefault();
  });
  minimapWrap.addEventListener("pointermove", (event) => {
    if (!miniDragging) return;
    moveViewToMinimap(event.clientX);
    event.preventDefault();
  });
  const endMini = () => {
    miniDragging = false;
  };
  minimapWrap.addEventListener("pointerup", endMini);
  minimapWrap.addEventListener("pointercancel", endMini);

  hscroll.addEventListener("scroll", () => {
    if (Math.abs(hscroll.scrollLeft - scrollExpected) <= 1.5) return;
    const width = Math.max(1, hscroll.clientWidth);
    const max = Math.max(0, hscroll.scrollWidth - width);
    const total = viewBounds[1] - viewBounds[0];
    const size = span(view);
    const travel = total - size;
    if (max <= 0 || travel <= 0) return;
    const fraction = Math.max(0, Math.min(1, hscroll.scrollLeft / max));
    const start = viewBounds[0] + fraction * travel;
    view = clampView({ start, end: start + size }, viewBounds, 0.5);
    scrollExpected = hscroll.scrollLeft;
    scheduleRedraw();
  });

  function goTo() {
    const range = parseYearQuery(gotoInput.value);
    if (!range) {
      toast("Enter a year, decade or century (for example 1789 or 18th century).", "error");
      return;
    }
    view = clampView(range, viewBounds, 0.5);
    redraw();
  }
  gotoButton.addEventListener("click", goTo);
  gotoInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      goTo();
    }
  });

  tableButton.addEventListener("click", () => {
    const showing = tablePanel.hidden;
    tablePanel.hidden = !showing;
    tableButton.setAttribute("aria-expanded", String(showing));
    tableButton.textContent = showing ? "Hide list" : "List view";
    if (showing) {
      tablePanel.dataset.limit = "";
      renderTable(tablePanel, prepared, query);
    }
  });

  function positionTooltip(event, x, y) {
    const text = `${event.title} · ${formatDate(event.start, { short: true })}`;
    tooltip.textContent = text;
    tooltip.hidden = false;
    tooltip.style.left = `${Math.min(stage.clientWidth - 160, x + 12)}px`;
    tooltip.style.top = `${Math.min(stage.clientHeight - 40, y + 12)}px`;
  }

  scroller.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    pointerId = event.pointerId;
    dragging = false;
    dragStartX = event.clientX;
    dragLastX = event.clientX;
    dragStartY = event.clientY;
  });

  scroller.addEventListener("pointermove", (event) => {
    if (pointerId !== null) {
      const totalX = event.clientX - dragStartX;
      const totalY = event.clientY - dragStartY;
      if (!dragging && Math.abs(totalX) > 5 && Math.abs(totalX) > Math.abs(totalY)) {
        dragging = true;
        scroller.setPointerCapture(pointerId);
        stage.classList.add("is-dragging");
      }
      if (dragging) {
        const dx = event.clientX - dragLastX;
        dragLastX = event.clientX;
        const width = Math.max(1, stage.clientWidth);
        const gutter = currentLayout ? currentLayout.gutter : 0;
        view = panByPixels(view, dx, width - gutter, viewBounds);
        event.preventDefault();
        scheduleRedraw();
        return;
      }
    }
    if (!currentLayout) return;
    const rect = stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const hit = hitTest(currentLayout, x, y);
    if (hit && hit.event) {
      if (hoverKey !== hit.event.key) {
        hoverKey = hit.event.key;
        scheduleRedraw();
      }
      positionTooltip(hit.event, x, y);
    } else {
      tooltip.hidden = true;
      if (hoverKey !== null) {
        hoverKey = null;
        scheduleRedraw();
      }
    }
  });

  const endPointer = (event) => {
    if (pointerId === null) return;
    const wasDragging = dragging;
    pointerId = null;
    dragging = false;
    stage.classList.remove("is-dragging");
    if (scroller.hasPointerCapture(event.pointerId)) scroller.releasePointerCapture(event.pointerId);
    if (wasDragging || !currentLayout) return;
    const rect = stage.getBoundingClientRect();
    const hit = hitTest(currentLayout, event.clientX - rect.left, event.clientY - rect.top);
    if (hit && hit.event) {
      selectEvent(hit.event);
    } else if (hit && hit.link) {
      selectLink(hit.link);
    } else if (hit && hit.track) {
      selectTrack(hit.track);
    } else {
      hidePopover();
    }
  };
  scroller.addEventListener("pointerup", endPointer);
  scroller.addEventListener("pointercancel", endPointer);
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  scroller.addEventListener("pointerleave", () => {
    tooltip.hidden = true;
    if (!dragging && pointerId !== null) pointerId = null;
    if (pointerId === null && hoverKey !== null) {
      hoverKey = null;
      scheduleRedraw();
    }
  });

  scroller.addEventListener(
    "wheel",
    (event) => {
      if (!currentLayout) return;
      const width = Math.max(1, stage.clientWidth);
      const gutter = currentLayout.gutter;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = stage.getBoundingClientRect();
        const anchor = yearAt(event.clientX - rect.left, view, width - gutter, gutter);
        const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
        view = zoomAt(view, factor, anchor, viewBounds);
        scheduleRedraw();
        return;
      }
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.shiftKey
          ? event.deltaY
          : 0;
      if (delta) {
        event.preventDefault();
        view = panByPixels(view, -delta, width - gutter, viewBounds);
        scheduleRedraw();
      }
    },
    { passive: false },
  );

  scroller.addEventListener("scroll", () => {
    tooltip.hidden = true;
    scheduleRedraw();
  });

  scroller.addEventListener("keydown", (event) => {
    if (event.target !== scroller) return;
    const width = Math.max(1, stage.clientWidth);
    const gutter = currentLayout ? currentLayout.gutter : 0;
    const plotWidth = Math.max(1, width - gutter);
    const selected = selectedEvent();
    const anchor = selected && selected.nominal !== null
      ? selected.nominal
      : (view.start + view.end) / 2;
    let handled = true;
    switch (event.key) {
      case "ArrowLeft":
        view = pan(view, -span(view) * (event.shiftKey ? 0.5 : 0.1), viewBounds);
        break;
      case "ArrowRight":
        view = pan(view, span(view) * (event.shiftKey ? 0.5 : 0.1), viewBounds);
        break;
      case "ArrowUp":
        scroller.scrollTop -= (currentLayout ? currentLayout.laneHeight : 44) * 2;
        break;
      case "ArrowDown":
        scroller.scrollTop += (currentLayout ? currentLayout.laneHeight : 44) * 2;
        break;
      case "+":
      case "=":
        view = zoomAt(view, 1.2, anchor, viewBounds);
        break;
      case "-":
      case "_":
        view = zoomAt(view, 1 / 1.2, anchor, viewBounds);
        break;
      case "0":
        view = presetView(view, viewBounds, "fit");
        break;
      case "1":
        view = presetView(view, viewBounds, "year", anchor);
        break;
      case "2":
        view = presetView(view, viewBounds, "decade", anchor);
        break;
      case "3":
        view = presetView(view, viewBounds, "century", anchor);
        break;
      case "Home":
        view = clampView(
          { start: viewBounds[0], end: viewBounds[0] + span(view) },
          viewBounds,
          0.5,
        );
        break;
      case "End":
        view = clampView(
          { start: viewBounds[1] - span(view), end: viewBounds[1] },
          viewBounds,
          0.5,
        );
        break;
      case "/":
        searchInput.focus();
        break;
      case "Escape":
        searchInput.value = "";
        query = "";
        matches = [];
        trackMatches = [];
        matchIndex = 0;
        selectedKey = null;
        selectedTrackKey = null;
        selectedLinkKey = null;
        details.hidden = true;
        hidePopover();
        renderResults();
        scheduleRedraw();
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      if (!["ArrowUp", "ArrowDown", "/", "Escape"].includes(event.key)) redraw();
    }
  });

  window.addEventListener("scroll", hidePopover, { passive: true });
  const observer = new ResizeObserver(() => scheduleRedraw());
  observer.observe(stage);
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  scheme.addEventListener?.("change", scheduleRedraw);
  scroller.style.top = `${AXIS_HEIGHT}px`;
  root.append(section);
  window.requestAnimationFrame(() => {
    redraw();
  });
  return () => {
    observer.disconnect();
    scheme.removeEventListener?.("change", scheduleRedraw);
    window.removeEventListener("pointerup", endPointer);
    window.removeEventListener("pointercancel", endPointer);
    window.removeEventListener("scroll", hidePopover);
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  };
}

export async function renderViewer(root, timelineId) {
  clear(root);
  root.append(el("p", { class: "loading", text: "Loading timeline…" }));
  try {
    const data = await getTimeline(timelineId);
    clear(root);
    mountViewer(data, timelineId, root);
  } catch (error) {
    clear(root);
    root.append(
      el(
        "div",
        { class: "empty error" },
        el("h1", { text: "Timeline" }),
        el("p", { text: errorMessage(error) }),
        el("a", { class: "btn", href: "#/", text: "All timelines" }),
      ),
    );
  }
}
