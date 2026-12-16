/* =============================================================================
   Shukrullo's personal zettelkasten
   Vanilla JS single-page app. No build step. Sections in this file:
     1. utilities            5. work: overview / 1-1s
     2. storage + sync       6. reports (CSV engines)
     3. login + boot         7. university
     4. shell + router       8. notes vault, finances, calendar, settings
   ========================================================================== */
'use strict';

/* ----------------------------------------------------------------- 1. utils */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (v) =>
  String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const attr = (v) => esc(v);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : null; };

const DAY = 86400000;
const todayISO = () => toISO(new Date());
/** local timestamp — toISOString() is UTC and would file late-evening edits under yesterday */
const nowStamp = () => {
  const d = new Date();
  return `${toISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
function toISO(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
function fromISO(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) { const d = new Date(s); return isNaN(d) ? null : d; }
  return new Date(+m[1], +m[2] - 1, +m[3]);
}
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const daysUntil = (iso) => { const d = fromISO(iso); return d == null ? null : daysBetween(new Date(), d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function fmtDate(iso, opts) {
  const d = fromISO(iso);
  if (!d) return '';
  return d.toLocaleDateString(undefined, opts || { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDay(iso) {
  const d = fromISO(iso);
  if (!d) return '';
  const diff = daysBetween(new Date(), d);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
function relDays(iso) {
  const n = daysUntil(iso);
  if (n == null) return '';
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 0) return `${-n}d overdue`;
  return `in ${n}d`;
}
function dueClass(iso) {
  const n = daysUntil(iso);
  if (n == null) return '';
  if (n < 0) return 'bad';
  if (n <= 2) return 'warn';
  return '';
}

/* ISO week helpers — the exam engine buckets everything into ISO weeks. */
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / DAY + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
function isoWeekStart(label) {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(label || ''));
  if (!m) return null;
  const simple = new Date(Date.UTC(+m[1], 0, 1 + (+m[2] - 1) * 7));
  const dow = simple.getUTCDay() || 7;
  simple.setUTCDate(simple.getUTCDate() - dow + 1);
  return new Date(simple.getUTCFullYear(), simple.getUTCMonth(), simple.getUTCDate());
}
const weekKeyNow = () => isoWeek(new Date());

/* stats */
const sum = (a) => a.reduce((s, v) => s + v, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
const round = (v, p = 1) => (v == null ? null : Math.round(v * 10 ** p) / 10 ** p);
const pct = (part, total) => (total ? Math.round((part / total) * 1000) / 10 : 0);

const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const normName = (s) => norm(s).replace(/[^a-zЀ-ӿ0-9 ]/g, '').split(' ').filter(Boolean).sort().join(' ');
const titleCase = (s) => String(s).replace(/\b\w/g, (c) => c.toUpperCase());

function money(v, cur) {
  const c = cur || (DB.settings && DB.settings.currency) || 'UZS';
  const dp = c === 'UZS' ? 0 : 2;   // som has no useful minor unit; dollars do
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: dp }).format(v || 0);
  } catch { return `${(v || 0).toLocaleString(undefined, { maximumFractionDigits: dp })} ${c}`; }
}

function deltaHTML(now, prev, opts = {}) {
  if (prev == null || now == null || !Number.isFinite(prev) || !Number.isFinite(now)) return '';
  const d = round(now - prev, opts.p == null ? 1 : opts.p);
  if (!d) return `<div class="delta flat">— vs prev</div>`;
  const good = opts.lowerIsBetter ? d < 0 : d > 0;
  const shown = opts.fmt ? opts.fmt(Math.abs(d)) : `${Math.abs(d)}${opts.unit || ''}`;
  return `<div class="delta ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${esc(shown)} vs prev</div>`;
}

function statBox(value, label, extra = '') {
  return `<div class="stat"><div class="stat-v">${esc(value)}</div><div class="stat-l">${esc(label)}</div>${extra}</div>`;
}
/** An empty state that offers the next step as a button, not just a sentence. */
function emptyState(title, hint, action = '') {
  return `<div class="empty"><strong>${esc(title)}</strong>${esc(hint)}${action ? `<div class="empty-act">${action}</div>` : ''}</div>`;
}
const actBtn = (label, id) => `<button class="btn sm" data-act="${attr(id)}">${esc(label)}</button>`;

/** Tiny inline-SVG trend line — no chart library, no layout cost. */
function sparkline(values, opts = {}) {
  const pts = values.filter((v) => v != null && Number.isFinite(v));
  if (pts.length < 2) return '';
  const w = opts.w || 88, h = opts.h || 24, pad = 2;
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = (max - min) || 1;
  const step = (w - pad * 2) / (pts.length - 1);
  const xy = pts.map((v, i) => [pad + i * step, h - pad - ((v - min) / span) * (h - pad * 2)]);
  const d = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${d} L${xy[xy.length - 1][0].toFixed(1)} ${h} L${xy[0][0].toFixed(1)} ${h} Z`;
  const rising = pts[pts.length - 1] >= pts[0];
  const stroke = opts.color || (rising ? 'var(--ok)' : 'var(--bad)');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <path d="${area}" fill="${stroke}" opacity="0.12"/>
    <path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${xy[xy.length - 1][0].toFixed(1)}" cy="${xy[xy.length - 1][1].toFixed(1)}" r="2" fill="${stroke}"/>
  </svg>`;
}

/** The band across the top of an overview: who, when, and the state of play. */
function hero(title, sub, lines, actions = '') {
  return `<section class="hero">
    <div class="hero-main">
      <div class="hero-sub">${esc(sub)}</div>
      <h2>${esc(title)}</h2>
      ${lines.length ? `<div class="hero-lines">${lines.map((l) => `<span class="${l.kind || ''}">${l.html}</span>`).join('')}</div>` : ''}
    </div>
    ${actions ? `<div class="hero-acts">${actions}</div>` : ''}
  </section>`;
}
function panel(title, bodyHTML, opts = {}) {
  return `<section class="panel">
    <header><div><h3>${esc(title)}</h3>${opts.sub ? `<div class="sub">${esc(opts.sub)}</div>` : ''}</div>
    <div class="wrap">${opts.actions || ''}</div></header>
    <div class="body${opts.flush ? ' flush' : ''}">${bodyHTML}</div></section>`;
}

/* toasts + dialogs */
function toast(msg, kind = '') {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, kind === 'bad' ? 5200 : 2600);
}

/** Open a native <dialog>. `fields` is raw HTML for the body. onSubmit(formData, dialog). */
function openDialog({ title, body, submitLabel = 'Save', wide = false, extraFooter = '', onSubmit, onOpen }) {
  const dlg = document.createElement('dialog');
  if (wide) dlg.className = 'wide';
  dlg.innerHTML = `<form method="dialog">
    <header><h3>${esc(title)}</h3><button class="btn ghost sm" value="cancel" type="submit">Esc</button></header>
    <div class="dbody">${body}</div>
    <footer>${extraFooter}<button class="btn" value="cancel" type="submit">Cancel</button>
    ${onSubmit ? `<button class="btn primary" value="ok" type="button" data-ok>${esc(submitLabel)}</button>` : ''}</footer>
  </form>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); };
  dlg.addEventListener('close', () => dlg.remove());
  const submit = () => {
    const data = {};
    $$('[name]', dlg).forEach((f) => {
      if (f.type === 'checkbox') data[f.name] = f.checked;
      else data[f.name] = f.value;
    });
    const res = onSubmit ? onSubmit(data, dlg) : true;
    if (res !== false) close();
  };
  const okBtn = $('[data-ok]', dlg);
  if (okBtn) okBtn.addEventListener('click', submit);
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA' && onSubmit) { e.preventDefault(); submit(); }
  });
  dlg.showModal();
  const first = $('input:not([type=hidden]), textarea, select', dlg);
  if (first) setTimeout(() => first.focus(), 20);
  if (onOpen) onOpen(dlg, close);
  return dlg;
}
function confirmDialog(title, message, onYes, yesLabel = 'Delete') {
  openDialog({
    title, body: `<p class="mut" style="margin:0">${esc(message)}</p>`, submitLabel: yesLabel,
    onSubmit: () => { onYes(); },
  });
}

/* misc dom */

/** Delegated listeners bound while a page was drawing. A page is redrawn on
 *  every save, so without collecting these the same handler would be attached
 *  again on each pass and one click would fire it as many times as the page had
 *  rendered — stacking a dialog per render. */
let pageBinds = [];
let bindingPage = false;
function on(sel, evt, fn, root = document) {
  const handler = (e) => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  };
  root.addEventListener(evt, handler);
  if (bindingPage) pageBinds.push({ root, evt, handler });
}
function dropPageBinds() {
  pageBinds.forEach(({ root, evt, handler }) => root.removeEventListener(evt, handler));
  pageBinds = [];
}
function download(filename, text, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* --------------------------------------------------- 2. storage + sync layer */

const COLLECTIONS = ['settings', 'notes', 'teachers', 'tasks', 'uni', 'finances', 'datasets', 'habits', 'goals', 'health', 'dept', 'projects', 'meetings', 'qa', 'areas'];
const LS = 'desk:';
const PASS_KEY = 'desk:pass';

const DEFAULTS = () => ({
  settings: {
    name: 'Shukrullo',
    role: 'Head of Department',
    currency: 'UZS',
    usdRate: 11850,
    semStart: '',
    semEnd: '',
    konspektyRoot: 'CAU',
    calcom: '',
    hiddenSources: [],
    collapsedFolders: [],
    lastFace: 'life',
  },
  notes: [],
  teachers: [],
  tasks: [],
  uni: { courses: [], slots: [], folders: [], files: [] },
  finances: { tx: [], budgets: {}, goals: [] },
  datasets: [],
  habits: { items: [], ticks: {} },
  goals: { items: [], reviews: [] },
  health: { days: [] },
  dept: { standard: 80, css: [], exams: [], observations: [], groups: [], commentary: {} },
  projects: [],
  meetings: [],
  qa: { title: 'QA of teachers', from: '', to: '', slots: [], pending: [] },
  areas: { items: [] },
});

let DB = DEFAULTS();
let PASS = localStorage.getItem(PASS_KEY) || '';
/** 'cloud' | 'synced' | 'saving' | 'local' | 'error' */
let SYNC_MODE = 'local';
let REMOTE = false; // backend reachable

const bodyCache = new Map(); // note id -> text

function apiHeaders(extra = {}) {
  const h = { ...extra };
  if (PASS) h['x-passphrase'] = PASS;
  return h;
}

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    ...opts,
    headers: apiHeaders(opts.body ? { 'content-type': 'application/json', ...(opts.headers || {}) } : opts.headers),
  });
  if (res.status === 401) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).error || ''; } catch { /* ignore */ }
    const e = new Error(detail || `HTTP ${res.status}`); e.status = res.status; throw e;
  }
  return res.json();
}

function setSync(mode, note) {
  SYNC_MODE = mode;
  const pill = $('#syncpill');
  if (!pill) return;
  const map = {
    cloud: ['cloud', 'var(--tx-3)'],
    synced: ['synced', 'var(--ok)'],
    saving: ['saving…', 'var(--warn)'],
    local: ['this device', 'var(--tx-3)'],
    error: ['not saved', 'var(--bad)'],
  };
  const [label, color] = map[mode] || map.local;
  pill.innerHTML = `<span class="dot" style="background:${color}"></span>${esc(label)}`;
  pill.title = note || label;
}

const pending = new Map();
function saveCollection(name, immediate = false) {
  try { localStorage.setItem(LS + name, JSON.stringify(DB[name])); }
  catch (e) { toast('Local storage is full — export a backup from Settings.', 'bad'); }
  if (!REMOTE) { setSync('local'); return; }
  clearTimeout(pending.get(name));
  const push = async () => {
    pending.delete(name); // clear first: the pill below asks whether anything is still queued
    setSync('saving');
    try {
      await api('/data/' + name, { method: 'PUT', body: JSON.stringify(DB[name]) });
      setSync(pending.size ? 'saving' : 'synced');
    } catch (err) {
      setSync('error', String(err.message || err));
      toast('Could not sync ' + name + ' — kept on this device.', 'bad');
    }
  };
  if (immediate) { push(); return; }
  pending.set(name, setTimeout(push, 700));
}
/** Save several collections and re-render the current page. */
function save(...names) { names.forEach((n) => saveCollection(n)); }
function saveRender(...names) { save(...names); render(); }

async function loadAll() {
  const local = {};
  COLLECTIONS.forEach((c) => {
    try { const raw = localStorage.getItem(LS + c); if (raw) local[c] = JSON.parse(raw); } catch { /* ignore */ }
  });
  let remote = {};
  if (REMOTE) {
    const results = await Promise.all(COLLECTIONS.map(async (c) => {
      try { return [c, await api('/data/' + c)]; } catch { return [c, undefined]; }
    }));
    results.forEach(([c, v]) => { if (v != null) remote[c] = v; });
  }
  const base = DEFAULTS();
  COLLECTIONS.forEach((c) => {
    const v = remote[c] != null ? remote[c] : local[c];
    DB[c] = v == null ? base[c] : v;
  });
  // shape guards — a half-written blob should never crash a page
  DB.settings = Object.assign(base.settings, DB.settings || {});
  if (!Array.isArray(DB.notes)) DB.notes = [];
  if (!Array.isArray(DB.teachers)) DB.teachers = [];
  if (!Array.isArray(DB.tasks)) DB.tasks = [];
  if (!Array.isArray(DB.datasets)) DB.datasets = [];
  DB.uni = Object.assign({ courses: [], slots: [], folders: [], files: [] }, DB.uni || {});
  ['courses', 'slots', 'folders', 'files'].forEach((k) => { if (!Array.isArray(DB.uni[k])) DB.uni[k] = []; });
  DB.finances = Object.assign({ tx: [], budgets: {}, accounts: [], goals: [] }, DB.finances || {});
  DB.habits = Object.assign({ items: [], ticks: {} }, DB.habits || {});
  if (!Array.isArray(DB.habits.items)) DB.habits.items = [];
  if (!DB.habits.ticks || Array.isArray(DB.habits.ticks)) DB.habits.ticks = {};
  DB.goals = Object.assign({ items: [], reviews: [] }, DB.goals || {});
  if (!Array.isArray(DB.goals.items)) DB.goals.items = [];
  if (!Array.isArray(DB.goals.reviews)) DB.goals.reviews = [];
  DB.health = Object.assign({ days: [] }, DB.health || {});
  if (!Array.isArray(DB.health.days)) DB.health.days = [];
  DB.dept = Object.assign({ standard: 80, css: [], exams: [], observations: [], groups: [], commentary: {} }, DB.dept || {});
  ['css', 'exams', 'observations', 'groups'].forEach((k) => { if (!Array.isArray(DB.dept[k])) DB.dept[k] = []; });
  if (!Number.isFinite(Number(DB.dept.standard))) DB.dept.standard = 80;
  if (!DB.dept.commentary || typeof DB.dept.commentary !== 'object') DB.dept.commentary = {};
  if (!Array.isArray(DB.projects)) DB.projects = [];
  DB.projects.forEach((p) => {
    ['milestones', 'updates', 'teacherIds'].forEach((k) => { if (!Array.isArray(p[k])) p[k] = []; });
    if (!PROJECT_STATES.some(([v]) => v === p.status)) p.status = 'active';
    if (!PROJECT_HEALTH.some(([v]) => v === p.health)) p.health = 'on';
  });
  DB.qa = Object.assign({ title: 'QA of teachers', from: '', to: '', slots: [], pending: [] }, DB.qa || {});
  ['slots', 'pending'].forEach((k) => { if (!Array.isArray(DB.qa[k])) DB.qa[k] = []; });
  DB.qa.slots.forEach((x) => {
    if (!QA_STATES.some(([v]) => v === x.status)) x.status = 'planned';
    if (!x.scores || typeof x.scores !== 'object') x.scores = {};
  });
  if (!Array.isArray(DB.meetings)) DB.meetings = [];
  DB.meetings.forEach((m) => {
    ['actions', 'teacherIds'].forEach((k) => { if (!Array.isArray(m[k])) m[k] = []; });
    if (!MEETING_KINDS.some(([v]) => v === m.kind)) m.kind = 'other';
  });
  if (!Array.isArray(DB.finances.goals)) DB.finances.goals = [];
  DB.areas = Object.assign({ items: [] }, DB.areas || {});
  if (!Array.isArray(DB.areas.items)) DB.areas.items = [];
  ensureFinances();
  setSync(REMOTE ? 'cloud' : 'local');
}

/* note bodies live in their own keys so a big vault never hits value limits */
async function loadBody(id) {
  if (bodyCache.has(id)) return bodyCache.get(id);
  let text = '';
  try { const raw = localStorage.getItem(LS + 'n_' + id); if (raw != null) text = JSON.parse(raw).t || ''; } catch { /* ignore */ }
  if (REMOTE) {
    try {
      const remote = await api('/data/n_' + id);
      if (remote && typeof remote.t === 'string') text = remote.t;
    } catch { /* offline: keep local */ }
  }
  bodyCache.set(id, text);
  return text;
}
const bodyTimers = new Map();
function saveBody(id, text, immediate = false) {
  bodyCache.set(id, text);
  try { localStorage.setItem(LS + 'n_' + id, JSON.stringify({ t: text })); } catch { /* quota */ }
  if (!REMOTE) return;
  clearTimeout(bodyTimers.get(id));
  const push = async () => {
    setSync('saving');
    try { await api('/data/n_' + id, { method: 'PUT', body: JSON.stringify({ t: text }) }); setSync('synced'); }
    catch { setSync('error'); }
    finally { bodyTimers.delete(id); }
  };
  if (immediate) push(); else bodyTimers.set(id, setTimeout(push, 900));
}
function deleteBody(id) {
  bodyCache.delete(id);
  localStorage.removeItem(LS + 'n_' + id);
  if (REMOTE) api('/data/n_' + id, { method: 'DELETE' }).catch(() => {});
}

/* ------------------------------------------------------- 3. login page + boot */

/** Golden rectangle subdivided into 7 squares + the Fibonacci quarter-arc spiral. */
function goldenSVG(W = 880, H = 544) {
  const squares = [];
  let r = { x: 0, y: 0, w: W, h: H };
  const cut = (rect, dir) => {
    const s = Math.min(rect.w, rect.h);
    let sq, rest;
    if (dir === 0) { sq = { x: rect.x, y: rect.y, s }; rest = { x: rect.x + s, y: rect.y, w: rect.w - s, h: rect.h }; }
    else if (dir === 1) { sq = { x: rect.x, y: rect.y, s }; rest = { x: rect.x, y: rect.y + s, w: rect.w, h: rect.h - s }; }
    else if (dir === 2) { sq = { x: rect.x + rect.w - s, y: rect.y + rect.h - s, s }; rest = { x: rect.x, y: rect.y, w: rect.w - s, h: rect.h }; }
    else { sq = { x: rect.x, y: rect.y + rect.h - s, s }; rest = { x: rect.x, y: rect.y, w: rect.w, h: rect.h - s }; }
    return [sq, rest];
  };
  // 30 iterations to locate the pole, but only the first 7 squares are drawn
  let probe = { ...r };
  for (let i = 0; i < 30; i++) { const [, rest] = cut(probe, i % 4); if (rest.w < 0.01 || rest.h < 0.01) break; probe = rest; }
  const pole = { x: probe.x + probe.w / 2, y: probe.y + probe.h / 2 };

  for (let i = 0; i < 7; i++) { const [sq, rest] = cut(r, i % 4); squares.push(sq); r = rest; }

  const arcs = squares.map((sq) => {
    const corners = [
      { x: sq.x, y: sq.y }, { x: sq.x + sq.s, y: sq.y },
      { x: sq.x + sq.s, y: sq.y + sq.s }, { x: sq.x, y: sq.y + sq.s },
    ];
    let ci = 0, best = Infinity;
    corners.forEach((c, i) => { const d = (c.x - pole.x) ** 2 + (c.y - pole.y) ** 2; if (d < best) { best = d; ci = i; } });
    const C = corners[ci];
    const A = corners[(ci + 1) % 4];
    const B = corners[(ci + 3) % 4];
    const cross = (A.x - C.x) * (B.y - C.y) - (A.y - C.y) * (B.x - C.x);
    const sweep = cross > 0 ? 1 : 0;
    return `M ${A.x.toFixed(2)} ${A.y.toFixed(2)} A ${sq.s.toFixed(2)} ${sq.s.toFixed(2)} 0 0 ${sweep} ${B.x.toFixed(2)} ${B.y.toFixed(2)}`;
  });

  const rects = squares.map((s) =>
    `<rect x="${s.x.toFixed(2)}" y="${s.y.toFixed(2)}" width="${s.s.toFixed(2)}" height="${s.s.toFixed(2)}" fill="none" stroke="#f7e9df" stroke-width="1" opacity="0.25"/>`).join('');

  return `<svg viewBox="-6 -6 ${W + 12} ${H + 12}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#f7e9df" stroke-width="1.4" opacity="0.45"/>
    ${rects}
    <circle cx="${pole.x.toFixed(2)}" cy="${pole.y.toFixed(2)}" r="${(H / 6).toFixed(2)}" fill="none" stroke="#f7e9df" stroke-width="0.9" opacity="0.16"/>
    <path d="${arcs.join(' ')}" fill="none" stroke="#f7e9df" stroke-width="1.7" opacity="0.6" stroke-linecap="round"/>
  </svg>`;
}

const LOGO_SCHOOL = `<svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M20 3 34 9v12c0 8-6 13.5-14 16C12 34.5 6 29 6 21V9l14-6Z" stroke="#f7e9df" stroke-width="1.6" opacity=".9"/>
  <path d="M13 24c1.9 1.4 4 2.1 6.3 2.1 3.2 0 5-1.3 5-3.2 0-4.6-11-2.2-11-8.4 0-3 2.6-5 6.6-5 2.2 0 4.2.6 5.8 1.7" stroke="#f7e9df" stroke-width="1.7" stroke-linecap="round"/></svg>`;
const LOGO_UNI = `<img src="/assets/cau.png" alt="Central Asian University" class="logo-img">`;

function renderLogin(message = '') {
  document.documentElement.setAttribute('data-theme', 'work');
  document.body.classList.remove('zen');
  $('#app').innerHTML = `<div class="login">
    <div class="brand">
      <div class="grain"></div>
      <div class="logos">
        <span class="logo">${LOGO_SCHOOL}</span>
        <span class="logo">${LOGO_UNI}</span>
      </div>
      <div class="art">${goldenSVG()}</div>
      <div>
        <h1 class="title">Shukrullo's personal<br>zettelkasten</h1>
        <div class="tagline">a desk for the department and the degree</div>
        <div class="today">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      </div>
    </div>
    <div class="form-side">
      <form class="form" id="loginform">
        <h2>Welcome back</h2>
        <p class="hint">One passphrase, one desk. It stays on this device until you lock.</p>
        <label class="f"><span>Passphrase</span>
          <span class="pw"><input type="password" id="pw" autocomplete="current-password" autofocus>
          <button type="button" id="togglepw">Show</button></span>
        </label>
        <div class="err" id="loginerr">${esc(message)}</div>
        <button class="btn primary" style="width:100%;justify-content:center" type="submit">Unlock</button>
      </form>
    </div>
  </div>`;

  $('#togglepw').addEventListener('click', () => {
    const i = $('#pw');
    i.type = i.type === 'password' ? 'text' : 'password';
    $('#togglepw').textContent = i.type === 'password' ? 'Show' : 'Hide';
    i.focus();
  });
  $('#loginform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = $('#pw').value;
    if (!value) return;
    PASS = value;
    try {
      const res = await api('/data/_auth');
      if (!res.ok) throw new Error('nope');
      localStorage.setItem(PASS_KEY, PASS);
      await start();
    } catch (err) {
      PASS = localStorage.getItem(PASS_KEY) || '';
      $('#loginerr').textContent = err.status === 401 ? 'That passphrase does not match.' : 'Could not reach the server — try again.';
      $('#pw').select();
    }
  });
}

function lock() {
  localStorage.removeItem(PASS_KEY);
  PASS = '';
  location.reload();
}

async function boot() {
  try {
    const res = await fetch('/api/data/_auth', { headers: apiHeaders() });
    if (res.status === 401) { REMOTE = true; renderLogin(); return; }
    if (res.ok) {
      const info = await res.json();
      REMOTE = true;
      if (!info.kv) toast('KV namespace DESK is not bound — nothing will sync yet.', 'bad');
      await start();
      return;
    }
    throw new Error('no api');
  } catch {
    // no backend (opened as a plain static file / local preview): device-only mode
    REMOTE = false;
    await start();
    toast('No backend reachable — running on this device only.');
  }
}

async function start() {
  $('#app').innerHTML = `<div style="display:grid;place-items:center;height:100vh;color:var(--tx-3)">Loading your desk…</div>`;
  await loadAll();
  renderShell();
  window.addEventListener('hashchange', render);
  render();
}

/* ------------------------------------------------------- 4. shell + routing */

const NAV = {
  life: [
    { id: 'home', label: 'Today', ico: '◈' },
    { id: 'area', label: 'Areas', ico: '◫' },
  ],
  work: [
    { id: 'overview', label: 'Overview', ico: '◇' },
    { id: 'teachers', label: '1-1s', ico: '☺' },
    { id: 'meetings', label: 'Meetings', ico: '⌬' },
    { id: 'projects', label: 'Projects', ico: '⬢' },
    { id: 'qa', label: 'QA plan', ico: '◉' },
    { id: 'dept', label: 'Department', ico: '◫' },
    { id: 'brief', label: 'Reports', ico: '❖' },
    { id: 'tasks', label: 'Tasks', ico: '▤' },
    { id: 'reports', label: 'Data files', ico: '▦' },
  ],
  uni: [
    { id: 'overview', label: 'Overview', ico: '◇' },
    { id: 'timetable', label: 'Timetable', ico: '▥' },
    { id: 'courses', label: 'Courses', ico: '❐' },
    { id: 'tasks', label: 'Tasks', ico: '▤' },
    { id: 'konspekty', label: 'Konspekty', ico: '✎' },
  ],
  shared: [
    { id: 'today', label: 'Today', ico: '◈' },
    { id: 'calendar', label: 'Calendar', ico: '▣' },
    { id: 'habits', label: 'Habits', ico: '✓' },
    { id: 'goals', label: 'Goals', ico: '◎' },
    { id: 'review', label: 'Review', ico: '◴' },
    { id: 'notes', label: 'Notes', ico: '✦' },
    { id: 'health', label: 'Health', ico: '♡' },
    { id: 'finances', label: 'Finances', ico: '₮' },
    { id: 'settings', label: 'Settings', ico: '⚙' },
  ],
};

/** The two faces the desk wears, in switcher order. */
const FACES = [
  { id: 'life', label: 'Personal', name: 'Personal', title: 'Personal life — areas, plans, money, habits' },
  { id: 'uni', label: 'CAU', name: 'CAU', title: 'Central Asian University' },
];
const FACE_IDS = FACES.map((f) => f.id);
const isFace = (v) => FACE_IDS.includes(v);
/** The last face that was not the shared one, for pages that belong to nobody. */
const lastFace = () => (isFace(DB.settings.lastFace) ? DB.settings.lastFace : 'life');

function route() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean).map(decodeURIComponent);
  let [face, page, param] = parts;
  if (!isFace(face) && face !== 'shared') face = lastFace();
  const pages = face === 'shared' ? NAV.shared : NAV[face];
  if (!pages.some((p) => p.id === page)) page = face === 'shared' ? 'today' : face === 'life' ? 'home' : 'overview';
  return { face, page, param: param || '', rest: parts.slice(3) };
}
const currentFace = () => {
  const r = route();
  return r.face === 'shared' ? lastFace() : r.face;
};
const faceLabel = (id) => (FACES.find((f) => f.id === id) || {}).label || id;
/** What to call a face in a sentence — shorter than its title, longer than its tab. */
const faceName = (id) => (FACES.find((f) => f.id === id) || {}).name || id;
const go = (hash) => { location.hash = hash; };
const href = (h) => `#${h}`;

function themeFor(r) {
  if (r.face === 'shared' && r.page === 'notes') return 'notes';
  if (r.face === 'uni' && r.page === 'konspekty') return 'notes';
  return currentFace();
}

function renderShell() {
  $('#app').innerHTML = `<div class="shell">
    <aside class="side">
      <div class="top">
        <div class="seg seg-3" id="faceseg">
          ${FACES.map((f) => `<button data-face="${f.id}" title="${attr(f.title)}">${esc(f.label)}</button>`).join('')}
        </div>
      </div>
      <nav id="nav"></nav>
      <div class="foot">
        <span class="pill" id="syncpill"><span class="dot"></span>…</span>
        <button class="btn ghost sm" id="lockbtn" title="Forget the passphrase on this device">Lock</button>
      </div>
    </aside>
    <div class="main">
      <div class="topbar" id="topbar"></div>
      <div class="page" id="view"></div>
    </div>
  </div>
  <nav class="mobilebar" id="mobilebar"></nav>`;

  on('#faceseg button', 'click', (e, b) => switchFace(b.dataset.face));
  $('#lockbtn').addEventListener('click', lock);
  setSync(SYNC_MODE);
}

function switchFace(face) {
  DB.settings.lastFace = face;
  save('settings');
  const first = face === 'life' ? 'home' : 'overview';
  go(`${face}/${first}`);
  if (location.hash === `#${face}/${first}`) render();
}

function renderNav() {
  const r = route();
  const face = currentFace();
  $$('#faceseg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.face === face)));

  const counts = {
    tasks: DB.tasks.filter((t) => t.face === face && t.status !== 'done').length,
    reports: DB.datasets.length,
    teachers: DB.teachers.filter((t) => !t.left).length,
    notes: DB.notes.length,
    projects: liveProjects().length,
    meetings: DB.meetings.length,
    qa: qaBehind().length,
  };
  const group = (title, list, faceKey, titleHTML) => `<div class="navgroup">${titleHTML || esc(title)}</div>` + list.map((p) => {
    const active = r.face === faceKey && r.page === p.id;
    const badge = counts[p.id] ? `<span class="badge">${counts[p.id]}</span>` : '';
    return `<a class="navlink" href="${href(`${faceKey}/${p.id}`)}"${active ? ' aria-current="page"' : ''}>
      <span class="ico">${p.ico}</span>${esc(p.label)}${badge}</a>`;
  }).join('');

  if (face === 'life') { renderLifeNav(r); return; }
  const groupTitle = { work: 'SATashkent — Math Department', uni: 'Central Asian University' }[face] || '';
  $('#nav').innerHTML =
    group(groupTitle, NAV[face], face,
      face === 'uni' ? `<img src="/assets/cau.png" alt="Central Asian University" class="nav-logo">` : '') +
    group('Everywhere', NAV.shared, 'shared');

  const mob = [...NAV[face].slice(0, 3).map((p) => ({ ...p, face })),
    { ...NAV.shared[0], face: 'shared' }, { ...NAV.shared[1], face: 'shared' }];
  $('#mobilebar').innerHTML = mob.map((p) => {
    const active = r.face === p.face && r.page === p.id;
    return `<a href="${href(`${p.face}/${p.id}`)}"${active ? ' aria-current="page"' : ''}><span class="ico">${p.ico}</span>${esc(p.label)}</a>`;
  }).join('');
}

function topbar(title, { crumb = '', actions = '' } = {}) {
  const face = currentFace();
  $('#topbar').innerHTML = `<div>
      ${crumb ? `<div class="crumb">${crumb}</div>` : ''}
      <h1>${esc(title)}</h1>
    </div>
    <div class="spacer"></div>
    <div class="wrap">${actions}
      <span class="seg seg-3" id="faceseg-m" style="display:none">
        ${FACES.map((f) => `<button data-face="${f.id}"${face === f.id ? ' aria-pressed="true"' : ''}>${esc(f.label)}</button>`).join('')}
      </span>
    </div>`;
  if (window.matchMedia('(max-width: 900px)').matches) {
    const seg = $('#faceseg-m');
    seg.style.display = '';
    on('#faceseg-m button', 'click', (e, b) => switchFace(b.dataset.face), seg);
  }
}

const PAGES = {}; // filled in by the module sections below

/* Dense pages opt out of the reading measure the editorial layout imposes. */
const WIDE_PAGES = new Set(['life/home', 'life/area', 'shared/calendar', 'shared/notes', 'uni/timetable', 'uni/konspekty',
  'work/reports', 'work/brief', 'work/tasks', 'work/projects', 'work/meetings', 'work/qa', 'uni/tasks']);

function render() {
  const r = route();
  if (!$('#view')) return; // login screen is up — leave its theme alone
  document.documentElement.setAttribute('data-theme', themeFor(r));
  renderNav();
  // Both halves of the page frame outlive a render, so anything a page bound
  // straight onto them has to go with the old nodes.
  dropPageBinds();
  ['#topbar', '#view'].forEach((sel) => { const el = $(sel); el.replaceWith(el.cloneNode(false)); });
  const key = `${r.face}/${r.page}`;
  const fn = PAGES[key];
  const view = $('#view');
  const wide = WIDE_PAGES.has(key);
  view.classList.toggle('wide', wide);
  $('#topbar').classList.toggle('wide', wide);
  view.scrollTop = 0;
  if (!fn) { view.innerHTML = emptyState('Nothing here', 'That page does not exist — pick one from the sidebar.'); return; }
  bindingPage = true;
  try {
    fn(view, r);
  } catch (err) {
    console.error(err);
    view.innerHTML = emptyState('This page hit an error', String(err && err.message || err));
  } finally {
    bindingPage = false;
  }
  if (r.page !== 'notes' && r.page !== 'konspekty') document.body.classList.remove('zen');
}

/* --------------------------------------------------------------- 5a. tasks */

const STATUSES = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']];

const taskById = (id) => DB.tasks.find((t) => t.id === id);
function taskProgress(t) {
  const steps = t.steps || [];
  if (steps.length) return { done: steps.filter((s) => s.done).length, total: steps.length, ratio: steps.filter((s) => s.done).length / steps.length };
  const r = clamp(Number(t.progress) || 0, 0, 100) / 100;
  return { done: null, total: 0, ratio: r };
}
const nextStep = (t) => (t.steps || []).filter((s) => !s.done)
  .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))[0];

/** Every deadline a face owns — task finals and each undone step — as flat rows. */
function deadlineRows(face) {
  const rows = [];
  DB.tasks.filter((t) => t.face === face && t.status !== 'done').forEach((t) => {
    if (t.due) rows.push({ id: t.id, label: t.title, due: t.due, kind: 'task' });
    (t.steps || []).forEach((s) => {
      if (s.due && !s.done) rows.push({ id: t.id, label: `${t.title} › ${s.text}`, due: s.due, kind: 'step' });
    });
  });
  return rows.sort((a, b) => a.due.localeCompare(b.due));
}

/* ---- repeating tasks ---- */

const REPEATS = [['', 'Does not repeat'], ['day', 'Every day'], ['week', 'Every week'], ['month', 'Every month']];
const repeatOf = (t) => (t && t.repeat && t.repeat.every ? t.repeat : null);

function repeatLabel(t) {
  const r = repeatOf(t);
  if (!r) return '';
  const n = Math.max(1, Number(r.interval) || 1);
  const unit = n === 1 ? r.every : `${n} ${r.every}s`;
  return `every ${unit}`;
}

/** The date a repeating task lands on next, counted from its own due date. */
function nextDue(t, from) {
  const r = repeatOf(t);
  if (!r) return '';
  const n = Math.max(1, Number(r.interval) || 1);
  const base = fromISO(from || t.due) || startOfDay(new Date());
  const today = startOfDay(new Date());
  // Monthly repeats count from a fixed day of the month. Without that anchor a
  // task due the 31st clamps to Feb 28 and then stays on the 28th for ever.
  const anchor = clamp(Number(r.dom) || base.getDate(), 1, 31);
  // Step whole periods until the occurrence is genuinely ahead, so finishing
  // late does not queue up a pile of dates already gone.
  for (let k = 1; k < 400; k++) {
    const d = r.every === 'month'
      ? monthOn(base, n * k, anchor)
      : addDays(base, (r.every === 'week' ? 7 : 1) * n * k);
    if (startOfDay(d) > today) return toISO(d);
  }
  return toISO(base);
}
/** `months` on from base, landing on `anchor` or the last day of a shorter month. */
function monthOn(base, months, anchor) {
  const x = new Date(base.getFullYear(), base.getMonth() + months, 1);
  x.setDate(Math.min(anchor, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
  return x;
}

/** Completing a repeating task rolls it forward and files the finished run in its history. */
function rollRepeat(t) {
  const r = repeatOf(t);
  if (!r) return false;
  const was = t.due || todayISO();
  t.history = [...(t.history || []), { done: todayISO(), due: was }].slice(-60);
  t.due = nextDue(t, was);
  t.status = 'todo';
  t.progress = 0;
  t.steps = (t.steps || []).map((s) => ({ ...s, done: false, due: s.due && was ? shiftBy(s.due, was, t.due) : s.due }));
  return true;
}
/** Keep a step the same distance from the deadline as it was last time round. */
function shiftBy(stepDue, oldDue, newDue) {
  const gap = daysBetween(fromISO(oldDue), fromISO(stepDue));
  return toISO(addDays(fromISO(newDue), gap));
}

function taskDialog(existing, face, presetCourse, presetApp, presetArea) {
  const t = existing || { id: uid(), face, title: '', due: '', link: '', notes: '', course: presetCourse || '', app: presetApp || '', area: presetArea || '', status: 'todo', progress: 0, steps: [] };
  const steps = (t.steps || []).map((s) => ({ ...s }));
  const courses = DB.uni.courses || [];

  const stepsHTML = () => steps.map((s, i) => `<div class="row" data-step="${i}" style="margin-bottom:6px;align-items:center">
      <label style="flex:0 0 auto"><input type="checkbox" data-sdone="${i}"${s.done ? ' checked' : ''}></label>
      <input data-stext="${i}" value="${attr(s.text)}" placeholder="Step" style="flex:3">
      <input data-sdue="${i}" type="date" value="${attr(s.due || '')}" style="flex:1.2">
      <button type="button" class="btn danger sm" data-sdel="${i}">✕</button>
    </div>`).join('') || `<p class="mini">No steps yet — the progress slider is used instead.</p>`;

  const body = `
    <label class="f"><span>Title</span><input name="title" value="${attr(t.title)}" placeholder="What needs doing"></label>
    <div class="row">
      <label class="f"><span>Final deadline</span><input name="due" type="date" value="${attr(t.due || '')}"></label>
      <label class="f"><span>Status</span><select name="status">${STATUSES.map(([v, l]) => `<option value="${v}"${t.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    ${goalsOpen().length ? `<label class="f"><span>Serves goal</span><select name="goal"><option value="">— none —</option>
      ${goalsOpen().map((g) => `<option value="${attr(g.id)}"${t.goal === g.id ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>` : ''}
    ${face === 'life' && areaItems().length ? `<label class="f"><span>Area</span><select name="area"><option value="">— none —</option>
      ${areaItems().map((a) => `<option value="${attr(a.id)}"${t.area === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
    ${face === 'uni' ? `<label class="f"><span>Course</span><select name="course"><option value="">— none —</option>
      ${courses.map((c) => `<option value="${attr(c.id)}"${t.course === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
    ${face === 'work' && liveProjects().length ? `<label class="f"><span>Project</span><select name="project"><option value="">— none —</option>
      ${liveProjects().map((pr) => `<option value="${attr(pr.id)}"${t.project === pr.id ? ' selected' : ''}>${esc(pr.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row">
      <label class="f"><span>Repeats</span><select name="rev">
        ${REPEATS.map(([v, l]) => `<option value="${v}"${(t.repeat && t.repeat.every || '') === v ? ' selected' : ''}>${l}</option>`).join('')}
      </select></label>
      <label class="f" id="riwrap"><span>Every how many</span>
        <input name="rint" type="number" min="1" max="52" value="${attr((t.repeat && t.repeat.interval) || 1)}"></label>
    </div>
    <label class="f"><span>Link</span><input name="link" value="${attr(t.link || '')}" placeholder="https://…"></label>
    <label class="f"><span>Notes</span><textarea name="notes" rows="3">${esc(t.notes || '')}</textarea></label>
    <div class="spread" style="margin:14px 0 6px"><span class="mini b">STEPS</span><button type="button" class="btn sm" id="addstep">+ Step</button></div>
    <div id="steplist">${stepsHTML()}</div>
    <label class="f" id="progwrap" style="margin-top:12px"><span>Progress (used only when there are no steps)</span>
      <input name="progress" type="range" min="0" max="100" step="5" value="${attr(t.progress || 0)}"></label>`;

  openDialog({
    title: existing ? 'Edit task' : 'New task',
    body,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="deltask">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const rsync = () => { $('#riwrap', dlg).style.display = $('[name=rev]', dlg).value ? '' : 'none'; };
      $('[name=rev]', dlg).addEventListener('change', rsync); rsync();
      const list = $('#steplist', dlg);
      const redraw = () => { list.innerHTML = stepsHTML(); };
      $('#addstep', dlg).addEventListener('click', () => { steps.push({ id: uid(), text: '', due: '', done: false }); redraw(); const inputs = $$('[data-stext]', list); if (inputs.length) inputs[inputs.length - 1].focus(); });
      list.addEventListener('input', (e) => {
        const el = e.target;
        if (el.dataset.stext != null) steps[+el.dataset.stext].text = el.value;
        if (el.dataset.sdue != null) steps[+el.dataset.sdue].due = el.value;
      });
      list.addEventListener('change', (e) => {
        const el = e.target;
        if (el.dataset.sdone != null) steps[+el.dataset.sdone].done = el.checked;
      });
      list.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sdel]');
        if (b) { steps.splice(+b.dataset.sdel, 1); redraw(); }
      });
      const del = $('#deltask', dlg);
      if (del) del.addEventListener('click', () => {
        DB.tasks = DB.tasks.filter((x) => x.id !== t.id);
        close(); saveRender('tasks'); toast('Task deleted');
      });
    },
    onSubmit: (data) => {
      const title = data.title.trim();
      if (!title) { toast('A task needs a title.', 'bad'); return false; }
      Object.assign(t, {
        title, due: data.due || '', link: data.link.trim(), notes: data.notes,
        course: data.course || '', status: data.status, progress: Number(data.progress) || 0,
        project: data.project == null ? (t.project || '') : data.project,
        goal: data.goal == null ? (t.goal || '') : data.goal,
        area: data.area == null ? (t.area || '') : data.area,
        steps: steps.filter((s) => s.text.trim()).map((s) => ({ ...s, text: s.text.trim() })),
        repeat: data.rev ? {
          every: data.rev, interval: clamp(Number(data.rint) || 1, 1, 52),
          dom: data.rev === 'month' ? ((fromISO(data.due) || new Date()).getDate()) : 0,
        } : null,
        face,
      });
      // ticking a repeating task closed in the dialog rolls it forward too
      if (t.status === 'done' && rollRepeat(t)) toast(`Repeats — next one ${fmtDay(t.due).toLowerCase()}`);
      if (!existing) DB.tasks.push(t);
      saveRender('tasks');
    },
  });
}

function taskCard(t) {
  const p = taskProgress(t);
  const ns = nextStep(t);
  const due = t.due ? `<span class="pill ${dueClass(t.due)}">${esc(fmtDay(t.due))}</span>` : '';
  const course = t.course ? (DB.uni.courses.find((c) => c.id === t.course) || {}).name : '';
  return `<article class="kcard" data-task="${attr(t.id)}">
    <div class="kt">${esc(t.title)}</div>
    ${ns ? `<div class="next">next: ${esc(ns.text)}${ns.due ? ` · ${esc(relDays(ns.due))}` : ''}</div>` : ''}
    <div class="kmeta">
      ${due}
      ${p.total ? `<span class="pill">${p.done}/${p.total} steps</span>` : ''}
      ${repeatOf(t) ? `<span class="pill">↻ ${esc(repeatLabel(t))}</span>` : ''}
      ${course ? `<span class="pill accent">${esc(course)}</span>` : ''}
      ${t.link ? `<a class="pill" href="${attr(t.link)}" target="_blank" rel="noopener" data-stop>link ↗</a>` : ''}
    </div>
    <div class="bar" style="margin-top:8px"><i style="width:${Math.round(p.ratio * 100)}%"></i></div>
    <div class="kbtns">
      <button class="btn ghost sm" data-move="-1" title="Move left">←</button>
      <button class="btn ghost sm" data-move="1" title="Move right">→</button>
    </div>
  </article>`;
}

function renderTasks(view, r) {
  const face = r.face;
  topbar(face === 'work' ? 'Tasks' : `${faceName(face)} tasks`, {
    actions: `<button class="btn primary" id="newtask">+ New task</button>`,
  });
  const mine = DB.tasks.filter((t) => t.face === face);
  view.innerHTML = `<div class="kanban">${STATUSES.map(([id, label]) => {
    const list = mine.filter((t) => (t.status || 'todo') === id)
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    return `<div class="kcol" data-col="${id}">
      <header><h3>${label}</h3><span class="mini num">${list.length}</span></header>
      <div class="cards">${list.map(taskCard).join('') ||
        `<div class="empty" style="padding:14px">${id === 'todo' ? 'Nothing queued. Hit <b>+ New task</b> to add the first one.' : id === 'doing' ? 'Nothing in flight — move a card here with →.' : 'Finished work lands here.'}</div>`}</div>
    </div>`;
  }).join('')}</div>`;

  $('#newtask').addEventListener('click', () => taskDialog(null, face));
  view.addEventListener('click', (e) => {
    const move = e.target.closest('[data-move]');
    const card = e.target.closest('[data-task]');
    if (!card) return;
    const t = taskById(card.dataset.task);
    if (!t) return;
    if (e.target.closest('[data-stop]')) return;
    if (move) {
      e.stopPropagation();
      const order = STATUSES.map((s) => s[0]);
      const i = clamp(order.indexOf(t.status || 'todo') + Number(move.dataset.move), 0, 2);
      t.status = order[i];
      if (t.status === 'done' && rollRepeat(t)) toast(`Done — back ${fmtDay(t.due).toLowerCase()}`);
      saveRender('tasks');
      return;
    }
    taskDialog(t, face);
  });
}
PAGES['work/tasks'] = renderTasks;
PAGES['uni/tasks'] = renderTasks;

/* ------------------------------------------------- 5b. work overview + 1-1s */

const KINDS = [['note', 'Note'], ['feedback', 'Feedback'], ['task_me', 'Task for me'], ['task_them', 'Task for them']];
const teacherById = (id) => DB.teachers.find((t) => t.id === id);
const activeTeachers = () => DB.teachers.filter((t) => !t.left);

function lastOneOnOne(t) {
  const dates = (t.entries || []).map((e) => e.date).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : null;
}
function staleness(t) {
  const last = lastOneOnOne(t);
  if (!last) return null;
  return daysBetween(fromISO(last), new Date());
}
function openTasks(t, kind) {
  return (t.entries || []).filter((e) => e.kind === kind && !e.done);
}
/** Who a journal entry belongs to — the month view shows entries from several
 *  teachers at once, so a row cannot assume its teacher the way a journal can. */
function findEntry(id) {
  for (const t of DB.teachers) {
    const e = (t.entries || []).find((x) => x.id === id);
    if (e) return { t, e };
  }
  return null;
}
const KIND_PILL = { note: '', feedback: 'accent', task_me: 'warn', task_them: '' };
/** One journal entry, identical on a teacher's page and in the month view. */
function entryHTML(e) {
  const task = e.kind === 'task_me' || e.kind === 'task_them';
  return `<div class="entry" data-entry="${attr(e.id)}">
    ${task ? `<label><input type="checkbox" data-done${e.done ? ' checked' : ''}></label>`
      : `<span class="pill ${KIND_PILL[e.kind] || ''}" style="align-self:flex-start">${esc(kindLabel(e.kind))}</span>`}
    <div class="body ${e.done ? 'done-text' : ''}">${esc(e.text)}
      ${e.kind === 'task_me' ? '<span class="pill warn" style="margin-left:6px">for me</span>'
        : e.kind === 'task_them' ? '<span class="pill" style="margin-left:6px">for them</span>' : ''}</div>
    <button class="btn danger sm del" data-del>✕</button>
  </div>`;
}
function greeting() {
  const h = new Date().getHours();
  const name = (DB.settings.name || '').trim();
  const part = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

function renderWorkOverview(view) {
  const deadlines = deadlineRows('work');
  const overdue = deadlines.filter((d) => daysUntil(d.due) < 0);
  const dueToday = deadlines.filter((d) => daysUntil(d.due) === 0);
  const week = deadlines.filter((d) => { const n = daysUntil(d.due); return n > 0 && n <= 7; });
  const owed = DB.teachers.flatMap((t) => openTasks(t, 'task_me').map((e) => ({ t, e })));
  const waiting = DB.teachers.flatMap((t) => openTasks(t, 'task_them').map((e) => ({ t, e })));
  const active = activeTeachers();
  const stale = active.map((t) => ({ t, days: staleness(t) }))
    .sort((a, b) => (b.days == null ? 1e6 : b.days) - (a.days == null ? 1e6 : a.days));
  const cold = stale.filter((x) => x.days == null || x.days > 21);
  const recentNotes = [...DB.notes].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || ''))).slice(0, 5);
  const live = liveProjects();
  const offTrack = live.filter((x) => x.health !== 'on');
  const lateMs = overdueMilestones();
  const mtSoon = upcomingMeetings(7).filter((m) => m.date >= todayISO());
  const mtOpen = openMeetingActions();

  // exam medians across every uploaded week — the department's pulse
  const pool = allExamRecords();
  const weeks = [...new Set(pool.map((r) => r.week))].sort();
  const medians = weeks.map((w) => round(median(pool.filter((r) => r.week === w).map((r) => r.score)), 1));
  const scale = pool.length ? detectScale(pool) : null;
  const lastMed = medians[medians.length - 1];
  const prevMed = medians.length > 1 ? medians[medians.length - 2] : null;

  const lines = [];
  if (overdue.length) lines.push({ kind: 'bad', html: `<b>${overdue.length}</b> overdue` });
  if (dueToday.length) lines.push({ kind: 'warn', html: `<b>${dueToday.length}</b> due today` });
  if (owed.length) lines.push({ kind: '', html: `<b>${owed.length}</b> you owe teachers` });
  if (cold.length) lines.push({ kind: 'warn', html: `<b>${cold.length}</b> unseen for 3+ weeks` });
  if (offTrack.length) lines.push({ kind: 'bad', html: `<b>${offTrack.length}</b> project${offTrack.length === 1 ? '' : 's'} not on track` });
  if (lateMs.length) lines.push({ kind: 'warn', html: `<b>${lateMs.length}</b> milestone${lateMs.length === 1 ? '' : 's'} past its date` });
  if (mtSoon.length) lines.push({ kind: '', html: `<b>${mtSoon.length}</b> meeting${mtSoon.length === 1 ? '' : 's'} this week` });
  if (!lines.length) lines.push({ kind: 'good', html: DB.teachers.length ? 'Nothing overdue — a clear desk.' : 'Empty desk. Add a teacher to begin.' });

  topbar(' ');
  $('#topbar').innerHTML = '';

  view.innerHTML = `
    ${hero(greeting(), new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), lines,
      `${actBtn('Quick note', 'quicknote')}${actBtn('+ Task', 'newtask')}${actBtn('Upload CSV', 'upload')}
       <button class="btn sm ghost" data-act="palette" title="Ctrl+K">⌘K search</button>`)}

    <div class="stats">
      ${statBox(overdue.length, 'overdue', overdue.length ? `<div class="delta down">needs today</div>` : `<div class="delta up">all clear</div>`)}
      ${statBox(week.length + dueToday.length, 'due this week')}
      ${statBox(owed.length, 'tasks I owe', waiting.length ? `<div class="delta flat">${waiting.length} waiting on them</div>` : '')}
      ${statBox(live.length, 'live projects', offTrack.length ? `<div class="delta down">${offTrack.length} not on track</div>`
        : live.length ? `<div class="delta up">all on track</div>` : '')}
      ${scale
        ? statBox(lastMed + scale.unit, 'latest exam median',
            `<div class="spark-wrap">${sparkline(medians)}${(() => {
            if (prevMed == null) return '';
            const d = round(lastMed - prevMed, 1);
            if (!d) return `<span class="delta flat">level</span>`;
            return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>`;
          })()}</div>`)
        : statBox(DB.datasets.length, 'datasets loaded', `<div class="delta flat">upload a week</div>`)}
    </div>

    ${live.length || mtSoon.length || mtOpen.length ? `<div class="grid g-side">
      ${panel('Projects', live.length ? `<div class="pjgrid">${live.slice(0, 4).map(projectCard).join('')}</div>`
        : emptyState('No live projects', 'Work that runs longer than a conversation belongs on the board.',
          `<button class="btn sm" data-goto="work/projects">Open projects</button>`),
        { actions: `<button class="btn sm ghost" data-goto="work/projects">All projects</button>`,
          sub: lateMs.length ? `${lateMs.length} milestone${lateMs.length === 1 ? '' : 's'} past its date` : '' })}

      ${panel('Meetings', mtSoon.length || mtOpen.length ? `<div class="list">
        ${mtSoon.slice(0, 4).map((m) => `<div class="list-row click" data-goto="work/meetings/${attr(m.id)}">
          <div class="grow"><div class="t trunc">${esc(m.title || meetingKindLabel(m.kind))}</div>
            <div class="m">${esc(meetingKindLabel(m.kind))}${m.time ? ' · ' + esc(m.time) : ''}</div></div>
          <span class="pill ${dueClass(m.date)}">${esc(fmtDay(m.date))}</span></div>`).join('')}
        ${mtOpen.slice(0, 4).map(({ m, a }) => `<div class="list-row click" data-goto="work/meetings/${attr(m.id)}">
          <div class="grow"><div class="t trunc">${esc(a.text)}</div>
            <div class="m">${a.owner ? esc(a.owner) + ' · ' : ''}${esc(fmtDate(m.date))}</div></div>
          <span class="pill ${a.due ? dueClass(a.due) : 'warn'}">${a.due ? esc(relDays(a.due)) : 'open'}</span></div>`).join('')}
      </div>` : emptyState('Nothing in the diary', 'Log a department or management meeting and its decisions stay with it.'),
        { flush: true, actions: `<button class="btn sm ghost" data-goto="work/meetings">All meetings</button>`,
          sub: mtOpen.length ? `${mtOpen.length} open action${mtOpen.length === 1 ? '' : 's'}` : '' })}
    </div>` : ''}

    <div class="grid g-side">
      ${panel('Today', (overdue.length || dueToday.length) ? `<div class="list">${
        [...overdue, ...dueToday].slice(0, 10).map((d) => `<div class="list-row click" data-open-task="${attr(d.id)}">
          <div class="grow"><div class="t trunc">${esc(d.label)}</div><div class="m">${d.kind === 'step' ? 'step' : 'final deadline'}</div></div>
          <span class="pill ${dueClass(d.due)}">${esc(relDays(d.due))}</span></div>`).join('')
      }</div>` : emptyState('Nothing due today', 'Overdue work and today’s deadlines land here first.',
          actBtn('Add a task', 'newtask')), { flush: true, sub: overdue.length ? `${overdue.length} overdue` : '' })}

      ${panel('This week', week.length ? `<div class="list">${week.slice(0, 8).map((d) => `
        <div class="list-row click" data-open-task="${attr(d.id)}">
          <div class="grow"><div class="t trunc">${esc(d.label)}</div><div class="m">${d.kind === 'step' ? 'step' : 'final deadline'}</div></div>
          <span class="pill ${dueClass(d.due)}">${esc(fmtDay(d.due))}</span></div>`).join('')}</div>`
        : emptyState('Clear week', 'Nothing due in the next seven days.', actBtn('Add a task', 'newtask')), { flush: true })}
    </div>

    ${panel(`Teachers · ${active.length}`, active.length ? `<div class="tgrid">${stale.map(({ t, days }) => {
      const tone = days == null ? 'bad' : days > 21 ? 'bad' : days > 14 ? 'warn' : 'ok';
      const me = openTasks(t, 'task_me').length;
      const them = openTasks(t, 'task_them').length;
      return `<div class="tcard tone-${tone}" data-teacher="${attr(t.id)}">
        <div class="tname trunc">${esc(t.name)}</div>
        <div class="tmeta trunc">${esc(t.teaches || 'no subject set')}</div>
        <div class="tfoot">
          <span class="pill ${tone}">${days == null ? 'never met' : days + 'd ago'}</span>
          ${me ? `<span class="pill warn">${me} for me</span>` : ''}
          ${them ? `<span class="pill">${them} for them</span>` : ''}
        </div></div>`;
    }).join('')}</div>` : emptyState('No teachers yet',
      'Add one — you only need a name. Journals, tasks and exam attribution build from there.',
      actBtn('Add a teacher', 'addteacher')),
      { sub: cold.length ? `${cold.length} need a 1-1` : 'sorted by how long since a 1-1' })}

    <div class="grid g-side">
      ${panel('I owe them', owed.length ? `<div class="list">${owed.slice(0, 8).map(({ t, e }) => `
        <div class="list-row click" data-teacher="${attr(t.id)}"><div class="grow">
          <div class="t trunc">${esc(e.text)}</div><div class="m">${esc(t.name)}${e.date ? ' · ' + esc(fmtDay(e.date)) : ''}</div></div>
        <span class="pill warn">open</span></div>`).join('')}</div>`
        : emptyState('Nothing outstanding', 'Tasks you take on in a 1-1 appear here until you tick them off.'), { flush: true })}

      ${panel('Recent notes', recentNotes.length ? `<div class="list">${recentNotes.map((n) => `
        <div class="list-row click" data-note="${attr(n.id)}"><div class="grow"><div class="t trunc">${esc(n.title)}</div>
        <div class="m trunc">${esc(n.path || 'vault root')}</div></div>
        <span class="m">${esc(n.updated ? fmtDay(n.updated) : '')}</span></div>`).join('')}</div>`
        : emptyState('Vault is empty', 'Capture something — it takes one line.', actBtn('Quick note', 'quicknote')), { flush: true })}
    </div>

    ${panel('Reports', DB.datasets.length ? `<div class="list">${DB.datasets.slice(0, 5).map((d) => `
      <div class="list-row click" data-report="${attr(d.id)}"><div class="grow"><div class="t trunc">${esc(d.name)}</div>
      <div class="m">${esc(d.kind)}${d.week ? ' · ' + esc(d.week) : ''} · ${d.rows.length} rows</div></div>
      <span class="pill">open</span></div>`).join('')}</div>`
      : emptyState('No CSVs yet', 'Drop the weekly exam export or the monthly survey and the engine does the rest.',
        actBtn('Go to Reports', 'upload')), { flush: true })}`;

  const acts = {
    quicknote: quickNoteDialog,
    newtask: () => taskDialog(null, 'work'),
    upload: () => go('work/reports'),
    palette: () => openPalette(),
    addteacher: () => go('work/teachers'),
  };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, 'work'); }, view);
  on('[data-note]', 'click', (e, el) => go(`shared/notes/${el.dataset.note}`), view);
  on('[data-report]', 'click', (e, el) => go(`work/reports/${el.dataset.report}`), view);
  on('[data-project]', 'click', (e, el) => go(`work/projects/${el.dataset.project}`), view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
}
PAGES['work/overview'] = renderWorkOverview;

function quickNoteDialog() {
  openDialog({
    title: 'Quick note',
    submitLabel: 'File it',
    body: `<label class="f"><span>First line becomes the title</span><textarea name="text" rows="8" placeholder="Type…"></textarea></label>
      <label class="f"><span>Folder</span><input name="path" value="Inbox" list="folderlist"></label>${folderDatalist()}`,
    onSubmit: (d) => {
      const text = (d.text || '').trim();
      if (!text) return false;
      const [first, ...rest] = text.split('\n');
      const note = createNote({ title: first.slice(0, 90), path: (d.path || 'Inbox').trim(), body: rest.join('\n').trim() });
      toast('Filed into ' + (note.path || 'vault root'));
      render();
    },
  });
}

/* ---- 1-1s list ---- */

/* ---- 1-1s: the team at a glance ---------------------------------------- */

const STOP = new Set(`a an and are as at be been but by can could did do does for from had has have he her
him his how i if in into is it its me my not of on one or our out she so some than that the their them then
there these they this to too up was we were what when which who will with would you your about after again
also any because before being between both during each few more most other over same such only very also
his her
students student teacher teachers class classes group groups lesson lessons
problem problems topic topics thing things session sessions talked talk
first second third` .split(/\s+/).filter(Boolean));

/** Words and phrases that turn up in more than one teacher's journal.
 *  A signal worth a look, not an analysis — it is frequency, nothing cleverer. */
function journalThemes(teachers, min = 2) {
  const seen = new Map(); // term -> { count, who:Set }
  teachers.forEach((t) => {
    const words = (t.entries || []).map((e) => e.text).join(' ')
      .toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
      .filter((w) => w.length > 4 && !STOP.has(w));
    const terms = [...words];
    for (let i = 0; i < words.length - 1; i++) terms.push(words[i] + ' ' + words[i + 1]);
    terms.forEach((term) => {
      const rec = seen.get(term) || { count: 0, who: new Set() };
      rec.count++; rec.who.add(t.name);
      seen.set(term, rec);
    });
  });
  return [...seen.entries()]
    .filter(([, r]) => r.who.size >= min)
    .map(([term, r]) => ({ term, count: r.count, who: [...r.who] }))
    .sort((a, b) => b.who.length - a.who.length || b.count - a.count || a.term.localeCompare(b.term))
    // a phrase beats the words inside it: keep every bigram, drop any single word
    // that one of them already contains
    .filter((x, i, all) => x.term.includes(' ')
      || !all.some((y) => y.term.includes(' ') && y.term.split(' ').includes(x.term)))
    .slice(0, 10);
}

/** Every open task across every journal, both directions. */
function teamOpenItems() {
  return DB.teachers.flatMap((t) => (t.entries || [])
    .filter((e) => (e.kind === 'task_me' || e.kind === 'task_them') && !e.done)
    .map((e) => ({ t, e })))
    .sort((a, b) => String(a.e.date).localeCompare(String(b.e.date)));
}

function renderTeachers(view, r) {
  if (/^\d{4}-\d{2}$/.test(r.param)) return renderMonthSessions(view, r.param);
  if (r.param) return renderTeacherPage(view, r);
  topbar('1-1s', { actions: `<button class="btn primary" id="addteacher">+ Teacher</button>` });

  const activeT = activeTeachers();
  const entries = DB.teachers.reduce((n, t) => n + (t.entries || []).length, 0);
  const open = teamOpenItems();
  const overdue = activeT.filter((t) => { const d = staleness(t); return d == null || d > 21; })
    .sort((a, b) => (staleness(b) ?? 1e6) - (staleness(a) ?? 1e6));
  const themes = journalThemes(DB.teachers);
  const lines = [];
  if (overdue.length) lines.push({ kind: 'warn', html: `<b>${overdue.length}</b> overdue for a conversation` });
  if (open.length) lines.push({ kind: '', html: `<b>${open.length}</b> open item${open.length === 1 ? '' : 's'}` });
  if (!lines.length && activeT.length) lines.push({ kind: 'good', html: 'Everyone seen inside three weeks.' });

  const rows = (list) => list.map((t) => {
    const days = staleness(t);
    const me = openTasks(t, 'task_me').length;
    const them = openTasks(t, 'task_them').length;
    return `<div class="list-row click" data-teacher="${attr(t.id)}">
      <div class="grow"><div class="t">${esc(t.name)}</div>
        <div class="m">${esc(t.teaches || 'no subject set')}${(t.groups || []).length ? ' · ' + esc((t.groups || []).join(', ')) : ''}</div></div>
      ${me ? `<span class="pill warn">${me} for me</span>` : ''}
      ${them ? `<span class="pill">${them} for them</span>` : ''}
      <span class="pill ${days == null ? 'warn' : days > 21 ? 'bad' : days > 14 ? 'warn' : 'ok'}">${days == null ? 'never met' : days + 'd ago'}</span>
    </div>`;
  }).join('');

  const active = [...activeT].sort((a, b) => (staleness(b) ?? 1e6) - (staleness(a) ?? 1e6));
  const former = DB.teachers.filter((t) => t.left);

  const thisMonthSittings = monthSittings(monthKey(new Date()));
  view.innerHTML = `
    ${DB.teachers.length ? hero('The team', `${faceName('work')} · one-to-ones`, lines) : ''}

    ${DB.teachers.length ? panel('By month', monthStripHTML(''), {
      sub: thisMonthSittings ? `${thisMonthSittings} this month — open a month to read every conversation in it`
        : 'Open a month to read every conversation in it',
      actions: `<a class="btn sm" href="${href(`work/teachers/${monthKey(new Date())}`)}">This month</a>`,
    }) : ''}

    ${DB.teachers.length ? `<div class="stats">
      ${statBox(activeT.length, 'teachers', former.length ? `<div class="delta flat">${former.length} former</div>` : '')}
      ${statBox(entries, 'journal entries')}
      ${statBox(overdue.length, 'overdue for a 1-1', overdue.length ? `<div class="delta down">over three weeks</div>` : `<div class="delta up">all current</div>`)}
      ${statBox(open.length, 'open items')}
    </div>` : ''}

    ${overdue.length ? panel('Needs a conversation', `<div class="list">${overdue.map((t) => {
      const d = staleness(t);
      return `<div class="list-row click" data-teacher="${attr(t.id)}">
        <div class="grow"><div class="t">${esc(t.name)}</div>
          <div class="m">${esc(t.teaches || 'no subject set')}${d == null ? '' : ` · last seen ${esc(fmtDate(lastOneOnOne(t)))}`}</div></div>
        <span class="pill bad">${d == null ? 'never met' : d + 'd ago'}</span></div>`;
    }).join('')}</div>`, { flush: true, sub: 'Nobody should go past three weeks' }) : ''}

    ${open.length ? panel('Open with teachers', `<div class="list">${open.map(({ t, e }) => `
      <div class="list-row click" data-teacher="${attr(t.id)}">
        <span class="pill ${e.kind === 'task_me' ? 'warn' : ''}">${e.kind === 'task_me' ? 'me' : 'them'}</span>
        <div class="grow"><div class="t">${esc(e.text)}</div>
          <div class="m">${esc(t.name)}${e.date ? ' · ' + esc(fmtDate(e.date)) : ''}</div></div>
        ${e.date ? `<span class="pill">${esc(relDays(e.date))}</span>` : ''}</div>`).join('')}</div>`,
      { flush: true, sub: 'Agreed in a 1-1 and not yet ticked' }) : ''}

    ${themes.length ? panel('Recurring across journals', `<div class="wrap">${themes.map((x) => `
      <span class="pill${x.who.length >= 3 ? ' accent' : ''}" title="${attr(x.who.join(', '))}">${esc(x.term)}
        <span class="num mut">${x.who.length}</span></span>`).join('')}</div>
      <p class="mini mut" style="margin:12px 0 0">Words and phrases appearing in more than one teacher's journal, with how many
      journals each turns up in. Frequency only — a signal worth a look, not an analysis.</p>`,
      { sub: 'What keeps coming up' }) : ''}

    ${panel(`Teachers · ${active.length}`, active.length ? `<div class="list">${rows(active)}</div>`
      : emptyState('No teachers yet', 'Add one — you only need a name. Journals, tasks and exam attribution build up from there.'), { flush: true })}
    ${former.length ? `<details class="panel"><summary style="padding:12px 0;cursor:pointer">Former teachers · ${former.length}</summary>
      <div class="list">${rows(former)}</div></details>` : ''}`;

  $('#addteacher').addEventListener('click', () => openDialog({
    title: 'Add teacher',
    body: `<label class="f"><span>Name</span><input name="name" placeholder="Full name"></label>
      <label class="f"><span>What they teach (optional)</span><input name="teaches" placeholder="e.g. SAT English"></label>`,
    onSubmit: (d) => {
      const name = d.name.trim();
      if (!name) return false;
      DB.teachers.push({ id: uid(), name, teaches: d.teaches.trim(), groups: [], joined: '', left: '', entries: [] });
      saveRender('teachers');
    },
  }));
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
}
PAGES['work/teachers'] = renderTeachers;

/* ---- 1-1s: a month at a time ---- */

/** Every month from the first journal entry to this one, with no gaps: a month
 *  nobody was seen in is exactly the month worth noticing. */
function journalMonths() {
  const months = DB.teachers.flatMap((t) => (t.entries || [])
    .map((e) => String(e.date || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m))).sort();
  const now = monthKey(new Date());
  const first = months[0] && months[0] < now ? months[0] : now;
  const out = [];
  const [y, m] = first.split('-').map(Number);
  for (let i = 0; i < 120; i++) {
    const k = monthKey(new Date(y, m - 1 + i, 1));
    out.push(k);
    if (k >= now) break;
  }
  return out;
}
/** How many 1-1s were held in a month — sittings, not entries. */
const monthSittings = (mk) => sum(DB.teachers.map((t) => new Set((t.entries || [])
  .filter((e) => String(e.date || '').startsWith(mk)).map((e) => e.date)).size));

/** Who was seen in a month and everything that came out of it, earliest first. */
function monthSessions(mk) {
  return DB.teachers.map((t) => {
    const entries = (t.entries || []).filter((e) => String(e.date || '').startsWith(mk))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return { t, entries, dates: [...new Set(entries.map((e) => e.date))].sort() };
  }).filter((x) => x.entries.length)
    .sort((a, b) => String(a.dates[0]).localeCompare(String(b.dates[0])) || String(a.t.name).localeCompare(String(b.t.name)));
}

/** The row of months that runs along the top of both 1-1 views. */
function monthStripHTML(current) {
  const months = journalMonths();
  const now = monthKey(new Date());
  const years = new Set(months.map((m) => m.slice(0, 4)));
  return `<div class="mstrip">${months.map((m) => {
    const n = monthSittings(m);
    return `<a class="mchip${m === current ? ' on' : ''}${m === now ? ' now' : ''}" href="${href(`work/teachers/${m}`)}">
      ${esc(monthShort(m))}${years.size > 1 ? ` <span class="my">${esc(m.slice(2, 4))}</span>` : ''}
      ${n ? `<span class="num">${n}</span>` : ''}</a>`;
  }).join('')}</div>`;
}

function renderMonthSessions(view, mk) {
  const p = reportPeriod(mk);
  const rows = monthSessions(mk);
  const roster = reportRoster(p);
  const seen = new Set(rows.map((x) => x.t.id));
  const missed = roster.filter((t) => !seen.has(t.id));
  const sittings = sum(rows.map((x) => x.dates.length));
  const tasks = rows.flatMap((x) => x.entries.filter((e) => e.kind === 'task_me' || e.kind === 'task_them'));
  const prev = shiftPeriod(p, -1);
  const next = shiftPeriod(p, 1);
  const hasNext = `${next}-01` <= todayISO();

  topbar(deptMonthName(mk), {
    crumb: `<a href="${href('work/teachers')}">1-1s</a> · by month`,
    actions: `<a class="btn sm" href="${href(`work/teachers/${prev}`)}">◀</a>
      ${hasNext ? `<a class="btn sm" href="${href(`work/teachers/${next}`)}">▶</a>`
        : `<span class="btn sm" aria-disabled="true">▶</span>`}
      <a class="btn primary" href="${href(`work/brief/${mk}`)}">Report for this month</a>`,
  });

  const lines = [];
  if (sittings) lines.push({ kind: '', html: `<b>${sittings}</b> one-to-one${sittings === 1 ? '' : 's'} with <b>${rows.length}</b> teacher${rows.length === 1 ? '' : 's'}` });
  if (missed.length) lines.push({ kind: 'warn', html: `<b>${missed.length}</b> not seen this month` });
  if (!sittings) lines.push({ kind: 'bad', html: 'Nobody was seen this month.' });

  view.innerHTML = `
    ${monthStripHTML(mk)}
    ${hero(deptMonthName(mk), `${faceName('work')} · one-to-ones`, lines)}

    <div class="stats">
      ${statBox(sittings, 'one-to-ones held')}
      ${statBox(`${rows.length}/${roster.length}`, 'teachers seen',
        roster.length ? `<div class="delta flat">${Math.round((rows.length / roster.length) * 100)}% of the department</div>` : '')}
      ${statBox(sum(rows.map((x) => x.entries.length)), 'journal entries')}
      ${statBox(tasks.length, 'actions set',
        tasks.length ? `<div class="delta ${tasks.every((e) => e.done) ? 'up' : 'flat'}">${tasks.filter((e) => e.done).length} closed</div>` : '')}
    </div>

    ${rows.map((x) => panel(x.t.name, x.dates.map((d) => `
      <div class="daygroup">
        <h4>${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }))}</h4>
        ${x.entries.filter((e) => e.date === d).map(entryHTML).join('')}
      </div>`).join(''), {
      sub: `${x.t.teaches || 'no subject set'} · ${x.dates.length} session${x.dates.length === 1 ? '' : 's'} · ${x.entries.length} entr${x.entries.length === 1 ? 'y' : 'ies'}`,
      actions: `<a class="btn sm" href="${href(`work/teachers/${x.t.id}`)}">Open journal</a>`,
      flush: true,
    })).join('')}

    ${rows.length ? '' : emptyState(`No 1-1 in ${deptMonthName(mk)}`,
      'Nothing was logged against any teacher this month. Open a journal and the entry files itself under the date you pick.',
      `<a class="btn primary" href="${href('work/teachers')}">Go to the team</a>`)}

    ${missed.length ? panel(`Not seen in ${deptMonthName(mk)} · ${missed.length}`, `<div class="list">${missed.map((t) => {
      // As that month saw it: a 1-1 held afterwards is not an answer to missing one then.
      const before = (t.entries || []).map((e) => e.date).filter((d) => d && d < p.from).sort().slice(-1)[0];
      const after = (t.entries || []).map((e) => e.date).filter((d) => d && d > p.to).sort()[0];
      return `<div class="list-row click" data-teacher="${attr(t.id)}">
        <div class="grow"><div class="t">${esc(t.name)}</div>
          <div class="m">${esc(t.teaches || 'no subject set')}${after ? ` · next seen ${esc(fmtDate(after))}` : ''}</div></div>
        <span class="pill ${before ? 'warn' : 'bad'}">${before ? `last seen ${esc(fmtDate(before))}` : 'no 1-1 before this'}</span></div>`;
    }).join('')}</div>`, { flush: true }) : ''}`;

  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
  view.addEventListener('click', (e) => {
    const row = e.target.closest('[data-entry]');
    if (!row || !e.target.closest('[data-del]')) return;
    const hit = findEntry(row.dataset.entry);
    if (!hit) return;
    confirmDialog('Delete entry', hit.e.text.slice(0, 120), () => {
      hit.t.entries = hit.t.entries.filter((x) => x.id !== hit.e.id);
      saveRender('teachers');
    });
  });
  view.addEventListener('change', (e) => {
    const row = e.target.closest('[data-entry]');
    if (!row || !e.target.matches('[data-done]')) return;
    const hit = findEntry(row.dataset.entry);
    if (hit) { hit.e.done = e.target.checked; save('teachers'); render(); }
  });
}

/* ---- 1-1s: one teacher's journal ---- */
function renderTeacherPage(view, r) {
  const t = teacherById(r.param);
  if (!t) { view.innerHTML = emptyState('Teacher not found', 'They may have been deleted. Go back to the 1-1s list.'); return; }
  if (!Array.isArray(t.entries)) t.entries = [];

  const days = staleness(t);
  const me = openTasks(t, 'task_me');
  const them = openTasks(t, 'task_them');

  const myCss = cssFor(t.id);
  const lastCss = myCss.slice(-1)[0] || null;
  const myExams = examsFor(t.id);
  const myPool = poolPassRate(myExams);
  const myObs = allObsFor(t.id);
  const myGroups = groupsFor(t.id);

  topbar(t.name, {
    crumb: `<a href="${href('work/teachers')}">1-1s</a> · ${esc(t.teaches || 'no subject set')}${t.left ? ' · former' : ''}`,
    actions: `<button class="btn sm ghost" id="tobs">+ Observation</button>
      <button class="btn sm ghost" id="texam">+ Exam result</button>
      <button class="btn sm" id="tcss">+ CSS</button>
      <button class="btn" id="editteacher">Edit</button>`,
  });

  // Latest day first, but within a day the order they were written — that order
  // is the narrative of the conversation, and ids are random, so never sort by them.
  const entries = [...t.entries].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const byDate = {};
  entries.forEach((e) => { (byDate[e.date || 'undated'] = byDate[e.date || 'undated'] || []).push(e); });

  view.innerHTML = `
    <div class="stats">
      ${statBox(days == null ? '—' : days + 'd', 'since last 1-1', days != null && days > 21 ? `<div class="delta down">over three weeks</div>` : '')}
      ${statBox(me.length, 'open tasks for me')}
      ${statBox(them.length, 'waiting on them')}
      ${statBox(t.entries.length, 'journal entries')}
    </div>

    <div class="stats">
      ${statBox(lastCss ? lastCss.rate + '%' : '—', 'latest CSS',
        lastCss ? `<div class="delta ${Number(lastCss.rate) >= cssStandard() ? 'up' : 'down'}">${esc(deptMonthName(lastCss.month))} · standard ${cssStandard()}%</div>`
          : `<div class="delta flat">nothing recorded</div>`)}
      ${statBox(myPool ? myPool.pct + '%' : '—', 'exam pass rate',
        myPool ? `<div class="delta flat">${myPool.passed} of ${myPool.sat} over ${myExams.length} sitting${myExams.length === 1 ? '' : 's'}</div>` : '')}
      ${statBox(myObs.filter((o) => o.done).length, 'observations',
        myObs.some((o) => !o.done) ? `<div class="delta flat">${myObs.filter((o) => !o.done).length} scheduled</div>` : '')}
      ${statBox(myGroups.length, 'groups',
        myGroups.length ? `<div class="delta flat">${esc(myGroups.map((g) => g.name).join(', ').slice(0, 34))}</div>` : '')}
    </div>

    ${myCss.length > 1 ? panel('CSS trend', `<div class="wrap" style="gap:18px;align-items:flex-end">
      ${sparkline(myCss.map((c) => Number(c.rate)), { w: 240, h: 54 })}
      <div class="wrap">${myCss.slice(-8).map((c) => `<span class="pill ${Number(c.rate) < cssStandard() ? 'bad' : 'ok'}"
        title="${attr(c.note || '')}">${esc(monthShort(c.month))} ${esc(String(c.rate))}%</span>`).join('')}</div>
    </div>`, { sub: `Against a ${cssStandard()}% standard` }) : ''}

    ${myExams.length ? panel('Exam results', `<div class="list">${myExams.map((e) => {
      const r = passRate(e);
      return `<div class="list-row click" data-exam="${attr(e.id)}">
        <div class="grow"><div class="t">${esc(fmtDate(e.date))}${e.group ? ' · ' + esc(e.group) : ''}</div>
          <div class="m">${e.passed} of ${e.sat} passed${Number(e.retake) ? ` · ${e.retake} retaking` : ''}${e.note ? ' · ' + esc(e.note.slice(0, 50)) : ''}</div></div>
        <span class="pill ${r >= 70 ? 'ok' : r >= 40 ? 'warn' : 'bad'}">${r}%</span></div>`;
    }).join('')}</div>`, { flush: true }) : ''}

    ${myObs.length ? panel('Class observations', `<div class="list">${myObs.map((o) => {
      const sc = obsScore(o);
      return `<div class="list-row click" data-obs="${attr(o.id)}">
        <div class="grow"><div class="t">${esc(fmtDate(o.date))}${o.group ? ' · ' + esc(o.group) : ''}${o.done ? '' : ' · scheduled'}</div>
          <div class="m">${o.notes ? esc(o.notes.slice(0, 80)) : OBS_CRITERIA.filter(([k]) => (o.scores || {})[k]).map(([k, l]) => `${l} ${o.scores[k]}`).join(' · ') || 'not scored'}</div></div>
        ${sc == null ? '' : `<span class="pill ${sc >= 4 ? 'ok' : sc >= 3 ? '' : 'bad'}">${sc} / 5</span>`}</div>`;
    }).join('')}</div>`, { flush: true }) : ''}

    ${panel('Capture', `
      <div class="wrap" style="margin-bottom:8px">
        <span class="seg" id="kindseg">${KINDS.map(([v, l], i) => `<button data-kind="${v}"${i === 0 ? ' aria-pressed="true"' : ''}>${l}</button>`).join('')}</span>
        <input type="date" id="entrydate" value="${attr(todayISO())}" style="width:160px">
      </div>
      <textarea id="entrytext" rows="3" placeholder="What happened, what was agreed… (Ctrl+Enter saves)"></textarea>
      <div class="wrap" style="margin-top:8px"><button class="btn primary" id="saveentry">Save entry</button>
      <span class="mini">Ctrl+Enter</span></div>`)}

    <div id="scorecard">${panel('Scorecard', `<div class="mini">Reading your uploaded datasets…</div>`)}</div>

    ${panel('Journal', entries.length ? Object.keys(byDate).sort().reverse().map((date) => `
      <div class="daygroup">
        <h4>${date === 'undated' ? 'Undated' : esc(fmtDate(date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }))}</h4>
        ${byDate[date].map(entryHTML).join('')}
      </div>`).join('') : emptyState('Empty journal', 'Capture the first note, feedback item or task above — it files itself under today.'), { flush: true })}`;

  let kind = 'note';
  on('#kindseg button', 'click', (e, b) => {
    kind = b.dataset.kind;
    $$('#kindseg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }, view);

  const addEntry = () => {
    const text = $('#entrytext').value.trim();
    if (!text) return;
    t.entries.push({ id: uid(), kind, text, date: $('#entrydate').value || todayISO(), done: false });
    $('#entrytext').value = '';
    saveRender('teachers');
  };
  $('#saveentry').addEventListener('click', addEntry);
  $('#entrytext').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); addEntry(); }
  });

  view.addEventListener('click', (e) => {
    const row = e.target.closest('[data-entry]');
    if (!row) return;
    const entry = t.entries.find((x) => x.id === row.dataset.entry);
    if (!entry) return;
    if (e.target.closest('[data-del]')) { t.entries = t.entries.filter((x) => x.id !== entry.id); saveRender('teachers'); }
  });
  view.addEventListener('change', (e) => {
    const row = e.target.closest('[data-entry]');
    if (row && e.target.matches('[data-done]')) {
      const entry = t.entries.find((x) => x.id === row.dataset.entry);
      if (entry) { entry.done = e.target.checked; save('teachers'); render(); }
    }
  });

  $('#editteacher').addEventListener('click', () => editTeacherDialog(t));
  $('#tcss').addEventListener('click', () => cssDialog(cssAt(t.id, monthKey(new Date())), t.id));
  $('#texam').addEventListener('click', () => examResultDialog(null, t.id));
  $('#tobs').addEventListener('click', () => observationDialog(null, t.id));
  on('[data-exam]', 'click', (e, el) => { const x = examRows().find((y) => y.id === el.dataset.exam); if (x) examResultDialog(x); }, view);
  on('[data-obs]', 'click', (e, el) => {
    const x = obsRows().find((y) => y.id === el.dataset.obs);
    if (x) observationDialog(x); else go('work/qa');   // QA write-ups are edited on the plan
  }, view);

  // scorecard is derived from potentially large datasets — do it off the paint path
  setTimeout(() => {
    const host = $('#scorecard');
    if (!host) return;
    try { host.innerHTML = teacherScorecardHTML(t); }
    catch (err) { host.innerHTML = panel('Scorecard', emptyState('Could not read the datasets', String(err.message || err))); }
  }, 0);
}

function editTeacherDialog(t) {
  openDialog({
    title: 'Edit teacher',
    body: `
      <label class="f"><span>Name</span><input name="name" value="${attr(t.name)}"></label>
      <label class="f"><span>What they teach</span><input name="teaches" value="${attr(t.teaches || '')}"></label>
      <div class="row">
        <label class="f"><span>Tier</span><select name="tier">
          <option value=""${t.tier ? '' : ' selected'}>— none —</option>
          ${[['1', 'Tier 1 — first month'], ['2', 'Tier 2 — months 2-3'], ['3', 'Tier 3 — 4+ months'], ['exp', 'Experienced']]
            .map(([v, l]) => `<option value="${v}"${t.tier === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label class="f"><span>Branch</span><input name="branch" value="${attr(t.branch || '')}" placeholder="Shaxriston, Drujba, Chilanzar, Online…"></label>
      </div>
      <details style="margin-top:10px"><summary class="mini b" style="cursor:pointer;padding:6px 0">ADMIN</summary>
        <label class="f"><span>Groups they teach (comma separated — used to attribute exam CSVs with no teacher column)</span>
          <input name="groups" value="${attr((t.groups || []).join(', '))}" placeholder="G-12A, Blue-2, evening group"></label>
        <div class="row">
          <label class="f"><span>Joined on</span><input name="joined" type="date" value="${attr(t.joined || '')}"></label>
          <label class="f"><span>Left on</span><input name="left" type="date" value="${attr(t.left || '')}"></label>
        </div>
        <p class="mini">Setting “Left on” archives them under Former teachers — the journal and their history stay.</p>
      </details>`,
    extraFooter: `<button type="button" class="btn danger left" id="delteacher">Delete for good</button>`,
    onOpen: (dlg, close) => {
      $('#delteacher', dlg).addEventListener('click', () => {
        close();
        confirmDialog('Delete teacher', `${t.name} and their whole journal will be removed. Archiving with “Left on” keeps the history instead.`, () => {
          DB.teachers = DB.teachers.filter((x) => x.id !== t.id);
          save('teachers'); go('work/teachers'); render();
        });
      });
    },
    onSubmit: (d) => {
      const name = d.name.trim();
      if (!name) return false;
      Object.assign(t, {
        name, teaches: d.teaches.trim(), tier: d.tier || '', branch: d.branch.trim(),
        groups: d.groups.split(',').map((s) => s.trim()).filter(Boolean),
        joined: d.joined || '', left: d.left || '',
      });
      saveRender('teachers');
    },
  });
}


/* ========================================================== 5c. department ==
   What running the department needs that a journal cannot hold: the CSS rate
   you quote in every 1-1, exam results per teacher, class observations, and
   which groups belong to whom.                                              */

const dept = () => DB.dept;
const cssRows = () => dept().css || [];
const examRows = () => dept().exams || [];
const obsRows = () => dept().observations || [];
const groupRows = () => dept().groups || [];
const cssStandard = () => Number(dept().standard) || 80;
/** The head of department's own words on a period — the only prose on the
 *  report the desk does not derive from the record. Keyed by period param. */
const commentary = (key) => String((dept().commentary || {})[key] || '').trim();

const OBS_CRITERIA = [
  ['engagement', 'Engagement'],
  ['explanation', 'Explaining the topic'],
  ['pacing', 'Pacing'],
  ['management', 'Classroom management'],
  ['materials', 'Use of materials'],
];

/** The last n month keys, oldest first. */
function lastMonths(n) {
  const out = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) out.push(monthKey(new Date(d.getFullYear(), d.getMonth() - i, 1)));
  return out;
}
const deptMonthName = (mk) => {
  const [y, m] = mk.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
const monthShort = (mk) => MONTHS[Number(mk.split('-')[1]) - 1].slice(0, 3);

/* ---- CSS ---- */
const cssFor = (tid) => cssRows().filter((c) => c.teacherId === tid).sort((a, b) => a.month.localeCompare(b.month));
const cssAt = (tid, mk) => cssRows().find((c) => c.teacherId === tid && c.month === mk);
const cssLatest = (tid) => cssFor(tid).slice(-1)[0] || null;
/** Department average for a month, across whoever has a figure. */
function cssMonthAvg(mk) {
  const vals = cssRows().filter((c) => c.month === mk).map((c) => Number(c.rate)).filter(Number.isFinite);
  return vals.length ? round(mean(vals), 1) : null;
}
const belowStandard = (tid) => { const c = cssLatest(tid); return c && Number(c.rate) < cssStandard(); };

/* ---- exams ---- */
const examsFor = (tid) => examRows().filter((e) => e.teacherId === tid).sort((a, b) => String(b.date).localeCompare(String(a.date)));
const passRate = (e) => (Number(e.sat) ? Math.round((Number(e.passed) / Number(e.sat)) * 100) : null);
/** Pass rate across a set of sittings, weighted by how many actually sat. */
function poolPassRate(list) {
  const sat = sum(list.map((e) => Number(e.sat) || 0));
  const passed = sum(list.map((e) => Number(e.passed) || 0));
  return sat ? { sat, passed, pct: Math.round((passed / sat) * 100) } : null;
}

/* ---- observations ---- */
const obsFor = (tid) => obsRows().filter((o) => o.teacherId === tid).sort((a, b) => String(b.date).localeCompare(String(a.date)));
const obsScore = (o) => {
  const vals = OBS_CRITERIA.map(([k]) => Number((o.scores || {})[k])).filter((v) => v >= 1);
  return vals.length ? round(mean(vals), 1) : null;
};
const obsPending = () => obsRows().filter((o) => !o.done).sort((a, b) => String(a.date).localeCompare(String(b.date)));

/* ---- groups ---- */
const groupsFor = (tid) => groupRows().filter((g) => g.teacherId === tid);
/** The teacher record keeps a flat list of group names so the CSV scorecard can
 *  still attribute group-only files. The register is the source of truth. */
function syncTeacherGroups() {
  DB.teachers.forEach((t) => {
    const names = groupsFor(t.id).map((g) => g.name);
    if (names.length) t.groups = names;
  });
}

/* ---- 1-1 coverage ---- */
/** Which months a teacher has at least one journal entry in. */
const sessionMonths = (t) => new Set((t.entries || []).map((e) => String(e.date || '').slice(0, 7)).filter(Boolean));
/** Share of the last n months in which every active teacher was seen at least once. */
function coverage(months) {
  const act = activeTeachers();
  if (!act.length) return { pct: 0, seen: 0, total: 0 };
  let seen = 0;
  act.forEach((t) => { const ms = sessionMonths(t); months.forEach((m) => { if (ms.has(m)) seen++; }); });
  const total = act.length * months.length;
  return { pct: total ? Math.round((seen / total) * 100) : 0, seen, total };
}

/* ---- dialogs ---- */

const teacherOptions = (sel) => activeTeachers()
  .map((t) => `<option value="${attr(t.id)}"${t.id === sel ? ' selected' : ''}>${esc(t.name)}</option>`).join('');

function cssDialog(existing, presetTeacher) {
  const c = existing || { id: uid(), teacherId: presetTeacher || (activeTeachers()[0] || {}).id || '',
    month: monthKey(new Date()), rate: '', note: '' };
  if (!activeTeachers().length) { toast('Add a teacher first.', 'bad'); return; }
  openDialog({
    title: existing ? 'Edit CSS rate' : 'Record a CSS rate',
    body: `
      <label class="f"><span>Teacher</span><select name="teacherId">${teacherOptions(c.teacherId)}</select></label>
      <div class="row">
        <label class="f"><span>Month</span><input name="month" type="month" value="${attr(c.month)}"></label>
        <label class="f"><span>CSS rate (%)</span><input name="rate" inputmode="decimal" value="${attr(c.rate)}" placeholder="e.g. 86"></label>
      </div>
      <label class="f"><span>Note</span><input name="note" value="${attr(c.note || '')}" placeholder="What drove it"></label>
      <p class="mini">The department standard is ${cssStandard()}% — anything under it is flagged. Change it on this page under Standard.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delcss">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delcss', dlg);
      if (del) del.addEventListener('click', () => {
        dept().css = cssRows().filter((x) => x.id !== c.id);
        close(); saveRender('dept');
      });
    },
    onSubmit: (d) => {
      const rate = Number(d.rate);
      if (!d.teacherId) { toast('Pick a teacher.', 'bad'); return false; }
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) { toast('CSS rate must be a number between 0 and 100.', 'bad'); return false; }
      if (!/^\d{4}-\d{2}$/.test(d.month)) { toast('Pick a month.', 'bad'); return false; }
      const clash = cssRows().find((x) => x.id !== c.id && x.teacherId === d.teacherId && x.month === d.month);
      if (clash) { toast('That teacher already has a figure for that month — edit it instead.', 'bad'); return false; }
      Object.assign(c, { teacherId: d.teacherId, month: d.month, rate, note: d.note.trim() });
      if (!existing) dept().css.push(c);
      saveRender('dept');
    },
  });
}

function examResultDialog(existing, presetTeacher) {
  const e = existing || { id: uid(), teacherId: presetTeacher || (activeTeachers()[0] || {}).id || '',
    group: '', date: todayISO(), sat: '', passed: '', retake: '', note: '' };
  if (!activeTeachers().length) { toast('Add a teacher first.', 'bad'); return; }
  const groupList = groupRows().map((g) => `<option value="${attr(g.name)}">`).join('');
  openDialog({
    title: existing ? 'Edit exam result' : 'Record an exam result',
    body: `
      <div class="row">
        <label class="f"><span>Teacher</span><select name="teacherId">${teacherOptions(e.teacherId)}</select></label>
        <label class="f"><span>Group</span><input name="group" value="${attr(e.group)}" list="grouplist" placeholder="which group sat it"></label>
      </div>
      <datalist id="grouplist">${groupList}</datalist>
      <div class="row">
        <label class="f"><span>Date of the sitting</span><input name="date" type="date" value="${attr(e.date)}"></label>
        <label class="f"><span>Sat</span><input name="sat" inputmode="numeric" value="${attr(e.sat)}" placeholder="20"></label>
      </div>
      <div class="row">
        <label class="f"><span>Passed</span><input name="passed" inputmode="numeric" value="${attr(e.passed)}" placeholder="5"></label>
        <label class="f"><span>Retaking</span><input name="retake" inputmode="numeric" value="${attr(e.retake || '')}" placeholder="9"></label>
      </div>
      <label class="f"><span>Note</span><textarea name="note" rows="2" placeholder="What the result turned on">${esc(e.note || '')}</textarea></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delexam">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delexam', dlg);
      if (del) del.addEventListener('click', () => {
        dept().exams = examRows().filter((x) => x.id !== e.id);
        close(); saveRender('dept');
      });
    },
    onSubmit: (d) => {
      const sat = Number(d.sat), passed = Number(d.passed), retake = Number(d.retake || 0);
      if (!d.teacherId) { toast('Pick a teacher.', 'bad'); return false; }
      if (!d.date) { toast('A sitting needs a date.', 'bad'); return false; }
      if (!Number.isFinite(sat) || sat <= 0) { toast('How many sat the exam?', 'bad'); return false; }
      if (!Number.isFinite(passed) || passed < 0) { toast('How many passed?', 'bad'); return false; }
      if (passed > sat) { toast('More passed than sat — check the numbers.', 'bad'); return false; }
      if (passed + retake > sat) { toast('Passed plus retaking is more than the number who sat.', 'bad'); return false; }
      Object.assign(e, { teacherId: d.teacherId, group: d.group.trim(), date: d.date, sat, passed, retake, note: d.note.trim() });
      if (!existing) dept().exams.push(e);
      saveRender('dept');
    },
  });
}

function observationDialog(existing, presetTeacher) {
  const o = existing || { id: uid(), teacherId: presetTeacher || (activeTeachers()[0] || {}).id || '',
    date: todayISO(), group: '', scores: {}, notes: '', actions: '', done: false };
  if (!activeTeachers().length) { toast('Add a teacher first.', 'bad'); return; }
  const scale = (k) => `<label class="f"><span>${esc((OBS_CRITERIA.find((x) => x[0] === k) || ['', k])[1])}</span>
    <select name="s_${k}">
      <option value="">— not scored —</option>
      ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${Number((o.scores || {})[k]) === n ? ' selected' : ''}>${n}</option>`).join('')}
    </select></label>`;
  openDialog({
    title: existing ? 'Class observation' : 'Schedule or record an observation',
    wide: true,
    body: `
      <div class="row">
        <label class="f"><span>Teacher</span><select name="teacherId">${teacherOptions(o.teacherId)}</select></label>
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(o.date)}"></label>
        <label class="f"><span>Group</span><input name="group" value="${attr(o.group || '')}" list="grouplist2"></label>
      </div>
      <datalist id="grouplist2">${groupRows().map((g) => `<option value="${attr(g.name)}">`).join('')}</datalist>
      <label class="f"><span><input type="checkbox" name="done"${o.done ? ' checked' : ''}> Already observed</span></label>
      <p class="mini b" style="margin:12px 0 6px">SCORES · 1 to 5, leave blank if you did not look at it</p>
      <div class="row">${OBS_CRITERIA.slice(0, 3).map(([k]) => scale(k)).join('')}</div>
      <div class="row">${OBS_CRITERIA.slice(3).map(([k]) => scale(k)).join('')}<div style="flex:1"></div></div>
      <label class="f"><span>What you saw</span><textarea name="notes" rows="3">${esc(o.notes || '')}</textarea></label>
      <label class="f"><span>What they agreed to change</span><textarea name="actions" rows="2">${esc(o.actions || '')}</textarea></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delobs">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delobs', dlg);
      if (del) del.addEventListener('click', () => {
        dept().observations = obsRows().filter((x) => x.id !== o.id);
        close(); saveRender('dept');
      });
    },
    onSubmit: (d) => {
      if (!d.teacherId) { toast('Pick a teacher.', 'bad'); return false; }
      if (!d.date) { toast('An observation needs a date.', 'bad'); return false; }
      const scores = {};
      OBS_CRITERIA.forEach(([k]) => { const v = Number(d['s_' + k]); if (v >= 1 && v <= 5) scores[k] = v; });
      Object.assign(o, { teacherId: d.teacherId, date: d.date, group: d.group.trim(),
        scores, notes: d.notes.trim(), actions: d.actions.trim(), done: !!d.done });
      if (!existing) dept().observations.push(o);
      saveRender('dept');
    },
  });
}

function groupDialog(existing) {
  const g = existing || { id: uid(), name: '', teacherId: '', level: '', students: '', note: '' };
  openDialog({
    title: existing ? 'Edit group' : 'Add a group',
    body: `
      <div class="row">
        <label class="f"><span>Group name</span><input name="name" value="${attr(g.name)}" placeholder="G-12A"></label>
        <label class="f"><span>Students</span><input name="students" inputmode="numeric" value="${attr(g.students)}" placeholder="18"></label>
      </div>
      <div class="row">
        <label class="f"><span>Teacher</span><select name="teacherId"><option value="">— unassigned —</option>${teacherOptions(g.teacherId)}</select></label>
        <label class="f"><span>Level</span><input name="level" value="${attr(g.level || '')}" placeholder="SAT level 4"></label>
      </div>
      <label class="f"><span>Note</span><input name="note" value="${attr(g.note || '')}"></label>
      <p class="mini">Group names here are copied onto the teacher record, so exam and survey CSVs that
      only name a group still attribute to the right person on their scorecard.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delgroup">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delgroup', dlg);
      if (del) del.addEventListener('click', () => {
        dept().groups = groupRows().filter((x) => x.id !== g.id);
        syncTeacherGroups();
        close(); saveRender('dept', 'teachers');
      });
    },
    onSubmit: (d) => {
      const name = d.name.trim();
      if (!name) { toast('A group needs a name.', 'bad'); return false; }
      const clash = groupRows().find((x) => x.id !== g.id && norm(x.name) === norm(name));
      if (clash) { toast('There is already a group with that name.', 'bad'); return false; }
      Object.assign(g, { name, teacherId: d.teacherId, level: d.level.trim(),
        students: d.students.trim(), note: d.note.trim() });
      if (!existing) dept().groups.push(g);
      syncTeacherGroups();
      saveRender('dept', 'teachers');
    },
  });
}

function standardDialog() {
  openDialog({
    title: 'Department standard',
    body: `<label class="f"><span>CSS rate a teacher is expected to hold (%)</span>
      <input name="standard" inputmode="numeric" value="${attr(cssStandard())}"></label>
      <p class="mini">Anything below this is flagged on the department page and on the teacher's own page.</p>`,
    onSubmit: (d) => {
      const n = Number(d.standard);
      if (!Number.isFinite(n) || n < 0 || n > 100) { toast('A percentage between 0 and 100.', 'bad'); return false; }
      dept().standard = n;
      saveRender('dept');
    },
  });
}

/* ---- the department page ---- */

function renderDept(view) {
  const act = activeTeachers();
  const months = lastMonths(8);
  const thisMonth = monthKey(new Date());
  const cov = coverage(months);
  const avg = cssMonthAvg(thisMonth) ?? cssMonthAvg(months[months.length - 2]);
  const below = act.filter((t) => belowStandard(t.id));
  const recentExams = [...examRows()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const pool = poolPassRate(recentExams.slice(0, 12));
  const pending = obsPending();
  const seenThisMonth = act.filter((t) => sessionMonths(t).has(thisMonth));
  const notSeen = act.filter((t) => !sessionMonths(t).has(thisMonth));

  topbar('Department', {
    actions: `<button class="btn ghost sm" id="setstandard">Standard · ${cssStandard()}%</button>
      <button class="btn sm" id="newgroup">+ Group</button>
      <button class="btn sm" id="newobs">+ Observation</button>
      <button class="btn sm" id="newexam">+ Exam result</button>
      <button class="btn primary" id="newcss">+ CSS rate</button>`,
  });

  if (!act.length) {
    view.innerHTML = emptyState('No teachers yet',
      'The department page is built out of your team — add teachers on the 1-1s page and everything here fills in.',
      `<button class="btn sm" data-goto="work/teachers">Go to 1-1s</button>`);
    on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
    return;
  }

  const lines = [];
  if (notSeen.length) lines.push({ kind: 'warn', html: `<b>${notSeen.length}</b> not seen this month` });
  if (below.length) lines.push({ kind: 'bad', html: `<b>${below.length}</b> below the ${cssStandard()}% standard` });
  if (pending.length) lines.push({ kind: '', html: `<b>${pending.length}</b> observation${pending.length === 1 ? '' : 's'} scheduled` });
  if (!lines.length) lines.push({ kind: 'good', html: 'Everyone seen this month and holding the standard.' });

  /* the grid he asked for: a dot per teacher per month */
  const grid = `<div class="covgrid" style="--cov-months:${months.length}">
    <div class="covrow covhead"><div class="covname"></div>
      ${months.map((m) => `<a class="covcell covlab${m === thisMonth ? ' now' : ''}" href="${href(`work/teachers/${m}`)}"
        title="${attr(`Read every 1-1 from ${deptMonthName(m)}`)}">${esc(monthShort(m))}</a>`).join('')}
      <div class="covtot">sessions</div></div>
    ${act.map((t) => {
      const ms = sessionMonths(t);
      const n = (t.entries || []).filter((e) => e.date).length;
      return `<div class="covrow click" data-teacher="${attr(t.id)}">
        <div class="covname">${esc(t.name)}</div>
        ${months.map((m) => {
          const hit = ms.has(m);
          return `<div class="covcell${hit ? ' on' : ''}${m === thisMonth ? ' now' : ''}"
            title="${attr(`${t.name} · ${deptMonthName(m)} · ${hit ? 'session logged' : 'no session'}`)}">${hit ? '●' : '·'}</div>`;
        }).join('')}
        <div class="covtot num">${n}</div></div>`;
    }).join('')}
  </div>`;

  const cssTable = `<div class="scroll-x"><table class="data">
    <thead><tr><th>Teacher</th>${months.slice(-6).map((m) => `<th class="n">${esc(monthShort(m))}</th>`).join('')}<th class="n">Trend</th></tr></thead>
    <tbody>${act.map((t) => {
      const series = months.slice(-6).map((m) => { const c = cssAt(t.id, m); return c ? Number(c.rate) : null; });
      const last = cssLatest(t.id);
      return `<tr class="click" data-teacher="${attr(t.id)}" style="cursor:pointer">
        <td>${esc(t.name)}${last && Number(last.rate) < cssStandard() ? ' <span class="pill bad">below</span>' : ''}</td>
        ${series.map((v, i) => `<td class="n"${v == null ? ' style="color:var(--tx-3)"' : v < cssStandard() ? ' style="color:var(--bad)"' : ''}
          data-css="${attr(t.id)}" data-month="${attr(months.slice(-6)[i])}">${v == null ? '—' : v + '%'}</td>`).join('')}
        <td class="n">${sparkline(series.filter((v) => v != null), { w: 70, h: 20 }) || '—'}</td></tr>`;
    }).join('')}</tbody></table></div>`;

  view.innerHTML = `
    ${hero('The department', `${faceName('work')} · ${act.length} teacher${act.length === 1 ? '' : 's'}`, lines)}

    <div class="stats">
      ${statBox(`${seenThisMonth.length}/${act.length}`, 'seen this month',
        notSeen.length ? `<div class="delta down">${esc(notSeen.map((t) => t.name).join(', ').slice(0, 40))}</div>` : `<div class="delta up">full coverage</div>`)}
      ${statBox(avg == null ? '—' : avg + '%', 'average CSS',
        avg == null ? `<div class="delta flat">nothing recorded</div>`
          : `<div class="delta ${avg >= cssStandard() ? 'up' : 'down'}">standard ${cssStandard()}%</div>`)}
      ${statBox(pool ? pool.pct + '%' : '—', 'exam pass rate',
        pool ? `<div class="delta flat">${pool.passed} of ${pool.sat} across ${Math.min(recentExams.length, 12)} sitting${Math.min(recentExams.length, 12) === 1 ? '' : 's'}</div>` : `<div class="delta flat">no results yet</div>`)}
      ${statBox(`${cov.pct}%`, '1-1 coverage', `<div class="delta flat">${cov.seen} of ${cov.total} teacher-months</div>`)}
    </div>

    ${panel('Sessions by month', grid, { sub: `A dot is a month with at least one 1-1 logged · last ${months.length} months` })}

    ${panel('CSS rate', cssRows().length ? cssTable
      : emptyState('No CSS rates recorded', `Record one figure per teacher per month and this becomes a trend you can act on. The standard is ${cssStandard()}%.`,
        actBtn('Record a CSS rate', 'newcss')), { flush: cssRows().length > 0,
      sub: cssRows().length ? 'Click a teacher for their page, or a cell to edit that month' : '' })}

    <div class="grid g-side">
      ${panel('Exam results', recentExams.length ? `<div class="list">${recentExams.slice(0, 10).map((e) => {
        const t = teacherById(e.teacherId); const r = passRate(e);
        return `<div class="list-row click" data-exam="${attr(e.id)}">
          <div class="grow"><div class="t">${esc((t || {}).name || 'Unknown teacher')}${e.group ? ' · ' + esc(e.group) : ''}</div>
            <div class="m">${esc(fmtDate(e.date))} · ${e.passed}/${e.sat} passed${Number(e.retake) ? ` · ${e.retake} retaking` : ''}</div></div>
          <span class="pill ${r >= 70 ? 'ok' : r >= 40 ? 'warn' : 'bad'}">${r}%</span></div>`;
      }).join('')}</div>` : emptyState('No exam results yet', 'Record a sitting — who sat, who passed, who is retaking — and pass rates build up per teacher.',
        actBtn('Record a result', 'newexam')), { flush: recentExams.length > 0 })}

      ${panel('Observations', allObservations().length ? `<div class="list">${allObservations()
        .sort((a, b) => Number(a.done) - Number(b.done) || String(b.date).localeCompare(String(a.date)))
        .slice(0, 10).map((o) => {
          const t = teacherById(o.teacherId); const sc = obsScore(o);
          return `<div class="list-row click" data-obs="${attr(o.id)}">
            <div class="grow"><div class="t">${esc((t || {}).name || o.teacherName || 'Unknown teacher')}${o.group ? ' · ' + esc(o.group) : ''}</div>
              <div class="m">${esc(fmtDate(o.date))}${o.done ? '' : ' · scheduled'}${o.source === 'qa' ? ' · QA plan' : ''}</div></div>
            ${sc == null ? `<span class="pill ${o.done ? 'warn' : ''}">${o.done ? 'not scored' : esc(relDays(o.date))}</span>`
              : `<span class="pill ${sc >= 4 ? 'ok' : sc >= 3 ? '' : 'bad'}">${sc} / 5</span>`}</div>`;
        }).join('')}</div>` : emptyState('No observations yet', 'You have told two teachers to observe others. Record your own the same way — five criteria, one to five.',
          actBtn('Add an observation', 'newobs')), { flush: allObservations().length > 0 })}
    </div>

    ${panel(`Groups · ${groupRows().length}`, groupRows().length ? `<div class="scroll-x"><table class="data">
      <thead><tr><th>Group</th><th>Teacher</th><th>Level</th><th class="n">Students</th><th>Note</th></tr></thead>
      <tbody>${[...groupRows()].sort((a, b) => a.name.localeCompare(b.name)).map((g) => {
        const t = teacherById(g.teacherId);
        return `<tr class="click" data-group="${attr(g.id)}" style="cursor:pointer">
          <td><b>${esc(g.name)}</b></td>
          <td>${t ? esc(t.name) : '<span class="mut">unassigned</span>'}</td>
          <td>${esc(g.level || '')}</td>
          <td class="n">${esc(g.students || '')}</td>
          <td class="mut">${esc(g.note || '')}</td></tr>`;
      }).join('')}</tbody></table></div>`
      : emptyState('No groups registered', 'Listing groups here also lets the CSV scorecard attribute group-only exam files to the right teacher.',
        actBtn('Add a group', 'newgroup')), { flush: groupRows().length > 0 })}`;

  $('#newcss').addEventListener('click', () => cssDialog(null));
  $('#newexam').addEventListener('click', () => examResultDialog(null));
  $('#newobs').addEventListener('click', () => observationDialog(null));
  $('#newgroup').addEventListener('click', () => groupDialog(null));
  $('#setstandard').addEventListener('click', standardDialog);
  const acts = { newcss: () => cssDialog(null), newexam: () => examResultDialog(null),
    newobs: () => observationDialog(null), newgroup: () => groupDialog(null) };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-css]', 'click', (e, el) => {
    e.stopPropagation();
    const row = cssAt(el.dataset.css, el.dataset.month);
    if (row) cssDialog(row); else cssDialog(null, el.dataset.css);
  }, view);
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
  on('[data-exam]', 'click', (e, el) => { const x = examRows().find((y) => y.id === el.dataset.exam); if (x) examResultDialog(x); }, view);
  on('[data-obs]', 'click', (e, el) => {
    const x = obsRows().find((y) => y.id === el.dataset.obs);
    if (x) observationDialog(x); else go('work/qa');
  }, view);
  on('[data-group]', 'click', (e, el) => { const x = groupRows().find((y) => y.id === el.dataset.group); if (x) groupDialog(x); }, view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
}
PAGES['work/dept'] = renderDept;

/* ================================ 5c. the report that goes to top management */

/** A reporting period — a calendar month, or a Monday-to-Sunday week.
 *  It lives in the URL, so a filed report can be reopened at the same figures. */
function reportPeriod(param) {
  const raw = String(param || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const from = toISO(weekStart(raw));
    const to = toISO(addDays(fromISO(from), 6));
    return {
      kind: 'week', param: from, from, to,
      label: `Week of ${fmtDate(from)}`,
      range: `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to)}`,
      file: `week-${from}`,
    };
  }
  const mk = /^\d{4}-\d{2}$/.test(raw) ? raw : monthKey(new Date());
  const [y, m] = mk.split('-').map(Number);
  return {
    kind: 'month', param: mk, mk, from: `${mk}-01`, to: toISO(new Date(y, m, 0)),
    label: deptMonthName(mk), range: deptMonthName(mk), file: `month-${mk}`,
  };
}
/** The same period n steps back or forward, as a URL param. */
function shiftPeriod(p, n) {
  if (p.kind === 'week') return toISO(addDays(fromISO(p.from), n * 7));
  const [y, m] = p.mk.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}
const periodHref = (param) => href(`work/brief/${param}`);
/** Distinct days on which this teacher has a journal entry inside a window.
 *  One day with entries is one sitting — that is what a 1-1 is on this desk. */
function sessionDates(t, from, to) {
  const seen = (t.entries || []).map((e) => e.date).filter((d) => d && d >= from && d <= to);
  return [...new Set(seen)].sort();
}
/** Everyone who was on strength during the period: those who had left before it
 *  began, and those who joined after it ended, are not the period's to answer for. */
function reportRoster(p) {
  return DB.teachers.filter((t) => (!t.left || t.left >= p.from) && (!t.joined || t.joined <= p.to))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Everything the report says about one teacher, all of it read off the record. */
function teacherReport(t, p, prev) {
  const within = (e) => e.date && e.date >= p.from && e.date <= p.to;
  const entries = (t.entries || []).filter(within)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const before = (t.entries || []).map((e) => e.date).filter((d) => d && d < p.from).sort();
  const dates = sessionDates(t, p.from, p.to);

  const endMonth = monthKey(fromISO(p.to));
  const upto = cssFor(t.id).filter((c) => c.month <= endMonth);
  const cssNow = p.kind === 'month' ? (cssAt(t.id, p.mk) || null) : (upto.slice(-1)[0] || null);
  const cssPrev = p.kind === 'month'
    ? (cssAt(t.id, shiftPeriod(p, -1)) || null)
    : (upto.filter((c) => !cssNow || c.month < cssNow.month).slice(-1)[0] || null);

  const inWindow = (list, a, b) => list.filter((x) => x.date && x.date >= a && x.date <= b);
  const exams = inWindow(examsFor(t.id), p.from, p.to);
  const examsPrev = inWindow(examsFor(t.id), prev.from, prev.to);
  const obs = inWindow(allObsFor(t.id).filter((o) => o.done), p.from, p.to);
  const obsPrev = inWindow(allObsFor(t.id).filter((o) => o.done), prev.from, prev.to);

  const isTask = (e) => e.kind === 'task_me' || e.kind === 'task_them';
  return {
    t,
    dates,
    entries,
    talk: entries.filter((e) => e.kind === 'note' || e.kind === 'feedback'),
    set: entries.filter(isTask),
    carried: (t.entries || []).filter((e) => isTask(e) && !e.done && e.date && e.date < p.from)
      .sort((a, b) => String(a.date).localeCompare(String(b.date))),
    lastBefore: before.length ? before[before.length - 1] : null,
    prevCount: sessionDates(t, prev.from, prev.to).length,
    cssNow,
    cssPrev,
    exams,
    examsPrev,
    pass: poolPassRate(exams),
    passPrev: poolPassRate(examsPrev),
    obs,
    obsAvg: obs.length ? round(mean(obs.map(obsScore).filter((v) => v != null)), 1) : null,
    obsPrevAvg: obsPrev.length ? round(mean(obsPrev.map(obsScore).filter((v) => v != null)), 1) : null,
    groups: groupsFor(t.id),
  };
}

/** The whole department for the period, plus the period before it to compare. */
function reportFacts(p) {
  const prev = reportPeriod(shiftPeriod(p, -1));
  const rows = reportRoster(p).map((t) => teacherReport(t, p, prev));
  const seen = rows.filter((x) => x.dates.length);
  const sittings = sum(rows.map((x) => x.dates.length));
  const prevSittings = sum(rows.map((x) => x.prevCount));

  const cssVals = rows.map((x) => x.cssNow).filter(Boolean).map((c) => Number(c.rate)).filter(Number.isFinite);
  const cssPrevVals = rows.map((x) => x.cssPrev).filter(Boolean).map((c) => Number(c.rate)).filter(Number.isFinite);
  const below = rows.filter((x) => x.cssNow && Number(x.cssNow.rate) < cssStandard());

  const allExams = rows.flatMap((x) => x.exams);
  const allObs = rows.flatMap((x) => x.obs);
  const setNow = rows.flatMap((x) => x.set);

  const meets = meetingsIn(p.from, p.to);
  const meetPrev = meetingsIn(prev.from, prev.to);
  const meetActions = meets.flatMap((m) => (m.actions || []).map((a) => ({ m, a })));
  const pjRows = DB.projects.filter((x) => x.status !== 'dropped').map((x) => ({
    project: x,
    hit: (x.milestones || []).filter((ms) => ms.done && ms.doneOn && ms.doneOn >= p.from && ms.doneOn <= p.to),
    updates: (x.updates || []).filter((u) => u.date >= p.from && u.date <= p.to)
      .sort((a, b) => String(a.date).localeCompare(String(b.date))),
    late: (x.milestones || []).filter((ms) => !ms.done && ms.due && ms.due < todayISO()),
  }));

  return {
    p,
    prev,
    rows,
    seen,
    meets,
    meetPrev,
    meetActions,
    meetOpen: meetActions.filter((x) => !x.a.done),
    pjRows,
    pjLive: pjRows.filter((x) => x.project.status === 'active' || x.project.status === 'paused'),
    pjMoved: pjRows.filter((x) => x.hit.length || x.updates.length),
    sittings,
    prevSittings,
    coverage: rows.length ? Math.round((seen.length / rows.length) * 100) : 0,
    prevCoverage: rows.length ? Math.round((rows.filter((x) => x.prevCount).length / rows.length) * 100) : 0,
    cssAvg: cssVals.length ? round(mean(cssVals), 1) : null,
    cssPrevAvg: cssPrevVals.length ? round(mean(cssPrevVals), 1) : null,
    cssCount: cssVals.length,
    cssPrevCount: cssPrevVals.length,
    below,
    belowPrev: rows.filter((x) => x.cssPrev && Number(x.cssPrev.rate) < cssStandard()).length,
    pass: poolPassRate(allExams),
    passPrev: poolPassRate(rows.flatMap((x) => x.examsPrev)),
    exams: allExams,
    obs: allObs,
    obsAvg: allObs.length ? round(mean(allObs.map(obsScore).filter((v) => v != null)), 1) : null,
    set: setNow,
    closed: setNow.filter((e) => e.done),
    carried: rows.flatMap((x) => x.carried),
  };
}

/* ---- the report as a small document, so one build serves screen, clipboard,
 *      a Markdown file and the printer without three sets of wording ---- */

const RB = {
  h: (text, opts = {}) => ({ t: 'h', text, level: opts.level || 2, sub: opts.sub || '' }),
  p: (text) => ({ t: 'p', text }),
  note: (text) => ({ t: 'note', text }),
  stats: (items) => ({ t: 'stats', items: items.filter(Boolean) }),
  lines: (items) => ({ t: 'lines', items: items.filter(Boolean) }),
  table: (head, rows) => ({ t: 'table', head, rows }),
};

const upFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const dayShort = (iso) => fmtDate(iso, { day: 'numeric', month: 'short' });
const kindLabel = (k) => (KINDS.find((x) => x[0] === k) || ['', 'Note'])[1];
const ownerLabel = (k) => (k === 'task_me' ? 'me' : 'them');
const movedBy = (now, prev, unit = '') => {
  if (now == null || prev == null) return '—';
  const d = round(now - prev, 1);
  if (!d) return 'level';
  return `${d > 0 ? '+' : '−'}${Math.abs(d)}${unit}`;
};

/** One plain sentence of where a teacher stands, built only from figures that exist. */
function signalSentence(x) {
  const bits = [];
  if (x.cssNow) {
    const now = Number(x.cssNow.rate);
    let s = `CSS ${now}% in ${deptMonthName(x.cssNow.month)}`;
    if (x.cssPrev) {
      const d = round(now - Number(x.cssPrev.rate), 1);
      s += d === 0 ? `, level on ${deptMonthName(x.cssPrev.month)}`
        : `, ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} on ${deptMonthName(x.cssPrev.month)}`;
    }
    if (now < cssStandard()) s += ` — under the ${cssStandard()}% standard`;
    bits.push(s);
  }
  if (x.pass) {
    let s = `exam pass rate ${x.pass.pct}% (${x.pass.passed} of ${x.pass.sat})`;
    if (x.passPrev) {
      const d = x.pass.pct - x.passPrev.pct;
      s += d === 0 ? ', unchanged' : `, ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} points`;
    }
    bits.push(s);
  }
  if (x.obsAvg != null) {
    let s = `observed at ${x.obsAvg} out of 5`;
    const d = x.obsPrevAvg == null ? 0 : round(x.obsAvg - x.obsPrevAvg, 1);
    if (d) s += `, ${d > 0 ? 'up' : 'down'} ${Math.abs(d)}`;
    bits.push(s);
  }
  if (x.set.length) {
    const done = x.set.filter((e) => e.done).length;
    bits.push(`${done} of ${x.set.length} action${x.set.length === 1 ? '' : 's'} set here already closed`);
  }
  if (x.carried.length) bits.push(`${x.carried.length} action${x.carried.length === 1 ? '' : 's'} still open from before`);
  return bits.length ? upFirst(bits.join('; ')) + '.' : '';
}

/** What a teacher's row says in the coverage table. */
function coverageRow(x) {
  const css = x.cssNow ? `${x.cssNow.rate}%${Number(x.cssNow.rate) < cssStandard() ? ' ▼' : ''}` : '—';
  return [
    x.t.name + (x.t.left ? ' (left)' : ''),
    x.t.teaches || '—',
    (x.groups.length ? x.groups.map((g) => g.name) : (x.t.groups || [])).join(', ') || '—',
    String(x.dates.length),
    x.dates.length ? dayShort(x.dates[x.dates.length - 1])
      : x.lastBefore ? `${dayShort(x.lastBefore)} · ${daysBetween(fromISO(x.lastBefore), new Date())}d ago` : 'never',
    css,
    x.pass ? `${x.pass.pct}%` : '—',
    x.obsAvg != null ? `${x.obsAvg}/5` : '—',
  ];
}

function reportDoc(f) {
  const p = f.p;
  const doc = [];
  const standard = cssStandard();
  // CSS is recorded by month, so inside a weekly report it has to say which
  // month it is quoting — otherwise a September figure reads as last week's.
  const basis = (pick) => {
    if (p.kind !== 'week') return '';
    const months = [...new Set(f.rows.map(pick).filter(Boolean).map((c) => c.month))];
    return months.length === 1 ? ` (${deptMonthName(months[0])})` : months.length ? ' (latest monthly figures)' : '';
  };
  const basisNow = basis((x) => x.cssNow);
  const basisPrev = basis((x) => x.cssPrev);

  doc.push(RB.stats([
    { v: String(f.sittings), l: p.kind === 'week' ? '1-1s this week' : '1-1s this month', d: movedBy(f.sittings, f.prevSittings) + ' vs prev' },
    { v: `${f.seen.length}/${f.rows.length}`, l: 'teachers seen', d: `${f.coverage}% of the department` },
    { v: f.cssAvg == null ? '—' : `${f.cssAvg}%`, l: 'average CSS',
      d: f.cssAvg == null ? 'nothing recorded'
        : `standard ${standard}%${basisNow || ` · ${movedBy(f.cssAvg, f.cssPrevAvg)} vs prev`}` },
    { v: f.pass ? `${f.pass.pct}%` : '—', l: 'exam pass rate', d: f.pass ? `${f.pass.passed} of ${f.pass.sat} sat` : 'no sittings' },
    { v: `${f.closed.length}/${f.set.length}`, l: 'actions closed', d: f.carried.length ? `${f.carried.length} open from before` : 'nothing carried over' },
    { v: String(f.meets.length), l: 'meetings held', d: `${movedBy(f.meets.length, f.meetPrev.length)} vs prev` },
    { v: `${f.pjLive.length}`, l: 'live projects', d: f.pjLive.filter((x) => x.project.health !== 'on').length
      ? `${f.pjLive.filter((x) => x.project.health !== 'on').length} not on track` : 'all on track' },
  ]));

  const say = commentary(p.param);
  if (say) {
    doc.push(RB.h('Summary'));
    doc.push(RB.p(say));
  }

  /* --- who was seen --- */
  doc.push(RB.h('Coverage'));
  if (f.rows.length) {
    doc.push(RB.table(['Teacher', 'Subject', 'Groups', '1-1s', 'Last 1-1', 'CSS', 'Exam pass', 'Observation'],
      f.rows.map(coverageRow)));
  } else {
    doc.push(RB.note('No teachers on the register for this period.'));
  }

  const missed = f.rows.filter((x) => !x.dates.length);
  if (missed.length) {
    doc.push(RB.h('Not seen in this period', { level: 3 }));
    doc.push(RB.lines(missed.map((x) => ({
      label: x.t.name,
      text: x.lastBefore
        ? `last 1-1 ${fmtDate(x.lastBefore)} — ${daysBetween(fromISO(x.lastBefore), new Date())} days ago`
        : 'no 1-1 on record',
      tag: 'warn',
    }))));
  }

  /* --- what was said --- */
  doc.push(RB.h('The one-to-ones'));
  if (!f.seen.length) {
    doc.push(RB.note(`No 1-1 was logged between ${fmtDate(p.from)} and ${fmtDate(p.to)}.`));
  }
  f.seen.forEach((x) => {
    doc.push(RB.h(x.t.name + (x.t.teaches ? ` — ${x.t.teaches}` : ''), {
      level: 3,
      sub: `${x.dates.length} session${x.dates.length === 1 ? '' : 's'} · ${x.dates.map(dayShort).join(', ')}`
        + (x.lastBefore ? ` · previous 1-1 ${fmtDate(x.lastBefore)}` : ' · first 1-1 on record'),
    }));
    if (x.talk.length) {
      doc.push(RB.lines(x.talk.map((e) => ({
        label: `${dayShort(e.date)} · ${kindLabel(e.kind)}`,
        text: e.text,
      }))));
    } else {
      doc.push(RB.note('Actions only — nothing written up from the conversation.'));
    }
    if (x.set.length) {
      doc.push(RB.lines(x.set.map((e) => ({
        label: `Action for ${ownerLabel(e.kind)}`,
        text: e.text,
        tag: e.done ? 'ok' : 'open',
      }))));
    }
    const s = signalSentence(x);
    if (s) doc.push(RB.p(s));
  });

  /* --- the actions, in one place for management --- */
  const actions = f.rows.flatMap((x) => [
    ...x.set.map((e) => ({ x, e, carried: false })),
    ...x.carried.map((e) => ({ x, e, carried: true })),
  ]);
  doc.push(RB.h('Actions'));
  if (actions.length) {
    doc.push(RB.table(['Teacher', 'Action', 'Owner', 'Set', 'Status'], actions.map(({ x, e, carried }) => [
      x.t.name, e.text, ownerLabel(e.kind), fmtDate(e.date),
      e.done ? 'closed' : carried ? 'open · carried over' : 'open',
    ])));
  } else {
    doc.push(RB.note('No actions were set in this period and none are carried over.'));
  }

  /* --- the hard numbers behind the narrative --- */
  if (f.exams.length) {
    doc.push(RB.h('Exam results'));
    doc.push(RB.table(['Date', 'Teacher', 'Group', 'Sat', 'Passed', 'Retaking', 'Pass rate', 'Note'],
      [...f.exams].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((e) => {
        const t = teacherById(e.teacherId);
        return [fmtDate(e.date), t ? t.name : '—', e.group || '—', String(e.sat), String(e.passed),
          String(e.retake || 0), passRate(e) == null ? '—' : `${passRate(e)}%`, e.note || ''];
      })));
  }
  const booked = obsRows().filter((o) => !o.done && o.date >= p.from && o.date <= p.to);
  if (f.obs.length || booked.length) {
    doc.push(RB.h('Class observations'));
  }
  if (booked.length) {
    doc.push(RB.note(`Booked but not yet carried out: ${booked.map((o) => {
      const t = teacherById(o.teacherId);
      return `${t ? t.name : 'unassigned'} (${fmtDate(o.date)})`;
    }).join(', ')}.`));
  }
  if (f.obs.length) {
    doc.push(RB.table(['Date', 'Teacher', 'Group', ...OBS_CRITERIA.map(([, l]) => l), 'Average'],
      [...f.obs].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((o) => {
        const t = teacherById(o.teacherId);
        return [fmtDate(o.date), t ? t.name : '—', o.group || '—',
          ...OBS_CRITERIA.map(([k]) => { const v = Number((o.scores || {})[k]); return v >= 1 ? String(v) : '—'; }),
          obsScore(o) == null ? '—' : `${obsScore(o)}/5`];
      })));
  }
  const cssHere = f.rows.filter((x) => x.cssNow);
  if (cssHere.length) {
    doc.push(RB.h('CSS rate'));
    doc.push(RB.table(['Teacher', 'Month', 'Rate', `vs ${standard}% standard`, 'vs previous', 'Note'],
      cssHere.map((x) => {
        const now = Number(x.cssNow.rate);
        return [x.t.name, deptMonthName(x.cssNow.month), `${now}%`,
          `${now >= standard ? '+' : '−'}${Math.abs(round(now - standard, 1))}`,
          x.cssPrev ? movedBy(now, Number(x.cssPrev.rate)) : '—',
          x.cssNow.note || ''];
      })));
  }

  /* --- the rooms --- */
  doc.push(RB.h('Meetings'));
  if (f.meets.length) {
    doc.push(RB.table(['Date', 'Meeting', 'Kind', 'Present', 'Project', 'Actions'], f.meets.map((m) => {
      const c = meetingActionCount(m);
      const named = meetingTeachers(m).map((t) => t.name);
      const extra = (m.attendees || '').split(',').map((x) => x.trim()).filter(Boolean);
      return [fmtDate(m.date), m.title || meetingKindLabel(m.kind), meetingKindLabel(m.kind),
        [...named, ...extra].join(', ') || '—', m.project ? projectName(m.project) : '—',
        c.total ? `${c.done}/${c.total}` : '—'];
    })));
    f.meets.filter((m) => m.decisions || m.notes).forEach((m) => {
      doc.push(RB.h(`${m.title || meetingKindLabel(m.kind)} — ${fmtDate(m.date)}`, {
        level: 3,
        sub: `${meetingKindLabel(m.kind)}${m.project ? ' · ' + projectName(m.project) : ''}`,
      }));
      const lines = [];
      if (m.agenda) lines.push({ label: 'Agenda', text: m.agenda });
      if (m.notes) lines.push({ label: 'Notes', text: m.notes });
      if (m.decisions) lines.push({ label: 'Decisions', text: m.decisions });
      doc.push(RB.lines(lines));
      if ((m.actions || []).length) {
        doc.push(RB.lines(m.actions.map((a) => ({
          label: a.done ? 'Action · closed' : 'Action · open',
          text: `${a.text}${a.owner ? ` — ${a.owner}` : ''}${a.due ? `, due ${fmtDate(a.due)}` : ''}`,
          tag: a.done ? 'ok' : 'open',
        }))));
      }
    });
    if (f.meetOpen.length) {
      doc.push(RB.h('Still open out of the meetings', { level: 3 }));
      doc.push(RB.table(['Action', 'Owner', 'From', 'Due'], f.meetOpen.map(({ m, a }) => [
        a.text, a.owner || '—', `${m.title || meetingKindLabel(m.kind)} · ${fmtDate(m.date)}`, a.due ? fmtDate(a.due) : '—'])));
    }
  } else {
    doc.push(RB.note(`No meeting was logged between ${fmtDate(p.from)} and ${fmtDate(p.to)}.`));
  }

  /* --- the longer work --- */
  doc.push(RB.h('Projects'));
  if (f.pjRows.length) {
    doc.push(RB.table(['Project', 'Status', 'Health', 'Lead', 'Progress', 'Due', 'This period'],
      f.pjRows.map(({ project: x, hit, updates, late }) => {
        const pr = projectProgress(x);
        const running = x.status === 'active' || x.status === 'paused';
        return [x.name, projectStatusLabel(x.status), running ? projectHealthLabel(x.health) : '—', x.lead || '—',
          pr.counted ? `${pr.done}/${pr.total}` : '—',
          x.due ? fmtDate(x.due) : '—',
          [hit.length ? `${hit.length} milestone${hit.length === 1 ? '' : 's'} hit` : '',
            updates.length ? `${updates.length} update${updates.length === 1 ? '' : 's'}` : '',
            late.length ? `${late.length} past its date` : ''].filter(Boolean).join(', ') || 'no movement'];
      })));
    f.pjMoved.forEach(({ project: x, hit, updates }) => {
      doc.push(RB.h(x.name, {
        level: 3,
        sub: `${projectStatusLabel(x.status)}${x.status === 'active' || x.status === 'paused' ? ' · ' + projectHealthLabel(x.health) : ''}${x.lead ? ' · ' + x.lead : ''}`,
      }));
      if (hit.length) {
        doc.push(RB.lines(hit.map((ms) => ({ label: `Milestone · ${fmtDate(ms.doneOn)}`, text: ms.title, tag: 'ok' }))));
      }
      if (updates.length) {
        doc.push(RB.lines(updates.map((u) => ({ label: dayShort(u.date), text: u.text }))));
      }
    });
  } else {
    doc.push(RB.note('No projects on the board.'));
  }

  /* --- movement, which is the bit management actually reads --- */
  doc.push(RB.h(`Movement against ${f.prev.label}`));
  doc.push(RB.table(['Measure', f.prev.label, p.label, 'Change'], [
    ['1-1s held', String(f.prevSittings), String(f.sittings), movedBy(f.sittings, f.prevSittings)],
    ['Meetings held', String(f.meetPrev.length), String(f.meets.length), movedBy(f.meets.length, f.meetPrev.length)],
    ['Teachers seen', `${f.prevCoverage}%`, `${f.coverage}%`, movedBy(f.coverage, f.prevCoverage, ' pts')],
    [`Average CSS${p.kind === 'week' ? ' (monthly figure)' : ''}`,
      f.cssPrevAvg == null ? '—' : `${f.cssPrevAvg}%${basisPrev}`,
      f.cssAvg == null ? '—' : `${f.cssAvg}%${basisNow}`,
      movedBy(f.cssAvg, f.cssPrevAvg, ' pts')],
    ['Exam pass rate', f.passPrev ? `${f.passPrev.pct}%` : '—', f.pass ? `${f.pass.pct}%` : '—',
      movedBy(f.pass && f.pass.pct, f.passPrev && f.passPrev.pct, ' pts')],
    [`Under the standard${p.kind === 'week' ? ' (monthly figure)' : ''}`,
      `${f.belowPrev} of ${f.cssPrevCount}${basisPrev}`, `${f.below.length} of ${f.cssCount}${basisNow}`,
      movedBy(f.below.length, f.belowPrev)],
  ]));
  return doc;
}

/* ---- the two renderings ---- */

function docHTML(doc) {
  return doc.map((n) => {
    if (n.t === 'stats') return `<div class="stats rp-stats">${n.items.map((s) =>
      statBox(s.v, s.l, s.d ? `<div class="delta flat">${esc(s.d)}</div>` : '')).join('')}</div>`;
    if (n.t === 'h') return n.level === 3
      ? `<div class="rp-block"><h3 class="rp-t">${esc(n.text)}</h3>${n.sub ? `<div class="rp-sub">${esc(n.sub)}</div>` : ''}</div>`
      : `<h2 class="rp-h">${esc(n.text)}</h2>`;
    if (n.t === 'p') return `<p class="rp-p">${esc(n.text)}</p>`;
    if (n.t === 'note') return `<p class="rp-note">${esc(n.text)}</p>`;
    if (n.t === 'lines') return `<div class="rp-lines">${n.items.map((i) => `
      <div class="rp-line${i.tag ? ' ' + i.tag : ''}"><div class="rp-lab">${esc(i.label)}</div>
      <div class="rp-txt">${esc(i.text)}</div></div>`).join('')}</div>`;
    if (n.t === 'table') return `<div class="rp-tw"><table class="rp-table">
      <thead><tr>${n.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${n.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`;
    return '';
  }).join('');
}

/** Markdown, because that is what pastes cleanly into mail, Telegram and Docs. */
const mdCell = (v) => String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
function docMD(doc, head) {
  const out = [`# ${head.title}`, '', ...head.lines.map((l) => `**${l[0]}:** ${l[1]}`), ''];
  doc.forEach((n) => {
    if (n.t === 'stats') { n.items.forEach((s) => out.push(`- **${s.l}:** ${s.v}${s.d ? ` — ${s.d}` : ''}`)); out.push(''); }
    if (n.t === 'h') { out.push(n.level === 3 ? `### ${n.text}` : `## ${n.text}`); if (n.sub) out.push(`*${n.sub}*`); out.push(''); }
    if (n.t === 'p') { out.push(n.text, ''); }
    if (n.t === 'note') { out.push(`*${n.text}*`, ''); }
    if (n.t === 'lines') { n.items.forEach((i) => out.push(`- **${mdCell(i.label)}** — ${mdCell(i.text)}`)); out.push(''); }
    if (n.t === 'table') {
      out.push(`| ${n.head.map(mdCell).join(' | ')} |`);
      out.push(`| ${n.head.map(() => '---').join(' | ')} |`);
      n.rows.forEach((row) => out.push(`| ${row.map(mdCell).join(' | ')} |`));
      out.push('');
    }
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* the textarea below still works where the API is refused */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

function commentaryDialog(p) {
  openDialog({
    title: `Summary for ${p.label}`,
    submitLabel: 'Save',
    wide: true,
    body: `<label class="f"><span>Your own read on the period</span>
      <textarea name="text" rows="7" placeholder="What the figures mean, what you are doing about them, what you need from above.">${esc(commentary(p.param))}</textarea></label>
      <p class="mini">This is the one part of the report the desk does not work out for itself.
      It opens the report, above the numbers, and travels with every copy, download and print.</p>`,
    onSubmit: (d) => {
      const text = d.text.trim();
      if (text) dept().commentary[p.param] = text;
      else delete dept().commentary[p.param];
      saveRender('dept');
    },
  });
}

/* ---- the page ---- */

function renderBrief(view, r) {
  const p = reportPeriod(r.param);
  const f = reportFacts(p);
  const doc = reportDoc(f);

  const who = (DB.settings.name || '').trim();
  const role = (DB.settings.role || '').trim();
  const head = {
    title: `${faceName('work')} — ${p.kind === 'week' ? 'weekly' : 'monthly'} report`,
    lines: [
      ['Period', `${p.label} (${fmtDate(p.from)} – ${fmtDate(p.to)})`],
      ['Prepared by', [who, role].filter(Boolean).join(', ') || 'the department'],
      ['Generated', fmtDate(todayISO())],
    ],
  };
  const md = docMD(doc, head);

  topbar('Reports', {
    crumb: `${p.kind === 'week' ? 'Weekly' : 'Monthly'} · ${esc(p.range)}`,
    actions: `<button class="btn" id="rpcopy">Copy</button>
      <button class="btn" id="rpmd">Download</button>
      <button class="btn primary" id="rpprint">Print / PDF</button>`,
  });

  const thisParam = p.kind === 'week' ? toISO(weekStart(todayISO())) : monthKey(new Date());
  const nextParam = shiftPeriod(p, 1);
  const hasNext = reportPeriod(nextParam).from <= todayISO();
  const toWeek = p.kind === 'week' ? p.param
    : toISO(weekStart(p.mk === monthKey(new Date()) ? todayISO() : p.from));
  const toMonth = p.kind === 'month' ? p.param : monthKey(fromISO(p.from));

  view.innerHTML = `
    <div class="rp-bar">
      <span class="seg" id="rpkind">
        <button data-go="${attr(toMonth)}"${p.kind === 'month' ? ' aria-pressed="true"' : ''}>Monthly</button>
        <button data-go="${attr(toWeek)}"${p.kind === 'week' ? ' aria-pressed="true"' : ''}>Weekly</button>
      </span>
      <div class="rp-move">
        <a class="btn sm" href="${periodHref(shiftPeriod(p, -1))}" title="Previous">◀</a>
        <strong>${esc(p.label)}</strong>
        ${hasNext ? `<a class="btn sm" href="${periodHref(nextParam)}" title="Next">▶</a>`
          : `<span class="btn sm" aria-disabled="true">▶</span>`}
      </div>
      ${p.param === thisParam ? '' : `<a class="btn sm" href="${periodHref(thisParam)}">${p.kind === 'week' ? 'This week' : 'This month'}</a>`}
      <div class="grow"></div>
      <button class="btn sm" id="rpsay">${commentary(p.param) ? 'Edit summary' : 'Write a summary'}</button>
      <a class="btn sm" href="${href('work/teachers')}">Log a 1-1</a>
    </div>
    <article class="rp" id="rp">
      ${hero(head.title, `${faceName('work')} · ${p.range}`,
        head.lines.slice(1).map((l) => ({ html: `${esc(l[0])}: <b>${esc(l[1])}</b>` })))}
      ${docHTML(doc)}
    </article>`;

  on('#rpkind button', 'click', (e, b) => go(`work/brief/${b.dataset.go}`), view);
  $('#rpsay').addEventListener('click', () => commentaryDialog(p));
  $('#rpcopy').addEventListener('click', async () => {
    const ok = await copyText(md);
    toast(ok ? 'Report copied — paste it straight into the message.'
      : 'Could not reach the clipboard; use Download instead.', ok ? 'ok' : 'bad');
  });
  $('#rpmd').addEventListener('click', () =>
    download(`satashkent-report-${p.file}.md`, md, 'text/markdown'));
  $('#rpprint').addEventListener('click', () => window.print());
}
PAGES['work/brief'] = renderBrief;

/* ===================================== 5d. projects and meetings ==========
 * Running the department is not only conversations. These are the two other
 * things a head of department is actually accountable for: work that spans
 * weeks, and rooms full of people. Both feed the monthly report.
 * ========================================================================= */

const PROJECT_STATES = [
  ['idea', 'Idea'],
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['done', 'Done'],
  ['dropped', 'Dropped'],
];
const PROJECT_HEALTH = [
  ['on', 'On track'],
  ['risk', 'At risk'],
  ['blocked', 'Blocked'],
];
const MEETING_KINDS = [
  ['dept', 'Department meeting'],
  ['mgmt', 'With management'],
  ['project', 'Project meeting'],
  ['teachers', 'With teachers'],
  ['parents', 'With parents'],
  ['students', 'With students'],
  ['other', 'Other'],
];
const HEALTH_PILL = { on: 'ok', risk: 'warn', blocked: 'bad' };
const STATE_PILL = { idea: '', active: 'accent', paused: 'warn', done: 'ok', dropped: '' };

const labelOf = (list, v, fallback) => (list.find((x) => x[0] === v) || ['', fallback])[1];
const projectStatusLabel = (v) => labelOf(PROJECT_STATES, v, 'Active');
const projectHealthLabel = (v) => labelOf(PROJECT_HEALTH, v, 'On track');
const meetingKindLabel = (v) => labelOf(MEETING_KINDS, v, 'Meeting');

const projectById = (id) => DB.projects.find((p) => p.id === id);
const projectName = (id) => { const p = projectById(id); return p ? p.name : ''; };
/** Live means it is being worked on now — what the rest of the desk counts. */
const liveProjects = () => DB.projects.filter((p) => p.status === 'active' || p.status === 'paused');
const projectsByStatus = (st) => DB.projects.filter((p) => p.status === st);

/** Progress is the milestones, not a number anyone has to keep honest by hand. */
function projectProgress(p) {
  const ms = p.milestones || [];
  if (!ms.length) return { done: 0, total: 0, pct: p.status === 'done' ? 100 : 0, counted: false };
  const done = ms.filter((m) => m.done).length;
  return { done, total: ms.length, pct: Math.round((done / ms.length) * 100), counted: true };
}
const nextMilestone = (p) => (p.milestones || []).filter((m) => !m.done && m.due)
  .sort((a, b) => String(a.due).localeCompare(String(b.due)))[0] || null;
const lastUpdate = (p) => [...(p.updates || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-1)[0] || null;
/** Days since anyone wrote anything on a live project — silence is the signal. */
function projectSilence(p) {
  const u = lastUpdate(p);
  if (!u || !u.date) return null;
  return daysBetween(fromISO(u.date), new Date());
}

/** Every dated thing a project owns, for the calendar and for Today. */
function projectDates() {
  const out = [];
  liveProjects().forEach((p) => {
    if (p.due) out.push({ projectId: p.id, date: p.due, kind: 'deadline', label: `${p.name} — due` });
    (p.milestones || []).filter((m) => !m.done && m.due)
      .forEach((m) => out.push({ projectId: p.id, date: m.due, kind: 'milestone', label: m.title }));
  });
  return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
const overdueMilestones = () => projectDates().filter((d) => daysUntil(d.date) < 0);

const meetingById = (id) => DB.meetings.find((m) => m.id === id);
const meetingsSorted = () => [...DB.meetings].sort((a, b) =>
  String(b.date).localeCompare(String(a.date)) || String(b.time || '').localeCompare(String(a.time || '')));
const meetingsIn = (from, to) => DB.meetings.filter((m) => m.date && m.date >= from && m.date <= to)
  .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || '')));
/** Meetings from today out to n days — the ones still ahead of you. */
const upcomingMeetings = (n) => meetingsIn(todayISO(), toISO(addDays(new Date(), n)));
const meetingsForProject = (id) => DB.meetings.filter((m) => m.project === id)
  .sort((a, b) => String(b.date).localeCompare(String(a.date)));
function openMeetingActions() {
  return DB.meetings.flatMap((m) => (m.actions || []).filter((a) => !a.done).map((a) => ({ m, a })))
    .sort((x, y) => String(x.a.due || '9999').localeCompare(String(y.a.due || '9999')));
}
const meetingActionCount = (m) => {
  const list = m.actions || [];
  return { done: list.filter((a) => a.done).length, total: list.length };
};
/** Teachers named on a meeting, resolved; ids for people who have left stay out. */
const meetingTeachers = (m) => (m.teacherIds || []).map(teacherById).filter(Boolean);

/* ---- the dialogs ---- */

const teacherChecks = (name, chosen) => `<div class="tchecks">${activeTeachers().map((t) => `
  <label class="tcheck"><input type="checkbox" name="${name}_${attr(t.id)}"${(chosen || []).includes(t.id) ? ' checked' : ''}>
  ${esc(t.name)}</label>`).join('') || '<span class="mini mut">No teachers on the register yet.</span>'}</div>`;
const pickedTeachers = (d, name) => activeTeachers().filter((t) => d[`${name}_${t.id}`]).map((t) => t.id);

function projectDialog(existing) {
  const p = existing || {
    id: uid(), name: '', summary: '', status: 'active', health: 'on', lead: '',
    start: todayISO(), due: '', link: '', teacherIds: [], milestones: [], updates: [],
  };
  openDialog({
    title: existing ? 'Edit project' : 'New project',
    wide: true,
    body: `
      <label class="f"><span>Project</span><input name="name" value="${attr(p.name)}" placeholder="e.g. Rebuild the SAT placement test"></label>
      <label class="f"><span>What it is for</span><textarea name="summary" rows="2" placeholder="One or two sentences — the outcome, not the activity.">${esc(p.summary || '')}</textarea></label>
      <div class="row">
        <label class="f"><span>Status</span><select name="status">${PROJECT_STATES.map(([v, l]) => `<option value="${v}"${p.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Health</span><select name="health">${PROJECT_HEALTH.map(([v, l]) => `<option value="${v}"${p.health === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Lead</span><input name="lead" value="${attr(p.lead || '')}" placeholder="who owns it"></label>
      </div>
      <div class="row">
        <label class="f"><span>Started</span><input name="start" type="date" value="${attr(p.start || '')}"></label>
        <label class="f"><span>Due</span><input name="due" type="date" value="${attr(p.due || '')}"></label>
      </div>
      <label class="f"><span>Link (optional)</span><input name="link" value="${attr(p.link || '')}" placeholder="shared doc, sheet, folder"></label>
      <p class="mini b" style="margin:12px 0 6px">TEACHERS INVOLVED</p>
      ${teacherChecks('t', p.teacherIds)}
      <p class="mini">Milestones and updates are added on the project's own page — that is where the work actually gets tracked.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delproject">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delproject', dlg);
      if (del) del.addEventListener('click', () => {
        close();
        confirmDialog('Delete project', `“${p.name}” and its milestones and updates will be removed. Meetings filed against it keep their notes but lose the link.`, () => {
          DB.projects = DB.projects.filter((x) => x.id !== p.id);
          DB.meetings.forEach((m) => { if (m.project === p.id) m.project = ''; });
          DB.tasks.forEach((t) => { if (t.project === p.id) t.project = ''; });
          save('meetings'); save('tasks');
          go('work/projects');
          saveRender('projects');
        }, 'Delete');
      });
    },
    onSubmit: (d) => {
      const name = d.name.trim();
      if (!name) { toast('A project needs a name.', 'bad'); return false; }
      if (d.start && d.due && d.due < d.start) { toast('The due date is before the start date.', 'bad'); return false; }
      Object.assign(p, {
        name, summary: d.summary.trim(), status: d.status, health: d.health,
        lead: d.lead.trim(), start: d.start, due: d.due, link: d.link.trim(),
        teacherIds: pickedTeachers(d, 't'),
      });
      if (!existing) DB.projects.push(p);
      saveRender('projects');
    },
  });
}

function milestoneDialog(p, existing) {
  const m = existing || { id: uid(), title: '', due: '', done: false, doneOn: '' };
  openDialog({
    title: existing ? 'Edit milestone' : 'Add a milestone',
    body: `
      <label class="f"><span>Milestone</span><input name="title" value="${attr(m.title)}" placeholder="what has to be true"></label>
      <div class="row">
        <label class="f"><span>Due</span><input name="due" type="date" value="${attr(m.due || '')}"></label>
        <label class="f"><span><input type="checkbox" name="done"${m.done ? ' checked' : ''}> Done</span></label>
      </div>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delms">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delms', dlg);
      if (del) del.addEventListener('click', () => {
        p.milestones = (p.milestones || []).filter((x) => x.id !== m.id);
        close(); saveRender('projects');
      });
    },
    onSubmit: (d) => {
      const title = d.title.trim();
      if (!title) { toast('A milestone needs a name.', 'bad'); return false; }
      const wasDone = m.done;
      Object.assign(m, { title, due: d.due, done: !!d.done });
      m.doneOn = m.done ? (wasDone && m.doneOn ? m.doneOn : todayISO()) : '';
      if (!existing) (p.milestones = p.milestones || []).push(m);
      saveRender('projects');
    },
  });
}

function updateDialog(p, existing) {
  const u = existing || { id: uid(), date: todayISO(), text: '' };
  openDialog({
    title: existing ? 'Edit update' : 'Log an update',
    wide: true,
    body: `
      <label class="f"><span>Date</span><input name="date" type="date" value="${attr(u.date)}" style="max-width:200px"></label>
      <label class="f"><span>What moved</span><textarea name="text" rows="4" placeholder="What happened, what is now blocked, what you decided.">${esc(u.text)}</textarea></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delupd">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delupd', dlg);
      if (del) del.addEventListener('click', () => {
        p.updates = (p.updates || []).filter((x) => x.id !== u.id);
        close(); saveRender('projects');
      });
    },
    onSubmit: (d) => {
      const text = d.text.trim();
      if (!text) { toast('Write what moved.', 'bad'); return false; }
      Object.assign(u, { date: d.date || todayISO(), text });
      if (!existing) (p.updates = p.updates || []).push(u);
      saveRender('projects');
    },
  });
}

function meetingDialog(existing, preset) {
  const m = existing || {
    id: uid(), date: todayISO(), time: '', kind: (preset && preset.kind) || 'dept', title: '',
    attendees: '', teacherIds: [], project: (preset && preset.project) || '',
    agenda: '', notes: '', decisions: '', actions: [],
  };
  openDialog({
    title: existing ? 'Edit meeting' : 'Log a meeting',
    wide: true,
    body: `
      <label class="f"><span>Title</span><input name="title" value="${attr(m.title)}" placeholder="e.g. Monthly department meeting"></label>
      <div class="row">
        <label class="f"><span>Kind</span><select name="kind">${MEETING_KINDS.map(([v, l]) => `<option value="${v}"${m.kind === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(m.date)}"></label>
        <label class="f"><span>Time (optional)</span><input name="time" type="time" value="${attr(m.time || '')}"></label>
      </div>
      ${DB.projects.length ? `<label class="f"><span>About a project</span><select name="project"><option value="">— none —</option>
        ${DB.projects.map((p) => `<option value="${attr(p.id)}"${m.project === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      <label class="f"><span>Others present (free text)</span><input name="attendees" value="${attr(m.attendees || '')}" placeholder="names from outside the register"></label>
      <p class="mini b" style="margin:12px 0 6px">TEACHERS PRESENT</p>
      ${teacherChecks('t', m.teacherIds)}
      <label class="f"><span>Agenda</span><textarea name="agenda" rows="2" placeholder="What it was called for.">${esc(m.agenda || '')}</textarea></label>
      <label class="f"><span>Notes</span><textarea name="notes" rows="5" placeholder="What was actually said.">${esc(m.notes || '')}</textarea></label>
      <label class="f"><span>Decisions</span><textarea name="decisions" rows="3" placeholder="What was settled — this is the part management reads.">${esc(m.decisions || '')}</textarea></label>
      <p class="mini">Actions are added on the meeting's own page, so each one can carry an owner and a date.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delmeeting">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delmeeting', dlg);
      if (del) del.addEventListener('click', () => {
        close();
        confirmDialog('Delete meeting', `“${m.title || meetingKindLabel(m.kind)}” of ${fmtDate(m.date)} and its actions will be removed.`, () => {
          DB.meetings = DB.meetings.filter((x) => x.id !== m.id);
          go('work/meetings');
          saveRender('meetings');
        }, 'Delete');
      });
    },
    onSubmit: (d) => {
      if (!d.date) { toast('A meeting needs a date.', 'bad'); return false; }
      if (!d.title.trim() && !d.notes.trim()) { toast('Give it a title or some notes.', 'bad'); return false; }
      Object.assign(m, {
        date: d.date, time: d.time || '', kind: d.kind, title: d.title.trim(),
        attendees: d.attendees.trim(), teacherIds: pickedTeachers(d, 't'),
        project: d.project || '', agenda: d.agenda.trim(), notes: d.notes.trim(),
        decisions: d.decisions.trim(),
      });
      if (!existing) DB.meetings.push(m);
      saveRender('meetings');
    },
  });
}

function meetingActionDialog(m, existing) {
  const a = existing || { id: uid(), text: '', owner: '', due: '', done: false };
  openDialog({
    title: existing ? 'Edit action' : 'Add an action',
    body: `
      <label class="f"><span>Action</span><input name="text" value="${attr(a.text)}" placeholder="what has to happen"></label>
      <div class="row">
        <label class="f"><span>Owner</span><input name="owner" value="${attr(a.owner || '')}" list="ownerlist" placeholder="who does it"></label>
        <label class="f"><span>Due</span><input name="due" type="date" value="${attr(a.due || '')}"></label>
      </div>
      <datalist id="ownerlist">${activeTeachers().map((t) => `<option value="${attr(t.name)}">`).join('')}
        <option value="${attr((DB.settings.name || 'me').trim() || 'me')}"></datalist>
      <label class="f"><span><input type="checkbox" name="done"${a.done ? ' checked' : ''}> Already done</span></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delact">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delact', dlg);
      if (del) del.addEventListener('click', () => {
        m.actions = (m.actions || []).filter((x) => x.id !== a.id);
        close(); saveRender('meetings');
      });
    },
    onSubmit: (d) => {
      const text = d.text.trim();
      if (!text) { toast('An action needs words.', 'bad'); return false; }
      Object.assign(a, { text, owner: d.owner.trim(), due: d.due, done: !!d.done });
      if (!existing) (m.actions = m.actions || []).push(a);
      saveRender('meetings');
    },
  });
}

/* ---- the projects board ---- */

/** The observation plan is a project too, but its progress lives in the plan
 *  rather than in milestones, so its card reads from there. */
const isQAProject = (p) => p.link === QA_LINK && qaSlots().length > 0;

function projectCard(p) {
  if (isQAProject(p)) {
    const st = qaStats();
    return `<div class="pjcard click" data-project="${attr(p.id)}">
      <div class="pjhead">
        <div class="grow"><div class="pjname">${esc(p.name)}</div>
          <div class="mini mut">Observation plan · ${esc(fmtDate(qaPlan().from))} – ${esc(fmtDate(qaPlan().to))}</div></div>
        <span class="pill ${st.behind ? 'bad' : HEALTH_PILL[p.health] || ''}">${st.behind ? st.behind + ' unwritten' : esc(projectHealthLabel(p.health))}</span>
      </div>
      ${p.summary ? `<p class="pjsum">${esc(p.summary.slice(0, 150))}${p.summary.length > 150 ? '…' : ''}</p>` : ''}
      <div class="pjbar"><span style="width:${st.pct}%"></span></div>
      <div class="pjmeta">
        <span>${st.done}/${st.planned} classes observed</span>
        <span>${st.seen}/${st.teachers} teachers</span>
        <span>${st.open} open slots</span>
        <span>${st.daysLeft} days left</span>
      </div>
    </div>`;
  }
  const pr = projectProgress(p);
  const next = nextMilestone(p);
  const late = (p.milestones || []).filter((m) => !m.done && m.due && daysUntil(m.due) < 0).length;
  const silent = p.status === 'active' ? projectSilence(p) : null;
  return `<div class="pjcard click" data-project="${attr(p.id)}">
    <div class="pjhead">
      <div class="grow"><div class="pjname">${esc(p.name)}</div>
        <div class="mini mut">${esc(projectStatusLabel(p.status))}${p.lead ? ' · ' + esc(p.lead) : ''}${p.due ? ' · due ' + esc(fmtDate(p.due)) : ''}</div></div>
      ${p.status === 'active' || p.status === 'paused'
        ? `<span class="pill ${HEALTH_PILL[p.health] || ''}">${esc(projectHealthLabel(p.health))}</span>`
        : `<span class="pill ${STATE_PILL[p.status] || ''}">${esc(projectStatusLabel(p.status))}</span>`}
    </div>
    ${p.summary ? `<p class="pjsum">${esc(p.summary)}</p>` : ''}
    <div class="pjbar"><span style="width:${pr.pct}%"></span></div>
    <div class="pjmeta">
      <span>${pr.counted ? `${pr.done}/${pr.total} milestones` : 'no milestones yet'}</span>
      ${next ? `<span>next: ${esc(next.title)}${next.due ? ' · ' + esc(relDays(next.due)) : ''}</span>` : ''}
      ${late ? `<span class="bad">${late} past its date</span>` : ''}
      ${silent != null && silent > 14 ? `<span class="warn">no update for ${silent}d</span>` : ''}
      ${(p.teacherIds || []).length ? `<span>${(p.teacherIds || []).length} on it</span>` : ''}
    </div>
  </div>`;
}

function renderProjects(view, r) {
  if (r.param) return renderProjectPage(view, r);
  topbar('Projects', { actions: `<button class="btn primary" id="newproject">+ Project</button>` });

  const live = liveProjects();
  const active = projectsByStatus('active');
  const atRisk = live.filter((p) => p.health !== 'on');
  const late = overdueMilestones();
  const ideas = projectsByStatus('idea');
  const done = projectsByStatus('done');
  const dropped = projectsByStatus('dropped');
  const paused = projectsByStatus('paused');
  const stale = active.filter((p) => { const d = projectSilence(p); return d == null || d > 14; });

  const lines = [];
  if (atRisk.length) lines.push({ kind: 'bad', html: `<b>${atRisk.length}</b> not on track` });
  if (late.length) lines.push({ kind: 'warn', html: `<b>${late.length}</b> milestone${late.length === 1 ? '' : 's'} past its date` });
  if (stale.length) lines.push({ kind: 'warn', html: `<b>${stale.length}</b> with no update in a fortnight` });
  if (!lines.length && active.length) lines.push({ kind: 'good', html: 'Every live project on track and written up.' });

  const board = (title, list, sub) => list.length
    ? panel(`${title} · ${list.length}`, `<div class="pjgrid">${list.map(projectCard).join('')}</div>`, { sub })
    : '';

  view.innerHTML = `
    ${DB.projects.length ? hero('Projects', `${faceName('work')} · what is running`, lines) : ''}

    ${DB.projects.length ? `<div class="stats">
      ${statBox(active.length, 'active', paused.length ? `<div class="delta flat">${paused.length} paused</div>` : '')}
      ${statBox(atRisk.length, 'at risk or blocked', atRisk.length ? `<div class="delta down">needs a decision</div>` : `<div class="delta up">all on track</div>`)}
      ${statBox(sum(live.map((p) => projectProgress(p).done)) + '/' + sum(live.map((p) => projectProgress(p).total)), 'milestones done',
        late.length ? `<div class="delta down">${late.length} past its date</div>` : '')}
      ${statBox(done.length, 'finished', ideas.length ? `<div class="delta flat">${ideas.length} on the shelf</div>` : '')}
    </div>` : ''}

    ${board('Active', active, 'Being worked on now')}
    ${board('Paused', paused, 'Parked, not dropped')}
    ${board('Ideas', ideas, 'Not started — no dates, no promises')}
    ${board('Done', done)}
    ${board('Dropped', dropped)}

    ${DB.projects.length ? '' : emptyState('No projects yet',
      'Anything that runs longer than a conversation belongs here — a new placement test, a curriculum rewrite, a teacher training cycle. Milestones give it a progress bar; updates give it a history.',
      `<button class="btn primary" data-act="newproject">Add the first project</button>`)}`;

  const open = () => projectDialog(null);
  const btn = $('#newproject');
  if (btn) btn.addEventListener('click', open);
  on('[data-act="newproject"]', 'click', open, view);
  on('[data-project]', 'click', (e, el) => go(`work/projects/${el.dataset.project}`), view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
}

function renderProjectPage(view, r) {
  const p = projectById(r.param);
  if (!p) { view.innerHTML = emptyState('Project not found', 'It may have been deleted. Go back to the board.'); return; }
  const pr = projectProgress(p);
  const ms = [...(p.milestones || [])].sort((a, b) =>
    String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.title).localeCompare(String(b.title)));
  const updates = [...(p.updates || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const meets = meetingsForProject(p.id);
  const tasks = DB.tasks.filter((t) => t.project === p.id);
  const people = (p.teacherIds || []).map(teacherById).filter(Boolean);
  const silent = projectSilence(p);

  topbar(p.name, {
    crumb: `<a href="${href('work/projects')}">Projects</a> · ${esc(projectStatusLabel(p.status))}`,
    actions: `<button class="btn sm ghost" id="pjmeeting">+ Meeting</button>
      <button class="btn sm" id="pjms">+ Milestone</button>
      <button class="btn primary" id="pjupdate">Log an update</button>
      <button class="btn" id="pjedit">Edit</button>`,
  });

  view.innerHTML = `
    ${isQAProject(p) ? (() => {
      const st = qaStats();
      return panel('The observation plan', `<div class="list">
        <div class="list-row click" data-goto="work/qa">
          <div class="grow"><div class="t">${st.done} of ${st.planned} classes observed · ${st.written} written up</div>
            <div class="m">${esc(fmtDate(qaPlan().from))} – ${esc(fmtDate(qaPlan().to))} · ${st.open} open slots · ${st.daysLeft} days left</div></div>
          <span class="pill ${st.behind ? 'bad' : 'ok'}">${st.behind ? st.behind + ' not written up' : 'up to date'}</span>
        </div></div>`, { flush: true, actions: `<a class="btn primary sm" href="${href('work/qa')}">Open the plan</a>`,
          sub: 'The day-by-day schedule and every class write-up live there' });
    })() : ''}

    <div class="stats">
      ${statBox(`${pr.pct}%`, 'complete', pr.counted ? `<div class="delta flat">${pr.done} of ${pr.total} milestones</div>` : `<div class="delta flat">no milestones set</div>`)}
      ${statBox(projectHealthLabel(p.health), 'health',
        p.due ? `<div class="delta ${daysUntil(p.due) < 0 ? 'down' : 'flat'}">${daysUntil(p.due) < 0 ? 'overdue' : 'due'} ${esc(relDays(p.due))}</div>` : '')}
      ${statBox(updates.length, 'updates logged', silent == null ? `<div class="delta down">never written up</div>`
        : `<div class="delta ${silent > 14 ? 'down' : 'flat'}">last ${silent}d ago</div>`)}
      ${statBox(meets.length, 'meetings about it', tasks.length ? `<div class="delta flat">${tasks.filter((t) => t.status !== 'done').length} open tasks</div>` : '')}
    </div>

    ${p.summary || p.lead || people.length || p.link ? panel('The project', `
      ${p.summary ? `<p class="rp-p" style="margin-bottom:10px">${esc(p.summary)}</p>` : ''}
      <div class="list">
        ${p.lead ? `<div class="list-row"><div class="grow">Lead</div><span>${esc(p.lead)}</span></div>` : ''}
        ${p.start ? `<div class="list-row"><div class="grow">Started</div><span>${esc(fmtDate(p.start))}</span></div>` : ''}
        ${p.due ? `<div class="list-row"><div class="grow">Due</div><span class="pill ${dueClass(p.due)}">${esc(fmtDate(p.due))}</span></div>` : ''}
        ${people.length ? `<div class="list-row"><div class="grow">Teachers on it</div><span>${people.map((t) => esc(t.name)).join(', ')}</span></div>` : ''}
        ${p.link ? `<div class="list-row"><div class="grow">Link</div><a href="${attr(p.link)}" target="_blank" rel="noopener">open</a></div>` : ''}
      </div>`) : ''}

    ${panel(`Milestones · ${pr.counted ? `${pr.done}/${pr.total}` : '0'}`, ms.length ? `<div class="list">${ms.map((m) => `
      <div class="list-row">
        <label style="display:flex;align-items:center"><input type="checkbox" data-ms="${attr(m.id)}"${m.done ? ' checked' : ''}></label>
        <div class="grow click" data-msedit="${attr(m.id)}"><div class="t ${m.done ? 'done-text' : ''}">${esc(m.title)}</div>
          <div class="m">${m.done ? (m.doneOn ? 'done ' + esc(fmtDate(m.doneOn)) : 'done') : m.due ? 'due ' + esc(fmtDate(m.due)) : 'no date'}</div></div>
        ${!m.done && m.due ? `<span class="pill ${dueClass(m.due)}">${esc(relDays(m.due))}</span>` : ''}
      </div>`).join('')}</div>`
      : emptyState('No milestones', 'Break it into the three or four things that have to be true. The progress bar is built from them.',
        `<button class="btn sm" data-act="ms">Add a milestone</button>`), { flush: true })}

    ${panel('Updates', updates.length ? updates.map((u) => `
      <div class="daygroup">
        <h4>${esc(fmtDate(u.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }))}</h4>
        <div class="entry click" data-upd="${attr(u.id)}">
          <span class="pill accent" style="align-self:flex-start">Update</span>
          <div class="body">${esc(u.text)}</div>
        </div>
      </div>`).join('')
      : emptyState('Nothing written up yet', 'An update is the record of what moved and what is stuck. It is what the monthly report quotes.',
        `<button class="btn sm" data-act="upd">Log the first update</button>`), { flush: true })}

    ${meets.length ? panel(`Meetings about this · ${meets.length}`, `<div class="list">${meets.map((m) => `
      <div class="list-row click" data-meeting="${attr(m.id)}">
        <div class="grow"><div class="t">${esc(m.title || meetingKindLabel(m.kind))}</div>
          <div class="m">${esc(meetingKindLabel(m.kind))} · ${esc(fmtDate(m.date))}</div></div>
        ${meetingActionCount(m).total ? `<span class="pill">${meetingActionCount(m).done}/${meetingActionCount(m).total} actions</span>` : ''}
      </div>`).join('')}</div>`, { flush: true }) : ''}

    ${tasks.length ? panel(`Tasks · ${tasks.length}`, `<div class="list">${tasks.map((t) => `
      <div class="list-row click" data-task="${attr(t.id)}">
        <div class="grow"><div class="t ${t.status === 'done' ? 'done-text' : ''}">${esc(t.title)}</div>
          <div class="m">${esc(STATUSES.find((x) => x[0] === t.status)[1])}${t.due ? ' · ' + esc(fmtDate(t.due)) : ''}</div></div>
        ${t.due && t.status !== 'done' ? `<span class="pill ${dueClass(t.due)}">${esc(relDays(t.due))}</span>` : ''}
      </div>`).join('')}</div>`, { flush: true }) : ''}`;

  $('#pjedit').addEventListener('click', () => projectDialog(p));
  $('#pjms').addEventListener('click', () => milestoneDialog(p));
  $('#pjupdate').addEventListener('click', () => updateDialog(p));
  $('#pjmeeting').addEventListener('click', () => meetingDialog(null, { kind: 'project', project: p.id }));
  on('[data-act="ms"]', 'click', () => milestoneDialog(p), view);
  on('[data-act="upd"]', 'click', () => updateDialog(p), view);
  on('[data-msedit]', 'click', (e, el) => {
    const m = (p.milestones || []).find((x) => x.id === el.dataset.msedit);
    if (m) milestoneDialog(p, m);
  }, view);
  on('[data-upd]', 'click', (e, el) => {
    const u = (p.updates || []).find((x) => x.id === el.dataset.upd);
    if (u) updateDialog(p, u);
  }, view);
  on('[data-meeting]', 'click', (e, el) => go(`work/meetings/${el.dataset.meeting}`), view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
  on('[data-task]', 'click', (e, el) => {
    const t = taskById(el.dataset.task);
    if (t) taskDialog(t, t.face);
  }, view);
  view.addEventListener('change', (e) => {
    if (!e.target.matches('[data-ms]')) return;
    const m = (p.milestones || []).find((x) => x.id === e.target.dataset.ms);
    if (!m) return;
    m.done = e.target.checked;
    m.doneOn = m.done ? todayISO() : '';
    saveRender('projects');
  });
}
PAGES['work/projects'] = renderProjects;

/* ---- the meeting log ---- */

function renderMeetings(view, r) {
  if (r.param) return renderMeetingPage(view, r);
  topbar('Meetings', { actions: `<button class="btn primary" id="newmeeting">+ Meeting</button>` });

  const all = meetingsSorted();
  const ahead = upcomingMeetings(14).filter((m) => m.date > todayISO());
  const openActs = openMeetingActions();
  const lateActs = openActs.filter((x) => x.a.due && daysUntil(x.a.due) < 0);
  const thisMonth = meetingsIn(`${monthKey(new Date())}-01`, todayISO());

  const lines = [];
  if (lateActs.length) lines.push({ kind: 'bad', html: `<b>${lateActs.length}</b> action${lateActs.length === 1 ? '' : 's'} past its date` });
  if (openActs.length) lines.push({ kind: 'warn', html: `<b>${openActs.length}</b> open action${openActs.length === 1 ? '' : 's'}` });
  if (ahead.length) lines.push({ kind: '', html: `<b>${ahead.length}</b> in the diary` });
  if (!lines.length && all.length) lines.push({ kind: 'good', html: 'Nothing outstanding out of any meeting.' });

  const byMonth = {};
  all.forEach((m) => { (byMonth[String(m.date).slice(0, 7)] = byMonth[String(m.date).slice(0, 7)] || []).push(m); });

  const row = (m) => {
    const c = meetingActionCount(m);
    const who = meetingTeachers(m).length + (m.attendees ? m.attendees.split(',').filter((x) => x.trim()).length : 0);
    return `<div class="list-row click" data-meeting="${attr(m.id)}">
      <span class="pill ${m.kind === 'mgmt' ? 'accent' : ''}">${esc(meetingKindLabel(m.kind))}</span>
      <div class="grow"><div class="t">${esc(m.title || meetingKindLabel(m.kind))}</div>
        <div class="m">${esc(fmtDate(m.date))}${m.time ? ' · ' + esc(m.time) : ''}${who ? ` · ${who} there` : ''}${m.project ? ' · ' + esc(projectName(m.project)) : ''}</div></div>
      ${c.total ? `<span class="pill ${c.done === c.total ? 'ok' : 'warn'}">${c.done}/${c.total}</span>` : ''}
    </div>`;
  };

  view.innerHTML = `
    ${all.length ? hero('Meetings', `${faceName('work')} · the room, not the desk`, lines) : ''}

    ${all.length ? `<div class="stats">
      ${statBox(all.length, 'logged', thisMonth.length ? `<div class="delta flat">${thisMonth.length} this month</div>` : '')}
      ${statBox(ahead.length, 'in the next fortnight')}
      ${statBox(openActs.length, 'open actions', lateActs.length ? `<div class="delta down">${lateActs.length} past its date</div>` : '')}
      ${statBox(new Set(all.map((m) => m.kind)).size, 'kinds of meeting')}
    </div>` : ''}

    ${ahead.length ? panel('Coming up', `<div class="list">${ahead.map(row).join('')}</div>`, { flush: true }) : ''}

    ${openActs.length ? panel(`Open actions · ${openActs.length}`, `<div class="list">${openActs.slice(0, 12).map(({ m, a }) => `
      <div class="list-row click" data-meeting="${attr(m.id)}">
        <div class="grow"><div class="t">${esc(a.text)}</div>
          <div class="m">${a.owner ? esc(a.owner) + ' · ' : ''}${esc(m.title || meetingKindLabel(m.kind))} · ${esc(fmtDate(m.date))}</div></div>
        ${a.due ? `<span class="pill ${dueClass(a.due)}">${esc(relDays(a.due))}</span>` : '<span class="pill">no date</span>'}
      </div>`).join('')}</div>`, { flush: true, sub: 'Agreed in a room and not yet ticked' }) : ''}

    ${Object.keys(byMonth).sort().reverse().map((mk) => panel(deptMonthName(mk) + ` · ${byMonth[mk].length}`,
      `<div class="list">${byMonth[mk].map(row).join('')}</div>`, { flush: true })).join('')}

    ${all.length ? '' : emptyState('No meetings logged',
      'Department meetings, meetings with management, project meetings, parents — anything with more than one person in the room. Each one keeps its decisions and its actions, and both land in the monthly report.',
      `<button class="btn primary" data-act="newmeeting">Log the first meeting</button>`)}`;

  const open = () => meetingDialog(null);
  const btn = $('#newmeeting');
  if (btn) btn.addEventListener('click', open);
  on('[data-act="newmeeting"]', 'click', open, view);
  on('[data-meeting]', 'click', (e, el) => go(`work/meetings/${el.dataset.meeting}`), view);
}

function renderMeetingPage(view, r) {
  const m = meetingById(r.param);
  if (!m) { view.innerHTML = emptyState('Meeting not found', 'It may have been deleted. Go back to the log.'); return; }
  const acts = [...(m.actions || [])].sort((a, b) =>
    Number(a.done) - Number(b.done) || String(a.due || '9999').localeCompare(String(b.due || '9999')));
  const c = meetingActionCount(m);
  const present = meetingTeachers(m);

  topbar(m.title || meetingKindLabel(m.kind), {
    crumb: `<a href="${href('work/meetings')}">Meetings</a> · ${esc(meetingKindLabel(m.kind))} · ${esc(fmtDate(m.date))}${m.time ? ' · ' + esc(m.time) : ''}`,
    actions: `<button class="btn" id="mtaction">+ Action</button><button class="btn primary" id="mtedit">Edit</button>`,
  });

  const block = (title, text) => text ? panel(title, `<p class="rp-p" style="white-space:pre-wrap">${esc(text)}</p>`) : '';

  view.innerHTML = `
    <div class="stats">
      ${statBox(fmtDate(m.date, { day: 'numeric', month: 'short' }), 'held', m.time ? `<div class="delta flat">${esc(m.time)}</div>` : '')}
      ${statBox(present.length + (m.attendees ? m.attendees.split(',').filter((x) => x.trim()).length : 0), 'people there',
        present.length ? `<div class="delta flat">${present.length} from the register</div>` : '')}
      ${statBox(`${c.done}/${c.total}`, 'actions closed', c.total && c.done === c.total ? `<div class="delta up">all done</div>` : '')}
      ${statBox(m.project ? projectName(m.project) : '—', 'project', m.project ? `<div class="delta flat">linked</div>` : '')}
    </div>

    ${present.length || m.attendees ? panel('Present', `<div class="wrap">
      ${present.map((t) => `<span class="pill click" data-teacher="${attr(t.id)}">${esc(t.name)}</span>`).join('')}
      ${(m.attendees || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => `<span class="pill">${esc(x)}</span>`).join('')}
    </div>`) : ''}

    ${block('Agenda', m.agenda)}
    ${block('Notes', m.notes)}
    ${block('Decisions', m.decisions)}

    ${panel(`Actions · ${c.total}`, acts.length ? `<div class="list">${acts.map((a) => `
      <div class="list-row">
        <label style="display:flex;align-items:center"><input type="checkbox" data-act-id="${attr(a.id)}"${a.done ? ' checked' : ''}></label>
        <div class="grow click" data-actedit="${attr(a.id)}"><div class="t ${a.done ? 'done-text' : ''}">${esc(a.text)}</div>
          <div class="m">${a.owner ? esc(a.owner) : 'nobody named'}${a.due ? ' · due ' + esc(fmtDate(a.due)) : ''}</div></div>
        ${!a.done && a.due ? `<span class="pill ${dueClass(a.due)}">${esc(relDays(a.due))}</span>` : ''}
      </div>`).join('')}</div>`
      : emptyState('No actions', 'A meeting that produced nothing to do is worth recording as exactly that.',
        `<button class="btn sm" data-act="newact">Add an action</button>`), { flush: true })}

    ${m.project ? panel('Project', `<div class="list"><div class="list-row click" data-project="${attr(m.project)}">
      <div class="grow"><div class="t">${esc(projectName(m.project))}</div>
        <div class="m">${esc(projectStatusLabel((projectById(m.project) || {}).status))}</div></div>
      <span class="pill">open</span></div></div>`, { flush: true }) : ''}`;

  $('#mtedit').addEventListener('click', () => meetingDialog(m));
  $('#mtaction').addEventListener('click', () => meetingActionDialog(m));
  on('[data-act="newact"]', 'click', () => meetingActionDialog(m), view);
  on('[data-actedit]', 'click', (e, el) => {
    const a = (m.actions || []).find((x) => x.id === el.dataset.actedit);
    if (a) meetingActionDialog(m, a);
  }, view);
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
  on('[data-project]', 'click', (e, el) => go(`work/projects/${el.dataset.project}`), view);
  view.addEventListener('change', (e) => {
    if (!e.target.matches('[data-act-id]')) return;
    const a = (m.actions || []).find((x) => x.id === e.target.dataset.actId);
    if (a) { a.done = e.target.checked; saveRender('meetings'); }
  });
}
PAGES['work/meetings'] = renderMeetings;


/* ======================================== 5e. the QA observation plan =====
 * Project 1 has a shape no generic project board can hold: a day-by-day
 * schedule of individual classes, each of which needs its own write-up. It
 * gets its own page, built around the one question asked every evening —
 * what am I observing today, and have I written it up.
 * ========================================================================= */

const QA_STATES = [['planned', 'Planned'], ['done', 'Observed'], ['missed', 'Missed']];
/** A project whose `link` is this is the observation plan wearing a project's hat. */
const QA_LINK = '#work/qa';
const qaPlan = () => DB.qa;
const qaSlots = () => qaPlan().slots || [];
const qaPending = () => qaPlan().pending || [];
/** A slot with nobody in it is an open slot — kept so the plan does not move
 *  when a teacher is finally added. */
const qaFilled = () => qaSlots().filter((s) => s.name);
const qaOpen = () => qaSlots().filter((s) => !s.name);
const qaDone = () => qaSlots().filter((s) => s.status === 'done');
const qaMissed = () => qaSlots().filter((s) => s.status === 'missed');
/** A class has been written up when there are words on it, not merely a tick. */
const qaHasWords = (s) => !!((s.went || '').trim() || (s.improve || '').trim() || (s.notes || '').trim());
const qaWritten = () => qaDone().filter(qaHasWords);
/** The daily nag: a class whose day has passed with nothing recorded, and a
 *  class marked observed that still has no words on it. Ticking it done is
 *  not the same as writing it up, so both stay on the list. */
const qaBehind = () => qaFilled()
  .filter((s) => (s.status === 'planned' && s.date < todayISO()) || (s.status === 'done' && !qaHasWords(s)))
  .sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);
const qaOn = (iso) => qaSlots().filter((s) => s.date === iso).sort((a, b) => a.n - b.n);
const qaDates = () => [...new Set(qaSlots().map((s) => s.date))].sort();
const qaBranchOn = (iso) => (qaOn(iso).find((s) => s.branch) || {}).branch || '';
/** The next day that still has something planned on it. */
function qaNextDay() {
  const today = todayISO();
  return qaDates().find((d) => d >= today && qaOn(d).some((s) => s.name && s.status === 'planned')) || '';
}
const qaSlotById = (id) => qaSlots().find((s) => s.id === id);

/** One row per teacher in the plan: how many classes, how many written up. */
function qaTeacherRows() {
  const by = new Map();
  qaFilled().forEach((s) => {
    const k = s.name;
    if (!by.has(k)) by.set(k, { name: k, tier: s.tier || '', teacherId: s.teacherId || '', planned: 0, done: 0, missed: 0, dates: [] });
    const r = by.get(k);
    r.planned++;
    if (s.status === 'done') r.done++;
    if (s.status === 'missed') r.missed++;
    r.dates.push(s.date);
  });
  const order = { 1: 0, 2: 1, 3: 2, exp: 3 };
  return [...by.values()].sort((a, b) =>
    (order[a.tier] == null ? 9 : order[a.tier]) - (order[b.tier] == null ? 9 : order[b.tier])
    || b.planned - a.planned || a.name.localeCompare(b.name));
}

function qaStats() {
  const filled = qaFilled();
  const done = qaDone();
  const left = daysBetween(new Date(), fromISO(qaPlan().to || todayISO()));
  return {
    planned: filled.length,
    done: done.length,
    missed: qaMissed().length,
    written: qaWritten().length,
    open: qaOpen().length,
    behind: qaBehind().length,
    pct: filled.length ? Math.round((done.length / filled.length) * 100) : 0,
    teachers: new Set(filled.map((s) => s.name)).size,
    seen: new Set(done.map((s) => s.name)).size,
    daysLeft: left,
  };
}

/** The weeks of the plan, Monday-anchored, for the schedule table. */
function qaWeeks() {
  const out = [];
  qaDates().forEach((d) => {
    const wk = toISO(weekStart(d));
    let row = out.find((x) => x.week === wk);
    if (!row) out.push((row = { week: wk, days: [] }));
    row.days.push(d);
  });
  return out;
}

/** A done slot, in the same shape as a department observation, so the report
 *  and the department page can count it without a second code path. */
function qaObservations() {
  return qaDone().map((s) => ({
    id: 'qa-' + s.id, qaId: s.id, teacherId: s.teacherId || '', teacherName: s.name,
    date: s.observedOn || s.date, group: s.group || '', done: true,
    scores: s.scores || {}, notes: [s.went, s.improve].filter(Boolean).join(' · '),
    actions: s.action || '', source: 'qa',
  }));
}
/** Every observation the desk knows about: hand-entered and from the QA plan. */
const allObservations = () => [...obsRows(), ...qaObservations()];
const allObsFor = (tid) => allObservations().filter((o) => o.teacherId === tid)
  .sort((a, b) => String(b.date).localeCompare(String(a.date)));

const QA_WINDOWS = [
  ['Even days', 'Shaxriston', 'classes ending before 16:00'],
  ['Even days', 'Drujba', 'classes ending by about 15:00 — travel to Shaxriston'],
  ['Odd days', 'Drujba', 'classes ending before 18:00'],
  ['Odd days', 'Shaxriston', 'classes ending by about 17:00 — travel to Drujba'],
];

/* ---- writing up one class ---- */

function qaFeedbackDialog(s) {
  const scale = (k, l) => `<label class="f"><span>${esc(l)}</span>
    <select name="s_${k}">
      <option value="">—</option>
      ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}"${Number((s.scores || {})[k]) === n ? ' selected' : ''}>${n}</option>`).join('')}
    </select></label>`;
  openDialog({
    title: `${s.name || 'Open slot'} · ${fmtDate(s.date)}`,
    submitLabel: 'Save the write-up',
    wide: true,
    body: `
      <p class="mini mut" style="margin:0 0 10px">${esc(s.branch || 'no branch')} · class ${s.n}${s.group ? ' · ' + esc(s.group) : ''}</p>
      <div class="row">
        <label class="f"><span>How it went</span><select name="status">
          ${QA_STATES.map(([v, l]) => `<option value="${v}"${s.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Observed on</span><input name="observedOn" type="date" value="${attr(s.observedOn || s.date)}"></label>
        <label class="f"><span>Group</span><input name="group" value="${attr(s.group || '')}" placeholder="gr. 2"></label>
      </div>
      <p class="mini b" style="margin:14px 0 6px">SCORES · 1 to 5, leave blank for anything you did not look at</p>
      <div class="row">${OBS_CRITERIA.slice(0, 3).map(([k, l]) => scale(k, l)).join('')}</div>
      <div class="row">${OBS_CRITERIA.slice(3).map(([k, l]) => scale(k, l)).join('')}<div style="flex:1"></div></div>
      <label class="f"><span>What went well</span><textarea name="went" rows="3">${esc(s.went || '')}</textarea></label>
      <label class="f"><span>What to improve</span><textarea name="improve" rows="3">${esc(s.improve || '')}</textarea></label>
      <label class="f"><span>Agreed with the teacher</span><input name="action" value="${attr(s.action || '')}" placeholder="the one thing they will change"></label>
      <label class="f"><span>Anything else</span><textarea name="notes" rows="2">${esc(s.notes || '')}</textarea></label>`,
    onSubmit: (d) => {
      const scores = {};
      OBS_CRITERIA.forEach(([k]) => { const v = Number(d['s_' + k]); if (v >= 1 && v <= 5) scores[k] = v; });
      Object.assign(s, {
        status: d.status, observedOn: d.observedOn || s.date, group: d.group.trim(), scores,
        went: d.went.trim(), improve: d.improve.trim(), action: d.action.trim(), notes: d.notes.trim(),
      });
      saveRender('qa');
    },
  });
}

/** Put a teacher who was waiting on groups into one of the open slots. */
function qaAssignDialog(s) {
  const waiting = qaPending();
  openDialog({
    title: `Fill the open slot · ${fmtDate(s.date)}`,
    submitLabel: 'Put them in',
    body: `
      <p class="mini mut" style="margin:0 0 10px">${esc(s.branch || 'no branch set')} · class ${s.n}</p>
      <label class="f"><span>Teacher</span><input name="name" value="${attr(s.name || '')}" list="qawaiting" placeholder="name"></label>
      <datalist id="qawaiting">${waiting.map((p) => `<option value="${attr(p.name)}">`).join('')}
        ${activeTeachers().map((t) => `<option value="${attr(t.name)}">`).join('')}</datalist>
      <div class="row">
        <label class="f"><span>Branch</span><input name="branch" value="${attr(s.branch || '')}"></label>
        <label class="f"><span>Group</span><input name="group" value="${attr(s.group || '')}" placeholder="gr. 1"></label>
      </div>
      <p class="mini">Open slots were left in the plan on purpose, so filling one does not move anything else.</p>`,
    extraFooter: s.name ? `<button type="button" class="btn danger left" id="qaclear">Empty the slot</button>` : '',
    onOpen: (dlg, close) => {
      const c = $('#qaclear', dlg);
      if (c) c.addEventListener('click', () => {
        Object.assign(s, { name: '', teacherId: '', tier: '', group: '', status: 'planned' });
        close(); saveRender('qa');
      });
    },
    onSubmit: (d) => {
      const name = d.name.trim();
      if (!name) { toast('Pick a teacher, or use “Empty the slot”.', 'bad'); return false; }
      const match = DB.teachers.find((t) => normName(t.name) === normName(name));
      const waits = waiting.find((p) => normName(p.name) === normName(name));
      Object.assign(s, {
        name, teacherId: match ? match.id : '', tier: (match && match.tier) || (waits && waits.tier) || '',
        branch: d.branch.trim(), group: d.group.trim(),
      });
      saveRender('qa');
    },
  });
}

/* ---- the page ---- */

const QA_CHIP = { done: 'ok', missed: 'bad', planned: '' };

function qaSlotRow(s) {
  const t = s.teacherId ? teacherById(s.teacherId) : null;
  return `<div class="list-row">
    <span class="pill num">${s.n}</span>
    <div class="grow"><div class="t ${s.status === 'done' ? 'done-text' : ''}">${s.name ? esc(s.name) : '<span class="mut">Open slot</span>'}</div>
      <div class="m">${esc(s.branch || '—')}${s.group ? ' · ' + esc(s.group) : ''}${t ? ' · tier ' + esc(t.tier || '?') : ''}</div></div>
    ${s.status === 'done' ? `<span class="pill ok">written up</span>`
      : s.status === 'missed' ? `<span class="pill bad">missed</span>` : ''}
    ${s.name ? `<button class="btn ${s.status === 'done' ? 'sm' : 'primary sm'}" data-fb="${attr(s.id)}">${s.status === 'done' ? 'Edit' : 'Write feedback'}</button>`
      : `<button class="btn sm" data-fill="${attr(s.id)}">Fill</button>`}
  </div>`;
}

function renderQA(view) {
  const p = qaPlan();
  if (!qaSlots().length) {
    topbar('QA plan');
    view.innerHTML = emptyState('No observation plan loaded',
      'The QA plan holds a day-by-day schedule of classes to observe, each with its own write-up. Nothing has been loaded into it yet.');
    return;
  }
  const st = qaStats();
  const today = todayISO();
  const showDay = qaOn(today).length ? today : qaNextDay();
  const todays = showDay ? qaOn(showDay) : [];
  const behind = qaBehind();

  topbar('QA plan', {
    crumb: `${esc(p.title || 'QA of teachers')} · ${esc(fmtDate(p.from))} – ${esc(fmtDate(p.to))}`,
    actions: `<a class="btn sm" href="${href('work/projects')}">Projects</a>
      <a class="btn sm" href="${href('work/dept')}">Department</a>`,
  });

  const lines = [];
  if (behind.length) lines.push({ kind: 'bad', html: `<b>${behind.length}</b> class${behind.length === 1 ? '' : 'es'} without a write-up` });
  if (todays.filter((s) => s.name && s.status === 'planned').length) {
    lines.push({ kind: 'warn', html: `<b>${todays.filter((s) => s.name && s.status === 'planned').length}</b> to observe ${showDay === today ? 'today' : 'on ' + fmtDate(showDay)}` });
  }
  lines.push({ kind: '', html: `<b>${st.done}</b> of <b>${st.planned}</b> done` });
  if (st.daysLeft >= 0) lines.push({ kind: '', html: `<b>${st.daysLeft}</b> days left in the cycle` });

  view.innerHTML = `
    ${hero(p.title || 'QA of teachers', `${faceName('work')} · observation plan`, lines)}

    <div class="stats">
      ${statBox(`${st.done}/${st.planned}`, 'classes observed', `<div class="delta flat">${st.pct}% of the plan</div>`)}
      ${statBox(st.written, 'written up', st.done > st.written ? `<div class="delta down">${st.done - st.written} with no words</div>` : st.done ? `<div class="delta up">every one</div>` : '')}
      ${statBox(`${st.seen}/${st.teachers}`, 'teachers seen', st.missed ? `<div class="delta down">${st.missed} missed</div>` : '')}
      ${statBox(st.open, 'open slots', qaPending().length ? `<div class="delta flat">${qaPending().length} waiting on groups</div>` : '')}
    </div>

    ${panel(showDay === today ? 'Today' : `Next: ${fmtDate(showDay, { weekday: 'long', day: 'numeric', month: 'long' })}`,
      todays.length ? `<div class="list">${todays.map(qaSlotRow).join('')}</div>`
        : emptyState('Nothing scheduled', 'No classes are planned for today or anything after it.'),
      { flush: true, sub: showDay ? `${esc(qaBranchOn(showDay) || 'no branch')} · ${esc(fmtDate(showDay, { weekday: 'long', day: 'numeric', month: 'long' }))}` : '' })}

    ${behind.length ? panel(`Not written up · ${behind.length}`, `<div class="list">${behind.map((s) => `
      <div class="list-row">
        <div class="grow"><div class="t">${esc(s.name)}</div>
          <div class="m">${esc(fmtDate(s.date))} · ${esc(s.branch)} · class ${s.n}${s.group ? ' · ' + esc(s.group) : ''}</div></div>
        <span class="pill ${s.status === 'done' ? 'warn' : 'bad'}">${s.status === 'done' ? 'observed, no words' : 'not recorded'}</span>
        <span class="pill">${esc(relDays(s.date))}</span>
        <button class="btn primary sm" data-fb="${attr(s.id)}">Write it up</button>
      </div>`).join('')}</div>`,
      { flush: true, sub: 'A tick is not a write-up — these stay here until there are words on them' }) : ''}

    ${panel('The plan', qaWeeks().map(({ week, days }) => {
      const wdone = days.flatMap(qaOn).filter((s) => s.status === 'done').length;
      const wplan = days.flatMap(qaOn).filter((s) => s.name).length;
      const span = `${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[days.length - 1], { day: 'numeric', month: 'short' })}`;
      return `<div class="qaweek">
        <h4>${esc(span)} <span class="mut">· ${wdone} of ${wplan} observed</span></h4>
        ${days.map((d) => `<div class="qaday${d === today ? ' now' : ''}">
          <div class="qadate">${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }))}</div>
          <div class="qabranch">${esc(qaBranchOn(d) || '—')}</div>
          <div class="qaslots">${qaOn(d).map((s) => `
            <button class="qachip ${s.name ? (QA_CHIP[s.status] || '') : 'open'}" data-fb="${attr(s.id)}"
              title="${attr(`${s.name || 'Open slot'}${s.group ? ' · ' + s.group : ''} · class ${s.n}`)}">
              ${s.name ? esc(s.name.split(' ')[0]) : '+'}${s.group ? ` <span class="g">${esc(s.group.replace(/^gr\.\s*/, ''))}</span>` : ''}</button>`).join('')}</div>
        </div>`).join('')}
      </div>`;
    }).join(''), { sub: 'Green is written up, red is missed, faint is an open slot. Press any class to write it up.' })}

    ${panel(`Every teacher · ${qaTeacherRows().length}`, `<div class="scroll-x"><table class="data">
      <thead><tr><th>Tier</th><th>Teacher</th><th class="n">Planned</th><th class="n">Observed</th><th>Progress</th><th>Dates</th></tr></thead>
      <tbody>${qaTeacherRows().map((r) => `<tr${r.teacherId ? ` class="click" data-teacher="${attr(r.teacherId)}"` : ''}>
        <td>${esc(r.tier ? (r.tier === 'exp' ? 'Exp' : r.tier) : '—')}</td>
        <td>${esc(r.name)}</td>
        <td class="n">${r.planned}</td>
        <td class="n">${r.done}</td>
        <td><div class="pjbar" style="min-width:70px"><span style="width:${Math.round((r.done / r.planned) * 100)}%"></span></div></td>
        <td class="mini mut">${esc(r.dates.map((d) => fmtDate(d, { day: 'numeric', month: 'short' })).join(', '))}</td>
      </tr>`).join('')}</tbody></table></div>`, { flush: true })}

    ${qaPending().length ? panel(`Waiting on groups · ${qaPending().length}`, `<div class="list">${qaPending().map((x) => `
      <div class="list-row">
        <span class="pill">${esc(x.tier === 'exp' ? 'Exp' : x.tier || '—')}</span>
        <div class="grow"><div class="t">${esc(x.name)}</div><div class="m">${esc(x.branch || 'branch not set')}</div></div>
      </div>`).join('')}</div>`,
      { flush: true, sub: 'They go into the open slots once their groups are sent — press Fill on any open slot above' }) : ''}

    ${panel('When I can observe', `<div class="scroll-x"><table class="data">
      <thead><tr><th>Day</th><th>Branch</th><th>Observe only</th></tr></thead>
      <tbody>${QA_WINDOWS.map((w) => `<tr><td>${esc(w[0])}</td><td>${esc(w[1])}</td><td>${esc(w[2])}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="mini" style="margin:10px 0 0">Odd days are Monday, Wednesday, Friday; even days are Tuesday, Thursday, Saturday.
    If a planned teacher only has classes later than this, swap them with another teacher from the same branch that week.</p>`,
      { flush: true })}`;

  on('[data-fb]', 'click', (e, el) => {
    const s = qaSlotById(el.dataset.fb);
    if (!s) return;
    if (s.name) qaFeedbackDialog(s); else qaAssignDialog(s);
  }, view);
  on('[data-fill]', 'click', (e, el) => { const s = qaSlotById(el.dataset.fill); if (s) qaAssignDialog(s); }, view);
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
}
PAGES['work/qa'] = renderQA;

/* ============================================================ 6. CSV reports */

/** Papa with header:false, then objects built by hand so repeated Google-Forms
 *  question headers survive as "Question", "Question (2)", … instead of collapsing. */
function parseCSV(text) {
  const out = Papa.parse(String(text).replace(/^﻿/, ''), { header: false, skipEmptyLines: 'greedy' });
  const table = out.data.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!table.length) return { headers: [], rows: [] };
  const seen = new Map();
  const headers = table[0].map((h, i) => {
    let name = String(h == null ? '' : h).trim() || `column ${i + 1}`;
    const n = (seen.get(name) || 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} (${n})` : name;
  });
  const rows = table.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, i) => { o[h] = r[i] == null ? '' : String(r[i]).trim(); });
    return o;
  });
  return { headers, rows };
}

const H = (h) => norm(h);
/** first header whose normalised text contains any needle, needles in priority order */
function pickHeader(headers, needles, veto = []) {
  for (const needle of needles) {
    for (const h of headers) {
      const n = H(h);
      if (!n.includes(needle)) continue;
      if (veto.some((v) => n.includes(v))) continue;
      return h;
    }
  }
  return '';
}

const EXAM_ROLES = [
  ['student', 'Student name'], ['score', 'Score'], ['group', 'Group'], ['exam', 'Exam'],
  ['teacher', 'Teacher'], ['date', 'Date'], ['branch', 'Branch'],
  ['math', 'Math section'], ['ebrw', 'EBRW section'], ['total', 'Total'],
];
const SURVEY_ROLES = [
  ['period', 'Timestamp'], ['teacher', 'Teacher'], ['csat', 'Class rating (CSAT)'], ['nps', 'NPS 0–10'],
  ['comment', 'Comment'], ['group', 'Group'], ['student', 'Student name'],
];

function detectKind(headers) {
  const hs = headers.map(H);
  const has = (s) => hs.some((h) => h.includes(s));
  if (has('recommend') || has('quality of the class') || (has('timestamp') && headers.length > 12)) return 'survey';
  if (has('score') || has('mark') || (has('exam') && has('group'))) return 'exam';
  return 'generic';
}

function autoMap(kind, headers) {
  const m = {};
  if (kind === 'exam') {
    m.student = pickHeader(headers, ['student', 'full name', 'name'], ['group', 'teacher']);
    m.score = pickHeader(headers, ['total score', 'score', 'result', 'mark', 'percent'], ['math', 'ebrw', 'reading', 'writing']);
    m.group = pickHeader(headers, ['group', 'class']);
    m.exam = pickHeader(headers, ['exam', 'test', 'mock']);
    m.teacher = pickHeader(headers, ['teacher', 'tutor', 'instructor']);
    m.date = pickHeader(headers, ['date', 'timestamp', 'week']);
    m.branch = pickHeader(headers, ['branch', 'campus', 'location']);
    m.math = pickHeader(headers, ['math']);
    m.ebrw = pickHeader(headers, ['ebrw', 'english', 'verbal', 'reading and writing']);
    m.total = pickHeader(headers, ['total'], ['math', 'ebrw']);
  } else if (kind === 'survey') {
    // prioritised: the English-teacher question must beat any generic "teacher" column,
    // and must never be a math/support-teacher question.
    m.teacher = pickHeader(headers, ['choose your english teacher', 'your english teacher', 'english teacher', 'teacher'], ['math', 'support', 'assistant']);
    m.period = pickHeader(headers, ['timestamp', 'submitted', 'date']);
    m.csat = pickHeader(headers, ['quality of the class (english)', 'quality of the class', 'rate the class', 'quality', 'satisfied'], ['math']);
    m.nps = pickHeader(headers, ['extent would you recommend', 'recommend']);
    m.comment = pickHeader(headers, ['part of the lesson needs improvement', 'needs improvement', 'comment', 'suggestion', 'anything else'], ['math']);
    m.group = pickHeader(headers, ['choose your english group', 'english group', 'group'], ['math']);
    m.student = pickHeader(headers, ['full name', 'your name', 'student']);
  }
  Object.keys(m).forEach((k) => { if (!m[k]) delete m[k]; });
  return m;
}

/** ISO week guessed from a filename, e.g. "week 35", "2026-W35", "2026-08-31". */
function weekFromName(name) {
  const s = String(name || '');
  let m = /(\d{4})[-_ ]?w(\d{1,2})/i.exec(s);
  if (m) return `${m[1]}-W${String(+m[2]).padStart(2, '0')}`;
  m = /\bweek[ _-]?(\d{1,2})\b/i.exec(s);
  if (m) return `${new Date().getFullYear()}-W${String(+m[1]).padStart(2, '0')}`;
  m = /(\d{4})[-_.](\d{2})[-_.](\d{2})/.exec(s);
  if (m) return isoWeek(new Date(+m[1], +m[2] - 1, +m[3]));
  return weekKeyNow();
}

/** Tolerant date parse. `dmy` forces day-first when the file looks European. */
function parseDate(value, dmy) {
  const s = String(value || '').trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s);
  if (m) {
    let a = +m[1], b = +m[2];
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const [d, mo] = (dmy || a > 12) ? [a, b] : [b, a];
    return new Date(y, mo - 1, d);
  }
  const d = new Date(s);
  return isNaN(d) ? null : d;
}
/** Look at a whole column: if any first number exceeds 12, the file is day-first. */
function columnIsDayFirst(rows, key) {
  for (const r of rows) {
    const m = /^(\d{1,2})[\/.\-](\d{1,2})/.exec(String(r[key] || '').trim());
    if (m && +m[1] > 12) return true;
    if (m && +m[2] > 12) return false;
  }
  return false;
}

/* ---- dataset store ---- */
function addDataset({ name, text, url }) {
  const { headers, rows } = parseCSV(text);
  if (!headers.length) { toast('That file has no readable header row.', 'bad'); return null; }
  const kind = detectKind(headers);
  const ds = {
    id: uid(), name, kind, headers, rows,
    map: autoMap(kind, headers),
    week: kind === 'exam' ? weekFromName(name) : '',
    url: url || '',
    added: nowStamp(),
  };
  DB.datasets.unshift(ds);
  save('datasets');
  return ds;
}

async function refetchSheet(ds) {
  if (!ds.url) return;
  const res = await fetch(ds.url);
  if (!res.ok) throw new Error('sheet fetch failed (' + res.status + ') — is the link shared as “anyone with the link”?');
  const text = await res.text();
  const { headers, rows } = parseCSV(text);
  ds.headers = headers; ds.rows = rows;
  save('datasets');
}
function sheetCSVUrl(link) {
  const m = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(link || '');
  if (!m) return '';
  const gid = /[#&?]gid=(\d+)/.exec(link);
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? '&gid=' + gid[1] : ''}`;
}

/* ------------------------------------------------------------ exam engine */

const SCALES = {
  percent: { name: 'percent', t1: 90, t2: 80, t3: 70, low: 60, bin: 10, min: 0, max: 100, unit: '%' },
  sat: { name: 'SAT', t1: 1500, t2: 1400, t3: 1300, low: 1200, bin: 100, min: 400, max: 1600, unit: '' },
};

const groupKey = (g) => norm(g).replace(/[^a-z0-9]/g, '');

/** Who held this group during that week? Falls back to the current holder. */
function teacherForGroup(group, weekLabel) {
  const key = groupKey(group);
  if (!key) return null;
  const when = isoWeekStart(weekLabel) || new Date();
  const holders = DB.teachers.filter((t) => (t.groups || []).some((g) => groupKey(g) === key));
  if (!holders.length) return null;
  const tenured = holders.filter((t) => {
    const inAt = t.joined ? fromISO(t.joined) <= when : true;
    const outAt = t.left ? fromISO(t.left) >= when : true;
    return inAt && outAt;
  });
  return tenured[0] || null; // nobody held it that week — the report nudges you to fix the group list
}

function examRecords(ds) {
  const m = ds.map || {};
  const dayFirst = m.date ? columnIsDayFirst(ds.rows, m.date) : false;
  return ds.rows.map((r) => {
    const math = m.math ? num(r[m.math]) : null;
    const ebrw = m.ebrw ? num(r[m.ebrw]) : null;
    let score = m.total ? num(r[m.total]) : (m.score ? num(r[m.score]) : null);
    if (score == null && math != null && ebrw != null) score = math + ebrw;
    let week = ds.week || weekKeyNow();
    if (m.date) { const d = parseDate(r[m.date], dayFirst); if (d) week = isoWeek(d); }
    const group = m.group ? r[m.group] : '';
    const explicit = m.teacher ? String(r[m.teacher] || '').trim() : '';
    const attributed = explicit || (teacherForGroup(group, week) || {}).name || '';
    return {
      student: m.student ? String(r[m.student] || '').trim() : '',
      score, math, ebrw, group: String(group || '').trim(),
      exam: m.exam ? String(r[m.exam] || '').trim() : '',
      branch: m.branch ? String(r[m.branch] || '').trim() : '',
      teacher: attributed, attributed: !explicit && !!attributed, week,
      dsId: ds.id,
    };
  }).filter((r) => r.score != null && Number.isFinite(r.score));
}

function allExamRecords() {
  return DB.datasets.filter((d) => d.kind === 'exam').flatMap(examRecords);
}

function detectScale(records) {
  const max = Math.max(0, ...records.map((r) => r.score));
  return max <= 100 ? SCALES.percent : SCALES.sat;
}

function aggregate(records, keyFn, scale) {
  const buckets = new Map();
  records.forEach((r) => {
    const k = keyFn(r) || '';
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(r);
  });
  return [...buckets.entries()].map(([key, rs]) => {
    const scores = rs.map((r) => r.score);
    return {
      key: key || '(unset)',
      n: rs.length,
      median: round(median(scores), 1),
      avg: round(mean(scores), 1),
      best: Math.max(...scores),
      t1: pct(scores.filter((s) => s >= scale.t1).length, scores.length),
      t2: pct(scores.filter((s) => s >= scale.t2).length, scores.length),
      low: scores.filter((s) => s < scale.low).length,
    };
  }).sort((a, b) => (b.median || 0) - (a.median || 0));
}

function analyseExam(ds) {
  const pool = allExamRecords();
  const own = pool.filter((r) => r.dsId === ds.id);
  const scale = detectScale(pool.length ? pool : own);
  const periods = [...new Set(pool.map((r) => r.week))].sort();
  const current = [...new Set(own.map((r) => r.week))].sort().pop() || ds.week;
  const prev = periods.filter((p) => p < current).pop() || null;

  const cur = pool.filter((r) => r.week === current);
  const prv = prev ? pool.filter((r) => r.week === prev) : [];
  const curScores = cur.map((r) => r.score);
  const prvScores = prv.map((r) => r.score);

  const kpi = {
    median: round(median(curScores), 1), medianPrev: round(median(prvScores), 1),
    avg: round(mean(curScores), 1), avgPrev: round(mean(prvScores), 1),
    n: cur.length, nPrev: prv.length,
    t1: pct(curScores.filter((s) => s >= scale.t1).length, curScores.length),
    t1Prev: pct(prvScores.filter((s) => s >= scale.t1).length, prvScores.length),
    t2: pct(curScores.filter((s) => s >= scale.t2).length, curScores.length),
    t2Prev: pct(prvScores.filter((s) => s >= scale.t2).length, prvScores.length),
    low: curScores.filter((s) => s < scale.low).length,
    lowPrev: prvScores.filter((s) => s < scale.low).length,
  };

  const byTeacher = aggregate(cur.filter((r) => r.teacher), (r) => r.teacher, scale);
  const byTeacherPrev = new Map(aggregate(prv.filter((r) => r.teacher), (r) => r.teacher, scale).map((x) => [x.key, x]));
  byTeacher.forEach((t) => { const p = byTeacherPrev.get(t.key); t.prev = p ? p.median : null; t.change = p ? round(t.median - p.median, 1) : null; });

  const byGroup = aggregate(cur, (r) => r.group || '(no group)', scale);
  byGroup.forEach((g) => { g.teacher = (cur.find((r) => (r.group || '(no group)') === g.key) || {}).teacher || ''; });
  const byExam = aggregate(cur.filter((r) => r.exam), (r) => r.exam, scale);
  const byBranch = aggregate(cur.filter((r) => r.branch), (r) => r.branch, scale);

  // students matched by normalised name between the last two periods
  const movers = [];
  if (prv.length) {
    const prevByName = new Map();
    prv.forEach((r) => { if (r.student) prevByName.set(normName(r.student), r); });
    cur.forEach((r) => {
      if (!r.student) return;
      const p = prevByName.get(normName(r.student));
      if (p) movers.push({ student: r.student, group: r.group, teacher: r.teacher, from: p.score, to: r.score, change: round(r.score - p.score, 1) });
    });
    movers.sort((a, b) => b.change - a.change);
  }

  // duplicates: same group + same normalised name, twice in the current period
  const dupSeen = new Map();
  const duplicates = [];
  cur.forEach((r) => {
    if (!r.student) return;
    const k = groupKey(r.group) + '|' + normName(r.student);
    if (dupSeen.has(k)) duplicates.push(r.student); else dupSeen.set(k, r);
  });

  const unattributed = [...new Set(cur.filter((r) => !r.teacher).map((r) => r.group).filter(Boolean))];
  const dist = [];
  for (let s = scale.min; s < scale.max; s += scale.bin) {
    dist.push({ label: `${s}–${s + scale.bin - 1}`, from: s, count: cur.filter((r) => r.score >= s && r.score < s + scale.bin).length });
  }

  // median per teacher across every period in the pool (the cross-file trend)
  const trend = { periods, series: [] };
  const teacherNames = [...new Set(pool.filter((r) => r.teacher).map((r) => r.teacher))];
  teacherNames.forEach((name) => {
    trend.series.push({
      name,
      data: periods.map((p) => {
        const s = pool.filter((r) => r.week === p && r.teacher === name).map((r) => r.score);
        return s.length ? round(median(s), 1) : null;
      }),
    });
  });

  const sectionBalance = (() => {
    const withSections = cur.filter((r) => r.math != null && r.ebrw != null);
    if (withSections.length < 3) return null;
    return { math: round(mean(withSections.map((r) => r.math)), 1), ebrw: round(mean(withSections.map((r) => r.ebrw)), 1), n: withSections.length };
  })();

  return { scale, current, prev, cur, prv, kpi, byTeacher, byGroup, byExam, byBranch, movers, duplicates, unattributed, dist, trend, sectionBalance, periods };
}

function examFindings(a) {
  const f = [];
  const u = a.scale.unit;
  if (a.prev && a.kpi.medianPrev != null) {
    const d = round(a.kpi.median - a.kpi.medianPrev, 1);
    f.push({ kind: d > 0 ? 'good' : d < 0 ? 'bad' : '', text: d === 0
      ? `Median held at <b>${a.kpi.median}${u}</b> against ${a.prev}, over ${a.kpi.n} sittings.`
      : `Median ${d > 0 ? 'rose' : 'fell'} <b>${Math.abs(d)}${u}</b> against ${a.prev} — ${a.kpi.medianPrev}${u} → <b>${a.kpi.median}${u}</b> over ${a.kpi.n} sittings.` });
  } else {
    f.push({ kind: '', text: `First period on record (${a.current}): median <b>${a.kpi.median}${u}</b> across <b>${a.kpi.n}</b> sittings. Upload another week to unlock comparisons.` });
  }
  if (a.byTeacher.length >= 2) {
    const top = a.byTeacher[0], bot = a.byTeacher[a.byTeacher.length - 1];
    f.push({ kind: 'warn', text: `Widest teacher gap: <b>${esc(top.key)}</b> ${top.median}${u} vs <b>${esc(bot.key)}</b> ${bot.median}${u} — ${round(top.median - bot.median, 1)}${u} apart.` });
  }
  const risers = a.byTeacher.filter((t) => t.change != null).sort((x, y) => y.change - x.change);
  if (risers.length) {
    const r = risers[0];
    if (r.change > 0) f.push({ kind: 'good', text: `Biggest riser: <b>${esc(r.key)}</b>, up ${r.change}${u} on ${a.prev}.` });
    const droppers = risers.filter((t) => t.change <= -(a.scale.bin / 2));
    droppers.forEach((d) => f.push({ kind: 'bad', text: `Worth a 1-1: <b>${esc(d.key)}</b> is down ${Math.abs(d.change)}${u} (${d.prev}${u} → ${d.median}${u}, n=${d.n}).` }));
  }
  if (a.sectionBalance) {
    const b = a.sectionBalance;
    const gap = round(b.math - b.ebrw, 1);
    f.push({ kind: Math.abs(gap) > a.scale.bin ? 'warn' : '', text: `Section balance over ${b.n} students: math <b>${b.math}</b> vs EBRW <b>${b.ebrw}</b> (${gap > 0 ? 'math' : 'EBRW'} ahead by ${Math.abs(gap)}).` });
  }
  f.push({ kind: a.kpi.low ? 'warn' : 'good', text: `<b>${a.kpi.t1}%</b> at or above ${a.scale.t1}${u}, <b>${a.kpi.t2}%</b> above ${a.scale.t2}${u}, and <b>${a.kpi.low}</b> below ${a.scale.low}${u}.` });
  if (a.movers.length) {
    const up = a.movers.filter((m) => m.change > 0).length;
    const down = a.movers.filter((m) => m.change < 0).length;
    f.push({ kind: '', text: `Matched <b>${a.movers.length}</b> students across both periods — ${up} improved, ${down} slipped.` });
  }
  if (a.duplicates.length) f.push({ kind: 'warn', text: `Duplicate rows detected for ${a.duplicates.length} name(s) in the same group: ${esc([...new Set(a.duplicates)].slice(0, 5).join(', '))}.` });
  if (a.unattributed.length) f.push({ kind: 'warn', text: `${a.unattributed.length} group(s) have no teacher set — open a teacher, Edit → Admin, and list their groups: ${esc(a.unattributed.slice(0, 6).join(', '))}.` });
  return f;
}

/* ---------------------------------------------------------- survey engine */

const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthLabel = (k) => {
  const m = /^(\d{4})-(\d{2})$/.exec(k || '');
  return m ? `${MONTHS[+m[2] - 1].slice(0, 3)} ${m[1]}` : k || '—';
};

function surveyRecords(ds) {
  const m = ds.map || {};
  const dayFirst = m.period ? columnIsDayFirst(ds.rows, m.period) : false;
  const raw = ds.rows.map((r) => {
    const teacher = m.teacher ? String(r[m.teacher] || '').trim() : '';
    const csat = m.csat ? num(r[m.csat]) : null;
    const nps = m.nps ? num(r[m.nps]) : null;
    const d = m.period ? parseDate(r[m.period], dayFirst) : null;
    return {
      teacher, csat, nps,
      month: d ? monthKey(d) : (ds.week || monthKey(new Date())),
      comment: m.comment ? String(r[m.comment] || '').trim() : '',
      group: m.group ? String(r[m.group] || '').trim() : '',
      student: m.student ? String(r[m.student] || '').trim() : '',
    };
  });
  return raw.filter((r) => !/don'?t study|do not study|не изучаю/i.test(r.teacher) && (r.csat != null || r.nps != null));
}

function ratingScale(records) {
  const vals = records.map((r) => r.csat).filter((v) => v != null);
  const max = Math.max(0, ...vals);
  return max <= 5 ? 5 : max <= 10 ? 10 : 100;
}

function analyseSurvey(ds) {
  const recs = surveyRecords(ds);
  const scale = ratingScale(recs);
  const months = [...new Set(recs.map((r) => r.month))].sort();
  const current = months[months.length - 1] || '';
  const prev = months.length > 1 ? months[months.length - 2] : null;
  const cur = recs.filter((r) => r.month === current);
  const prv = prev ? recs.filter((r) => r.month === prev) : [];

  const npsOf = (list) => {
    const vals = list.map((r) => r.nps).filter((v) => v != null);
    if (!vals.length) return { nps: null, promoters: 0, passives: 0, detractors: 0, n: 0 };
    const promoters = vals.filter((v) => v >= 9).length;
    const passives = vals.filter((v) => v >= 7 && v < 9).length;
    const detractors = vals.filter((v) => v <= 6).length;
    return { nps: Math.round((promoters / vals.length - detractors / vals.length) * 100), promoters, passives, detractors, n: vals.length };
  };
  const unhappyOf = (list) => list.filter((r) => (r.nps != null && r.nps <= 6) || (r.csat != null && r.csat <= scale * 0.6)).length;
  const csatOf = (list) => { const v = list.map((r) => r.csat).filter((x) => x != null); return v.length ? round(mean(v), 2) : null; };

  const kpi = {
    responses: cur.length, responsesPrev: prv.length,
    csat: csatOf(cur), csatPrev: csatOf(prv),
    ...npsOf(cur),
    npsPrev: npsOf(prv).nps,
    unhappy: unhappyOf(cur), unhappyPrev: unhappyOf(prv),
  };

  const teacherRows = [...new Set(cur.map((r) => r.teacher).filter(Boolean))].map((name) => {
    const list = cur.filter((r) => r.teacher === name);
    const p = prv.filter((r) => r.teacher === name);
    const n = npsOf(list);
    return {
      key: name, n: list.length, csat: csatOf(list), prevCsat: csatOf(p),
      nps: n.nps, promoters: n.promoters, detractors: n.detractors,
      unhappy: unhappyOf(list),
      change: csatOf(list) != null && csatOf(p) != null ? round(csatOf(list) - csatOf(p), 2) : null,
    };
  }).sort((a, b) => (b.csat || 0) - (a.csat || 0));

  const trend = {
    months,
    series: [...new Set(recs.map((r) => r.teacher).filter(Boolean))].map((name) => ({
      name,
      data: months.map((mo) => {
        const v = recs.filter((r) => r.month === mo && r.teacher === name).map((r) => r.csat).filter((x) => x != null);
        return v.length ? round(mean(v), 2) : null;
      }),
    })),
  };

  const npsDist = Array.from({ length: 11 }, (_, i) => ({ v: i, count: cur.filter((r) => r.nps === i).length }));
  const comments = cur.filter((r) => r.comment)
    .map((r) => ({ ...r, sortKey: r.csat != null ? r.csat / scale : (r.nps != null ? r.nps / 10 : 1) }))
    .sort((a, b) => a.sortKey - b.sortKey);

  return { scale, months, current, prev, cur, prv, kpi, teacherRows, trend, npsDist, comments, dropped: ds.rows.length - recs.length };
}

function surveyFindings(a) {
  const f = [];
  const s = a.scale;
  if (a.prev && a.kpi.csatPrev != null && a.kpi.csat != null) {
    const d = round(a.kpi.csat - a.kpi.csatPrev, 2);
    f.push({ kind: d > 0 ? 'good' : d < 0 ? 'bad' : '', text: `CSAT ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'} <b>${Math.abs(d)}</b> on ${monthLabel(a.prev)} — ${a.kpi.csatPrev}/${s} → <b>${a.kpi.csat}/${s}</b> across ${a.kpi.responses} responses.` });
  } else {
    f.push({ kind: '', text: `${monthLabel(a.current)}: <b>${a.kpi.responses}</b> responses, CSAT <b>${a.kpi.csat == null ? '—' : a.kpi.csat + '/' + s}</b>. Upload next month's export to compare.` });
  }
  const total = a.kpi.promoters + a.kpi.passives + a.kpi.detractors;
  if (total) {
    const verdict = a.kpi.nps >= 50 ? 'strong' : a.kpi.nps >= 20 ? 'healthy' : a.kpi.nps >= 0 ? 'fragile' : 'in trouble';
    f.push({ kind: a.kpi.nps >= 20 ? 'good' : a.kpi.nps >= 0 ? 'warn' : 'bad', text: `NPS <b>${a.kpi.nps}</b> — ${verdict}. ${a.kpi.promoters} promoters · ${a.kpi.passives} passives · ${a.kpi.detractors} detractors of ${total}.` });
  }
  const solid = a.teacherRows.filter((t) => t.n >= 5 && t.csat != null);
  if (solid.length >= 2) {
    f.push({ kind: 'good', text: `Best rated: <b>${esc(solid[0].key)}</b> at ${solid[0].csat}/${s} (n=${solid[0].n}).` });
    const worst = solid[solid.length - 1];
    f.push({ kind: 'warn', text: `Lowest rated: <b>${esc(worst.key)}</b> at ${worst.csat}/${s} (n=${worst.n}) — ${worst.unhappy} unhappy response(s).` });
  }
  const small = a.teacherRows.filter((t) => t.n < 5);
  if (small.length) f.push({ kind: '', text: `Small samples (n&lt;5), read with care: ${esc(small.map((t) => `${t.key} (${t.n})`).join(', '))}.` });
  const slipped = a.teacherRows.filter((t) => t.change != null && t.change < -0.3);
  slipped.forEach((t) => f.push({ kind: 'bad', text: `<b>${esc(t.key)}</b> slipped ${Math.abs(t.change)} points since ${monthLabel(a.prev)} (${t.prevCsat} → ${t.csat}).` }));
  if (a.kpi.unhappy) f.push({ kind: 'warn', text: `<b>${a.kpi.unhappy}</b> unhappy response(s) this month — detractors or ratings at or below 60% of the scale. Their comments are listed worst-first below.` });
  if (a.dropped) f.push({ kind: '', text: `${a.dropped} row(s) ignored: “I don't study English” answers or responses with no rating at all.` });
  return f;
}

/* --------------------------------------------------------- generic engine */
function analyseGeneric(ds) {
  const numeric = ds.headers.filter((h) => {
    const vals = ds.rows.map((r) => num(r[h])).filter((v) => v != null);
    return vals.length >= Math.max(3, ds.rows.length * 0.5);
  });
  const categorical = ds.headers.filter((h) => {
    if (numeric.includes(h)) return false;
    const uniq = new Set(ds.rows.map((r) => r[h]));
    return uniq.size > 1 && uniq.size <= Math.max(12, ds.rows.length / 4);
  });
  const stats = numeric.map((h) => {
    const v = ds.rows.map((r) => num(r[h])).filter((x) => x != null);
    return { key: h, n: v.length, mean: round(mean(v), 2), median: round(median(v), 2), min: Math.min(...v), max: Math.max(...v) };
  });
  const cat = categorical[0];
  const measure = numeric[0];
  let bars = [];
  if (cat && measure) {
    const map = new Map();
    ds.rows.forEach((r) => {
      const v = num(r[measure]); if (v == null) return;
      const k = String(r[cat] || '(blank)');
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(v);
    });
    bars = [...map.entries()].map(([k, v]) => ({ key: k, mean: round(mean(v), 2), n: v.length })).sort((a, b) => b.mean - a.mean);
  }
  return { stats, bars, cat, measure };
}

/* ----------------------------------------------------------- reports pages */

const charts = new Map();
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function drawChart(id, config) {
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return;
  if (charts.has(id)) { charts.get(id).destroy(); charts.delete(id); }
  const grid = cssVar('--line-2');
  const tick = cssVar('--tx-3');
  const base = {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { labels: { color: cssVar('--tx-2'), boxWidth: 10, font: { size: 11 } } } },
    scales: {
      x: { grid: { color: grid, drawBorder: false }, ticks: { color: tick, font: { size: 10 } } },
      y: { grid: { color: grid, drawBorder: false }, ticks: { color: tick, font: { size: 10 } } },
    },
  };
  const merged = { ...config, options: deepMerge(base, config.options || {}) };
  charts.set(id, new Chart(el.getContext('2d'), merged));
}
function deepMerge(a, b) {
  const out = { ...a };
  Object.keys(b).forEach((k) => {
    out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deepMerge(a[k] || {}, b[k]) : b[k];
  });
  return out;
}
const PALETTE = ['#c42a4a', '#3ecf8e', '#f0b344', '#5b8def', '#8b7cf6', '#e08a5c', '#4bbfc3', '#d46bb3'];

function ingestFiles(files, after) {
  const list = [...files].filter((f) => /\.csv$|\.tsv$|text\/csv/i.test(f.name + f.type));
  if (!list.length) { toast('Only CSV files, please.', 'bad'); return; }
  let done = 0;
  list.forEach((file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const ds = addDataset({ name: file.name.replace(/\.(csv|tsv)$/i, ''), text: reader.result });
      done++;
      if (done === list.length) { toast(`${list.length} file(s) loaded`); after && after(ds); }
    };
    reader.onerror = () => toast('Could not read ' + file.name, 'bad');
    reader.readAsText(file);
  });
}

function renderReports(view, r) {
  if (r.param) return renderDataset(view, r);
  topbar('Reports', {
    actions: `<button class="btn" id="linksheet">Link a Google Sheet</button><button class="btn primary" id="pickcsv">Upload CSV</button>`,
  });

  const exams = DB.datasets.filter((d) => d.kind === 'exam');
  view.innerHTML = `
    <div class="drop" id="drop">Drop CSV files here — exam exports, survey exports, anything tabular.
      <div class="mini" style="margin-top:6px">Detected automatically; you can override every column afterwards.</div></div>
    <input type="file" id="csvinput" accept=".csv,.tsv,text/csv" multiple class="sr">
    ${exams.length >= 2 ? panel('Weekly trend across files', `<div class="chart-wrap" id="trendwrap"><canvas id="crossTrend"></canvas></div>`, { sub: 'Median per teacher, one point per file week' }) : ''}
    ${panel(`Datasets · ${DB.datasets.length}`, DB.datasets.length ? `<div class="list">${DB.datasets.map((d) => `
      <div class="list-row click" data-ds="${attr(d.id)}">
        <div class="grow"><div class="t trunc">${esc(d.name)}</div>
          <div class="m">${esc(d.kind)} · ${d.rows.length} rows · ${d.headers.length} columns${d.week ? ' · ' + esc(d.week) : ''}${d.url ? ' · linked sheet' : ''}</div></div>
        <span class="pill ${d.kind === 'exam' ? 'accent' : d.kind === 'survey' ? 'ok' : ''}">${esc(d.kind)}</span>
        <button class="btn danger sm" data-delds="${attr(d.id)}">✕</button>
      </div>`).join('')}</div>`
      : emptyState('No datasets yet', 'Drop your weekly “Student, Score, Group, Exam” export above, or link the monthly survey sheet.'), { flush: true })}`;

  const input = $('#csvinput');
  $('#pickcsv').addEventListener('click', () => input.click());
  input.addEventListener('change', () => ingestFiles(input.files, (ds) => go(`work/reports/${ds.id}`)));
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => ingestFiles(e.dataTransfer.files, (ds) => go(`work/reports/${ds.id}`)));

  $('#linksheet').addEventListener('click', () => openDialog({
    title: 'Link a Google Sheet',
    submitLabel: 'Fetch',
    body: `<label class="f"><span>Share link (anyone with the link can view)</span>
      <input name="link" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
      <p class="mini">Converted to an /export?format=csv URL and refetched every time you open the report.</p>`,
    onSubmit: async (d) => {
      const url = sheetCSVUrl(d.link.trim());
      if (!url) { toast('That does not look like a Google Sheets link.', 'bad'); return false; }
      try {
        const text = await (await fetch(url)).text();
        const ds = addDataset({ name: 'Google Sheet · ' + new Date().toLocaleDateString(), text, url });
        if (ds) go(`work/reports/${ds.id}`);
      } catch { toast('Could not fetch that sheet — check the sharing setting.', 'bad'); }
    },
  }));

  on('[data-ds]', 'click', (e, el) => {
    if (e.target.closest('[data-delds]')) return;
    go(`work/reports/${el.dataset.ds}`);
  }, view);
  on('[data-delds]', 'click', (e, el) => {
    e.stopPropagation();
    const ds = DB.datasets.find((d) => d.id === el.dataset.delds);
    confirmDialog('Remove dataset', `“${ds ? ds.name : ''}” will be removed from the desk. The original file is untouched.`, () => {
      DB.datasets = DB.datasets.filter((d) => d.id !== el.dataset.delds);
      saveRender('datasets');
    }, 'Remove');
  }, view);

  if (exams.length >= 2) {
    const a = analyseExam(exams[0]);
    setTimeout(() => drawChart('crossTrend', {
      type: 'line',
      data: {
        labels: a.trend.periods,
        datasets: a.trend.series.slice(0, 8).map((s, i) => ({
          label: s.name, data: s.data, borderColor: PALETTE[i % PALETTE.length],
          backgroundColor: PALETTE[i % PALETTE.length], tension: .3, spanGaps: true, pointRadius: 3,
        })),
      },
    }), 0);
  }
}
PAGES['work/reports'] = renderReports;

/* ------------------------------------------------------- one dataset page */

function roleOf(ds, header) {
  const m = ds.map || {};
  return Object.keys(m).find((k) => m[k] === header) || '';
}

function columnsDialog(ds) {
  const roles = ds.kind === 'exam' ? EXAM_ROLES : ds.kind === 'survey' ? SURVEY_ROLES : [];
  const opts = (sel) => `<option value="">— not mapped —</option>` +
    ds.headers.map((h) => `<option value="${attr(h)}"${sel === h ? ' selected' : ''}>${esc(h.length > 70 ? h.slice(0, 70) + '…' : h)}</option>`).join('');
  openDialog({
    title: 'Columns',
    wide: true,
    body: `<label class="f"><span>Dataset kind</span><select name="kind">
        ${['exam', 'survey', 'generic'].map((k) => `<option value="${k}"${ds.kind === k ? ' selected' : ''}>${k}</option>`).join('')}
      </select></label>
      <p class="mini">Changing the kind re-detects the columns when you save.</p>
      ${roles.map(([role, label]) => `<label class="f"><span>${esc(label)}</span>
        <select name="role_${role}">${opts((ds.map || {})[role] || '')}</select></label>`).join('')}
      ${ds.kind === 'exam' ? `<label class="f"><span>Week label (used when the file has no date column)</span>
        <input name="week" value="${attr(ds.week || '')}" placeholder="2026-W35"></label>` : ''}`,
    onSubmit: (d) => {
      if (d.kind !== ds.kind) { ds.kind = d.kind; ds.map = autoMap(d.kind, ds.headers); }
      else {
        const m = {};
        roles.forEach(([role]) => { const v = d['role_' + role]; if (v) m[role] = v; });
        ds.map = m;
      }
      if (d.week !== undefined) ds.week = d.week.trim();
      saveRender('datasets');
    },
  });
}

function rankTable(rows, scale, cols) {
  if (!rows.length) return emptyState('Nothing to rank', 'No rows carried this column — map it under Columns.');
  const maxMedian = Math.max(...rows.map((r) => r.median || 0)) || 1;
  return `<div class="scroll-x"><table class="data"><thead><tr>
      <th>${esc(cols.label)}</th><th class="n">median</th><th></th><th class="n">avg</th><th class="n">n</th>
      <th class="n">≥${scale.t1}</th><th class="n">≥${scale.t2}</th><th class="n">best</th>${cols.prev ? '<th class="n">vs prev</th>' : ''}
    </tr></thead><tbody>
    ${rows.map((r) => `<tr>
      <td>${esc(r.key)}${r.teacher ? `<span class="mut"> · ${esc(r.teacher)}</span>` : ''}</td>
      <td class="n">${r.median}</td>
      <td style="width:110px"><span class="hbar" style="width:${Math.round((r.median / maxMedian) * 100)}px"></span></td>
      <td class="n">${r.avg}</td><td class="n">${r.n}</td>
      <td class="n">${r.t1}%</td><td class="n">${r.t2}%</td><td class="n">${r.best}</td>
      ${cols.prev ? `<td class="n">${r.change == null ? '<span class="mut">—</span>' : `<span class="${r.change > 0 ? 'delta up' : r.change < 0 ? 'delta down' : 'mut'}">${r.change > 0 ? '▲' : r.change < 0 ? '▼' : ''} ${Math.abs(r.change)}</span>`}</td>` : ''}
    </tr>`).join('')}</tbody></table></div>`;
}

function rawTable(ds) {
  const rows = ds.rows.slice(0, 200);
  return `<details class="panel raw"><summary>Raw data · ${ds.rows.length} rows${ds.rows.length > 200 ? ' (first 200 shown)' : ''}</summary>
    <div class="scroll-x scroll-y"><table class="data"><thead><tr>${ds.headers.map((h) => {
      const role = roleOf(ds, h);
      return `<th>${esc(h.length > 40 ? h.slice(0, 40) + '…' : h)}${role ? `<span class="badge-role">${esc(role)}</span>` : ''}</th>`;
    }).join('')}</tr></thead><tbody>
    ${rows.map((r) => `<tr>${ds.headers.map((h) => `<td>${esc(String(r[h] ?? '').slice(0, 90))}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div></details>`;
}

function findingsHTML(list) {
  if (!list.length) return emptyState('Nothing to report', 'Map at least a score column under Columns.');
  return `<div class="findings">${list.map((f) => `<div class="finding ${f.kind || ''}"><span>${f.text}</span></div>`).join('')}</div>`;
}

function renderDataset(view, r) {
  const ds = DB.datasets.find((d) => d.id === r.param);
  if (!ds) { view.innerHTML = emptyState('Dataset not found', 'It may have been removed. Go back to Reports.'); return; }
  topbar(ds.name, {
    crumb: `<a href="${href('work/reports')}">Reports</a> · ${esc(ds.kind)} · ${ds.rows.length} rows`,
    actions: `${ds.url ? `<button class="btn" id="refetch">Refetch sheet</button>` : ''}<button class="btn" id="cols">Columns</button>`,
  });
  view.innerHTML = `<div id="reportbody"></div>`;
  $('#cols').addEventListener('click', () => columnsDialog(ds));
  const rf = $('#refetch');
  if (rf) rf.addEventListener('click', async () => {
    try { await refetchSheet(ds); toast('Sheet refetched'); render(); }
    catch (err) { toast(String(err.message || err), 'bad'); }
  });

  const host = $('#reportbody');
  if (ds.kind === 'exam') renderExamReport(host, ds);
  else if (ds.kind === 'survey') renderSurveyReport(host, ds);
  else renderGenericReport(host, ds);

  if (ds.url) refetchSheet(ds).then(() => { if (route().param === ds.id) render(); }).catch(() => {});
}

function renderExamReport(host, ds) {
  const a = analyseExam(ds);
  const u = a.scale.unit;
  if (!a.cur.length) {
    host.innerHTML = emptyState('No scores read', 'Open Columns and point “Score” at the right column — nothing numeric came through.');
    return;
  }
  host.innerHTML = `
    <div class="stats">
      ${statBox(a.kpi.median + u, 'median', deltaHTML(a.kpi.median, a.kpi.medianPrev, { unit: u }))}
      ${statBox(a.kpi.avg + u, 'average', deltaHTML(a.kpi.avg, a.kpi.avgPrev, { unit: u }))}
      ${statBox(a.kpi.n, 'students sat', deltaHTML(a.kpi.n, a.kpi.nPrev, { p: 0 }))}
      ${statBox(a.kpi.t1 + '%', `at or above ${a.scale.t1}${u}`, deltaHTML(a.kpi.t1, a.kpi.t1Prev, { unit: 'pp' }))}
      ${statBox(a.kpi.t2 + '%', `above ${a.scale.t2}${u}`, deltaHTML(a.kpi.t2, a.kpi.t2Prev, { unit: 'pp' }))}
      ${statBox(a.kpi.low, `below ${a.scale.low}${u}`, deltaHTML(a.kpi.low, a.kpi.lowPrev, { p: 0, lowerIsBetter: true }))}
    </div>
    ${panel(`Findings · ${a.current}${a.prev ? ` vs ${a.prev}` : ''}`, findingsHTML(examFindings(a)), { sub: `${a.scale.name} scale detected` })}
    <div class="grid g-side">
      ${panel('Median by teacher', `<div class="chart-wrap"><canvas id="exTeacher"></canvas></div>`, { sub: 'across every uploaded week' })}
      ${panel('Score distribution', `<div class="chart-wrap"><canvas id="exDist"></canvas></div>`, { sub: `red below ${a.scale.low}${u}` })}
    </div>
    ${panel('Teachers', rankTable(a.byTeacher, a.scale, { label: 'teacher', prev: true }), { sub: a.byTeacher.some((t) => a.cur.find((r) => r.teacher === t.key && r.attributed)) ? 'attributed through group lists where the file had no teacher column' : '' })}
    ${panel('Groups', rankTable(a.byGroup.map((g) => ({ ...g, teacher: g.teacher || '(no teacher set)' })), a.scale, { label: 'group' }))}
    ${a.byExam.length ? panel('Exams', rankTable(a.byExam, a.scale, { label: 'exam' })) : ''}
    ${a.byBranch.length ? panel('Branches', rankTable(a.byBranch, a.scale, { label: 'branch' })) : ''}
    <div class="grid g2">
      ${panel('Student movers', a.movers.length ? `<div class="scroll-y"><table class="data">
        <thead><tr><th>student</th><th>group</th><th class="n">${a.prev}</th><th class="n">${a.current}</th><th class="n">Δ</th></tr></thead><tbody>
        ${[...a.movers.slice(0, 8), ...a.movers.slice(-8).reverse()].filter((v, i, arr) => arr.indexOf(v) === i).map((m) => `<tr>
          <td>${esc(m.student)}</td><td class="mut">${esc(m.group)}</td><td class="n">${m.from}</td><td class="n">${m.to}</td>
          <td class="n"><span class="${m.change > 0 ? 'delta up' : m.change < 0 ? 'delta down' : 'mut'}">${m.change > 0 ? '+' : ''}${m.change}</span></td></tr>`).join('')}
        </tbody></table></div>` : emptyState('No matched students', 'Upload a second week and names common to both are matched automatically.'), { flush: true, sub: 'top gains and drops' })}
      ${panel('Needs attention', (() => {
        const risky = a.cur.filter((r) => r.score < a.scale.low).sort((x, y) => x.score - y.score).slice(0, 12);
        return risky.length ? `<div class="list">${risky.map((r) => `<div class="list-row">
          <div class="grow"><div class="t">${esc(r.student || '(unnamed)')}</div><div class="m">${esc(r.group || 'no group')}${r.teacher ? ' · ' + esc(r.teacher) : ''}</div></div>
          <span class="pill bad">${r.score}${u}</span></div>`).join('')}</div>`
          : emptyState('Nobody below the line', `Every student sat at or above ${a.scale.low}${u} this period.`);
      })(), { flush: true })}
    </div>
    ${rawTable(ds)}`;

  drawChart('exTeacher', {
    type: 'line',
    data: {
      labels: a.trend.periods,
      datasets: a.trend.series.slice(0, 8).map((s, i) => ({
        label: s.name, data: s.data, borderColor: PALETTE[i % PALETTE.length], backgroundColor: PALETTE[i % PALETTE.length],
        tension: .3, spanGaps: true, pointRadius: 3,
      })),
    },
  });
  drawChart('exDist', {
    type: 'bar',
    data: {
      labels: a.dist.map((d) => d.label),
      datasets: [{
        label: 'students', data: a.dist.map((d) => d.count),
        backgroundColor: a.dist.map((d) => (d.from < a.scale.low ? cssVar('--bad') : d.from >= a.scale.t2 ? cssVar('--accent') : cssVar('--line-2'))),
        borderRadius: 4,
      }],
    },
    options: { plugins: { legend: { display: false } } },
  });
}

function renderSurveyReport(host, ds) {
  const a = analyseSurvey(ds);
  if (!a.cur.length) {
    host.innerHTML = emptyState('No usable responses', 'Open Columns and point “Class rating (CSAT)” and “Teacher” at the right questions.');
    return;
  }
  host.innerHTML = `
    <div class="stats">
      ${statBox(a.kpi.responses, 'responses', deltaHTML(a.kpi.responses, a.kpi.responsesPrev, { p: 0 }))}
      ${statBox(a.kpi.csat == null ? '—' : `${a.kpi.csat}/${a.scale}`, 'CSAT', deltaHTML(a.kpi.csat, a.kpi.csatPrev, { p: 2 }))}
      ${statBox(a.kpi.nps == null ? '—' : a.kpi.nps, 'NPS', deltaHTML(a.kpi.nps, a.kpi.npsPrev, { p: 0 }))}
      ${statBox(a.kpi.unhappy, 'unhappy', deltaHTML(a.kpi.unhappy, a.kpi.unhappyPrev, { p: 0, lowerIsBetter: true }))}
    </div>
    ${panel(`Findings · ${monthLabel(a.current)}${a.prev ? ` vs ${monthLabel(a.prev)}` : ''}`, findingsHTML(surveyFindings(a)), { sub: `rating scale 1–${a.scale}` })}
    <div class="grid g-side">
      ${panel('CSAT by teacher', `<div class="chart-wrap"><canvas id="svCsat"></canvas></div>`, { sub: 'month by month' })}
      ${panel('Recommendation spread', `<div class="chart-wrap"><canvas id="svNps"></canvas></div>`, { sub: '0–6 detractors · 7–8 passives · 9–10 promoters' })}
    </div>
    ${panel('Teachers', a.teacherRows.length ? `<div class="scroll-x"><table class="data"><thead><tr>
        <th>teacher</th><th class="n">n</th><th class="n">CSAT</th><th></th><th class="n">NPS</th><th class="n">pro</th><th class="n">det</th><th class="n">unhappy</th><th class="n">vs prev</th>
      </tr></thead><tbody>
      ${a.teacherRows.map((t) => `<tr>
        <td>${esc(t.key)}${t.n < 5 ? ' <span class="pill warn">small n</span>' : ''}</td>
        <td class="n">${t.n}</td><td class="n">${t.csat == null ? '—' : t.csat}</td>
        <td style="width:110px"><span class="hbar" style="width:${Math.round(((t.csat || 0) / a.scale) * 100)}px"></span></td>
        <td class="n">${t.nps == null ? '—' : t.nps}</td><td class="n">${t.promoters}</td><td class="n">${t.detractors}</td><td class="n">${t.unhappy}</td>
        <td class="n">${t.change == null ? '<span class="mut">—</span>' : `<span class="${t.change > 0 ? 'delta up' : t.change < 0 ? 'delta down' : 'mut'}">${t.change > 0 ? '▲' : '▼'} ${Math.abs(t.change)}</span>`}</td>
      </tr>`).join('')}</tbody></table></div>` : emptyState('No teacher column', 'Map the “choose your English teacher” question under Columns.'))}
    ${panel(`Comments · ${a.comments.length}`, a.comments.length ? `<div class="list">${a.comments.slice(0, 40).map((c) => `
      <div class="list-row"><div class="grow"><div class="t">${esc(c.comment)}</div>
        <div class="m">${esc(c.teacher || 'no teacher')}${c.group ? ' · ' + esc(c.group) : ''}${c.student ? ' · ' + esc(c.student) : ''}</div></div>
      ${c.csat != null ? `<span class="pill ${c.csat <= a.scale * 0.6 ? 'bad' : c.csat >= a.scale * 0.85 ? 'ok' : 'warn'}">${c.csat}/${a.scale}</span>` : ''}
      ${c.nps != null ? `<span class="pill ${c.nps <= 6 ? 'bad' : c.nps <= 8 ? '' : 'ok'}">NPS ${c.nps}</span>` : ''}
      </div>`).join('')}</div>` : emptyState('No written comments', 'Map the “what needs improvement” question under Columns to surface them here.'), { flush: true, sub: 'worst rating first' })}
    ${rawTable(ds)}`;

  drawChart('svCsat', {
    type: 'line',
    data: {
      labels: a.trend.months.map(monthLabel),
      datasets: a.trend.series.slice(0, 8).map((s, i) => ({
        label: s.name, data: s.data, borderColor: PALETTE[i % PALETTE.length], backgroundColor: PALETTE[i % PALETTE.length],
        tension: .3, spanGaps: true, pointRadius: 3,
      })),
    },
    options: { scales: { y: { suggestedMin: 0, suggestedMax: a.scale } } },
  });
  drawChart('svNps', {
    type: 'bar',
    data: {
      labels: a.npsDist.map((d) => d.v),
      datasets: [{
        label: 'responses', data: a.npsDist.map((d) => d.count), borderRadius: 4,
        backgroundColor: a.npsDist.map((d) => (d.v <= 6 ? cssVar('--bad') : d.v <= 8 ? cssVar('--line-2') : cssVar('--ok'))),
      }],
    },
    options: { plugins: { legend: { display: false } } },
  });
}

function renderGenericReport(host, ds) {
  const a = analyseGeneric(ds);
  host.innerHTML = `
    ${panel('Unrecognised shape', `<div class="finding warn"><span>This file did not look like an exam export or the quality survey, so it is summarised generically.
      Use <b>Columns</b> to set the kind and map the roles, and the full engine takes over.</span></div>`)}
    ${panel('Numeric columns', a.stats.length ? `<div class="scroll-x"><table class="data"><thead><tr>
      <th>column</th><th class="n">n</th><th class="n">mean</th><th class="n">median</th><th class="n">min</th><th class="n">max</th></tr></thead><tbody>
      ${a.stats.map((s) => `<tr><td>${esc(s.key)}</td><td class="n">${s.n}</td><td class="n">${s.mean}</td><td class="n">${s.median}</td><td class="n">${s.min}</td><td class="n">${s.max}</td></tr>`).join('')}
      </tbody></table></div>` : emptyState('No numeric columns', 'Nothing in this file parses as a number.'), { flush: true })}
    ${a.bars.length ? panel(`Mean ${esc(a.measure)} by ${esc(a.cat)}`, `<div class="chart-wrap"><canvas id="gnBar"></canvas></div>`) : ''}
    ${a.bars.length ? panel('Ranking', `<div class="scroll-x"><table class="data"><thead><tr><th>${esc(a.cat)}</th><th class="n">mean</th><th class="n">n</th></tr></thead>
      <tbody>${a.bars.map((b) => `<tr><td>${esc(b.key)}</td><td class="n">${b.mean}</td><td class="n">${b.n}</td></tr>`).join('')}</tbody></table></div>`, { flush: true }) : ''}
    ${rawTable(ds)}`;
  if (a.bars.length) drawChart('gnBar', {
    type: 'bar',
    data: { labels: a.bars.map((b) => b.key), datasets: [{ label: a.measure, data: a.bars.map((b) => b.mean), backgroundColor: cssVar('--accent'), borderRadius: 4 }] },
    options: { plugins: { legend: { display: false } } },
  });
}

/* ------------------------------------------- teacher scorecard from datasets */
function teacherScorecardHTML(teacher) {
  const keys = new Set((teacher.groups || []).map(groupKey));
  const nameKey = normName(teacher.name);
  const examDs = DB.datasets.filter((d) => d.kind === 'exam');
  const surveyDs = DB.datasets.filter((d) => d.kind === 'survey');

  const exam = examDs.flatMap(examRecords).filter((r) => normName(r.teacher) === nameKey || keys.has(groupKey(r.group)));
  const survey = surveyDs.flatMap(surveyRecords).filter((r) => normName(r.teacher) === nameKey || keys.has(groupKey(r.group)));

  if (!exam.length && !survey.length) {
    return panel('Scorecard', emptyState('No data matched this teacher',
      'Upload an exam or survey CSV on the Reports page, and list their groups under Edit → Admin so group-only files attribute correctly.'));
  }

  let examBlock = '';
  if (exam.length) {
    const scale = detectScale(exam);
    const weeks = [...new Set(exam.map((r) => r.week))].sort();
    const last = weeks[weeks.length - 1];
    const cur = exam.filter((r) => r.week === last);
    const scores = cur.map((r) => r.score);
    const prevWeek = weeks[weeks.length - 2];
    const prevScores = prevWeek ? exam.filter((r) => r.week === prevWeek).map((r) => r.score) : [];
    examBlock = `<div class="stats" style="margin-bottom:12px">
      ${statBox(round(median(scores), 1) + scale.unit, `median · ${last}`, deltaHTML(round(median(scores), 1), prevScores.length ? round(median(prevScores), 1) : null, { unit: scale.unit }))}
      ${statBox(cur.length, 'students sat')}
      ${statBox(pct(scores.filter((s) => s >= scale.t2).length, scores.length) + '%', `above ${scale.t2}${scale.unit}`)}
    </div>`;
  }

  let surveyBlock = '';
  if (survey.length) {
    const scale = ratingScale(survey);
    const months = [...new Set(survey.map((r) => r.month))].sort();
    const last = months[months.length - 1];
    const cur = survey.filter((r) => r.month === last);
    const csat = cur.map((r) => r.csat).filter((v) => v != null);
    const npsVals = cur.map((r) => r.nps).filter((v) => v != null);
    const promoters = npsVals.filter((v) => v >= 9).length;
    const detractors = npsVals.filter((v) => v <= 6).length;
    const nps = npsVals.length ? Math.round((promoters / npsVals.length - detractors / npsVals.length) * 100) : null;
    const comments = cur.filter((r) => r.comment).sort((a, b) => (a.csat ?? 99) - (b.csat ?? 99)).slice(0, 4);
    surveyBlock = `<div class="stats" style="margin-bottom:12px">
      ${statBox(csat.length ? `${round(mean(csat), 2)}/${scale}` : '—', `class rating · ${monthLabel(last)}`)}
      ${statBox(nps == null ? '—' : nps, 'NPS', `<div class="delta flat">${promoters} promoters · ${detractors} detractors</div>`)}
      ${statBox(cur.length, 'responses')}
    </div>
    ${comments.length ? `<div class="mini b" style="margin:6px 0">LATEST COMMENTS</div>${comments.map((c) => `
      <div class="list-row" style="padding:6px 0"><div class="grow"><div class="t">${esc(c.comment)}</div></div>
      ${c.csat != null ? `<span class="pill ${c.csat <= scale * .6 ? 'bad' : 'ok'}">${c.csat}/${scale}</span>` : ''}</div>`).join('')}` : ''}`;
  }

  return panel('Scorecard', examBlock + surveyBlock, { sub: 'from the uploaded datasets' });
}

/* ========================================================== 7. university */

const SLOT_TYPES = [['lecture', 'Lecture'], ['tutorial', 'Tutorial'], ['lab', 'Lab'], ['seminar', 'Seminar'], ['other', 'Other']];
const DAYS6 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const courseById = (id) => (DB.uni.courses || []).find((c) => c.id === id);
const courseName = (id) => (courseById(id) || {}).name || '';
const toMin = (hhmm) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '')); return m ? +m[1] * 60 + +m[2] : null; };
const fromMin = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
const slotsOf = (courseId) => (DB.uni.slots || []).filter((s) => s.courseId === courseId);
const weeklyHours = () => round(sum((DB.uni.slots || []).map((s) => Math.max(0, (toMin(s.end) - toMin(s.start)) / 60))), 1);

function allExams() {
  return (DB.uni.courses || []).flatMap((c) => (c.exams || []).map((e) => ({ ...e, courseId: c.id, course: c.name })))
    .filter((e) => e.date).sort((a, b) => a.date.localeCompare(b.date));
}
function nextExam() { return allExams().find((e) => daysUntil(e.date) >= 0) || null; }
/** Whichever ends of the semester are known. Either side may be null; a
 *  backwards range counts as nothing set at all. */
function semesterWindow() {
  const a = fromISO(DB.settings.semStart), b = fromISO(DB.settings.semEnd);
  if (a && b && b <= a) return { start: null, end: null };
  return { start: a, end: b };
}
function semester() {
  const { start: a, end: b } = semesterWindow();
  if (!a || !b) return null;
  const now = new Date();
  const total = daysBetween(a, b);
  const gone = clamp(daysBetween(a, now), 0, total);
  return { start: a, end: b, total, gone, left: total - gone, pct: Math.round((gone / total) * 100), week: Math.floor(gone / 7) + 1, weeks: Math.ceil(total / 7) };
}
function classesOn(dayIdx) { // 0 = Monday
  return (DB.uni.slots || []).filter((s) => Number(s.day) === dayIdx).sort((a, b) => (toMin(a.start) || 0) - (toMin(b.start) || 0));
}

/** The next class from right now, wrapping into next week if need be. */
function nextClassFrom(now = new Date()) {
  const slots = DB.uni.slots || [];
  if (!slots.length) return null;
  const todayIdx = (now.getDay() + 6) % 7;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let best = null;
  slots.forEach((s) => {
    const start = toMin(s.start);
    if (start == null) return;
    let dayGap = (Number(s.day) - todayIdx + 7) % 7;
    if (dayGap === 0 && start <= nowMin) dayGap = 7;
    const mins = dayGap * 1440 + start - nowMin;
    if (!best || mins < best.mins) best = { slot: s, mins, dayGap };
  });
  return best;
}
const humanGap = (mins) => {
  if (mins < 60) return `in ${mins} min`;
  if (mins < 1440) { const h = Math.floor(mins / 60); const m = mins % 60; return `in ${h}h${m ? ' ' + m + 'm' : ''}`; }
  const d = Math.round(mins / 1440);
  return d === 1 ? 'tomorrow' : `in ${d} days`;
};

function renderUniOverview(view) {
  const sem = semester();
  const semWin = semesterWindow();
  const todayIdx = (new Date().getDay() + 6) % 7;
  const todays = todayIdx <= 5 ? classesOn(todayIdx) : [];
  const deadlines = deadlineRows('uni');
  const overdue = deadlines.filter((d) => daysUntil(d.due) < 0);
  const dueToday = deadlines.filter((d) => daysUntil(d.due) === 0);
  const soon = deadlines.filter((d) => { const n = daysUntil(d.due); return n > 0 && n <= 7; });
  const exams = allExams().filter((e) => daysUntil(e.date) >= 0);
  const ne = exams[0] || null;
  const next = nextClassFrom();
  const root = norm(DB.settings.konspektyRoot || '');
  const konspekty = root ? DB.notes.filter((n) => norm(n.path).startsWith(root)).length : DB.notes.length;

  const lines = [];
  if (sem) lines.push({ kind: '', html: `Week <b>${sem.week}</b> of ${sem.weeks} · <b>${sem.left}</b> days left` });
  if (next) lines.push({ kind: 'good', html: `${esc(courseName(next.slot.courseId) || 'Class')} <b>${esc(humanGap(next.mins))}</b>` });
  if (overdue.length) lines.push({ kind: 'bad', html: `<b>${overdue.length}</b> overdue` });
  if (ne) lines.push({ kind: daysUntil(ne.date) <= 7 ? 'warn' : '', html: `${esc(ne.course)} exam <b>${esc(relDays(ne.date))}</b>` });
  if (!lines.length) lines.push({ kind: '', html: 'Add your courses and timetable to bring this to life.' });

  topbar(' ');
  $('#topbar').innerHTML = '';

  // a compact strip of the week — where the load actually sits
  const dayHours = DAYS6.map((_, i) => round(sum(classesOn(i).map((s) => (toMin(s.end) - toMin(s.start)) / 60)), 1));
  const maxHours = Math.max(0.5, ...dayHours);
  const weekStrip = DAYS6.map((d, i) => {
    const list = classesOn(i);
    const hours = dayHours[i];
    return `<div class="wday${i === todayIdx ? ' today' : ''}" data-goto="uni/timetable">
      <div class="wd-name">${d}</div>
      <div class="wd-bar"><i style="height:${Math.round((hours / maxHours) * 100)}%"></i></div>
      <div class="wd-n num">${list.length || '–'}</div>
      <div class="wd-h">${list.length ? hours + 'h' : ''}</div>
    </div>`;
  }).join('');

  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  view.innerHTML = `
    ${hero(greeting(), new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), lines,
      `${actBtn('+ Task', 'newtask')}${actBtn('+ Class', 'newslot')}${actBtn('New konspekt', 'newnote')}
       <button class="btn sm ghost" data-act="palette" title="Ctrl+K">⌘K search</button>`)}

    ${sem ? `<section class="panel"><div class="body">
      <div class="spread" style="margin-bottom:8px">
        <span class="b">Semester week ${sem.week} <span class="mut">of ${sem.weeks}</span></span>
        <span class="mini num">${sem.pct}% · ${sem.left} days left</span>
      </div>
      <div class="bar"><i style="width:${sem.pct}%"></i></div>
      <div class="mini" style="margin-top:6px">${esc(fmtDate(toISO(sem.start)))} → ${esc(fmtDate(toISO(sem.end)))}</div>
    </div></section>`
      : semWin.start ? `<section class="panel"><div class="body">
      <div class="spread" style="margin-bottom:6px">
        <span class="b">Semester week ${Math.floor(Math.max(0, daysBetween(semWin.start, new Date())) / 7) + 1}</span>
        <span class="mini">${actBtn('Add the end date', 'settings')}</span>
      </div>
      <div class="mini">Started ${esc(fmtDate(toISO(semWin.start)))} — the progress bar needs an end date too.</div>
    </div></section>`
      : emptyState('No semester dates yet', 'Set the start and end in Settings to unlock the progress bar and week number.',
        actBtn('Open Settings', 'settings'))}

    <div class="stats">
      ${statBox(next ? humanGap(next.mins).replace('in ', '') : '—', 'until next class',
        next ? `<div class="delta flat">${esc(courseName(next.slot.courseId) || 'Class')}${next.slot.room ? ' · ' + esc(next.slot.room) : ''}</div>` : '')}
      ${statBox(todays.length, 'classes today')}
      ${statBox(overdue.length + dueToday.length, 'due now', soon.length ? `<div class="delta flat">${soon.length} this week</div>` : '')}
      ${statBox(ne ? daysUntil(ne.date) : '—', 'days to next exam', ne ? `<div class="delta flat">${esc(ne.course)}</div>` : '')}
    </div>

    ${panel('Your week', `<div class="wstrip">${weekStrip}</div>`, {
      sub: `${DB.uni.courses.length} courses · ${weeklyHours()} contact hours`,
      actions: `<button class="btn sm" data-goto="uni/timetable">Timetable</button>`,
    })}

    <div class="grid g-side">
      ${panel("Today's classes", todays.length ? `<div class="list">${todays.map((s) => {
        const running = toMin(s.start) <= nowMin && nowMin < toMin(s.end);
        return `<div class="list-row click" data-goto="uni/courses/${attr(s.courseId)}">
          <div class="grow"><div class="t">${esc(courseName(s.courseId) || 'Unassigned')} ${running ? '<span class="pill ok">now</span>' : ''}</div>
            <div class="m">${esc(titleCase(s.type))}${s.room ? ' · ' + esc(s.room) : ''}</div></div>
          <span class="pill num">${esc(s.start)}–${esc(s.end)}</span></div>`;
      }).join('')}</div>` : emptyState(todayIdx > 5 ? 'Nothing on a Sunday' : 'No classes today',
        'Your week is built on the Timetable page.', actBtn('Add a class', 'newslot')), { flush: true })}

      ${panel('Deadlines', deadlines.length ? `<div class="list">${deadlines.slice(0, 8).map((d) => `
        <div class="list-row click" data-open-task="${attr(d.id)}"><div class="grow">
          <div class="t trunc">${esc(d.label)}</div><div class="m">${d.kind === 'step' ? 'step' : 'final deadline'}</div></div>
        <span class="pill ${dueClass(d.due)}">${esc(relDays(d.due))}</span></div>`).join('')}</div>`
        : emptyState('Nothing due', 'Break a task into steps and every step deadline shows up here.',
          actBtn('Add a task', 'newtask')), { flush: true })}
    </div>

    <div class="grid g-side">
      ${panel('Exams', exams.length ? `<div class="exgrid">${exams.slice(0, 6).map((e) => {
        const n = daysUntil(e.date);
        return `<div class="excard tone-${n <= 3 ? 'bad' : n <= 10 ? 'warn' : 'ok'}" data-goto="uni/courses/${attr(e.courseId)}">
          <div class="exdays num">${n}</div><div class="exlab">days</div>
          <div class="exname trunc">${esc(e.course)}</div>
          <div class="exwhen">${esc(fmtDate(e.date, { day: 'numeric', month: 'short' }))}${e.time ? ' · ' + esc(e.time) : ''}${e.room ? ' · ' + esc(e.room) : ''}</div>
        </div>`;
      }).join('')}</div>` : emptyState('No exams scheduled', 'Add a date on a course and the countdown appears everywhere.',
        actBtn('Open courses', 'courses')))}

      ${panel('Courses', DB.uni.courses.length ? `<div class="list">${DB.uni.courses.map((c) => {
        const open = DB.tasks.filter((t) => t.face === 'uni' && t.course === c.id && t.status !== 'done').length;
        return `<div class="list-row click" data-goto="uni/courses/${attr(c.id)}"><div class="grow">
          <div class="t">${esc(c.name)}</div><div class="m">${esc(c.code || 'no code')}${c.instructor ? ' · ' + esc(c.instructor) : ''}</div></div>
          ${open ? `<span class="pill warn">${open} open</span>` : ''}
          <span class="pill">${slotsOf(c.id).length} slots</span></div>`;
      }).join('')}</div>` : emptyState('No courses yet', 'Everything else hangs off courses — start with one.',
        actBtn('Add a course', 'courses')), { flush: true, sub: `${konspekty} konspekty in the vault` })}
    </div>`;

  const acts = {
    newtask: () => taskDialog(null, 'uni'),
    newslot: () => slotDialog(null),
    newnote: () => { const n = createNote({ title: 'Untitled', path: DB.settings.konspektyRoot || '' }); go(`uni/konspekty/${n.id}`); },
    palette: () => openPalette(),
    settings: () => go('shared/settings'),
    courses: () => go('uni/courses'),
  };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, 'uni'); }, view);
}
PAGES['uni/overview'] = renderUniOverview;

/* ---- timetable ---- */
function slotDialog(existing) {
  const s = existing || { id: uid(), courseId: (DB.uni.courses[0] || {}).id || '', type: 'lecture', day: 0, start: '09:00', end: '10:30', room: '' };
  if (!DB.uni.courses.length) { toast('Add a course first — slots hang off courses.', 'bad'); return; }
  openDialog({
    title: existing ? 'Edit class' : 'Add class',
    body: `
      <label class="f"><span>Course</span><select name="courseId">${DB.uni.courses.map((c) => `<option value="${attr(c.id)}"${s.courseId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="row">
        <label class="f"><span>Type</span><select name="type">${SLOT_TYPES.map(([v, l]) => `<option value="${v}"${s.type === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Day</span><select name="day">${DAYS6.map((d, i) => `<option value="${i}"${Number(s.day) === i ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <label class="f"><span>Start</span><input name="start" type="time" value="${attr(s.start)}"></label>
        <label class="f"><span>End</span><input name="end" type="time" value="${attr(s.end)}"></label>
      </div>
      <label class="f"><span>Room</span><input name="room" value="${attr(s.room || '')}" placeholder="e.g. B-204"></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delslot">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delslot', dlg);
      if (del) del.addEventListener('click', () => {
        DB.uni.slots = DB.uni.slots.filter((x) => x.id !== s.id);
        close(); saveRender('uni');
      });
    },
    onSubmit: (d) => {
      if (toMin(d.end) == null || toMin(d.start) == null || toMin(d.end) <= toMin(d.start)) { toast('The end time has to come after the start.', 'bad'); return false; }
      Object.assign(s, { courseId: d.courseId, type: d.type, day: Number(d.day), start: d.start, end: d.end, room: d.room.trim() });
      if (!existing) DB.uni.slots.push(s);
      saveRender('uni');
    },
  });
}

function renderTimetable(view) {
  topbar('Timetable', { actions: `<button class="btn primary" id="addslot">+ Class</button>` });
  const slots = DB.uni.slots || [];
  const starts = slots.map((s) => toMin(s.start)).filter((v) => v != null);
  const ends = slots.map((s) => toMin(s.end)).filter((v) => v != null);
  const from = Math.floor(Math.min(8 * 60, ...(starts.length ? starts : [8 * 60])) / 60) * 60;
  const to = Math.ceil(Math.max(19 * 60, ...(ends.length ? ends : [19 * 60])) / 60) * 60;
  const hours = (to - from) / 60;
  const PX = 52;
  const todayIdx = (new Date().getDay() + 6) % 7;

  view.innerHTML = `
    ${slots.length ? '' : `<div class="empty"><strong>Empty week</strong>Add your first class with <b>+ Class</b> — blocks are positioned by their real start and end times.</div>`}
    <div class="tt" style="grid-template-rows:auto ${hours * PX}px">
      <div class="hd corner"></div>
      ${DAYS6.map((d, i) => `<div class="hd${i === todayIdx ? ' b' : ''}">${d}</div>`).join('')}
      <div class="hours">${Array.from({ length: hours }, (_, i) => `<div class="hourlab">${fromMin(from + i * 60)}</div>`).join('')}</div>
      ${DAYS6.map((d, i) => `<div class="col" data-day="${i}">
        ${Array.from({ length: hours }, () => `<div class="hourline"></div>`).join('')}
        ${classesOn(i).map((s) => {
          const top = ((toMin(s.start) - from) / 60) * PX;
          const h = Math.max(20, ((toMin(s.end) - toMin(s.start)) / 60) * PX - 2);
          return `<div class="ttblock type-${esc(s.type)}" data-slot="${attr(s.id)}" style="top:${top}px;height:${h}px">
            <b>${esc(courseName(s.courseId) || 'Unassigned')}</b>${esc(s.start)}–${esc(s.end)}${s.room ? ' · ' + esc(s.room) : ''}
            <div style="opacity:.8">${esc(titleCase(s.type))}</div></div>`;
        }).join('')}
      </div>`).join('')}
    </div>
    <div class="wrap">${SLOT_TYPES.map(([v, l]) => `<span class="pill"><span class="dot type-${v}" style="width:9px;height:9px"></span>${l}</span>`).join('')}</div>`;

  $('#addslot').addEventListener('click', () => slotDialog(null));
  on('[data-slot]', 'click', (e, el) => {
    e.stopPropagation();
    slotDialog((DB.uni.slots || []).find((s) => s.id === el.dataset.slot));
  }, view);
}
PAGES['uni/timetable'] = renderTimetable;

/* ---- courses ---- */
function courseDialog(existing) {
  const c = existing || { id: uid(), name: '', code: '', instructor: '', credits: '', exams: [] };
  openDialog({
    title: existing ? 'Edit course' : 'New course',
    body: `<label class="f"><span>Name</span><input name="name" value="${attr(c.name)}"></label>
      <div class="row">
        <label class="f"><span>Code</span><input name="code" value="${attr(c.code || '')}" placeholder="MATH-201"></label>
        <label class="f"><span>Credits</span><input name="credits" value="${attr(c.credits || '')}"></label>
      </div>
      <label class="f"><span>Instructor</span><input name="instructor" value="${attr(c.instructor || '')}"></label>
      <p class="mini">No grades and no GPA anywhere — on purpose.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delcourse">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delcourse', dlg);
      if (del) del.addEventListener('click', () => {
        close();
        const held = courseFiles(c.id);
        confirmDialog('Delete course',
          `“${c.name}” and its timetable slots will be removed${held.length ? `, along with ${held.length} file${held.length === 1 ? '' : 's'} on its shelf` : ''}. Tasks keep their text but lose the course tag.`, () => {
          held.forEach((f) => { if (f.kind === 'file') deleteFileData(f.id); });
          DB.uni.files = uniFiles().filter((f) => f.courseId !== c.id);
          DB.uni.folders = uniFolders().filter((f) => f.courseId !== c.id);
          DB.uni.courses = DB.uni.courses.filter((x) => x.id !== c.id);
          DB.uni.slots = DB.uni.slots.filter((s) => s.courseId !== c.id);
          DB.tasks.forEach((t) => { if (t.course === c.id) t.course = ''; });
          save('uni', 'tasks'); go('uni/courses'); render();
        });
      });
    },
    onSubmit: (d) => {
      if (!d.name.trim()) return false;
      Object.assign(c, { name: d.name.trim(), code: d.code.trim(), credits: d.credits.trim(), instructor: d.instructor.trim() });
      if (!existing) { c.exams = []; DB.uni.courses.push(c); seedFolders(c.id); }
      saveRender('uni');
    },
  });
}

function renderCourses(view, r) {
  if (r.param) return renderCoursePage(view, r);
  topbar('Courses', { actions: `<button class="btn primary" id="addcourse">+ Course</button>` });
  const cs = DB.uni.courses || [];
  view.innerHTML = cs.length ? `<div class="grid g3">${cs.map((c) => {
    const slots = slotsOf(c.id);
    const types = [...new Set(slots.map((s) => s.type))];
    const hours = round(sum(slots.map((s) => (toMin(s.end) - toMin(s.start)) / 60)), 1);
    const ex = (c.exams || []).filter((e) => e.date && daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
    return `<section class="panel click" data-course="${attr(c.id)}" style="cursor:pointer">
      <div class="body">
        <h3 style="font-size:16px">${esc(c.name)}</h3>
        <div class="mini" style="margin:3px 0 10px">${esc(c.code || 'no code')}${c.instructor ? ' · ' + esc(c.instructor) : ''}</div>
        <div class="wrap">${types.map((t) => `<span class="pill">${esc(titleCase(t))}</span>`).join('') || '<span class="pill">no classes yet</span>'}</div>
        <div class="wrap" style="margin-top:10px">
          ${c.credits ? `<span class="mini num">${esc(c.credits)} credits</span>` : ''}
          <span class="mini num">${hours} h/week</span>
          ${courseFiles(c.id).length ? `<span class="pill">${courseFiles(c.id).length} file${courseFiles(c.id).length === 1 ? '' : 's'}</span>` : ''}
          ${ex ? `<span class="pill ${dueClass(ex.date)}">exam ${esc(relDays(ex.date))}</span>` : ''}
        </div>
      </div></section>`;
  }).join('')}</div>` : emptyState('No courses yet', 'Add one with + Course — the timetable, exams, tasks and konspekty all attach to it.');
  $('#addcourse').addEventListener('click', () => courseDialog(null));
  on('[data-course]', 'click', (e, el) => go(`uni/courses/${el.dataset.course}`), view);
}
PAGES['uni/courses'] = renderCourses;

function renderCoursePage(view, r) {
  const c = courseById(r.param);
  if (!c) { view.innerHTML = emptyState('Course not found', 'Pick one from the Courses page.'); return; }
  if (!Array.isArray(c.exams)) c.exams = [];
  const slots = slotsOf(c.id);
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const upcoming = [...slots].sort((a, b) => {
    const ra = ((Number(a.day) - todayIdx + 7) % 7) * 1440 + toMin(a.start);
    const rb = ((Number(b.day) - todayIdx + 7) % 7) * 1440 + toMin(b.start);
    const fix = (x, s) => (Number(s.day) === todayIdx && toMin(s.end) < nowMin ? x + 7 * 1440 : x);
    return fix(ra, a) - fix(rb, b);
  })[0];
  const ex = c.exams.filter((e) => e.date && daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const tasks = DB.tasks.filter((t) => t.face === 'uni' && t.course === c.id && t.status !== 'done');
  const steps = tasks.flatMap((t) => (t.steps || []).filter((s) => !s.done && s.due).map((s) => ({ label: `${t.title} › ${s.text}`, due: s.due, id: t.id })));
  const konspekty = courseNotes(c);
  const fid = r.rest[0] || '';
  const shelf = courseFiles(c.id);
  const shelfBytes = sum(shelf.filter((f) => f.kind === 'file').map((f) => Number(f.size) || 0));

  topbar(c.name, {
    crumb: `<a href="${href('uni/courses')}">Courses</a> · ${esc(c.code || 'no code')}${c.instructor ? ' · ' + esc(c.instructor) : ''}`,
    actions: `<button class="btn" id="editcourse">Edit</button><button class="btn" id="addexam">+ Exam</button><button class="btn primary" id="addtask">+ Task</button>`,
  });

  view.innerHTML = `
    <div class="stats">
      ${statBox(upcoming ? `${DAYS6[upcoming.day]} ${upcoming.start}` : '—', 'next class', upcoming ? `<div class="delta flat">${esc(titleCase(upcoming.type))}${upcoming.room ? ' · ' + esc(upcoming.room) : ''}</div>` : '')}
      ${statBox(ex ? daysUntil(ex.date) : '—', 'days to next exam')}
      ${statBox(tasks.length, 'open tasks')}
      ${statBox(shelf.length, 'files on the shelf', shelfBytes ? `<div class="delta flat">${esc(fileSize(shelfBytes))}</div>` : '')}
    </div>
    <div class="grid g-side">
      ${panel('Schedule', slots.length ? SLOT_TYPES.filter(([t]) => slots.some((s) => s.type === t)).map(([t, label]) => `
        <div class="mini b" style="margin:8px 0 4px">${label.toUpperCase()}</div>
        ${slots.filter((s) => s.type === t).map((s) => `<div class="list-row" style="padding:6px 0">
          <div class="grow"><span class="t">${DAYS6[s.day]}</span> <span class="m">${esc(s.room || '')}</span></div>
          <span class="pill num">${esc(s.start)}–${esc(s.end)}</span></div>`).join('')}`).join('')
        : emptyState('No classes', 'Add them on the Timetable page and they group by type here.'))}

      ${panel('Exams', c.exams.length ? `<div class="list">${[...c.exams].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((e) => `
        <div class="list-row"><div class="grow"><div class="t">${esc(fmtDate(e.date))}${e.time ? ' · ' + esc(e.time) : ''}</div>
          <div class="m">${esc(e.room || 'no room set')}</div></div>
        <span class="pill ${dueClass(e.date)}">${esc(relDays(e.date))}</span>
        <button class="btn danger sm" data-delexam="${attr(e.id)}">✕</button></div>`).join('')}</div>`
        : emptyState('No exams yet', 'Add the date with + Exam and the countdown shows on every overview.'), { flush: true })}
    </div>
    <div class="grid g-side">
      ${panel('Open tasks', tasks.length ? `<div class="list">${[...tasks.map((t) => ({ label: t.title, due: t.due, id: t.id })), ...steps]
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map((t) => `
        <div class="list-row click" data-open-task="${attr(t.id)}"><div class="grow"><div class="t trunc">${esc(t.label)}</div></div>
        ${t.due ? `<span class="pill ${dueClass(t.due)}">${esc(relDays(t.due))}</span>` : '<span class="m">no date</span>'}</div>`).join('')}</div>`
        : emptyState('No open tasks', 'Add one with + Task — it is tagged to this course automatically.'), { flush: true })}

      ${panel('Konspekty', konspekty.length ? `<div class="list">${konspekty.map((n) => `
        <div class="list-row click" data-note="${attr(n.id)}"><div class="grow"><div class="t trunc">${esc(n.title)}</div>
        <div class="m trunc">${esc(n.path || 'vault root')}</div></div><span class="m">${esc(n.updated ? fmtDay(n.updated) : '')}</span></div>`).join('')}</div>`
        : emptyState('No matching notes', `Any vault note whose title or folder mentions “${esc(c.code || c.name)}” shows up here.`), { flush: true })}
    </div>

    ${panel('Files', coursefilesHTML(c, fid), {
      sub: shelf.length ? `${shelf.length} item${shelf.length === 1 ? '' : 's'}${shelfBytes ? ` · ${fileSize(shelfBytes)} stored` : ''}` : 'Syllabus, slides, problem sets — drop them straight in',
      flush: true,
      actions: `<button class="btn sm" data-act="upload">Upload</button>
        <button class="btn sm ghost" data-act="newfolder">+ Folder</button>
        <button class="btn sm ghost" data-act="newlink">+ Link</button>
        ${courseFolders(c.id).length ? `<button class="btn sm ghost" data-act="movehere">Move</button>`
          : `<button class="btn sm ghost" data-act="seed">Add the usual folders</button>`}`,
    })}`;

  $('#editcourse').addEventListener('click', () => courseDialog(c));
  $('#addtask').addEventListener('click', () => taskDialog(null, 'uni', c.id));
  $('#addexam').addEventListener('click', () => openDialog({
    title: 'Add exam',
    body: `<div class="row"><label class="f"><span>Date</span><input name="date" type="date" value="${attr(todayISO())}"></label>
      <label class="f"><span>Time</span><input name="time" type="time" value="09:00"></label></div>
      <label class="f"><span>Room</span><input name="room" placeholder="e.g. Main hall"></label>`,
    onSubmit: (d) => {
      if (!d.date) return false;
      c.exams.push({ id: uid(), date: d.date, time: d.time, room: d.room.trim() });
      saveRender('uni');
    },
  }));
  on('[data-delexam]', 'click', (e, el) => {
    c.exams = c.exams.filter((x) => x.id !== el.dataset.delexam);
    saveRender('uni');
  }, view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, 'uni'); }, view);
  on('[data-note]', 'click', (e, el) => go(`uni/konspekty/${el.dataset.note}`), view);
  wireCourseFiles(view, c, fid);
}

/** Vault notes whose path or title mentions the course code or name. */
function courseNotes(c) {
  const needles = [c.code, c.name].filter(Boolean).map(norm);
  if (!needles.length) return [];
  return DB.notes.filter((n) => {
    const hay = norm(`${n.path || ''} ${n.title || ''}`);
    return needles.some((x) => x.length > 2 && hay.includes(x));
  }).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
}


/* ---- course files: folders, uploads, links ----------------------------------
   Metadata lives in DB.uni; the bytes of an upload live in their own KV key, so
   adding a 4 MB lecture deck never makes every later save carry it.           */

const FILE_MAX = 8 * 1024 * 1024;        // ~11 MB once base64'd — the PUT cap is 20
const FILE_LS_MAX = 700 * 1024;          // bigger than this is not worth the 5 MB quota
const DEFAULT_FOLDERS = ['Syllabus', 'Lectures', 'Seminars', 'Assignments', 'Readings', 'Exams'];

const uniFolders = () => DB.uni.folders || (DB.uni.folders = []);
const uniFiles = () => DB.uni.files || (DB.uni.files = []);
const folderById = (id) => uniFolders().find((f) => f.id === id);
const fileById = (id) => uniFiles().find((f) => f.id === id);
const courseFolders = (cid) => uniFolders().filter((f) => f.courseId === cid);
const courseFiles = (cid) => uniFiles().filter((f) => f.courseId === cid);
const childFolders = (cid, parent) => courseFolders(cid).filter((f) => (f.parent || '') === (parent || ''))
  .sort((a, b) => a.name.localeCompare(b.name));
const filesIn = (cid, fid) => courseFiles(cid).filter((f) => (f.folderId || '') === (fid || ''))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Root-first chain of folders down to `id`, for the breadcrumb. */
function folderPath(id) {
  const out = [];
  let cur = folderById(id);
  const seen = new Set();
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur); cur = folderById(cur.parent); }
  return out;
}
/** Everything under a folder, however deep. */
function folderContents(cid, fid) {
  const folders = [], files = [];
  const walk = (parent) => {
    childFolders(cid, parent).forEach((f) => { folders.push(f); walk(f.id); });
    files.push(...filesIn(cid, parent));
  };
  walk(fid);
  return { folders, files };
}
/** A folder cannot be moved inside itself, however many levels down. */
const isDescendant = (id, maybeParent) => folderPath(id).some((f) => f.id === maybeParent) && id !== maybeParent;

function seedFolders(cid) {
  const have = new Set(childFolders(cid, '').map((f) => norm(f.name)));
  DEFAULT_FOLDERS.filter((n) => !have.has(norm(n)))
    .forEach((name) => uniFolders().push({ id: uid(), courseId: cid, name, parent: '', created: todayISO() }));
  save('uni');
}

const fileSize = (n) => {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${Math.round(v / 1024)} KB`;
  return `${round(v / (1024 * 1024), 1)} MB`;
};
const extOf = (name) => (/\.([a-z0-9]{1,5})$/i.exec(String(name || '')) || ['', ''])[1].toLowerCase();
const FILE_TAGS = {
  pdf: 'PDF', doc: 'DOC', docx: 'DOC', odt: 'DOC', rtf: 'DOC',
  xls: 'XLS', xlsx: 'XLS', csv: 'CSV', tsv: 'CSV',
  ppt: 'PPT', pptx: 'PPT', key: 'PPT',
  png: 'IMG', jpg: 'IMG', jpeg: 'IMG', gif: 'IMG', webp: 'IMG', svg: 'IMG', heic: 'IMG',
  zip: 'ZIP', rar: 'ZIP', '7z': 'ZIP', tar: 'ZIP', gz: 'ZIP',
  mp3: 'AUD', m4a: 'AUD', wav: 'AUD', mp4: 'VID', mov: 'VID', mkv: 'VID',
  txt: 'TXT', md: 'TXT', tex: 'TEX', ipynb: 'NB', py: 'PY', c: 'C', cpp: 'C', java: 'JAVA',
};
function fileTag(f) {
  if (f.kind === 'link') return '↗';
  if (f.kind === 'note') return '✦';
  return FILE_TAGS[extOf(f.name)] || 'FILE';
}
const isImage = (f) => f.kind === 'file' && /^image\//.test(f.mime || '');
const isPDF = (f) => f.kind === 'file' && (/pdf/.test(f.mime || '') || extOf(f.name) === 'pdf');

/* the bytes themselves — same per-key trick the note bodies use */
const fileCache = new Map();
async function loadFileData(id) {
  if (fileCache.has(id)) return fileCache.get(id);
  let rec = null;
  try { const raw = localStorage.getItem(LS + 'f_' + id); if (raw != null) rec = JSON.parse(raw); } catch { /* ignore */ }
  if (!rec && REMOTE) {
    try { const remote = await api('/data/f_' + id); if (remote && remote.d) rec = remote; } catch { /* offline */ }
  }
  if (rec) fileCache.set(id, rec);
  return rec;
}
async function putFileData(id, rec) {
  fileCache.set(id, rec);
  if (JSON.stringify(rec).length < FILE_LS_MAX) {
    try { localStorage.setItem(LS + 'f_' + id, JSON.stringify(rec)); } catch { /* quota */ }
  }
  if (!REMOTE) return;
  setSync('saving');
  try { await api('/data/f_' + id, { method: 'PUT', body: JSON.stringify(rec) }); setSync('synced'); }
  catch (err) { setSync('error', String(err.message || err)); throw err; }
}
function deleteFileData(id) {
  fileCache.delete(id);
  localStorage.removeItem(LS + 'f_' + id);
  if (REMOTE) api('/data/f_' + id, { method: 'DELETE' }).catch(() => {});
}

const b64ToBlob = (b64, mime) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
};
const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(new Error('could not read ' + file.name));
  r.readAsDataURL(file);
});

/** Take a FileList onto a course folder, one key per file. */
async function uploadCourseFiles(cid, folderId, list) {
  const files = [...list];
  if (!files.length) return;
  const tooBig = files.filter((f) => f.size > FILE_MAX);
  const ok = files.filter((f) => f.size <= FILE_MAX);
  if (tooBig.length) toast(`${tooBig.map((f) => f.name).join(', ')} — over ${fileSize(FILE_MAX)}, keep those as a link.`, 'bad');
  if (!ok.length) return;
  let saved = 0;
  for (const file of ok) {
    try {
      const d = await readAsBase64(file);
      const rec = { id: uid(), courseId: cid, folderId: folderId || '', kind: 'file',
        name: file.name, mime: file.type || '', size: file.size, note: '', added: todayISO() };
      await putFileData(rec.id, { n: file.name, m: file.type || '', d });
      uniFiles().push(rec);
      saved++;
    } catch (err) {
      toast(`${file.name} did not save — ${err.message || err}`, 'bad');
    }
  }
  if (saved) { save('uni'); render(); toast(`${saved} file${saved === 1 ? '' : 's'} added`); }
}

async function openCourseFile(f) {
  if (f.kind === 'link') { window.open(f.url, '_blank', 'noopener'); return; }
  if (f.kind === 'note') { go(`uni/konspekty/${f.noteId}`); return; }
  const rec = await loadFileData(f.id);
  if (!rec || !rec.d) { toast('The contents of that file are not on this device and could not be fetched.', 'bad'); return; }
  const blob = b64ToBlob(rec.d, rec.m || f.mime);
  const url = URL.createObjectURL(blob);
  const revoke = () => setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (isImage(f) || isPDF(f)) {
    openDialog({
      title: f.name,
      wide: true,
      submitLabel: '',
      body: isImage(f)
        ? `<img src="${attr(url)}" alt="${attr(f.name)}" style="max-width:100%;border-radius:var(--r-ctl);display:block;margin:0 auto">`
        : `<iframe src="${attr(url)}" title="${attr(f.name)}" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:var(--r-ctl);background:#fff"></iframe>`,
      extraFooter: `<button type="button" class="btn left" id="dlfile">Download</button>`,
      onOpen: (dlg, close) => {
        $('#dlfile', dlg).addEventListener('click', () => {
          const a = document.createElement('a');
          a.href = url; a.download = f.name; a.click();
        });
        dlg.addEventListener('close', revoke);
      },
    });
    return;
  }
  const a = document.createElement('a');
  a.href = url; a.download = f.name; a.click();
  revoke();
}

/* ---- dialogs ---- */

function folderDialog(cid, parent, existing) {
  const f = existing || { id: uid(), courseId: cid, name: '', parent: parent || '', created: todayISO() };
  const others = courseFolders(cid).filter((x) => x.id !== f.id && !isDescendant(x.id, f.id));
  openDialog({
    title: existing ? 'Rename folder' : 'New folder',
    body: `<label class="f"><span>Name</span><input name="name" value="${attr(f.name)}" placeholder="Week 3, Problem sets…"></label>
      ${existing ? `<label class="f"><span>Inside</span><select name="parent">
        <option value="">— top level —</option>
        ${others.map((x) => `<option value="${attr(x.id)}"${f.parent === x.id ? ' selected' : ''}>${esc(folderPath(x.id).map((p) => p.name).join(' / '))}</option>`).join('')}
      </select></label>` : ''}`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delfolder">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delfolder', dlg);
      if (del) del.addEventListener('click', () => {
        const inner = folderContents(cid, f.id);
        close();
        confirmDialog('Delete folder',
          `“${f.name}” goes${inner.files.length || inner.folders.length ? `, with ${inner.folders.length} folder${inner.folders.length === 1 ? '' : 's'} and ${inner.files.length} file${inner.files.length === 1 ? '' : 's'} inside` : ' — it is empty'}.`, () => {
            inner.files.forEach((x) => { if (x.kind === 'file') deleteFileData(x.id); });
            const gone = new Set([f.id, ...inner.folders.map((x) => x.id)]);
            DB.uni.files = uniFiles().filter((x) => !gone.has(x.folderId || ''));
            DB.uni.folders = uniFolders().filter((x) => !gone.has(x.id));
            save('uni');
            if (gone.has(route().rest[0] || '')) go(`uni/courses/${cid}`); else render();
            toast('Folder deleted');
          });
      });
    },
    onSubmit: (data) => {
      const name = data.name.trim();
      if (!name) { toast('A folder needs a name.', 'bad'); return false; }
      f.name = name;
      if (data.parent != null) f.parent = data.parent;
      if (!existing) uniFolders().push(f);
      saveRender('uni');
    },
  });
}

/** A link or a vault note filed in the same tree as the uploads. */
function courseLinkDialog(cid, folderId, existing) {
  const f = existing || { id: uid(), courseId: cid, folderId: folderId || '', kind: 'link',
    name: '', url: '', noteId: '', note: '', added: todayISO() };
  const notes = DB.notes;
  openDialog({
    title: existing ? 'Edit item' : 'Add a link',
    body: `
      <label class="f"><span>Kind</span><select name="kind">
        <option value="link"${f.kind === 'link' ? ' selected' : ''}>A link somewhere else</option>
        <option value="note"${f.kind === 'note' ? ' selected' : ''}>A note from the vault</option>
      </select></label>
      <div id="linkwrap">
        <label class="f"><span>Title</span><input name="name" value="${attr(f.name)}" placeholder="Lecture recording, Drive folder…"></label>
        <label class="f"><span>URL</span><input name="url" value="${attr(f.url || '')}" placeholder="https://…"></label>
      </div>
      <div id="notewrap">
        <label class="f"><span>Note</span><select name="noteId">
          <option value="">— pick one —</option>
          ${notes.map((n) => `<option value="${attr(n.id)}"${f.noteId === n.id ? ' selected' : ''}>${esc(n.path ? n.path + ' / ' + n.title : n.title)}</option>`).join('')}
        </select></label>
      </div>
      <label class="f"><span>Note to self</span><input name="note" value="${attr(f.note || '')}" placeholder="What it is, why it matters"></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delitem">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const sync = () => {
        const kind = $('[name=kind]', dlg).value;
        $('#linkwrap', dlg).style.display = kind === 'link' ? '' : 'none';
        $('#notewrap', dlg).style.display = kind === 'note' ? '' : 'none';
      };
      $('[name=kind]', dlg).addEventListener('change', sync); sync();
      const del = $('#delitem', dlg);
      if (del) del.addEventListener('click', () => {
        DB.uni.files = uniFiles().filter((x) => x.id !== f.id);
        close(); saveRender('uni');
      });
    },
    onSubmit: (data) => {
      f.kind = data.kind;
      f.note = data.note.trim();
      if (f.kind === 'link') {
        const url = data.url.trim();
        if (!url) { toast('A link needs a URL.', 'bad'); return false; }
        f.url = /^[a-z]+:/i.test(url) ? url : 'https://' + url;
        f.name = data.name.trim() || f.url.replace(/^https?:\/\//, '').slice(0, 60);
        f.noteId = '';
      } else {
        if (!data.noteId) { toast('Pick a note.', 'bad'); return false; }
        const n = noteById(data.noteId);
        f.noteId = data.noteId;
        f.name = n ? n.title : 'Note';
        f.url = '';
      }
      if (!existing) uniFiles().push(f);
      saveRender('uni');
    },
  });
}

/** Rename an upload, or move it to another folder. */
function fileDialog(f) {
  const folders = courseFolders(f.courseId);
  openDialog({
    title: f.name,
    body: `
      <label class="f"><span>Name</span><input name="name" value="${attr(f.name)}"></label>
      <label class="f"><span>Folder</span><select name="folderId">
        <option value="">— top level —</option>
        ${folders.map((x) => `<option value="${attr(x.id)}"${(f.folderId || '') === x.id ? ' selected' : ''}>${esc(folderPath(x.id).map((p) => p.name).join(' / '))}</option>`).join('')}
      </select></label>
      <label class="f"><span>Note to self</span><input name="note" value="${attr(f.note || '')}" placeholder="What it is, why it matters"></label>
      <p class="mini">${esc(fileSize(f.size))} · added ${esc(fmtDate(f.added))}${f.mime ? ' · ' + esc(f.mime) : ''}</p>`,
    extraFooter: `<button type="button" class="btn danger left" id="delfile">Delete</button>`,
    onOpen: (dlg, close) => {
      $('#delfile', dlg).addEventListener('click', () => {
        close();
        confirmDialog('Delete file', `“${f.name}” is removed from the desk and from storage. This cannot be undone.`, () => {
          deleteFileData(f.id);
          DB.uni.files = uniFiles().filter((x) => x.id !== f.id);
          saveRender('uni'); toast('File deleted');
        });
      });
    },
    onSubmit: (data) => {
      const name = data.name.trim();
      if (!name) { toast('A file needs a name.', 'bad'); return false; }
      Object.assign(f, { name, folderId: data.folderId || '', note: data.note.trim() });
      saveRender('uni');
    },
  });
}

/** Move several things at once, which is what tidying a term's folder needs. */
function moveItemsDialog(cid, fid) {
  const here = filesIn(cid, fid);
  const subs = childFolders(cid, fid);
  if (!here.length && !subs.length) { toast('Nothing here to move.', 'bad'); return; }
  // every folder but the one you are standing in; a folder that would swallow
  // itself is caught per item on submit, not by thinning the list here
  const targets = courseFolders(cid).filter((x) => x.id !== fid);
  openDialog({
    title: 'Move things',
    submitLabel: 'Move',
    body: `<label class="f"><span>Into</span><select name="target">
        <option value="">— top level —</option>
        ${targets.map((x) => `<option value="${attr(x.id)}">${esc(folderPath(x.id).map((p) => p.name).join(' / '))}</option>`).join('')}
      </select></label>
      <div class="list">${[
        ...subs.map((s) => `<label class="list-row" style="cursor:pointer"><input type="checkbox" name="d_${attr(s.id)}">
          <div class="grow"><div class="t">${esc(s.name)}</div><div class="m">folder</div></div></label>`),
        ...here.map((x) => `<label class="list-row" style="cursor:pointer"><input type="checkbox" name="f_${attr(x.id)}">
          <div class="grow"><div class="t">${esc(x.name)}</div><div class="m">${esc(fileTag(x))}${x.kind === 'file' ? ' · ' + esc(fileSize(x.size)) : ''}</div></div></label>`),
      ].join('')}</div>`,
    onSubmit: (data) => {
      const target = data.target || '';
      let n = 0, refused = 0;
      subs.forEach((s) => {
        if (!data['d_' + s.id]) return;
        if (target === s.id || isDescendant(target, s.id)) { refused++; return; }
        s.parent = target; n++;
      });
      here.forEach((x) => { if (data['f_' + x.id]) { x.folderId = target; n++; } });
      if (refused) toast(`${refused} folder${refused === 1 ? '' : 's'} skipped — a folder cannot go inside itself.`, 'bad');
      if (!n) { if (!refused) toast('Nothing was ticked.', 'bad'); return false; }
      saveRender('uni');
      toast(`${n} moved`);
    },
  });
}

/* ---- the panel that sits on a course page ---- */

function coursefilesHTML(c, fid) {
  const trail = folderPath(fid);
  const subs = childFolders(c.id, fid);
  const here = filesIn(c.id, fid);
  const crumb = `<div class="fcrumb">
      <button data-open-folder="">Files</button>
      ${trail.map((f) => `<span>/</span><button data-open-folder="${attr(f.id)}">${esc(f.name)}</button>`).join('')}
    </div>`;

  const rows = [
    ...(fid ? [`<div class="list-row click" data-open-folder="${attr((folderById(fid) || {}).parent || '')}">
      <span class="ftag dir">↰</span><div class="grow"><div class="t">..</div><div class="m">up one level</div></div></div>`] : []),
    ...subs.map((f) => {
      const inner = folderContents(c.id, f.id);
      return `<div class="list-row">
        <span class="ftag dir">▸</span>
        <div class="grow click" data-open-folder="${attr(f.id)}"><div class="t">${esc(f.name)}</div>
          <div class="m">${inner.files.length} file${inner.files.length === 1 ? '' : 's'}${inner.folders.length ? ` · ${inner.folders.length} folder${inner.folders.length === 1 ? '' : 's'}` : ''}</div></div>
        <button class="btn ghost sm" data-edit-folder="${attr(f.id)}">Edit</button></div>`;
    }),
    ...here.map((f) => `<div class="list-row">
      <span class="ftag">${esc(fileTag(f))}</span>
      <div class="grow click" data-open-file="${attr(f.id)}"><div class="t trunc">${esc(f.name)}</div>
        <div class="m trunc">${f.note ? esc(f.note) + ' · ' : ''}${f.kind === 'file' ? esc(fileSize(f.size)) : f.kind === 'link' ? esc(String(f.url).replace(/^https?:\/\//, '').slice(0, 44)) : 'vault note'} · ${esc(fmtDate(f.added))}</div></div>
      <button class="btn ghost sm" data-edit-file="${attr(f.id)}">Edit</button></div>`),
  ];

  const body = rows.length
    ? `<div class="list">${rows.join('')}</div>`
    : emptyState(fid ? 'This folder is empty' : 'No files yet',
      'Drop a file anywhere on this panel, or use the buttons above. Anything too big to store goes in as a link.',
      `${actBtn('+ Folder', 'newfolder')}${actBtn('Upload', 'upload')}${actBtn('+ Link', 'newlink')}`);

  return `<div class="fdrop" data-drop="${attr(fid || '')}">${crumb}${body}</div>`;
}

function wireCourseFiles(view, c, fid) {
  const acts = {
    newfolder: () => folderDialog(c.id, fid, null),
    upload: () => {
      const input = document.createElement('input');
      input.type = 'file'; input.multiple = true;
      input.onchange = () => uploadCourseFiles(c.id, fid, input.files);
      input.click();
    },
    newlink: () => courseLinkDialog(c.id, fid, null),
    movehere: () => moveItemsDialog(c.id, fid),
    seed: () => { seedFolders(c.id); render(); toast('Folders added'); },
  };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-open-folder]', 'click', (e, el) => {
    const id = el.dataset.openFolder;
    go(id ? `uni/courses/${c.id}/${id}` : `uni/courses/${c.id}`);
  }, view);
  on('[data-edit-folder]', 'click', (e, el) => { const f = folderById(el.dataset.editFolder); if (f) folderDialog(c.id, fid, f); }, view);
  on('[data-open-file]', 'click', (e, el) => { const f = fileById(el.dataset.openFile); if (f) openCourseFile(f); }, view);
  on('[data-edit-file]', 'click', (e, el) => {
    const f = fileById(el.dataset.editFile);
    if (f) { if (f.kind === 'file') fileDialog(f); else courseLinkDialog(c.id, fid, f); }
  }, view);

  const drop = $('.fdrop', view);
  if (!drop) return;
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { stop(e); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { stop(e); if (ev === 'dragleave' && drop.contains(e.relatedTarget)) return; drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files.length) uploadCourseFiles(c.id, fid, e.dataTransfer.files);
  });
}
/* ============================================================== 8. the vault */

function createNote({ title, path = '', body = '', kind = 'md', tags = null }) {
  const note = {
    id: uid(), title: (title || 'Untitled').trim() || 'Untitled',
    path: cleanPath(path), tags: tags || (kind === 'md' ? inlineTags(body) : []),
    kind, updated: nowStamp(), links: extractLinks(body),
  };
  DB.notes.unshift(note);
  saveBody(note.id, body, true);
  save('notes');
  return note;
}
const cleanPath = (p) => String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
const noteById = (id) => DB.notes.find((n) => n.id === id);
function noteByTitle(title) {
  const t = norm(title).replace(/\.md$/, '');
  return DB.notes.find((n) => norm(n.title) === t)
    || DB.notes.find((n) => norm(`${n.path}/${n.title}`) === t)
    || DB.notes.find((n) => norm(n.title).replace(/\.md$/, '') === t);
}
function extractLinks(body) {
  const out = new Set();
  String(body || '').replace(/!?\[\[([^\]]+)\]\]/g, (_, inner) => {
    out.add(String(inner).split('|')[0].split('#')[0].trim());
    return '';
  });
  return [...out];
}
const backlinksOf = (note) => DB.notes.filter((n) => n.id !== note.id && (n.links || []).some((l) => norm(l) === norm(note.title)));

function folders() {
  const set = new Set();
  DB.notes.forEach((n) => {
    const parts = (n.path || '').split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
  });
  return [...set].sort();
}
function folderDatalist() {
  return `<datalist id="folderlist">${folders().map((f) => `<option value="${attr(f)}"></option>`).join('')}</datalist>`;
}

/** Markdown → HTML with Obsidian wikilinks resolved against the vault. */
function renderMarkdown(body) {
  const withLinks = String(body || '').replace(/(!?)\[\[([^\]]+)\]\]/g, (m, bang, inner) => {
    const [targetRaw, alias] = String(inner).split('|');
    const target = targetRaw.split('#')[0].trim();
    const heading = targetRaw.includes('#') ? targetRaw.split('#')[1].trim() : '';
    const found = noteByTitle(target);
    const label = (alias || targetRaw).trim();
    if (bang) {
      return found
        ? `<a class="wl" data-wl="${attr(target)}">${esc(label)} ↗</a>`
        : `<span class="pill warn">attachment not imported: ${esc(label)}</span>`;
    }
    return `<a class="wl${found ? '' : ' missing'}" data-wl="${attr(target)}"${heading ? ` title="${attr('# ' + heading)}"` : ''}>${esc(label)}</a>`;
  });
  if (typeof marked === 'undefined') return `<pre>${esc(withLinks)}</pre>`;
  return marked.parse(withLinks, { breaks: true, headerIds: false, mangle: false });
}

/* ---- vault page ---- */
function vaultRoot(r) { return r.face === 'uni' ? cleanPath(DB.settings.konspektyRoot || '') : ''; }
function notesIn(root) {
  if (!root) return DB.notes;
  const k = norm(root);
  return DB.notes.filter((n) => norm(n.path) === k || norm(n.path).startsWith(k + '/'));
}

let vaultQuery = '';
function renderVault(view, r) {
  const root = vaultRoot(r);
  const base = r.face === 'uni' ? 'uni/konspekty' : 'shared/notes';
  if (r.param) return renderWriter(view, r, base, root);

  const list = notesIn(root);
  topbar(r.face === 'uni' ? 'Konspekty' : 'Notes', {
    crumb: root ? `scoped to <b>${esc(root)}</b> — change it in Settings` : `${DB.notes.length} notes in the vault`,
    actions: `<button class="btn" id="importvault">Import vault</button>
      <button class="btn" id="newdraw">+ Drawing</button><button class="btn primary" id="newnote">+ Note</button>`,
  });

  const q = norm(vaultQuery);
  const matched = q ? list.filter((n) => norm(`${n.title} ${n.path} ${(n.tags || []).join(' ')}`).includes(q)) : list;
  const sorted = [...matched].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));

  view.innerHTML = `<input type="file" id="vaultinput" webkitdirectory directory multiple class="sr">
    <div class="vault">
      <section class="panel">
        <div class="body" style="padding:10px">
          <input id="vaultsearch" placeholder="Search title, path, #tag" value="${attr(vaultQuery)}">
        </div>
        <div class="body" style="padding:4px 8px 10px" id="tree">${treeHTML(list, root, r.param)}</div>
        <div class="body mini" style="border-top:1px solid var(--line)">${list.length} note${list.length === 1 ? '' : 's'}${root ? ` under ${esc(root)}` : ''}</div>
      </section>
      <section class="panel">
        <header><h3>${q ? `Search · ${sorted.length}` : 'Recently updated'}</h3></header>
        <div class="body flush">${sorted.length ? `<div class="list">${sorted.slice(0, 120).map((n) => `
          <div class="list-row click" data-note="${attr(n.id)}">
            <div class="grow"><div class="t trunc">${esc(n.title)}${n.kind === 'excalidraw' ? ' <span class="pill">drawing</span>' : ''}</div>
              <div class="m trunc">${esc(n.path || 'vault root')}${(n.tags || []).length ? ' · ' + esc((n.tags || []).map((t) => '#' + t).join(' ')) : ''}</div></div>
            <span class="m">${esc(n.updated ? fmtDay(n.updated) : '')}</span></div>`).join('')}</div>`
          : emptyState(q ? 'No note matches' : 'Empty vault', q ? 'Try a shorter query, or clear the search box.' : 'Create your first note with + Note, or import an Obsidian folder with Import vault.')}
        </div>
      </section>
    </div>`;

  const search = $('#vaultsearch');
  search.addEventListener('input', () => {
    vaultQuery = search.value;
    const pos = search.selectionStart;
    render();
    const s2 = $('#vaultsearch');
    if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); }
  });
  $('#newnote').addEventListener('click', () => {
    const n = createNote({ title: 'Untitled', path: root });
    go(`${base}/${n.id}`);
  });
  $('#newdraw').addEventListener('click', () => {
    const n = createNote({ title: 'Drawing ' + fmtDate(todayISO()), path: root, kind: 'excalidraw', body: '' });
    go(`${base}/${n.id}`);
  });
  const vi = $('#vaultinput');
  $('#importvault').addEventListener('click', () => vi.click());
  vi.addEventListener('change', () => importVault(vi.files));

  on('[data-note]', 'click', (e, el) => go(`${base}/${el.dataset.note}`), view);
  on('[data-fold]', 'click', (e, el) => {
    const f = el.dataset.fold;
    const set = new Set(DB.settings.collapsedFolders || []);
    if (set.has(f)) set.delete(f); else set.add(f);
    DB.settings.collapsedFolders = [...set];
    saveRender('settings');
  }, view);
}
PAGES['shared/notes'] = renderVault;
PAGES['uni/konspekty'] = renderVault;

function treeHTML(list, root, currentId) {
  const collapsed = new Set(DB.settings.collapsedFolders || []);
  const tree = {};
  list.forEach((n) => {
    let rel = n.path || '';
    if (root && norm(rel).startsWith(norm(root))) rel = rel.slice(root.length).replace(/^\//, '');
    const parts = rel.split('/').filter(Boolean);
    let node = tree;
    parts.forEach((p) => { node.dirs = node.dirs || {}; node.dirs[p] = node.dirs[p] || {}; node = node.dirs[p]; });
    (node.files = node.files || []).push(n);
  });
  const walk = (node, prefix, depth) => {
    let html = '';
    Object.keys(node.dirs || {}).sort().forEach((name) => {
      const full = prefix ? `${prefix}/${name}` : name;
      const isCollapsed = collapsed.has(full);
      html += `<div class="fold" data-fold="${attr(full)}" style="padding-left:${depth * 12 + 6}px">${isCollapsed ? '▸' : '▾'} ${esc(name)}</div>`;
      if (!isCollapsed) html += walk(node.dirs[name], full, depth + 1);
    });
    (node.files || []).sort((a, b) => a.title.localeCompare(b.title)).forEach((n) => {
      html += `<div class="file" data-note="${attr(n.id)}"${n.id === currentId ? ' aria-current="page"' : ''} style="padding-left:${depth * 12 + 16}px">${esc(n.title)}</div>`;
    });
    return html;
  };
  const html = walk(tree, '', 0);
  return html || `<div class="mini" style="padding:8px">No folders yet.</div>`;
}

/* ---- writer ---- */
function renderWriter(view, r, base, root) {
  const n = noteById(r.param);
  if (!n) { view.innerHTML = emptyState('Note not found', 'It may have been deleted. Go back to the vault.'); return; }

  topbar(' ', {
    crumb: `<a href="${href(base)}">${base.includes('konspekty') ? 'Konspekty' : 'Notes'}</a> · ${esc(n.path || 'vault root')}`,
    actions: `<div class="wctl">
      ${n.kind === 'excalidraw' ? `<button class="btn sm" id="fullscreen">Fullscreen</button>` : `<span class="seg" id="modeseg"><button data-mode="write">Write</button><button data-mode="read">Read</button></span>`}
      <button class="btn sm" id="movenote">Move</button>
      <button class="btn sm" id="zen">Zen</button>
      <button class="btn danger sm" id="delnote">Delete</button></div>`,
  });
  $('#topbar').querySelector('h1').remove();

  view.innerHTML = `<div id="noteroot"><div class="mini">Loading note…</div></div>`;

  $('#movenote').addEventListener('click', () => openDialog({
    title: 'Move note',
    submitLabel: 'Move',
    body: `<label class="f"><span>Folder</span><input name="path" value="${attr(n.path || '')}" list="folderlist" placeholder="Folder/Subfolder"></label>${folderDatalist()}`,
    onSubmit: (d) => { n.path = cleanPath(d.path); n.updated = nowStamp(); saveRender('notes'); },
  }));
  $('#zen').addEventListener('click', () => document.body.classList.toggle('zen'));
  $('#delnote').addEventListener('click', () => confirmDialog('Delete note', `“${n.title}” will be removed from the vault for good.`, () => {
    DB.notes = DB.notes.filter((x) => x.id !== n.id);
    deleteBody(n.id);
    save('notes'); go(base); render();
  }));

  loadBody(n.id).then((body) => {
    const host = $('#noteroot');
    if (!host || route().param !== n.id) return;
    if (n.kind === 'excalidraw') { mountExcalidraw(host, n, body); return; }

    let mode = body.length > 1200 ? 'read' : 'write';
    const draw = () => {
      $$('#modeseg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      const words = (body.trim().match(/\S+/g) || []).length;
      const back = backlinksOf(n);
      host.innerHTML = `<div class="writer">
        <input class="wtitle" id="wtitle" value="${attr(n.title)}" placeholder="Untitled">
        <input class="wtags" id="wtags" value="${attr((n.tags || []).map((t) => '#' + t).join(' '))}" placeholder="#tags">
        ${mode === 'write'
          ? `<textarea class="wbody" id="wbody" spellcheck="true" placeholder="Start writing… [[link]] to another note.">${esc(body)}</textarea>`
          : `<div class="read" id="wread">${renderMarkdown(body)}</div>`}
        <div class="wfoot">
          <span>${words} words</span>
          <span>${(n.links || []).length} links</span>
          <span>${back.length} backlinks</span>
          <span>updated ${esc(n.updated ? fmtDate(n.updated.slice(0, 10)) : '—')}</span>
        </div>
        ${back.length ? `<div style="margin-top:14px"><div class="mini b">LINKED FROM</div>
          ${back.map((b) => `<div class="list-row click" data-note="${attr(b.id)}" style="padding:6px 0;border:0"><span class="wl">${esc(b.title)}</span></div>`).join('')}</div>` : ''}
      </div>`;

      const ta = $('#wbody');
      if (ta) {
        const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
        grow();
        ta.addEventListener('input', () => {
          body = ta.value;
          grow();
          n.links = extractLinks(body);
          n.updated = nowStamp();
          saveBody(n.id, body);
          save('notes');
        });
        ta.addEventListener('keydown', (e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const s = ta.selectionStart;
            ta.setRangeText('  ', s, ta.selectionEnd, 'end');
            ta.dispatchEvent(new Event('input'));
          }
        });
      }
      $('#wtitle').addEventListener('input', (e) => {
        n.title = e.target.value.trim() || 'Untitled';
        n.updated = nowStamp();
        save('notes');
      });
      $('#wtags').addEventListener('input', (e) => {
        n.tags = e.target.value.split(/[\s,]+/).map((t) => t.replace(/^#/, '').trim()).filter(Boolean);
        save('notes');
      });
      on('[data-wl]', 'click', (e, el) => {
        const target = el.dataset.wl;
        const found = noteByTitle(target);
        if (found) { go(`${base}/${found.id}`); return; }
        const made = createNote({ title: target, path: n.path || root });
        toast('Created “' + target + '”');
        go(`${base}/${made.id}`);
      }, host);
      on('[data-note]', 'click', (e, el) => go(`${base}/${el.dataset.note}`), host);
    };
    const seg = $('#modeseg');
    if (seg) on('#modeseg button', 'click', (e, b) => { mode = b.dataset.mode; draw(); }, document);
    draw();
  });
}

/* ---- excalidraw ---- */
let excalidrawLoading = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some((s) => s.src.endsWith(src))) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('failed to load ' + src));
    document.head.appendChild(s);
  });
}
function ensureExcalidraw() {
  if (!excalidrawLoading) {
    window.EXCALIDRAW_ASSET_PATH = '/vendor/';
    excalidrawLoading = loadScript('/vendor/react.production.min.js')
      .then(() => loadScript('/vendor/react-dom.production.min.js'))
      .then(() => loadScript('/vendor/excalidraw.production.min.js'));
  }
  return excalidrawLoading;
}

function mountExcalidraw(host, note, body) {
  host.innerHTML = `<div class="exwrap" id="exwrap"><div style="display:grid;place-items:center;height:100%;color:var(--tx-3)">Loading the canvas…</div></div>`;
  const fs = $('#fullscreen');
  if (fs) fs.addEventListener('click', () => $('#exwrap').classList.toggle('full'));

  ensureExcalidraw().then(() => {
    let initial = { elements: [], appState: {} };
    try {
      const parsed = JSON.parse(body || '{}');
      if (parsed && Array.isArray(parsed.elements)) initial = parsed;
    } catch { /* new or non-JSON body: start empty */ }

    const { Excalidraw } = window.ExcalidrawLib;
    const React = window.React;
    const root = window.ReactDOM.createRoot($('#exwrap'));
    let timer;
    const onChange = (elements, appState, files) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const payload = {
          type: 'excalidraw', version: 2, source: 'zettelkasten',
          elements, files: files || {},
          appState: { viewBackgroundColor: appState.viewBackgroundColor, gridSize: appState.gridSize },
        };
        note.updated = nowStamp();
        saveBody(note.id, JSON.stringify(payload));
        save('notes');
      }, 900);
    };
    root.render(React.createElement(Excalidraw, {
      initialData: {
        elements: initial.elements || [],
        files: initial.files || {},
        appState: { ...(initial.appState || {}), theme: 'dark', zoom: (initial.elements || []).length ? undefined : { value: 1 } },
        scrollToContent: (initial.elements || []).length > 0,
      },
      theme: 'dark',
      onChange,
      UIOptions: { canvasActions: { loadScene: false, export: false, saveToActiveFile: false } },
    }));
  }).catch((err) => {
    host.innerHTML = emptyState('Drawing editor did not load', String(err.message || err) + ' — the vendored Excalidraw bundle is missing from /vendor/.');
  });
}

/* ---- vault import (webkitdirectory) ---- */
function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  m[1].split(/\r?\n/).forEach((line) => {
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) return;
    let v = kv[2].trim();
    if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else v = v.replace(/^["']|["']$/g, '');
    meta[kv[1].toLowerCase()] = v;
  });
  return { meta, body: text.slice(m[0].length) };
}
function inlineTags(body) {
  const out = new Set();
  String(body).replace(/(^|\s)#([A-Za-z0-9_\/-]{2,40})/g, (_, __, tag) => { out.add(tag); return ''; });
  return [...out];
}
/** `.excalidraw.md` files hide the scene in a fenced json block, or an lz-compressed one. */
function extractExcalidraw(text) {
  let m = /```json\r?\n([\s\S]*?)```/.exec(text);
  if (m) { try { return JSON.stringify(JSON.parse(m[1])); } catch { /* fall through */ } }
  m = /```compressed-json\r?\n([\s\S]*?)```/.exec(text);
  if (m && typeof LZString !== 'undefined') {
    const packed = m[1].replace(/[\s\r\n]/g, '');
    const json = LZString.decompressFromBase64(packed);
    if (json) { try { return JSON.stringify(JSON.parse(json)); } catch { /* ignore */ } }
  }
  return '';
}

function importVault(fileList) {
  const files = [...fileList].filter((f) => {
    const rel = f.webkitRelativePath || f.name;
    if (/(^|\/)\.(obsidian|trash|git)(\/|$)/i.test(rel)) return false;
    return /\.md$/i.test(f.name);
  });
  if (!files.length) { toast('No markdown files found in that folder.', 'bad'); return; }

  let prefix = '';
  const dlg = openDialog({
    title: 'Import vault',
    submitLabel: 'Import',
    body: `<p class="mini">${files.length} markdown file(s) found. Folders are kept as note paths; the vault root folder name is stripped.</p>
      <label class="f"><span>Optional prefix for every path</span><input name="prefix" placeholder="e.g. CAU"></label>
      <div id="progress" class="mini"></div>`,
    onSubmit: (d, dialog) => {
      prefix = cleanPath(d.prefix);
      runImport(files, prefix, dialog);
      return false; // keep the dialog open to show progress
    },
  });

  async function runImport(list, pre, dialog) {
    const prog = $('#progress', dialog);
    let added = 0, updated = 0, skipped = 0, done = 0;
    const queue = [...list];
    const worker = async () => {
      while (queue.length) {
        const file = queue.shift();
        try {
          const text = await file.text();
          const rel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
          const parts = rel.split('/');
          if (parts.length > 1) parts.shift(); // strip the vault root folder
          const filename = parts.pop();
          const isDraw = /\.excalidraw\.md$/i.test(filename);
          const title = filename.replace(/\.excalidraw\.md$/i, '').replace(/\.md$/i, '');
          const path = cleanPath([pre, ...parts].filter(Boolean).join('/'));
          const { meta, body } = parseFrontMatter(text);
          const drawing = isDraw ? extractExcalidraw(text) : '';
          if (isDraw && !drawing) { skipped++; continue; }
          const tags = [].concat(meta.tags || [], inlineTags(body)).map((t) => String(t).replace(/^#/, '')).filter(Boolean);
          const existing = DB.notes.find((n) => norm(n.path) === norm(path) && norm(n.title) === norm(title));
          const content = isDraw ? drawing : body.trim();
          if (existing) {
            existing.tags = [...new Set(tags)];
            existing.kind = isDraw ? 'excalidraw' : 'md';
            existing.links = isDraw ? [] : extractLinks(content);
            existing.updated = nowStamp();
            saveBody(existing.id, content, false);
            updated++;
          } else {
            createNote({ title, path, body: content, kind: isDraw ? 'excalidraw' : 'md', tags: [...new Set(tags)] });
            added++;
          }
        } catch { skipped++; }
        done++;
        if (prog) prog.textContent = `${done} / ${list.length} · ${added} added · ${updated} updated · ${skipped} skipped`;
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    save('notes');
    dialog.close();
    toast(`Import finished — ${added} added, ${updated} updated, ${skipped} skipped`, 'ok');
    render();
  }
}

/* =============================================================== finances */

const CURRENCIES = ['UZS', 'USD'];
let finMonth = monthKey(new Date());
let finDisplay = 'UZS';   // which currency the page is shown in
let finQuery = '';
let finLast = { accountId: '', category: '', currency: 'UZS', sign: -1 };

/** Current USD rate (UZS per 1 USD). Used for display conversion and as the
 *  default when entering a new USD transaction; each transaction keeps the
 *  rate it was actually entered at. */
const usdRate = () => Number(DB.settings.usdRate) || 11850;

function ensureFinances() {
  const f = DB.finances;
  if (!Array.isArray(f.tx)) f.tx = [];
  if (!f.budgets) f.budgets = {};
  if (!Array.isArray(f.accounts)) f.accounts = [];

  // migrate the old free-text `account` field into real accounts
  const byName = new Map(f.accounts.map((a) => [norm(a.name), a]));
  f.tx.forEach((t) => {
    if (!t.currency) t.currency = 'UZS';
    if (!t.kind) t.kind = 'normal';
    if (t.accountId || !t.account) return;
    const key = norm(t.account);
    let acc = byName.get(key);
    if (!acc) {
      acc = { id: uid(), name: String(t.account).trim(), currency: 'UZS', opening: 0, archived: false };
      f.accounts.push(acc);
      byName.set(key, acc);
    }
    t.accountId = acc.id;
  });
  return f;
}

const accountsAll = () => ensureFinances().accounts;
const accountsLive = () => accountsAll().filter((a) => !a.archived);
const accountById = (id) => accountsAll().find((a) => a.id === id);
const accountName = (id) => (accountById(id) || {}).name || '';

/** A transaction's value expressed in `cur`, using the rate captured on it. */
function txIn(t, cur) {
  const own = t.currency || 'UZS';
  const amt = Number(t.amount) || 0;
  if (own === cur) return amt;
  const rate = Number(t.rate) || usdRate();
  return own === 'USD' ? amt * rate : amt / rate;
}
const inUZS = (t) => txIn(t, 'UZS');

/** Convert a UZS figure into whatever the page is currently showing. */
const disp = (uzs) => (finDisplay === 'USD' ? uzs / usdRate() : uzs);
const fmtDisp = (uzs) => money(disp(uzs), finDisplay);

const isSpendable = (t) => (t.kind || 'normal') === 'normal';
const txOf = (mk) => ensureFinances().tx.filter((t) => String(t.date || '').slice(0, 7) === mk);
const shiftMonth = (mk, by) => { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 1 + by, 1); return monthKey(d); };
const income = (list) => sum(list.filter((t) => isSpendable(t) && t.amount > 0).map(inUZS));
const spent = (list) => -sum(list.filter((t) => isSpendable(t) && t.amount < 0).map(inUZS));

/** Balance of one account, in that account's own currency. */
function accountBalance(acc) {
  let bal = Number(acc.opening) || 0;
  ensureFinances().tx.forEach((t) => {
    if (t.kind === 'transfer') {
      if (t.accountId === acc.id) bal -= Math.abs(txIn(t, acc.currency));
      if (t.toAccountId === acc.id) bal += Math.abs(txIn(t, acc.currency));
    } else if (t.accountId === acc.id) {
      bal += txIn(t, acc.currency);
    }
  });
  return bal;
}
const accountBalanceUZS = (acc) => (acc.currency === 'USD' ? accountBalance(acc) * usdRate() : accountBalance(acc));

/** Anything not filed under an account still counts toward the total. */
function unassignedUZS() {
  return sum(ensureFinances().tx.filter((t) => !t.accountId && t.kind !== 'transfer').map(inUZS));
}
const totalBalanceUZS = () => sum(accountsAll().map(accountBalanceUZS)) + unassignedUZS();

const knownCategories = () => [...new Set(ensureFinances().tx.map((t) => t.category).filter(Boolean))].sort();

/* ---------------------------------------------------------- entry dialogs */

function accountOptions(selected) {
  return `<option value="">— no account —</option>` + accountsLive().map((a) =>
    `<option value="${attr(a.id)}"${a.id === selected ? ' selected' : ''}>${esc(a.name)} · ${esc(a.currency)}</option>`).join('');
}
function currencyOptions(selected) {
  return CURRENCIES.map((c) => `<option value="${c}"${c === selected ? ' selected' : ''}>${c}</option>`).join('');
}

function txDialog(existing) {
  const t = existing || {
    id: uid(), date: todayISO(), amount: 0, currency: finLast.currency, rate: usdRate(),
    category: '', accountId: finLast.accountId, note: '', kind: 'normal',
  };
  const cats = knownCategories();
  openDialog({
    title: existing ? 'Edit transaction' : 'Add transaction',
    body: `<div class="seg" id="signseg" style="margin-bottom:12px">
        <button type="button" data-sign="-1"${t.amount <= 0 ? ' aria-pressed="true"' : ''}>Expense</button>
        <button type="button" data-sign="1"${t.amount > 0 ? ' aria-pressed="true"' : ''}>Income</button></div>
      <input type="hidden" name="sign" value="${t.amount > 0 ? 1 : -1}">
      <div class="row">
        <label class="f" style="flex:2"><span>Amount</span><input name="amount" inputmode="decimal" value="${attr(Math.abs(t.amount) || '')}"></label>
        <label class="f"><span>Currency</span><select name="currency">${currencyOptions(t.currency || 'UZS')}</select></label>
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(t.date)}"></label>
      </div>
      <label class="f" id="ratewrap" style="${(t.currency || 'UZS') === 'USD' ? '' : 'display:none'}">
        <span>Rate on that day — UZS per 1 USD</span>
        <input name="rate" inputmode="decimal" value="${attr(t.rate || usdRate())}"></label>
      <div class="row">
        <label class="f"><span>Category</span><input name="category" value="${attr(t.category || '')}" list="catlist"></label>
        <label class="f"><span>Account</span><select name="accountId">${accountOptions(t.accountId)}</select></label>
      </div>
      <datalist id="catlist">${cats.map((c) => `<option value="${attr(c)}"></option>`).join('')}</datalist>
      <label class="f"><span>Note</span><textarea name="note" rows="3" placeholder="What was it for, who it was with, anything you'll want to remember">${esc(t.note || '')}</textarea></label>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="deltx">Delete</button>` : '',
    onOpen: (dlg, close) => {
      on('#signseg button', 'click', (e, b) => {
        $$('#signseg button', dlg).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        $('[name=sign]', dlg).value = b.dataset.sign;
      }, dlg);
      const cur = $('[name=currency]', dlg);
      cur.addEventListener('change', () => { $('#ratewrap', dlg).style.display = cur.value === 'USD' ? '' : 'none'; });
      const del = $('#deltx', dlg);
      if (del) del.addEventListener('click', () => {
        DB.finances.tx = DB.finances.tx.filter((x) => x.id !== t.id);
        close(); saveRender('finances');
      });
    },
    onSubmit: (d) => {
      const amt = Math.abs(num(d.amount) || 0);
      if (!amt) { toast('Enter an amount.', 'bad'); return false; }
      Object.assign(t, {
        amount: amt * (Number(d.sign) < 0 ? -1 : 1),
        currency: d.currency, rate: d.currency === 'USD' ? (num(d.rate) || usdRate()) : null,
        date: d.date || todayISO(), category: d.category.trim() || 'Uncategorised',
        accountId: d.accountId, note: d.note, kind: t.kind || 'normal',
      });
      if (!existing) DB.finances.tx.push(t);
      finLast = { accountId: t.accountId, category: t.category, currency: t.currency, sign: Math.sign(t.amount) };
      if (t.currency === 'USD' && t.rate) DB.settings.usdRate = t.rate;
      finMonth = t.date.slice(0, 7);
      saveRender('finances', 'settings');
    },
  });
}

function accountDialog(existing) {
  const a = existing || { id: uid(), name: '', currency: 'UZS', opening: 0, archived: false };
  openDialog({
    title: existing ? 'Edit account' : 'New account',
    body: `<label class="f"><span>Name</span><input name="name" value="${attr(a.name)}" placeholder="Card, Cash, Savings…"></label>
      <div class="row">
        <label class="f"><span>Currency</span><select name="currency">${currencyOptions(a.currency)}</select></label>
        <label class="f"><span>Opening balance</span><input name="opening" inputmode="decimal" value="${attr(a.opening || 0)}"></label>
      </div>
      <p class="mini">The opening balance is what was in this account before you started recording here. Day-to-day corrections are better done with <b>Set balance</b>, which writes an adjustment you can see in the list.</p>
      ${areaItems().length ? `<label class="f"><span>Area</span><select name="area"><option value="">— none —</option>
        ${areaItems().map((a) => `<option value="${attr(a.id)}"${h.area === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      ${existing ? `<label class="f"><span><input type="checkbox" name="archived"${a.archived ? ' checked' : ''}> Archive (hide from lists, keep the history)</span></label>` : ''}`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delacc">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delacc', dlg);
      if (del) del.addEventListener('click', () => {
        close();
        const n = ensureFinances().tx.filter((t) => t.accountId === a.id || t.toAccountId === a.id).length;
        confirmDialog('Delete account', `“${a.name}” will be removed. ${n} transaction(s) stay in the ledger but lose their account.`, () => {
          DB.finances.accounts = DB.finances.accounts.filter((x) => x.id !== a.id);
          DB.finances.tx.forEach((t) => {
            if (t.accountId === a.id) t.accountId = '';
            if (t.toAccountId === a.id) t.toAccountId = '';
          });
          saveRender('finances');
        });
      });
    },
    onSubmit: (d) => {
      if (!d.name.trim()) return false;
      Object.assign(a, {
        name: d.name.trim(), currency: d.currency, opening: num(d.opening) || 0,
        archived: !!d.archived,
      });
      if (!existing) DB.finances.accounts.push(a);
      saveRender('finances');
    },
  });
}

/** Correct an account to a real-world figure by writing a visible adjustment. */
function setBalanceDialog(acc) {
  const now = accountBalance(acc);
  openDialog({
    title: 'Set balance · ' + acc.name,
    submitLabel: 'Adjust',
    body: `<p class="mini">Recorded balance is <b>${esc(money(now, acc.currency))}</b>. Type what the account actually holds and the difference is written as a dated adjustment — the ledger stays consistent instead of silently changing.</p>
      <div class="row">
        <label class="f"><span>Actual balance (${esc(acc.currency)})</span><input name="target" inputmode="decimal" value="${attr(round(now, 2))}"></label>
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(todayISO())}"></label>
      </div>
      <label class="f"><span>Note</span><input name="note" value="Balance correction"></label>`,
    onSubmit: (d) => {
      const target = num(d.target);
      if (target == null) { toast('Enter the actual balance.', 'bad'); return false; }
      const diff = round(target - now, 2);
      if (!diff) { toast('That already matches — nothing to adjust.'); return; }
      DB.finances.tx.push({
        id: uid(), date: d.date || todayISO(), amount: diff, currency: acc.currency,
        rate: acc.currency === 'USD' ? usdRate() : null, category: 'Balance adjustment',
        accountId: acc.id, note: d.note || 'Balance correction', kind: 'adjust',
      });
      saveRender('finances');
      toast(`Adjusted by ${money(diff, acc.currency)}`, 'ok');
    },
  });
}

function transferDialog() {
  const live = accountsLive();
  if (live.length < 2) { toast('Add a second account first — transfers move money between two of them.', 'bad'); return; }
  openDialog({
    title: 'Transfer between accounts',
    submitLabel: 'Transfer',
    body: `<div class="row">
        <label class="f"><span>From</span><select name="from">${live.map((a) => `<option value="${attr(a.id)}">${esc(a.name)} · ${esc(a.currency)}</option>`).join('')}</select></label>
        <label class="f"><span>To</span><select name="to">${live.map((a, i) => `<option value="${attr(a.id)}"${i === 1 ? ' selected' : ''}>${esc(a.name)} · ${esc(a.currency)}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <label class="f" style="flex:2"><span>Amount</span><input name="amount" inputmode="decimal"></label>
        <label class="f"><span>Currency</span><select name="currency">${currencyOptions('UZS')}</select></label>
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(todayISO())}"></label>
      </div>
      <label class="f" id="ratewrap" style="display:none"><span>Rate — UZS per 1 USD</span><input name="rate" value="${attr(usdRate())}"></label>
      <label class="f"><span>Note</span><input name="note" placeholder="e.g. cash withdrawal"></label>
      <p class="mini">A transfer moves money without counting as income or spending.</p>`,
    onOpen: (dlg) => {
      const cur = $('[name=currency]', dlg);
      cur.addEventListener('change', () => { $('#ratewrap', dlg).style.display = cur.value === 'USD' ? '' : 'none'; });
    },
    onSubmit: (d) => {
      const amt = Math.abs(num(d.amount) || 0);
      if (!amt) { toast('Enter an amount.', 'bad'); return false; }
      if (d.from === d.to) { toast('Pick two different accounts.', 'bad'); return false; }
      DB.finances.tx.push({
        id: uid(), date: d.date || todayISO(), amount: amt, currency: d.currency,
        rate: d.currency === 'USD' ? (num(d.rate) || usdRate()) : null,
        category: 'Transfer', accountId: d.from, toAccountId: d.to,
        note: d.note || '', kind: 'transfer',
      });
      saveRender('finances');
      toast('Transfer recorded', 'ok');
    },
  });
}

/* ---- savings goals + the transfer nudge ---- */

const savingsGoals = () => ensureFinances().goals || [];

/** Saved so far, in UZS: the linked account's balance, or a figure you keep by hand. */
function savedUZS(g) {
  if (g.accountId) {
    const acc = (ensureFinances().accounts || []).find((a) => a.id === g.accountId);
    if (acc) return Math.max(0, accountBalanceUZS(acc));
  }
  return Number(g.saved) || 0;
}
function savingsProgress(g) {
  const target = Number(g.target) || 0;
  const have = savedUZS(g);
  return { have, target, pct: target ? clamp(Math.round((have / target) * 100), 0, 100) : 0, left: Math.max(0, target - have) };
}

function savingsDialog(existing) {
  const g = existing || { id: uid(), name: '', target: '', accountId: '', saved: 0, due: '', note: '' };
  const accs = (ensureFinances().accounts || []).filter((a) => !a.archived);
  openDialog({
    title: existing ? 'Edit savings goal' : 'New savings goal',
    body: `
      <label class="f"><span>What for</span><input name="name" value="${attr(g.name)}" placeholder="Emergency fund"></label>
      <div class="row">
        <label class="f"><span>Target in ${esc(finDisplay)}</span><input name="target" inputmode="decimal" value="${attr(g.target ? round(disp(Number(g.target)), 2) : '')}"></label>
        <label class="f"><span>By when (optional)</span><input name="due" type="date" value="${attr(g.due || '')}"></label>
      </div>
      <label class="f"><span>Track an account</span><select name="accountId">
        <option value="">— keep the figure by hand —</option>
        ${accs.map((a) => `<option value="${attr(a.id)}"${g.accountId === a.id ? ' selected' : ''}>${esc(a.name)} · ${esc(a.currency)}</option>`).join('')}
      </select></label>
      <label class="f" id="savedwrap"><span>Saved so far, in ${esc(finDisplay)}</span>
        <input name="saved" inputmode="decimal" value="${attr(g.saved ? round(disp(Number(g.saved)), 2) : '')}"></label>
      <label class="f"><span>Note</span><input name="note" value="${attr(g.note || '')}"></label>
      <p class="mini">Link the account you actually keep the money in and the bar follows its balance. Otherwise set the figure yourself.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delsav">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const sel = $('[name=accountId]', dlg);
      const sync = () => { $('#savedwrap', dlg).style.display = sel.value ? 'none' : ''; };
      sel.addEventListener('change', sync); sync();
      const del = $('#delsav', dlg);
      if (del) del.addEventListener('click', () => {
        DB.finances.goals = savingsGoals().filter((x) => x.id !== g.id);
        close(); saveRender('finances'); toast('Savings goal deleted');
      });
    },
    onSubmit: (data) => {
      const name = data.name.trim();
      if (!name) { toast('Give the goal a name.', 'bad'); return false; }
      const t = num(data.target);
      const sv = num(data.saved);
      Object.assign(g, {
        name, accountId: data.accountId || '', due: data.due || '', note: data.note.trim(),
        target: t == null ? 0 : (finDisplay === 'USD' ? t * usdRate() : t),
        saved: data.accountId ? 0 : (sv == null ? 0 : (finDisplay === 'USD' ? sv * usdRate() : sv)),
      });
      if (!existing) DB.finances.goals.push(g);
      saveRender('finances');
    },
  });
}

/** Words that mean "I moved this money", not "I spent it". */
const MOVED_WORDS = /\b(saving|savings|jamg|avans|advance|deposit|transfer|withdraw|cash ?out|to card|to cash)\b/i;

/** Expenses that look like money moved rather than money gone. */
function suspectedTransfers(list) {
  const accs = (ensureFinances().accounts || []).filter((a) => !a.archived);
  const names = accs.map((a) => norm(a.name)).filter(Boolean);
  return list.filter((t) => {
    if ((t.kind || 'normal') !== 'normal' || Number(t.amount) >= 0) return false;
    const hay = `${t.category || ''} ${t.note || ''}`;
    if (MOVED_WORDS.test(hay)) return true;
    // an expense categorised as one of your own accounts is a move, not a spend
    return names.some((n) => n && norm(t.category) === n);
  });
}

/** Turn a mis-filed expense into a real transfer, so spending stops being inflated. */
function convertToTransferDialog(t) {
  const accs = (ensureFinances().accounts || []).filter((a) => !a.archived && a.id !== t.accountId);
  if (!accs.length) {
    toast('Add the account the money went to first, then convert this.', 'bad');
    return;
  }
  openDialog({
    title: 'Money moved, not spent',
    submitLabel: 'Make it a transfer',
    body: `<p class="mini" style="margin:0 0 10px">“${esc(t.category || 'Uncategorised')}”${t.note ? ` · ${esc(t.note)}` : ''} —
      ${esc(money(Math.abs(t.amount), t.currency || 'UZS'))} out of ${esc(accountName(t.accountId) || 'no account')} on ${esc(fmtDate(t.date))}.</p>
      <label class="f"><span>Where did it go</span><select name="to">
        ${accs.map((a) => `<option value="${attr(a.id)}">${esc(a.name)} · ${esc(a.currency)}</option>`).join('')}
      </select></label>
      <p class="mini">A transfer keeps the money on the books and out of this month's spending.</p>`,
    onSubmit: (d) => {
      if (!d.to) return false;
      t.kind = 'transfer';
      t.toAccountId = d.to;
      t.amount = Math.abs(Number(t.amount) || 0);
      if (!t.category || MOVED_WORDS.test(t.category)) t.category = t.category || 'Transfer';
      saveRender('finances');
      toast('Filed as a transfer', 'ok');
    },
  });
}

function savingsPanel() {
  const goals = savingsGoals();
  if (!goals.length) {
    return panel('Savings goals', emptyState('No savings goals yet',
      'Name what the money is for — a fund, a laptop, the next semester — and watch it fill.',
      actBtn('Add a goal', 'newsav')), { flush: true });
  }
  return panel('Savings goals', `<div class="list">${goals.map((g) => {
    const p = savingsProgress(g);
    const late = g.due && p.pct < 100 && daysUntil(g.due) < 0;
    return `<div class="list-row" style="display:block">
      <div class="spread">
        <span class="t">${esc(g.name)}${g.accountId ? ` <span class="mut">· ${esc(accountName(g.accountId))}</span>` : ''}
          ${p.pct >= 100 ? '<span class="pill ok">reached</span>' : late ? `<span class="pill bad">${esc(relDays(g.due))}</span>` : ''}</span>
        <span class="mini num">${esc(fmtDisp(p.have))}${p.target ? ' / ' + esc(fmtDisp(p.target)) : ''}</span>
      </div>
      <div class="bar ${p.pct >= 100 ? 'ok' : p.pct >= 50 ? '' : 'warn'}" style="margin:6px 0 4px"><i style="width:${p.pct}%"></i></div>
      <div class="spread">
        <span class="mini">${p.target ? (p.pct >= 100 ? 'done' : `${esc(fmtDisp(p.left))} to go${g.due ? ` · by ${esc(fmtDate(g.due))}` : ''}`) : 'no target set'}</span>
        <button class="btn ghost sm" data-sav="${attr(g.id)}">edit</button>
      </div>
    </div>`;
  }).join('')}</div>`, { flush: true, actions: `<button class="btn sm" data-act="newsav">+ Goal</button>` });
}

function nudgePanel(monthTx) {
  const suspects = suspectedTransfers(monthTx);
  if (!suspects.length) return '';
  const total = Math.abs(sum(suspects.map(inUZS)));
  return panel('Moved, or spent?', `<p class="mini" style="margin:0 0 9px">${suspects.length}
    ${suspects.length === 1 ? 'expense looks' : 'expenses look'} like money moved rather than money gone —
    ${esc(fmtDisp(total))} of this month's spending. Filing them as transfers keeps the balance right and takes them out of the total.</p>
    <div class="list">${suspects.map((t) => `<div class="list-row">
      <div class="grow"><div class="t">${esc(t.category || 'Uncategorised')}</div>
        <div class="m">${esc(fmtDate(t.date, { day: 'numeric', month: 'short' }))}${t.note ? ' · ' + esc(t.note) : ''} · ${esc(accountName(t.accountId) || 'no account')}</div></div>
      <span class="num">−${esc(money(Math.abs(t.amount), t.currency || 'UZS'))}</span>
      <button class="btn sm" data-conv="${attr(t.id)}">It was a transfer</button>
    </div>`).join('')}</div>`, { flush: true });
}

/* ------------------------------------------------------------- the page */

function renderFinances(view) {
  ensureFinances();
  const cur = txOf(finMonth);
  const prevMk = shiftMonth(finMonth, -1);
  const prev = txOf(prevMk);
  const inc = income(cur), out = spent(cur);
  const [y, m] = finMonth.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const isNow = finMonth === monthKey(new Date());
  const dayOfMonth = isNow ? new Date().getDate() : daysInMonth;

  topbar('Finances', {
    actions: `<span class="seg" id="curseg">${CURRENCIES.map((c) => `<button data-cur="${c}"${finDisplay === c ? ' aria-pressed="true"' : ''}>${c}</button>`).join('')}</span>
      <button class="btn" id="transfer">Transfer</button>
      <button class="btn" id="impcsv">Import</button><button class="btn" id="expcsv">Export</button>`,
  });

  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(finMonth, i - 5));
  const cats = {};
  cur.filter((t) => isSpendable(t) && t.amount < 0).forEach((t) => {
    cats[t.category || 'Uncategorised'] = (cats[t.category || 'Uncategorised'] || 0) - inUZS(t);
  });
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const budgets = DB.finances.budgets || {};

  const q = norm(finQuery);
  const listed = [...cur].filter((t) => !q || norm(`${t.note} ${t.category} ${accountName(t.accountId)}`).includes(q))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));

  const accRows = accountsLive().map((a) => {
    const bal = accountBalance(a);
    return `<div class="list-row">
      <div class="grow"><div class="t">${esc(a.name)}</div><div class="m">${esc(a.currency)}${a.opening ? ` · opened at ${esc(money(a.opening, a.currency))}` : ''}</div></div>
      <span class="num ${bal < 0 ? 'delta down' : ''}" style="font-size:14px">${esc(money(bal, a.currency))}</span>
      <button class="btn ghost sm" data-setbal="${attr(a.id)}">set</button>
      <button class="btn ghost sm" data-editacc="${attr(a.id)}">edit</button>
    </div>`;
  }).join('');

  view.innerHTML = `
    <div class="spread">
      <div class="wrap"><button class="btn sm" id="prevm">←</button>
        <span class="b">${esc(monthLabel(finMonth))}</span>
        <button class="btn sm" id="nextm">→</button>
        ${!isNow ? `<button class="btn ghost sm" id="thism">This month</button>` : ''}</div>
      <span class="mini num">${cur.length} transactions · 1 USD = ${esc(Number(usdRate()).toLocaleString())} UZS</span>
    </div>

    <div class="stats">
      ${statBox(fmtDisp(inc), 'income', deltaHTML(round(disp(inc), 0), round(disp(income(prev)), 0), { p: 0, fmt: (v) => money(v, finDisplay) }))}
      ${statBox(fmtDisp(out), 'spent', deltaHTML(round(disp(out), 0), round(disp(spent(prev)), 0), { p: 0, lowerIsBetter: true, fmt: (v) => money(v, finDisplay) }))}
      ${statBox(fmtDisp(inc - out), 'net', `<div class="delta flat">≈ ${esc(fmtDisp(out / Math.max(1, dayOfMonth)))}/day</div>`)}
      ${statBox(fmtDisp(totalBalanceUZS()), 'balance, all accounts')}
    </div>

    <form class="quickadd" id="quickadd">
      <span class="seg" id="qsign">
        <button type="button" data-sign="-1"${finLast.sign < 0 ? ' aria-pressed="true"' : ''}>Expense</button>
        <button type="button" data-sign="1"${finLast.sign > 0 ? ' aria-pressed="true"' : ''}>Income</button></span>
      <input type="hidden" name="sign" value="${finLast.sign > 0 ? 1 : -1}">
      <input name="amount" inputmode="decimal" placeholder="Amount" class="qa-amount" autocomplete="off">
      <select name="currency" class="qa-cur">${currencyOptions(finLast.currency)}</select>
      <input name="rate" inputmode="decimal" class="qa-rate" value="${attr(usdRate())}" title="UZS per 1 USD" style="${finLast.currency === 'USD' ? '' : 'display:none'}">
      <input name="category" placeholder="Category" list="catlist2" class="qa-cat" value="${attr(finLast.category)}" autocomplete="off">
      <select name="accountId" class="qa-acc">${accountOptions(finLast.accountId)}</select>
      <input name="note" placeholder="Note — what it was for" class="qa-note" autocomplete="off">
      <input name="date" type="date" class="qa-date" value="${attr(isNow ? todayISO() : finMonth + '-01')}">
      <button class="btn primary" type="submit">Add</button>
      <datalist id="catlist2">${knownCategories().map((c) => `<option value="${attr(c)}"></option>`).join('')}</datalist>
    </form>

    <div class="grid g-side">
      ${panel('Accounts', accRows ? `<div class="list">${accRows}</div>` : emptyState('No accounts yet',
        'Add Card, Cash, Savings — each keeps its own balance and currency, and transfers between them are not counted as spending.'),
        { flush: true, actions: `<button class="btn sm" id="addacc">+ Account</button>` })}
      ${panel('Six months in / out', `<div class="chart-wrap"><canvas id="finBars"></canvas></div>`)}
    </div>

    <div class="grid g-side">
      ${panel(`Transactions`, `
        <div class="body" style="padding:10px 14px;border-bottom:1px solid var(--line)">
          <input id="finsearch" placeholder="Search notes, categories, accounts" value="${attr(finQuery)}">
        </div>
        ${listed.length ? `<div class="list">${listed.map((t) => {
          const native = money(t.amount, t.currency || 'UZS');
          const isTransfer = t.kind === 'transfer';
          const converted = (t.currency || 'UZS') !== finDisplay ? ` <span class="mut">(${esc(money(txIn(t, finDisplay), finDisplay))})</span>` : '';
          return `<div class="list-row click" data-tx="${attr(t.id)}" style="align-items:flex-start">
            <span class="m num" style="width:52px;padding-top:2px">${esc(fmtDate(t.date, { day: '2-digit', month: 'short' }))}</span>
            <div class="grow">
              <div class="t">${esc(t.category || 'Uncategorised')}
                ${isTransfer ? `<span class="pill">transfer → ${esc(accountName(t.toAccountId))}</span>` : ''}
                ${t.kind === 'adjust' ? '<span class="pill warn">adjustment</span>' : ''}</div>
              ${t.note ? `<div class="m" style="white-space:pre-wrap">${esc(t.note)}</div>` : ''}
              <div class="m">${esc(accountName(t.accountId) || 'no account')}</div>
            </div>
            <div style="text-align:right">
              <div class="num ${t.amount > 0 && !isTransfer ? 'delta up' : ''}">${isTransfer ? '' : (t.amount > 0 ? '+' : '−')}${esc(money(Math.abs(t.amount), t.currency || 'UZS'))}</div>
              <div class="mini">${converted}</div>
            </div>
            <button class="btn ghost sm" data-repeat="${attr(t.id)}" title="Repeat this today">↻</button>
          </div>`;
        }).join('')}</div>`
          : emptyState(q ? 'Nothing matches' : 'No transactions this month',
            q ? 'Try a shorter search, or clear the box.' : 'Use the quick-add row above — amount, category, note, Enter.')}`,
        { flush: true, sub: q ? `${listed.length} of ${cur.length}` : '' })}

      <div style="display:flex;flex-direction:column;gap:14px">
        ${panel('Where it went', catRows.length ? `<div class="chart-wrap"><canvas id="finDough"></canvas></div>`
          : emptyState('Nothing spent yet', 'Add an expense and the split appears here.'))}
        ${panel('Budgets', catRows.length || Object.keys(budgets).length ? `<div class="list">${
          [...new Set([...Object.keys(budgets), ...catRows.map((c) => c[0])])].map((cat) => {
            const limit = Number(budgets[cat]) || 0;
            const usedC = cats[cat] || 0;
            const share = limit ? usedC / limit : 0;
            const expected = limit * (dayOfMonth / daysInMonth);
            const verdict = !limit ? 'no budget set' : usedC > limit ? `over by ${fmtDisp(usedC - limit)}`
              : usedC > expected ? 'ahead of pace' : 'on pace';
            return `<div class="list-row" style="display:block">
              <div class="spread"><span class="t">${esc(cat)}</span>
                <span class="mini num">${esc(fmtDisp(usedC))}${limit ? ' / ' + esc(fmtDisp(limit)) : ''}</span></div>
              <div class="bar ${!limit ? '' : usedC > limit ? 'bad' : usedC > expected ? 'warn' : 'ok'}" style="margin:6px 0 4px"><i style="width:${clamp(Math.round(share * 100), 0, 100)}%"></i></div>
              <div class="spread"><span class="mini">${esc(verdict)}</span>
                <button class="btn ghost sm" data-budget="${attr(cat)}">set limit</button></div>
            </div>`;
          }).join('')}</div>` : emptyState('No categories yet', 'Spend something first, then set a monthly limit per category.'), { flush: true })}
        ${savingsPanel()}
      </div>
    </div>
    ${nudgePanel(cur)}`;

  /* --- wiring --- */
  on('#curseg button', 'click', (e, b) => { finDisplay = b.dataset.cur; render(); }, document);
  $('#prevm').addEventListener('click', () => { finMonth = shiftMonth(finMonth, -1); render(); });
  $('#nextm').addEventListener('click', () => { finMonth = shiftMonth(finMonth, 1); render(); });
  const tm = $('#thism');
  if (tm) tm.addEventListener('click', () => { finMonth = monthKey(new Date()); render(); });
  $('#addacc').addEventListener('click', () => accountDialog(null));
  $('#transfer').addEventListener('click', transferDialog);
  on('[data-act=newsav]', 'click', () => savingsDialog(null), view);
  on('[data-sav]', 'click', (e, el) => {
    const g = savingsGoals().find((x) => x.id === el.dataset.sav);
    if (g) savingsDialog(g);
  }, view);
  on('[data-conv]', 'click', (e, el) => {
    const t = ensureFinances().tx.find((x) => x.id === el.dataset.conv);
    if (t) convertToTransferDialog(t);
  }, view);

  const qa = $('#quickadd');
  const qcur = $('[name=currency]', qa);
  qcur.addEventListener('change', () => { $('.qa-rate', qa).style.display = qcur.value === 'USD' ? '' : 'none'; });
  on('#qsign button', 'click', (e, b) => {
    $$('#qsign button', qa).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('[name=sign]', qa).value = b.dataset.sign;
  }, qa);
  qa.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = {};
    $$('[name]', qa).forEach((f) => { d[f.name] = f.value; });
    const amt = Math.abs(num(d.amount) || 0);
    if (!amt) { toast('Enter an amount first.', 'bad'); $('.qa-amount', qa).focus(); return; }
    const t = {
      id: uid(), date: d.date || todayISO(), amount: amt * (Number(d.sign) < 0 ? -1 : 1),
      currency: d.currency, rate: d.currency === 'USD' ? (num(d.rate) || usdRate()) : null,
      category: d.category.trim() || 'Uncategorised', accountId: d.accountId,
      note: d.note.trim(), kind: 'normal',
    };
    DB.finances.tx.push(t);
    finLast = { accountId: t.accountId, category: t.category, currency: t.currency, sign: Math.sign(t.amount) };
    if (t.currency === 'USD' && t.rate) DB.settings.usdRate = t.rate;
    save('finances', 'settings');
    toast(`${t.amount > 0 ? 'Income' : 'Expense'} ${money(Math.abs(t.amount), t.currency)} saved`, 'ok');
    render();
    const again = $('.qa-amount');
    if (again) again.focus();
  });

  const search = $('#finsearch');
  search.addEventListener('input', () => {
    finQuery = search.value;
    const pos = search.selectionStart;
    render();
    const s2 = $('#finsearch');
    if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); }
  });

  on('[data-tx]', 'click', (e, el) => {
    if (e.target.closest('[data-repeat]')) return;
    txDialog(ensureFinances().tx.find((t) => t.id === el.dataset.tx));
  }, view);
  on('[data-repeat]', 'click', (e, el) => {
    e.stopPropagation();
    const src = ensureFinances().tx.find((t) => t.id === el.dataset.repeat);
    if (!src) return;
    const copy = { ...src, id: uid(), date: todayISO() };
    DB.finances.tx.push(copy);
    finMonth = copy.date.slice(0, 7);
    saveRender('finances');
    toast(`Repeated ${money(Math.abs(copy.amount), copy.currency || 'UZS')} today`, 'ok');
  }, view);
  on('[data-setbal]', 'click', (e, el) => setBalanceDialog(accountById(el.dataset.setbal)), view);
  on('[data-editacc]', 'click', (e, el) => accountDialog(accountById(el.dataset.editacc)), view);
  on('[data-budget]', 'click', (e, el) => {
    const cat = el.dataset.budget;
    openDialog({
      title: 'Monthly budget · ' + cat,
      body: `<label class="f"><span>Limit in ${esc(finDisplay)}</span><input name="limit" inputmode="decimal" value="${attr(budgets[cat] ? round(disp(budgets[cat]), 2) : '')}"></label>
        <p class="mini">Stored in UZS so the limit does not move when you switch the display currency.</p>`,
      onSubmit: (d) => {
        const v = num(d.limit);
        if (!v) delete DB.finances.budgets[cat];
        else DB.finances.budgets[cat] = finDisplay === 'USD' ? v * usdRate() : v;
        saveRender('finances');
      },
    });
  }, view);

  $('#expcsv').addEventListener('click', () => {
    const rows = [['date', 'amount', 'currency', 'rate', 'category', 'account', 'note', 'kind', 'type'],
      ...ensureFinances().tx.map((t) => [t.date, t.amount, t.currency || 'UZS', t.rate || '', t.category,
        accountName(t.accountId), t.note, t.kind || 'normal', t.amount > 0 ? 'income' : 'expense'])];
    download('finances.csv', rows.map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  });
  $('#impcsv').addEventListener('click', importFinancesCSV);

  drawChart('finBars', {
    type: 'bar',
    data: {
      labels: months.map(monthLabel),
      datasets: [
        { label: 'in', data: months.map((mk) => disp(income(txOf(mk)))), backgroundColor: cssVar('--ok'), borderRadius: 4 },
        { label: 'out', data: months.map((mk) => disp(spent(txOf(mk)))), backgroundColor: cssVar('--bad'), borderRadius: 4 },
      ],
    },
  });
  if (catRows.length) drawChart('finDough', {
    type: 'doughnut',
    data: { labels: catRows.map((c) => c[0]), datasets: [{ data: catRows.map((c) => disp(c[1])), backgroundColor: PALETTE, borderWidth: 0 }] },
    options: { cutout: '62%', scales: { x: { display: false }, y: { display: false } }, plugins: { legend: { position: 'right' } } },
  });
}
PAGES['shared/finances'] = renderFinances;

function importFinancesCSV() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.csv';
  input.onchange = () => {
    const f = input.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const { headers, rows } = parseCSV(reader.result);
      const find = (needles) => pickHeader(headers, needles);
      const hDate = find(['date', 'time']), hAmt = find(['amount', 'sum', 'value']),
        hCat = find(['category', 'cat']), hNote = find(['note', 'description', 'memo']),
        hAcc = find(['account', 'wallet', 'card']), hType = find(['type', 'kind']),
        hCur = find(['currency', 'cur']), hRate = find(['rate']);
      if (!hDate || !hAmt) { toast('Need at least date and amount columns.', 'bad'); return; }
      const dayFirst = columnIsDayFirst(rows, hDate);
      const byName = new Map(accountsAll().map((a) => [norm(a.name), a]));
      let added = 0;
      rows.forEach((r) => {
        const d = parseDate(r[hDate], dayFirst);
        let amt = num(r[hAmt]);
        if (!d || amt == null) return;
        const type = norm(hType ? r[hType] : '');
        if (type.includes('expense') || type.includes('debit')) amt = -Math.abs(amt);
        else if (type.includes('income') || type.includes('credit')) amt = Math.abs(amt);
        let accountId = '';
        const accName = hAcc ? String(r[hAcc] || '').trim() : '';
        if (accName) {
          let acc = byName.get(norm(accName));
          if (!acc) {
            acc = { id: uid(), name: accName, currency: 'UZS', opening: 0, archived: false };
            DB.finances.accounts.push(acc);
            byName.set(norm(accName), acc);
          }
          accountId = acc.id;
        }
        const currency = hCur && /usd|\$/i.test(String(r[hCur])) ? 'USD' : 'UZS';
        DB.finances.tx.push({
          id: uid(), date: toISO(d), amount: amt, currency,
          rate: currency === 'USD' ? (num(hRate ? r[hRate] : null) || usdRate()) : null,
          category: (hCat ? r[hCat] : '') || 'Uncategorised', accountId,
          note: hNote ? r[hNote] : '', kind: 'normal',
        });
        added++;
      });
      saveRender('finances');
      toast(`${added} transaction(s) imported`, 'ok');
    };
    reader.readAsText(f);
  };
  input.click();
}

/* =============================================================== calendar */

let calView = 'week';
let calAnchor = new Date();
let googleState = { configured: false, connected: false, email: null };
let googleCals = [];
let googleEvents = [];
let googleRangeKey = '';
let googleBusy = false;

const SOURCES = {
  timetable: { label: 'Timetable', color: '#8b7cf6' },
  exams: { label: 'Exams', color: '#ef6b6b' },
  deadlines: { label: 'Deadlines', color: '#f0b344' },
  oneonones: { label: '1-1s logged', color: '#c42a4a' },
  projects: { label: 'Project dates', color: '#5b8def' },
  meetings: { label: 'Meetings', color: '#8b7cf6' },
};
const hidden = () => new Set(DB.settings.hiddenSources || []);
function toggleSource(key) {
  const set = hidden();
  if (set.has(key)) set.delete(key); else set.add(key);
  DB.settings.hiddenSources = [...set];
  save('settings');
}

const atTime = (date, hhmm) => { const d = startOfDay(date); const m = toMin(hhmm) || 0; d.setMinutes(m); return d; };
function rangeFor(view, anchor) {
  if (view === 'day') return { from: startOfDay(anchor), to: addDays(startOfDay(anchor), 1) };
  if (view === 'week') {
    const start = addDays(startOfDay(anchor), -((anchor.getDay() + 6) % 7));
    return { from: start, to: addDays(start, 7) };
  }
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const gridStart = addDays(first, -((first.getDay() + 6) % 7));
  return { from: gridStart, to: addDays(gridStart, 42) };
}

/** All desk-side events inside [from,to). */
function deskEvents(from, to) {
  const out = [];
  const h = hidden();
  const sem = semesterWindow();

  if (!h.has('timetable')) {
    (DB.uni.slots || []).forEach((s) => {
      for (let d = new Date(from); d < to; d = addDays(d, 1)) {
        if (((d.getDay() + 6) % 7) !== Number(s.day)) continue;
        // Clamp each end on its own, so half a semester still bounds the classes.
        if (sem.start && startOfDay(d) < startOfDay(sem.start)) continue;
        if (sem.end && startOfDay(d) > startOfDay(sem.end)) continue;
        out.push({
          id: 'tt-' + s.id + '-' + toISO(d), title: courseName(s.courseId) || 'Class',
          start: atTime(d, s.start), end: atTime(d, s.end), allDay: false,
          source: 'timetable', color: SOURCES.timetable.color,
          meta: `${titleCase(s.type)}${s.room ? ' · ' + s.room : ''}`, link: 'uni/timetable',
        });
      }
    });
  }
  if (!h.has('exams')) {
    allExams().forEach((e) => {
      const d = fromISO(e.date);
      if (!d || d < from || d >= to) return;
      out.push({
        id: 'ex-' + e.id, title: e.course + ' exam',
        start: e.time ? atTime(d, e.time) : startOfDay(d), end: e.time ? new Date(atTime(d, e.time).getTime() + 2 * 3600e3) : startOfDay(d),
        allDay: !e.time, source: 'exams', color: SOURCES.exams.color, meta: e.room || '', link: `uni/courses/${e.courseId}`,
      });
    });
  }
  if (!h.has('deadlines')) {
    FACE_IDS.forEach((face) => deadlineRows(face).forEach((row) => {
      const d = fromISO(row.due);
      if (!d || d < from || d >= to) return;
      out.push({
        id: 'dl-' + face + row.id + row.label, title: row.label, start: startOfDay(d), end: startOfDay(d),
        allDay: true, source: 'deadlines', color: SOURCES.deadlines.color, meta: faceName(face),
        link: `${face}/tasks`,
      });
    }));
  }
  if (!h.has('projects')) {
    projectDates().forEach((ev) => {
      const d = fromISO(ev.date);
      if (!d || d < from || d >= to) return;
      out.push({
        id: 'pj-' + ev.projectId + ev.kind + ev.date, title: ev.label,
        start: startOfDay(d), end: startOfDay(d), allDay: true,
        source: 'projects', color: SOURCES.projects.color,
        meta: ev.kind, link: `work/projects/${ev.projectId}`,
      });
    });
  }
  if (!h.has('meetings')) {
    DB.meetings.forEach((m) => {
      const d = fromISO(m.date);
      if (!d || d < from || d >= to) return;
      const timed = !!m.time;
      out.push({
        id: 'mt-' + m.id, title: m.title || meetingKindLabel(m.kind),
        start: timed ? atTime(d, m.time) : startOfDay(d),
        end: timed ? new Date(atTime(d, m.time).getTime() + 3600e3) : startOfDay(d),
        allDay: !timed, source: 'meetings', color: SOURCES.meetings.color,
        meta: meetingKindLabel(m.kind), link: `work/meetings/${m.id}`,
      });
    });
  }
  if (!h.has('oneonones')) {
    DB.teachers.forEach((t) => {
      const dates = [...new Set((t.entries || []).map((e) => e.date).filter(Boolean))];
      dates.forEach((iso) => {
        const d = fromISO(iso);
        if (!d || d < from || d >= to) return;
        out.push({
          id: '1v1-' + t.id + iso, title: `1-1 · ${t.name}`, start: startOfDay(d), end: startOfDay(d),
          allDay: true, source: 'oneonones', color: SOURCES.oneonones.color, meta: '', link: `work/teachers/${t.id}`,
        });
      });
    });
  }
  return out;
}

function gEventsToItems() {
  const h = hidden();
  return googleEvents.filter((e) => !h.has('g:' + e.calendarId)).map((e) => {
    const cal = googleCals.find((c) => c.id === e.calendarId) || {};
    const allDay = !!(e.start && e.start.date);
    const start = allDay ? fromISO(e.start.date) : new Date(e.start.dateTime);
    const end = allDay ? fromISO(e.end.date) : new Date(e.end.dateTime);
    return {
      id: 'g-' + e.id, gid: e.id, calendarId: e.calendarId, title: e.summary || '(no title)',
      start, end, allDay, source: 'g:' + e.calendarId, color: cal.backgroundColor || '#5b8def',
      meta: e.location || '', writable: ['owner', 'writer'].includes(cal.accessRole), raw: e,
    };
  });
}

async function loadGoogle(from, to, force) {
  if (!REMOTE) return;
  try {
    if (!googleState.connected) {
      googleState = await api('/google/status');
      if (!googleState.connected) return;
    }
    if (!googleCals.length) {
      const list = await api('/google/calendars');
      googleCals = (list.items || []).map((c) => ({ id: c.id, summary: c.summary, backgroundColor: c.backgroundColor, accessRole: c.accessRole, primary: c.primary }));
    }
    const key = `${toISO(from)}|${toISO(to)}|${googleCals.length}`;
    if (key === googleRangeKey && !force) return;
    googleBusy = true;
    const all = await Promise.all(googleCals.map(async (c) => {
      try {
        const res = await api(`/google/events?cal=${encodeURIComponent(c.id)}&timeMin=${from.toISOString()}&timeMax=${to.toISOString()}`);
        return (res.items || []).map((e) => ({ ...e, calendarId: c.id }));
      } catch { return []; }
    }));
    googleEvents = all.flat();
    googleRangeKey = key;
  } catch (err) {
    if (err.status !== 401) console.warn('google', err);
  } finally { googleBusy = false; }
}

/** Column-pack overlapping timed events. */
function packLanes(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const placed = [];
  let cluster = [];
  const flush = () => {
    if (!cluster.length) return;
    const lanes = [];
    cluster.forEach((ev) => {
      let lane = lanes.findIndex((end) => end <= ev.start);
      if (lane === -1) { lanes.push(ev.end); lane = lanes.length - 1; } else lanes[lane] = ev.end;
      ev._lane = lane;
    });
    cluster.forEach((ev) => { ev._lanes = lanes.length; placed.push(ev); });
    cluster = [];
  };
  let clusterEnd = null;
  sorted.forEach((ev) => {
    if (clusterEnd && ev.start >= clusterEnd) { flush(); clusterEnd = null; }
    cluster.push(ev);
    clusterEnd = clusterEnd ? new Date(Math.max(clusterEnd, ev.end)) : new Date(ev.end);
  });
  flush();
  return placed;
}

/* ---- calendar page ---- */
const HOUR_PX = 46;

function renderCalendar(view) {
  const { from, to } = rangeFor(calView, calAnchor);
  const label = calView === 'month'
    ? `${MONTHS[calAnchor.getMonth()]} ${calAnchor.getFullYear()}`
    : calView === 'day' ? calAnchor.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
      : `${fmtDate(toISO(from), { day: 'numeric', month: 'short' })} – ${fmtDate(toISO(addDays(to, -1)), { day: 'numeric', month: 'short', year: 'numeric' })}`;

  topbar('Calendar', {
    crumb: label,
    actions: `<span class="seg" id="calviewseg">${['day', 'week', 'month'].map((v) => `<button data-cv="${v}"${calView === v ? ' aria-pressed="true"' : ''}>${titleCase(v)}</button>`).join('')}</span>
      <button class="btn sm" id="calprev">←</button><button class="btn sm" id="caltoday">Today</button><button class="btn sm" id="calnext">→</button>`,
  });

  const cal = DB.settings.calcom ? (/^https?:/.test(DB.settings.calcom) ? DB.settings.calcom : `https://cal.com/${DB.settings.calcom.replace(/^\/+/, '')}`) : '';

  view.innerHTML = `
    <div class="legend" id="callegend"></div>
    <div id="calgrid"><div class="mini">Building the grid…</div></div>
    ${cal ? `<details class="panel"><summary style="padding:12px 14px;cursor:pointer">Booking link · ${esc(cal)}</summary>
      <div class="body"><div class="wrap" style="margin-bottom:10px">
        <button class="btn sm" id="copycal">Copy link</button>
        <a class="btn sm" href="${attr(cal)}" target="_blank" rel="noopener">Open ↗</a></div>
        <iframe class="bookframe" src="${attr(cal + (cal.includes('?') ? '&' : '?') + 'theme=dark')}" loading="lazy" referrerpolicy="no-referrer"></iframe>
      </div></details>` : ''}`;

  on('#calviewseg button', 'click', (e, b) => { calView = b.dataset.cv; render(); }, document);
  $('#calprev').addEventListener('click', () => { calAnchor = shiftAnchor(-1); render(); });
  $('#calnext').addEventListener('click', () => { calAnchor = shiftAnchor(1); render(); });
  $('#caltoday').addEventListener('click', () => { calAnchor = new Date(); render(); });
  const cc = $('#copycal');
  if (cc) cc.addEventListener('click', () => { navigator.clipboard.writeText(cal).then(() => toast('Booking link copied', 'ok'), () => toast('Copy failed', 'bad')); });

  drawLegend();
  drawCalGrid(from, to);
  loadGoogle(from, to).then(() => {
    if (route().page !== 'calendar') return;
    drawLegend();
    drawCalGrid(from, to);
  });
}
PAGES['shared/calendar'] = renderCalendar;

function shiftAnchor(dir) {
  if (calView === 'day') return addDays(calAnchor, dir);
  if (calView === 'week') return addDays(calAnchor, 7 * dir);
  return new Date(calAnchor.getFullYear(), calAnchor.getMonth() + dir, 1);
}

function drawLegend() {
  const host = $('#callegend');
  if (!host) return;
  const h = hidden();
  const chips = [
    ...Object.entries(SOURCES).map(([key, s]) => ({ key, label: s.label, color: s.color })),
    ...googleCals.map((c) => ({ key: 'g:' + c.id, label: c.summary, color: c.backgroundColor || '#5b8def' })),
  ];
  host.innerHTML = chips.map((c) => `<button data-src="${attr(c.key)}" aria-pressed="${!h.has(c.key)}">
      <span class="sw" style="background:${attr(c.color)}"></span>${esc(c.label)}</button>`).join('')
    + (googleState.connected ? `<span class="pill ok" title="${attr(googleState.email || '')}">Google connected</span>`
      : REMOTE ? `<a class="pill" href="${href('shared/settings')}">Connect Google →</a>` : '');
  on('[data-src]', 'click', (e, b) => {
    toggleSource(b.dataset.src);
    const { from, to } = rangeFor(calView, calAnchor);
    drawLegend(); drawCalGrid(from, to);
  }, host);
}

function eventChip(ev, style, cls = '') {
  return `<div class="ev ${cls}" data-ev="${attr(ev.id)}" style="${style};background:${attr(ev.color)}"
    title="${attr(ev.title + (ev.meta ? ' · ' + ev.meta : ''))}">${ev.allDay ? '' : `<b class="num">${esc(fmtTime(ev.start))}</b> `}${esc(ev.title)}</div>`;
}
const fmtTime = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function drawCalGrid(from, to) {
  const host = $('#calgrid');
  if (!host) return;
  const items = [...deskEvents(from, to), ...gEventsToItems().filter((e) => e.end >= from && e.start < to)];
  window.__calItems = items;

  if (calView === 'month') { host.innerHTML = monthGrid(from, items); wireCal(host, items); return; }

  const days = calView === 'day' ? [new Date(from)] : Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const cols = `56px repeat(${days.length}, minmax(0,1fr))`;
  const allDayItems = items.filter((e) => e.allDay);
  const timed = items.filter((e) => !e.allDay);

  const dayCol = (d, i) => {
    const dayStart = startOfDay(d);
    const dayEnd = addDays(dayStart, 1);
    const list = packLanes(timed.filter((e) => e.start < dayEnd && e.end > dayStart));
    const isToday = daysBetween(new Date(), d) === 0;
    return `<div class="daycol${isToday ? ' today' : ''}" data-day="${toISO(d)}">
      ${Array.from({ length: 24 }, (_, h) => `<div class="hr" data-hour="${h}"></div>`).join('')}
      ${list.map((ev) => {
        const s = Math.max(ev.start, dayStart), e = Math.min(ev.end, dayEnd);
        const top = ((s - dayStart) / 3600000) * HOUR_PX;
        const height = Math.max(18, ((e - s) / 3600000) * HOUR_PX - 2);
        const w = 100 / (ev._lanes || 1);
        return eventChip(ev, `top:${top}px;height:${height}px;left:calc(${ev._lane * w}% + 2px);width:calc(${w}% - 5px)`);
      }).join('')}
      ${isToday ? `<div class="nowline" style="top:${((new Date() - startOfDay(new Date())) / 3600000) * HOUR_PX}px"></div>` : ''}
    </div>`;
  };

  host.innerHTML = `<div class="cal">
    <div class="cal-head" style="grid-template-columns:${cols}"><div class="d" style="border-left:0"></div>
      ${days.map((d) => `<div class="d${daysBetween(new Date(), d) === 0 ? ' today' : ''}">
        <div>${DOW[d.getDay()]}</div><div class="dn">${d.getDate()}</div></div>`).join('')}</div>
    <div class="allday" style="grid-template-columns:${cols}"><div class="cell mini" style="border-left:0;padding-left:6px">all day</div>
      ${days.map((d) => `<div class="cell" data-day="${toISO(d)}">${allDayItems.filter((e) => daysBetween(e.start, d) === 0)
        .map((ev) => eventChip(ev, '', 'allday-chip')).join('')}</div>`).join('')}</div>
    <div class="gridwrap" id="gridwrap"><div class="grid-body" style="grid-template-columns:${cols}">
      <div class="gutter">${Array.from({ length: 24 }, (_, h) => `<div class="h">${String(h).padStart(2, '0')}:00</div>`).join('')}</div>
      ${days.map(dayCol).join('')}
    </div></div>
  </div>`;

  const wrap = $('#gridwrap');
  if (wrap) {
    const nowTop = ((new Date() - startOfDay(new Date())) / 3600000) * HOUR_PX;
    wrap.scrollTop = Math.max(0, nowTop - wrap.clientHeight / 2);
  }
  wireCal(host, items);
}

function monthGrid(gridStart, items) {
  const month = calAnchor.getMonth();
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  return `<div class="cal">
    <div class="cal-head" style="grid-template-columns:repeat(7,minmax(0,1fr))">
      ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="d">${d}</div>`).join('')}</div>
    <div class="month">${cells.map((d) => {
      const day = items.filter((e) => daysBetween(e.start, d) === 0 || (e.start <= d && e.end > d && e.allDay))
        .sort((a, b) => a.allDay - b.allDay || a.start - b.start);
      const show = day.slice(0, 3);
      return `<div class="mcell${d.getMonth() !== month ? ' out' : ''}${daysBetween(new Date(), d) === 0 ? ' today' : ''}" data-day="${toISO(d)}">
        <div class="mn">${d.getDate()}</div>
        ${show.map((ev) => `<div class="mchip" data-ev="${attr(ev.id)}" style="background:${attr(ev.color)}">${esc(ev.title)}</div>`).join('')}
        ${day.length > 3 ? `<div class="mini" data-more="${toISO(d)}">+${day.length - 3} more</div>` : ''}
      </div>`;
    }).join('')}</div></div>`;
}

function wireCal(host, items) {
  on('[data-more]', 'click', (e, el) => {
    e.stopPropagation();
    calAnchor = fromISO(el.dataset.more); calView = 'day'; render();
  }, host);
  on('[data-ev]', 'click', (e, el) => {
    e.stopPropagation();
    const ev = items.find((x) => x.id === el.dataset.ev);
    if (!ev) return;
    if (ev.gid) googleEventDialog(ev);
    else if (ev.link) go(ev.link);
  }, host);
  host.addEventListener('click', (e) => {
    if (e.target.closest('[data-ev]') || e.target.closest('[data-more]')) return;
    const cell = e.target.closest('[data-day]');
    if (!cell) return;
    const hourEl = e.target.closest('[data-hour]');
    const iso = cell.dataset.day;
    let hour = 9;
    if (hourEl) hour = Number(hourEl.dataset.hour);
    else if (calView !== 'month') {
      const rect = cell.getBoundingClientRect();
      hour = clamp(Math.floor((e.clientY - rect.top) / HOUR_PX), 0, 23);
    }
    newEventDialog(iso, hour);
  });
}

/* ---- calendar dialogs ---- */
const writableCals = () => googleCals.filter((c) => ['owner', 'writer'].includes(c.accessRole));

function eventPayload(d) {
  const start = d.allday ? { date: d.date } : { dateTime: new Date(`${d.date}T${d.start || '09:00'}:00`).toISOString() };
  const end = d.allday ? { date: toISO(addDays(fromISO(d.date), 1)) } : { dateTime: new Date(`${d.date}T${d.end || '10:00'}:00`).toISOString() };
  return { summary: d.title, location: d.location || '', description: d.notes || '', start, end };
}

function newEventDialog(iso, hour) {
  const dests = [...writableCals().map((c) => ({ v: 'g:' + c.id, l: c.summary })), { v: 'desk', l: 'Desk · task deadline' }];
  openDialog({
    title: 'New event',
    submitLabel: 'Create',
    body: `<label class="f"><span>Title</span><input name="title" placeholder="What is it"></label>
      <div class="row">
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(iso)}"></label>
        <label class="f"><span>All day</span><span style="display:block;padding-top:8px"><input type="checkbox" name="allday"> whole day</span></label>
      </div>
      <div class="row" id="times">
        <label class="f"><span>Start</span><input name="start" type="time" value="${attr(fromMin(hour * 60))}"></label>
        <label class="f"><span>End</span><input name="end" type="time" value="${attr(fromMin((hour + 1) * 60))}"></label>
      </div>
      <label class="f"><span>Destination</span><select name="dest">${dests.map((d) => `<option value="${attr(d.v)}">${esc(d.l)}</option>`).join('')}</select></label>
      ${!googleState.connected ? `<p class="mini">Google is not connected — only the desk destination is available. Connect it in Settings.</p>` : ''}
      <label class="f"><span>Location</span><input name="location"></label>
      <label class="f"><span>Notes</span><textarea name="notes" rows="3"></textarea></label>`,
    onOpen: (dlg) => {
      const cb = $('[name=allday]', dlg);
      cb.addEventListener('change', () => { $('#times', dlg).style.display = cb.checked ? 'none' : ''; });
    },
    onSubmit: async (d) => {
      if (!d.title.trim()) { toast('Give it a title.', 'bad'); return false; }
      if (d.dest === 'desk') {
        DB.tasks.push({ id: uid(), face: currentFace(), title: d.title.trim(), due: d.date, link: '', notes: d.notes, course: '', status: 'todo', progress: 0, steps: [] });
        saveRender('tasks');
        toast('Added as a task deadline', 'ok');
        return;
      }
      const calId = d.dest.slice(2);
      try {
        await api(`/google/events?cal=${encodeURIComponent(calId)}`, { method: 'POST', body: JSON.stringify(eventPayload(d)) });
        googleRangeKey = '';
        toast('Added to Google Calendar', 'ok');
        const { from, to } = rangeFor(calView, calAnchor);
        await loadGoogle(from, to, true);
        render();
      } catch (err) { toast('Google refused it: ' + err.message, 'bad'); }
    },
  });
}

function googleEventDialog(ev) {
  const e = ev.raw || {};
  const iso = ev.allDay ? toISO(ev.start) : toISO(ev.start);
  if (!ev.writable) {
    openDialog({
      title: ev.title,
      body: `<p class="mini">${esc(fmtDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }))}${ev.allDay ? ' · all day' : ` · ${fmtTime(ev.start)}–${fmtTime(ev.end)}`}</p>
        ${ev.meta ? `<p>${esc(ev.meta)}</p>` : ''}${e.description ? `<p class="mut" style="white-space:pre-wrap">${esc(e.description)}</p>` : ''}
        <p class="mini">This calendar is read-only for your account, so it cannot be edited here.</p>`,
    });
    return;
  }
  openDialog({
    title: 'Edit event',
    body: `<label class="f"><span>Title</span><input name="title" value="${attr(ev.title)}"></label>
      <div class="row">
        <label class="f"><span>Date</span><input name="date" type="date" value="${attr(iso)}"></label>
        <label class="f"><span>All day</span><span style="display:block;padding-top:8px"><input type="checkbox" name="allday"${ev.allDay ? ' checked' : ''}> whole day</span></label>
      </div>
      <div class="row" id="times" ${ev.allDay ? 'style="display:none"' : ''}>
        <label class="f"><span>Start</span><input name="start" type="time" value="${attr(fmtTime(ev.start))}"></label>
        <label class="f"><span>End</span><input name="end" type="time" value="${attr(fmtTime(ev.end))}"></label>
      </div>
      <label class="f"><span>Location</span><input name="location" value="${attr(ev.meta || '')}"></label>
      <label class="f"><span>Notes</span><textarea name="notes" rows="3">${esc(e.description || '')}</textarea></label>`,
    extraFooter: `<button type="button" class="btn danger left" id="delev">Delete</button>`,
    onOpen: (dlg, close) => {
      const cb = $('[name=allday]', dlg);
      cb.addEventListener('change', () => { $('#times', dlg).style.display = cb.checked ? 'none' : ''; });
      $('#delev', dlg).addEventListener('click', async () => {
        close();
        try {
          await api(`/google/events/${encodeURIComponent(ev.gid)}?cal=${encodeURIComponent(ev.calendarId)}`, { method: 'DELETE' });
          toast('Deleted from Google', 'ok');
          const { from, to } = rangeFor(calView, calAnchor);
          await loadGoogle(from, to, true);
          render();
        } catch (err) { toast('Could not delete: ' + err.message, 'bad'); }
      });
    },
    onSubmit: async (d) => {
      try {
        await api(`/google/events/${encodeURIComponent(ev.gid)}?cal=${encodeURIComponent(ev.calendarId)}`, { method: 'PATCH', body: JSON.stringify(eventPayload(d)) });
        toast('Saved to Google', 'ok');
        const { from, to } = rangeFor(calView, calAnchor);
        await loadGoogle(from, to, true);
        render();
      } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
    },
  });
}

/* =============================================================== settings */

function renderSettings(view) {
  topbar('Settings');
  const s = DB.settings;
  const noteCount = DB.notes.length;
  const bytes = COLLECTIONS.reduce((n, c) => n + (localStorage.getItem(LS + c) || '').length, 0);

  view.innerHTML = `
    <div class="grid g2">
      ${panel('You', `
        <div class="row">
          <label class="f"><span>Name (used in greetings)</span><input id="s_name" value="${attr(s.name)}"></label>
          <label class="f"><span>Role (signs the department report)</span><input id="s_role" value="${attr(s.role || '')}" placeholder="Head of Department"></label>
        </div>
        <div class="row">
          <label class="f"><span>Main currency</span><input id="s_cur" value="${attr(s.currency)}" placeholder="UZS"></label>
          <label class="f"><span>USD rate — UZS per 1 USD</span><input id="s_rate" inputmode="decimal" value="${attr(s.usdRate || 11850)}"></label>
        </div>
        <p class="mini" style="margin-top:-4px">Used to convert totals when you switch the Finances page to USD, and prefilled when you enter a dollar transaction. Each transaction keeps the rate it was actually entered at.</p>
        <div class="row">
          <label class="f"><span>Semester start</span><input id="s_ss" type="date" value="${attr(s.semStart)}"></label>
          <label class="f"><span>Semester end</span><input id="s_se" type="date" value="${attr(s.semEnd)}"></label>
        </div>
        <label class="f"><span>Konspekty root folder</span><input id="s_root" value="${attr(s.konspektyRoot)}" list="folderlist"></label>
        <label class="f"><span>cal.com link or username</span><input id="s_cal" value="${attr(s.calcom)}" placeholder="shukrullo"></label>
        ${folderDatalist()}
        <button class="btn primary" id="savesettings">Save settings</button>`)}

      ${panel('Google Calendar', `<div id="gstate" class="mini">Checking…</div>
        <div class="wrap" style="margin-top:10px">
          <button class="btn primary" id="gconnect">Connect</button>
          <button class="btn danger" id="gdisconnect">Disconnect</button>
        </div>
        <p class="mini" style="margin-top:10px">Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set on the Pages project, and
        <code>/api/google/callback</code> registered as the OAuth redirect URI.</p>`)}
    </div>

    <div class="grid g2">
      ${panel('Storage', `<div class="list">
        <div class="list-row"><div class="grow">Sync</div><span class="pill ${REMOTE ? 'ok' : 'warn'}">${REMOTE ? 'cloud (KV)' : 'this device only'}</span></div>
        <div class="list-row"><div class="grow">Notes</div><span class="num">${noteCount}</span></div>
        <div class="list-row"><div class="grow">Teachers</div><span class="num">${DB.teachers.length}</span></div>
        <div class="list-row"><div class="grow">Tasks</div><span class="num">${DB.tasks.length}</span></div>
        <div class="list-row"><div class="grow">Datasets</div><span class="num">${DB.datasets.length}</span></div>
        <div class="list-row"><div class="grow">Department</div><span class="num">${cssRows().length} CSS <span class="mut">· ${examRows().length} exams · ${allObservations().length} obs · ${groupRows().length} groups</span></span></div>
        <div class="list-row"><div class="grow">QA plan</div><span class="num">${qaSlots().length}${qaSlots().length ? ` <span class="mut">· ${qaStats().done} observed · ${qaStats().open} open</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Course files</div><span class="num">${uniFiles().length}${uniFiles().some((f) => f.kind === 'file') ? ` <span class="mut">· ${fileSize(sum(uniFiles().filter((f) => f.kind === 'file').map((f) => Number(f.size) || 0)))}</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Transactions</div><span class="num">${(DB.finances.tx || []).length}</span></div>
        <div class="list-row"><div class="grow">Habits</div><span class="num">${habitItems(true).length}${Object.keys(DB.habits.ticks || {}).length ? ` <span class="mut">· ${Object.keys(DB.habits.ticks).length} days ticked</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Goals</div><span class="num">${goalItems().length}${(DB.goals.reviews || []).length ? ` <span class="mut">· ${DB.goals.reviews.length} reviews</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Health days</div><span class="num">${(DB.health.days || []).length}</span></div>
        <div class="list-row"><div class="grow">Projects</div><span class="num">${DB.projects.length}${DB.projects.length ? ` <span class="mut">· ${liveProjects().length} live · ${sum(DB.projects.map((p) => (p.milestones || []).length))} milestones</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Meetings</div><span class="num">${DB.meetings.length}${DB.meetings.length ? ` <span class="mut">· ${openMeetingActions().length} open actions</span>` : ''}</span></div>
        <div class="list-row"><div class="grow">Local cache</div><span class="num">${Math.round(bytes / 1024)} KB</span></div>
      </div>`, { flush: true })}

      ${panel('Backup', `<p class="mini">A single JSON file with every collection, <b>every note body and every uploaded course file</b> — enough to rebuild the desk from nothing. A big shelf makes a big file.</p>
        <div class="wrap"><button class="btn" id="backup">Download backup</button>
        <button class="btn" id="restore">Restore from file</button>
        <button class="btn danger" id="locknow">Lock this device</button></div>`)}
    </div>`;

  $('#savesettings').addEventListener('click', () => {
    Object.assign(s, {
      name: $('#s_name').value.trim(), role: $('#s_role').value.trim(),
      currency: $('#s_cur').value.trim().toUpperCase() || 'UZS',
      semStart: $('#s_ss').value, semEnd: $('#s_se').value,
      usdRate: num($('#s_rate').value) || 11850,
      konspektyRoot: cleanPath($('#s_root').value), calcom: $('#s_cal').value.trim(),
    });
    saveRender('settings');
    toast('Settings saved', 'ok');
  });
  $('#locknow').addEventListener('click', lock);

  $('#backup').addEventListener('click', async () => {
    toast('Gathering everything — large shelves take a moment.');
    const payload = { exported: new Date().toISOString(), collections: {}, bodies: {}, files: {} };
    COLLECTIONS.forEach((c) => { payload.collections[c] = DB[c]; });
    for (const n of DB.notes) payload.bodies[n.id] = await loadBody(n.id);
    for (const f of uniFiles().filter((x) => x.kind === 'file')) {
      const rec = await loadFileData(f.id);
      if (rec && rec.d) payload.files[f.id] = rec;
    }
    download(`zettelkasten-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2));
  });
  $('#restore').addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json';
    input.onchange = () => {
      const f = input.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (!data.collections) throw new Error('not a desk backup');
          confirmDialog('Restore backup', 'Everything currently on this desk is replaced by the file contents.', () => {
            COLLECTIONS.forEach((c) => { if (data.collections[c] != null) DB[c] = data.collections[c]; });
            Object.entries(data.bodies || {}).forEach(([id, text]) => saveBody(id, text, true));
            Object.entries(data.files || {}).forEach(([id, rec]) => putFileData(id, rec).catch(() => {}));
            COLLECTIONS.forEach((c) => saveCollection(c, true));
            toast('Restored', 'ok');
            render();
          }, 'Restore');
        } catch (err) { toast('That file is not a desk backup.', 'bad'); }
      };
      reader.readAsText(f);
    };
    input.click();
  });

  const gs = $('#gstate');
  const paint = (st) => {
    googleState = st;
    gs.innerHTML = !st.configured
      ? `<span class="pill warn">not configured</span> — add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the project.`
      : st.connected ? `<span class="pill ok">connected</span> as <b>${esc(st.email || 'your Google account')}</b>`
        : `<span class="pill">not connected</span> — press Connect and approve the consent screen.`;
  };
  if (!REMOTE) gs.innerHTML = `<span class="pill warn">no backend</span> — Google sync needs the Pages Functions deployment.`;
  else api('/google/status').then(paint).catch(() => { gs.textContent = 'Could not read the Google status.'; });

  $('#gconnect').addEventListener('click', async () => {
    try {
      const { url } = await api('/google/auth');
      location.href = url;
    } catch (err) { toast(err.message, 'bad'); }
  });
  $('#gdisconnect').addEventListener('click', async () => {
    try {
      await api('/google/disconnect', { method: 'POST' });
      googleCals = []; googleEvents = []; googleRangeKey = '';
      toast('Disconnected', 'ok');
      render();
    } catch (err) { toast(err.message, 'bad'); }
  });
}
PAGES['shared/settings'] = renderSettings;

/* ------------------------------------------------- 9a. habits: the daily baseline */

/** Cadence: 'daily' means every day; 'weekly' means `target` days out of any Mon–Sun week. */
const HABIT_CADENCES = [['daily', 'Every day'], ['weekly', 'Some days a week']];

const habitItems = (all = false) => (DB.habits.items || []).filter((h) => all || !h.archived);
const habitById = (id) => (DB.habits.items || []).find((h) => h.id === id);
const ticksOn = (iso) => (DB.habits.ticks || {})[iso] || [];
const isTicked = (id, iso) => ticksOn(iso).includes(id);

/** Habits are ticked per day, so the store is one id-list per date — small and diffable. */
function toggleTick(id, iso) {
  const t = DB.habits.ticks || (DB.habits.ticks = {});
  const list = t[iso] ? [...t[iso]] : [];
  const i = list.indexOf(id);
  if (i < 0) list.push(id); else list.splice(i, 1);
  if (list.length) t[iso] = list; else delete t[iso];   // never keep empty days around
  save('habits');
}

/** Monday of the week `iso` falls in. */
function weekStart(d) {
  const x = startOfDay(d instanceof Date ? d : fromISO(d) || new Date());
  return addDays(x, -((x.getDay() + 6) % 7));
}
const weekDays = (anchor) => {
  const m = weekStart(anchor);
  return Array.from({ length: 7 }, (_, i) => toISO(addDays(m, i)));
};

/** Is this habit owed today? A weekly habit stops asking once its target is met. */
function habitOwed(h, iso = todayISO()) {
  if (h.archived) return false;
  if (isTicked(h.id, iso)) return false;
  if (h.cadence !== 'weekly') return true;
  const done = weekDays(iso).filter((d) => d <= iso && isTicked(h.id, d)).length;
  return done < (Number(h.target) || 1);
}

function weekCount(h, iso = todayISO()) {
  return weekDays(iso).filter((d) => isTicked(h.id, d)).length;
}

/** Consecutive satisfied periods up to today — days for daily, weeks for weekly. */
function streak(h, iso = todayISO()) {
  if (h.cadence === 'weekly') {
    const target = Number(h.target) || 1;
    let n = 0;
    for (let w = 0; w < 260; w++) {
      const anchor = toISO(addDays(weekStart(iso), -7 * w));
      const days = weekDays(anchor);
      const hit = days.filter((d) => isTicked(h.id, d)).length;
      if (hit >= target) { n++; continue; }
      // the current week is still in progress — not yet a broken streak
      if (w === 0) continue;
      break;
    }
    return n;
  }
  let n = 0;
  for (let i = 0; i < 3650; i++) {
    const d = toISO(addDays(fromISO(iso), -i));
    if (isTicked(h.id, d)) { n++; continue; }
    if (i === 0) continue;   // today not ticked yet: yesterday's streak still stands
    break;
  }
  return n;
}

function bestStreak(h) {
  const days = Object.keys(DB.habits.ticks || {}).filter((d) => isTicked(h.id, d)).sort();
  if (!days.length) return 0;
  if (h.cadence === 'weekly') {
    const target = Number(h.target) || 1;
    const weeks = {};
    days.forEach((d) => { const k = toISO(weekStart(d)); weeks[k] = (weeks[k] || 0) + 1; });
    const hit = Object.keys(weeks).filter((k) => weeks[k] >= target).sort();
    let best = 0, run = 0, prev = null;
    hit.forEach((k) => {
      run = prev && daysBetween(fromISO(prev), fromISO(k)) === 7 ? run + 1 : 1;
      best = Math.max(best, run); prev = k;
    });
    return best;
  }
  let best = 0, run = 0, prev = null;
  days.forEach((d) => {
    run = prev && daysBetween(fromISO(prev), fromISO(d)) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  });
  return best;
}

/** Share of expected ticks actually made over the last `span` days. */
function habitRate(h, span = 30) {
  const today = startOfDay(new Date());
  const from = addDays(today, -(span - 1));
  const days = Array.from({ length: span }, (_, i) => toISO(addDays(from, i)))
    .filter((d) => !h.created || d >= h.created);
  if (!days.length) return null;
  const done = days.filter((d) => isTicked(h.id, d)).length;
  const expected = h.cadence === 'weekly'
    ? Math.max(1, Math.round((days.length / 7) * (Number(h.target) || 1)))
    : days.length;
  return clamp(pct(done, expected), 0, 100);
}

function habitDialog(existing) {
  const h = existing || { id: uid(), name: '', cadence: 'daily', target: 3, created: todayISO(), archived: false };
  openDialog({
    title: existing ? 'Edit habit' : 'New habit',
    body: `
      <label class="f"><span>Habit</span><input name="name" value="${attr(h.name)}" placeholder="Read 20 pages"></label>
      <div class="row">
        <label class="f"><span>How often</span><select name="cadence">
          ${HABIT_CADENCES.map(([v, l]) => `<option value="${v}"${h.cadence === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label class="f" id="twrap"><span>Days per week</span>
          <input name="target" type="number" min="1" max="7" value="${attr(Number(h.target) || 3)}"></label>
      </div>
      ${existing ? `<label class="f"><span><input type="checkbox" name="archived"${h.archived ? ' checked' : ''}> Archived — keeps the history, stops asking</span></label>` : ''}
      <p class="mini">A daily habit is owed every day. A weekly one stops asking once you hit the number.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delhabit">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const sync = () => { $('#twrap', dlg).style.display = $('[name=cadence]', dlg).value === 'weekly' ? '' : 'none'; };
      $('[name=cadence]', dlg).addEventListener('change', sync); sync();
      const del = $('#delhabit', dlg);
      if (del) del.addEventListener('click', () => {
        confirmDialog('Delete habit', `“${h.name}” and every tick you have made for it will be removed. Archiving keeps the history instead.`, () => {
          DB.habits.items = habitItems(true).filter((x) => x.id !== h.id);
          Object.keys(DB.habits.ticks).forEach((d) => {
            const left = DB.habits.ticks[d].filter((x) => x !== h.id);
            if (left.length) DB.habits.ticks[d] = left; else delete DB.habits.ticks[d];
          });
          close(); saveRender('habits'); toast('Habit deleted');
        });
      });
    },
    onSubmit: (data) => {
      const name = data.name.trim();
      if (!name) { toast('A habit needs a name.', 'bad'); return false; }
      Object.assign(h, {
        name, cadence: data.cadence === 'weekly' ? 'weekly' : 'daily',
        target: clamp(Number(data.target) || 3, 1, 7),
        archived: !!data.archived,
        area: data.area == null ? (h.area || '') : data.area,
      });
      if (!existing) DB.habits.items.push(h);
      saveRender('habits');
    },
  });
}

/** The Mon–Sun strip: ticked, owed, missed or still to come. */
function habitWeekCells(h, anchor = todayISO()) {
  const today = todayISO();
  return weekDays(anchor).map((d) => {
    const on = isTicked(h.id, d);
    const future = d > today;
    const before = h.created && d < h.created;
    const cls = on ? 'on' : future || before ? 'idle' : 'off';
    const label = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(fromISO(d).getDay() + 6) % 7];
    return `<button class="hcell ${cls}${d === today ? ' today' : ''}" data-tick="${attr(h.id)}" data-date="${d}"
      ${future || before ? ' disabled' : ''} title="${label} ${esc(fmtDate(d))}${on ? ' · done' : ''}">
      <span class="hcell-d">${label[0]}</span><span class="hcell-m">${on ? '✓' : future || before ? '·' : '○'}</span></button>`;
  }).join('');
}

function habitRow(h) {
  const s = streak(h);
  const rate = habitRate(h);
  const owed = habitOwed(h);
  const sub = h.cadence === 'weekly'
    ? `${weekCount(h)}/${Number(h.target) || 1} this week`
    : (s ? `${s}-day streak` : 'no streak yet');
  return `<div class="hrow${h.archived ? ' archived' : ''}" data-habit="${attr(h.id)}">
    <div class="hmain">
      <div class="hname">${esc(h.name)}${owed ? '<span class="pill warn">owed</span>' : ''}${h.archived ? '<span class="pill">archived</span>' : ''}</div>
      <div class="mini">${esc(sub)}${rate == null ? '' : ` · ${rate}% of the last 30 days`}${bestStreak(h) > s ? ` · best ${bestStreak(h)}` : ''}</div>
    </div>
    <div class="hweek">${habitWeekCells(h)}</div>
    <button class="btn ghost sm hedit" data-edit="${attr(h.id)}" title="Edit">edit</button>
  </div>`;
}

function renderHabits(view) {
  const live = habitItems();
  const archived = habitItems(true).filter((h) => h.archived);
  const owed = live.filter((h) => habitOwed(h));
  const todayDone = live.filter((h) => isTicked(h.id, todayISO())).length;

  topbar('Habits', { actions: `<button class="btn primary" id="newhabit">+ New habit</button>` });

  view.innerHTML = `
    <div class="stats">
      ${statBox(`${todayDone}/${live.length}`, 'done today', owed.length ? `<div class="delta flat">${owed.length} still owed</div>` : `<div class="delta up">all clear</div>`)}
      ${statBox(live.length ? Math.max(...live.map((h) => streak(h))) : 0, 'longest live streak',
        live.length ? `<div class="delta flat">${esc((live.slice().sort((a, b) => streak(b) - streak(a))[0] || {}).name || '')}</div>` : '')}
      ${statBox(`${live.length ? Math.round(mean(live.map((h) => habitRate(h)).filter((v) => v != null)) || 0) : 0}%`, 'kept, last 30 days')}
      ${statBox(Object.keys(DB.habits.ticks || {}).length, 'days on record')}
    </div>

    ${live.length ? panel('This week', `<div class="hlist">${live.map(habitRow).join('')}</div>`, {
      sub: fmtDate(toISO(weekStart(new Date()))) + ' → ' + fmtDate(toISO(addDays(weekStart(new Date()), 6))),
      flush: true,
    }) : emptyState('No habits yet', 'Add the handful of things you want to do without deciding every time.', actBtn('Add a habit', 'newhabit'))}

    ${live.length ? panel('Last 12 weeks', `<div class="hmap">${live.map((h) => `
      <div class="hmap-row">
        <div class="hmap-name trunc" title="${attr(h.name)}">${esc(h.name)}</div>
        <div class="hmap-cells">${Array.from({ length: 84 }, (_, i) => {
          const d = toISO(addDays(startOfDay(new Date()), -(83 - i)));
          const on = isTicked(h.id, d);
          const before = h.created && d < h.created;
          return `<span class="hdot${on ? ' on' : before ? ' idle' : ''}" title="${esc(fmtDate(d))}${on ? ' · done' : ''}"></span>`;
        }).join('')}</div>
      </div>`).join('')}</div>`, { sub: 'one square a day, oldest on the left' }) : ''}

    ${archived.length ? panel(`Archived · ${archived.length}`, `<div class="hlist">${archived.map(habitRow).join('')}</div>`, { flush: true }) : ''}`;

  $('#newhabit').addEventListener('click', () => habitDialog(null));
  on('[data-act=newhabit]', 'click', () => habitDialog(null), view);
  on('[data-tick]', 'click', (e, el) => { toggleTick(el.dataset.tick, el.dataset.date); render(); }, view);
  on('[data-edit]', 'click', (e, el) => { const h = habitById(el.dataset.edit); if (h) habitDialog(h); }, view);
}
PAGES['shared/habits'] = renderHabits;

/* ------------------------------------------------- 9b. today: the front door */

/** Is there a class today at all? Respects the semester window, like the calendar. */
function classesToday(iso = todayISO()) {
  const d = fromISO(iso);
  const sem = semesterWindow();
  if (sem.start && startOfDay(d) < startOfDay(sem.start)) return [];
  if (sem.end && startOfDay(d) > startOfDay(sem.end)) return [];
  return classesOn((d.getDay() + 6) % 7);
}

/** Today's daily note, by convention `Journal/YYYY-MM-DD`. */
const DAILY_FOLDER = 'Journal';
const dailyNoteTitle = (iso = todayISO()) => iso;
function findDailyNote(iso = todayISO()) {
  return DB.notes.find((n) => n.title === dailyNoteTitle(iso) && norm(n.path) === norm(DAILY_FOLDER));
}
function openDailyNote() {
  const iso = todayISO();
  const found = findDailyNote(iso);
  if (found) { go(`shared/notes/${found.id}`); return; }
  const d = fromISO(iso);
  const body = `# ${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}\n\n`;
  const n = createNote({ title: dailyNoteTitle(iso), path: DAILY_FOLDER, body });
  toast('Daily note created');
  go(`shared/notes/${n.id}`);
}

function renderToday(view) {
  const iso = todayISO();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const classes = classesToday(iso);
  const live = habitItems();
  const owedHabits = live.filter((h) => habitOwed(h, iso));
  const doneHabits = live.filter((h) => isTicked(h.id, iso));

  const deadlines = FACE_IDS.flatMap((f) => deadlineRows(f).map((d) => ({ ...d, face: f })));
  const pjSoon = projectDates().filter((d) => { const n = daysUntil(d.date); return n >= 0 && n <= 30; });
  const pjLate = overdueMilestones();
  const mtSoon = upcomingMeetings(7);
  const qaToday = qaOn(iso).filter((x) => x.name);
  const qaLate = qaBehind();
  const overdue = deadlines.filter((d) => daysUntil(d.due) < 0);
  const today = deadlines.filter((d) => daysUntil(d.due) === 0);
  const soon = deadlines.filter((d) => { const n = daysUntil(d.due); return n > 0 && n <= 7; });

  const owed = DB.teachers.filter((t) => !t.left).flatMap((t) => openTasks(t, 'task_me').map((e) => ({ t, e })));
  const ne = nextExam();
  const nextCls = classes.find((s) => toMin(s.start) > nowMin);
  const running = classes.find((s) => toMin(s.start) <= nowMin && nowMin < toMin(s.end));

  const lines = [];
  if (overdue.length) lines.push({ kind: 'bad', html: `<b>${overdue.length}</b> overdue` });
  if (today.length) lines.push({ kind: 'warn', html: `<b>${today.length}</b> due today` });
  if (running) lines.push({ kind: '', html: `in <b>${esc(courseName(running.courseId) || 'class')}</b> until ${esc(running.end)}` });
  else if (nextCls) lines.push({ kind: '', html: `${esc(courseName(nextCls.courseId) || 'Class')} at <b>${esc(nextCls.start)}</b>` });
  if (owedHabits.length) lines.push({ kind: '', html: `<b>${owedHabits.length}</b> ${owedHabits.length === 1 ? 'habit' : 'habits'} owed` });
  if (owed.length) lines.push({ kind: '', html: `<b>${owed.length}</b> you owe teachers` });
  if (pjLate.length) lines.push({ kind: 'bad', html: `<b>${pjLate.length}</b> milestone${pjLate.length === 1 ? '' : 's'} past its date` });
  else if (pjSoon.length) lines.push({ kind: daysUntil(pjSoon[0].date) <= 7 ? 'warn' : '', html: `${esc(pjSoon[0].label)} <b>${esc(relDays(pjSoon[0].date))}</b>` });
  if (mtSoon.length) lines.push({ kind: '', html: `<b>${mtSoon.length}</b> meeting${mtSoon.length === 1 ? '' : 's'} this week` });
  if (qaToday.some((x) => x.status === 'planned')) {
    const n = qaToday.filter((x) => x.status === 'planned').length;
    lines.push({ kind: 'warn', html: `<b>${n}</b> class${n === 1 ? '' : 'es'} to observe` });
  }
  if (qaLate.length) lines.push({ kind: 'bad', html: `<b>${qaLate.length}</b> observation${qaLate.length === 1 ? '' : 's'} not written up` });
  if (!lines.length) lines.push({ kind: 'good', html: 'Nothing owed, nothing overdue. Rare and good.' });

  topbar(' ');
  $('#topbar').innerHTML = '';

  const dlRow = (d) => `<div class="list-row click" data-open-task="${attr(d.id)}" data-face="${attr(d.face)}">
    <div class="grow"><div class="t">${esc(d.label)}</div>
      <div class="m">${d.kind === 'step' ? 'step' : 'final deadline'} · ${esc(faceName(d.face))}</div></div>
    <span class="pill ${dueClass(d.due)}">${esc(fmtDay(d.due))}</span></div>`;

  view.innerHTML = `
    ${hero(greeting(), now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), lines,
      `${actBtn('Daily note', 'daily')}${actBtn('Quick note', 'quicknote')}${actBtn('+ Task', 'newtask')}
       <button class="btn sm ghost" data-act="palette" title="Ctrl+K">⌘K search</button>`)}

    <div class="stats">
      ${statBox(overdue.length + today.length, 'due now', soon.length ? `<div class="delta flat">${soon.length} this week</div>` : '')}
      ${statBox(`${doneHabits.length}/${live.length}`, 'habits today',
        owedHabits.length ? `<div class="delta flat">${owedHabits.length} owed</div>` : live.length ? `<div class="delta up">all done</div>` : '')}
      ${statBox(classes.length, 'classes today', nextCls ? `<div class="delta flat">next ${esc(nextCls.start)}</div>` : '')}
      ${pjSoon.length || DB.projects.length
        ? statBox(pjSoon.length ? daysUntil(pjSoon[0].date) : '—', 'days to the next project date',
          pjSoon.length ? `<div class="delta flat">${esc(pjSoon[0].label)}</div>`
            : `<div class="delta flat">${liveProjects().length} live project${liveProjects().length === 1 ? '' : 's'}</div>`)
        : statBox(ne ? daysUntil(ne.date) : '—', 'days to next exam', ne ? `<div class="delta flat">${esc(ne.course)}</div>` : '')}
    </div>

    <div class="grid g-side">
      ${panel('Owed today', (overdue.length || today.length)
        ? `<div class="list">${[...overdue, ...today].map(dlRow).join('')}</div>`
        : emptyState('Nothing due today', 'Overdue work and today’s deadlines land here first.', actBtn('Add a task', 'newtask')), { flush: true })}

      ${panel('Habits', live.length ? `<div class="hlist">${live.map((h) => {
        const on = isTicked(h.id, iso);
        return `<div class="hrow">
          <button class="btn ${on ? 'primary' : ''} sm" data-tick="${attr(h.id)}" data-date="${iso}" style="flex:0 0 auto">${on ? '✓' : '○'}</button>
          <div class="hmain"><div class="hname${on ? ' done-text' : ''}">${esc(h.name)}</div>
            <div class="mini">${h.cadence === 'weekly' ? `${weekCount(h, iso)}/${Number(h.target) || 1} this week` : (streak(h) ? `${streak(h)}-day streak` : 'no streak yet')}</div></div>
          ${habitOwed(h, iso) ? '<span class="pill warn">owed</span>' : ''}
        </div>`;
      }).join('')}</div>` : emptyState('No habits yet', 'The daily baseline lives here — add the few things you want on autopilot.', actBtn('Add a habit', 'habits')), { flush: true, actions: `<button class="btn sm ghost" data-goto="shared/habits">All habits</button>` })}
    </div>

    <div class="grid g-side">
      ${panel("Today's classes", classes.length ? `<div class="list">${classes.map((s) => {
        const isNow = toMin(s.start) <= nowMin && nowMin < toMin(s.end);
        const past = toMin(s.end) <= nowMin;
        return `<div class="list-row click${past ? ' done-text' : ''}" data-goto="uni/courses/${attr(s.courseId)}">
          <div class="grow"><div class="t">${esc(courseName(s.courseId) || 'Unassigned')} ${isNow ? '<span class="pill ok">now</span>' : ''}</div>
            <div class="m">${esc(titleCase(s.type))}${s.room ? ' · ' + esc(s.room) : ''}</div></div>
          <span class="pill num">${esc(s.start)}–${esc(s.end)}</span></div>`;
      }).join('')}</div>` : emptyState(((now.getDay() + 6) % 7) > 5 ? 'Nothing on a Sunday' : 'No classes today',
        'The week is built on the CAU timetable.', `<button class="btn sm" data-goto="uni/timetable">Open timetable</button>`), { flush: true })}

      ${panel('I owe teachers', owed.length ? `<div class="list">${owed.slice(0, 8).map(({ t, e }) => `
        <div class="list-row click" data-goto="work/teachers/${attr(t.id)}">
          <div class="grow"><div class="t trunc">${esc(e.text)}</div>
            <div class="m">${esc(t.name)} · ${esc(fmtDay(e.date))}</div></div>
          <span class="pill warn">open</span></div>`).join('')}</div>`
        : emptyState('Nothing outstanding', 'Tasks you take on in a 1-1 appear here until you tick them off.'), { flush: true })}
    </div>

    ${qaToday.length || qaLate.length ? panel('Classes to observe', `<div class="list">
      ${qaToday.map((x) => `<div class="list-row click" data-goto="work/qa">
        <span class="pill num">${x.n}</span>
        <div class="grow"><div class="t ${x.status === 'done' ? 'done-text' : ''}">${esc(x.name)}</div>
          <div class="m">${esc(x.branch)}${x.group ? ' · ' + esc(x.group) : ''}</div></div>
        <span class="pill ${x.status === 'done' ? 'ok' : x.status === 'missed' ? 'bad' : 'warn'}">${esc(x.status === 'done' ? 'written up' : x.status)}</span></div>`).join('')}
      ${qaLate.slice(0, 5).map((x) => `<div class="list-row click" data-goto="work/qa">
        <div class="grow"><div class="t trunc">${esc(x.name)}</div><div class="m">${esc(fmtDate(x.date))} · ${esc(x.branch)}</div></div>
        <span class="pill bad">not written up</span></div>`).join('')}
    </div>`, { flush: true, sub: qaBranchOn(iso) || '', actions: `<button class="btn sm ghost" data-goto="work/qa">QA plan</button>` }) : ''}

    ${mtSoon.length ? panel('Meetings this week', `<div class="list">${mtSoon.slice(0, 8).map((m) => `
      <div class="list-row click" data-goto="work/meetings/${attr(m.id)}">
        <div class="grow"><div class="t">${esc(m.title || meetingKindLabel(m.kind))}</div>
          <div class="m">${esc(meetingKindLabel(m.kind))}${m.time ? ' · ' + esc(m.time) : ''}${m.project ? ' · ' + esc(projectName(m.project)) : ''}</div></div>
        <span class="pill ${dueClass(m.date)}">${esc(fmtDay(m.date))}</span></div>`).join('')}</div>`,
      { flush: true, actions: `<button class="btn sm ghost" data-goto="work/meetings">All meetings</button>` }) : ''}

    ${pjLate.length || pjSoon.length ? panel('Project dates', `<div class="list">${[...pjLate, ...pjSoon].slice(0, 8).map((d) => `
      <div class="list-row click" data-goto="work/projects/${attr(d.projectId)}">
        <div class="grow"><div class="t">${esc(d.label)}</div><div class="m">${esc(d.kind)} · ${esc(projectName(d.projectId))}</div></div>
        <span class="pill ${dueClass(d.date)}">${esc(fmtDay(d.date))}</span></div>`).join('')}</div>`,
      { flush: true, actions: `<button class="btn sm ghost" data-goto="work/projects">All projects</button>` }) : ''}

    ${soon.length ? panel('Rest of the week', `<div class="list">${soon.map(dlRow).join('')}</div>`, { flush: true }) : ''}`;

  const acts = {
    daily: openDailyNote,
    quicknote: quickNoteDialog,
    newtask: () => taskDialog(null, currentFace()),
    habits: () => go('shared/habits'),
    palette: () => openPalette(),
  };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
  on('[data-tick]', 'click', (e, el) => { toggleTick(el.dataset.tick, el.dataset.date); render(); }, view);
  on('[data-open-task]', 'click', (e, el) => {
    const t = taskById(el.dataset.openTask);
    if (t) taskDialog(t, el.dataset.face || t.face);
  }, view);
}
PAGES['shared/today'] = renderToday;

/* --------------------------------------------- 9c. goals + the weekly review */

const HORIZONS = [['year', 'This year'], ['quarter', 'This quarter'], ['month', 'This month']];
const goalItems = () => DB.goals.items || [];
const goalById = (id) => goalItems().find((g) => g.id === id);
const tasksForGoal = (id) => DB.tasks.filter((t) => t.goal === id);

/** A goal is as far along as the tasks under it — or its own slider if it has none. */
function goalProgress(g) {
  const linked = tasksForGoal(g.id);
  if (!linked.length) return { pct: clamp(Number(g.progress) || 0, 0, 100), from: 'slider', done: 0, total: 0 };
  const ratios = linked.map((t) => (t.status === 'done' ? 1 : taskProgress(t).ratio));
  return {
    pct: Math.round((sum(ratios) / linked.length) * 100), from: 'tasks',
    done: linked.filter((t) => t.status === 'done').length, total: linked.length,
  };
}
const goalsOpen = () => goalItems().filter((g) => !g.done);

/** The window a horizon covers, so "this quarter" means something on any date. */
function horizonRange(h, now = new Date()) {
  const y = now.getFullYear();
  if (h === 'year') return { start: new Date(y, 0, 1), end: new Date(y, 11, 31), label: String(y) };
  if (h === 'month') return { start: new Date(y, now.getMonth(), 1), end: new Date(y, now.getMonth() + 1, 0),
    label: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  const q = Math.floor(now.getMonth() / 3);
  return { start: new Date(y, q * 3, 1), end: new Date(y, q * 3 + 3, 0), label: `${y} · Q${q + 1}` };
}

function goalDialog(existing) {
  const g = existing || { id: uid(), title: '', horizon: 'quarter', why: '', target: '', due: '', progress: 0, done: false, created: todayISO() };
  openDialog({
    title: existing ? 'Edit goal' : 'New goal',
    body: `
      <label class="f"><span>Goal</span><input name="title" value="${attr(g.title)}" placeholder="What is true when this is done"></label>
      <div class="row">
        <label class="f"><span>Horizon</span><select name="horizon">
          ${HORIZONS.map(([v, l]) => `<option value="${v}"${g.horizon === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label class="f"><span>Deadline (optional)</span><input name="due" type="date" value="${attr(g.due || '')}"></label>
      </div>
      ${areaItems().length ? `<label class="f"><span>Area</span><select name="area"><option value="">— none —</option>
        ${areaItems().map((a) => `<option value="${attr(a.id)}"${g.area === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      <label class="f"><span>Why it matters</span><textarea name="why" rows="2" placeholder="The reason you will still care in November">${esc(g.why || '')}</textarea></label>
      <label class="f"><span>How you will know</span><input name="target" value="${attr(g.target || '')}" placeholder="e.g. every teacher observed twice"></label>
      <label class="f"><span>Progress (used only while no tasks are linked)</span>
        <input name="progress" type="range" min="0" max="100" step="5" value="${attr(g.progress || 0)}"></label>
      ${existing ? `<label class="f"><span><input type="checkbox" name="done"${g.done ? ' checked' : ''}> Achieved</span></label>` : ''}`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delgoal">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delgoal', dlg);
      if (del) del.addEventListener('click', () => {
        const n = tasksForGoal(g.id).length;
        confirmDialog('Delete goal', `“${g.title}” goes. ${n ? `${n} task${n === 1 ? '' : 's'} stay, but lose the link.` : 'No tasks are linked.'}`, () => {
          DB.goals.items = goalItems().filter((x) => x.id !== g.id);
          DB.tasks.forEach((t) => { if (t.goal === g.id) t.goal = ''; });
          close(); saveRender('goals', 'tasks'); toast('Goal deleted');
        });
      });
    },
    onSubmit: (data) => {
      const title = data.title.trim();
      if (!title) { toast('A goal needs a title.', 'bad'); return false; }
      Object.assign(g, {
        title, horizon: data.horizon, why: data.why.trim(), target: data.target.trim(),
        due: data.due || '', progress: Number(data.progress) || 0, done: !!data.done,
        area: data.area == null ? (g.area || '') : data.area,
      });
      if (!existing) DB.goals.items.push(g);
      saveRender('goals');
    },
  });
}

/** Attach a task to a goal from the goal side, where the thinking happens. */
function linkTasksDialog(g) {
  const pool = DB.tasks.filter((t) => t.status !== 'done' || t.goal === g.id);
  if (!pool.length) { toast('No open tasks to link yet.', 'bad'); return; }
  openDialog({
    title: 'Tasks under this goal',
    submitLabel: 'Link',
    body: `<p class="mini">Ticked tasks roll up into “${esc(g.title)}”. A task belongs to one goal.</p>
      <div class="list">${pool.map((t) => `<label class="list-row" style="cursor:pointer">
        <input type="checkbox" name="t_${attr(t.id)}"${t.goal === g.id ? ' checked' : ''}>
        <div class="grow"><div class="t">${esc(t.title)}</div>
          <div class="m">${esc(faceName(t.face))}${t.due ? ' · ' + esc(fmtDay(t.due)) : ''}${t.goal && t.goal !== g.id ? ' · under ' + esc((goalById(t.goal) || {}).title || 'another goal') : ''}</div></div>
      </label>`).join('')}</div>`,
    onSubmit: (data) => {
      pool.forEach((t) => {
        const on = !!data['t_' + t.id];
        if (on) t.goal = g.id;
        else if (t.goal === g.id) t.goal = '';
      });
      saveRender('goals', 'tasks');
    },
  });
}

function goalCard(g) {
  const p = goalProgress(g);
  const linked = tasksForGoal(g.id);
  const tone = g.done ? 'ok' : p.pct >= 60 ? 'ok' : p.pct >= 25 ? 'warn' : 'bad';
  const overdue = g.due && !g.done && daysUntil(g.due) < 0;
  return `<section class="goal" data-goal="${attr(g.id)}">
    <div class="spread">
      <div class="grow">
        <div class="gtitle">${esc(g.title)}${g.done ? '<span class="pill ok">achieved</span>' : ''}${overdue ? `<span class="pill bad">${esc(relDays(g.due))}</span>` : ''}</div>
        ${g.target ? `<div class="mini">done when: ${esc(g.target)}</div>` : ''}
        ${g.why ? `<div class="mini mut">${esc(g.why)}</div>` : ''}
      </div>
      <div class="gpct num">${p.pct}%</div>
    </div>
    <div class="bar ${tone}" style="margin:9px 0 8px"><i style="width:${p.pct}%"></i></div>
    <div class="kmeta">
      <span class="pill">${esc((HORIZONS.find((h) => h[0] === g.horizon) || ['', 'quarter'])[1])}</span>
      ${g.due ? `<span class="pill ${dueClass(g.due)}">${esc(fmtDay(g.due))}</span>` : ''}
      ${p.total ? `<span class="pill">${p.done}/${p.total} tasks done</span>` : '<span class="pill warn">no tasks linked</span>'}
    </div>
    ${linked.length ? `<div class="list" style="margin-top:9px">${linked.map((t) => `
      <div class="list-row click" data-open-task="${attr(t.id)}">
        <div class="grow"><div class="t${t.status === 'done' ? ' done-text' : ''}">${esc(t.title)}</div>
          <div class="m">${esc(faceName(t.face))} · ${esc(STATUSES.find((s) => s[0] === (t.status || 'todo'))[1])}</div></div>
        ${t.due ? `<span class="pill ${dueClass(t.due)}">${esc(fmtDay(t.due))}</span>` : ''}</div>`).join('')}</div>` : ''}
    <div class="wrap" style="margin-top:10px">
      <button class="btn sm" data-link="${attr(g.id)}">Link tasks</button>
      <button class="btn ghost sm" data-edit="${attr(g.id)}">Edit</button>
    </div>
  </section>`;
}

function renderGoals(view) {
  const open = goalsOpen();
  const done = goalItems().filter((g) => g.done);
  const byHorizon = (h) => open.filter((g) => g.horizon === h);
  const unlinked = DB.tasks.filter((t) => t.status !== 'done' && !t.goal).length;
  const avg = open.length ? Math.round(mean(open.map((g) => goalProgress(g).pct))) : 0;

  topbar('Goals', {
    actions: `<button class="btn" id="review">Weekly review</button><button class="btn primary" id="newgoal">+ New goal</button>`,
  });

  view.innerHTML = `
    <div class="stats">
      ${statBox(open.length, 'goals in play', done.length ? `<div class="delta up">${done.length} achieved</div>` : '')}
      ${statBox(`${avg}%`, 'average progress')}
      ${statBox(DB.tasks.filter((t) => t.goal && t.status !== 'done').length, 'open tasks on goals',
        unlinked ? `<div class="delta flat">${unlinked} unattached</div>` : '')}
      ${statBox((DB.goals.reviews || []).length, 'weekly reviews logged')}
    </div>

    ${open.length ? HORIZONS.map(([h, label]) => {
      const list = byHorizon(h);
      if (!list.length) return '';
      const r = horizonRange(h);
      return panel(`${label} · ${r.label}`, `<div class="goals">${list.map(goalCard).join('')}</div>`, {
        sub: `${daysBetween(new Date(), r.end)} days left in the window`,
      });
    }).join('') : emptyState('No goals yet', 'Name what this year and this quarter are actually for — then hang tasks off them.', actBtn('Add a goal', 'newgoal'))}

    ${unlinked && open.length ? panel('Not serving anything', `<p class="mini" style="margin:0 0 8px">${unlinked} open task${unlinked === 1 ? '' : 's'} sit outside every goal. That is fine for errands — worth a look for anything bigger.</p>
      <div class="list">${DB.tasks.filter((t) => t.status !== 'done' && !t.goal).slice(0, 10).map((t) => `
        <div class="list-row click" data-open-task="${attr(t.id)}">
          <div class="grow"><div class="t">${esc(t.title)}</div><div class="m">${esc(faceName(t.face))}</div></div>
          ${t.due ? `<span class="pill ${dueClass(t.due)}">${esc(fmtDay(t.due))}</span>` : ''}</div>`).join('')}</div>`) : ''}

    ${done.length ? panel(`Achieved · ${done.length}`, `<div class="goals">${done.map(goalCard).join('')}</div>`) : ''}

    ${(DB.goals.reviews || []).length ? panel('Past reviews', `<div class="list">${[...DB.goals.reviews].reverse().slice(0, 12).map((rv) => `
      <div class="list-row${rv.noteId ? ' click' : ''}"${rv.noteId ? ` data-goto="shared/notes/${attr(rv.noteId)}"` : ''}>
        <div class="grow"><div class="t">Week of ${esc(fmtDate(rv.week))}</div>
          <div class="m">${rv.closed} closed · ${rv.slipped} slipped · ${rv.habitPct}% habits kept</div></div>
        ${rv.noteId ? '<span class="pill">note ↗</span>' : ''}</div>`).join('')}</div>`, { flush: true }) : ''}`;

  $('#newgoal').addEventListener('click', () => goalDialog(null));
  $('#review').addEventListener('click', () => reviewDialog());
  on('[data-act=newgoal]', 'click', () => goalDialog(null), view);
  on('[data-link]', 'click', (e, el) => { const g = goalById(el.dataset.link); if (g) linkTasksDialog(g); }, view);
  on('[data-edit]', 'click', (e, el) => { const g = goalById(el.dataset.edit); if (g) goalDialog(g); }, view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, t.face); }, view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
}
PAGES['shared/goals'] = renderGoals;

/* ---- the weekly review ---- */

/** Everything the week actually did, gathered before you write a word about it. */
function weekFacts(anchor = todayISO()) {
  const days = weekDays(anchor);
  const from = days[0], to = days[6];
  const inWeek = (iso) => iso && iso >= from && iso <= to;

  const closed = DB.tasks.filter((t) => t.status === 'done'
    && ((t.history || []).some((h) => inWeek(h.done)) || inWeek(t.due)));
  const rolled = DB.tasks.filter((t) => (t.history || []).some((h) => inWeek(h.done)));
  const slipped = DB.tasks.filter((t) => t.status !== 'done' && t.due && t.due < todayISO() && inWeek(t.due));
  const ahead = [...deadlineRows('work'), ...deadlineRows('uni')]
    .filter((d) => { const n = daysUntil(d.due); return n >= 0 && n <= 7; });

  const live = habitItems();
  const habitRows = live.map((h) => {
    const hit = days.filter((d) => d <= todayISO() && isTicked(h.id, d)).length;
    const expected = h.cadence === 'weekly' ? (Number(h.target) || 1)
      : days.filter((d) => d <= todayISO() && (!h.created || d >= h.created)).length;
    return { h, hit, expected, pct: expected ? clamp(pct(hit, expected), 0, 100) : null };
  });
  const rated = habitRows.filter((r) => r.pct != null);
  const habitPct = rated.length ? Math.round(mean(rated.map((r) => r.pct))) : 0;

  const oneOnOnes = DB.teachers.flatMap((t) => (t.entries || [])
    .filter((e) => inWeek(e.date)).map((e) => ({ t, e })));
  const spend = (ensureFinances().tx || []).filter((x) => inWeek(x.date) && x.kind !== 'transfer' && inUZS(x) < 0);
  const notes = DB.notes.filter((n) => inWeek(String(n.updated || '').slice(0, 10)));

  return { from, to, closed, rolled, slipped, ahead, habitRows, habitPct, oneOnOnes,
    spent: Math.abs(sum(spend.map(inUZS))), notes, goals: goalsOpen() };
}

function reviewDialog(anchor) {
  const f = weekFacts(anchor || todayISO());
  const prev = (DB.goals.reviews || []).slice(-1)[0];
  openDialog({
    title: `Weekly review · ${fmtDate(f.from)} → ${fmtDate(f.to)}`,
    submitLabel: 'File the review',
    wide: true,
    body: `
      <div class="stats" style="margin-bottom:12px">
        ${statBox(f.closed.length, 'closed', prev ? deltaHTML(f.closed.length, prev.closed, { p: 0 }) : '')}
        ${statBox(f.slipped.length, 'slipped', prev ? deltaHTML(f.slipped.length, prev.slipped, { p: 0, lowerIsBetter: true }) : '')}
        ${statBox(`${f.habitPct}%`, 'habits kept', prev ? deltaHTML(f.habitPct, prev.habitPct, { p: 0, unit: '%' }) : '')}
        ${statBox(f.oneOnOnes.length, '1-1 entries')}
      </div>
      ${f.closed.length ? `<p class="mini b">CLOSED</p><div class="list" style="margin-bottom:10px">${f.closed.slice(0, 12).map((t) => `
        <div class="list-row"><div class="grow"><div class="t">${esc(t.title)}</div>
          <div class="m">${esc(faceName(t.face))}${repeatOf(t) ? ' · ' + esc(repeatLabel(t)) : ''}</div></div></div>`).join('')}</div>` : ''}
      ${f.slipped.length ? `<p class="mini b">SLIPPED PAST ITS DATE</p><div class="list" style="margin-bottom:10px">${f.slipped.map((t) => `
        <div class="list-row"><div class="grow"><div class="t">${esc(t.title)}</div><div class="m">${esc(relDays(t.due))}</div></div></div>`).join('')}</div>` : ''}
      ${f.habitRows.length ? `<p class="mini b">HABITS</p><div class="list" style="margin-bottom:10px">${f.habitRows.map((r) => `
        <div class="list-row"><div class="grow"><div class="t">${esc(r.h.name)}</div>
          <div class="m">${r.hit}/${r.expected}${r.pct == null ? '' : ` · ${r.pct}%`}</div></div>
          <div style="flex:0 0 110px"><div class="bar ${r.pct >= 80 ? 'ok' : r.pct >= 50 ? 'warn' : 'bad'}"><i style="width:${r.pct || 0}%"></i></div></div></div>`).join('')}</div>` : ''}
      <label class="f"><span>What went well</span><textarea name="good" rows="3" placeholder="The week's honest wins"></textarea></label>
      <label class="f"><span>What did not</span><textarea name="bad" rows="3"></textarea></label>
      <label class="f"><span>One thing to change next week</span><input name="change" placeholder="Just one — it is the only kind that sticks"></label>
      <label class="f"><span><input type="checkbox" name="note" checked> Also file this as a note in the vault</span></label>
      <p class="mini">${f.ahead.length} deadline${f.ahead.length === 1 ? '' : 's'} in the next seven days${f.spent ? ` · ${esc(money(f.spent, 'UZS'))} spent this week` : ''}.</p>`,
    onSubmit: (data) => {
      const rv = {
        id: uid(), week: f.from, filed: todayISO(),
        closed: f.closed.length, slipped: f.slipped.length, habitPct: f.habitPct,
        good: (data.good || '').trim(), bad: (data.bad || '').trim(), change: (data.change || '').trim(),
        noteId: '',
      };
      if (data.note) {
        const body = reviewMarkdown(f, rv);
        const n = createNote({ title: `Weekly review ${f.from}`, path: 'Reviews', body });
        rv.noteId = n.id;
      }
      DB.goals.reviews = [...(DB.goals.reviews || []), rv];
      saveRender('goals');
      toast(rv.noteId ? 'Review filed, note written' : 'Review filed');
    },
  });
}

function reviewMarkdown(f, rv) {
  const line = (s) => (s ? s + '\n\n' : '');
  return `# Weekly review · ${f.from} → ${f.to}

**${f.closed.length} closed · ${f.slipped.length} slipped · ${f.habitPct}% habits kept · ${f.oneOnOnes.length} 1-1 entries**

## What went well
${line(rv.good) || '_nothing written_\n\n'}## What did not
${line(rv.bad) || '_nothing written_\n\n'}## One change next week
${line(rv.change) || '_nothing written_\n\n'}## Closed
${f.closed.length ? f.closed.map((t) => `- ${t.title}`).join('\n') : '_nothing_'}

## Slipped
${f.slipped.length ? f.slipped.map((t) => `- ${t.title} (${relDays(t.due)})`).join('\n') : '_nothing_'}

## Habits
${f.habitRows.length ? f.habitRows.map((r) => `- ${r.h.name} — ${r.hit}/${r.expected}`).join('\n') : '_none tracked_'}

## Goals in play
${f.goals.length ? f.goals.map((g) => `- ${g.title} — ${goalProgress(g).pct}%`).join('\n') : '_none_'}

## Next seven days
${f.ahead.length ? f.ahead.map((d) => `- ${d.due} · ${d.label}`).join('\n') : '_clear_'}
`;
}


/* ---- the weekly review, as a page ---------------------------------------
   The dialog files a review; this page is where you read the week first.   */

let reviewAnchor = '';
const reviewWeek = () => reviewAnchor || todayISO();
const shiftReviewWeek = (n) => { reviewAnchor = toISO(addDays(weekStart(reviewWeek()), n * 7)); render(); };

function renderReview(view) {
  const f = weekFacts(reviewWeek());
  const filed = [...(DB.goals.reviews || [])].sort((a, b) => a.week.localeCompare(b.week));
  const thisOne = filed.find((rv) => rv.week === f.from);
  const prev = filed.filter((rv) => rv.week < f.from).slice(-1)[0];
  const isNow = f.from === toISO(weekStart(todayISO()));

  topbar('Weekly review', {
    crumb: `${esc(fmtDate(f.from))} → ${esc(fmtDate(f.to))}${isNow ? ' · this week' : ''}`,
    actions: `<button class="btn ghost sm" id="wprev">←</button>
      <button class="btn ghost sm" id="wthis">This week</button>
      <button class="btn ghost sm" id="wnext"${isNow ? ' disabled' : ''}>→</button>
      <button class="btn primary" id="filereview">${thisOne ? 'File again' : 'File the review'}</button>`,
  });

  const lines = [];
  if (f.closed.length) lines.push({ kind: 'good', html: `<b>${f.closed.length}</b> closed` });
  if (f.slipped.length) lines.push({ kind: 'bad', html: `<b>${f.slipped.length}</b> slipped` });
  if (f.oneOnOnes.length) lines.push({ kind: '', html: `<b>${f.oneOnOnes.length}</b> 1-1 entries` });
  if (f.ahead.length) lines.push({ kind: 'warn', html: `<b>${f.ahead.length}</b> due in the next seven days` });
  if (!lines.length) lines.push({ kind: '', html: 'Nothing recorded for this week.' });

  const rowsOf = (list, meta) => `<div class="list">${list.map((x) => `
    <div class="list-row click" data-open-task="${attr(x.id)}">
      <div class="grow"><div class="t">${esc(x.title || x.label)}</div>
        <div class="m">${meta(x)}</div></div></div>`).join('')}</div>`;

  view.innerHTML = `
    ${hero(isNow ? 'This week' : `Week of ${fmtDate(f.from)}`,
      `${fmtDate(f.from)} → ${fmtDate(f.to)}`, lines,
      thisOne ? `<span class="pill ok">filed ${esc(fmtDay(thisOne.filed))}</span>` : '')}

    <div class="stats">
      ${statBox(f.closed.length, 'closed', prev ? deltaHTML(f.closed.length, prev.closed, { p: 0 }) : '')}
      ${statBox(f.slipped.length, 'slipped', prev ? deltaHTML(f.slipped.length, prev.slipped, { p: 0, lowerIsBetter: true }) : '')}
      ${statBox(`${f.habitPct}%`, 'habits kept', prev ? deltaHTML(f.habitPct, prev.habitPct, { p: 0, unit: '%' }) : '')}
      ${statBox(f.oneOnOnes.length, '1-1 entries')}
    </div>

    <div class="grid g-side">
      ${panel('Closed', f.closed.length
        ? rowsOf(f.closed, (t) => `${esc(faceName(t.face))}${repeatOf(t) ? ' · ' + esc(repeatLabel(t)) : ''}`)
        : `<p class="mini mut" style="margin:0">Nothing was ticked off this week.</p>`, { flush: f.closed.length > 0 })}

      ${panel('Slipped past its date', f.slipped.length
        ? rowsOf(f.slipped, (t) => `${esc(faceName(t.face))} · ${esc(relDays(t.due))}`)
        : `<p class="mini mut" style="margin:0">Nothing overran.</p>`, { flush: f.slipped.length > 0 })}
    </div>

    ${f.habitRows.length ? panel('Habits', `<div class="list">${f.habitRows.map((r) => `
      <div class="list-row"><div class="grow"><div class="t">${esc(r.h.name)}</div>
        <div class="m">${r.hit}/${r.expected}${r.pct == null ? '' : ` · ${r.pct}%`}</div></div>
        <div style="flex:0 0 120px"><div class="bar ${r.pct >= 80 ? 'ok' : r.pct >= 50 ? 'warn' : 'bad'}"><i style="width:${r.pct || 0}%"></i></div></div>
      </div>`).join('')}</div>`, { flush: true, sub: `${f.habitPct}% kept across the week` }) : ''}

    <div class="grid g-side">
      ${panel('1-1s this week', f.oneOnOnes.length ? `<div class="list">${f.oneOnOnes.map(({ t, e }) => `
        <div class="list-row click" data-teacher="${attr(t.id)}">
          <div class="grow"><div class="t trunc">${esc(e.text)}</div>
            <div class="m">${esc(t.name)} · ${esc(fmtDate(e.date))}</div></div></div>`).join('')}</div>`
        : `<p class="mini mut" style="margin:0">No 1-1 entries this week.</p>`, { flush: f.oneOnOnes.length > 0 })}

      ${panel('The next seven days', f.ahead.length ? `<div class="list">${f.ahead.map((d) => `
        <div class="list-row click" data-open-task="${attr(d.id)}">
          <div class="grow"><div class="t trunc">${esc(d.label)}</div>
            <div class="m">${d.kind === 'step' ? 'step' : 'final deadline'}</div></div>
          <span class="pill ${dueClass(d.due)}">${esc(fmtDay(d.due))}</span></div>`).join('')}</div>`
        : `<p class="mini mut" style="margin:0">Nothing due in the next seven days.</p>`, { flush: f.ahead.length > 0 })}
    </div>

    ${f.spent ? panel('Money', `<div class="list">
      <div class="list-row"><div class="grow">Spent this week</div><span class="num">${esc(money(f.spent, 'UZS'))}</span></div>
      <div class="list-row"><div class="grow">Per day</div><span class="num">${esc(money(Math.round(f.spent / 7), 'UZS'))}</span></div>
    </div>`, { flush: true }) : ''}

    ${thisOne && (thisOne.good || thisOne.bad || thisOne.change) ? panel('What you wrote', `
      ${thisOne.good ? `<p class="mini b">WENT WELL</p><p style="margin:0 0 12px;white-space:pre-wrap">${esc(thisOne.good)}</p>` : ''}
      ${thisOne.bad ? `<p class="mini b">DID NOT</p><p style="margin:0 0 12px;white-space:pre-wrap">${esc(thisOne.bad)}</p>` : ''}
      ${thisOne.change ? `<p class="mini b">ONE THING TO CHANGE</p><p style="margin:0;white-space:pre-wrap">${esc(thisOne.change)}</p>` : ''}
      ${thisOne.noteId ? `<div class="wrap" style="margin-top:12px"><button class="btn sm" data-goto="shared/notes/${attr(thisOne.noteId)}">Open the note ↗</button></div>` : ''}`) : ''}

    ${filed.length ? panel(`Filed reviews · ${filed.length}`, `<div class="list">${[...filed].reverse().slice(0, 12).map((rv) => `
      <div class="list-row click" data-week="${attr(rv.week)}">
        <div class="grow"><div class="t">Week of ${esc(fmtDate(rv.week))}</div>
          <div class="m">${rv.closed} closed · ${rv.slipped} slipped · ${rv.habitPct}% habits${rv.change ? ' · ' + esc(rv.change.slice(0, 48)) : ''}</div></div>
        ${rv.week === f.from ? '<span class="pill ok">showing</span>' : ''}</div>`).join('')}</div>`, { flush: true }) : ''}`;

  $('#wprev').addEventListener('click', () => shiftReviewWeek(-1));
  $('#wnext').addEventListener('click', () => shiftReviewWeek(1));
  $('#wthis').addEventListener('click', () => { reviewAnchor = ''; render(); });
  $('#filereview').addEventListener('click', () => reviewDialog(reviewWeek()));
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, t.face); }, view);
  on('[data-teacher]', 'click', (e, el) => go(`work/teachers/${el.dataset.teacher}`), view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
  on('[data-week]', 'click', (e, el) => { reviewAnchor = el.dataset.week; render(); }, view);
}
PAGES['shared/review'] = renderReview;
/* ------------------------------------------------------------ 9d. health log */

const healthDays = () => (DB.health.days || []).slice().sort((a, b) => a.date.localeCompare(b.date));
const healthOn = (iso) => (DB.health.days || []).find((d) => d.date === iso) || null;

/** Minutes between two clock times, treating a bedtime before midnight as the night before. */
function sleepMinutes(d) {
  if (!d || !d.bed || !d.woke) return null;
  const a = toMin(d.bed), b = toMin(d.woke);
  if (a == null || b == null) return null;
  return b >= a ? b - a : (1440 - a) + b;
}
const hhmm = (mins) => (mins == null ? '—' : `${Math.floor(mins / 60)}h ${String(Math.round(mins % 60)).padStart(2, '0')}m`);

/** One row per day, newest first, with the fields actually filled in. */
function healthDialog(existing, presetDate) {
  const d = existing || { id: uid(), date: presetDate || todayISO(), bed: '', woke: '', weight: '', workout: '', minutes: '', note: '' };
  openDialog({
    title: existing ? `Log · ${fmtDate(d.date)}` : 'Log a day',
    body: `
      <label class="f"><span>Day</span><input name="date" type="date" value="${attr(d.date)}"></label>
      <div class="row">
        <label class="f"><span>Lights out</span><input name="bed" type="time" value="${attr(d.bed || '')}"></label>
        <label class="f"><span>Woke</span><input name="woke" type="time" value="${attr(d.woke || '')}"></label>
      </div>
      <div class="row">
        <label class="f"><span>Weight (kg)</span><input name="weight" inputmode="decimal" value="${attr(d.weight || '')}" placeholder="72.4"></label>
        <label class="f"><span>Workout</span><input name="workout" value="${attr(d.workout || '')}" placeholder="Gym · push"></label>
        <label class="f"><span>Minutes</span><input name="minutes" type="number" min="0" max="600" value="${attr(d.minutes || '')}"></label>
      </div>
      <label class="f"><span>Note</span><input name="note" value="${attr(d.note || '')}" placeholder="Woke twice, room too warm"></label>
      <p class="mini">Fill in only what you know — every field is optional, and a day with nothing in it is not kept.</p>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delday">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delday', dlg);
      if (del) del.addEventListener('click', () => {
        DB.health.days = (DB.health.days || []).filter((x) => x.id !== d.id);
        close(); saveRender('health'); toast('Day removed');
      });
    },
    onSubmit: (data) => {
      const date = data.date || todayISO();
      const w = num(data.weight);
      const next = {
        ...d, date, bed: data.bed || '', woke: data.woke || '',
        weight: w == null ? '' : w, workout: data.workout.trim(),
        minutes: data.minutes === '' ? '' : clamp(Number(data.minutes) || 0, 0, 600),
        note: data.note.trim(),
      };
      const empty = !next.bed && !next.woke && next.weight === '' && !next.workout && next.minutes === '' && !next.note;
      if (empty) { toast('Nothing to log — fill in at least one field.', 'bad'); return false; }
      // One row per calendar day. Editing a day means blanks clear a field, but a
      // fresh log landing on a day that already exists only fills the gaps — it
      // must never wipe last night's sleep just because this form left it empty.
      const clash = (DB.health.days || []).find((x) => x.date === date && x.id !== d.id);
      let row = next;
      if (clash) {
        row = { ...clash, date };
        Object.keys(next).forEach((k) => {
          if (k === 'id' || k === 'date') return;
          const v = next[k];
          if (existing || !(v === '' || v == null)) row[k] = v;
        });
      }
      DB.health.days = [...(DB.health.days || []).filter((x) => x.id !== d.id && x.id !== (clash || {}).id), row];
      saveRender('health');
    },
  });
}

function renderHealth(view) {
  const days = healthDays();
  const last30 = days.filter((d) => d.date >= toISO(addDays(new Date(), -29)));
  const sleeps = last30.map(sleepMinutes).filter((v) => v != null);
  const weights = days.filter((d) => d.weight !== '' && d.weight != null);
  const lastW = weights[weights.length - 1];
  const monthAgo = weights.filter((d) => d.date <= toISO(addDays(new Date(), -30))).slice(-1)[0];
  const workouts = last30.filter((d) => d.workout);
  const thisWeek = weekDays().filter((iso) => { const h = healthOn(iso); return h && h.workout; }).length;
  const tonight = healthOn(todayISO());

  topbar('Health', { actions: `<button class="btn primary" id="newday">+ Log a day</button>` });

  const sleepSeries = last30.map((d) => ({ x: d.date, y: round((sleepMinutes(d) || 0) / 60, 2) })).filter((p) => p.y > 0);
  const weightSeries = weights.slice(-90).map((d) => ({ x: d.date, y: Number(d.weight) }));

  view.innerHTML = `
    <div class="stats">
      ${statBox(sleeps.length ? hhmm(mean(sleeps)) : '—', 'average sleep, 30 days',
        sleeps.length ? `<div class="delta flat">${sleeps.filter((m) => m < 360).length} night${sleeps.filter((m) => m < 360).length === 1 ? '' : 's'} under 6h</div>` : '')}
      ${statBox(lastW ? `${lastW.weight} kg` : '—', 'latest weight',
        lastW && monthAgo ? deltaHTML(Number(lastW.weight), Number(monthAgo.weight), { p: 1, unit: ' kg', lowerIsBetter: true }) : '')}
      ${statBox(thisWeek, 'workouts this week', `<div class="delta flat">${workouts.length} in 30 days</div>`)}
      ${statBox(days.length, 'days logged',
        tonight ? `<div class="delta up">today is in</div>` : `<div class="delta flat">today not yet</div>`)}
    </div>

    ${days.length ? `
      <div class="grid g2">
        ${panel('Sleep', sleepSeries.length > 1
          ? `<div class="chart-wrap"><canvas id="sleepchart"></canvas></div>`
          : emptyState('Not enough nights yet', 'Log lights-out and waking for a couple of days and the line appears.'), { sub: 'hours a night, last 30 days' })}
        ${panel('Weight', weightSeries.length > 1
          ? `<div class="chart-wrap"><canvas id="weightchart"></canvas></div>`
          : emptyState('Not enough readings yet', 'Two weigh-ins and this becomes a trend.'), { sub: 'kg, last 90 readings' })}
      </div>

      ${panel('The log', `<div class="list">${days.slice().reverse().slice(0, 40).map((d) => {
        const m = sleepMinutes(d);
        const short = m != null && m < 360;
        return `<div class="list-row click" data-day="${attr(d.id)}">
          <div style="flex:0 0 92px"><div class="t num">${esc(fmtDate(d.date, { day: 'numeric', month: 'short' }))}</div>
            <div class="m">${esc(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(fromISO(d.date).getDay() + 6) % 7])}</div></div>
          <div class="grow">
            <div class="t">${m != null ? `${esc(hhmm(m))} <span class="mut">${esc(d.bed)} → ${esc(d.woke)}</span>${short ? ' <span class="pill warn">short</span>' : ''}` : '<span class="mut">no sleep logged</span>'}</div>
            <div class="m">${[d.workout ? esc(d.workout) + (d.minutes ? ` · ${d.minutes}m` : '') : '', d.note ? esc(d.note) : ''].filter(Boolean).join(' · ') || '&nbsp;'}</div>
          </div>
          ${d.weight !== '' && d.weight != null ? `<span class="pill num">${esc(d.weight)} kg</span>` : ''}</div>`;
      }).join('')}</div>`, { flush: true, sub: 'click a row to edit it' })}
    ` : emptyState('Nothing logged yet', 'Sleep, weight and workouts — one row a day, only the fields you care about.', actBtn('Log today', 'newday'))}`;

  if (sleepSeries.length > 1) {
    drawChart('sleepchart', {
      type: 'line',
      data: { labels: sleepSeries.map((p) => p.x), datasets: [{
        label: 'hours', data: sleepSeries.map((p) => p.y), borderColor: PALETTE[5], backgroundColor: PALETTE[5] + '22',
        tension: 0.3, fill: true, pointRadius: 2, borderWidth: 2 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { suggestedMin: 4, suggestedMax: 10 } } },
    });
  }
  if (weightSeries.length > 1) {
    drawChart('weightchart', {
      type: 'line',
      data: { labels: weightSeries.map((p) => p.x), datasets: [{
        label: 'kg', data: weightSeries.map((p) => p.y), borderColor: PALETTE[6], backgroundColor: PALETTE[6] + '22',
        tension: 0.25, fill: true, pointRadius: 2, borderWidth: 2 }] },
      options: { plugins: { legend: { display: false } } },
    });
  }

  $('#newday').addEventListener('click', () => healthDialog(healthOn(todayISO())));
  on('[data-act=newday]', 'click', () => healthDialog(null), view);
  on('[data-day]', 'click', (e, el) => {
    const d = (DB.health.days || []).find((x) => x.id === el.dataset.day);
    if (d) healthDialog(d);
  }, view);
}
PAGES['shared/health'] = renderHealth;

/* ------------------------------------------------------------------- init */
window.addEventListener('DOMContentLoaded', boot);
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if ($('#view')) render(); }, 250);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('zen')) document.body.classList.remove('zen');
});

/* ======================================================= personal: areas */
/* The Personal face: a Today home and one page per area of life. An area owns
   tasks (face 'life', field `area`), habits and goals that point at it, plus a
   goal line, a notes field and an optional link to a page that holds its data
   (Finances for money, Health for sleep, the CAU face for the degree). */

const areaItems = () => (DB.areas && DB.areas.items) || [];
const areaById = (id) => areaItems().find((a) => a.id === id);
const AREA_ICONS = ['✈', '✎', '₮', '☾', '❋', '⚑', '✺', '◳', '✧', '♡', '◆', '☀'];
const AREA_LINKS = [
  ['', '— none —'], ['shared/finances', 'Finances'], ['shared/habits', 'Habits'], ['shared/health', 'Health'],
  ['shared/goals', 'Goals'], ['shared/calendar', 'Calendar'], ['shared/notes', 'Notes'], ['uni/overview', 'CAU'],
];

const areaTasks = (a) => DB.tasks.filter((t) => t.area === a.id);
const areaHabits = (a) => habitItems().filter((h) => h.area === a.id);
const areaGoals = (a) => goalItems().filter((g) => g.area === a.id && !g.done);

/** Open dated work in an area — task deadlines and undone steps — soonest first. */
function areaDeadlines(a) {
  const rows = [];
  areaTasks(a).filter((t) => t.status !== 'done').forEach((t) => {
    if (t.due) rows.push({ id: t.id, label: t.title, due: t.due, kind: 'task', task: t });
    (t.steps || []).forEach((st) => {
      if (st.due && !st.done) rows.push({ id: t.id, label: `${t.title} › ${st.text}`, due: st.due, kind: 'step', task: t });
    });
  });
  return rows.sort((x, y) => x.due.localeCompare(y.due));
}

function areaState(a) {
  const tasks = areaTasks(a);
  const open = tasks.filter((t) => t.status !== 'done');
  const done = tasks.filter((t) => t.status === 'done').length + sum(tasks.map((t) => (t.history || []).length));
  const total = tasks.length + sum(tasks.map((t) => (t.history || []).length));
  const dl = areaDeadlines(a);
  const next = dl[0] || null;
  const overdue = dl.filter((d) => daysUntil(d.due) < 0);
  const habits = areaHabits(a);
  const habitsDone = habits.filter((h) => isTicked(h.id, todayISO())).length;
  let status;
  if (a.paused) status = { label: a.pauseUntil ? `Paused until ${fmtDate(a.pauseUntil, { day: 'numeric', month: 'short' })}` : 'Paused', cls: '' };
  else if (overdue.length) status = { label: `${overdue.length} overdue`, cls: 'bad' };
  else if (next && daysUntil(next.due) <= 7) status = { label: 'Due soon', cls: 'warn' };
  else if (open.length || habits.length) status = { label: 'On track', cls: 'ok' };
  else status = { label: 'Nothing planned', cls: '' };
  const nextOpen = next ? next.label : (open[0] ? open[0].title : (habits[0] ? habits[0].name : ''));
  let progress = null, progressText = '';
  if (total) { progress = done / total; progressText = `${done}/${total} tasks`; }
  else if (habits.length) { progress = habitsDone / habits.length; progressText = `${habitsDone}/${habits.length} habits today`; }
  return { open, done, total, next, overdue, habits, habitsDone, status, nextOpen, progress, progressText, dl };
}

function renderLifeNav(r) {
  const navArea = r.face === 'life' && r.page === 'area' ? r.param : '';
  const link = (hash, ico, label, current, meta = '', dot = '') => `<a class="navlink" href="${href(hash)}"${current ? ' aria-current="page"' : ''}>
      <span class="ico">${dot || ico}</span><span class="trunc">${esc(label)}</span>${meta ? `<span class="badge">${esc(meta)}</span>` : ''}</a>`;
  const areas = areaItems().map((a) => {
    const st = areaState(a);
    const dot = `<span class="adot ${a.paused ? 'idle' : st.status.cls}" aria-hidden="true"></span>`;
    const meta = a.paused ? '' : st.next ? (daysUntil(st.next.due) < 0 ? 'late' : `${daysUntil(st.next.due)}d`) : '';
    return link(`life/area/${a.id}`, a.ico, a.name, navArea === a.id, meta, dot);
  }).join('');
  $('#nav').innerHTML =
    `<div class="navgroup">Personal</div>` +
    link('life/home', '◈', 'Today', r.face === 'life' && r.page === 'home') +
    `<div class="navgroup">Areas</div>` +
    (areas || `<div class="mini" style="padding:4px 10px">No areas yet</div>`) +
    `<a class="navlink" href="#" data-newarea><span class="ico">+</span>New area</a>` +
    `<div class="navgroup">Everywhere</div>` +
    NAV.shared.filter((p) => p.id !== 'today').map((p) => link(`shared/${p.id}`, p.ico, p.label, r.face === 'shared' && r.page === p.id)).join('');
  const na = $('[data-newarea]', $('#nav'));
  if (na) na.addEventListener('click', (e) => { e.preventDefault(); areaDialog(null); });

  const mob = [{ face: 'life', id: 'home', ico: '◈', label: 'Today' }, { face: 'life', id: 'area', ico: '◫', label: 'Areas' },
    { face: 'shared', id: 'calendar', ico: '▣', label: 'Calendar' }, { face: 'shared', id: 'habits', ico: '✓', label: 'Habits' },
    { face: 'shared', id: 'finances', ico: '₮', label: 'Money' }];
  $('#mobilebar').innerHTML = mob.map((p) => {
    const active = r.face === p.face && r.page === p.id;
    return `<a href="${href(`${p.face}/${p.id}`)}"${active ? ' aria-current="page"' : ''}><span class="ico">${p.ico}</span>${esc(p.label)}</a>`;
  }).join('');
}

function areaDialog(existing) {
  const a = existing || { id: uid(), name: '', ico: AREA_ICONS[areaItems().length % AREA_ICONS.length], goal: '', link: '', paused: false, pauseUntil: '', notes: '' };
  openDialog({
    title: existing ? 'Edit area' : 'New area',
    body: `
      <label class="f"><span>Area</span><input name="name" value="${attr(a.name)}" placeholder="e.g. Study abroad 2027"></label>
      <label class="f"><span>Goal for this area</span><input name="goal" value="${attr(a.goal || '')}" placeholder="What does good look like here"></label>
      <div class="row">
        <label class="f"><span>Icon</span><select name="ico">${AREA_ICONS.map((i) => `<option value="${i}"${a.ico === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label>
        <label class="f"><span>Its data lives on</span><select name="link">${AREA_LINKS.map(([v, l]) => `<option value="${v}"${(a.link || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <label class="f"><span><input type="checkbox" name="paused"${a.paused ? ' checked' : ''}> Paused for now</span></label>
        <label class="f"><span>Restart on (optional)</span><input name="pauseUntil" type="date" value="${attr(a.pauseUntil || '')}"></label>
      </div>`,
    extraFooter: existing ? `<button type="button" class="btn danger left" id="delarea">Delete</button>` : '',
    onOpen: (dlg, close) => {
      const del = $('#delarea', dlg);
      if (del) del.addEventListener('click', () => {
        const n = areaTasks(a).length;
        confirmDialog('Delete area', `“${a.name}” goes. ${n ? `Its ${n} task${n === 1 ? '' : 's'} stay, without an area.` : 'It has no tasks.'}`, () => {
          DB.areas.items = areaItems().filter((x) => x.id !== a.id);
          DB.tasks.forEach((t) => { if (t.area === a.id) t.area = ''; });
          habitItems(true).forEach((h) => { if (h.area === a.id) h.area = ''; });
          goalItems().forEach((g) => { if (g.area === a.id) g.area = ''; });
          close(); save('areas', 'tasks', 'habits', 'goals'); go('life/home'); render(); toast('Area deleted');
        });
      });
    },
    onSubmit: (data) => {
      const name = data.name.trim();
      if (!name) { toast('An area needs a name.', 'bad'); return false; }
      Object.assign(a, { name, goal: data.goal.trim(), ico: data.ico, link: data.link || '', paused: !!data.paused, pauseUntil: data.pauseUntil || '' });
      if (!existing) DB.areas.items.push(a);
      save('areas');
      if (!existing) go(`life/area/${a.id}`);
      render();
    },
  });
}

/** One click sets up the nine areas from the December plan, with their first tasks and habits. */
function seedAreas() {
  const mk = (name, ico, goal, extra = {}) => ({ id: uid(), name, ico, goal, link: '', paused: false, pauseUntil: '', notes: '', ...extra });
  const A = {
    abroad: mk('Study abroad 2027', '✈', 'An admission offer with a scholarship, starting September 2027',
      { notes: 'Italy needs the full CAU first year with every exam passed.\nTsinghua is closed for winter break Jan 21 – Feb 17: submit before.\nStipendium Hungaricum closes Jan 15 at 14:00 CET (18:00 Tashkent).' }),
    cau: mk('CAU & scholarship', '✎', 'Finish the first year cleanly and settle the scholarship', { link: 'uni/overview',
      notes: 'Scholarship kept: finish year 1 at no cost.\nLost, Italy still on the list: pay the 40 mln UZS and pass every exam.\nLost, Italy dropped: don’t pay; ask CAU about academic leave.' }),
    money: mk('Money', '₮', 'Spend on purpose, save first', { link: 'shared/finances',
      notes: 'Payday: move 20–30% to savings first.\n48-hour rule for non-essential purchases.\nBus by default, taxi only when late.' }),
    sleep: mk('Sleep & health', '☾', 'Up at 09:00, in bed by 01:00', { link: 'shared/health' }),
    self: mk('Self-development', '❋', 'Read daily, learn on the commute, less scrolling', { link: 'shared/habits' }),
    startup: mk('Startup', '⚑', 'Keep it moving at 5 hours a week until applications are done'),
    brand: mk('Personal brand', '✺', 'Restart content in March', { paused: true, pauseUntil: '2027-03-01' }),
    shop: mk('Shopping & life admin', '◳', 'Buy what is planned, nothing on impulse'),
    explore: mk('Exploring & free time', '✧', 'One new place every month'),
    family: mk('Relationships & family', '♡', 'Time and attention for the people who matter', { notes: 'Private notes.' }),
  };
  const t = (area, title, due, extra = {}) => ({ id: uid(), face: 'life', title, due, link: '', notes: '', course: '', app: '', area: area.id,
    status: 'todo', progress: 0, steps: [], goal: '', project: '', repeat: null, ...extra });
  const tasks = [
    t(A.abroad, 'Check Hong Kong application status', '2026-12-23'),
    t(A.abroad, 'Register for the January CSCA sitting (csca.cn)', '2026-12-28'),
    t(A.abroad, 'Italy: shortlist 2–3 universities (only if the CAU year is secured)', '2027-01-05'),
    t(A.abroad, 'Shortlist 2–3 more Chinese CSC universities', '2027-01-10'),
    t(A.abroad, 'Submit Stipendium Hungaricum', '2027-01-15', { notes: 'Deadline 15 Jan 2027, 14:00 CET = 18:00 Tashkent.' }),
    t(A.abroad, 'Submit Tsinghua (round 2)', '2027-01-20', { notes: 'Round 2 closes Feb 28. Winter break Jan 21 – Feb 17, so submit before it.' }),
    t(A.abroad, 'Draft Türkiye Bursları motivation essay', '2027-01-31'),
    t(A.abroad, 'Submit Türkiye Bursları', '2027-02-10', { notes: 'Window 10 Jan – 20 Feb 2027. Confirm on the official site.' }),
    t(A.cau, 'Final exam, 10:00–11:30', '2026-12-21'),
    t(A.cau, 'Decide on the scholarship once results are out', ''),
    t(A.money, 'Set up Card, Cash and Savings accounts', '2026-12-22'),
    t(A.money, 'Set category budgets after 30 days of tracking', '2027-01-21'),
    t(A.startup, 'Startup work block', '2026-12-19', { repeat: { every: 'week', interval: 1, dom: 0 }, notes: 'Sat 10:00–12:00 and Sun 11:00–14:00.' }),
    t(A.brand, 'Restart content', '2027-03-01'),
    t(A.explore, 'Visit one new place', '2026-12-27', { repeat: { every: 'month', interval: 1, dom: 27 } }),
    t(A.self, 'Weekly review, Sunday 10:00', '2026-12-20', { repeat: { every: 'week', interval: 1, dom: 0 }, notes: 'Progress in every area, spending, application statuses, next week\u2019s top 3. Use the Review page.' }),
  ];
  const hb = (area, name) => ({ id: uid(), name, cadence: 'daily', target: 7, created: todayISO(), archived: false, area: area.id });
  const habits = [
    hb(A.sleep, 'Up at 09:00'), hb(A.sleep, 'In bed by 01:00'),
    hb(A.self, 'Read 20 minutes'), hb(A.self, 'No phone for the first 30 minutes'), hb(A.self, 'Language practice on the bus'),
    hb(A.money, 'Log today’s spending'),
  ];
  DB.areas.items.push(...Object.values(A));
  DB.tasks.push(...tasks);
  const have = new Set(habitItems(true).map((h) => norm(h.name)));
  DB.habits.items.push(...habits.filter((h) => !have.has(norm(h.name))));
  // money: three accounts and an application fund, skipping any that already exist
  const fin = ensureFinances();
  const accNames = new Set(fin.accounts.map((x) => norm(x.name)));
  const savings = { id: uid(), name: 'Savings', currency: 'UZS', opening: 0, archived: false };
  [{ id: uid(), name: 'Card', currency: 'UZS', opening: 0, archived: false },
    { id: uid(), name: 'Cash', currency: 'UZS', opening: 0, archived: false }, savings]
    .forEach((acc) => { if (!accNames.has(norm(acc.name))) fin.accounts.push(acc); });
  if (!fin.goals.some((g) => norm(g.name) === 'application fund')) {
    const sv = fin.accounts.find((x) => norm(x.name) === 'savings');
    fin.goals.push({ id: uid(), name: 'Application fund', target: '', accountId: sv ? sv.id : '', saved: 0, due: '', note: 'Application fees, translations, CSCA. Target to decide.' });
  }
  save('areas', 'tasks', 'habits', 'finances');
  render();
  toast('Ten areas set up with their first tasks, habits and money accounts');
}

function completeTask(t) {
  if (repeatOf(t)) { rollRepeat(t); toast(`Done — next one ${fmtDay(t.due).toLowerCase()}`); }
  else { t.status = 'done'; t.doneOn = todayISO(); }
  saveRender('tasks');
}

function habitTickRow(h, iso) {
  const on = isTicked(h.id, iso);
  return `<div class="hrow">
    <button class="btn ${on ? 'primary' : ''} sm" data-tick="${attr(h.id)}" data-date="${iso}" style="flex:0 0 auto" aria-label="${on ? 'Untick' : 'Tick'} ${attr(h.name)}">${on ? '✓' : '○'}</button>
    <div class="hmain"><div class="hname${on ? ' done-text' : ''}">${esc(h.name)}</div>
      <div class="mini">${h.cadence === 'weekly' ? `${weekCount(h, iso)}/${Number(h.target) || 1} this week` : (streak(h) ? `${streak(h)}-day streak` : 'no streak yet')}</div></div>
  </div>`;
}

function areaRowHTML(a) {
  const st = areaState(a);
  const pctv = st.progress == null ? null : Math.round(st.progress * 100);
  return `<tr class="click${a.paused ? ' dim' : ''}" data-goto="life/area/${attr(a.id)}">
    <td><a class="arealink" href="${href(`life/area/${a.id}`)}"><span class="aico">${esc(a.ico)}</span>${esc(a.name)}</a></td>
    <td><span class="pill ${st.status.cls}">${esc(st.status.label)}</span></td>
    <td class="muted">${esc(st.nextOpen || '—')}</td>
    <td class="n">${st.next ? `<span class="${dueClass(st.next.due)}">${esc(fmtDate(st.next.due, { day: 'numeric', month: 'short' }))}</span>` : '—'}</td>
    <td>${pctv == null ? '<span class="mini">—</span>' : `<div class="bar" style="max-width:120px"><i style="width:${pctv}%"></i></div><div class="mini">${esc(st.progressText)}</div>`}</td>
  </tr>`;
}

function renderLifeHome(view) {
  const iso = todayISO();
  const now = new Date();
  const areas = areaItems();
  const live = habitItems();
  const doneHabits = live.filter((h) => isTicked(h.id, iso));
  const deadlines = FACE_IDS.flatMap((f) => deadlineRows(f).map((d) => ({ ...d, face: f })));
  const overdue = deadlines.filter((d) => daysUntil(d.due) < 0);
  const today = deadlines.filter((d) => daysUntil(d.due) === 0);
  const ahead = deadlines.filter((d) => daysUntil(d.due) > 0);
  const ne = nextExam();
  const classes = classesToday(iso);

  const lines = [];
  if (overdue.length) lines.push({ kind: 'bad', html: `<b>${overdue.length}</b> overdue` });
  if (today.length) lines.push({ kind: 'warn', html: `<b>${today.length}</b> due today` });
  if (live.length) lines.push({ kind: '', html: `<b>${doneHabits.length}/${live.length}</b> habits done` });
  if (ahead[0]) lines.push({ kind: daysUntil(ahead[0].due) <= 7 ? 'warn' : '', html: `next: ${esc(ahead[0].label)} <b>${esc(relDays(ahead[0].due))}</b>` });
  if (!lines.length) lines.push({ kind: 'good', html: 'Nothing owed, nothing overdue.' });

  topbar(' ');
  $('#topbar').innerHTML = '';

  const dlRow = (d) => `<div class="list-row click" data-open-task="${attr(d.id)}" data-face="${attr(d.face)}">
    <div class="grow"><div class="t">${esc(d.label)}</div>
      <div class="m">${esc(d.face === 'life' ? ((areaById((taskById(d.id) || {}).area) || {}).name || 'Personal') : faceName(d.face))}</div></div>
    <span class="pill ${dueClass(d.due)}">${esc(fmtDay(d.due))}</span></div>`;

  const chips = [...ahead.slice(0, 4).map((d) => ({ n: daysUntil(d.due), label: d.label, date: d.due, id: d.id, face: d.face }))];
  if (ne && daysUntil(ne.date) >= 0 && chips.length < 4) chips.push({ n: daysUntil(ne.date), label: `${ne.course} exam`, date: ne.date });
  chips.sort((x, y) => x.n - y.n);

  view.innerHTML = `
    ${hero(greeting(), now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), lines,
      `${actBtn('+ Task', 'newtask')}${actBtn('Daily note', 'daily')}${actBtn('Weekly review', 'review')}`)}

    <div class="grid g-side">
      ${panel("Today's plan", (overdue.length || today.length || classes.length)
        ? `<div class="list">${[...overdue, ...today].map(dlRow).join('')}${classes.map((s) => `<div class="list-row click" data-goto="uni/courses/${attr(s.courseId)}">
            <div class="grow"><div class="t">${esc(courseName(s.courseId) || 'Class')}</div><div class="m">CAU · ${esc(titleCase(s.type || 'class'))}</div></div>
            <span class="pill num">${esc(s.start)}–${esc(s.end)}</span></div>`).join('')}</div>`
        : emptyState('Nothing due today', 'Overdue work and today’s deadlines land here first.', actBtn('Add a task', 'newtask')), { flush: true })}
      ${panel(`Habits · ${doneHabits.length} of ${live.length}`, live.length
        ? `<div class="hlist">${live.map((h) => habitTickRow(h, iso)).join('')}</div>`
        : emptyState('No habits yet', 'Add the few things you want on autopilot.', actBtn('Add a habit', 'habits')), { flush: true })}
    </div>

    ${chips.length ? `<div class="countdowns">${chips.map((c) => `<button class="cd${c.n <= 7 ? ' soon' : ''}"${c.id ? ` data-open-task="${attr(c.id)}" data-face="${attr(c.face)}"` : ''}>
        <span class="cd-n">${c.n === 0 ? 'today' : `${c.n}d`}</span><span class="cd-l trunc">${esc(c.label)}</span><span class="cd-d">${esc(fmtDate(c.date, { day: 'numeric', month: 'short' }))}</span></button>`).join('')}</div>` : ''}

    ${panel('All areas', areas.length ? `<div class="tblwrap"><table class="data areas">
        <thead><tr><th style="width:26%">Area</th><th style="width:16%">Status</th><th style="width:32%">Next step</th><th class="n" style="width:10%">Due</th><th style="width:16%">Progress</th></tr></thead>
        <tbody>${areas.map(areaRowHTML).join('')}</tbody></table></div>`
      : emptyState('No areas yet', 'Split life into areas — each gets its own page with tasks, dates, habits and notes.',
        `<button class="btn sm primary" data-act="seed">Set up my areas</button> <button class="btn sm" data-act="newarea">+ New area</button>`),
      { flush: true, sub: areas.length ? 'open a row to see everything in that area' : '', actions: areas.length ? `<button class="btn sm ghost" data-act="newarea">+ Area</button>` : '' })}`;

  const acts = {
    newtask: () => taskDialog(null, 'life'),
    daily: openDailyNote,
    review: () => go('shared/review'),
    habits: () => go('shared/habits'),
    seed: seedAreas,
    newarea: () => areaDialog(null),
  };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-goto]', 'click', (e, el) => { if (e.target.closest('a')) return; go(el.dataset.goto); }, view);
  on('[data-tick]', 'click', (e, el) => { toggleTick(el.dataset.tick, el.dataset.date); render(); }, view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, el.dataset.face || t.face); }, view);
}
PAGES['life/home'] = renderLifeHome;

function renderAreaPage(view, r) {
  const a = areaById(r.param);
  if (!a) {
    const areas = areaItems();
    topbar('Areas', { actions: `<button class="btn primary" id="newarea">+ New area</button>` });
    view.innerHTML = areas.length ? panel('All areas', `<div class="list">${areas.map((x) => {
      const st = areaState(x);
      return `<div class="list-row click" data-goto="life/area/${attr(x.id)}"><span class="aico">${esc(x.ico)}</span>
        <div class="grow"><div class="t">${esc(x.name)}</div><div class="m">${esc(st.nextOpen || x.goal || '')}</div></div>
        <span class="pill ${st.status.cls}">${esc(st.status.label)}</span></div>`;
    }).join('')}</div>`, { flush: true })
      : emptyState('No areas yet', 'Start from the plan or add your own.', `<button class="btn sm primary" data-act="seed">Set up my areas</button>`);
    $('#newarea').addEventListener('click', () => areaDialog(null));
    on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
    on('[data-act=seed]', 'click', seedAreas, view);
    return;
  }
  const st = areaState(a);
  const iso = todayISO();
  const week = st.open.filter((t) => !t.due || daysUntil(t.due) <= 7)
    .sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'));
  const goals = areaGoals(a);
  const finished = areaTasks(a).filter((t) => t.status === 'done').sort((x, y) => String(y.doneOn || '').localeCompare(String(x.doneOn || ''))).slice(0, 8);
  const linkLabel = (AREA_LINKS.find(([v]) => v === a.link) || ['', ''])[1];

  const lines = [{ kind: st.status.cls === 'ok' ? 'good' : st.status.cls, html: esc(st.status.label) }];
  if (st.next) lines.push({ kind: daysUntil(st.next.due) <= 7 ? 'warn' : '', html: `next: ${esc(st.next.label)} <b>${esc(relDays(st.next.due))}</b>` });

  topbar(' ');
  $('#topbar').innerHTML = '';

  const statusPill = (d) => {
    const n = daysUntil(d.due);
    if (n < 0) return '<span class="pill bad">Overdue</span>';
    if (n <= 7) return '<span class="pill warn">Due soon</span>';
    return d.task.status === 'doing' ? '<span class="pill accent">Doing</span>' : '<span class="pill">To do</span>';
  };

  view.innerHTML = `
    ${hero(a.name, a.goal ? `Goal · ${a.goal}` : 'Area', lines,
      `${actBtn('+ Task', 'newtask')}${a.link ? `<button class="btn sm" data-goto="${attr(a.link)}">Open ${esc(linkLabel)} →</button>` : ''}${actBtn('Edit area', 'edit')}`)}

    <div class="stats">
      ${statBox(st.total ? `${st.done} of ${st.total}` : '—', 'tasks done')}
      ${statBox(st.next ? (daysUntil(st.next.due) < 0 ? `${-daysUntil(st.next.due)}d late` : `${daysUntil(st.next.due)}d`) : '—', 'to the next deadline',
        st.next ? `<div class="delta flat">${esc(fmtDate(st.next.due, { day: 'numeric', month: 'short' }))}</div>` : '')}
      ${statBox(st.open.length, 'open tasks')}
      ${st.habits.length ? statBox(`${st.habitsDone}/${st.habits.length}`, 'habits today') : statBox(goals.length, 'open goals')}
    </div>

    <div class="grid g-side">
      ${panel('Deadlines', st.dl.length ? `<div class="tblwrap"><table class="data">
          <thead><tr><th class="n" style="width:16%">Date</th><th style="width:64%">Task</th><th style="width:20%">Status</th></tr></thead>
          <tbody>${st.dl.map((d) => {
            const ns = nextStep(d.task);
            return `<tr class="click" data-open-task="${attr(d.id)}">
              <td class="n"><span class="${dueClass(d.due)}">${esc(fmtDate(d.due, { day: 'numeric', month: 'short' }))}</span></td>
              <td>${esc(d.label)}${repeatOf(d.task) ? ' <span class="mini">↻</span>' : ''}
                ${ns && d.kind === 'task' ? `<div class="mini">next: ${esc(ns.text)}</div>` : d.task.notes ? `<div class="mini">${esc(d.task.notes.split('\n')[0])}</div>` : ''}</td>
              <td>${statusPill(d)}</td></tr>`;
          }).join('')}</tbody></table></div>`
        : emptyState('No dated tasks', 'Give a task a deadline and it lands here, soonest first.', actBtn('Add a task', 'newtask')), { flush: true })}

      <div style="display:grid;gap:14px;align-content:start">
        ${panel('This week', week.length ? `<div class="list">${week.map((t) => `<div class="list-row">
            <input type="checkbox" class="tickbox" data-done="${attr(t.id)}" aria-label="Mark “${attr(t.title)}” done">
            <div class="grow click" data-open-task="${attr(t.id)}"><div class="t">${esc(t.title)}</div>
              <div class="m">${t.due ? esc(fmtDay(t.due)) : 'no date'}${repeatOf(t) ? ' · ↻ ' + esc(repeatLabel(t)) : ''}</div></div></div>`).join('')}</div>`
          : `<p class="mini" style="padding:10px 0">Nothing due in the next seven days.</p>`, { flush: true })}
        ${st.habits.length ? panel('Habits', `<div class="hlist">${st.habits.map((h) => habitTickRow(h, iso)).join('')}</div>`, { flush: true }) : ''}
      </div>
    </div>

    <div class="grid g-side">
      ${panel('Notes', `<textarea class="areanotes" id="areanotes" rows="7" placeholder="Decisions, links, things to remember about this area">${esc(a.notes || '')}</textarea>
        <div class="mini" id="notesaved" style="margin-top:6px">Saved automatically.</div>`)}
      <div style="display:grid;gap:14px;align-content:start">
        ${goals.length ? panel('Goals', `<div class="list">${goals.map((g) => { const gp = goalProgress(g); return `<div class="list-row click" data-goto="shared/goals">
            <div class="grow"><div class="t">${esc(g.title)}</div><div class="bar" style="margin-top:6px"><i style="width:${gp.pct}%"></i></div></div>
            <span class="pill num">${gp.pct}%</span></div>`; }).join('')}</div>`, { flush: true }) : ''}
        ${finished.length ? panel(`Done · ${st.done}`, `<div class="list">${finished.map((t) => `<div class="list-row click" data-open-task="${attr(t.id)}">
            <div class="grow"><div class="t done-text">${esc(t.title)}</div>${t.doneOn ? `<div class="m">${esc(fmtDate(t.doneOn, { day: 'numeric', month: 'short' }))}</div>` : ''}</div></div>`).join('')}</div>`, { flush: true }) : ''}
      </div>
    </div>`;

  const acts = { newtask: () => taskDialog(null, 'life', '', '', a.id), edit: () => areaDialog(a) };
  on('[data-act]', 'click', (e, el) => { const fn = acts[el.dataset.act]; if (fn) fn(); }, view);
  on('[data-goto]', 'click', (e, el) => go(el.dataset.goto), view);
  on('[data-tick]', 'click', (e, el) => { toggleTick(el.dataset.tick, el.dataset.date); render(); }, view);
  on('[data-open-task]', 'click', (e, el) => { const t = taskById(el.dataset.openTask); if (t) taskDialog(t, t.face); }, view);
  on('[data-done]', 'change', (e, el) => { const t = taskById(el.dataset.done); if (t) completeTask(t); }, view);
  const ta = $('#areanotes', view);
  let timer = null;
  ta.addEventListener('input', () => {
    a.notes = ta.value;
    $('#notesaved', view).textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(() => { saveCollection('areas'); $('#notesaved', view).textContent = 'Saved.'; }, 600);
  });
}
PAGES['life/area'] = renderAreaPage;

/* ========================================================= command palette */
/* ⌘K / Ctrl+K. Everything on the desk reachable in two keystrokes. */

function paletteItems() {
  const items = [];
  const add = (kind, label, sub, run, weight = 0) => items.push({ kind, label, sub, run, weight });

  // actions first — they are what you reach for mid-thought
  add('action', 'New task · personal', 'A task in one of your areas', () => taskDialog(null, 'life'), 5);
  areaItems().forEach((a) => add('area', a.name, 'area', () => go(`life/area/${a.id}`), 3));
  add('action', 'New task · university', 'Kanban card on the CAU face', () => taskDialog(null, 'uni'), 5);
  add('action', 'New application', 'A university or a scholarship', () => appDialog(null), 5);
  add('action', 'Quick note', 'One textarea, files into the vault', quickNoteDialog, 5);
  add('action', 'Add transaction', 'Money in or out', () => { go('shared/finances'); setTimeout(() => txDialog(null), 60); }, 5);
  add('action', 'Tick a habit', 'Today\u2019s baseline', () => go('shared/today'), 5);
  add('action', 'New habit', 'Something to do without deciding', () => habitDialog(null), 4);
  add('action', 'New goal', 'Year, quarter or month', () => goalDialog(null), 4);
  add('action', 'Weekly review', 'What closed, what slipped, what next', () => { go('shared/goals'); setTimeout(reviewDialog, 60); }, 4);
  add('action', 'Daily note', 'Today\u2019s page in the vault', openDailyNote, 4);
  add('action', 'Log sleep or weight', 'Today\u2019s row in the health log', () => healthDialog(healthOn(todayISO())), 4);
  add('action', 'New savings goal', 'A pot with a target', () => { go('shared/finances'); setTimeout(() => savingsDialog(null), 60); }, 4);
  add('action', 'New essay', 'A prompt you have to answer', () => essayDialog(null), 4);
  add('action', 'New recommender', 'Someone writing you a letter', () => recDialog(null), 4);
  add('action', 'Add a test score', 'IELTS, SAT, whatever they ask for', () => testDialog(null), 4);
  add('action', 'Log a 1-1', 'Open a teacher journal', () => go('work/teachers'), 4);
  add('action', 'Record a CSS rate', 'One figure per teacher per month', () => cssDialog(null), 5);
  add('action', 'Record an exam result', 'Sat, passed, retaking', () => examResultDialog(null), 4);
  add('action', 'Class observation', 'Schedule one or write one up', () => observationDialog(null), 4);
  add('action', 'Add a group', 'The department register', () => groupDialog(null), 3);
  add('action', 'Upload a CSV', 'Exam export or the quality survey', () => go('work/reports'), 4);
  add('action', 'Course files', 'The shelf on a course page', () => go('uni/courses'), 4);

  // pages
  Object.entries(NAV).forEach(([face, pages]) => pages.forEach((p) => {
    const where = face === 'shared' ? 'Everywhere' : faceName(face);
    add('page', p.label, where, () => go(`${face}/${p.id}`), 3);
  }));

  // the things themselves
  DB.teachers.forEach((t) => add('teacher', t.name, t.left ? 'former teacher' : (t.teaches || 'teacher'), () => go(`work/teachers/${t.id}`), 2));
  DB.tasks.filter((t) => t.status !== 'done').forEach((t) =>
    add('task', t.title, `${faceName(t.face)} task${t.due ? ' · ' + relDays(t.due) : ''}`, () => taskDialog(t, t.face), 2));
  goalItems().forEach((g) => add('goal', g.title, `${g.horizon} goal · ${goalProgress(g).pct}%`, () => { go('shared/goals'); setTimeout(() => goalDialog(g), 60); }, 2));
  habitItems().forEach((h) => add('habit', h.name, h.cadence === 'weekly' ? `${Number(h.target) || 1}× a week` : 'daily habit', () => go('shared/habits'), 2));
  (DB.uni.courses || []).forEach((c) => add('course', c.name, c.code || 'course', () => go(`uni/courses/${c.id}`), 2));
  uniFiles().forEach((f) => add('file', f.name, `${courseName(f.courseId) || 'course'}${folderById(f.folderId) ? ' · ' + folderById(f.folderId).name : ''}`, () => openCourseFile(f), 1));
  DB.projects.forEach((pr) => add('project', pr.name, `${projectStatusLabel(pr.status)}${pr.due ? ' · ' + relDays(pr.due) : ''}`, () => go(`work/projects/${pr.id}`), 2));
  DB.meetings.forEach((m) => add('meeting', m.title || meetingKindLabel(m.kind), `${meetingKindLabel(m.kind)} · ${fmtDate(m.date)}`, () => go(`work/meetings/${m.id}`), 2));
  DB.notes.forEach((n) => add('note', n.title, n.path || 'vault root', () => go(`shared/notes/${n.id}`), 1));
  DB.datasets.forEach((d) => add('report', d.name, `${d.kind} · ${d.rows.length} rows`, () => go(`work/reports/${d.id}`), 1));

  return items;
}

/** Subsequence match, so "lnalg" finds "Linear Algebra". */
function fuzzyScore(needle, hay) {
  const n = norm(needle), h = norm(hay);
  if (!n) return 0.001;
  if (h.startsWith(n)) return 100 - h.length * 0.01;
  const at = h.indexOf(n);
  if (at >= 0) return 60 - at - h.length * 0.01;
  let i = 0, score = 0, streak = 0;
  for (const ch of h) {
    if (ch === n[i]) { i++; streak++; score += 1 + streak; }
    else streak = 0;
    if (i === n.length) break;
  }
  return i === n.length ? score * 0.4 : -1;
}

const KIND_ICON = { action: '⌁', page: '◇', teacher: '☺', task: '▤', course: '❐', note: '✦', report: '▦', goal: '◎', habit: '✓', app: '⌸', essay: '✑', rec: '☏', file: '▭' };

let paletteOpen = false;
function openPalette(prefill = '') {
  if (paletteOpen) return;
  paletteOpen = true;
  $$('dialog.palette').forEach((d) => d.remove()); // never let one accumulate
  const all = paletteItems();
  const dlg = document.createElement('dialog');
  dlg.className = 'palette';
  dlg.innerHTML = `<div class="pal-in">
      <input id="palq" placeholder="Search teachers, tasks, notes, courses — or type an action" autocomplete="off" value="${attr(prefill)}">
      <div id="palres" class="pal-res"></div>
      <div class="pal-foot"><span>↑↓ move</span><span>↵ open</span><span>esc close</span></div>
    </div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => { paletteOpen = false; dlg.remove(); });

  const input = $('#palq', dlg);
  const res = $('#palres', dlg);
  let matches = [];
  let cursor = 0;

  const draw = () => {
    const q = input.value.trim();
    matches = all
      .map((it) => {
        // the weight only ranks genuine matches — it must never rescue a non-match
        const base = Math.max(fuzzyScore(q, it.label), fuzzyScore(q, it.sub) * 0.5);
        return { it, s: base > 0 ? base + it.weight : -1 };
      })
      .filter((m) => m.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 40)
      .map((m) => m.it);
    cursor = 0;
    res.innerHTML = matches.length
      ? matches.map((m, i) => `<div class="pal-row${i === 0 ? ' on' : ''}" data-i="${i}">
          <span class="pal-ico">${KIND_ICON[m.kind] || '·'}</span>
          <span class="pal-label">${esc(m.label)}</span>
          <span class="pal-sub">${esc(m.sub)}</span></div>`).join('')
      : `<div class="pal-empty">Nothing matches “${esc(q)}”. Try fewer letters.</div>`;
  };
  const move = (by) => {
    if (!matches.length) return;
    cursor = (cursor + by + matches.length) % matches.length;
    $$('.pal-row', res).forEach((r, i) => r.classList.toggle('on', i === cursor));
    const on = $('.pal-row.on', res);
    if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => {
    const item = matches[i];
    if (!item) return;
    dlg.close();
    setTimeout(() => item.run(), 10);
  };

  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); run(cursor); }
  });
  res.addEventListener('click', (e) => {
    const row = e.target.closest('[data-i]');
    if (row) run(Number(row.dataset.i));
  });

  draw();
  dlg.showModal();
  input.focus();
  input.select();
}

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
  }
});
