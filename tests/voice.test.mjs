import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILES, PHRASES, painSentence, staffInfo, isCritical, findItem, emptyState } from '../public/voice.mjs';

test('every tile/phrase has verbatim English and Urdu text', () => {
  for (const item of [...TILES, ...PHRASES]) {
    assert.ok(item.say.en?.length > 1, item.id);
    assert.ok(item.say.ur?.length > 1, item.id);
  }
});

test('critical needs are flagged critical', () => {
  const s = emptyState();
  for (const id of ['pain', 'nurse', 'toilet']) assert.equal(isCritical(findItem(s, id)), true, id);
  assert.equal(isCritical(findItem(s, 'yes')), false);
});

test('painSentence is template-built, validated, critical from 7', () => {
  assert.equal(painSentence({ level: 0 }).text, 'I have no pain.');
  const p = painSentence({ level: 8, part: 'chest' });
  assert.match(p.text, /8 out of 10/); assert.match(p.text, /chest/); assert.equal(p.critical, true);
  assert.equal(painSentence({ level: 3 }).critical, false);
  assert.throws(() => painSentence({ level: 11 }), RangeError);
  assert.throws(() => painSentence({ level: 5, part: 'moon' }), RangeError);
});

test('staffInfo only escalates exact critical phrases / severe pain', () => {
  assert.equal(staffInfo('pain', painSentence({ level: 9 }).text).critical, true);
  assert.equal(staffInfo('pain', painSentence({ level: 2 }).text).critical, false);
  assert.equal(staffInfo('board', 'I am in pain.').critical, true);
  assert.equal(staffInfo('board', 'I am in pain, also hello').critical, false);
});
