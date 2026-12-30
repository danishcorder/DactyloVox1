import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
delete process.env.POSTGRES_PRISMA_URL; delete process.env.NEON_DATABASE_URL;
const budget = await import('../lib/budget.js');

beforeEach(() => { budget.reset(); budget.setBudgetQuery(null); });

test('memory fallback enforces cap; cap<=0 disables', async () => {
  assert.equal(await budget.allowGroqCall({ cap: 2 }), true);
  assert.equal(await budget.allowGroqCall({ cap: 2 }), true);
  assert.equal(await budget.allowGroqCall({ cap: 2 }), false);
  assert.equal(await budget.allowGroqCall({ cap: 0 }), false);
});

test('shared Postgres counter: schema once, atomic upsert count enforces cap', async () => {
  const calls = []; let n = 0;
  const fakeQuery = async (sql, params) => {
    calls.push(sql);
    if (/CREATE TABLE/.test(sql)) return { rows: [] };
    assert.match(sql, /ON CONFLICT.*DO UPDATE SET count = budget_counters\.count \+ 1/s);
    assert.equal(params[0], 'groq_day');
    return { rows: [{ count: String(++n) }] }; // pg returns BIGINT as string
  };
  assert.equal(await budget.allowGroqCall({ cap: 2, query: fakeQuery }), true);
  assert.equal(await budget.allowGroqCall({ cap: 2, query: fakeQuery }), true);
  assert.equal(await budget.allowGroqCall({ cap: 2, query: fakeQuery }), false);
  assert.equal(calls.filter((s) => /CREATE TABLE/.test(s)).length, 1);
});

test('DB error fails open to memory cap, never throws', async () => {
  const broken = async () => { throw new Error('db down'); };
  assert.equal(await budget.allowGroqCall({ cap: 1, query: broken }), true);
  assert.equal(await budget.allowGroqCall({ cap: 1, query: broken }), false);
});
