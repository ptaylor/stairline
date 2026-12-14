<p align="center"><img src="icons/icon-512.png" alt="StairLíne icon" width="96" /></p>

# StairLíne — create and visualise any timeline

> *StairLíne* — Irish *staire* (history) + *líne* (line).

StairLíne is a local web app for making timelines about anything: the wars of
Europe, twentieth-century writers, the classical composers, a family, a
technology, a single event and everything that led to it.

You describe the timeline you want in your own words. An LLM clarifies the
brief and then drafts the events and periods; StairLíne draws them as one clear
line — dates that can be read at a glance, detail that appears when you want it,
and no assumption that the first draft is the last word.

## Status

**The full gather → generate → review → save flow works, with a deterministic
demo mode.**

Working now:

- A requirements-gathering chat with an editable name, description and
  timebounds. The assistant asks only what matters, can fix wording and suggest
  bounds, and **Use these details** confirms them before anything is generated.
- An OpenRouter client for two independently configured models (gather and
  create), with JSON replies validated against the timeline schema, one retry for
  transport/5xx/malformed JSON, and recommended defaults that can be replaced
  with any catalogue model or a new slug.
- Generation jobs with progress, cancellation, bounded output and a
  review-before-save screen: a live preview, every event in a text table,
  warnings for dropped or uncertain material, and missing-reference counts. The
  final name and description are editable; generated content is read-only.
- Required event references: the create prompt asks for one per event and says a
  missing reference is better than a fabricated one. Missing references are
  counted, warned about and shown as **No reference**.
- An interactive canvas timeline: a horizontal axis, individually labelled
  tracks packed into rows, point and span events, **Fit / Century / Decade /
  Year** presets, drag or trackpad panning, Ctrl/Cmd+wheel zoom, a **Go to year**
  field, a minimap overview strip, a horizontal scrollbar, search with
  highlighted matches, event details, reference links, undated and outside-range
  trays, and a **List view** table.
- Durable JSON storage under `~/.local/state/stairline`, including every LLM
  call's model, parameters, prompt, raw output, timings, tokens and cost. The
  metadata screen shows elapsed time, tokens and cost in each call's collapsed
  header, with an all-calls totals line above the list.
- A settings screen for the gather/create models, effort, temperature, token
  limits, timeouts, size limits, prompt overrides and theme.
- A demo mode that uses a fixed model, a temporary state directory and no key:
  `stairline --demo`.
- Light and dark themes, a responsive phone layout, and a strict local-only
  server.

Known gaps:

- The in-memory gather sessions and generation jobs live for six hours and are
  lost when the server restarts. Unsaved drafts and uncompleted jobs do not
  survive a restart.
- A retry after a malformed answer is limited to one automatic attempt for
  transport errors, 5xx and malformed JSON. Schema-invalid output fails with a
  readable error rather than being silently repaired.
- Deleting a timeline is permanent after confirmation; there is no trash.

`REQUIREMENTS.md` is the source of truth for what the app must do.

## Install and run

```sh
./install.sh
export STAIRLINE_OPENROUTER_API_KEY=...
stairline
```

`stairline` starts the local server at <http://127.0.0.1:47832> and opens the
page. It binds loopback only; there is no authentication, so it is not a LAN
service.

To try the app without a key or a network request:

```sh
stairline --demo
```

Demo mode uses a fixed, human-checked timeline and a fake model. Both the
settings and the timelines live in a temporary directory that is deleted when
the server stops, so it cannot touch real state.

Useful environment variables:

| Variable | Meaning |
| --- | --- |
| `STAIRLINE_OPENROUTER_API_KEY` | The preferred key variable. Read from the environment (or an ignored `.env`); never stored by the app. |
| `OPENROUTER_API_KEY` | Older name, still accepted as a fallback when the preferred variable is unset or empty. |
| `STAIRLINE_PORT` | Port, default `47832`. |
| `STAIRLINE_HOST` | Bind address, default `127.0.0.1`. |
| `STAIRLINE_NO_BROWSER=1` | Do not open a browser. |
| `STAIRLINE_CONFIG_DIR` | Settings directory override. |
| `STAIRLINE_STATE_DIR` | Timeline state directory override. |
| `STAIRLINE_DEMO=1` | The same demo mode the `--demo` flag sets. |

The first run creates `~/.config/stairline/settings.json` and the state
directory. It is seeded with a recommended gather model and create model; open
**Settings** to change them. Creation is still blocked until
`STAIRLINE_OPENROUTER_API_KEY` (or the fallback `OPENROUTER_API_KEY`) is present.

### Choosing models

The dated catalogue and the reasoning behind the recommendations are in
[`docs/OPENROUTER_MODELS.md`](./docs/OPENROUTER_MODELS.md). It lists every model
returned by OpenRouter's public API, with context, output ceiling, base prices,
the Artificial Analysis index and JSON support.

The recommended starting pair is:

- **Gather:** `anthropic/claude-haiku-5.5`, effort `low` or `medium`
- **Create:** `openai/gpt-6.2-sol`, effort `medium`

Use `google/gemini-4-hydrogen` for the best value on large timelines and
`google/gemini-4-neon` when the extra quality is worth it. The create model's
`max_tokens` default is 48,000, which leaves room for a fuller 300-event
timeline; raise it to 64,000 if review shows a cut-short answer. Measure one
real run before settling on a model; the metadata screen records what each call
cost.

## Creating a timeline

1. Choose **New timeline** and write a name and a short description.
2. The assistant reads the brief and suggests a clearer name, wording and
   timebounds. Answer its questions, or edit the details yourself.
3. Confirm with **Use these details** or **Skip questions**. Timebounds are
   fixed once confirmed.
4. The create model drafts the tracks and events. You can cancel while it runs.
5. Review the preview, the event table and the warnings. Change the name or
   description if needed, then **Save timeline**. Nothing is written before
   that.

After saving, timeline content is view-only; change the name or description from
the list. To revise the events, create a new timeline.

When one subject merges into another (a company acquires another) or splits away
from another (a demerger or spin-off), the create prompt asks for a dated
merge/split link between the two tracks. Links are drawn as directional
connectors, can be clicked for their description and reference, and are listed
in the List view.

For a timeline of people, the create prompt asks for one track per person with
birth and death as its lifespan; a living person ends at the current year. The
viewer draws that as the line for the person. It also asks the model not to
invent groups from first-publication dates or other derived metadata: the person
is the line, and groups are reserved for a genuine shared movement or region.
The review screen and the viewer summary warn when tracks have no lifespan dates,
so a missing birth-to-death line is visible before and after saving rather than
silently absent.

## Using the viewer

Open a timeline from the list to see its canvas.

- **Fit / Century / Decade / Year** set the visible window. **Go to year** accepts
  `1789`, `384 BCE`, `c. 1789`, `1780s` or `18th century`. The viewer uses the
  full window width; when the view is zoomed in, the horizontal scrollbar (or
  drag, trackpad or arrow keys) moves left and right. The view keeps a small
  margin beyond the confirmed bounds so labels at the first and last dates are
  not squashed against the edge.
- Drag horizontally, use a trackpad, or press the left/right arrow keys to pan.
  Up/down or the scrollbar moves between tracks. Ctrl/Cmd+wheel zooms around the
  pointer; `+`/`-` zoom around the selection or the centre.
- Search matches event titles, descriptions, track names, tags and dates. A
  matching track is listed as a track result, with its line highlighted; track
  results are listed before event results. Enter or **Next** cycles event
  results, Escape clears the search.
- The thin overview strip under the search box shows the whole range and the
  visible window; click or drag it to move. Undated events and events outside
  the confirmed timebounds are listed in trays below the canvas, never clamped
  onto the axis.
- Tracks are packed into rows: when one lifespan ends, another can begin in the
  same row. Each track's name sits immediately to the left of its own line, so
  the canvas has no permanent left-hand track list and uses the full width. A
  track with a start but no end runs to the timeline's end (an ongoing company
  or network); a theme with no lifespan is drawn as a dashed line between its
  first and last dated event, so no track becomes an invisible point.
- Click a track's name to open its details in a popover above the name. The row
  expands so every event on that track gets a label above or below the line,
  with an angled leader line back to the event; click the name again or press
  Escape to collapse.
- Merge and split links appear as directional connectors between tracks; click
  one for its date, description, source and the two tracks involved. The List
  view also has a **Merge / split relationships** table.
- Click an event to open a popover over the event with its date, certainty,
  description, reference link (or **No reference**) and importance.
- **List view** is the accessible, text-only table of events, with a reference
  column. It is the same data as the canvas, not a second source.

## Data and privacy

- Timelines live in `~/.local/state/stairline/timelines/<id>/` as `meta.json`,
  `content.json` and `llm.json`. They are ordinary files; back up that folder.
- Event references are stored as a label and URL. Only `http`/`https` links are
  rendered; the server never fetches them.
- Settings live in `~/.config/stairline/settings.json` and contain no key.
- The OpenRouter key is read only by the local server. It is never written to
  settings, returned by an API, logged, or put in a URL.
- The server serves only the front end and an explicit icon allowlist; it never
  mounts the repository. `icons/proposals/` is not served.
- All HTML is built from trusted markup plus `textContent`; no third-party
  script, font or analytics request is loaded.

## Tests

```sh
.venv/bin/pytest -q             # backend: 60 tests, no real API calls
node --test test/*.test.js      # pure frontend tests and source checks (27)
node tools/browser-check.mjs    # headless Chrome demo walkthrough (no key)
```

The backend tests isolate the config/state directories. The OpenRouter calls are
mocked with `httpx.MockTransport`; no test touches the paid API. The browser check
starts `stairline --demo` and Chrome, walks the list → create → review → save →
viewer → metadata path, and fails on a console error or an assertion.

To measure a real model before choosing one, run the same gather and create
code path with the key in the environment:

```sh
STAIRLINE_OPENROUTER_API_KEY=... .venv/bin/python tools/live-check.py \
  --gather-model vendor/model --create-model vendor/model --effort low
```

It prints wall time, tokens, cost, warnings and the event count, and writes
nothing to your normal state. Record the numbers before recommending a model.
The metadata screen records the model, prompt, raw output, timings, tokens and
cost of every call made through the app.

## Project layout

| Path | What it is |
| --- | --- |
| `REQUIREMENTS.md` | Scope, in priority order. |
| `docs/OPENROUTER_MODELS.md` | Dated snapshot of the OpenRouter catalogue and model recommendations. |
| `docs/openrouter-models.json` | Compact catalogue used by the Settings model picker. |
| `stairline` | Launcher: checks the venv, guards the port, opens the browser, sets up demo mode. |
| `install.sh` | Creates `.venv`, installs dependencies, links `~/bin/stairline`, seeds settings. |
| `server.py` | FastAPI app, routes, security headers, static serving, gather/job/save routes. |
| `config.py` | XDG paths, settings load/save, environment key, demo switch. |
| `model_catalogue.py` | Default model slugs and the cached catalogue loader used by Settings. |
| `models.py` | Pydantic models for settings, timeline storage, requests and the HTTP boundary. |
| `dates.py` | Historical dates: signed years, no year 0, precision/certainty, BCE/CE. |
| `storage.py` | Atomic timeline directories. |
| `jobs.py` | In-memory gather sessions and generation jobs with a TTL. |
| `llm.py` | OpenRouter client, reply parsing, normalisation, usage and cost records. |
| `prompts.py` | Gather/create system prompts and the shared prose style guide. |
| `demo.py` | The fixed demo timeline and fake model used by `--demo`. |
| `index.html`, `app.js`, `styles.css`, `js/` | The vanilla front end; no build step. |
| `js/screens/create.js` | Gather chat, editable draft, generation progress and review/save. |
| `js/date-model.js`, `js/timeline-model.js` | Pure historical-date and timeline helpers. |
| `js/viewer/` | Pure geometry, ticks, layout, search and table modules; `render.js` draws the canvas. |
| `tests/` | pytest. |
| `test/` | Node tests for pure frontend modules and source-level checks. |
| `tools/browser-check.mjs` | Headless Chrome walkthrough against demo mode. |
| `tools/live-check.py` | One real, paid run for measuring a model; never used by tests. |
| `icons/` | The Strata icon source, rasters and the retained proposal gallery. |
| `tools/make-icons.sh` | Regenerates the icon set from `icons/icon.svg`. |

## Icon

The icon is **The Strata**: layers of the past, read by a core line of dates.
`icons/icon.svg` is the only source; change it, run `./tools/make-icons.sh`, and
commit the SVG and every PNG together. The six directions explored while
choosing it are in [`icons/proposals/index.html`](./icons/proposals/index.html)
as design history, not as a second source.

## Licence

MIT — see [`LICENSE`](./LICENSE).

---

This file was written with an AI coding assistant.

Assisted-by: Claude Code (deepseek-flash, effort: high)
