# AGENTS.md

Instructions for any human or AI agent working in this repository.

## Summary

**StairLíne** (Irish *staire*, "history", + *líne*, "line") is a web app for
creating and visualising timelines of any subject — a war, a literary movement,
a family, a technology, a single event and everything that led to it. A person
describes the timeline they want; an LLM drafts the events and periods; the app
draws them as one clear, legible line that can be inspected, corrected and
refined.

The product bet is narrow: a model is good at assembling a first draft and bad
at being trusted with the last word. The interface therefore keeps the person in
control of every date and every claim, and the visualisation never presents a
guess as a fact.

## Status

**Scaffolding; requirements pending.** There is no application code yet. The
name, purpose, conventions, licence and icon — The Strata — are in place. Detailed
requirements are still to be supplied; they will become `REQUIREMENTS.md` and
will be the source of truth for **what** the app must do. Until they arrive, do
not build features ahead of them, and treat the architecture under "Technology
Stack" as provisional.

Known gaps:

- No `REQUIREMENTS.md` yet, so scope, data model and screens are undecided.
- No front end, server, storage or LLM call exists.
- The icon is The Strata; the six directions explored while choosing it are
  kept in `icons/proposals/`. The icon set is not yet wired into a page or
  manifest.
- No tests, build step or deployment path exists.

## Commands

A command appears here in the same commit that makes it work — never before,
because a documented command that fails is worse than a missing one.

```sh
./tools/make-icons.sh   # regenerate icons/*.png from icons/icon.svg (needs ImageMagick 7)
```

No app build, test or run command exists yet.

## Layout

| Path | What it is |
| --- | --- |
| `README.md` | The user-facing front door: what the app is, how to run it, how to use it. |
| `AGENTS.md` | This file: conventions, stack and attribution rules. |
| `LICENSE` | MIT. |
| `icons/icon.svg` | The chosen Strata mark and the single source of every app icon size. Flat fills only. |
| `icons/icon-64.png`, `icon-192.png`, `icon-256.png`, `icon-512.png` | Rasterised app icons. |
| `icons/apple-touch-icon.png` | 180 px, full-bleed for iOS. |
| `icons/favicon.ico` | 16, 32 and 48 px in one file. |
| `icons/proposals/` | The six directions explored while choosing the icon; `index.html` is the gallery and the six SVGs are its sources. Kept as design history, not shipped with the app. |
| `tools/make-icons.sh` | Rasterises `icons/icon.svg` into every PNG and the favicon. Development only. |
| `.gitignore` | Part of every change; see "Keeping `.gitignore` current". |
| `REQUIREMENTS.md` | *(To be added.)* Scope, in priority order. The "what". |

## Technology Stack

Versions are pinned when the first code lands. Entries marked **planned** do not
exist in the repository yet; they record the default direction so the first
implementation does not start from zero. `REQUIREMENTS.md` overrides them.

### SVG (icon source)

- **Role**: the artwork for the app icon, favicon and README mark.
- **Version**: SVG 1.1, 512 × 512 `viewBox`, rendered by ImageMagick.
- **Best Practices**:
  - **Flat fills only.** ImageMagick's built-in SVG renderer silently drops
    stroked paths and ignores gradients and `rotate()`. The current mark and
    every proposal are built from filled rects, circles and paths, not strokes;
    a stroked version rasterised as an empty tile. Keep it that way.
  - No opacity, filters, embedded fonts or `<text>`: the mark must survive a
    rename and rasterise identically at 64 px.
  - Keep the artwork inside the central 80% safe area so an Android-style mask
    cannot clip it.
  - `icons/icon.svg` is the only source. Change it, run `tools/make-icons.sh`,
    and commit the SVG and every rasterised file in one commit.
  - `icons/proposals/` is retained design history, not a second icon source.
    The chosen Strata was copied from `03-strata.svg` over `icons/icon.svg`;
    keep the gallery as a record and do not link it from the app.
- **Docs**: [MDN: SVG](https://developer.mozilla.org/en-US/docs/Web/SVG)

### ImageMagick (development tool only)

- **Role**: `tools/make-icons.sh` rasterises the icon set. It is not needed to
  run the app, only to change the artwork.
- **Version**: ImageMagick 7 (`magick`); developed against 7.1.1-34.
- **Best Practices**:
  - Use the `magick` command (v7), not `convert` (v6).
  - Render once at high density, then downscale, so joins and circle edges stay
    clean at every size.
  - Write through a temporary directory and clean it up; the script must be
    idempotent.
  - The PNGs are committed output, not ignored: the README and the app must not
    require ImageMagick to be installed.
- **Docs**: [ImageMagick](https://imagemagick.org/)

### Vanilla web platform — HTML, CSS, ES modules (planned)

- **Role**: the entire front end. No framework, bundler or transpiler unless a
  requirement genuinely earns one.
- **Version**: current evergreen browsers; no pinned runtime. No polyfills
  unless a required browser needs one.
- **Best Practices**:
  - Prefer plain ES modules and small, focused files. Keep timeline parsing,
    validation, date arithmetic and layout maths in pure modules that can be
    tested without a DOM.
  - Build the DOM with `textContent`/`createElement` (or a tiny helper), never
    `innerHTML`. A timeline title, an event description and an LLM reply are all
    untrusted text.
  - Design at phone width first; the timeline must remain readable and
    operable without hover. All controls are keyboard reachable.
  - Light and dark are both first-class. Colour is never the only carrier of
    meaning: approximate dates, disputed events and categories need a textual or
    shape cue too.
  - Respect `prefers-reduced-motion`; motion is an accent, never the thing that
    makes the timeline understandable.
  - If the app is served from a sub-path, every asset URL is relative. A leading
    `/` works locally and breaks the deployment.
- **Docs**: [MDN Web Docs](https://developer.mozilla.org/) ·
  [ES modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)

### Python 3.11+ local server (planned, provisional)

- **Role**: the likely home of the LLM call and the only holder of the API key,
  so the browser never sees a secret. It would also serve the static app and
  store saved timelines locally. A purely static build is acceptable only if
  the person supplies their own key in the browser and the UI says so; this is
  for `REQUIREMENTS.md` to decide.
- **Version**: Python 3.11 or newer; standard library first. A framework must
  remove more code than it adds.
- **Best Practices**:
  - Configuration lives outside the checkout (for example
    `~/.config/stairline/config`) or in an ignored `.env`. A key is never
    committed, never put in a URL, and never logged.
  - The server binds to localhost by default. It has no authentication, so it is
    not exposed to a network without a deliberate decision and a README warning.
  - Validate every request body and cap its size. Treat the LLM's reply as
    untrusted input on the way back.
  - Set explicit timeouts on outbound calls. A slow model must not hang the UI
    or the server.
  - Keep provider-specific code in one module, so another provider is a
    replacement rather than a rewrite.
- **Docs**: [Python](https://docs.python.org/3/) ·
  [http.server](https://docs.python.org/3/library/http.server.html) ·
  [venv](https://docs.python.org/3/library/venv.html)

### LLM provider — via OpenRouter (planned, provisional)

- **Role**: turns a person's description of a subject into a structured draft
  timeline of events and periods.
- **Version**: HTTP API, unversioned. The provider and model slug are pinned in
  configuration, not hard-coded, and are chosen only after measuring accuracy,
  latency and cost on real timeline prompts. OpenRouter is the default
  assumption because it is already used by the sibling project `cnuasach`; it is
  not yet a commitment.
- **Best Practices**:
  - Ask for **structured JSON** and validate it against a schema. A prose reply
    is not a timeline.
  - Bound the answer: maximum events, maximum title and description lengths, and
    a `max_tokens` cap. A verbose model is a cost and UI problem, not just a
    token bill.
  - Tell the model to **flag uncertainty rather than guess**: approximate dates,
    disputed ordering, disputed attribution and "date unknown" are valid
    answers. The prompt and the schema must make them easier than invention.
  - The model's answer is untrusted. It is data, never markup, and never a
    command. Do not render it as HTML; do not follow URLs from it without
    validating the scheme; do not feed it back into another privileged call
    without treating it as user text.
  - Send only what the request needs. Do not include personal notes or private
    material in a prompt by accident.
  - Never call the real provider from tests; mock it. Real calls cost money and
    are not deterministic.
  - Record measured cost, latency and quality before changing the default model,
    as `cnuasach` does.
- **Docs**: [OpenRouter docs](https://openrouter.ai/docs) ·
  [OpenRouter models](https://openrouter.ai/models)

## Keeping `.gitignore` current — required

`.gitignore` is part of a change, never a follow-up to it. When a change creates
files that should not be committed, the patterns go in **the same commit** — a
cached thumbnail committed by accident is much harder to remove than a line is
to add.

Keep current, at minimum:

- **Tool and dependency output**: build directories, package caches, virtual
  environments, downloaded models and sample media, generated index files.
- **Local state**: config and env files (`*.env`, `.env.local`), log files, and
  anything naming this machine or a user's home directory.
- **Editor and OS metadata**: `.DS_Store`, `.vscode/`, `.idea/`, `*.swp`.

Rules:

- Prefer the official patterns published for the technology over invented ones;
  check the tool's own documentation rather than guessing.
- Group patterns by reason, each under a comment saying which tool or platform it
  belongs to, so the next reader can tell what a pattern is for.
- **Never** ignore editor tooling by reflex where the team may want it shared: an
  ignore rule is a commitment, and adding an un-ignore afterwards (`!.vscode/…`)
  is confusing. Ignore the specific local artefacts, not the whole directory, when
  that distinction matters.
- **Never commit secrets** — ignore the file that holds them. If one is committed
  by accident, say so in the commit that removes it rather than deleting it
  quietly, because the history still has it.
- The failure to watch for is the opposite of the usual one: ignoring a file the
  tool needs at run time. If it is needed to run or to build, it is source and it
  belongs in git — `icons/icon.svg` and the committed PNGs are source, not
  generated noise.

## Project rules

- **`REQUIREMENTS.md` is scope.** Do not add features it does not ask for, and
  when a requirement is ambiguous ask instead of guessing. If scope genuinely
  changes, update `REQUIREMENTS.md` in the same commit as the code.
- **One icon source.** `icons/icon.svg` is the app icon — currently The Strata.
  `icons/proposals/` is retained design history, not a second source. Change the
  icon by editing `icons/icon.svg`, rerunning `tools/make-icons.sh`, and updating
  the README mark in one commit, so the favicon, app icons and README cannot
  drift.
- **The model drafts; the person decides.** Every event, period, date and
  description must be editable. Approximate, disputed and unknown dates must be
  visibly distinct from certain ones. Never silently complete a missing date,
  reorder events to make a tidier story, or present a model's inference as
  established fact. The prompt's rule is **flag, don't guess**; the interface
  must make that rule usable.
- **A timeline is structured data, not prose and not markup.** Define the schema
  (event, period, date, uncertainty, source or note, category) before building
  the screens. Validate the LLM reply into that schema, bound every list and
  string, and keep stored data separate from rendering. Never update a timeline
  by editing rendered text.
- **Dates are their own type.** Do not use JavaScript's `Date` as the storage
  type for historical dates: it cannot represent BCE years reliably and applies
  a time zone to a date that has none. Store year/month/day (and an explicit
  calendar convention) plus the uncertainty, and format for display separately.
  A timeline spanning centuries must not drift by a day because of a locale or a
  daylight-saving rule. Use ISO 8601 for interchange where it fits, and document
  the convention where it does not.
- **Everything the model or the person writes is untrusted.** Render it as text,
  never as HTML. Sanitise links and allow only `http`/`https`. Keep a
  Content-Security-Policy once there is a page, and do not add a third-party
  script that could read stored data.
- **No secret reaches the browser.** An LLM key belongs on the server or in a
  local config file the browser cannot read. Do not put one in client code,
  `localStorage`, a URL, a log line or an error message. If the app is ever
  purely static, it must ask the person for their own key and say plainly where
  it is kept.
- **The visualisation must stay legible.** One clear time axis; labels that do
  not collide; zoom and pan that preserve context; no meaning carried by colour
  alone; sufficient contrast in light and dark; keyboard access; reduced motion
  respected. A beautiful timeline that cannot be read is a failed timeline.
- **No external requests by default.** Vendor fonts, icons and libraries rather
  than loading them from a CDN, and add analytics only if asked. A timeline can
  contain personal or unpublished material; a third-party request is a leak
  unless it was chosen deliberately.
- **Verify before claiming done.** Run the build, tests and linter, and look at
  the result at phone width and desktop width, in light and dark. Static web
  code has no compiler to catch a broken module path.
- **Keep this file current.** A change that introduces a language, library or
  dependency updates the matching Technology Stack entry (with rationale, best
  practices and docs links) and adds its `.gitignore` patterns in the same
  commit.

## Commit conventions

- Imperative sentences, no conventional-commit prefix: "Draft timelines from a
  subject description".
- The subject says what changed; the body says **why**, and records the trap that
  was avoided or the measurement that justified the choice.
- One logical change per commit.

## AI attribution — required

Any commit produced with an AI coding assistant — for the code, the docs, the
artwork, or the commit message itself — must end with a trailer naming the
assistant **and** the exact model, its version, and the effort level it ran at:

```
Assisted-by: <assistant> (<model> <version>, effort: <level>)
```

```
Assisted-by: GitHub Copilot (DeepSeek V4 Flash, effort: high)
```

```
Assisted-by: Claude Code (Sonnet 5.5, effort: high)
```

Rules:

- Name the model you were actually running, and its version when it has one.
  "AI", "Copilot", "an LLM" or a bare tool name is not attribution.
- State the effort (reasoning) level the model was set to, as the tool names it
  (`low`, `medium`, `high`, …), because it changes how much to trust the work.
  If the tool has no such setting, leave the `effort:` part out; never guess.
- One trailer per assistant: two assistants on one commit means two
  `Assisted-by:` trailers.
- Use `git commit --trailer "Assisted-by=GitHub Copilot (DeepSeek V4 Flash, effort: high)"`
  rather than hand-placing the line, so it lands in the trailer block.
- No trailer means the work was written by hand. Never add one for a change you
  did not make.

### Elsewhere, not only in commits

Git history is not the only place this is read, so the same attribution applies
wherever the work is visible without it:

- **Documents and prose** substantially written by an assistant — this file,
  `README.md`, design notes — carry the assistant, model, version and effort
  level, either as a note in the document or in a short "AI contributions" list.
- **Release notes, changelogs, tags and pull-request descriptions** written with
  an assistant end with the same `Assisted-by:` trailer.
- **Generated artefacts** that are committed (icons, fixtures) record in their
  header or in the command that regenerates them which tooling and which
  assistant produced them, so the result can be reproduced. `icons/icon.svg` and
  `tools/make-icons.sh` carry that note.

When in doubt, attribute. An unnecessary trailer costs a line; a missing one
misrepresents who wrote the work.

## General house rules

- **License**: every repository ships a `LICENSE`. Default to MIT. Use
  AGPL-3.0-or-later when the project links or invokes GPL-licensed tooling (for
  example a `--enable-gpl` FFmpeg build), or when the work should stay reusable by
  AGPL projects. StairLíne is MIT.
- **README**: every repository has a README that says what the project is, how to
  install it, and how to use it. StairLíne is a web app, not a command-line tool,
  so there is nothing to install — that is a reason not to invent an `install.sh`,
  not a reason to skip the rule.
- **Install**: command-line tools install via an idempotent `install.sh` that
  symlinks into `$HOME/bin`, and warn when `$HOME/bin` is not on `PATH` (zsh).
- **Prefer self-contained, low-dependency tooling**: plain stdlib/Python or vanilla
  web tech over frameworks unless a dependency earns its place, and single-file
  scripts with embedded frontend assets over separate `static/` folders.
- **Verify before claiming done**: run the build, tests, linters, or a dry run and
  record the outcome in the commit body.
- **Keep this file current**: when a change introduces a language, library, or
  dependency, update `AGENTS.md` in the same commit — with rationale, a Best
  Practices block, and docs links — and add the matching `.gitignore` patterns in
  that same commit.

---

This file was written with an AI coding assistant.

Assisted-by: Claude Code (deepseek-flash, effort: high)
