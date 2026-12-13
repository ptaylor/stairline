import { clear, el } from "../ui.js";

export function renderCreate(root) {
  clear(root);
  const name = el("input", {
    id: "new-name",
    name: "name",
    type: "text",
    maxlength: 100,
    required: true,
    autocomplete: "off",
    placeholder: "Classical Music Composers",
  });
  const description = el("textarea", {
    id: "new-description",
    name: "description",
    rows: 5,
    maxlength: 1000,
    required: true,
    placeholder: "Composers from the Baroque to the early twentieth century, with major works and moves between musical centres.",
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
    el(
      "div",
      { class: "form-actions" },
      el("button", {
        class: "btn btn-primary",
        type: "submit",
        text: "Help me shape this",
        disabled: true,
      }),
    ),
    el("p", {
      class: "field-hint",
      text: "Requirements gathering and timeline generation are connected in the next implementation milestone.",
    }),
  );

  form.addEventListener("submit", (event) => event.preventDefault());

  root.append(
    el(
      "section",
      { class: "create-screen" },
      el(
        "div",
        { class: "screen-head" },
        el(
          "div",
          {},
          el("p", { class: "eyebrow", text: "New timeline" }),
          el("h1", { text: "Describe what you want" }),
        ),
        el("a", { class: "btn", href: "#/", text: "Back to timelines" }),
      ),
      el("p", {
        class: "lede",
        text: "Start with a name and a short description. The assistant will repair the wording, suggest timebounds and ask a few questions before it builds the timeline.",
      }),
      form,
    ),
  );
}
