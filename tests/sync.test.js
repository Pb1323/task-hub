const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/lib');

const T = '2026-11-29';
test('clean keeps sync fields and long phone ids', () => {
  const id = '3f2b9c1e-1234-4abc-9def-0123456789ab';
  const [t] = L.clean({ tasks: [{ id, text: 'x', done: true, when: 'today', day: T, time: '15:00', doneAt: 5, createdAt: 4, updatedAt: 6, junk: 1 }] }).tasks;
  assert.deepEqual(t, { id, text: 'x', done: true, when: 'today', day: T, time: '15:00', doneAt: 5, createdAt: 4, updatedAt: 6 });
});
test('syncStamp: unchanged keeps updatedAt, changed/new get stamped, deletions returned', () => {
  const prev = [{ id: 'a', text: 'A', done: false, when: 'week', updatedAt: 10, createdAt: 1 }, { id: 'b', text: 'B', done: false, when: 'today', updatedAt: 10 }, { id: 'c', text: 'C', done: false, when: 'today', updatedAt: 10 }];
  const next = [{ id: 'a', text: 'A', done: false, when: 'week' }, { id: 'b', text: 'B', done: true, when: 'today' }, { id: 'n', text: 'N', done: false, when: 'today' }];
  const gone = L.syncStamp(prev, next, 100, T);
  assert.deepEqual(gone, ['c']);
  assert.equal(next[0].updatedAt, 10); assert.equal(next[0].createdAt, 1);
  assert.equal(next[1].updatedAt, 100); assert.equal(next[1].doneAt, 100);
  assert.equal(next[2].updatedAt, 100); assert.equal(next[2].createdAt, 100);
});
test('syncStamp: moving a dated task to Today pulls its day in; moving it out drops a past day', () => {
  const prev = [{ id: 'a', text: 'A', when: 'later', day: '2026-12-20', updatedAt: 5 }, { id: 'b', text: 'B', when: 'today', day: T, updatedAt: 5 }];
  const next = [{ id: 'a', text: 'A', when: 'today', day: '2026-12-20' }, { id: 'b', text: 'B', when: 'week', day: T }];
  L.syncStamp(prev, next, 100, T);
  assert.equal(next[0].day, T); assert.equal(next[1].day, undefined);
});
test('syncApply: newest wins, tombstones delete, new phone tasks get a bucket from their day', () => {
  const tasks = [{ id: 'a', text: 'A', done: false, when: 'week', updatedAt: 50 }, { id: 'b', text: 'B', done: false, when: 'today', updatedAt: 50 }];
  const r = L.syncApply(tasks, [
    { id: 'a', text: 'old', updatedAt: 40 },
    { id: 'b', deleted: true, updatedAt: 60 },
    { id: 'p1', text: 'Revise bio', day: '2026-12-01', time: '15:00', when: '', updatedAt: 70 },
    { id: 'p2', text: 'Far', day: '2027-01-30', when: '', updatedAt: 71 },
    { id: 'p3', text: 'Now', day: '', when: '', updatedAt: 72 },
  ], T);
  assert.equal(r.changed, 4); assert.equal(r.top, 72);
  assert.equal(tasks.find((t) => t.id === 'a').text, 'A');
  assert.ok(!tasks.some((t) => t.id === 'b'));
  assert.equal(tasks.find((t) => t.id === 'p1').when, 'week');
  assert.equal(tasks.find((t) => t.id === 'p2').when, 'later');
  assert.equal(tasks.find((t) => t.id === 'p3').when, 'today');
});
test('syncWire round-trips through syncApply', () => {
  const t = { id: 'x', text: 'X', done: true, doneAt: 3, createdAt: 2, when: 'today', day: T, updatedAt: 9 };
  const list = []; L.syncApply(list, [L.syncWire(t)], T);
  assert.deepEqual(list[0], { id: 'x', text: 'X', done: true, when: 'today', day: T, doneAt: 3, createdAt: 2, updatedAt: 9 });
});

test('digestForPhone drops Discord sections, empty sections and bad dates, and trims fields', () => {
  const d = L.digestForPhone({ date: '2026-12-01', sections: [
    { title: 'AI models & tools', items: [{ title: 'A', text: 'x'.repeat(900), meta: 'm', url: 'https://x', idea: 'secret' }, { title: '' }] },
    { title: 'Discord: important', items: [{ title: 'private DM' }] },
    { title: 'Empty', items: [] },
  ] });
  assert.equal(d.sections.length, 1); assert.equal(d.sections[0].title, 'AI models & tools');
  assert.equal(d.sections[0].items.length, 1); assert.equal(d.sections[0].items[0].text.length, 600);
  assert.deepEqual(Object.keys(d.sections[0].items[0]), ['title', 'text', 'meta']);
  assert.equal(L.digestForPhone({ date: 'x', sections: [] }), null);
  assert.equal(L.digestForPhone({ date: '2026-12-01', sections: [{ title: 'Discord: sent audit', items: [{ title: 'q' }] }] }), null);
});
