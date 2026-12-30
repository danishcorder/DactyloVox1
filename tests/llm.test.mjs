import { test } from 'node:test';
import assert from 'node:assert/strict';
// No GROQ_API_KEY in tests: every path must fall back without network.
delete process.env.GROQ_API_KEY;
const llm = await import('../lib/llm.js');

test('polishFallback builds a plain sentence (en + ur)', () => {
  assert.equal(llm.polishFallback(['i', 'water']), 'I water.');
  assert.equal(llm.polishFallback(['i', 'tired']), 'I am tired.');
  assert.match(llm.polishFallback(['water'], 'ur'), /پانی/);
  assert.equal(llm.polishFallback([]), '');
});

test('critical words bypass the model verbatim', async () => {
  const r = await llm.polish(['pain'], 'en', 'some context');
  assert.equal(r.engine, 'verbatim');
  assert.match(r.sentence, /pain/i);
});

test('suggest/assist fall back with user-facing text only', async () => {
  const s = await llm.suggest('Do you need water?', 'en');
  assert.equal(s.engine, 'rules'); assert.ok(s.replies.length >= 2);
  const a = await llm.assist('Which phrases first?');
  assert.equal(a.engine, 'rules');
  assert.doesNotMatch(a.reply, /GROQ_API_KEY|api[_ ]?key/i);
});
