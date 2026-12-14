import { getTimelineMetadata } from "../api.js";
import { timelineHref } from "../router.js";
import {
  clear,
  el,
  errorMessage,
  formatBounds,
  formatCounts,
  formatTimestamp,
} from "../ui.js";

function messageText(message) {
  const content = message && message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part.text === "string" ? part.text : ""))
      .filter(Boolean)
      .join("\n");
  }
  if (content && typeof content.text === "string") return content.text;
  return "";
}

function kv(rows) {
  const list = el("dl", { class: "kv" });
  for (const [key, value] of rows) {
    if (value === null || value === undefined || value === "") continue;
    list.append(
      el("dt", { text: key }),
      el("dd", { text: String(value) }),
    );
  }
  return list;
}

function formatDuration(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds === 0) return "0s";
  if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 60) {
    const fixed = seconds.toFixed(1);
    return `${fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function callTokens(usage) {
  const total = finiteNumber(usage && usage.total_tokens);
  if (total !== null) return total;
  const prompt = finiteNumber(usage && usage.prompt_tokens);
  const completion = finiteNumber(usage && usage.completion_tokens);
  if (prompt !== null || completion !== null) return (prompt || 0) + (completion || 0);
  return null;
}

function formatTokens(value) {
  return Math.round(value).toLocaleString("en-US");
}

function formatCost(value) {
  if (value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return "";
  if (number === 0) return "$0";
  const digits = number >= 1 ? 2 : number >= 0.01 ? 4 : 6;
  return `$${number.toFixed(digits)}`;
}

function usageTotals(calls) {
  let tokens = 0;
  let cost = 0;
  let sawTokens = false;
  let sawCost = false;
  for (const call of calls) {
    const usage = call && call.usage;
    const callTokenCount = callTokens(usage);
    if (callTokenCount !== null) {
      tokens += callTokenCount;
      sawTokens = true;
    }
    const callCost = finiteNumber(usage && usage.cost);
    if (callCost !== null) {
      cost += callCost;
      sawCost = true;
    }
  }
  return {
    tokens: sawTokens ? tokens : null,
    cost: sawCost ? cost : null,
  };
}

function callsElapsed(calls) {
  const starts = calls
    .map((call) => Date.parse(call.started_at))
    .filter((value) => Number.isFinite(value));
  const ends = calls
    .map((call) => Date.parse(call.finished_at))
    .filter((value) => Number.isFinite(value));
  if (starts.length && ends.length) {
    const wall = (Math.max(...ends) - Math.min(...starts)) / 1000;
    if (Number.isFinite(wall) && wall >= 0) return formatDuration(wall);
  }
  const total = calls.reduce((sum, call) => {
    const value = Number(call.duration_seconds);
    return sum + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
  return total > 0 ? formatDuration(total) : "";
}

function callDetails(call, index) {
  const phase = call.phase || "call";
  const status = call.status || (call.error ? "error" : "ok");
  const model = (call.request && call.request.model) || call.model || "unknown model";
  const duration =
    call.duration_seconds !== undefined && call.duration_seconds !== null
      ? formatDuration(call.duration_seconds)
      : "";
  const request = call.request || {};
  const response = call.response || {};
  const usage = call.usage || {};
  const tokens = callTokens(usage);
  const cost = finiteNumber(usage.cost);
  const usageSummary = [
    tokens !== null ? `${formatTokens(tokens)} tokens` : "tokens —",
    cost !== null ? formatCost(cost) : "cost —",
  ].join(" · ");

  const summary = el(
    "summary",
    { class: "call-summary" },
    el("span", { class: "call-chevron", "aria-hidden": "true" }),
    el("span", { class: "call-phase", text: phase }),
    el("span", { class: "call-model", text: model }),
    el("span", { class: `call-status ${status}`, text: status }),
    duration ? el("span", { class: "call-duration", text: `elapsed ${duration}` }) : null,
    el("span", { class: "call-usage", text: usageSummary }),
  );

  const body = el("div", { class: "call-body" });

  body.append(
    kv([
      ["Attempt", call.attempt],
      ["Endpoint", call.endpoint],
      ["Model", request.model],
      [
        "Effort",
        request.parameters && request.parameters.reasoning
          ? request.parameters.reasoning.effort
          : "",
      ],
      [
        "Temperature",
        request.parameters ? request.parameters.temperature : "",
      ],
      ["Max tokens", request.parameters ? request.parameters.max_tokens : ""],
      ["Started", call.started_at ? formatTimestamp(call.started_at) : ""],
      ["Finished", call.finished_at ? formatTimestamp(call.finished_at) : ""],
      ["Duration", duration],
      ["Provider", response.provider],
      ["Actual model", response.model],
      ["Finish reason", response.finish_reason],
    ]),
  );

  const messages = Array.isArray(request.messages) ? request.messages : [];
  if (messages.length) {
    body.append(el("h3", { text: "Input prompt" }));
    for (const message of messages) {
      const text = messageText(message);
      if (!text) continue;
      body.append(
        el(
          "div",
          { class: "llm-message" },
          el("span", { class: "message-role", text: message.role || "message" }),
          el("pre", { class: "raw", text }),
        ),
      );
    }
  }

  const raw = response.raw_text || call.raw_output;
  if (raw) {
    body.append(el("h3", { text: "Raw output" }), el("pre", { class: "raw", text: raw }));
  }

  const usageRows = [
    ["Prompt tokens", usage.prompt_tokens],
    ["Completion tokens", usage.completion_tokens],
    ["Reasoning tokens", usage.reasoning_tokens],
    ["Cached tokens", usage.cached_tokens],
    ["Total tokens", usage.total_tokens],
    ["Cost", cost !== null ? formatCost(cost) : ""],
  ];
  if (usageRows.some(([, value]) => value !== null && value !== undefined && value !== "")) {
    body.append(el("h3", { text: "Usage" }), kv(usageRows));
  }

  const warnings = Array.isArray(call.warnings) ? call.warnings : [];
  if (warnings.length) {
    body.append(
      el("h3", { text: "Warnings" }),
      el(
        "ul",
        { class: "warnings" },
        ...warnings.map((warning) => el("li", { text: String(warning) })),
      ),
    );
  }
  if (call.error) {
    body.append(el("h3", { text: "Error" }), el("p", { class: "form-error", text: String(call.error) }));
  }

  return el("details", { class: "llm-call", open: index === 0 }, summary, body);
}

function metadataScreen(data, timelineId) {
  const meta = data.meta || {};
  const llm = data.llm || {};
  const calls = Array.isArray(llm.calls) ? llm.calls : [];
  const elapsed = callsElapsed(calls);
  const totals = usageTotals(calls);
  const totalsLine = el(
    "p",
    { class: "llm-totals" },
    el("span", { class: "llm-totals-label", text: "All LLM calls" }),
    el("span", { text: `elapsed ${elapsed || "—"}` }),
    el("span", {
      text: `tokens ${totals.tokens !== null ? formatTokens(totals.tokens) : "—"}`,
    }),
    el("span", {
      text: `cost ${totals.cost !== null ? formatCost(totals.cost) : "—"}`,
    }),
  );

  return el(
    "section",
    { class: "metadata-screen" },
    el(
      "div",
      { class: "screen-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "LLM metadata" }),
        el("h1", { text: meta.name || "Timeline" }),
      ),
      el(
        "div",
        { class: "head-actions" },
        el("a", { class: "btn", href: timelineHref(timelineId), text: "View timeline" }),
        el("a", { class: "btn", href: "#/", text: "All timelines" }),
      ),
    ),
    el("p", { class: "metadata-description", text: meta.description || "" }),
    el(
      "div",
      { class: "metadata-summary" },
      el("span", { text: formatBounds(meta.bounds) }),
      el("span", { text: formatCounts(meta.counts) }),
      el("span", { text: `created ${formatTimestamp(meta.created_at)}` }),
      el("span", { text: `updated ${formatTimestamp(meta.updated_at)}` }),
    ),
    el("h2", { text: "LLM calls" }),
    calls.length ? totalsLine : null,
    calls.length
      ? el(
          "div",
          { class: "call-list" },
          ...calls.map((call, index) => callDetails(call, index)),
        )
      : el("p", {
          class: "field-hint",
          text: "No LLM calls recorded for this timeline.",
        }),
  );
}

export async function renderMetadata(root, timelineId) {
  clear(root);
  root.append(el("p", { class: "loading", text: "Loading metadata…" }));
  try {
    const data = await getTimelineMetadata(timelineId);
    clear(root);
    root.append(metadataScreen(data, timelineId));
  } catch (error) {
    clear(root);
    root.append(
      el(
        "div",
        { class: "empty error" },
        el("h1", { text: "Metadata" }),
        el("p", { text: errorMessage(error) }),
        el("a", { class: "btn", href: "#/", text: "All timelines" }),
      ),
    );
  }
}
