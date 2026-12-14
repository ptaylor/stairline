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
    trackGold: read("--track-gold", "#a87d2b"),
    trackTerracotta: read("--track-terracotta", "#a85f4d"),
    trackBlue: read("--track-blue", "#5e7f9e"),
    trackSage: read("--track-sage", "#7d9f93"),
    trackInk: read("--track-ink", "#3e5163"),
    danger: read("--danger", "#a3231b"),
  };
}

const TRACK_TOKENS = {
  gold: "trackGold",
  terracotta: "trackTerracotta",
  blue: "trackBlue",
  sage: "trackSage",
  ink: "trackInk",
};

function trackColor(colors, name) {
  return colors[TRACK_TOKENS[name] || "trackGold"];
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
  const axisHeight = layout.axisHeight;

  // The selected track gets a faint band and an expanded row.
  for (const row of layout.rows) {
    if (!row.selected) continue;
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = colors.accent;
    const x1 = Number.isFinite(row.x1) ? row.x1 : 0;
    const x2 = Number.isFinite(row.x2) ? row.x2 : width;
    ctx.fillRect(x1, row.screenY, Math.max(2, x2 - x1), row.height);
    ctx.restore();
  }

  // Track lifespan bars.
  for (const mark of layout.marks) {
    if (mark.type !== "track-span") continue;
    const color = trackColor(colors, mark.color);
    ctx.save();
    ctx.globalAlpha = mark.inferred ? 0.12 : 0.24;
    ctx.fillStyle = color;
    roundedRect(ctx, mark.x1, mark.y - 4, Math.max(2, mark.x2 - mark.x1), 8, 4);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = mark.inferred ? 0.75 : 0.9;
    ctx.lineWidth = mark.selected ? 5 : mark.search ? 4 : 3;
    if (mark.inferred) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y + 0.5);
    ctx.lineTo(Math.max(mark.x1 + 2, mark.x2), mark.y + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // Merge and split connectors between tracks.
  for (const mark of layout.marks) {
    if (mark.type !== "link") continue;
    const color = trackColor(colors, mark.color);
    const angle = Math.atan2(mark.toY - mark.fromY, mark.toX - mark.fromX);
    const size = 6;
    ctx.save();
    ctx.strokeStyle = mark.selected ? colors.accent : color;
    ctx.fillStyle = mark.selected ? colors.accent : color;
    ctx.globalAlpha = mark.selected ? 1 : 0.75;
    ctx.lineWidth = mark.selected ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(mark.fromX, mark.fromY);
    ctx.lineTo(mark.toX, mark.toY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mark.toX, mark.toY);
    ctx.lineTo(
      mark.toX - size * Math.cos(angle - 0.45),
      mark.toY - size * Math.sin(angle - 0.45),
    );
    ctx.lineTo(
      mark.toX - size * Math.cos(angle + 0.45),
      mark.toY - size * Math.sin(angle + 0.45),
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Density marks and individual events.
  for (const mark of layout.marks) {
    if (mark.type === "track-span" || mark.type === "link") continue;
    if (mark.type === "density") {
      const barHeight = Math.min(17, 3 + mark.count * 1.4);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = trackColor(colors, mark.color);
      ctx.lineWidth = 4;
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
    const color = trackColor(colors, mark.color);

    if (mark.type === "span") {
      const spanWidth = Math.max(3, mark.x2 - mark.x1);
      ctx.fillStyle = color;
      roundedRect(ctx, mark.x1, mark.y - 4, spanWidth, 8, 4);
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
      const radius = 3.8 + (Number(event.importance) || 3) * 0.8;
      ctx.beginPath();
      ctx.arc(mark.x, mark.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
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

  // Angled leader lines from a selected track's events to their labels.
  for (const label of layout.labels) {
    if (!label.leader) continue;
    const side = label.y < label.markY ? -1 : 1;
    ctx.save();
    ctx.strokeStyle = trackColor(colors, label.color);
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(label.markX, label.markY + side * 4);
    ctx.lineTo(label.markX, label.markY + side * 9);
    ctx.lineTo(label.x, side < 0 ? label.y + 4 : label.y - 10);
    ctx.stroke();
    ctx.restore();
  }

  // Track names sit at the start of their own line.
  ctx.font =
    "600 11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const label of layout.trackLabels) {
    ctx.font = label.selected || label.search
      ? "700 11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
      : "600 11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    const text = truncate(ctx, label.text, Math.max(20, label.width - 4));
    const measured = ctx.measureText(text).width;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = colors.bg;
    ctx.fillRect(label.x - 2, label.y - 7, measured + 4, 14);
    ctx.restore();
    ctx.fillStyle = label.selected || label.search ? colors.accent : colors.ink;
    ctx.fillText(text, label.x, label.y);
  }

  // Link labels.
  ctx.font =
    "600 11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const label of layout.linkLabels) {
    const text = truncate(ctx, label.text, 180);
    const measured = ctx.measureText(text).width;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = colors.surface;
    roundedRect(ctx, label.x - 3, label.y - 8, measured + 6, 16, 4);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = label.selected ? colors.accent : colors.muted;
    ctx.fillText(text, label.x, label.y);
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

  if (!prepared.events.length) {
    ctx.textAlign = "center";
    ctx.font =
      "13px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillStyle = colors.muted;
    ctx.fillText("No events in this timeline", width / 2, height / 2);
  }
}
