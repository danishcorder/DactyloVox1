// Guards for two bugs: the CSP blocks inline scripts, and each page must be cached under its own path for offline use.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("no page has an inline script (script-src forbids it)", () => {
  for (const f of fs.readdirSync("public").filter((f) => f.endsWith(".html"))) {
    for (const m of fs.readFileSync(`public/${f}`, "utf8").matchAll(/<script\b([^>]*)>/g)) assert.match(m[1], /src=/, `${f} has an inline script`);
  }
});

test("service worker precaches the institution script and never stores another page as the app", () => {
  const sw = fs.readFileSync("public/sw.js", "utf8");
  assert.ok(sw.includes("'/institutions.js'"));
  assert.ok(!sw.includes("c.put('/', copy)"));
});
