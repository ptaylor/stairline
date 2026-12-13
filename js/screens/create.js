import {
  cancelGatherSession,
  cancelJob,
  confirmGatherSession,
  createGatherSession,
  deleteGatherSession,
  deleteJob,
  generateFromSession,
  getGatherSession,
  getHealth,
  getJob,
  patchGatherSession,
  saveTimeline,
  sendGatherMessage,
  startGatherSession,
} from "../api.js";
import { formatBounds } from "../date-model.js";
import { prepareTimeline } from "../timeline-model.js";
import { renderTable } from "../viewer/table.js";
import { mountViewer } from "./viewer-screen.js";
import {
  clear,
  el,
  errorMessage,
  formatCounts,
  toast,
} from "../ui.js";

const RESUME_KEY = "stairline.activeGeneration";

const state = {
  phase: "start",
  health: null,
  session: null,
  job: null,
  busy: false,
  busyLabel: "",
  error: "",
  name: "",
  description: "",
  draft: { name: "", description: "", bounds: null },
  draftDirty: false,
  draftStatus: "",
  reviewName: "",
  reviewDescription: "",
  runToken: 0,
  pollToken: 0,
  timers: { poll: 0, draft: 0 },
  abortController: null,
};

let rootRef = null;
let draftStatusNode = null;
let previewCleanup = null;

function setDraftStatus(text) {
  state.draftStatus = text;
  if (draftStatusNode) draftStatusNode.textContent = text;
}

function cleanup() {
  state.runToken += 1;
  state.pollToken += 1;
  window.clearTimeout(state.timers.poll);
  window.clearTimeout(state.timers.draft);
  state.timers.poll = 0;
  state.timers.draft = 0;
  if (state.abortController) state.abortController.abort();
  state.abortController = null;
  if (previewCleanup) {
    previewCleanup();
    previewCleanup = null;
  }
}

function resetState() {
  cleanup();
  state.phase = "start";
  state.health = null;
  state.session = null;
  state.job = null;
  state.busy = false;
  state.busyLabel = "";
  state.error = "";
  state.name = "";
  state.description = "";
  state.draft = { name: "", description: "", bounds: null };
  state.draftDirty = false;
  state.draftStatus = "";
  state.reviewName = "";
  state.reviewDescription = "";
}

function screenHead(eyebrow, title) {
  return el(
    "div",
    { class: "screen-head" },
    el(
      "div",
      {},
      el("p", { class: "eyebrow", text: eyebrow }),
      el("h1", { text: title }),
    ),
    el("a", { class: "btn", href: "#/", text: "All timelines" }),
  );
}

function errorBox() {
  if (!state.error) return null;
  return el("p", { class: "form-error", role: "alert", text: state.error });
}

function numberOrNull(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}

function draftBounds() {
  const start = numberOrNull(state.draft.bounds?.start_year);
  const end = numberOrNull(state.draft.bounds?.end_year);
  if (start === null || end === null) return null;
  return { start_year: start, end_year: end };
}

function validateDraft() {
  if (!state.draft.name.trim()) return "Give the timeline a name.";
  if (!state.draft.description.trim()) return "Give the timeline a description.";
  const bounds = draftBounds();
  if (!bounds) return "Set a start year and an end year before creating the timeline.";
  if (bounds.start_year === 0 || bounds.end_year === 0) return "Year 0 is not a historical year.";
  if (bounds.start_year >= bounds.end_year) return "The start year must be before the end year.";
  return "";
}

function markDraftDirty() {
  state.draftDirty = true;
  setDraftStatus("Unsaved…");
  window.clearTimeout(state.timers.draft);
  state.timers.draft = window.setTimeout(() => {
    void flushDraft();
  }, 400);
}

async function flushDraft() {
  if (!state.session || !state.draftDirty) return;
  window.clearTimeout(state.timers.draft);
  state.timers.draft = 0;
  state.draftDirty = false;
  setDraftStatus("Saving…");
  const payload = {
    name: state.draft.name.trim(),
    description: state.draft.description.trim(),
  };
  const bounds = draftBounds();
  if (bounds) payload.bounds = bounds;
  try {
    state.session = await patchGatherSession(state.session.id, payload);
    setDraftStatus("Saved");
  } catch (error) {
    setDraftStatus("Not saved");
    state.error = errorMessage(error);
  }
}

async function startTurn(kind, message = "") {
  if (!state.session) return;
  const token = ++state.runToken;
  state.busy = true;
  state.busyLabel = kind === "start" ? "Reading your description…" : "Thinking…";
  state.error = "";
  const controller = new AbortController();
  state.abortController = controller;
  paint();
  try {
    const response =
      kind === "start"
        ? await startGatherSession(state.session.id, controller.signal)
        : await sendGatherMessage(state.session.id, message, controller.signal);
    if (token !== state.runToken) return;
    state.session = response;
    state.draft = response.draft;
    state.busy = false;
    state.busyLabel = "";
    state.error = "";
    state.draftDirty = false;
    state.draftStatus = "";
    paint();
  } catch (error) {
    if (token !== state.runToken || error.name === "AbortError") return;
    state.busy = false;
    state.busyLabel = "";
    state.error = errorMessage(error);
    paint();
  } finally {
    if (token === state.runToken) state.abortController = null;
  }
}

async function stopWaiting() {
  if (!state.session) return;
  state.runToken += 1;
  if (state.abortController) state.abortController.abort();
  state.abortController = null;
  state.busy = false;
  state.busyLabel = "";
  try {
    state.session = await cancelGatherSession(state.session.id);
    if (state.session.draft) state.draft = state.session.draft;
  } catch {
    try {
      const session = await getGatherSession(state.session.id);
      state.session = session;
      state.draft = session.draft;
    } catch {
      // Keep what is on screen.
    }
  }
  paint();
}

async function begin() {
  if (state.health && !state.health.configured) {
    state.error = "Set the OpenRouter key and both models in Settings first.";
    paint();
    return;
  }
  if (!state.name.trim() || !state.description.trim()) {
    state.error = "Enter a name and a description.";
    paint();
    return;
  }
  const token = ++state.runToken;
  state.busy = true;
  state.busyLabel = "Starting…";
  state.error = "";
  paint();
  try {
    const session = await createGatherSession({
      name: state.name.trim(),
      description: state.description.trim(),
    });
    if (token !== state.runToken) return;
    state.session = session;
    state.draft = session.draft;
    state.phase = "gather";
    state.busy = false;
    state.busyLabel = "";
    paint();
    await startTurn("start");
  } catch (error) {
    if (token !== state.runToken) return;
    state.busy = false;
    state.busyLabel = "";
    state.error = errorMessage(error);
    paint();
  }
}

async function sendMessage(text) {
  if (!text.trim() || state.busy) return;
  if (state.session?.status === "confirmed") return;
  state.error = "";
  await flushDraft();
  await startTurn("message", text.trim());
}

async function confirmAndGenerate() {
  if (!state.session || state.busy) return;
  await flushDraft();
  const problem = validateDraft();
  if (problem) {
    state.error = problem;
    paint();
    return;
  }
  const bounds = draftBounds();
  state.busy = true;
  state.busyLabel = "Confirming…";
  state.error = "";
  paint();
  try {
    const session = await confirmGatherSession(state.session.id, {
      name: state.draft.name.trim(),
      description: state.draft.description.trim(),
      bounds,
    });
    state.session = session;
    state.draft = session.confirmed_draft || state.draft;
    state.phase = "generating";
    state.busy = false;
    state.busyLabel = "";
    paint();
    await startGeneration();
  } catch (error) {
    state.busy = false;
    state.busyLabel = "";
    state.error = errorMessage(error);
    paint();
  }
}

async function startGeneration() {
  if (!state.session || !state.session.confirmed_draft) return;
  state.phase = "generating";
  state.busy = true;
  state.busyLabel = "Waiting for the model…";
  state.error = "";
  state.job = null;
  paint();
  try {
    const response = await generateFromSession(state.session.id);
    state.job = response.job || { id: response.job_id, status: "queued" };
    try {
      sessionStorage.setItem(
        RESUME_KEY,
        JSON.stringify({ sessionId: state.session.id, jobId: response.job_id }),
      );
    } catch {
      // Resume is a convenience.
    }
    paint();
    pollJob(response.job_id);
  } catch (error) {
    state.phase = "gather";
    state.busy = false;
    state.busyLabel = "";
    state.error = errorMessage(error);
    paint();
  }
}

function pollJob(jobId) {
  const token = ++state.pollToken;
  window.clearTimeout(state.timers.poll);
  const tick = async () => {
    if (token !== state.pollToken) return;
    try {
      const job = await getJob(jobId);
      if (token !== state.pollToken) return;
      state.job = job;
      if (job.status === "done") {
        state.phase = "review";
        state.busy = false;
        state.busyLabel = "";
        state.reviewName = state.session?.confirmed_draft?.name || state.draft.name;
        state.reviewDescription =
          state.session?.confirmed_draft?.description || state.draft.description;
        paint();
        return;
      }
      if (job.status === "failed" || job.status === "cancelled") {
        state.phase = "gather";
        state.busy = false;
        state.busyLabel = "";
        state.error = job.error || "Generation did not finish.";
        try {
          sessionStorage.removeItem(RESUME_KEY);
        } catch {
          // Ignore.
        }
        paint();
        return;
      }
      state.busyLabel =
        job.phase === "waiting_for_model"
          ? "Waiting for the model…"
          : job.phase === "checking"
            ? "Checking the answer…"
            : "Building the timeline…";
      paint();
      state.timers.poll = window.setTimeout(tick, 1000);
    } catch (error) {
      if (token !== state.pollToken) return;
      state.phase = "gather";
      state.busy = false;
      state.busyLabel = "";
      state.error = errorMessage(error);
      paint();
    }
  };
  state.timers.poll = window.setTimeout(tick, 500);
}

async function cancelGeneration() {
  state.pollToken += 1;
  window.clearTimeout(state.timers.poll);
  state.timers.poll = 0;
  if (state.job) {
    try {
      await cancelJob(state.job.id);
    } catch {
      // The job may already be finished.
    }
  }
  try {
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    // Ignore.
  }
  state.phase = "gather";
  state.busy = false;
  state.busyLabel = "";
  state.job = null;
  state.error = "Generation cancelled.";
  paint();
}

async function retryGeneration() {
  if (!state.session) return;
  const name = state.reviewName.trim();
  const description = state.reviewDescription.trim();
  const bounds = state.session.confirmed_draft?.bounds || draftBounds();
  if (!name || !description || !bounds) {
    state.error = "The timeline needs a name, a description and timebounds.";
    paint();
    return;
  }
  try {
    state.session = await confirmGatherSession(state.session.id, {
      name,
      description,
      bounds,
    });
    state.job = null;
    await startGeneration();
  } catch (error) {
    state.error = errorMessage(error);
    paint();
  }
}

async function saveReview() {
  if (!state.job) return;
  const name = state.reviewName.trim();
  const description = state.reviewDescription.trim();
  if (!name || !description) {
    state.error = "The timeline needs a name and a description.";
    paint();
    return;
  }
  state.busy = true;
  state.busyLabel = "Saving…";
  state.error = "";
  paint();
  try {
    const saved = await saveTimeline({
      job_id: state.job.id,
      name,
      description,
    });
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      // Ignore.
    }
    toast("Timeline saved.");
    window.location.hash = `#/t/${encodeURIComponent(saved.id)}`;
  } catch (error) {
    state.busy = false;
    state.busyLabel = "";
    state.error = errorMessage(error);
    paint();
  }
}

async function discardReview() {
  try {
    if (state.job) await deleteJob(state.job.id);
    if (state.session) await deleteGatherSession(state.session.id);
  } catch {
    // The session may already have expired.
  }
  try {
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    // Ignore.
  }
  window.location.hash = "#/";
}

async function cancelSetup() {
  cleanup();
  try {
    if (state.session) await deleteGatherSession(state.session.id);
  } catch {
    // Ignore.
  }
  window.location.hash = "#/";
}

function startScreen() {
  const configured = state.health ? state.health.configured : true;
  const name = el("input", {
    type: "text",
    maxlength: 100,
    required: true,
    autocomplete: "off",
    placeholder: "Classical Music Composers",
  });
  name.value = state.name;
  name.addEventListener("input", () => {
    state.name = name.value;
  });
  const description = el("textarea", {
    rows: 5,
    maxlength: 1000,
    required: true,
    placeholder:
      "Composers from the Baroque to the early twentieth century, with major works and moves between musical centres.",
  });
  description.value = state.description;
  description.addEventListener("input", () => {
    state.description = description.value;
  });
  const button = el("button", {
    class: "btn btn-primary",
    type: "submit",
    text: state.busy ? "Starting…" : "Help me shape this",
    disabled: state.busy || !configured,
  });
  const form = el(
    "form",
    { class: "create-form", novalidate: true },
    el(
      "label",
      { class: "field" },
      el("span", { text: "Name" }),
      name,
    ),
    el(
      "label",
      { class: "field" },
      el("span", { text: "Description" }),
      description,
      el("span", {
        class: "field-hint",
        text: "One to three sentences. The assistant will suggest timebounds and ask only what it needs.",
      }),
    ),
    el("div", { class: "form-actions" }, button),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void begin();
  });
  return el(
    "section",
    { class: "create-screen" },
    screenHead("New timeline", "Describe what you want"),
    el("p", {
      class: "lede",
      text: "Start with a name and a short description. The assistant will repair the wording, suggest timebounds and ask a few questions before it builds the timeline.",
    }),
    configured
      ? null
      : el(
          "p",
          { class: "setup-banner" },
          "Set the OpenRouter key and both models before starting. ",
          el("a", { href: "#/settings", text: "Open Settings" }),
        ),
    errorBox(),
    form,
  );
}

function draftPanel() {
  const draft = state.draft || { name: "", description: "", bounds: null };
  const name = el("input", {
    type: "text",
    maxlength: 100,
    required: true,
    disabled: state.busy,
    autocomplete: "off",
  });
  name.value = draft.name || "";
  name.addEventListener("input", () => {
    state.draft.name = name.value;
    markDraftDirty();
  });
  const description = el("textarea", {
    rows: 4,
    maxlength: 1000,
    required: true,
    disabled: state.busy,
  });
  description.value = draft.description || "";
  description.addEventListener("input", () => {
    state.draft.description = description.value;
    markDraftDirty();
  });
  const start = el("input", {
    type: "number",
    step: 1,
    placeholder: "1685",
    disabled: state.busy,
    "aria-label": "Start year (negative years are BCE)",
  });
  start.value = draft.bounds ? String(draft.bounds.start_year) : "";
  start.addEventListener("input", () => {
    state.draft.bounds = {
      start_year: numberOrNull(start.value),
      end_year: numberOrNull(state.draft.bounds?.end_year),
    };
    markDraftDirty();
  });
  const end = el("input", {
    type: "number",
    step: 1,
    placeholder: "1791",
    disabled: state.busy,
    "aria-label": "End year (negative years are BCE)",
  });
  end.value = draft.bounds ? String(draft.bounds.end_year) : "";
  end.addEventListener("input", () => {
    state.draft.bounds = {
      start_year: numberOrNull(state.draft.bounds?.start_year),
      end_year: numberOrNull(end.value),
    };
    markDraftDirty();
  });
  draftStatusNode = el("span", { class: "draft-status", text: state.draftStatus });
  return el(
    "section",
    { class: "draft-panel" },
    el("h2", { text: "Your details" }),
    el("p", {
      class: "field-hint",
      text: "The assistant can change these; you confirm them before the timeline is built.",
    }),
    el("label", { class: "field" }, el("span", { text: "Name" }), name),
    el(
      "label",
      { class: "field" },
      el("span", { text: "Description" }),
      description,
    ),
    el(
      "div",
      { class: "field-row" },
      el("label", { class: "field" }, el("span", { text: "Start year" }), start),
      el("label", { class: "field" }, el("span", { text: "End year" }), end),
    ),
    el("p", {
      class: "field-hint",
      text: "Negative years are BCE. Timebounds cannot be changed after creation.",
    }),
    state.session?.ready
      ? el("p", { class: "draft-ready", text: "The assistant thinks this is ready." })
      : null,
    state.session?.warnings?.length
      ? el(
          "ul",
          { class: "warnings" },
          ...state.session.warnings.map((warning) => el("li", { text: warning })),
        )
      : null,
    el("div", { class: "draft-foot" }, draftStatusNode),
  );
}

function gatherScreen() {
  const session = state.session;
  if (!session) {
    return el("section", { class: "create-screen" }, screenHead("New timeline", "Starting…"), el("p", { class: "loading", text: "Starting the assistant…" }));
  }
  const locked = session.status === "confirmed";
  const log = el("div", { class: "chat-log" });
  for (const message of session.messages || []) {
    log.append(
      el(
        "div",
        { class: `chat-message ${message.role === "assistant" ? "assistant" : "user"}` },
        el("span", {
          class: "chat-role",
          text: message.role === "assistant" ? "Assistant" : "You",
        }),
        el("div", { class: "chat-text", text: message.text }),
      ),
    );
  }
  const messageInput = el("input", {
    class: "chat-input",
    type: "text",
    placeholder: locked
      ? "Details confirmed. Use these details to build again."
      : "Answer, ask for a change, or leave it blank",
    "aria-label": "Message to the assistant",
    autocomplete: "off",
    disabled: state.busy || locked,
  });
  const send = el("button", {
    class: "btn btn-primary",
    type: "button",
    text: "Send",
    disabled: state.busy || locked,
  });
  const submitMessage = () => {
    const text = messageInput.value;
    messageInput.value = "";
    void sendMessage(text);
  };
  send.addEventListener("click", submitMessage);
  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMessage();
    }
  });
  const busyRow = state.busy
    ? el(
        "div",
        { class: "chat-busy" },
        el("span", { text: state.busyLabel || "Working…" }),
        el("button", {
          class: "btn btn-quiet",
          type: "button",
          text: "Stop waiting",
          onclick: () => void stopWaiting(),
        }),
      )
    : null;

  const chat = el(
    "section",
    { class: "chat-panel" },
    el("h2", { text: "Conversation" }),
    log,
    locked
      ? el("p", {
          class: "field-hint",
          text: "These details are confirmed. Use these details to build again, or cancel setup.",
        })
      : null,
    busyRow,
    el("div", { class: "chat-compose" }, messageInput, send),
  );

  const use = el("button", {
    class: "btn btn-primary",
    type: "button",
    text: "Use these details",
    disabled: state.busy,
  });
  use.addEventListener("click", () => void confirmAndGenerate());
  const skip = el("button", {
    class: "btn",
    type: "button",
    text: "Skip questions",
    disabled: state.busy,
  });
  skip.addEventListener("click", () => void confirmAndGenerate());
  const cancel = el("button", {
    class: "btn btn-quiet btn-danger-quiet",
    type: "button",
    text: "Cancel setup",
    onclick: () => void cancelSetup(),
  });

  return el(
    "section",
    { class: "create-screen" },
    screenHead("Shape the brief", session.draft?.name || state.name || "New timeline"),
    el("p", {
      class: "lede",
      text: "Answer only what matters. You can edit the details in the panel beside or below the conversation at any time, then confirm them.",
    }),
    errorBox(),
    el(
      "div",
      { class: "create-grid" },
      chat,
      draftPanel(),
    ),
    el("div", { class: "form-actions" }, cancel, skip, use),
  );
}

function progressScreen() {
  const confirmed = state.session?.confirmed_draft || state.draft;
  const job = state.job;
  const status = job
    ? job.status === "queued"
      ? "Queued…"
      : job.status === "running"
        ? state.busyLabel || "Building the timeline…"
        : job.status
    : state.busyLabel || "Starting…";
  const elapsed = job?.elapsed_seconds ? `${Math.round(job.elapsed_seconds)}s` : "";
  return el(
    "section",
    { class: "create-screen" },
    screenHead("Build", "Building the timeline"),
    el("p", { class: "lede", text: "The model is writing the timeline from your confirmed brief. You can cancel without saving anything." }),
    el(
      "div",
      { class: "progress-card" },
      el("p", { class: "eyebrow", text: "Confirmed brief" }),
      el("h2", { text: confirmed.name || state.name }),
      el("p", { text: confirmed.description || state.description }),
      el("p", { class: "field-hint", text: formatBounds(confirmed.bounds) }),
      el("div", { class: "progress-line" }, el("span", { class: "spinner", "aria-hidden": "true" }), el("span", { text: status })),
      elapsed ? el("p", { class: "field-hint", text: `Elapsed ${elapsed}` }) : null,
      el(
        "div",
        { class: "form-actions" },
        el("button", {
          class: "btn btn-quiet btn-danger-quiet",
          type: "button",
          text: "Cancel generation",
          onclick: () => void cancelGeneration(),
        }),
      ),
    ),
    errorBox(),
  );
}

function reviewScreen() {
  const job = state.job;
  if (!job || !job.result) {
    return el("section", { class: "create-screen" }, screenHead("Review", "Review the timeline"), el("p", { class: "loading", text: "The result is not available." }));
  }
  const confirmed = state.session?.confirmed_draft || state.draft;
  const meta = {
    name: state.reviewName,
    description: state.reviewDescription,
    bounds: confirmed.bounds,
  };
  const prepared = prepareTimeline({ meta, content: job.result });
  const unreferenced = prepared.events.filter((event) => !event.source?.url).length;
  const withoutLifespan = prepared.tracks.filter((track) => !track.start).length;
  const previewHost = el("div", { class: "review-preview" });
  if (previewCleanup) previewCleanup();
  previewCleanup = mountViewer({ meta, content: job.result }, null, previewHost, {
    embedded: true,
  });
  const table = el("div", { class: "viewer-table review-table" });
  renderTable(table, prepared, "");
  const warnings = job.warnings || [];
  const name = el("input", {
    type: "text",
    maxlength: 100,
    required: true,
    autocomplete: "off",
  });
  name.value = state.reviewName;
  name.addEventListener("input", () => {
    state.reviewName = name.value;
  });
  const description = el("textarea", { rows: 3, maxlength: 1000, required: true });
  description.value = state.reviewDescription;
  description.addEventListener("input", () => {
    state.reviewDescription = description.value;
  });
  return el(
    "section",
    { class: "create-screen review-screen" },
    screenHead("Review", "Review the timeline"),
    el("p", {
      class: "review-banner",
      text: "Not saved yet. Check the dates, descriptions and references. The model can be wrong.",
    }),
    errorBox(),
    el(
      "div",
      { class: "metadata-summary" },
      el("span", { text: formatBounds(confirmed.bounds) }),
      el("span", { text: formatCounts({ tracks: prepared.tracks.length, events: prepared.events.length }) }),
      withoutLifespan
        ? el("span", {
            class: "viewer-warning",
            text: `${withoutLifespan} ${withoutLifespan === 1 ? "track" : "tracks"} without lifespans`,
          })
        : null,
      unreferenced
        ? el("span", { class: "viewer-warning", text: `${unreferenced} without references` })
        : el("span", { class: "review-ok", text: "Every event has a reference" }),
    ),
    el(
      "div",
      { class: "review-fields" },
      el("label", { class: "field" }, el("span", { text: "Name" }), name),
      el("label", { class: "field" }, el("span", { text: "Description" }), description),
    ),
    warnings.length
      ? el(
          "details",
          { class: "advanced review-warnings", open: true },
          el("summary", { text: `Review warnings (${warnings.length})` }),
          el(
            "ul",
            { class: "warnings" },
            ...warnings.map((warning) => el("li", { text: warning })),
          ),
        )
      : null,
    previewHost,
    table,
    el(
      "div",
      { class: "form-actions review-actions" },
      el("button", {
        class: "btn btn-quiet",
        type: "button",
        text: "Discard",
        disabled: state.busy,
        onclick: () => void discardReview(),
      }),
      el("button", {
        class: "btn",
        type: "button",
        text: "Back to details",
        disabled: state.busy,
        onclick: () => {
          state.phase = "gather";
          state.busy = false;
          state.job = null;
          paint();
        },
      }),
      el("button", {
        class: "btn",
        type: "button",
        text: "Try again",
        disabled: state.busy,
        onclick: () => void retryGeneration(),
      }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: "Save timeline",
        disabled: state.busy,
        onclick: () => void saveReview(),
      }),
    ),
  );
}

function paint() {
  if (!rootRef) return;
  if (previewCleanup) {
    previewCleanup();
    previewCleanup = null;
  }
  clear(rootRef);
  switch (state.phase) {
    case "gather":
      rootRef.append(gatherScreen());
      break;
    case "generating":
      rootRef.append(progressScreen());
      break;
    case "review":
      rootRef.append(reviewScreen());
      break;
    default:
      rootRef.append(startScreen());
  }
}

async function resumeIfAny() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) || "null");
  } catch {
    saved = null;
  }
  if (!saved || !saved.sessionId || !saved.jobId) return false;
  try {
    const [session, job] = await Promise.all([
      getGatherSession(saved.sessionId),
      getJob(saved.jobId),
    ]);
    state.session = session;
    state.draft = session.draft;
    state.job = job;
    if (job.status === "done") {
      state.phase = "review";
      state.busy = false;
      state.reviewName = session.confirmed_draft?.name || session.draft.name;
      state.reviewDescription = session.confirmed_draft?.description || session.draft.description;
      return true;
    }
    if (job.status === "queued" || job.status === "running") {
      state.phase = "generating";
      state.busy = true;
      state.busyLabel = "Resuming…";
      paint();
      pollJob(job.id);
      return true;
    }
    state.phase = "gather";
    state.error = job.error || "The resumed generation is not available.";
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      // Ignore.
    }
    return true;
  } catch {
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      // Ignore.
    }
    return false;
  }
}

export async function renderCreate(root) {
  cleanup();
  resetState();
  rootRef = root;
  clear(root);
  root.append(el("p", { class: "loading", text: "Loading…" }));
  try {
    state.health = await getHealth();
  } catch {
    state.health = null;
  }
  const resumed = await resumeIfAny();
  if (!resumed) {
    state.phase = "start";
    paint();
  } else {
    paint();
  }
}

window.addEventListener("hashchange", () => {
  if (!window.location.hash.startsWith("#/new")) cleanup();
});
