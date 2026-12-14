import { deleteTimeline, getHealth, listTimelines } from "../api.js";
import { metadataHref, timelineHref } from "../router.js";
import {
  clear,
  confirmDialog,
  debounce,
  el,
  errorMessage,
  formatBounds,
  formatCounts,
  formatRelative,
  formatTimestamp,
  toast,
} from "../ui.js";
import { openEditDialog } from "./edit-dialog.js";

const SORT_KEY = "stairline.sort";
const state = {
  timelines: [],
  query: "",
  sort: "updated",
  health: null,
};

try {
  const stored = localStorage.getItem(SORT_KEY);
  if (stored === "updated" || stored === "created" || stored === "name") {
    state.sort = stored;
  }
} catch {
  // Keep the default.
}

function filteredTimelines() {
  const query = state.query.trim().toLowerCase();
  let rows = state.timelines.slice();
  if (query) {
    rows = rows.filter((timeline) =>
      `${timeline.name}\n${timeline.description}`.toLowerCase().includes(query),
    );
  }
  if (state.sort === "name") {
    rows.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  } else if (state.sort === "created") {
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  } else {
    rows.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  }
  return rows;
}

function setupBanner() {
  const health = state.health;
  if (!health || health.configured) return null;
  let message;
  if (!health.key_configured) {
    message =
      "No OpenRouter key is set. Set STAIRLINE_OPENROUTER_API_KEY in the shell, then open Settings.";
  } else if (!health.gather_model || !health.create_model) {
    message =
      "Set a gather model and a create model in Settings before making a timeline.";
  } else {
    return null;
  }
  return el(
    "p",
    { class: "setup-banner" },
    message,
    " ",
    el("a", { href: "#/settings", text: "Open Settings" }),
  );
}

function emptyState() {
  return el(
    "div",
    { class: "empty" },
    el("h2", { text: "No timelines yet" }),
    el("p", {
      text: "Describe a subject and let the assistant shape the first draft.",
    }),
    el("a", { class: "btn btn-primary", href: "#/new", text: "New timeline" }),
  );
}

function noMatches() {
  return el(
    "div",
    { class: "empty" },
    el("h2", { text: "No matches" }),
    el("p", { text: `No timeline name or description matches “${state.query}”.` }),
  );
}

function errorState(error, retry) {
  return el(
    "div",
    { class: "empty error" },
    el("h2", { text: "Could not load timelines" }),
    el("p", { text: errorMessage(error) }),
    el("button", {
      class: "btn",
      type: "button",
      text: "Try again",
      onclick: retry,
    }),
  );
}

function row(timeline, refresh) {
  const main = el("a", {
    class: "timeline-main",
    href: timelineHref(timeline.id),
  });
  main.append(
    el("h2", { class: "timeline-name", text: timeline.name }),
    el("p", { class: "timeline-description", text: timeline.description }),
    el(
      "p",
      { class: "timeline-meta" },
      el("span", { text: formatBounds(timeline.bounds) }),
      " · ",
      el("span", { text: formatCounts(timeline.counts) }),
      " · ",
      el("span", {
        class: "timeline-updated",
        title: formatTimestamp(timeline.updated_at),
        text: `updated ${formatRelative(timeline.updated_at)}`,
      }),
    ),
  );

  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete “${timeline.name}”?`,
      body: "This removes the timeline and all of its LLM history. This cannot be undone.",
      okLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTimeline(timeline.id);
      toast("Timeline deleted.");
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  };

  const actions = el(
    "div",
    { class: "timeline-actions" },
    el("a", {
      class: "btn btn-quiet",
      href: metadataHref(timeline.id),
      text: "Metadata",
      "aria-label": `View LLM metadata for ${timeline.name}`,
    }),
    el("button", {
      class: "btn btn-quiet",
      type: "button",
      text: "Edit",
      "aria-label": `Edit ${timeline.name}`,
      onclick: () => openEditDialog(timeline, refresh),
    }),
    el("button", {
      class: "btn btn-quiet btn-danger-quiet",
      type: "button",
      text: "Delete",
      "aria-label": `Delete ${timeline.name}`,
      onclick: remove,
    }),
  );

  return el("article", { class: "timeline-row" }, main, actions);
}

export async function renderList(root) {
  clear(root);
  state.timelines = [];
  state.health = null;

  const list = el("div", { class: "timeline-list" });
  const status = el("p", {
    class: "list-status",
    role: "status",
    "aria-live": "polite",
  });
  const bannerHolder = el("div", { class: "banner-holder" });

  const search = el("input", {
    class: "search-input",
    type: "search",
    placeholder: "Search names and descriptions",
    "aria-label": "Search timelines",
    autocomplete: "off",
  });
  search.value = state.query;

  const sort = el(
    "select",
    { class: "sort-select", "aria-label": "Sort timelines" },
    el("option", { value: "updated", text: "Recently updated" }),
    el("option", { value: "created", text: "Recently created" }),
    el("option", { value: "name", text: "Name A–Z" }),
  );
  sort.value = state.sort;

  const head = el(
    "div",
    { class: "screen-head" },
    el(
      "div",
      {},
      el("p", { class: "eyebrow", text: "Your library" }),
      el("h1", { text: "Timelines" }),
    ),
    el("a", { class: "btn btn-primary", href: "#/new", text: "+ New timeline" }),
  );

  const toolbar = el(
    "div",
    { class: "list-toolbar" },
    search,
    el("label", { class: "sort-label" }, "Sort", sort),
  );

  const renderRows = () => {
    clear(list);
    const rows = filteredTimelines();
    status.textContent = state.query
      ? `${rows.length} ${rows.length === 1 ? "match" : "matches"}`
      : `${rows.length} ${rows.length === 1 ? "timeline" : "timelines"}`;
    if (!state.timelines.length) {
      list.append(emptyState());
      return;
    }
    if (!rows.length) {
      list.append(noMatches());
      return;
    }
    list.append(...rows.map((timeline) => row(timeline, refresh)));
  };

  const refresh = async () => {
    try {
      state.timelines = await listTimelines({ sort: "updated" });
      renderRows();
    } catch (error) {
      clear(list);
      list.append(errorState(error, () => renderList(root)));
    }
  };

  search.addEventListener(
    "input",
    debounce(() => {
      state.query = search.value.trim();
      renderRows();
    }, 150),
  );

  sort.addEventListener("change", () => {
    state.sort = sort.value;
    try {
      localStorage.setItem(SORT_KEY, state.sort);
    } catch {
      // Not worth blocking on.
    }
    renderRows();
  });

  list.append(el("p", { class: "loading", text: "Loading timelines…" }));
  root.append(head, toolbar, bannerHolder, status, list);

  try {
    const [timelines, health] = await Promise.all([
      listTimelines({ sort: "updated" }),
      getHealth().catch(() => null),
    ]);
    state.timelines = Array.isArray(timelines) ? timelines : [];
    state.health = health;
    const banner = setupBanner();
    if (banner) bannerHolder.append(banner);
    renderRows();
  } catch (error) {
    clear(list);
    list.append(errorState(error, () => renderList(root)));
  }
}
