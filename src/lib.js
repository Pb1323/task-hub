// Pure helpers (no Electron), so they can be unit-tested with `node --test`.
function today() { // local calendar date, so the habit rings reset at local midnight (not UTC)
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Only known keys, only sane shapes, bounded sizes: the renderer is ours but data on disk should stay clean.
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const num = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
// Tasks also carry the phone-sync fields (Daybook): day/time, doneAt, createdAt, updatedAt.
function cleanTask(t) {
  const o = { id: str(t.id, 64), text: str(t.text, 500), done: !!t.done, when: ['today', 'week', 'later'].includes(t.when) ? t.when : 'week', ...(t.source === 'claude' ? { source: 'claude', project: str(t.project, 40) } : {}) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(t.day))) o.day = t.day;
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t.time))) o.time = t.time;
  for (const k of ['doneAt', 'createdAt', 'updatedAt']) if (Number.isFinite(t[k]) && t[k] > 0 && t[k] < 1e13) o[k] = t[k];
  return o;
}
// ---------- tuition (students, lessons taught, money received). Local only: never sent to the phone relay. ----------
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d));
const rows = (a, n) => (Array.isArray(a) ? a : []).filter((x) => x && typeof x === 'object' && isDay(x.date)).slice(-n);
const days = (a) => [...new Set((Array.isArray(a) ? a : []).filter(isDay))].sort().slice(-200);
// auto = the weekly timetable: lessons are assumed to happen. weekdays 0=Sun..6=Sat; through = last date already counted; skip = cancelled/moved away; extra = moved to.
const cleanAuto = (a) => ({ weekdays: [...new Set((Array.isArray(a.weekdays) ? a.weekdays : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(), through: isDay(a.through) ? a.through : '', skip: days(a.skip), extra: days(a.extra) });
function cleanStudent(x) {
  return { id: str(x.id, 24), name: str(x.name, 40).trim(), subject: str(x.subject, 60), days: str(x.days, 60), rate: num(x.rate, 0, 1000, 0), blockSize: Math.round(num(x.blockSize, 1, 100, 8)), note: str(x.note, 140),
    ...(x.auto && typeof x.auto === 'object' ? { auto: cleanAuto(x.auto) } : {}),
    sessions: rows(x.sessions, 500).map((r) => ({ id: str(r.id, 24), date: r.date, note: str(r.note, 140), ...(r.free ? { free: true } : {}) })),
    payments: rows(x.payments, 200).map((r) => ({ id: str(r.id, 24), date: r.date, amount: num(r.amount, 0, 100000, 0), note: str(r.note, 140) })) };
}
const cleanTuition = (t) => ({ students: (Array.isArray(t && t.students) ? t.students : []).filter((x) => x && typeof x === 'object' && str(x.name, 40).trim()).slice(0, 40).map(cleanStudent) });
// Claude drops inbox/tuition.json: { students: [{ name, subject?, days?, rate?, blockSize?, sessions?: [{date, note}], payments?: [{date, amount, note}] }] }.
// Merged by student name; a lesson already logged on that date (or a payment with the same date and amount) is not added twice. Mutates; returns the number of changes.
function tuitionInbox(raw, tuition, mkId) {
  let data; try { data = JSON.parse(String(raw).replace(/^\uFEFF/, '')); } catch { return 0; }
  let n = 0;
  for (const x of cleanTuition(data).students) {
    const given = data.students.find((g) => g && str(g.name, 40).trim() === x.name) || {};
    let s = tuition.students.find((y) => norm(y.name) === norm(x.name));
    if (!s) { s = { ...x, id: mkId(), sessions: [], payments: [] }; tuition.students.push(s); n++; }
    for (const k of ['subject', 'days', 'rate', 'blockSize', 'note', 'auto']) if (given[k] != null && JSON.stringify(s[k]) !== JSON.stringify(x[k])) { s[k] = x[k]; n++; }
    for (const r of x.sessions) if (!s.sessions.some((o) => o.date === r.date)) { s.sessions.push({ ...r, id: mkId() }); n++; }
    for (const r of x.payments) if (!s.payments.some((o) => o.date === r.date && o.amount === r.amount)) { s.payments.push({ ...r, id: mkId() }); n++; }
  }
  return n;
}

// Count timetabled lessons whose day has passed. Each date is processed once, so a lesson the owner deletes stays deleted. Mutates; returns lessons added.
function tuitionAuto(tuition, todayKey, mkId) {
  let n = 0;
  for (const s of tuition.students) {
    const a = s.auto; if (!a || !a.through) continue;
    const last = addDaysKey(todayKey, -1);
    for (let d = addDaysKey(a.through, 1), i = 0; d <= last && i < 400; d = addDaysKey(d, 1), i++) {
      const [y, m, dd] = d.split('-').map(Number);
      const due = a.extra.includes(d) || (a.weekdays.includes(new Date(y, m - 1, dd).getDay()) && !a.skip.includes(d));
      if (due && !s.sessions.some((x) => x.date === d)) { s.sessions.push({ id: mkId(), date: d, note: '' }); n++; }
      a.through = d;
    }
  }
  return n;
}

function clean(s, currentSettings) {
  const out = {};
  if (s.tuition && typeof s.tuition === 'object') out.tuition = cleanTuition(s.tuition);
  if (Array.isArray(s.tasks)) out.tasks = s.tasks.filter((t) => t && typeof t === 'object').slice(0, 500).map(cleanTask);
  if (Array.isArray(s.links)) out.links = s.links.filter((l) => l && typeof l === 'object').slice(0, 24).map((l) => ({ name: str(l.name, 24), url: str(l.url, 300), color: str(l.color, 9), glyph: str(l.glyph, 4) }));
  if (s.focus && typeof s.focus === 'object') {
    const f = s.focus;
    out.focus = { goal: str(f.goal, 120), minutes: num(f.minutes, 1, 240, 25), taskId: f.taskId ? str(f.taskId, 24) : null,
      endsAt: f.endsAt == null ? null : num(f.endsAt, 0, 8.64e15, null), pausedLeft: f.pausedLeft == null ? null : num(f.pausedLeft, 0, 2.4e7, null) };
  }
  if (Array.isArray(s.session)) out.session = s.session.filter((t) => t && typeof t === 'object').slice(0, 100).map((t) => ({ id: str(t.id, 24), text: str(t.text, 140), done: !!t.done }));
  if (s.remind && typeof s.remind === 'object') { out.remind = {}; for (const k of ['water', 'walk', 'stretch', 'eyes']) { const r = s.remind[k] || {}; out.remind[k] = { last: num(r.last, 0, 8.64e15, 0), done: num(r.done, 0, 8.64e15, 0) }; } }
  if (s.timetable && typeof s.timetable === 'object') {
    const tt = s.timetable, items = (a) => (Array.isArray(a) ? a : []).filter((t) => t && typeof t === 'object' && str(t.text, 120).trim()).slice(0, 60).map((t) => ({ id: str(t.id, 24), text: str(t.text, 120).trim() }));
    out.timetable = { daily: items(tt.daily), days: {}, done: {} };
    for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) out.timetable.days[d] = items((tt.days || {})[d]);
    Object.keys(tt.done || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-30).forEach((k) => { out.timetable.done[k] = (Array.isArray(tt.done[k]) ? tt.done[k] : []).slice(0, 120).map((x) => str(x, 24)); });
  }
  if (s.plan && typeof s.plan === 'object') {
    out.plan = { start: /^\d{4}-\d{2}-\d{2}$/.test(String(s.plan.start)) ? String(s.plan.start) : '', done: {} };
    Object.keys(s.plan.done || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-70).forEach((k) => { out.plan.done[k] = (Array.isArray(s.plan.done[k]) ? s.plan.done[k] : []).slice(0, 12).map((x) => num(x, 0, 11, 0)); });
  }
  if (s.triageDone && typeof s.triageDone === 'object') { out.triageDone = {}; Object.entries(s.triageDone).slice(0, 500).forEach(([k, v]) => { out.triageDone[str(k, 80)] = !!v; }); }
  if (s.habits && typeof s.habits === 'object') {
    out.habits = { date: str(s.habits.date, 10), water: num(s.habits.water, 0, 999, 0), walk: num(s.habits.walk, 0, 999, 0), stretch: num(s.habits.stretch, 0, 999, 0), focus: num(s.habits.focus, 0, 999, 0) };
  }
  if (s.settings && typeof s.settings === 'object') {
    const t = s.settings, n = t.nudges || {}, g = t.goals || {};
    out.settings = { ...currentSettings, name: str(t.name, 24).trim() || currentSettings.name, pinned: !!t.pinned, nudgesOn: !!t.nudgesOn,
      nudges: { water: num(n.water, 5, 240, 20), walk: num(n.walk, 5, 240, 50), stretch: num(n.stretch, 5, 240, 15) },
      goals: { water: num(g.water, 1, 99, 8), walk: num(g.walk, 1, 99, 6), stretch: num(g.stretch, 1, 99, 4) },
      eyesOn: t.eyesOn !== false, digestAuto: t.digestAuto !== false, focusAlarm: t.focusAlarm !== false, eyesEvery: num(t.eyesEvery, 5, 120, 10), reviseOn: t.reviseOn !== false, reviseEvery: num(t.reviseEvery, 1, 60, 5), chromeProfile: str(t.chromeProfile, 40).replace(/[^A-Za-z0-9 _-]/g, ''), mode: ['tab', 'side', 'big'].includes(t.mode) ? t.mode : 'tab' };
  }
  return out;
}

const URL_OK = new Set(['https:', 'http:', 'mailto:']);
function safeUrl(url) {
  try { const u = new URL(url); return URL_OK.has(u.protocol) ? u.toString() : null; } catch { return null; }
}

// Fresh habit counters when the local date has changed. Returns the same object if it is still today.
function rollHabits(habits, now = today()) {
  return habits.date === now ? habits : { date: now, water: 0, walk: 0, stretch: 0, focus: 0 };
}

// Which reminder should fire now: the one that has been due longest, or null.
function pickDue(next, now) {
  const due = Object.keys(next).filter((k) => now >= next[k]).sort((a, b) => next[a] - next[b]);
  return due.length ? due[0] : null;
}

// ---------- markdown / feed parsing (pure, unit-tested). Everything returned is plain text. ----------
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + 'â€¦' : s);
function stripMd(s) {
  return String(s == null ? '' : s)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*`~]+/g, "")
    .replace(/ï¿½/g, 'â€“').replace(/\s+/g, ' ').trim();
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const SHORT_RE = /today|this week|deadline|needs you|now|urgent|daily/i;
function parseGoals(md) {
  const items = []; let section = 'Goals';
  String(md).split('\n').forEach((raw, line) => {
    const l = raw.replace(/\r$/, '');
    const h = /^#{2,4}\s+(.*)$/.exec(l);
    if (h) { section = stripMd(h[1]).replace(/\s*[â€”â€“(].*$/, '').trim() || section; return; }
    const m = /^\s*- \[( |x|X)\]\s+(.*)$/.exec(l);
    if (!m) return;
    const pm = /^\*\*(.+?)\*\*/.exec(m[2]);
    items.push({ line, done: m[1] !== ' ', raw: m[2], text: cut(stripMd(m[2]), 400), section, term: SHORT_RE.test(section) ? 'short' : 'long', project: pm ? stripMd(pm[1]).replace(/\s+[â€”â€“-].*$/, '') : '' });
  });
  return items;
}
// Flip one checkbox, but only if that line still holds the same text (the file may have been edited since it was read).
function toggleGoalLine(md, line, rawText, done) {
  const lines = String(md).split('\n');
  const l = lines[line];
  if (l == null) return null;
  const m = /^(\s*- \[)( |x|X)(\]\s+)(.*?)(\r?)$/.exec(l);
  if (!m || m[4] !== rawText) return null;
  lines[line] = m[1] + (done ? 'x' : ' ') + m[3] + m[4] + m[5];
  return lines.join('\n');
}

function parseStatusBoard(md) {
  const rows = []; let on = false;
  String(md).split('\n').forEach((l) => {
    if (/^##\s+Status board/i.test(l)) { on = true; return; }
    if (on && /^##\s/.test(l)) on = false;
    if (!on || !l.startsWith('|') || /^\|\s*-/.test(l) || /^\|\s*Project\s*\|/.test(l)) return;
    const c = l.replace(/^\||\|\s*$/g, '').split('|').map((x) => x.trim());
    if (c.length < 4) return;
    const name = stripMd(c[0]);
    if (!name) return;
    rows.push({ name, stage: cut(stripMd(c.slice(1, -2).join(' ')), 600), last: stripMd(c[c.length - 2]), next: cut(stripMd(c[c.length - 1]), 700) });
  });
  return rows;
}

function folderFor(name, folders) {
  const n = norm(name.replace(/^â†³\s*/, ''));
  if (n.length < 3) return null;
  return folders.find((f) => norm(f) === n) || folders.find((f) => norm(f).startsWith(n) || n.startsWith(norm(f))) || folders.find((f) => norm(f).length > 5 && (norm(f).includes(n) || n.includes(norm(f)))) || null;
}

function extractDoc(text) {
  const lines = String(text).split('\n').map((l) => l.replace(/\r$/, ''));
  let title = '', summary = '';
  const todos = [];
  let inTodo = false;
  for (const l of lines) {
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) {
      if (!title && h[1] === '#') title = stripMd(h[2]);
      inTodo = /next|to-?do|open|remaining|left|still/i.test(h[2]);
      continue;
    }
    const b = /^\s*(?:[-*]|\d+\.)\s+(?:\[( |x|X)\]\s+)?(.*)$/.exec(l);
    if (b) {
      const done = b[1] && b[1] !== ' ';
      if (!done && todos.length < 8 && (b[1] === ' ' || inTodo)) { const t = cut(stripMd(b[2]), 160); if (t && !todos.includes(t)) todos.push(t); }
      continue;
    }
    if (!summary && l.trim() && !l.startsWith('|') && !l.startsWith('>') && !l.startsWith('```') && title) summary = cut(stripMd(l), 420);
  }
  return { title, summary, todos };
}

function decodeXml(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); // feeds often escape their HTML, so strip tags again after decoding
}
function parseRss(xml, max = 8) {
  const out = [];
  const blocks = String(xml).match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/g) || [];
  for (const b of blocks) {
    const tag = (t) => { const m = new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>', 'i').exec(b); return m ? decodeXml(m[1]) : ''; };
    const href = /<link[^>]*href="([^"]+)"/i.exec(b);
    const url = safeUrl(tag('link') || (href ? href[1] : ''));
    const title = cut(tag('title'), 200);
    if (!title || !url) continue;
    out.push({ title, text: cut(tag('description') || tag('summary'), 320), url });
    if (out.length >= max) break;
  }
  return out;
}

// Tasks Claude drops into %APPDATA%	ask-hub\inbox\claude-tasks.json: [{ "text": "...", "project": "..." }].
// Returns the tasks to add (new ids, source 'claude'), skipping blanks and anything already open in the list.
function claudeInbox(raw, existing, mkId) {
  let arr; try { arr = JSON.parse(String(raw).replace(/^ï»¿/, '')); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const seen = new Set((existing || []).filter((t) => !t.done).map((t) => norm(t.text)));
  const out = [];
  for (const x of arr.slice(0, 50)) {
    const text = str(x && typeof x === 'object' ? x.text : x, 140).trim();
    if (!text || seen.has(norm(text))) continue;
    seen.add(norm(text));
    out.push({ id: mkId(), text, done: false, when: 'today', source: 'claude', project: str(x && x.project, 40).trim() });
  }
  return out;
}

// ---------- phone sync (Daybook, through the owner's relay; see phone-companion/sync-worker) ----------
const SAME = ['text', 'done', 'when', 'day', 'time', 'source', 'project'];
const addDaysKey = (k, n) => { const [y, m, d] = k.split('-').map(Number), x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
// Bucket for a task that arrives from the phone without one: due by today -> today, within a week -> week, else later.
function whenFor(day, todayKey) { return !day || day <= todayKey ? 'today' : day <= addDaysKey(todayKey, 6) ? 'week' : 'later'; }
// After the renderer saved: new/changed tasks get a fresh updatedAt (+doneAt/createdAt, day kept in step with a moved bucket);
// unchanged ones keep theirs. Returns the ids that disappeared (deleted here) so they can be sent as tombstones.
function syncStamp(prev, next, now, todayKey) {
  const old = new Map((prev || []).map((t) => [t.id, t])), seen = new Set();
  for (const t of next) {
    seen.add(t.id);
    const o = old.get(t.id);
    if (o && o.updatedAt && SAME.every((k) => (o[k] || '') === (t[k] || ''))) { for (const k of ['updatedAt', 'doneAt', 'createdAt']) { if (o[k]) t[k] = o[k]; else delete t[k]; } continue; }
    t.doneAt = t.done ? (o && o.done && o.doneAt) || now : 0;
    t.createdAt = (o && o.createdAt) || t.createdAt || now;
    if (o && o.when !== t.when) { if (t.when === 'today' && t.day && t.day > todayKey) t.day = todayKey; if (t.when !== 'today' && t.day && t.day <= todayKey) delete t.day; }
    t.updatedAt = Math.max(now, ((o && o.updatedAt) || 0) + 1);
  }
  return [...old.keys()].filter((id) => !seen.has(id));
}
function syncWire(t) {
  return { id: t.id, text: t.text, done: !!t.done, doneAt: t.doneAt || 0, createdAt: t.createdAt || 0, day: t.day || '', time: t.time || '', when: t.when || 'week', project: t.project || '', source: t.source || '', updatedAt: t.updatedAt };
}
// Merge records from the relay into the task list (newest updatedAt wins; deletions remove). Mutates; returns counts.
function syncApply(tasks, incoming, todayKey) {
  let changed = 0, top = 0;
  for (const r of Array.isArray(incoming) ? incoming : []) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !Number.isFinite(r.updatedAt)) continue;
    top = Math.max(top, r.updatedAt);
    const i = tasks.findIndex((t) => t.id === r.id), cur = tasks[i];
    if (cur && r.updatedAt <= (cur.updatedAt || 0)) continue;
    if (r.deleted) { if (cur) { tasks.splice(i, 1); changed++; } continue; }
    if (typeof r.text !== 'string' || !r.text.trim()) continue;
    const t = cleanTask({ ...r, when: r.when || whenFor(r.day, todayKey) });
    if (cur) tasks[i] = t; else tasks.unshift(t);
    changed++;
  }
  return { changed, top };
}

// The digest as the phone gets it: trimmed, and WITHOUT the Discord sections (they summarise private DMs and stay on this PC).
function digestForPhone(d) {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.date)) || !Array.isArray(d.sections)) return null;
  const sections = d.sections.filter((x) => x && !/^discord/i.test(String(x.title || ''))).slice(0, 14).map((x) => ({
    title: str(x.title, 80),
    items: (Array.isArray(x.items) ? x.items : []).slice(0, 10).map((i) => ({ title: str(i && i.title, 140), text: str(i && i.text, 600), meta: str(i && i.meta, 160) })).filter((i) => i.title),
  })).filter((x) => x.title && x.items.length);
  return sections.length ? { date: d.date, sections } : null;
}

module.exports = { tuitionAuto, tuitionInbox, digestForPhone, syncStamp, syncWire, syncApply, whenFor, claudeInbox, today, clean, safeUrl, rollHabits, pickDue, stripMd, norm, parseGoals, toggleGoalLine, parseStatusBoard, folderFor, extractDoc, parseRss, cut };
