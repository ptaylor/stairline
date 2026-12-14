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

**The gather, generation, review and save flow is implemented, with a
deterministic demo mode.** The repository has a local FastAPI server, durable
JSON storage under `~/.local/state/stairline`, a timeline library (list, search,
sort, edit name/description, delete with confirmation), a settings screen, an
LLM metadata screen, an interactive canvas timeline with zoom presets, panning,
search, event details, reference links, packed rows with selectable expansion, a minimap overview,
undated/outside trays and a list/table view, and the OpenRouter gather/create
flow with review before saving. It was exercised with an 80-track/800-event
fixture and through a headless Chrome walkthrough. `REQUIREMENTS.md` is at the
root and is the source of truth for **what** the app must do.

Known gaps:

- Gather sessions and generation jobs are in memory with a six-hour TTL. A
  server restart loses an unsaved draft or an uncompleted job; only an explicit
  review and save writes a timeline.
- Schema-invalid model output fails with a readable error. Only transport
  errors, 5xx and malformed JSON get one automatic retry; there is no prose
  "fix it" pass.
- Delete is permanent after confirmation; there is no trash.
- The in-browser tests cover the demo walkthrough at desktop and phone width,
  with the list and viewer checked in light and dark; there is no
  visual-regression image comparison.
- `stairline --demo` uses a temporary state/config directory and a fixed,
  human-checked classical-composers fixture. It is a demo, not evidence that a
  model's output is verified.
- The icon is The Strata; the six directions explored while choosing it are
  kept in `icons/proposals/`. The icon set is wired into the shell and favicon.

## Commands

A command appears here in the same commit that makes it work — never before,
because a documented command that fails is worse than a missing one.

```sh
./install.sh                 # create .venv, install deps, link ~/bin/stairline
stairline                    # 127.0.0.1:47832, opens the browser
stairline --demo             # fixed demo model/data; no key, no network, temp state
.venv/bin/pytest -q          # backend tests; no real API calls
node --test test/*.test.js   # pure frontend tests and source checks
node tools/browser-check.mjs # headless Chrome demo walkthrough; needs Chrome
STAIRLINE_OPENROUTER_API_KEY=... .venv/bin/python tools/live-check.py \
  --gather-model <slug> --create-model <slug>   # one real, measured run; never in tests
.venv/bin/python tools/openrouter-models.py  # refresh docs/OPENROUTER_MODELS.md
./tools/make-icons.sh        # regenerate icons/*.png from icons/icon.svg
```

`STAIRLINE_PORT`, `STAIRLINE_HOST`, `STAIRLINE_CONFIG_DIR` and
`STAIRLINE_STATE_DIR` override the defaults. The OpenRouter key is
`STAIRLINE_OPENROUTER_API_KEY` in the environment (or an ignored `.env`); `OPENROUTER_API_KEY` is accepted as a fallback.

## Layout

| Path | What it is |
| --- | --- |
| `README.md` | The user-facing front door: what the app is, how to run it, how to use it. |
| `AGENTS.md` | This file: conventions, stack and attribution rules. |
| `REQUIREMENTS.md` | Scope, in priority order. The "what". |
| `docs/OPENROUTER_MODELS.md` | Generated snapshot of the public OpenRouter catalogue, with the recommended gather/create models. |
| `docs/openrouter-models.json` | Compact generated catalogue served by `/api/models` for the Settings model picker. |
| `model_catalogue.py` | Default model slugs and the cached catalogue loader. |
| `LICENSE` | MIT. |
| `stairline` | Bash launcher: resolves the checkout, checks dependencies, guards the port, opens the browser. |
| `install.sh` | Idempotent venv/dependency installer, `~/bin/stairline` symlink and settings seed. |
| `requirements.txt`, `requirements-dev.txt` | Pinned runtime and test dependencies. |
| `server.py` | FastAPI app, routes, security headers, static serving, lifespan. |
| `config.py` | XDG config/state paths, settings load/save, environment key. |
| `models.py` | Pydantic models for settings, timeline storage and the HTTP boundary. |
| `dates.py` | Historical dates: signed years, no year 0, precision/certainty, BCE/CE ranges. |
| `storage.py` | Atomic timeline directories (`meta.json`, `content.json`, `llm.json`). |
| `jobs.py` | In-memory gather sessions and generation jobs with a six-hour TTL and caps. |
| `llm.py` | OpenRouter client, JSON parsing, schema normalisation, usage/cost records. |
| `prompts.py` | Gather/create system prompts and the shared plain-English style guide. |
| `demo.py` | The fixed demo timeline and fake LLM used by `stairline --demo`. |
| `settings.example.json` | Settings template with the recommended model slugs and no key. |
| `.env.example` | `STAIRLINE_OPENROUTER_API_KEY` placeholder and the fallback note. |
| `index.html`, `app.js`, `styles.css` | The shell, hash router and design-system tokens. |
| `js/` | ES modules: API, router, UI helpers, theme, screens, historical dates and the pure viewer modules. No build step. |
| `js/date-model.js`, `js/timeline-model.js` | Pure historical-date and timeline-normalisation/search helpers. |
| `js/viewer/` | Pure geometry, ticks, layout, search and table modules; `render.js` is the only canvas drawing code. |
| `package.json` | `"type": "module"` for `node --test`; no dependencies. |
| `tests/` | pytest: config, dates, storage and the HTTP boundary. |
| `test/` | Node tests for the pure frontend modules plus source-level security checks. |
| `icons/icon.svg` | The chosen Strata mark and the single source of every app icon size. Flat fills only. |
| `icons/icon-64.png`, `icon-192.png`, `icon-256.png`, `icon-512.png` | Rasterised app icons. |
| `icons/apple-touch-icon.png` | 180 px, full-bleed for iOS. |
| `icons/favicon.ico` | 16, 32 and 48 px in one file. |
| `icons/proposals/` | The six directions explored while choosing the icon; kept as design history, not shipped. |
| `tools/make-icons.sh` | Rasterises `icons/icon.svg` into every PNG and the favicon. Development only. |
| `tools/browser-check.mjs` | Headless Chrome walkthrough of demo mode. Development only; screenshots go to the ignored `artifacts/`. |
| `tools/live-check.py` | One real, explicitly paid OpenRouter run for measuring a model. Development only; never called by tests. |
| `tools/openrouter-models.py` | Fetches the public OpenRouter model list and regenerates both `docs/OPENROUTER_MODELS.md` and `docs/openrouter-models.json`. Development only. |
| `.gitignore` | Part of every change; see "Keeping `.gitignore` current". |

## Technology Stack

Versions are pinned in `requirements.txt` and `requirements-dev.txt`.
`REQUIREMENTS.md` overrides this file when scope and architecture disagree.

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

### Vanilla web platform — HTML, CSS, ES modules

- **Role**: the entire front end: `index.html`, `app.js`, `styles.css` and the
  ES modules under `js/`. No framework, bundler or transpiler.
- **Version**: current evergreen browsers; no pinned runtime. No polyfills
  unless a required browser needs one.
- **Best Practices**:
  - Prefer plain ES modules and small, focused files. Keep date arithmetic,
    search, layout and validation in pure modules that can be tested without a
    DOM.
  - Build the DOM with `textContent`/`createElement` (or the tiny `el()` helper
    in `js/ui.js`), never `innerHTML`. A timeline title, an event description
    and an LLM reply are all untrusted text.
  - The shell uses hash routes (`#/`, `#/new`, `#/t/<id>`, `#/settings`); the
    screens are wired in `app.js`. Keep route changes working with the browser
    Back button.
  - Design at phone width first; the timeline must remain readable and
    operable without hover. All controls are keyboard reachable.
  - Light and dark are both first-class, using `light-dark()` tokens and a
    classic pre-paint `js/theme-boot.js`. Colour is never the only carrier of
    meaning: approximate dates, disputed events and categories need a textual or
    shape cue too.
  - Respect `prefers-reduced-motion`; motion is an accent, never the thing that
    makes the timeline understandable.
  - The server sends a strict CSP; all scripts are external modules. Do not add
    an inline script or a third-party resource.
- **Docs**: [MDN Web Docs](https://developer.mozilla.org/) ·
  [ES modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)

### Canvas 2D (timeline plot)

- **Role**: the timeline plot in `js/viewer/render.js`: axis, lanes,
  lifespan bars, point/span events, uncertainty cues, density marks, labels and
  selection. It is not a charting library; geometry, ticks, layout and search
  stay pure and testable.
- **Version**: the browser's native `CanvasRenderingContext2D`; no dependency.
- **Best Practices**:
  - Size the backing store to `devicePixelRatio`, draw in CSS pixels, and
    coalesce redraws into `requestAnimationFrame`.
  - Render only visible lanes, use density marks at far zoom and cap labels
    (~120 desktop, ~40 phone). Never create a DOM node per event.
  - Keep hit boxes separate from visible marks; hit-test the layout, not the
    canvas pixels.
  - Read colours from the CSS tokens (`resolveColors`) so light/dark stays one
    source of truth. Never hard-code a palette in the drawing code.
  - The canvas is not the only representation: keep the event details, the
    list/table view and keyboard controls in step. Undated and out-of-range
    events are counted and listed, never clamped onto the axis.
  - Respect `prefers-reduced-motion`; the viewer's pan/zoom is direct, and any
    future animation must be optional.
- **Docs**: [MDN Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)

### Python 3.11+

- **Role**: language for the local server, storage and tests.
- **Version**: 3.11 or newer; developed and tested on 3.13.2. Pinned in the
  `.venv` created by `install.sh`.
- **Best Practices**:
  - Keep the standard library for JSON, paths and file locking; a framework is
    justified only where it removes more code than it adds.
  - Use type hints and Pydantic models at every untrusted boundary.
  - Run inside `.venv/` (git-ignored); the launcher prefers
    `.venv/bin/python` and falls back to `python3`.
- **Docs**: [Python](https://docs.python.org/3/) ·
  [venv](https://docs.python.org/3/library/venv.html)

### FastAPI + Uvicorn

- **Role**: the local HTTP server and typed API boundary. Chosen because the app
  needs long-running, cancellable LLM calls, request validation and a test client
  that can mock the provider transport.
- **Version**: `fastapi==0.162.2`, `uvicorn==0.54.0` (plain Uvicorn, not
  `[standard]`). Pinned in `requirements.txt`.
- **Best Practices**:
  - Keep routes thin: validate with Pydantic, delegate storage and LLM work to
    modules, and return JSON-safe models.
  - Bind `127.0.0.1` by default; there is no authentication. Validate `Origin`
    on state-changing API requests and keep the security headers middleware.
  - Serve only the frontend: `/`, `/app.js`, `/styles.css`, `/js/**` and an
    explicit icon allowlist. Never mount the repository root or
    `icons/proposals/`.
  - Use dependency injection (`get_store`, `get_settings`, `get_http`,
    `get_jobs`) so tests can override the store, settings, HTTP client and job
    manager.
  - Keep a 2 MB API body cap and a strict CSP. A local server is still reachable
    from a random page in the same browser.
- **Docs**: [FastAPI](https://fastapi.tiangolo.com/) ·
  [Uvicorn](https://www.uvicorn.org/)

### Pydantic v2

- **Role**: validates settings, stored timelines, every HTTP request, and the
  untrusted LLM reply.
- **Version**: `pydantic==2.14.3`.
- **Best Practices**:
  - Use `extra="forbid"` for request models where a client must not smuggle in
    fields (for example timebounds on a timeline PATCH).
  - Normalise uncertain model vocabulary (`unknown` precision/certainty) rather
    than rejecting the whole answer; never upgrade an uncertain value to
    `exact`.
  - Dates are a dedicated model, not `datetime.date`/`Date`; see `dates.py`.
- **Docs**: [Pydantic](https://docs.pydantic.dev/)

### httpx

- **Role**: the OpenRouter HTTP client and the test transport mock. Calls are
  made directly, with no SDK.
- **Version**: `httpx==0.28.1`.
- **Best Practices**:
  - Use one shared `AsyncClient` in the app lifespan, with explicit timeouts.
  - Mock it with `httpx.MockTransport`; no test may call the real API or cost
    money.
  - Never log an authorization header, prompt or raw model output to stdout.
- **Docs**: [httpx](https://www.python-httpx.org/)

### JSON state on disk

- **Role**: the initial persistence layer, under
  `XDG_STATE_HOME/stairline` (default `~/.local/state/stairline`). Each timeline
  is a directory with `meta.json`, `content.json` and `llm.json`; settings live
  under `XDG_CONFIG_HOME/stairline`.
- **Version**: format version 1 (`stairline.timeline/1`).
- **Best Practices**:
  - Write a new timeline to a temporary sibling directory, fsync the files, then
    `os.replace` into place. Rewrite `meta.json` atomically for name/description
    edits.
  - Validate ids against `^[0-9a-f]{16}$`; derive paths only from validated ids.
  - The list screen reads only `meta.json`; a corrupt content file must not take
    down the list.
  - Gather sessions and generation jobs are in memory with a TTL; nothing is
    written until the user reviews and saves. A restart loses them.
- **Docs**: [json](https://docs.python.org/3/library/json.html) ·
  [os.replace](https://docs.python.org/3/library/os.html#os.replace) ·
  [XDG Base Directory](https://specifications.freedesktop.org/basedir-spec/latest/)

### Node.js (development only)

- **Role**: runs the source-level frontend checks with `node --test` and the
  headless Chrome walkthrough in `tools/browser-check.mjs`. It is not a runtime
  dependency of the app.
- **Version**: Node 20+; developed on 22.22.0. No npm dependencies. The browser
  check uses Node's global `WebSocket` and `fetch`, so it needs Node 22 in
  practice, plus an installed Google Chrome or Chromium.
- **Best Practices**:
  - Keep `package.json` to `"type": "module"` and a test script; commit a
    lockfile only when a real dependency lands.
  - Pure modules under `js/` must be importable without a DOM; that is what the
    node tests cover.
  - The browser check must start demo mode, never a real key, and fail on any
    console error or uncaught exception. Screenshots are ignored output under
    `artifacts/`, not fixtures.
- **Docs**: [node:test](https://nodejs.org/api/test.html) ·
  [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/)

### pytest (development only)

- **Role**: backend tests for config, dates, storage and the HTTP boundary.
- **Version**: `pytest==9.2.0`.
- **Best Practices**:
  - `tests/conftest.py` isolates `XDG_CONFIG_HOME`/`XDG_STATE_HOME` (via
    `STAIRLINE_CONFIG_DIR`/`STAIRLINE_STATE_DIR`) and removes the key.
  - Use `fastapi.testclient.TestClient` and dependency overrides; no test may
    call the real OpenRouter API.
- **Docs**: [pytest](https://docs.pytest.org/)

### OpenRouter

- **Role**: the gateway for the gather and create models. `llm.py` calls
  `https://openrouter.ai/api/v1/chat/completions` directly with `httpx`; there
  is no SDK.
- **Version**: HTTP API, unversioned. The provider and model slug are configured
  per phase in Settings. The shipped defaults are the recommended gather and
  create models in `docs/OPENROUTER_MODELS.md`; Settings offers the recommended
  list, the full catalogue and a free-text slug for a model added later.
  Creation is blocked until `STAIRLINE_OPENROUTER_API_KEY` (or `OPENROUTER_API_KEY`) is present, except in demo mode,
  which never calls the network.
- **Best Practices**:
  - Ask for **structured JSON** and validate it against a schema. A prose reply
    is not a timeline.
  - Bound the answer: maximum events, maximum title and description lengths, and
    a `max_tokens` cap. A verbose model is a cost and UI problem, not just a
    token bill.
  - Tell the model to **flag uncertainty rather than guess**: approximate dates,
    disputed ordering, disputed attribution and "date unknown" are valid
    answers. The prompt and the schema must make them easier than invention.
  - **Every event should carry a reference.** Ask for a label and a stable
    `http`/`https` URL, and say plainly that a missing reference is better than a
    fabricated one. The review screen lists events without a reference; the
    viewer links the one that is there.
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
- **Every generated event carries a reference.** Each point should have a
  reference document (a label and a stable `http`/`https` URL, for example a
  Wikipedia page) that the viewer links. The create prompt asks for one per
  event. The model must never invent a URL; if no reliable reference is known,
  omit the event or flag it as missing a reference in review. Stored or imported
  data may lack one, but the review and viewer must show that plainly rather
  than hide it.
- **A person's track is a lifespan.** For a timeline of people, each person is
  one track whose `start`/`end` are birth/death (or the current year for someone
  living). The viewer draws that line; a track without one is warned about in
  review and counted in the viewer summary. The create prompt asks for the
  lifespan, and normalisation may recover it from a clearly labelled birth or
  death event the model already supplied; it never invents the dates.
- **Merges and splits are links, not invented events.** A company acquired by
  another, or split out of another, is a dated link between two track ids
  (`merge` from the disappearing track to the continuing one; `split` from the
  parent to the new track). The viewer draws it as a directional connector,
  the List view lists it, and details show its reference. Never turn a merger
  into a prose event titled "merged".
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
