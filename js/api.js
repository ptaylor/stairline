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

export function getModels() {
  return request("/api/models");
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

export function createGatherSession(payload, signal) {
  return request("/api/gather/sessions", { method: "POST", body: payload, signal });
}

export function getGatherSession(id, signal) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}`, { signal });
}

export function startGatherSession(id, signal) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}/start`, {
    method: "POST",
    signal,
  });
}

export function patchGatherSession(id, patch) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: patch,
  });
}

export function sendGatherMessage(id, message, signal) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: { message },
    signal,
  });
}

export function cancelGatherSession(id) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
}

export function deleteGatherSession(id) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function confirmGatherSession(id, payload) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
    body: payload,
  });
}

export function generateFromSession(id) {
  return request(`/api/gather/sessions/${encodeURIComponent(id)}/generate`, {
    method: "POST",
  });
}

export function getJob(id, signal) {
  return request(`/api/jobs/${encodeURIComponent(id)}`, { signal });
}

export function cancelJob(id) {
  return request(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

export function deleteJob(id) {
  return request(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function saveTimeline(payload) {
  return request("/api/timelines", { method: "POST", body: payload });
}
