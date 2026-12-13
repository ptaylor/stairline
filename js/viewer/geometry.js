/** Time-scale algebra. All positions are astronomical years; pure. */

import { formatAstroYear } from "../date-model.js";

export const MIN_SPAN = 0.5;
const TICK_STEPS = [
  1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000,
  2000, 2500, 5000, 10000, 25000, 50000,
];

export function fitView(bounds) {
  return { start: bounds[0], end: bounds[1] };
}

export function span(view) {
  return view.end - view.start;
}

export function clampView(view, bounds, minSpan = MIN_SPAN) {
  const total = bounds[1] - bounds[0];
  const floor = Math.min(Math.max(minSpan, 0.0001), total);
  let nextSpan = Math.max(floor, Math.min(total, view.end - view.start));
  const center = (view.start + view.end) / 2;
  let start = center - nextSpan / 2;
  let end = start + nextSpan;
  if (start < bounds[0]) {
    start = bounds[0];
    end = start + nextSpan;
  }
  if (end > bounds[1]) {
    end = bounds[1];
    start = end - nextSpan;
  }
  return { start, end };
}

export function pan(view, deltaYears, bounds) {
  return clampView({ start: view.start + deltaYears, end: view.end + deltaYears }, bounds);
}

export function panByPixels(view, dx, plotWidth, bounds) {
  return pan(view, (-dx / Math.max(1, plotWidth)) * span(view), bounds);
}

export function zoomAt(view, factor, anchorYear, bounds, minSpan = MIN_SPAN) {
  const oldSpan = span(view);
  const total = bounds[1] - bounds[0];
  const nextSpan = Math.max(Math.min(minSpan, total), Math.min(total, oldSpan / factor));
  const ratio = oldSpan > 0 ? (anchorYear - view.start) / oldSpan : 0.5;
  const start = anchorYear - ratio * nextSpan;
  return clampView({ start, end: start + nextSpan }, bounds, minSpan);
}

export function presetView(view, bounds, preset, anchorYear = null) {
  if (preset === "fit") return fitView(bounds);
  const size = preset === "year" ? 1 : preset === "decade" ? 10 : 100;
  const anchor = anchorYear ?? (view.start + view.end) / 2;
  return clampView(
    { start: anchor - size / 2, end: anchor + size / 2 },
    bounds,
    MIN_SPAN,
  );
}

export function xFor(year, view, plotWidth, gutter) {
  const width = Math.max(1, plotWidth);
  return gutter + ((year - view.start) / span(view)) * width;
}

export function yearAt(x, view, plotWidth, gutter) {
  const width = Math.max(1, plotWidth);
  return view.start + ((x - gutter) / width) * span(view);
}

export function tickStep(visibleSpan, plotWidth, minPixels = 70) {
  const step = TICK_STEPS.find((candidate) => (candidate / visibleSpan) * plotWidth >= minPixels);
  return step ?? TICK_STEPS[TICK_STEPS.length - 1];
}

export function ticksFor(view, width, gutter) {
  const plotWidth = Math.max(1, width - gutter);
  const visibleSpan = span(view);
  const step = tickStep(visibleSpan, plotWidth);
  const first = Math.ceil(view.start / step) * step;
  const withEra = view.start <= 0;
  const ticks = [];
  for (let year = first; year <= view.end; year += step) {
    const x = xFor(year, view, plotWidth, gutter);
    if (x < gutter - 1 || x > width + 1) continue;
    ticks.push({ year, x, label: formatAstroYear(year, withEra) });
  }
  return ticks;
}

export function visibleSpanLabel(view) {
  const withEra = view.start <= 0;
  const start = Math.floor(view.start);
  const end = Math.max(start, Math.ceil(view.end) - 1);
  return `${formatAstroYear(start, withEra)}–${formatAstroYear(end, withEra)}`;
}
