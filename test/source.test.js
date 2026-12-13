import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const relative = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(relative));
    else if (entry.name.endsWith(".js")) out.push(relative);
  }
  return out;
}

const jsFiles = ["app.js", ...walk("js")];
const frontend = jsFiles.map((path) => [path, readFileSync(join(root, path), "utf8")]);

test("frontend never assigns HTML or evals untrusted text", () => {
  for (const [path, source] of frontend) {
    assert.doesNotMatch(source, /\.innerHTML\b/, `${path} uses innerHTML`);
    assert.doesNotMatch(source, /\.outerHTML\b/, `${path} uses outerHTML`);
    assert.doesNotMatch(source, /insertAdjacentHTML/, `${path} uses insertAdjacentHTML`);
    assert.doesNotMatch(source, /document\.write\b/, `${path} uses document.write`);
    assert.doesNotMatch(source, /\beval\s*\(/, `${path} uses eval`);
  }
});

test("index.html has no inline scripts or inline event handlers", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((match) => match[0]);
  assert.ok(scripts.length >= 2);
  for (const tag of scripts) {
    assert.match(tag, /\bsrc=/, `script without src: ${tag}`);
  }
  assert.doesNotMatch(html, /\son(click|submit|input|change|load)=/i);
});

test("index.html and styles.css do not load third-party resources", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const css = readFileSync(join(root, "styles.css"), "utf8");
  assert.doesNotMatch(html, /\b(?:src|href)="https?:\/\//i);
  assert.doesNotMatch(css, /@import\b/i);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:\/\//i);
});

test("frontend source contains no key-shaped string", () => {
  for (const [path, source] of frontend) {
    assert.doesNotMatch(source, /sk-(?:or-)?[A-Za-z0-9_-]{16,}/, `${path} looks like a key`);
  }
});

test("server sends the expected security headers", () => {
  const source = readFileSync(join(root, "server.py"), "utf8");
  assert.match(source, /default-src 'none'/);
  assert.match(source, /script-src 'self'/);
  assert.match(source, /X-Content-Type-Options/);
  assert.match(source, /X-Frame-Options/);
  assert.match(source, /Referrer-Policy/);
});
