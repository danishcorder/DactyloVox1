// Unit tests for the voice-loss logic. Run:  node --test tests/js/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as V from '../../public/voice.mjs';
import { ICON_NAMES } from '../../public/icons.mjs';

const SRC = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/voice.mjs'), 'utf8');
const mem = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m }; };

test('the ten required one-tap buttons exist, Cold and Hot share a tile', () => {
  const labels = V.TILES.map(t => t.label.en);
  for (const need of ['Yes', 'No', 'Pain', 'Water', 'Nurse / Help', 'Toilet', 'Cold', 'Hot', 'Repeat', 'Wait', 'Family']) assert.ok(labels.includes(need), need);
  assert.equal(V.TILES.filter(t => t.group === 'temp').length, 2);
  assert.equal(V.TILES.length, 11); // 10 tiles; the temperature tile holds two buttons
});

test('every tile and phrase has English and Urdu text, a known icon, and is short enough', () => {
  const ids = new Set();
  for (const it of [...V.TILES, ...V.PHRASES]) {
    assert.ok(!ids.has(it.id), 'duplicate id ' + it.id); ids.add(it.id);
    assert.ok(it.say.en && it.say.ur, it.id + ' needs en + ur');
    assert.ok(it.say.en.length <= V.LIMITS.textLen && it.say.ur.length <= V.LIMITS.textLen, it.id);
    assert.ok(ICON_NAMES.includes(it.icon), it.id + ' icon ' + it.icon);
    if (it.label) assert.ok(it.label.en && it.label.ur);
  }
  for (const p of V.PHRASES) assert.ok(V.CATEGORIES.some(c => c.id === p.cat), p.id);
});

test('critical phrases are flagged: pain, nurse/help, toilet, medicine, doctor, breathing', () => {
  for (const id of ['pain', 'nurse', 'toilet', 'medicine', 'doctor', 'breathe']) assert.ok(V.CRITICAL_IDS.has(id), id);
  assert.ok(!V.CRITICAL_IDS.has('water'));
});

test('spoken text is verbatim and this module cannot reach a model or the network', () => {
  assert.equal(V.sayText(V.TILES.find(t => t.id === 'nurse'), 'en'), 'Please call the nurse. I need help.');
  assert.equal(V.sayText({ say: { en: 'Only English' } }, 'ur'), 'Only English'); // falls back, never blank
  for (const bad of ['fetch', 'XMLHttpRequest', 'WebSocket', '/api', 'polish', 'import(', 'navigator.sendBeacon']) assert.ok(!SRC.includes(bad), 'voice.mjs must not contain ' + bad);
  assert.ok(!/^\s*import\s/m.test(SRC), 'voice.mjs has no imports at all');
});

test('pain sentence: fixed templates, both languages, severity words, critical from 7', () => {
  const a = V.painSentence({ level: 7, part: 'chest' }, 'en');
  assert.equal(a.text, 'My pain is 7 out of 10 (severe). It hurts in my chest.');
  assert.deepEqual([a.severity, a.critical], ['severe', true]);
  assert.equal(V.painSentence({ level: 4 }, 'en').text, 'My pain is 4 out of 10 (moderate).');
  assert.equal(V.painSentence({ level: 0 }, 'en').text, 'I have no pain.');
  assert.equal(V.painSentence({ level: 2, part: 'other' }, 'en').text, 'My pain is 2 out of 10 (mild). It hurts in another place.');
  assert.equal(V.painSentence({ level: 10, part: 'left-leg' }, 'en').text, 'My pain is 10 out of 10 (severe). It hurts in my left leg.');
  assert.equal(V.painSentence({ level: 6, part: 'back' }, 'en').critical, false);
  const u = V.painSentence({ level: 8, part: 'chest' }, 'ur');
  assert.ok(u.text.includes('8') && u.text.includes('سینہ') && u.text.includes('شدید'));
  assert.equal(V.painSentence({ level: 0 }, 'ur').text, 'مجھے درد نہیں ہے۔');
  assert.equal(V.painSentence({ level: 3, part: 'back' }, 'fr').text.startsWith('My pain'), true); // unknown language falls back to English
});

test('pain input is validated', () => {
  for (const bad of [-1, 11, 3.5, '5', null, undefined, NaN]) assert.throws(() => V.painSentence({ level: bad }), RangeError, String(bad));
  assert.throws(() => V.painSentence({ level: 3, part: 'tail' }), RangeError);
  assert.throws(() => V.painSentence(), RangeError);
});

test('faces and severity boundaries', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(V.faceIndex), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
  assert.deepEqual([0, 1, 3, 4, 6, 7, 10].map(V.severity), ['none', 'mild', 'mild', 'moderate', 'moderate', 'severe', 'severe']);
  for (const part of V.BODY_PARTS) assert.ok(V.partLabel(part, 'en') && V.partLabel(part, 'ur'), part);
});

test('state: corrupt or hostile storage never throws and is sanitised', () => {
  assert.deepEqual(V.loadState(mem({ [V.STATE_KEY]: '{not json' })), V.emptyState());
  assert.deepEqual(V.loadState(mem()), V.emptyState());
  assert.deepEqual(V.loadState({ getItem() { throw new Error('blocked'); } }), V.emptyState());
  const s = V.loadState(mem({ [V.STATE_KEY]: JSON.stringify({ custom: [{ id: 'c1', say: { en: ' hi\u0007 there ' } }, { id: 5 }, { id: 'c2', say: {} }, null], favs: ['water', 7, 'x'.repeat(99)], hidden: 'nope', recents: Array(20).fill('yes') }) }));
  assert.deepEqual(s.custom.map(c => c.say.en), ['hi there']);
  assert.deepEqual(s.favs, ['water']); assert.deepEqual(s.hidden, []); assert.equal(s.recents.length, V.LIMITS.recents);
});

test('state: save round trip, and a full or blocked storage reports failure instead of throwing', () => {
  const m = mem(); let s = V.addCustom(V.emptyState(), '  My own phrase  ', 'en', 'needs', () => 'c1');
  assert.equal(V.saveState(m, s), true); assert.deepEqual(V.loadState(m), s);
  assert.equal(V.saveState({ setItem() { throw new Error('quota'); } }, s), false);
});

test('custom phrases: add, edit, validate, limit, delete; stored per language', () => {
  let s = V.emptyState();
  assert.throws(() => V.addCustom(s, '   ', 'en'), /empty/);
  s = V.addCustom(s, 'x'.repeat(500), 'ur', 'now', () => 'a');
  assert.equal(s.custom[0].say.ur.length, V.LIMITS.textLen);
  s = V.editCustom(s, 'a', 'Please close the window', 'en');
  assert.deepEqual(Object.keys(s.custom[0].say).sort(), ['en', 'ur']);
  assert.equal(V.sayText(s.custom[0], 'en'), 'Please close the window');
  let full = V.emptyState(); for (let i = 0; i < V.LIMITS.custom; i++) full = V.addCustom(full, 'p' + i, 'en', 'now', () => 'id' + i);
  assert.throws(() => V.addCustom(full, 'one more', 'en'), /too many/);
  s = V.toggleFav(s, 'a'); s = V.pushRecent(s, 'a');
  s = V.removeItem(s, 'a');
  assert.deepEqual([s.custom.length, s.favs.length, s.recents.length], [0, 0, 0]);
});

test('built-in phrases can be hidden and restored, the one-tap tiles can never be hidden', () => {
  let s = V.removeItem(V.emptyState(), 'food');
  assert.ok(!V.allItems(s).some(p => p.id === 'food'));
  assert.deepEqual(V.removeItem(s, 'pain'), s); assert.deepEqual(V.removeItem(s, 'nope'), s);
  assert.ok(V.allItems(V.restoreBuiltins(s)).some(p => p.id === 'food'));
  assert.ok(V.TILES.every(t => V.allItems(s).some(p => p.id === t.id)));
});

test('recents are newest first, de-duplicated and capped; favourites toggle', () => {
  let s = V.emptyState();
  for (const id of ['a', 'b', 'c', 'a']) s = V.pushRecent(s, id);
  assert.deepEqual(s.recents, ['a', 'c', 'b']);
  for (let i = 0; i < 20; i++) s = V.pushRecent(s, 'r' + i);
  assert.equal(s.recents.length, V.LIMITS.recents);
  s = V.toggleFav(s, 'water'); assert.deepEqual(s.favs, ['water']); s = V.toggleFav(s, 'water'); assert.deepEqual(s.favs, []);
});

test('staff side: which incoming messages are critical', () => {
  assert.deepEqual(V.staffInfo('pain', V.painSentence({ level: 7, part: 'chest' }, 'en').text), { critical: true, level: 7 });
  assert.deepEqual(V.staffInfo('pain', V.painSentence({ level: 10 }, 'ur').text), { critical: true, level: 10 });
  assert.deepEqual(V.staffInfo('pain', V.painSentence({ level: 6 }, 'en').text), { critical: false, level: 6 });
  assert.deepEqual(V.staffInfo('pain', V.painSentence({ level: 0 }, 'en').text), { critical: false, level: 0 });
  assert.equal(V.staffInfo('pain', 'no number here').level, null);
  for (const l of ['en', 'ur']) {
    assert.equal(V.staffInfo('board', V.TILES.find(t => t.id === 'nurse').say[l]).critical, true);
    assert.equal(V.staffInfo('board', V.TILES.find(t => t.id === 'toilet').say[l]).critical, true);
    assert.equal(V.staffInfo('board', V.TILES.find(t => t.id === 'water').say[l]).critical, false);
  }
  assert.equal(V.staffInfo('board', 'My own phrase').critical, false);   // custom phrases are never critical
  assert.equal(V.staffInfo('sentence', 'I am in pain.').critical, false); // typed text is not classified
});

test('pain summary rows: only pain reports, oldest first, level and critical parsed, acknowledged flag', () => {
  const e = [
    { id: 9, kind: 'pain', text: V.painSentence({ level: 8, part: 'back' }, 'en').text, created_at: '2026-12-21T10:05:00Z', acked: true },
    { id: 3, kind: 'board', text: 'I need water.' },
    { id: 5, kind: 'pain', text: V.painSentence({ level: 3 }, 'ur').text, created_at: '2026-12-21T10:00:00Z' },
    { client_id: 'x', kind: 'pain', text: V.painSentence({ level: 0 }, 'en').text },   // not yet synced: no id, no time
    null,
  ];
  const r = V.painRows(e);
  assert.deepEqual(r.map(x => x.level), [3, 8, 0]);
  assert.deepEqual(r.map(x => x.critical), [false, true, false]);
  assert.deepEqual(r.map(x => x.acked), [false, true, false]);
  assert.equal(r[0].at, Date.parse('2026-12-21T10:00:00Z')); assert.equal(r[2].at, null);
  assert.deepEqual(V.painRows([]), []);
});
