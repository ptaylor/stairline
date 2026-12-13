/** Canvas drawing for the timeline. Only this module touches a 2D context. */

import { ticksFor } from "./geometry.js";

let probe = null;

function colorProbe() {
  if (!probe) {
    probe = document.createElement("span");
    probe.style.position = "absolute";
    probe.style.left = "-9999px";
    probe.style.top = "0";
    probe.style.visibility = "hidden";
    document.body.append(probe);
  }
  return probe;
}

export function resolveColors() {
  const node = colorProbe();
  const style = getComputedStyle(node);
  const read = (token, fallback) => {
    node.style.color = `var(${token})`;
    return getComputedStyle(node).color || fallback;
  };
  return {
    bg: read("--bg", "#f4efe6"),
    bgSoft: read("--bg-soft", "#ece3d3"),
    surface: read("--surface", "#fffdf8"),
    ink: read("--ink", "#101b26"),
    muted: read("--muted", "#5b6f83"),
    line: read("--line", "#d8c7a8"),
    lineStrong: read("--line-strong", "#b09a78"),
    accent: read("--accent", "#9a6608"),
    gold: read("--gold", "#e0a526"),
    danger: read("--danger", "#a3231b"),
  };
}

function roundedRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncate(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, low)}…`;
}

export function drawViewer(ctx, {
  width,
  height,
  layout,
  view,
  prepared,
  colors,
  selectedKey,
  hoverKey,
}) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);

  const gutter = layout.gutter;
  const plotWidth = layout.plotWidth;
  const axisHeight = layout.axisHeight;

  // Left gutter and its divider.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(0, 0, gutter, height);
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gutter + 0.5, 0);
  ctx.lineTo(gutter + 0.5, height);
  ctx.stroke();

  // Lane backgrounds, baselines and track names.
  for (const row of layout.rows) {
    if (row.type === "group") {
      ctx.fillStyle = colors.bgSoft;
      ctx.fillRect(gutter, row.screenY, width - gutter, row.height);
      ctx.fillStyle = colors.muted;
      ctx.font =
        "700 10px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const chevron = row.collapsed ? "▸" : "▾";
      ctx.fillText(
        `${chevron} ${row.group.name.toUpperCase()}`,
        12,
        row.screenY + row.height / 2,
        gutter - 20,
      );
      continue;
    }
    const track = row.track;
    const centerY = row.screenY + row.height / 2;
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gutter, centerY + 0.5);
    ctx.lineTo(width, centerY + 0.5);
    ctx.stroke();

    ctx.fillStyle = colors.ink;
    ctx.font =
      "12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      truncate(ctx, track.name, gutter - 24),
      12,
      centerY,
      gutter - 24,
    );
  }

  // Track lifespan bars.
  for (const mark of layout.marks) {
    if (mark.type !== "track-span") continue;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = mark.color;
    roundedRect(ctx, mark.x1, mark.y - 3, Math.max(2, mark.x2 - mark.x1), 6, 3);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = mark.color;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y + 0.5);
    ctx.lineTo(Math.max(mark.x1 + 2, mark.x2), mark.y + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // Density marks and individual events.
  for (const mark of layout.marks) {
    if (mark.type === "track-span") continue;
    if (mark.type === "density") {
      const barHeight = Math.min(15, 3 + mark.count * 1.4);
      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = mark.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(mark.x, mark.y - barHeight / 2);
      ctx.lineTo(mark.x, mark.y + barHeight / 2);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const selected = mark.selected;
    const hovered = mark.hovered;
    const search = mark.search;
    const event = mark.event;
    const certainty = event.start && event.start.certainty;

    if (mark.type === "span") {
      const spanWidth = Math.max(3, mark.x2 - mark.x1);
      ctx.fillStyle = mark.color;
      roundedRect(ctx, mark.x1, mark.y - 3.5, spanWidth, 7, 3.5);
      ctx.fill();
      if (certainty === "approximate") {
        ctx.save();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const radius = 3.2 + (Number(event.importance) || 3) * 0.75;
      ctx.beginPath();
      ctx.arc(mark.x, mark.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = mark.color;
      ctx.fill();
      if (certainty === "approximate") {
        ctx.save();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      if (certainty === "disputed") {
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(mark.x - radius + 1, mark.y - radius + 1);
        ctx.lineTo(mark.x + radius - 1, mark.y + radius - 1);
        ctx.stroke();
      }
    }

    if (selected || hovered || search) {
      ctx.save();
      ctx.strokeStyle = search && !selected ? colors.gold : colors.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const radius = mark.type === "span" ? 7 : 7.5 + (Number(event.importance) || 3) * 0.75;
      ctx.arc(mark.x, mark.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Labels.
  ctx.font =
    "12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const label of layout.labels) {
    const text = truncate(ctx, label.text, 220);
    ctx.strokeStyle = colors.bg;
    ctx.lineWidth = 3;
    ctx.strokeText(text, label.x, label.y);
    ctx.fillStyle = label.selected || label.search ? colors.accent : colors.ink;
    ctx.fillText(text, label.x, label.y);
  }

  // Axis and ticks stay fixed while lanes scroll.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(0, 0, width, axisHeight);
  ctx.strokeStyle = colors.lineStrong;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, axisHeight - 0.5);
  ctx.lineTo(width, axisHeight - 0.5);
  ctx.stroke();

  ctx.font =
    "11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const tick of ticksFor(view, width, gutter)) {
    ctx.strokeStyle = colors.lineStrong;
    ctx.beginPath();
    ctx.moveTo(tick.x + 0.5, axisHeight - 6);
    ctx.lineTo(tick.x + 0.5, axisHeight);
    ctx.stroke();
    const labelX = Math.max(gutter + 18, Math.min(width - 18, tick.x));
    ctx.fillStyle = colors.muted;
    ctx.fillText(tick.label, labelX, axisHeight - 12);
  }

  // Gutter title.
  ctx.fillStyle = colors.muted;
  ctx.textAlign = "left";
  ctx.font =
    "700 10px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillText("TIMELINE", 12, 15);
  if (!prepared.events.length) {
    ctx.textAlign = "center";
    ctx.font =
      "13px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillStyle = colors.muted;
    ctx.fillText("No events in this timeline", gutter + plotWidth / 2, height / 2);
  }
}
