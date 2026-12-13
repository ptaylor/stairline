import { getSettings, saveSettings } from "../api.js";
import { applyTheme, readTheme } from "../theme.js";
import { clear, el, errorMessage, toast } from "../ui.js";

function field(label, input, hint = null) {
  return el(
    "label",
    { class: "field" },
    el("span", { text: label }),
    input,
    hint ? el("span", { class: "field-hint", text: hint }) : null,
  );
}

function textInput(name, value, options = {}) {
  return el("input", {
    type: "text",
    name,
    value: value || "",
    autocomplete: "off",
    spellcheck: false,
    ...options,
  });
}

function numberInput(name, value, options = {}) {
  return el("input", {
    type: "number",
    name,
    value: String(value),
    ...options,
  });
}

function selectInput(name, value, choices) {
  const node = el("select", { name });
  for (const [choiceValue, label] of choices) {
    node.append(el("option", { value: choiceValue, text: label }));
  }
  node.value = value;
  return node;
}

function phaseSection(title, prefix, phase, inputs) {
  const model = textInput(`${prefix}.model`, phase.model, {
    placeholder: "vendor/model-slug",
    maxlength: 200,
  });
  const effort = selectInput(`${prefix}.effort`, phase.effort, [
    ["", "Model default"],
    ["none", "None"],
    ["minimal", "Minimal"],
    ["low", "Low"],
    ["medium", "Medium"],
    ["high", "High"],
  ]);
  const temperature = numberInput(`${prefix}.temperature`, phase.temperature, {
    min: 0,
    max: 1.5,
    step: 0.1,
  });
  const maxTokens = numberInput(`${prefix}.max_tokens`, phase.max_tokens, {
    min: 100,
    max: prefix === "gather" ? 20000 : 100000,
    step: 100,
  });
  const timeout = numberInput(`${prefix}.timeout_seconds`, phase.timeout_seconds, {
    min: 5,
    max: prefix === "gather" ? 90 : 600,
    step: 5,
  });
  inputs[`${prefix}.model`] = model;
  inputs[`${prefix}.effort`] = effort;
  inputs[`${prefix}.temperature`] = temperature;
  inputs[`${prefix}.max_tokens`] = maxTokens;
  inputs[`${prefix}.timeout_seconds`] = timeout;

  return el(
    "fieldset",
    { class: "settings-group" },
    el("legend", { text: title }),
    field("Model", model, "OpenRouter slug. Empty means this phase is not configured."),
    field("Effort", effort, "Passed as OpenRouter's reasoning effort when set."),
    el(
      "div",
      { class: "field-row" },
      field("Temperature", temperature, "0–1.5; lower is steadier."),
      field("Max tokens", maxTokens, "A hard ceiling on the answer."),
      field("Timeout", timeout, "Seconds before the job is cancelled."),
    ),
  );
}

function limitsSection(limits, inputs) {
  const make = (name, label, value, hint) => {
    const input = numberInput(name, value, { min: 1, step: 1 });
    inputs[name] = input;
    return field(label, input, hint);
  };
  return el(
    "details",
    { class: "advanced" },
    el("summary", { text: "Limits" }),
    el(
      "div",
      { class: "field-row" },
      make("limits.max_tracks", "Max tracks", limits.max_tracks, "Stored timeline cap."),
      make("limits.max_events", "Max stored events", limits.max_events, "Stored timeline cap."),
      make(
        "limits.max_generated_events",
        "Max generated events",
        limits.max_generated_events,
        "Asked of the create model; lower costs less.",
      ),
    ),
  );
}

function promptsSection(prompts, inputs) {
  const make = (name, label, value, hint) => {
    const area = el("textarea", {
      name,
      rows: 8,
      spellcheck: false,
      placeholder: "Leave empty to use the built-in default.",
    });
    area.value = value || "";
    inputs[name] = area;
    const reset = el("button", {
      class: "btn btn-quiet",
      type: "button",
      text: "Reset to default",
      onclick: () => {
        area.value = "";
        area.focus();
      },
    });
    return el(
      "div",
      { class: "field" },
      el(
        "span",
        { class: "field-head" },
        el("span", { text: label }),
        reset,
      ),
      area,
      el("span", { class: "field-hint", text: hint }),
    );
  };
  return el(
    "details",
    { class: "advanced" },
    el("summary", { text: "Prompt templates" }),
    el("p", {
      class: "field-hint",
      text: "Leave a template empty to use the built-in default. The effective prompt is copied into every LLM call's metadata, so editing a template never changes history.",
    }),
    make("prompts.gather", "Gather prompt", prompts.gather),
    make("prompts.create", "Create prompt", prompts.create),
    make("prompts.style", "Style guide", prompts.style),
  );
}

function statusCard(data) {
  if (data.demo) {
    return el(
      "div",
      { class: "status-card" },
      el("p", { text: "Demo mode." }),
      el("p", {
        text: "The app uses a fixed demo model: no key, no network and no writes outside a temporary directory. Settings edits are temporary.",
      }),
    );
  }
  const key = data.key_configured
    ? "OPENROUTER_API_KEY is set."
    : "OPENROUTER_API_KEY is not set. Set it in the shell or in .env; the app never stores it.";
  const configured = data.configured
    ? "Ready to create timelines."
    : "Set a gather model, a create model and the key before creating a timeline.";
  return el(
    "div",
    { class: `status-card ${data.configured ? "ok" : "warn"}` },
    el("p", { text: key }),
    el("p", { text: configured }),
    data.key_configured
      ? null
      : el("code", { class: "inline-code", text: "export OPENROUTER_API_KEY=..." }),
  );
}

function readNumber(inputs, name) {
  const raw = inputs[name].value.trim();
  if (raw === "") throw new Error(`${name} is required.`);
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number.`);
  return value;
}

function payloadFrom(inputs) {
  return {
    version: 1,
    gather: {
      model: inputs["gather.model"].value.trim(),
      effort: inputs["gather.effort"].value,
      temperature: readNumber(inputs, "gather.temperature"),
      max_tokens: readNumber(inputs, "gather.max_tokens"),
      timeout_seconds: readNumber(inputs, "gather.timeout_seconds"),
    },
    create: {
      model: inputs["create.model"].value.trim(),
      effort: inputs["create.effort"].value,
      temperature: readNumber(inputs, "create.temperature"),
      max_tokens: readNumber(inputs, "create.max_tokens"),
      timeout_seconds: readNumber(inputs, "create.timeout_seconds"),
    },
    limits: {
      max_tracks: readNumber(inputs, "limits.max_tracks"),
      max_events: readNumber(inputs, "limits.max_events"),
      max_generated_events: readNumber(inputs, "limits.max_generated_events"),
    },
    prompts: {
      gather: inputs["prompts.gather"].value.trim() || null,
      create: inputs["prompts.create"].value.trim() || null,
      style: inputs["prompts.style"].value.trim() || null,
    },
  };
}

function formFor(data, root) {
  const inputs = {};
  const error = el("p", { class: "form-error", role: "alert", hidden: true });
  const save = el("button", {
    class: "btn btn-primary",
    type: "submit",
    text: "Save settings",
  });

  const theme = selectInput("theme", readTheme(), [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
  ]);
  theme.addEventListener("change", () => applyTheme(theme.value));

  const form = el(
    "form",
    { class: "settings-form", novalidate: true },
    statusCard(data),
    el("p", { class: "field-hint" }, [
      "OpenRouter model slugs are listed at ",
      el("a", {
        href: "https://openrouter.ai/models",
        target: "_blank",
        rel: "noopener noreferrer",
        text: "openrouter.ai/models",
      }),
      ".",
    ]),
    phaseSection("Gather", "gather", data.settings.gather, inputs),
    phaseSection("Create", "create", data.settings.create, inputs),
    limitsSection(data.settings.limits, inputs),
    promptsSection(data.settings.prompts, inputs),
    field("Theme", theme, "Remembered in this browser, not on the server."),
    error,
    el("div", { class: "form-actions" }, save),
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    save.disabled = true;
    try {
      const payload = payloadFrom(inputs);
      const saved = await saveSettings(payload);
      toast("Settings saved.");
      clear(root);
      root.append(settingsScreen(saved, root));
    } catch (err) {
      error.textContent = errorMessage(err);
      error.hidden = false;
      save.disabled = false;
    }
  });

  return form;
}

function settingsScreen(data, root) {
  return el(
    "section",
    { class: "settings-screen" },
    el(
      "div",
      { class: "screen-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "Admin" }),
        el("h1", { text: "Settings" }),
      ),
      el("a", { class: "btn", href: "#/", text: "Back to timelines" }),
    ),
    formFor(data, root),
  );
}

export async function renderSettings(root) {
  clear(root);
  const loading = el("p", { class: "loading", text: "Loading settings…" });
  root.append(loading);
  try {
    const data = await getSettings();
    clear(root);
    root.append(settingsScreen(data, root));
  } catch (error) {
    clear(root);
    root.append(
      el(
        "div",
        { class: "empty error" },
        el("h1", { text: "Settings" }),
        el("p", { text: errorMessage(error) }),
        el("button", {
          class: "btn",
          type: "button",
          text: "Try again",
          onclick: () => renderSettings(root),
        }),
      ),
    );
  }
}
