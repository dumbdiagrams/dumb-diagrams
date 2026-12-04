#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = join(root, "packages/editor/dist-hosted");
const html = await readFile(join(dist, "index.html"), "utf8");
const headers = await readFile(join(dist, "_headers"), "utf8");

assert.match(headers, /Content-Security-Policy:/);
assert.match(headers, /https:\/\/studio\.dumbdiagrams\.com\/\*/);
assert.match(headers, /connect-src https:\/\/studio\.dumbdiagrams\.com\/catalog-icons\//);
assert.match(headers, /https:\/\/:project\.pages\.dev\/\*/);
assert.match(headers, /connect-src https:\/\/:project\.pages\.dev\/catalog-icons\//);
assert.match(headers, /https:\/\/:version\.:project\.pages\.dev\/\*/);
assert.match(headers, /connect-src https:\/\/:version\.:project\.pages\.dev\/catalog-icons\//);
assert.doesNotMatch(headers, /\*\.pages\.dev\/catalog-icons/);
assert.match(headers, /frame-ancestors 'none'/);
assert.match(headers, /form-action 'none'/);
const connectDirective = headers.match(/connect-src\s+([^;\n]+)/)?.[1] ?? "";
assert.ok(connectDirective, "connect-src directive is present");
assert.doesNotMatch(connectDirective, /(?:^|\s)'self'(?:\s|$)/);
const metaCspMatch = html.match(
  /<meta\b[^>]*\bhttp-equiv=["']Content-Security-Policy["'][^>]*\bcontent=(?:"([^"]+)"|'([^']+)')/i,
);
const metaCsp = metaCspMatch?.[1] ?? metaCspMatch?.[2] ?? "";
assert.ok(metaCsp, "hosted Studio index.html includes a meta Content-Security-Policy");
assert.doesNotMatch(metaCsp, /\bws:\/\//i, "hosted Studio meta CSP must not allow dev WebSocket connections");
assert.doesNotMatch(html, /googletagmanager|google-analytics|cloudflareinsights|cf-beacon|partytown/i);
assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i);
assert.match(html, /<script[^>]+type=["']module["']/);
// Studio must never load or send analytics. Enforce it at the browser policy
// layer (no third-party script sources) and in every shipped file.
const scriptDirective = headers.match(/script-src\s+([^;\n]+)/)?.[1]?.trim() ?? "";
assert.equal(scriptDirective, "'self'", "script-src allows only same-origin scripts");
const forbiddenAnalytics =
  /googletagmanager\.com|google-analytics\.com|googletagservices\.com|doubleclick\.net|cloudflareinsights\.com|data-cf-beacon|cf-beacon|partytown|\bgtag\s*\(|\bdataLayer\b/;
const shipped = (await readdir(dist, { recursive: true })).filter((file) => /\.(m?js|css|html|json|txt)$/.test(file));
for (const file of shipped) {
  const text = await readFile(join(dist, file), "utf8");
  assert.doesNotMatch(text, forbiddenAnalytics, `analytics reference found in Studio output: ${file}`);
}
assert.ok((await stat(join(dist, "assets"))).isDirectory(), "bundled assets are present");
assert.ok((await stat(join(dist, "catalog-icons"))).isDirectory(), "catalog icons are present");

console.log(`Hosted Studio output verified: ${dist}`);
