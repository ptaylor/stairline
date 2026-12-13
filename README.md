<p align="center"><img src="icons/icon-512.png" alt="StairLíne icon" width="96" /></p>

# StairLíne — create and visualise any timeline

> *StairLíne* — Irish *staire* (history) + *líne* (line).

StairLíne is a web app for making timelines about anything: the wars of Europe,
twentieth-century writers, the classical composers, a family, a technology, a
single event and everything that led to it.

You describe the timeline you want in your own words. An LLM drafts the events
and periods, and StairLíne draws them as one clear line — dates that can be read
at a glance, detail that appears when you want it, and no assumption that the
first draft is the last word.

## Status

**Early scaffolding.** The name, purpose, conventions, licence and icon are in
place; the application itself is not built yet, and the detailed requirements
are still to come. This README will grow with the app. See
[`AGENTS.md`](./AGENTS.md) for the working conventions that are already fixed
and for the architecture that is still provisional.

## What it is for

A timeline is an argument about what happened, in what order, and what it meant.
StairLíne is built around three ideas:

- **The line is the interface.** Events sit on a single, legible time axis, so
  sequence and duration are visible before any label is read.
- **The model drafts; the person decides.** An LLM can gather a first set of
  events and periods quickly, but every date must be visible, correctable and
  markable as approximate or disputed. A guess is never shown as a fact.
- **The result should be beautiful and quiet.** Clear type, restrained colour,
  and detail that waits until it is wanted — on a phone as well as a large
  screen.

## Running it

There is nothing to install or run yet. Once the application lands, this section
will carry the exact command, and `AGENTS.md` will be updated in the same commit.

The icon can be regenerated from its vector source now:

```sh
./tools/make-icons.sh   # needs ImageMagick 7 (`magick`)
```

## Project layout

| Path | What it is |
| --- | --- |
| `icons/icon.svg` | The chosen Strata mark: layers of the past read by a core line of dates. Flat fills only; the single source of every icon size. |
| `icons/icon-*.png` | Rasterised app icons at 64, 192, 256 and 512 px. |
| `icons/apple-touch-icon.png` | 180 px, full-bleed for iOS. |
| `icons/favicon.ico` | 16, 32 and 48 px in one file. |
| `icons/proposals/` | The six directions explored while choosing the icon; The Strata is the chosen one. Kept as design history, not shipped with the app. |
| `tools/make-icons.sh` | Regenerates every PNG from `icons/icon.svg`. |
| `AGENTS.md` | How the repository is worked on: conventions, stack, attribution. |
| `LICENSE` | MIT. |

## Icon

The icon is **The Strata**: layers of the past, read by a core line of dates.
History is the ground; the line is the record that runs through it. It is the
app's only icon source, flat-filled so ImageMagick can rasterise it without
losing the joins or the markers.

It was chosen from six directions — a thread, an arch, strata, a scroll, a
column and a sundial — collected in
[`icons/proposals/index.html`](./icons/proposals/index.html), each shown at 64,
32 and 16 px. The staircase was retired because *stair* is history, not stairs.
The gallery is kept as design history; it is not part of the app.

Change `icons/icon.svg`, run `./tools/make-icons.sh`, and commit the SVG and
every PNG together.

## Licence

MIT — see [`LICENSE`](./LICENSE).

---

This file was written with an AI coding assistant.

Assisted-by: Claude Code (deepseek-flash, effort: high)
