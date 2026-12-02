const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/lib');
const { tuitionSummary, upcomingLessons } = require('../src/renderer/tuition');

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
  const s = { rate: 30, blockSize: 8, sessions: [...Array(9).fill({}), { free: true }], payments: [{ amount: 240 }] };
  assert.deepEqual(tuitionSummary(s), { lessons: 9, paid: 240, billed: 270, block: 2, inBlock: 1, owed: 30, covered: 8 });
  assert.equal(tuitionSummary({ ...s, rate: 0 }).owed, null);
  assert.equal(tuitionSummary({ ...s, sessions: Array(8).fill({}) }).inBlock, 8);
});

test('clean keeps tuition and bounds it', () => {
  const out = L.clean({ tuition: { students: [{ name: 'A', rate: -5, sessions: [{ date: '2026-01-01', note: 'x' }] }, { name: '' }] } }, {});
  assert.equal(out.tuition.students.length, 1); assert.equal(out.tuition.students[0].rate, 0); assert.equal(out.tuition.students[0].blockSize, 8);
});

test('timetabled lessons count once their day has passed; skips, moves and deletions stick', () => {
  const s = { sessions: [], auto: { weekdays: [3, 4], through: '2026-12-20', skip: ['2026-12-24'], extra: ['2026-12-21'] } };
  const t = { students: [s] }; let i = 0; const id = () => 'a' + i++;
  assert.equal(L.tuitionAuto(t, '2026-12-25', id), 2);
  assert.deepEqual(s.sessions.map((x) => x.date), ['2026-12-21', '2026-12-23']);
  s.sessions.pop();
  assert.equal(L.tuitionAuto(t, '2026-12-25', id), 0);
  assert.deepEqual(upcomingLessons(s, '2026-12-25', 2), ['2026-12-30', '2026-12-31']);
  assert.deepEqual(L.clean({ tuition: { students: [{ name: 'B', ...s }] } }, {}).tuition.students[0].auto.weekdays, [3, 4]);
});
