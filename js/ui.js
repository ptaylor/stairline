/** Small DOM helpers. Everything untrusted is inserted as text, never HTML. */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = String(value);
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
    else if (key === "for") node.htmlFor = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in node) node[key] = value;
    else node.setAttribute(key, String(value));
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
}

let toastTimer = 0;

export function toast(message, kind = "info") {
  const node = document.getElementById("toast");
  if (!node) return;
  window.clearTimeout(toastTimer);
  node.textContent = message;
  node.className = `toast toast-${kind}`;
  node.hidden = false;
  toastTimer = window.setTimeout(() => {
    node.hidden = true;
  }, 3600);
}

export function confirmDialog({
  title,
  body,
  okLabel = "Delete",
  danger = true,
} = {}) {
  const dialog = document.getElementById("confirm-dialog");
  const titleNode = document.getElementById("confirm-title");
  const bodyNode = document.getElementById("confirm-body");
  const ok = document.getElementById("confirm-ok");
  if (!dialog || !titleNode || !bodyNode || !ok) return Promise.resolve(false);

  if (dialog.open) dialog.close("cancel");
  titleNode.textContent = title || "Confirm";
  bodyNode.textContent = body || "";
  ok.textContent = okLabel;
  ok.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
  dialog.returnValue = "cancel";
  dialog.showModal();

  return new Promise((resolve) => {
    const onClose = () => {
      dialog.removeEventListener("close", onClose);
      resolve(dialog.returnValue === "ok");
    };
    dialog.addEventListener("close", onClose);
  });
}

export function formatRelative(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return "just now";
  if (seconds < 90) return "1 min ago";
  if (seconds < 45 * 60) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 90 * 60) return "1 hr ago";
  if (seconds < 22 * 3600) return `${Math.round(seconds / 3600)} hr ago`;
  if (seconds < 36 * 3600) return "yesterday";
  if (seconds < 30 * 86400) return `${Math.round(seconds / 86400)} days ago`;
  return date.toLocaleDateString();
}

export function formatTimestamp(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function yearLabel(year, withEra) {
  if (year < 0) return `${Math.abs(year)} BCE`;
  return withEra ? `${year} CE` : String(year);
}

export function formatBounds(bounds) {
  if (!bounds) return "";
  const start = Number(bounds.start_year);
  const end = Number(bounds.end_year);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "";
  const withEra = start < 0 || end < 0;
  return `${yearLabel(start, withEra)}–${yearLabel(end, withEra)}`;
}

export function formatCounts(counts) {
  if (!counts) return "";
  const tracks = Number(counts.tracks) || 0;
  const events = Number(counts.events) || 0;
  return `${tracks} ${tracks === 1 ? "track" : "tracks"} · ${events} ${
    events === 1 ? "event" : "events"
  }`;
}

export function debounce(fn, wait = 150) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function errorMessage(error) {
  if (error && typeof error.message === "string" && error.message) return error.message;
  return "Something went wrong.";
}
