// Tuition view: lessons taught, money received and what is owed, per student. Loaded before app.js and uses its helpers (el, btn, S, save...) when called.
function tuitionSummary(s) {
  const lessons = s.sessions.length, paid = s.payments.reduce((a, p) => a + p.amount, 0), billed = lessons * s.rate;
  const block = lessons ? Math.floor((lessons - 1) / s.blockSize) + 1 : 1, inBlock = lessons ? lessons - (block - 1) * s.blockSize : 0;
  return { lessons, paid, billed, block, inBlock, owed: s.rate ? billed - paid : null, covered: s.rate ? Math.floor(paid / s.rate + 1e-9) : null };
}
function tuitionNavCount(t) { // lessons taught this month, across students
  const m = todayStr().slice(0, 7);
  return ((t && t.students) || []).reduce((a, s) => a + s.sessions.filter((x) => x.date.startsWith(m)).length, 0);
}
const gbp = (n) => '£' + (Math.round(n * 100) / 100).toLocaleString('en-GB');

function tuitionView(b) {
  const T = S.tuition, students = T.students;
  const day = (d) => parseYmd(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const commit = () => { save(); if (document.activeElement) document.activeElement.blur(); render(); };
  const input = (attrs, value) => { const i = el('input', { class: 'field', ...attrs }); if (value != null) i.value = value; return i; };
  const stat = (label, value, sub) => el('div', { style: 'flex:1;min-width:110px' }, el('div', { class: 'sub' }, label), el('div', { style: 'font:300 28px/34px system-ui;font-variant-numeric:tabular-nums' }, value), el('div', { class: 'sub' }, sub || ''));
  const sums = students.map(tuitionSummary);
  if (students.length > 1) b.append(el('div', { class: 'card' }, el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap' },
    stat('Lessons this month', String(tuitionNavCount(T))), stat('Received', gbp(sums.reduce((a, x) => a + x.paid, 0))), stat('Owed', gbp(sums.reduce((a, x) => a + Math.max(0, x.owed || 0), 0)), sums.some((x) => x.owed == null) ? 'some rates not set' : ''))));
  if (!students.length) b.append(el('div', { class: 'empty' }, 'No students yet. Add one below.'));

  students.forEach((s, i) => {
    const x = sums[i], key = 'tu' + s.id;
    const rate = input({ type: 'number', min: '0', step: '0.5', placeholder: 'not set', style: 'max-width:120px', 'aria-label': 'Rate per class for ' + s.name }, s.rate || '');
    rate.onchange = () => { s.rate = Math.min(1000, Math.max(0, +rate.value || 0)); commit(); };
    const size = input({ type: 'number', min: '1', max: '100', style: 'max-width:80px', 'aria-label': 'Lessons per block' }, s.blockSize);
    size.onchange = () => { s.blockSize = Math.min(100, Math.max(1, Math.round(+size.value) || 8)); commit(); };
    const sDate = input({ type: 'date', style: 'max-width:160px', 'aria-label': 'Lesson date' }, todayStr()), sNote = input({ placeholder: 'What you covered (optional)', maxlength: '140' });
    const pAmt = input({ type: 'number', min: '0', step: '0.5', placeholder: '£ received', style: 'max-width:120px', 'aria-label': 'Amount received' }), pDate = input({ type: 'date', style: 'max-width:160px', 'aria-label': 'Payment date' }, todayStr());
    const owed = x.owed == null ? '–' : x.owed >= 0 ? gbp(x.owed) : gbp(-x.owed);
    const owedSub = x.owed == null ? 'set a rate' : x.owed > 0 ? `${x.lessons - x.covered} lesson${x.lessons - x.covered === 1 ? '' : 's'} unpaid` : x.owed < 0 ? 'paid in advance' : 'all paid';
    const entry = (list, r, text) => el('div', { class: 'row' }, el('div', { class: 'pchip', style: 'min-width:150px;text-align:center' }, day(r.date)), el('div', { class: 't' }, text),
      el('div', { class: 'a' }, el('button', { title: 'Delete', onclick: () => { list.splice(list.indexOf(r), 1); commit(); } }, '✕')));
    const newest = (a) => [...a].sort((p, q) => q.date.localeCompare(p.date));
    const lessons = newest(s.sessions), shown = open.has(key) ? lessons : lessons.slice(0, 8);
    let armed = false;
    b.append(el('div', { class: 'card' },
      el('div', { style: 'display:flex;justify-content:space-between;gap:8px' }, el('h3', {}, s.name), el('span', { class: 'sub' }, [s.subject, s.days].filter(Boolean).join(' · '))),
      el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;margin:8px 0' }, stat('Lessons taught', String(x.lessons)), stat(`Block ${x.block}`, `${x.inBlock}/${s.blockSize}`, x.inBlock === s.blockSize ? 'block finished' : `${s.blockSize - x.inBlock} to go`),
        stat('Received', gbp(x.paid), s.payments.length ? '' : 'nothing logged'), stat(x.owed < 0 ? 'Credit' : 'Owed', owed, owedSub)),
      s.blockSize <= 24 ? el('div', { style: 'display:flex;gap:5px;margin-bottom:10px' }, Array.from({ length: s.blockSize }, (_v, k) => el('i', { style: `flex:1;height:7px;border-radius:4px;background:${k < x.inBlock ? 'var(--acc)' : 'var(--track)'}` }))) : '',
      el('div', { class: 'set' }, el('span', {}, 'Rate per class (£)'), rate), el('div', { class: 'set' }, el('span', {}, 'Lessons per block'), size),
      el('form', { class: 'add', style: 'margin-top:8px', onsubmit: (e) => { e.preventDefault(); if (!sDate.value) return; s.sessions.push({ id: uid(), date: sDate.value, note: sNote.value.trim() }); commit(); } }, sDate, sNote, el('button', { class: 'btn pri', type: 'submit' }, 'Log lesson')),
      el('form', { class: 'add', style: 'margin-top:8px', onsubmit: (e) => { e.preventDefault(); const a = +pAmt.value; if (!(a > 0) || !pDate.value) return; s.payments.push({ id: uid(), date: pDate.value, amount: Math.min(100000, a), note: '' }); commit(); } }, pAmt, pDate, el('button', { class: 'btn', type: 'submit' }, 'Log payment')),
      s.payments.length ? [el('div', { class: 'gh' }, 'Payments'), newest(s.payments).map((r) => entry(s.payments, r, gbp(r.amount) + (r.note ? ' · ' + r.note : '')))] : '',
      el('div', { class: 'gh' }, 'Lessons'),
      shown.map((r) => entry(s.sessions, r, `Lesson ${[...lessons].reverse().indexOf(r) + 1}` + (r.note ? ' · ' + r.note : ''))),
      el('div', { class: 'add', style: 'margin-top:8px' }, lessons.length > 8 ? btn(open.has(key) ? 'Show fewer' : `Show all ${lessons.length}`, () => { open.has(key) ? open.delete(key) : open.add(key); renderView(); }, 'sm') : '',
        el('button', { class: 'btn sm', onclick: (e) => { if (!armed) { armed = true; e.currentTarget.textContent = 'Click again to remove ' + s.name; return; } students.splice(students.indexOf(s), 1); commit(); } }, 'Remove student'))));
  });

  const nm = input({ placeholder: 'Student name', maxlength: '40' }), sub = input({ placeholder: 'Subject', maxlength: '60' }), dy = input({ placeholder: 'Days, e.g. Mon, Fri', maxlength: '60' });
  b.append(el('div', { class: 'gh' }, 'Add a student'), el('form', { class: 'add', onsubmit: (e) => { e.preventDefault(); if (!nm.value.trim()) return; students.push({ id: uid(), name: nm.value.trim(), subject: sub.value.trim(), days: dy.value.trim(), rate: 0, blockSize: 8, sessions: [], payments: [] }); commit(); } }, nm, sub, dy, el('button', { class: 'btn pri', type: 'submit' }, 'Add')));
  return students.length ? `${students.length} student${students.length === 1 ? '' : 's'}` : '';
}
if (typeof module !== 'undefined') module.exports = { tuitionSummary };
