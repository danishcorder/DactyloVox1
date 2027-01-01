// Guards for start-up speed (see docs/PERFORMANCE.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(`public/${f}`, "utf8");

test("every module loaded at boot is preloaded, and every preload exists", () => {
  const seen = new Set(), queue = ["app.js"];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of read(f).matchAll(/^\s*import\b[^'"]*['"]\.\/([^'"]+)['"]/gm)) queue.push(m[1]);
  }
  const preloads = [...read("index.html").matchAll(/rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]);
  for (const f of seen) assert.ok(preloads.includes(f), `add <link rel="modulepreload" href="/${f}">`);
  for (const f of preloads) assert.ok(fs.existsSync(`public/${f}`), `${f} is preloaded but missing`);
});

test("the starter signs never block the first screen", () => {
  assert.doesNotMatch(read("app.js"), /await[^;\n]*seed\.json/);
});

test("the server health check never blocks the first screen", () => {
  const app = read("app.js");
  assert.doesNotMatch(app, /await\s+fetchHealth\(/);
  assert.match(app, /Object\.assign\(h,\s*res\)/, "the late answer must fill the object room-ui already holds");
});
