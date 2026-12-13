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

**The timeline library and interactive viewer work; LLM creation is next.**

Working now:

- The timeline library: list, search, sort, edit the name/description, and
  delete with confirmation.
- An interactive canvas timeline: a horizontal axis, tracks and groups, point
  and span events, **Fit / Century / Decade / Year** presets, drag or trackpad
  panning, Ctrl/Cmd+wheel zoom, a **Go to year** field, search with highlighted
  matches, event details, reference links, and a **List view** table.
- Durable JSON storage under `~/.local/state/stairline`.
- A settings screen for the gather/create models, effort, temperature, token
  limits, timeouts, size limits, prompt overrides and theme.
- An LLM metadata screen showing each call's model, parameters, prompt, raw
  output, timings, tokens and cost.
- Light and dark themes, a responsive phone layout, and a strict local-only
  server.

Not yet wired:

- The requirements-gathering chat and OpenRouter client.
- Generation jobs, the review-before-save step and the save flow.
- A minimap/overview strip and dedicated undated/outside trays; those events are
  counted in the summary and listed in the table.
- `stairline --demo`.

The schema, event details and list already carry event references; the create
prompt will require one per event, and the review screen will warn when one is
missing.

`REQUIREMENTS.md` is the source of truth for what the app must do.

## Install and run

```sh
./install.sh
export OPENROUTER_API_KEY=...
stairline
```

`stairline` starts the local server at <http://127.0.0.1:47832> and opens the
page. It binds loopback only; there is no authentication, so it is not a LAN
service.

Useful environment variables:

| Variable | Meaning |
| --- | --- |
| `OPENROUTER_API_KEY` | The key. Read from the environment (or an ignored `.env`); never stored by the app. |
| `STAIRLINE_PORT` | Port, default `47832`. |
| `STAIRLINE_HOST` | Bind address, default `127.0.0.1`. |
| `STAIRLINE_NO_BROWSER=1` | Do not open a browser. |
| `STAIRLINE_CONFIG_DIR` | Settings directory override. |
| `STAIRLINE_STATE_DIR` | Timeline state directory override. |

The first run creates `~/.config/stairline/settings.json` and the state
directory. Open **Settings** to enter the OpenRouter model slugs and parameters;
there is deliberately no default model.

## Using the viewer

Open a timeline from the list to see its canvas.

- **Fit / Century / Decade / Year** set the visible window. **Go to year** accepts
  `1789`, `384 BCE`, `c. 1789`, `1780s` or `18th century`.
- Drag horizontally, use a trackpad, or press the left/right arrow keys to pan.
  Up/down or the scrollbar moves between tracks. Ctrl/Cmd+wheel zooms around the
  pointer; `+`/`-` zoom around the selection or the centre.
- Search matches event titles, descriptions, track names, tags and dates. Results
  are listed; Enter or **Next** cycles through them. Escape clears the search.
- Click an event for its date, certainty, description, reference link (or
  **No reference**) and importance. Click a group header in the canvas
  (BAROQUE, CLASSICAL, …) to collapse or expand that group.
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
.venv/bin/pytest -q        # backend: 37 tests, no real API calls
node --test test/*.test.js # pure frontend tests and source checks (22)
```

The backend tests isolate the config/state directories and mock nothing paid;
the OpenRouter client is not wired yet.

## Project layout

| Path | What it is |
| --- | --- |
| `REQUIREMENTS.md` | Scope, in priority order. |
| `stairline` | Launcher: checks the venv, guards the port, opens the browser. |
| `install.sh` | Creates `.venv`, installs dependencies, links `~/bin/stairline`, seeds settings. |
| `server.py` | FastAPI app, routes, security headers, static serving. |
| `config.py` | XDG paths, settings load/save, environment key. |
| `models.py` | Pydantic models for settings, timeline storage and requests. |
| `dates.py` | Historical dates: signed years, no year 0, precision/certainty, BCE/CE. |
| `storage.py` | Atomic timeline directories. |
| `index.html`, `app.js`, `styles.css`, `js/` | The vanilla front end; no build step. |
| `js/date-model.js`, `js/timeline-model.js` | Pure historical-date and timeline helpers. |
| `js/viewer/` | Pure geometry, ticks, layout, search and table modules; `render.js` draws the canvas. |
| `tests/` | pytest. |
| `test/` | Node tests for pure frontend modules and source-level checks. |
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
