import { getTimeline } from "../api.js";
import {
  clear,
  el,
  errorMessage,
  formatBounds,
  formatCounts,
} from "../ui.js";

function roughDate(date) {
  if (!date || date.precision === "unknown" || date.year === null || date.year === undefined) {
    return "date unknown";
  }
  const year = date.year < 0 ? `${Math.abs(date.year)} BCE` : String(date.year);
  const precision = date.precision || "year";
  const certainty = date.certainty || "exact";
  const prefix = certainty === "approximate" ? "c. " : "";
  const suffix = certainty === "disputed" ? " (disputed)" : "";
  return `${prefix}${year}${precision === "year" ? "" : ` (${precision})`}${suffix}`;
}

function eventItem(event) {
  const item = el("li", { class: "preview-event" });
  item.append(
    el("span", { class: "preview-event-title", text: event.title }),
    el("span", { class: "preview-event-date", text: roughDate(event.start) }),
  );
  if (event.description) {
    item.append(el("p", { class: "preview-event-description", text: event.description }));
  }
  if (event.source && event.source.url) {
    item.append(
      el("a", {
        class: "preview-source",
        href: event.source.url,
        target: "_blank",
        rel: "noopener noreferrer",
        text: event.source.label || "Source",
      }),
    );
  } else {
    item.append(el("span", { class: "preview-unreferenced", text: "No reference" }));
  }
  return item;
}

function preview(data) {
  const meta = data.meta || {};
  const content = data.content || {};
  const tracks = Array.isArray(content.tracks) ? content.tracks : [];
  const events = Array.isArray(content.events) ? content.events : [];
  const byTrack = new Map();
  for (const track of tracks) byTrack.set(track.id, []);
  for (const event of events) {
    if (byTrack.has(event.track_id)) byTrack.get(event.track_id).push(event);
  }

  return el(
    "section",
    { class: "viewer-screen" },
    el(
      "div",
      { class: "screen-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "Timeline" }),
        el("h1", { text: meta.name || "Timeline" }),
      ),
      el("a", { class: "btn", href: "#/", text: "All timelines" }),
    ),
    el("p", { class: "lede", text: meta.description || "" }),
    el(
      "div",
      { class: "metadata-summary" },
      el("span", { text: formatBounds(meta.bounds) }),
      el("span", { text: formatCounts(meta.counts) }),
    ),
    el("p", {
      class: "field-hint",
      text: "A read-only preview of the stored tracks and events. The interactive canvas viewer is the next implementation milestone.",
    }),
    tracks.length
      ? el(
          "div",
          { class: "preview-tracks" },
          ...tracks.map((track) =>
            el(
              "section",
              { class: "preview-track" },
              el("h2", { text: track.name }),
              track.description
                ? el("p", { class: "preview-track-description", text: track.description })
                : null,
              el(
                "ul",
                { class: "preview-events" },
                ...(byTrack.get(track.id) || []).map(eventItem),
              ),
            ),
          ),
        )
      : el("div", { class: "empty" }, el("p", { text: "This timeline has no tracks yet." })),
  );
}

export async function renderViewer(root, timelineId) {
  clear(root);
  root.append(el("p", { class: "loading", text: "Loading timeline…" }));
  try {
    const data = await getTimeline(timelineId);
    clear(root);
    root.append(preview(data));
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
