import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalizeState, setProfile, addPhrase, removePhrase,
  addLogEntry, ackLogEntry, computeStats, buildExport, hashPin, verifyPin, isValidPin }
  from '../public/institution.mjs';

test('profile + phrases: validation, dedupe, removal', () => {
  let s = setProfile(emptyState(), { name: ' Ward 4 ', type: 'access' });
  assert.equal(s.profile.name, 'Ward 4'); assert.equal(s.profile.type, 'access');
  s = setProfile(s, { name: 'Ward 4', type: 'bogus' });
  assert.equal(s.profile.type, 'access');
  s = addPhrase(addPhrase(s, 'Call my family'), 'Call my family');
  assert.deepEqual(s.phrases, ['Call my family']);
  assert.deepEqual(removePhrase(s, 'Call my family').phrases, []);
  assert.deepEqual(normalizeState({ profile: { pinHash: 'not-a-hash' } }).profile.pinHash, '');
});

test('PIN: only hash stored, verify works, format enforced', async () => {
  assert.ok(isValidPin('1234')); assert.ok(!isValidPin('12')); assert.ok(!isValidPin('abcd'));
  const h = await hashPin('1234');
  assert.match(h, /^[0-9a-f]{64}$/); assert.ok(!h.includes('1234'));
  assert.equal(await verifyPin('1234', h), true);
  assert.equal(await verifyPin('9999', h), false);
  assert.equal(await verifyPin('anything', ''), true); // no PIN set yet
});

test('log + ack + stats: ack once, median, unacked, today counts', () => {
  const now = new Date(2026, 11, 30, 12, 0, 0).getTime();
  let s = emptyState();
  s = addLogEntry(s, { kind: 'need', text: 'Water' }, now - 60000, 'a');
  s = addLogEntry(s, { kind: 'pain', text: 'Pain', painLevel: 7, bodyPart: 'chest' }, now - 30000, 'b');
  s = addLogEntry(s, { kind: 'sos' }, now - 10000, 'c');
  s = addLogEntry(s, { kind: 'need', text: '' }, now, 'empty'); // rejected: no text
  assert.equal(s.log.length, 3);
  s = ackLogEntry(s, 'a', now - 30000); // 30s ack
  s = ackLogEntry(s, 'a', now);         // second ack must not overwrite
  s = ackLogEntry(s, 'b', now);         // 30s ack
  const st = computeStats(s.log, now);
  assert.equal(st.needsToday, 2); assert.equal(st.sosToday, 1);
  assert.equal(st.unacked, 1); assert.equal(st.medianAckMs, 30000);
  const exp = buildExport({ ...s, profile: { name: 'W', type: 'care', pinHash: 'a'.repeat(64) } }, now);
  assert.ok(!JSON.stringify(exp).includes('a'.repeat(64)), 'export must not leak PIN hash');
  assert.equal(exp.log[0].ackMs, 30000);
});
