import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Regression: room invite QR rendered invisibly because createSvgTag was
// called with an options object; the vendor API is positional (cellSize, margin).
// The vendor file is a browser script (var qrcode), so load it in a vm context.
const ctx = {};
vm.runInNewContext(readFileSync(new URL('../public/vendor/qrcode-generator-1.4.4.js', import.meta.url), 'utf8'), ctx);
const qrcode = ctx.qrcode;

test('QR SVG for a room invite URL has real dimensions', () => {
  const q = qrcode(0, 'M');
  q.addData('https://dactylovox-six.vercel.app/?room=ABC123');
  q.make();
  const svg = q.createSvgTag(6, 2);
  assert.match(svg, /<svg/);
  assert.doesNotMatch(svg, /NaN/);
  assert.match(svg, /width="\d+(\.\d+)?(px)?"/);
});
