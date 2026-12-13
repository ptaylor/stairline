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
import { searchEvents } from "../viewer/search.js";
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
  const counts = meta.counts || {};
  const unreferenced = prepared.events.filter((event) => !event.source?.url).length;
  const row = el(
    "div",
    { class: "metadata-summary" },
    el("span", { text: formatBounds(meta.bounds) }),
    el("span", { text: formatCounts(counts) }),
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
        onclick: (click) => click.target.closest(".viewer-details").hidden = true,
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

function mountViewer(data, timelineId, root) {
  const prepared = prepareTimeline(data);
  const eventByKey = new Map(prepared.events.map((event) => [event.key, event]));
  let view = fitView(prepared.bounds);
  let selectedKey = null;
  let hoverKey = null;
  let query = "";
  let matches = [];
  let matchIndex = 0;
  let collapsedGroups = new Set();
  let currentLayout = null;
  let raf = 0;
  let dragging = false;
  let pointerId = null;
  let dragStartX = 0;
  let dragLastX = 0;
  let dragStartY = 0;

  const section = el("section", { class: "viewer-screen" });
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
  const details = el("div", { class: "viewer-details", hidden: true });
  const tablePanel = el("div", { class: "viewer-table", hidden: true });
  const ctx = canvas.getContext("2d");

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
      el("a", {
        class: "btn",
        href: `#/t/${encodeURIComponent(timelineId)}/metadata`,
        text: "LLM metadata",
      }),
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
    head,
    el("p", { class: "lede", text: prepared.meta.description || "" }),
    summary(prepared),
    toolbar,
    results,
    status,
    stage,
    details,
    tablePanel,
  );

  const selectedEvent = () => (selectedKey ? eventByKey.get(selectedKey) : null);

  function updateStatus(layout) {
    const parts = [visibleSpanLabel(view)];
    if (layout) {
      parts.push(
        `${layout.visibleEventCount} visible ${layout.visibleEventCount === 1 ? "event" : "events"}`,
      );
    }
    if (query) parts.push(`${matches.length} ${matches.length === 1 ? "match" : "matches"}`);
    if (prepared.undated.length) parts.push(`${prepared.undated.length} undated`);
    if (prepared.outside.length) parts.push(`${prepared.outside.length} outside range`);
    const selected = selectedEvent();
    if (selected) parts.push(`selected: ${selected.title}`);
    status.textContent = parts.join(" · ");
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
    const gutter = width < 640 ? 112 : Math.min(210, Math.max(150, Math.round(width * 0.22)));
    const laneHeight = width < 640 ? 40 : 44;
    const layout = layoutViewer({
      prepared,
      view,
      width,
      height,
      gutter,
      axisHeight: AXIS_HEIGHT,
      laneHeight,
      groupHeaderHeight: 28,
      scrollTop: scroller.scrollTop,
      collapsedGroups,
      selectedKey,
      hoverKey,
      searchKeys: new Set(matches.map((event) => event.key)),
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
    updateStatus(layout);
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
    if (event.track.group_id) collapsedGroups.delete(event.track.group_id);
    if (center && event.nominal !== null && event.nominal !== undefined) {
      if (event.undated || event.outside || event.nominal < view.start || event.nominal > view.end) {
        const size = Math.max(10, Math.min(span(view), 40));
        view = clampView(
          { start: event.nominal - size / 2, end: event.nominal + size / 2 },
          prepared.bounds,
          0.5,
        );
      }
    }
    clear(details);
    details.append(detailsFor(event));
    details.hidden = false;
    redraw();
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
          text: `${matches.length} ${matches.length === 1 ? "match" : "matches"}`,
        }),
        next,
      ),
      matches.length
        ? list
        : el("p", { class: "field-hint", text: "No event or track matches that search." }),
    );
  }

  const runSearch = debounce(() => {
    query = searchInput.value.trim();
    matches = query ? searchEvents(prepared, query, 200) : [];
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
      matchIndex = 0;
      renderResults();
      scheduleRedraw();
    } else if (event.key === "Enter" && matches.length) {
      event.preventDefault();
      const match = matches[matchIndex % matches.length];
      matchIndex += 1;
      selectEvent(match);
    }
  });

  function applyPreset(preset) {
    const selected = selectedEvent();
    const anchor = selected && selected.nominal !== null
      ? selected.nominal
      : (view.start + view.end) / 2;
    view = presetView(view, prepared.bounds, preset, anchor);
    redraw();
  }

  for (const button of presetButtons) {
    button.addEventListener("click", () => applyPreset(button.dataset.preset));
  }

  function goTo() {
    const range = parseYearQuery(gotoInput.value);
    if (!range) {
      toast("Enter a year, decade or century (for example 1789 or 18th century).", "error");
      return;
    }
    view = clampView(range, prepared.bounds, 0.5);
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
        const gutter = currentLayout ? currentLayout.gutter : 180;
        view = panByPixels(view, dx, width - gutter, prepared.bounds);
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
    } else if (hit && hit.group) {
      if (collapsedGroups.has(hit.group.id)) collapsedGroups.delete(hit.group.id);
      else collapsedGroups.add(hit.group.id);
      redraw();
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
        view = zoomAt(view, factor, anchor, prepared.bounds);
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
        view = panByPixels(view, -delta, width - gutter, prepared.bounds);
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
    const gutter = currentLayout ? currentLayout.gutter : 180;
    const plotWidth = Math.max(1, width - gutter);
    const selected = selectedEvent();
    const anchor = selected && selected.nominal !== null
      ? selected.nominal
      : (view.start + view.end) / 2;
    let handled = true;
    switch (event.key) {
      case "ArrowLeft":
        view = pan(view, -span(view) * (event.shiftKey ? 0.5 : 0.1), prepared.bounds);
        break;
      case "ArrowRight":
        view = pan(view, span(view) * (event.shiftKey ? 0.5 : 0.1), prepared.bounds);
        break;
      case "ArrowUp":
        scroller.scrollTop -= (currentLayout ? currentLayout.laneHeight : 44) * 2;
        break;
      case "ArrowDown":
        scroller.scrollTop += (currentLayout ? currentLayout.laneHeight : 44) * 2;
        break;
      case "+":
      case "=":
        view = zoomAt(view, 1.2, anchor, prepared.bounds);
        break;
      case "-":
      case "_":
        view = zoomAt(view, 1 / 1.2, anchor, prepared.bounds);
        break;
      case "0":
        view = presetView(view, prepared.bounds, "fit");
        break;
      case "1":
        view = presetView(view, prepared.bounds, "year", anchor);
        break;
      case "2":
        view = presetView(view, prepared.bounds, "decade", anchor);
        break;
      case "3":
        view = presetView(view, prepared.bounds, "century", anchor);
        break;
      case "Home":
        view = clampView(
          { start: prepared.bounds[0], end: prepared.bounds[0] + span(view) },
          prepared.bounds,
          0.5,
        );
        break;
      case "End":
        view = clampView(
          { start: prepared.bounds[1] - span(view), end: prepared.bounds[1] },
          prepared.bounds,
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
        matchIndex = 0;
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

  const observer = new ResizeObserver(() => scheduleRedraw());
  observer.observe(stage);
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  scheme.addEventListener?.("change", scheduleRedraw);
  scroller.style.top = `${AXIS_HEIGHT}px`;
  root.append(section);
  window.requestAnimationFrame(() => {
    redraw();
  });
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
