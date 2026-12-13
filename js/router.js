/** Hash routing: #/ list, #/new create, #/t/<id> viewer, .../metadata, #/settings. */

export function parseHash(hash = window.location.hash) {
  const raw = String(hash || "#/").replace(/^#/, "") || "/";
  const parts = raw.split("/").filter(Boolean);
  if (parts.length === 0) return { name: "list" };
  if (parts[0] === "new") return { name: "create" };
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "t" && parts[1]) {
    const id = decodeURIComponent(parts[1]);
    if (parts[2] === "metadata") return { name: "metadata", id };
    return { name: "viewer", id };
  }
  return { name: "list" };
}

export function startRouter(onRoute) {
  const run = () => onRoute(parseHash());
  window.addEventListener("hashchange", run);
  run();
}

export function navigate(hash) {
  if (window.location.hash !== hash) window.location.hash = hash;
}

export function timelineHref(id) {
  return `#/t/${encodeURIComponent(id)}`;
}

export function metadataHref(id) {
  return `#/t/${encodeURIComponent(id)}/metadata`;
}
