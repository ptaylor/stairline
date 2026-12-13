/** The only fetch wrapper. Errors are normalised so screens can show a message. */

export class ApiError extends Error {
  constructor(message, { status = 0, code = "", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  let payload;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, { method, headers, body: payload, signal });
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new ApiError("The server could not be reached.");
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const message =
      (data && data.error && data.error.message) ||
      (data && data.detail) ||
      response.statusText ||
      "The request failed.";
    throw new ApiError(message, {
      status: response.status,
      code: (data && data.error && data.error.code) || "",
      details: (data && data.error && data.error.details) || null,
    });
  }
  return data;
}

export function getHealth() {
  return request("/api/health");
}

export function listTimelines({ sort = "updated", q = "" } = {}) {
  const params = new URLSearchParams({ sort });
  if (q) params.set("q", q);
  return request(`/api/timelines?${params.toString()}`);
}

export function getTimeline(id) {
  return request(`/api/timelines/${encodeURIComponent(id)}`);
}

export function patchTimeline(id, patch) {
  return request(`/api/timelines/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
  });
}

export function deleteTimeline(id) {
  return request(`/api/timelines/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function getTimelineMetadata(id) {
  return request(`/api/timelines/${encodeURIComponent(id)}/metadata`);
}

export function getSettings() {
  return request("/api/settings");
}

export function saveSettings(settings) {
  return request("/api/settings", { method: "PUT", body: settings });
}
