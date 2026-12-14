/** The accessible, text-only view of the timeline. */

import { formatDate } from "../date-model.js";
import { el, clear } from "../ui.js";
import { fold } from "./search.js";

const PAGE = 200;

export function renderTable(container, prepared, query = "") {
  const folded = fold(query);
  const rows = [];
  for (const track of prepared.tracks) {
    for (const event of prepared.eventsByTrack.get(track.id) || []) {
      if (folded && !event.searchText.includes(folded)) continue;
      rows.push({ track, event });
    }
  }
  const linkRows = (prepared.links || []).filter((link) => {
    if (!folded) return true;
    return fold(
      `${link.label || ""} ${link.description || ""} ${link.fromTrack.name} ${link.toTrack.name} ${link.type}`,
    ).includes(folded);
  });

  let limit = Number(container.dataset.limit || PAGE);
  if (!Number.isFinite(limit) || limit < PAGE) limit = PAGE;
  clear(container);

  const table = el("table", { class: "viewer-table-grid" });
  table.append(
    el(
      "caption",
      {},
      folded ? `Events matching “${query}”` : `All events (${rows.length})`,
    ),
  );
  const head = el("thead");
  head.append(
    el(
      "tr",
      {},
      el("th", { scope: "col", text: "Track" }),
      el("th", { scope: "col", text: "Event" }),
      el("th", { scope: "col", text: "Date" }),
      el("th", { scope: "col", text: "Certainty" }),
      el("th", { scope: "col", text: "Description" }),
      el("th", { scope: "col", text: "Reference" }),
    ),
  );
  const body = el("tbody");
  for (const { track, event } of rows.slice(0, limit)) {
    const date = formatDate(event.start, { short: true });
    const flags = event.undated
      ? " · undated"
      : event.outside
        ? " · outside range"
        : "";
    const reference =
      event.source && event.source.url
        ? el("a", {
            href: event.source.url,
            target: "_blank",
            rel: "noopener noreferrer",
            text: event.source.label || "Reference",
          })
        : el("span", { class: "preview-unreferenced", text: "No reference" });
    body.append(
      el(
        "tr",
        {},
        el("td", { text: track.name }),
        el("th", { scope: "row", text: event.title }),
        el("td", { text: `${date}${flags}` }),
        el("td", { text: (event.start && event.start.certainty) || "unknown" }),
        el("td", { text: event.description || "" }),
        el("td", {}, reference),
      ),
    );
  }
  table.append(head, body);
  container.append(table);

  if (rows.length > limit) {
    container.append(
      el("button", {
        class: "btn btn-quiet",
        type: "button",
        text: `Show ${Math.min(PAGE, rows.length - limit)} more`,
        onclick: () => {
          container.dataset.limit = String(limit + PAGE);
          renderTable(container, prepared, query);
        },
      }),
    );
  } else if (!rows.length && !linkRows.length) {
    container.append(el("p", { class: "field-hint", text: "No events match." }));
  }

  if (linkRows.length) {
    container.append(
      el("h3", {
        class: "viewer-table-subhead",
        text: `Merge / split relationships (${linkRows.length})`,
      }),
    );
    const linkTable = el("table", { class: "viewer-table-grid" });
    const linkHead = el("thead");
    linkHead.append(
      el(
        "tr",
        {},
        el("th", { scope: "col", text: "Type" }),
        el("th", { scope: "col", text: "From" }),
        el("th", { scope: "col", text: "To" }),
        el("th", { scope: "col", text: "Date" }),
        el("th", { scope: "col", text: "Description" }),
        el("th", { scope: "col", text: "Reference" }),
      ),
    );
    const linkBody = el("tbody");
    for (const link of linkRows) {
      const reference =
        link.source && link.source.url
          ? el("a", {
              href: link.source.url,
              target: "_blank",
              rel: "noopener noreferrer",
              text: link.source.label || "Reference",
            })
          : el("span", { class: "preview-unreferenced", text: "No reference" });
      linkBody.append(
        el(
          "tr",
          {},
          el("th", { scope: "row", text: link.type === "merge" ? "Merge" : "Split" }),
          el("td", { text: link.fromTrack.name }),
          el("td", { text: link.toTrack.name }),
          el("td", { text: formatDate(link.date, { short: true }) }),
          el("td", { text: [link.label, link.description].filter(Boolean).join(" — ") }),
          el("td", {}, reference),
        ),
      );
    }
    linkTable.append(linkHead, linkBody);
    container.append(linkTable);
  }
}
