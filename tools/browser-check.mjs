#!/usr/bin/env node
/**
 * Headless Chrome checks for StairLíne's demo mode.
 *
 *   node tools/browser-check.mjs
 *
 * Starts `stairline --demo` (no key, no network, a temporary state directory),
 * starts the installed Google Chrome with the DevTools protocol, drives the
 * list → create → review → save → viewer → metadata path, and writes screenshots
 * to the ignored artifacts/ directory. It fails on a console error, an uncaught
 * exception, a failed module load or an assertion.
 *
 * Development only. No npm dependencies: Node 22's global WebSocket and fetch
 * are enough. Written with Claude Code (deepseek-flash, effort: high).
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = join(root, "artifacts");
const appPort = Number(process.env.STAIRLINE_CHECK_PORT || 47900);
const cdpPort = Number(process.env.STAIRLINE_CDP_PORT || 9333);
const appUrl = `http://127.0.0.1:${appPort}`;
const cdpUrl = `http://127.0.0.1:${cdpPort}`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function chromePath() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

async function waitForHttp(url, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // Not up yet.
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class Page {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.problems = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        this.problems.push(
          `exception: ${details.exception?.description || details.text || "unknown"}`,
        );
      } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        const text = message.params.args
          .map((arg) => arg.value ?? arg.description ?? "")
          .join(" ");
        this.problems.push(`console: ${text}`);
      } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        this.problems.push(`log: ${message.params.entry.text}`);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolveCall, rejectCall) => {
      const id = ++this.nextId;
      this.pending.set(id, { resolve: resolveCall, reject: rejectCall });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text,
      );
    }
    return result.result.value;
  }

  async waitFor(expression, label, timeout = 15000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return;
      } catch {
        // A navigation can destroy the execution context; retry after it loads.
      }
      await sleep(120);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async clickText(text) {
    const clicked = await this.evaluate(`(() => {
      const button = [...document.querySelectorAll("button, a")].find(
        (node) => node.textContent.trim() === ${JSON.stringify(text)},
      );
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(clicked, true, `a control labelled ${JSON.stringify(text)} exists`);
  }

  async screenshot(name) {
    mkdirSync(artifacts, { recursive: true });
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(artifacts, `${name}.png`), Buffer.from(data, "base64"));
  }

  async viewport(width, height, mobile = false) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
  }

  async close() {
    try {
      this.socket.close();
    } catch {
      // Already closed.
    }
  }
}

async function main() {
  const chrome = chromePath();
  assert.ok(chrome, "Google Chrome or Chromium is installed (set CHROME_BIN to override)");
  const profile = mkdtempSync(join(tmpdir(), "stairline-chrome-"));
  let server = null;
  let browser = null;
  let page = null;
  try {
    server = spawn(join(root, "stairline"), ["--demo"], {
      cwd: root,
      env: {
        ...process.env,
        STAIRLINE_NO_BROWSER: "1",
        STAIRLINE_PORT: String(appPort),
      },
      stdio: "ignore",
      // A process group lets us stop uvicorn too; killing only the launcher
      // shell would defer its EXIT trap and leave the demo state behind.
      detached: process.platform !== "win32",
    });
    await waitForHttp(`${appUrl}/api/health`);

    browser = spawn(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${profile}`,
        `--remote-debugging-port=${cdpPort}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    await waitForHttp(`${cdpUrl}/json/version`);

    const target = await fetch(`${cdpUrl}/json/new?${encodeURIComponent(`${appUrl}/#/`)}`, {
      method: "PUT",
    }).then((response) => response.json());
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => {
      socket.addEventListener("open", done);
      socket.addEventListener("error", fail);
    });
    page = new Page(socket);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Log.enable");
    await page.viewport(1440, 900);

    await page.waitFor("document.querySelector('.timeline-list .timeline-row')", "the timeline list");
    const listText = await page.evaluate("document.querySelector('.timeline-list').textContent");
    assert.match(listText, /Classical Music Composers/);
    await page.screenshot("list-desktop");
    await page.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });
    await page.send("Page.navigate", { url: `${appUrl}/#/` });
    await page.waitFor("document.querySelector('.timeline-list .timeline-row')", "the light list");
    await page.screenshot("list-light");
    await page.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });
    await page.send("Page.navigate", { url: `${appUrl}/#/` });
    await page.waitFor("document.querySelector('.timeline-list .timeline-row')", "the dark list");

    await page.evaluate('location.hash = "#/new"');
    await page.waitFor("document.querySelector('.create-form')", "the create form");
    assert.equal(
      await page.evaluate("Boolean(document.querySelector('.setup-banner'))"),
      false,
      "demo mode is configured without a key",
    );
    await page.evaluate(`(() => {
      const name = document.querySelector(".create-form input[type=text]");
      const description = document.querySelector(".create-form textarea");
      name.value = "Browser Check Timeline";
      name.dispatchEvent(new Event("input", { bubbles: true }));
      description.value = "A timeline created by the headless browser check.";
      description.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector(".create-form button[type=submit]").click();
    })()`);
    await page.waitFor("document.querySelector('.chat-message.assistant')", "the assistant reply");
    assert.equal(
      await page.evaluate("document.querySelector('.draft-panel input[name=start]')?.value ?? document.querySelectorAll('.draft-panel input[type=number]')[0].value"),
      "1685",
    );
    await page.screenshot("create-desktop");
    await page.clickText("Use these details");
    await page.waitFor("document.querySelector('.review-screen')", "the review screen");
    const reviewText = await page.evaluate("document.querySelector('.review-screen').textContent");
    assert.match(reviewText, /Not saved yet/);
    assert.match(reviewText, /Every event has a reference/);
    assert.ok(
      (await page.evaluate("document.querySelectorAll('.viewer-table-grid tbody tr').length")) > 0,
      "the review table has rows",
    );
    assert.ok(
      (await page.evaluate("Boolean(document.querySelector('.review-preview canvas'))")),
      "the review includes the timeline preview",
    );
    await page.screenshot("review-desktop");
    await page.clickText("Save timeline");
    await page.waitFor("document.querySelector('.viewer-screen') && !document.querySelector('.review-screen')", "the saved timeline");
    try {
      await page.waitFor(
        "document.querySelector('.viewer-status')?.textContent.includes('visible event')",
        "the viewer status",
      );
    } catch (error) {
      console.error("viewer problems:", page.problems);
      throw error;
    }
    const savedHash = await page.evaluate("location.hash");
    assert.match(
      await page.evaluate("document.querySelector('.viewer-status').textContent"),
      /visible event/,
    );
    await page.screenshot("viewer-desktop");
    await page.evaluate(`(() => {
      const input = document.querySelector('.viewer-search');
      input.value = 'Bach';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await page.waitFor("document.querySelector('.viewer-result-track')", "a track search result");
    assert.equal(
      await page.evaluate("document.querySelector('.viewer-result-track .viewer-result-title').textContent"),
      "Johann Sebastian Bach",
      "search lists the matching track",
    );
    assert.match(
      await page.evaluate("document.querySelector('.viewer-status').textContent"),
      /track match/,
    );
    await page.screenshot("viewer-search-track");
    await page.evaluate(`(() => {
      const input = document.querySelector('.viewer-search');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(200);
    await page.evaluate(`(() => {
      const decade = [...document.querySelectorAll('.viewer-preset')].find(
        (button) => button.textContent === 'Decade',
      );
      decade.click();
    })()`);
    await sleep(200);
    assert.ok(
      (await page.evaluate(
        "document.querySelector('.viewer-hscroll').scrollWidth > document.querySelector('.viewer-hscroll').clientWidth",
      )),
      "zooming makes the horizontal scrollbar usable",
    );
    await page.evaluate(`(() => {
      const bar = document.querySelector('.viewer-hscroll');
      bar.scrollLeft = bar.scrollWidth - bar.clientWidth;
      bar.dispatchEvent(new Event('scroll'));
    })()`);
    await sleep(200);
    const scrollStatus = await page.evaluate(
      "document.querySelector('.viewer-status').textContent",
    );
    assert.match(scrollStatus, /18\d\d|179\d|180\d|181\d|182\d/, "scrolling moves the view");
    await page.screenshot("viewer-scrolled");
    await page.evaluate(`[...document.querySelectorAll('.viewer-preset')].find((b) => b.textContent === 'Fit').click()`);
    await sleep(120);
    const clickPoint = async (dx, dy) => {
      const point = await page.evaluate(`(() => {
        const stage = document.querySelector('.viewer-stage').getBoundingClientRect();
        return { x: stage.x + ${dx}, y: stage.y + ${dy} };
      })()`);
      await page.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
      });
      await page.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
      });
      await sleep(250);
    };
    await clickPoint(163, 90);
    assert.equal(
      await page.evaluate("document.querySelector('.viewer-popover h2')?.textContent"),
      "Born in Eisenach",
      "clicking an event opens a popover over it",
    );
    await page.screenshot("viewer-event-popover");
    await clickPoint(600, 154);
    assert.equal(
      await page.evaluate("document.querySelector('.viewer-popover h2')?.textContent"),
      "Wolfgang Amadeus Mozart",
      "clicking a track name opens a popover above it",
    );
    await page.screenshot("viewer-track-selected");
    await page.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });
    await sleep(250);
    await page.screenshot("viewer-light");
    await page.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });
    await sleep(150);

    await page.evaluate('location.hash = location.hash + "/metadata"');
    await page.waitFor("document.querySelector('.metadata-screen')", "the metadata screen");
    assert.ok(
      (await page.evaluate("document.querySelectorAll('.llm-call').length")) >= 2,
      "the gather and create calls are recorded",
    );
    assert.ok(
      (await page.evaluate("document.querySelectorAll('.llm-call .call-chevron').length")) >= 2,
      "each call has an explicit expansion chevron",
    );
    const totalsText = await page.evaluate(
      "document.querySelector('.llm-totals').textContent",
    );
    for (const label of ["All LLM calls", "elapsed", "tokens", "cost"]) {
      assert.match(
        totalsText,
        new RegExp(label),
        "the totals line shows elapsed time, tokens and cost",
      );
    }
    assert.ok(
      (await page.evaluate("document.querySelectorAll('.llm-call .call-usage').length")) >= 2,
      "each collapsed header shows tokens and cost",
    );
    assert.match(
      await page.evaluate("document.querySelector('.metadata-screen').textContent"),
      /demo/,
    );
    await page.screenshot("metadata-desktop");

    await page.evaluate('location.hash = "#/settings"');
    await page.waitFor("document.querySelector('.settings-form')", "the settings screen");
    assert.match(
      await page.evaluate("document.querySelector('.status-card').textContent"),
      /Demo mode/,
    );
    assert.equal(
      await page.evaluate('document.querySelector(\'input[name="gather.model"]\').value'),
      "anthropic/claude-haiku-5.5",
      "the gather default is the recommended model",
    );
    assert.equal(
      await page.evaluate('document.querySelector(\'input[name="create.model"]\').value'),
      "openai/gpt-6.2-sol",
      "the create default is the recommended model",
    );
    assert.ok(
      (await page.evaluate(
        "document.querySelector('.settings-group .model-select').options.length",
      )) > 400,
      "the model picker contains the full catalogue",
    );
    assert.equal(
      await page.evaluate(`(() => {
        const select = document.querySelector('.settings-group .model-select');
        select.value = "meta/muse-ember";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return document.querySelector('input[name="gather.model"]').value;
      })()`),
      "meta/muse-ember",
      "choosing a catalogue model updates the slug",
    );
    await page.screenshot("settings-desktop");

    await page.viewport(390, 844, true);
    await page.evaluate('location.hash = "#/"');
    await page.waitFor("document.querySelector('.timeline-list .timeline-row')", "the mobile list");
    await page.screenshot("list-mobile");
    assert.equal(
      await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
      0,
      "the list does not scroll sideways at phone width",
    );
    await page.evaluate(`location.hash = ${JSON.stringify(savedHash)}`);
    await page.waitFor("document.querySelector('.viewer-screen')", "the mobile viewer");
    await page.screenshot("viewer-mobile");
    assert.equal(
      await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
      0,
      "the viewer does not scroll sideways at phone width",
    );

    assert.deepEqual(page.problems, [], `browser problems:\n${page.problems.join("\n")}`);
    console.log(`browser check passed; screenshots in ${artifacts}`);
  } finally {
    await page?.close();
    browser?.kill("SIGTERM");
    if (server) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        server.kill("SIGTERM");
      }
    }
    await sleep(700);
    rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
