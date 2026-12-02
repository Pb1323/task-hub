const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/lib');
const { tuitionSummary } = require('../src/renderer/tuition');

test('tuition inbox merges by name and never double-counts', () => {
  const t = { students: [] }; let i = 0; const id = () => 'i' + i++;
  const raw = JSON.stringify({ students: [{ name: 'Sam', sessions: [{ date: '2026-01-05' }, { date: '2026-01-09' }, { date: 'bad' }], payments: [{ date: '2026-01-10', amount: 40 }] }] });
  assert.ok(L.tuitionInbox(raw, t, id) > 0);
  assert.equal(L.tuitionInbox(raw, t, id), 0);
  assert.equal(t.students[0].sessions.length, 2);
  L.tuitionInbox(JSON.stringify({ students: [{ name: 'sam', rate: 30 }] }), t, id);
  assert.equal(t.students.length, 1); assert.equal(t.students[0].rate, 30); assert.equal(t.students[0].payments.length, 1);
  assert.equal(L.tuitionInbox('not json', t, id), 0);
});

test('tuition summary: blocks, paid, owed', () => {
  const s = { rate: 30, blockSize: 8, sessions: Array(9).fill({}), payments: [{ amount: 240 }] };
  assert.deepEqual(tuitionSummary(s), { lessons: 9, paid: 240, billed: 270, block: 2, inBlock: 1, owed: 30, covered: 8 });
  assert.equal(tuitionSummary({ ...s, rate: 0 }).owed, null);
  assert.equal(tuitionSummary({ ...s, sessions: Array(8).fill({}) }).inBlock, 8);
});

test('clean keeps tuition and bounds it', () => {
  const out = L.clean({ tuition: { students: [{ name: 'A', rate: -5, sessions: [{ date: '2026-01-01', note: 'x' }] }, { name: '' }] } }, {});
  assert.equal(out.tuition.students.length, 1); assert.equal(out.tuition.students[0].rate, 0); assert.equal(out.tuition.students[0].blockSize, 8);
});
