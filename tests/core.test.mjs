import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feat, knn, rules, faceRules } from '../public/core.mjs';

const hand = (spread = 1) => Array.from({ length: 21 }, (_, i) => ({
  x: 0.5 + (i % 5 - 2) * 0.05 * spread, y: 0.8 - Math.floor(i / 5) * 0.12, z: 0,
}));

test('feat returns 63 wrist-centred numbers', () => {
  const f = feat(hand());
  assert.equal(f.length, 63);
  assert.ok(f.every(Number.isFinite));
  assert.deepEqual(f.slice(0, 3), [0, 0, 0]); // wrist at origin
});

test('knn recognises a taught sample and rejects far gestures', () => {
  const S = [{ l: 'Water', f: feat(hand()) }, { l: 'Water', f: feat(hand(1.05)) }];
  assert.equal(knn(feat(hand(1.02)), S)?.l, 'Water');
  const far = feat(hand().map((p, i) => ({ x: 0.5 + Math.sin(i * 2.4) * 0.4, y: 0.5 + Math.cos(i * 1.7) * 0.4, z: (i % 3) * 0.3 })));
  assert.equal(knn(far, S), null);
  assert.equal(knn(feat(hand()), []), null);
});

test('rules and faceRules return labels or null, never throw on empty input', () => {
  assert.ok(rules(hand()) === null || typeof rules(hand()).l === 'string');
  assert.equal(faceRules({}), null);
  assert.equal(faceRules({ mouthSmileLeft: 0.9, mouthSmileRight: 0.9 })?.l, 'Yes');
});
