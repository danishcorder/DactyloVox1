import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, normalizeEmergency, emergencyFilled, emergencyLines, PARTNER_CARD } from '../public/appready.mjs';

test('settings: defaults, clamps, rejects junk', () => {
  assert.deepEqual(normalizeSettings(null), { textSize: 'm', highContrast: false, nightDim: false, ttsRate: 1, pressHold: false });
  const s = normalizeSettings({ textSize: 'l', highContrast: true, ttsRate: 9, pressHold: 'yes' });
  assert.equal(s.textSize, 'l'); assert.equal(s.highContrast, true); assert.equal(s.ttsRate, 1.5); assert.equal(s.pressHold, false);
  assert.equal(normalizeSettings({ ttsRate: 0.1 }).ttsRate, 0.6);
});
test('emergency card: sanitizes, phone charset, filled detection', () => {
  const e = normalizeEmergency({ name: '  Ali   Khan ', contactPhone: '+92 (300) 123-4567; DROP', notes: 'x'.repeat(500) });
  assert.equal(e.name, 'Ali Khan'); assert.ok(!e.contactPhone.includes(';')); assert.equal(e.notes.length, 200);
  assert.equal(emergencyFilled({}), false); assert.equal(emergencyFilled(e), true);
  assert.ok(emergencyLines(e).some(l => l.startsWith('Name:')));
  assert.ok(emergencyLines(e, 'ur').length > 0);
});
test('partner card: EN/UR parity, honest limits', () => {
  assert.equal(PARTNER_CARD.en.length, PARTNER_CARD.ur.length);
  assert.ok(PARTNER_CARD.en.join(' ').includes('does not replace'));
});
