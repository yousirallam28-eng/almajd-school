import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { paginateList } from '../supabase/functions/majd-api/list_page.js';

const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

test('list returns everything with total and no truncation when it fits', () => {
  const r = paginateList(rows(5679), { limit: 10000 });
  assert.equal(r.records.length, 5679);
  assert.equal(r.total, 5679);
  assert.equal(r.truncated, false);
});

test('list over the limit says truncated and total, and the offset page returns the rest', () => {
  const first = paginateList(rows(12050), { limit: 10000 });
  assert.equal(first.records.length, 10000);
  assert.equal(first.total, 12050);
  assert.equal(first.truncated, true);
  const second = paginateList(rows(12050), { limit: 10000, offset: 10000 });
  assert.equal(second.records.length, 2050);
  assert.equal(second.truncated, false);
  assert.equal(second.records[0].id, '10000');
});

test('old clients (no offset, default limit) still get the same first records', () => {
  const r = paginateList(rows(3000), {});
  assert.equal(r.records.length, 2000);
  assert.equal(r.records[0].id, '0');
});

for (const file of ['legacy/js/inline-28.js', 'public/legacy/js/inline-28.js']) {
  test(`client readAll fetches every page (${file})`, async () => {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const m = src.match(/async function readAll\(name\) \{[\s\S]*?\n  \}\n/);
    assert.ok(m, 'readAll found');
    const all = rows(12050);
    const calls = [];
    const request = async (op, f) => { calls.push(f.offset || 0); return paginateList(all, f); };
    const readAll = vm.runInNewContext(`(${m[0].replace('async function readAll', 'async function')})`, { request });
    const out = await readAll('dailyRecords');
    assert.equal(out.length, 12050);
    assert.deepEqual(calls, [0, 10000]);
    // an older server that returns no total/truncated still works with one call
    const legacy = vm.runInNewContext(`(${m[0].replace('async function readAll', 'async function')})`, { request: async () => ({ records: rows(7) }) });
    assert.equal((await legacy('x')).length, 7);
  });
}
