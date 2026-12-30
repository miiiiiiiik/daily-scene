/* 하루 한 장면 — 화면과 저장.
   글은 하나마다 localStorage 키 하나(daily-scene:e:<id>)로 두어, 글자를 칠 때마다 그 글만 바로 저장한다.
   GitHub에는 달마다 파일 하나(data/2026-12.json)와 data/profile.json(내 인물, 설정)으로 모아 올린다. */
(() => {
const C = window.DSCore, P = window.DSPrompts, PRE = 'daily-scene:';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const X = window.DSXL;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = n => n.toLocaleString('ko-KR');
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const CATS = [['who', '인물'], ['where', '장소'], ['rule', '제약']];

/* ---------- 이 기기 저장 ---------- */
let lsBroken = false;
const get = k => { try { return JSON.parse(localStorage.getItem(PRE + k) || 'null'); } catch(e) { return null; } };
const drop = k => { try { localStorage.removeItem(PRE + k); } catch(e) {} };
function put(k, v){
  try { localStorage.setItem(PRE + k, JSON.stringify(v)); if (lsBroken) { lsBroken = false; status(); } return true; }
  catch(e) { lsBroken = true; status(); return false; }
}
const E = {recs: {}, tombs: {}}, M = {recs: {}, tombs: {}};   // E: 글, M: 내 인물
let cfg = {v: C.normSettings(null), base: 0};
function loadAll(){
  for (const b of [E, M]) { b.recs = {}; b.tombs = {}; }
  let keys = []; try { keys = Object.keys(localStorage).filter(k => k.startsWith(PRE)).map(k => k.slice(PRE.length)); } catch(e) {}
  for (const k of keys) {
    const m = /^(e|p|te|tp):(.+)$/.exec(k); if (!m || !C.okId(m[2])) continue;
    const x = get(k); if (!x) continue;
    const box = m[1].endsWith('e') ? E : M;
    if (m[1].length === 2) box.tombs[m[2]] = x;
    else { const v = (m[1] === 'e' ? C.normEntry : C.normPerson)(x.v); if (v) box.recs[m[2]] = {v, base: x.base || 0}; }
  }
  const s = get('settings'); cfg = s ? {v: C.normSettings(s.v), base: s.base || 0} : {v: C.normSettings(null), base: 0};
}
const kindOf = box => box === E ? 'e' : 'p';
function putRec(box, id){
  const k = kindOf(box);
  box.recs[id] ? put(`${k}:${id}`, box.recs[id]) : drop(`${k}:${id}`);
  box.tombs[id] ? put(`t${k}:${id}`, box.tombs[id]) : drop(`t${k}:${id}`);
}
const snap = box => new Map([...Object.entries(box.recs), ...Object.entries(box.tombs)].map(([id]) => [id, JSON.stringify([box.recs[id], box.tombs[id]])]));
function putChanged(box, before){   // 합치기 전후로 달라진 것만 저장
  const now = snap(box);
  for (const id of new Set([...before.keys(), ...now.keys()])) if (before.get(id) !== now.get(id)) putRec(box, id);
}
const entries = () => Object.values(E.recs).map(r => r.v).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt);
const people = () => Object.values(M.recs).map(r => r.v).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
function saveEntry(v){ v = C.normEntry({...v, updatedAt: 1}); const old = E.recs[v.id]; v.updatedAt = C.nextRev(old && old.v.updatedAt); E.recs[v.id] = {v, base: old ? old.base : 0}; delete E.tombs[v.id]; putRec(E, v.id); touched(); }
function deleteEntry(id){
  const r = E.recs[id]; if (!r) return;
  C.removeRec(E, id, fileOf(r.v)); putRec(E, id); touched();
  if (ses && ses.id === id) { ses = null; drop('session'); }
}
function saveSettings(ch){ cfg.v = {...cfg.v, ...ch, updatedAt: C.nextRev(cfg.v.updatedAt)}; put('settings', cfg); touched(); }

/* ---------- GitHub 맞추기 ---------- */
const PROFILE = 'data/profile.json', fileOf = e => `data/${e.date.slice(0, 7)}.json`;
let gh = get('github'); if (!C.validCfg(gh)) gh = null;
let shas = get('shas') || {}, sync = gh ? 'checking' : 'off', busy = null, timer = null, lastSync = 0;
const cfgDirty = () => cfg.v.updatedAt !== cfg.base;
function dirtyFiles(){
  const f = new Set();
  for (const r of Object.values(E.recs)) if (C.isDirty(r)) f.add(fileOf(r.v));
  for (const t of Object.values(E.tombs)) if (!t.synced) f.add(t.file);
  // 저장소에 설정 파일이 아직 없으면 올릴 글이 없어도 올린다: 처음 연결할 때 쓰기 권한까지 확인된다
  if ((gh && !shas[PROFILE]) || cfgDirty() || Object.values(M.recs).some(C.isDirty) || Object.values(M.tombs).some(t => !t.synced)) f.add(PROFILE);
  return [...f];
}
function touched(){ status(); if (gh && !timer && sync !== 'auth' && sync !== 'public') timer = setTimeout(() => syncNow(), 30000); }
function mergeRemote(file, text){
  let d = {}; if (text !== null) { try { d = JSON.parse(text); } catch(e) { throw C.fail('format'); } if (!d || d.app !== 'daily-scene') throw C.fail('format'); }
  const isP = file === PROFILE, box = isP ? M : E, before = snap(box);
  const list = C.normList(isP ? d.people : d.entries, isP ? C.normPerson : C.normEntry).filter(v => isP || fileOf(v) === file);
  const ren = C.mergeBox(box, file, v => isP || fileOf(v) === file, list, C.normRemoved(d.removed), !isP);
  putChanged(box, before);
  if (isP) {
    const s = C.normSettings(d.settings);
    if (d.settings && s.updatedAt > cfg.v.updatedAt) cfg = {v: s, base: s.updatedAt}; else cfg.base = s.updatedAt;
    put('settings', cfg);
  }
  for (const {from, to} of ren) {   // 쓰고 있던 글이 갈라졌으면 이 기기에서 쓰던 쪽을 계속 쓴다
    if (ses && ses.id === from) { ses.id = to; saveSes(); }
    if (editing === from) editing = to;
    if (openId === from && editing === to) openId = to;
  }
  if (ren.length) toast('다른 기기에서도 고친 글이 있어 두 버전을 모두 남겼습니다');
}
async function readBlob(sha){ const r = await C.gh(gh, '/git/blobs/' + sha, {raw: true}); if (!r.ok) throw C.fail('offline'); return r.text(); }
async function pull(){
  const info = await C.gh(gh, ''); if (info.status === 404) throw C.fail('auth'); if (!info.ok) throw C.fail('offline');
  if ((await info.json()).private !== true) throw C.fail('public');
  const r = await C.gh(gh, '/contents/data'); if (!r.ok && r.status !== 404) throw C.fail('offline');
  const listed = r.ok ? await r.json() : [], remote = {};
  for (const f of Array.isArray(listed) ? listed : []) if (/^data\/(\d{4}-\d{2}|profile)\.json$/.test(f.path)) remote[f.path] = f.sha;
  for (const [file, sha] of Object.entries(remote)) if (shas[file] !== sha) { mergeRemote(file, await readBlob(sha)); shas[file] = sha; put('shas', shas); }
  for (const file of new Set([PROFILE, ...Object.keys(shas), ...entries().map(fileOf)])) if (!remote[file]) { mergeRemote(file, null); delete shas[file]; put('shas', shas); }
}
async function pushFile(file){
  const isP = file === PROFILE, box = isP ? M : E;
  const recs = Object.values(box.recs).filter(r => isP || fileOf(r.v) === file).map(r => ({id: r.v.id, rev: r.v.updatedAt, v: r.v}));
  const tombs = Object.entries(box.tombs).filter(([, t]) => t.file === file).map(([id, t]) => [id, t.rev]);
  const body = {app: 'daily-scene', version: 1, [isP ? 'people' : 'entries']: recs.map(r => r.v).sort((a, b) => a.id < b.id ? -1 : 1), removed: Object.fromEntries(tombs)};
  const sRev = cfg.v.updatedAt; if (isP) body.settings = cfg.v;
  const r = await C.gh(gh, '/contents/' + file, {method: 'PUT', body: {message: '하루 한 장면 저장', content: C.b64(JSON.stringify(body, null, 1)), ...(shas[file] ? {sha: shas[file]} : {})}});
  if (r.status === 409 || r.status === 422) throw C.fail('conflict');
  if (r.status === 404) throw C.fail('auth');
  if (!r.ok) throw C.fail('offline');
  shas[file] = (await r.json()).content.sha; put('shas', shas);
  for (const x of recs) {
    const now = box.recs[x.id], t = box.tombs[x.id];
    if (now) { now.base = x.rev; putRec(box, x.id); }
    else if (t && t.rev < x.rev) { t.rev = x.rev; t.synced = false; putRec(box, x.id); }   // 올리는 사이에 지운 글
  }
  for (const [id, v] of tombs) { const t = box.tombs[id]; if (t && t.rev === v) { t.synced = true; putRec(box, id); } }
  if (isP) { cfg.base = sRev; put('settings', cfg); }
}
async function runSync(){
  sync = 'checking'; status();
  try {
    for (let i = 0; ; i++) {
      await pull();
      try { for (const f of dirtyFiles()) await pushFile(f); break; }
      catch(e) { if (e.kind !== 'conflict' || i >= 3) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
    }
    sync = 'ok';
  } catch(e) { sync = ['auth', 'public', 'format'].includes(e.kind) ? e.kind : 'offline'; if (!e.kind) console.error(e); }
  lastSync = Date.now(); status(); refresh();
}
function syncNow(){
  clearTimeout(timer); timer = null;
  if (!gh) { sync = 'off'; status(); return Promise.resolve(); }
  if (busy) return busy;
  const go = () => gh ? runSync() : null;
  busy = (navigator.locks ? navigator.locks.request('daily-scene-sync', go) : Promise.resolve(go())).finally(() => { busy = null; if (dirtyFiles().length) touched(); });
  return busy;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { saveSes(); if (gh && dirtyFiles().length) syncNow(); }
  else { if (gh && Date.now() - lastSync > 60000) syncNow(); if (view === 'today') render(); }
});
window.addEventListener('pagehide', () => saveSes());
window.addEventListener('online', () => { if (gh) syncNow(); });
window.addEventListener('storage', e => {   // 다른 탭에서 고친 내용
  if (!e.key || !/^daily-scene:(e|p|te|tp|settings|shas|github)(:|$)/.test(e.key)) return;
  loadAll(); shas = get('shas') || {}; const g = get('github'); gh = C.validCfg(g) ? g : null; if (!gh) sync = 'off'; else if (sync === 'off') sync = 'ok';
  status(); refresh();
});
function statusText(){
  if (lsBroken) return ['저장하지 못했습니다 · 저장 공간을 확인해 주세요', 1];
  const d = gh && dirtyFiles().length;
  return {off: ['이 기기에 저장됨'], checking: ['맞추는 중'], ok: [d ? '이 기기에 저장됨 · 올리기 대기' : 'GitHub에 저장됨'], offline: ['연결 끊김 · 이 기기에 보관 중', 1],
    auth: ['GitHub 연결 확인 필요', 1], public: ['저장소가 공개 상태라 올리지 않음', 1], format: ['GitHub 파일 형식 확인 필요', 1]}[sync];
}
function status(){ const [t, bad] = statusText(); $$('.status').forEach(el => { if (el.textContent !== t) el.textContent = t; el.classList.toggle('bad', !!bad); }); }

/* ---------- 제시어 ---------- */
let dr = get('draw');   // {date, mode: cards|opener, prompt: 키워드 세 개, opener: 첫 문장, locks, minutes}
const KEYS = CATS.map(c => c[0]), ALL = [...KEYS, 'opener'];
const recent = () => { const r = get('recent') || {}; for (const c of ALL) if (!Array.isArray(r[c])) r[c] = []; return r; };
function roll(cats){
  const r = recent(), last = entries().slice(0, 10);
  dr = dr || {locks: {}, prompt: {}};
  for (const c of cats) {
    if (dr.locks[c]) continue;
    const used = last.map(e => c === 'who' ? (e.prompt.who || {}).text : e.prompt[c]);
    const x = C.draw(c, P[c], r[c], used, cfg.v.mix ? people() : []);
    r[c] = [...r[c], x.key].slice(-C.KEEP * 2); if (c === 'opener') dr.opener = x.value; else dr.prompt[c] = x.value;
  }
  put('recent', r); put('draw', dr);
}
function ensureDraw(){
  const today = C.dayKey();
  if (!dr || !dr.locks || !dr.prompt || !dr.prompt.who) { dr = {locks: {}, prompt: {}}; roll(ALL); }
  else if (dr.date !== today) { dr.minutes = null; roll(ALL); }
  if (!dr.opener) roll(['opener']);
  dr.prompt = C.normPrompt(dr.prompt);
  if (dr.date !== today) { dr.date = today; put('draw', dr); }
}

/* ---------- 쓰기(타이머 포함) ----------
   ses = {id, date, createdAt, prompt, total, left, state: running|paused|done, open, resumed} */
let ses = get('session'), endAt = 0, tick = null;
if (ses && (!C.okId(ses.id) || !C.okDay(ses.date))) ses = null;
if (ses) { ses.prompt = C.normPrompt(ses.prompt); if (ses.state === 'running') ses.state = 'paused'; }
function saveSes(){ if (!ses) return; if (ses.state === 'running') ses.left = Math.max(0, endAt - Date.now()); put('session', ses); }
function run(){ if (!ses) return; ses.state = 'running'; endAt = Date.now() + ses.left; clearInterval(tick); tick = setInterval(onTick, 200); saveSes(); clock(); }
function pause(){ if (!ses || ses.state !== 'running') return; saveSes(); clearInterval(tick); ses.state = ses.left > 0 ? 'paused' : 'done'; saveSes(); clock(); }
let shown = -1;
function onTick(){
  const left = Math.max(0, endAt - Date.now()), s = Math.ceil(left / 1000);
  if (!left) { ses.left = 0; ses.state = 'done'; clearInterval(tick); saveSes(); clock(); return; }
  if (s !== shown) { shown = s; saveSes(); clock(); }
}
function clock(){
  const t = $('#clock'); if (!t || !ses) return;
  const s = Math.ceil(ses.left / 1000), done = ses.state === 'done';
  t.textContent = done ? '시간이 다 됐습니다' : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  t.classList.toggle('done', done); t.classList.toggle('paused', ses.state === 'paused');
  const b = $('#toggle'); b.hidden = done; const go = ses.state !== 'running'; b.innerHTML = icon(go ? 'play' : 'pause'); b.title = go ? '계속' : '일시정지'; b.setAttribute('aria-label', '타이머 ' + b.title);
  $('#paused').hidden = ses.state !== 'paused'; $('#say').textContent = done ? '시간이 다 됐습니다. 이어서 쓸 수 있습니다.' : '';
}
function addTime(min){
  const was = ses.state; if (was === 'running') saveSes();
  ses.left = Math.min(180 * 60000, Math.max(0, ses.left + min * 60000));
  if (!ses.left) { ses.state = 'done'; clearInterval(tick); saveSes(); clock(); }
  else if (was === 'paused') { saveSes(); clock(); } else run();
}
const minutesNow = () => (dr && dr.minutes) || cfg.v.minutes;
function startWrite(e){
  if (e && ses && ses.id === e.id) { ses.open = true; ses.resumed = true; saveSes(); }
  else {
    const total = minutesNow() * 60000;
    ses = e ? {id: e.id, date: e.date, createdAt: e.createdAt, prompt: e.prompt, resumed: true} : {id: C.uid('e'), date: C.dayKey(), createdAt: Date.now(), prompt: C.normPrompt(dr.mode === 'opener' ? {opener: dr.opener} : JSON.parse(JSON.stringify(dr.prompt)))};
    Object.assign(ses, {total, left: total, state: 'paused', open: true}); saveSes();
    if (!e) run();
  }
  location.hash = 'write';
}
const untouched = t => !t.trim() || t.trim() === ses.prompt.opener;   // 비었거나 주어진 첫 문장뿐
function typed(text){
  const r = E.recs[ses.id];
  if (!r && untouched(text)) return;
  saveEntry(r ? {...r.v, text} : {id: ses.id, date: ses.date, createdAt: ses.createdAt, prompt: ses.prompt, fav: false, text});
}
function leaveWrite(){
  pause(); clearInterval(tick);
  if (!ses) return;
  ses.open = false; saveSes();
  const r = E.recs[ses.id];
  if (!r) { ses = null; drop('session'); }
  else if (untouched(r.v.text) && !ses.resumed) deleteEntry(r.v.id);
  if (gh && dirtyFiles().length) syncNow();
}

/* ---------- 공통 조각 ---------- */
const PATH = {
  lock: '<rect x="4" y="9" width="12" height="8" rx="1.5"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9"/>', unlock: '<rect x="4" y="9" width="12" height="8" rx="1.5"/><path d="M7 9V6a3 3 0 0 1 5.8-1"/>',
  roll: '<path d="M16 10a6 6 0 1 1-1.8-4.3"/><path d="M16.5 3v3.4h-3.4"/>', star: '<path d="M10 3l2.1 4.5 4.9.6-3.6 3.4.9 4.9L10 14l-4.3 2.4.9-4.9L3 8.1l4.9-.6z"/>',
  play: '<path d="M7 4.5v11l8.5-5.5z"/>', pause: '<path d="M7 5v10M13 5v10"/>', left: '<path d="M12 5l-5 5 5 5"/>', right: '<path d="M8 5l5 5-5 5"/>'};
const icon = n => `<svg viewBox="0 0 20 20" aria-hidden="true">${PATH[n]}</svg>`;
const promptHTML = p => p.opener ? `<dl class="prompt"><div><dt>첫 문장</dt><dd>${esc(p.opener)}</dd></div></dl>` : `<dl class="prompt">${CATS.map(([c, n]) => `<div><dt>${n}</dt><dd>${c === 'who' ? esc(p.who.text) + (p.who.desc ? ` <span class="desc">${esc(p.who.desc)}</span>` : '') : esc(p[c])}</dd></div>`).join('')}</dl>`;
const firstLine = t => (t.trim().split('\n')[0] || '빈 글').slice(0, 120);
let toastT = null;
function toast(t){ const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); }
function confirmBox(title, text, yes, fn){
  const d = document.createElement('dialog'); d.className = 'ask';
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row end"><button class="btn" value="no" autofocus>취소</button><button class="btn danger" value="yes">${esc(yes)}</button></div></form>`;
  d.addEventListener('submit', e => { e.preventDefault(); const y = e.submitter && e.submitter.value === 'yes'; d.close(); if (y) fn(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}
async function copyText(t){
  try { await navigator.clipboard.writeText(t); return true; } catch(e) {}
  const a = document.createElement('textarea'); a.value = t; a.className = 'sr'; document.body.append(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch(e) {} a.remove(); return ok;
}

/* ---------- 화면 ---------- */
let view = '', openId = null, editing = null, month = '', day = '', q = '', favOnly = false, personForm = null;
const root = $('#root');
const NAV = [['today', '오늘'], ['archive', '보관함'], ['people', '내 인물'], ['settings', '설정']];
const shell = (id, html) => `<header class="top"><a class="brand" href="#today">하루 한 장면</a><nav aria-label="메뉴">${NAV.map(([k, n]) => `<a href="#${k}"${k === id ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav><span class="status"></span></header><main class="${id}">${html}</main>`;

function route(){
  const [v, id] = location.hash.slice(1).split('/');
  const next = v === 'write' ? 'write' : NAV.some(n => n[0] === v) ? v : 'today';
  if (view === 'write' && next !== 'write') leaveWrite();
  if (next === 'write') { if (!ses) { location.replace('#today'); return; } if (!ses.open) { ses.open = true; ses.resumed = !!E.recs[ses.id]; saveSes(); } }
  if (next !== 'archive' || editing !== id) editing = null;
  personForm = null; view = next; openId = next === 'archive' && C.okId(id) ? id : null;
  render(); if (next !== 'write') scrollTo(0, 0);
}
let xl = !!get('xl');
function toggleXL(on){
  xl = on; put('xl', xl); const ta = $('#text'), at = ta && [ta.selectionStart, ta.selectionEnd];
  render(); if (at) $('#text').setSelectionRange(...at);
}
function render(){
  document.body.dataset.view = view; X.dress(xl);
  ({today: vToday, write: vWrite, archive: vArchive, people: vPeople, settings: vSettings})[view]();
  status(); if (xl) { fit(); X.after(); }
}
/* 맞추기가 끝난 뒤 부르는 새로 그리기. 입력 중인 칸은 건드리지 않는다. */
function refresh(){
  if (view === 'write') {
    const ta = $('#text'), r = ses && E.recs[ses.id];
    if (r && ta && ta.value !== r.v.text && !(document.hasFocus() && C.isDirty(r))) { const p = ta.selectionStart; ta.value = r.v.text; ta.setSelectionRange(p, p); counts(); }
    return;
  }
  if (view === 'today' && document.activeElement?.id !== 'minutes') render();
  if (view === 'people' && !personForm) render();
  if (view === 'archive') { cal(); list(); if (!editing) detail(); }
}

function vToday(){
  ensureDraw();
  const today = C.dayKey(), op = dr.mode === 'opener', mine = entries().filter(e => e.date === today);
  if (xl) { root.innerHTML = X.today({today, op, mine, dr, minutes: minutesNow()}); return; }
  root.innerHTML = shell('today', `
    <div class="row head"><h1>${C.longDay(today)}</h1><span class="grow"></span><span class="seg" role="group" aria-label="뽑는 방식">${[['cards', '키워드'], ['opener', '첫 문장']].map(([k, n]) => `<button data-a="mode" data-m="${k}" aria-pressed="${op === (k === 'opener')}">${n}</button>`).join('')}</span></div>
    ${op ? `<section class="opener" aria-label="첫 문장"><p>${esc(dr.opener)}</p></section>` : `<section class="draw" aria-label="오늘의 제시어">${CATS.map(([c, n]) => { const on = !!dr.locks[c], p = dr.prompt; return `
      <div class="slot${on ? ' locked' : ''}"><span class="k">${n}</span><p>${esc(c === 'who' ? p.who.text : p[c])}${c === 'who' && p.who.desc ? `<span class="desc">${esc(p.who.desc)}</span>` : ''}</p>
        <button class="ic" data-a="lock" data-c="${c}" aria-pressed="${on}" aria-label="${n} 고정" title="${on ? '고정 풀기' : '고정'}">${icon(on ? 'lock' : 'unlock')}</button>
        <button class="ic" data-a="roll" data-c="${c}" aria-label="${n} 다시 뽑기" title="다시 뽑기"${on ? ' disabled' : ''}>${icon('roll')}</button></div>`; }).join('')}
    </section>`}
    <div class="row bar"><button class="btn" data-a="roll-all">${op ? '다른 문장 뽑기' : '전체 다시 뽑기'}</button><span class="grow"></span>
      <label class="min"><input id="minutes" type="number" inputmode="numeric" min="1" max="180" value="${minutesNow()}" aria-label="쓸 시간(분)">분</label>
      <button class="btn primary" data-a="start">쓰기 시작</button></div>
    ${mine.length ? `<section class="mine"><h2>오늘 쓴 글</h2><ul class="list">${mine.map(e => `<li><button data-a="resume" data-id="${e.id}"><span class="t">${esc(firstLine(e.text))}</span><span class="m">${hm(e.createdAt)} · ${fmt(C.count(e.text).all)}자</span></button></li>`).join('')}</ul></section>` : ''}`);
}

function vWrite(){
  const r = E.recs[ses.id];
  root.innerHTML = xl ? X.write(ses) : `<div class="write"><header>${promptHTML(ses.prompt)}
      <div class="time"><span id="paused" hidden>일시정지</span><button id="clock" data-a="time" title="시간 바꾸기" aria-expanded="false" aria-controls="times"></button><button class="ic" id="toggle" data-a="toggle"></button></div></header>
    <div id="times" class="row end" hidden><button class="btn sm" data-a="add" data-n="-1">−1분</button><button class="btn sm" data-a="add" data-n="1">+1분</button><button class="btn sm" data-a="add" data-n="5">+5분</button><button class="btn sm" data-a="reset">처음부터 (${Math.round(ses.total / 60000)}분)</button></div>
    <textarea id="text" aria-label="본문" placeholder="여기에 씁니다" spellcheck="false" autocapitalize="off"></textarea>
    <footer><button class="link" data-a="leave">나가기</button><span class="status"></span><span class="grow"></span><span id="count"></span></footer><p id="say" class="sr" role="status"></p></div>`;
  const ta = $('#text'); ta.value = r ? r.v.text : ses.prompt.opener ? ses.prompt.opener + ' ' : '';
  ta.addEventListener('input', () => { typed(ta.value); counts(); });
  shown = -1; clock(); counts(); fit(); ta.focus({preventScroll: true}); ta.setSelectionRange(ta.value.length, ta.value.length); ta.scrollTop = ta.scrollHeight;
  if (xl) X.follow(ta);
}
function counts(){ const n = C.count($('#text').value); $('#count').textContent = `${fmt(n.all)}자 · 공백 빼고 ${fmt(n.tight)}자`; }
/* 아이폰 키보드가 올라오면 보이는 영역에 맞춰 쓰기 화면을 줄인다 */
function fit(){ const w = $('.write,.xl-app'), v = window.visualViewport; if (!w || !v) return; w.style.height = v.height + 'px'; w.style.top = v.offsetTop + 'px'; }
if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }

function vArchive(){
  if (!month) month = (openId && E.recs[openId] ? E.recs[openId].v.date : C.dayKey()).slice(0, 7);
  root.innerHTML = xl ? X.archive({q, favOnly, openId}) : shell('archive', `<div class="arch${openId ? ' has-open' : ''}"><aside><section id="cal" aria-label="달력"></section>
    <div class="row find"><input id="q" type="search" placeholder="본문 검색" aria-label="본문 검색" value="${esc(q)}"><button class="ic" data-a="fav-only" aria-pressed="${favOnly}" aria-label="즐겨찾기만 보기" title="즐겨찾기만 보기">${icon('star')}</button></div>
    <div id="list"></div></aside><article id="detail"></article></div>`);
  if ($('#q')) $('#q').addEventListener('input', e => { q = e.target.value; list(); });
  cal(); list(); detail();
}
function cal(){
  const el = $('#cal'); if (!el) return;
  const [y, m] = month.split('-').map(Number), n = new Date(y, m, 0).getDate(), lead = new Date(y, m - 1, 1).getDay(), has = {};
  entries().forEach(e => { has[e.date] = (has[e.date] || 0) + 1; });
  el.innerHTML = `<div class="row calhead"><button class="ic" data-a="month" data-n="-1" aria-label="이전 달">${icon('left')}</button><b>${y}년 ${m}월</b><button class="ic" data-a="month" data-n="1" aria-label="다음 달">${icon('right')}</button></div>
    <div class="days">${[...'일월화수목금토'].map(d => `<span class="wd">${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${Array.from({length: n}, (_, i) => { const k = `${month}-${pad(i + 1)}`, c = has[k];
      return c ? `<button data-a="day" data-d="${k}" aria-pressed="${day === k}" aria-label="${i + 1}일, ${c}편"${k === C.dayKey() ? ' class="now"' : ''}>${i + 1}</button>` : `<span${k === C.dayKey() ? ' class="now"' : ''}>${i + 1}</span>`; }).join('')}</div>`;
}
function excerpt(t){
  const s = q.trim(); if (!s) return esc(firstLine(t));
  const flat = t.replace(/\s+/g, ' ').trim(), k = s.replace(/\s+/g, ' '), i = flat.toLowerCase().indexOf(k.toLowerCase()); if (i < 0) return esc(firstLine(t));
  const a = Math.max(0, i - 12);
  return (a ? '…' : '') + esc(flat.slice(a, i)) + `<mark>${esc(flat.slice(i, i + k.length))}</mark>` + esc(flat.slice(i + k.length, i + k.length + 60));
}
function list(){
  const el = $('#list'); if (!el) return;
  const s = q.trim().replace(/\s+/g, ' ').toLowerCase(), all = entries();
  const hit = all.filter(e => (!day || e.date === day) && (!favOnly || e.fav) && (!s || e.text.replace(/\s+/g, ' ').toLowerCase().includes(s)));
  if (xl) { el.innerHTML = X.list(hit, {day, any: all.length, excerpt}); return; }
  let last = '', h = day ? `<p class="filter">${C.longDay(day)}만 보는 중 <button class="link" data-a="day-off">전체 보기</button></p>` : '';
  if (!hit.length) h += `<p class="none">${all.length ? '조건에 맞는 글이 없습니다.' : '아직 보관한 글이 없습니다. 오늘 화면에서 쓴 글이 여기에 모입니다.'}</p>`;
  else { h += hit.map(e => { const head = e.date !== last ? `${last ? '</ul>' : ''}<h3>${C.longDay(e.date)}</h3><ul class="list">` : ''; last = e.date;
    return `${head}<li><a href="#archive/${e.id}"${e.id === openId ? ' aria-current="true"' : ''}><span class="t">${excerpt(e.text)}</span><span class="m">${e.fav ? `<span class="fav" title="즐겨찾기">${icon('star')}</span>` : ''}${hm(e.createdAt)} · ${fmt(C.count(e.text).all)}자</span></a></li>`; }).join('') + '</ul>'; }
  el.innerHTML = h;
}
function detail(){
  const el = $('#detail'); if (!el) return;
  const r = openId && E.recs[openId];
  if (!r) { el.innerHTML = openId ? '<p class="none"><a href="#archive">목록으로</a><br>이 글을 찾을 수 없습니다.</p>' : '<p class="none wide">목록에서 글을 고르면 여기에 보입니다.</p>'; return; }
  const e = r.v, ed = editing === e.id;
  el.innerHTML = xl ? X.detail(e, ed) : `<div class="row tools"><a class="btn sm back" href="#archive">목록</a><span class="grow"></span>
      <button class="ic" data-a="fav" aria-pressed="${e.fav}" aria-label="즐겨찾기" title="즐겨찾기">${icon('star')}</button>
      <button class="btn sm" data-a="copy">글감으로 복사</button><button class="btn sm${ed ? ' primary' : ''}" data-a="edit">${ed ? '수정 마치기' : '수정'}</button><button class="btn sm danger" data-a="del">삭제</button></div>
    <p class="when">${C.longDay(e.date)} ${hm(e.createdAt)}<span>${fmt(C.count(e.text).all)}자</span></p>${promptHTML(e.prompt)}
    ${ed ? '<textarea id="edit" aria-label="본문 수정"></textarea>' : '<div class="body"></div>'}`;
  if (!ed) { $('.body', el).textContent = e.text; X.gutter(); return; }
  const ta = $('#edit'), grow = () => { const y = scrollY, w = $('.xl-wrap'), t = w && w.scrollTop; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 4 + 'px'; scrollTo(0, y); if (w) { w.scrollTop = t; X.gutter(); } };
  ta.value = e.text; grow(); ta.focus({preventScroll: true});
  ta.addEventListener('input', () => { const now = E.recs[editing]; if (!now) return; saveEntry({...now.v, text: ta.value}); $('.when span', el).textContent = fmt(C.count(ta.value).all) + '자'; grow(); list(); });
}

function vPeople(){
  const ps = people();
  const form = p => `<form class="pform" data-id="${p ? p.id : ''}"><input name="name" maxlength="100" placeholder="이름" aria-label="이름" value="${esc(p ? p.name : '')}" required><input name="desc" maxlength="1000" placeholder="한 줄 설명" aria-label="한 줄 설명" value="${esc(p ? p.desc : '')}"><span class="row"><button class="btn sm primary">${p ? '저장' : '등록'}</button>${p ? '<button type="button" class="btn sm" data-a="p-cancel">취소</button>' : ''}</span></form>`;
  root.innerHTML = xl ? X.people(ps, personForm, cfg.v.mix) : shell('people', `<h1>내 인물</h1>
    <label class="check"><input type="checkbox" id="mix"${cfg.v.mix ? ' checked' : ''}>제시어에 내 인물 섞기 <span class="muted">네 번에 한 번쯤 나옵니다</span></label>
    ${personForm ? '' : form(null)}
    ${ps.length ? `<ul class="plist">${ps.map(p => `<li>${personForm === p.id ? form(p) : `<b>${esc(p.name)}</b><span class="desc">${esc(p.desc)}</span><span class="row"><button class="link" data-a="p-edit" data-id="${p.id}">수정</button><button class="link" data-a="p-del" data-id="${p.id}">삭제</button></span>`}</li>`).join('')}</ul>` : '<p class="none">등록한 인물이 없습니다.</p>'}`);
  $('#mix').onchange = e => saveSettings({mix: e.target.checked});
  $$('.pform').forEach(f => { f.addEventListener('submit', e => {
    e.preventDefault(); const name = f.elements.name.value.trim(), desc = f.elements.desc.value.trim(); if (!name) return;
    const id = f.dataset.id || C.uid('p'), old = M.recs[id];
    M.recs[id] = {v: {id, name, desc, updatedAt: C.nextRev(old && old.v.updatedAt)}, base: old ? old.base : 0}; putRec(M, id); touched();
    personForm = null; render(); if (!f.dataset.id) $('.pform input').focus();
  }); });
}

function vSettings(){
  const th = get('theme') || 'auto', c = gh || {owner: '', repo: 'daily-scene-data'};
  root.innerHTML = (xl ? X.settings : h => shell('settings', h))(`<h1>설정</h1>
    <section><h2>쓰기</h2><label class="field"><span>기본 시간</span><span><input id="defmin" type="number" inputmode="numeric" min="1" max="180" value="${cfg.v.minutes}">분</span></label>
      <div class="field"><span>화면</span><span class="seg" role="group" aria-label="화면 모드">${[['auto', '기기 설정'], ['light', '라이트'], ['dark', '다크']].map(([k, n]) => `<button data-a="theme" data-t="${k}" aria-pressed="${th === k}">${n}</button>`).join('')}</span></div>
      <div class="field"><span>엑셀 모드</span><span><button class="btn sm" data-a="xl">${xl ? '기본 화면으로' : '엑셀 모드로 바꾸기'}</button> <span class="muted">Ctrl+Shift+X</span></span></div></section>
    <section><h2>PC와 휴대폰에서 같은 글 보기</h2><p class="muted">비공개 저장소에 글을 올려 두 기기를 맞춥니다. 토큰은 이 기기의 브라우저에만 저장됩니다.</p>
      <form id="ghf" autocomplete="off"><label class="field"><span>GitHub 사용자 이름</span><input name="owner" value="${esc(c.owner)}" autocapitalize="off" spellcheck="false" required></label>
        <label class="field"><span>비공개 저장소</span><input name="repo" value="${esc(c.repo)}" autocapitalize="off" spellcheck="false" required></label>
        <label class="field"><span>토큰</span><input name="token" type="password" autocomplete="new-password" placeholder="${gh ? '저장됨 (바꿀 때만 입력)' : 'github_pat_…'}"${gh ? '' : ' required'}></label>
        <p id="ghmsg" role="status"></p><div class="row"><button class="btn primary">${gh ? '다시 연결' : '연결'}</button>${gh ? '<button type="button" class="btn" data-a="sync">지금 맞추기</button><button type="button" class="btn" data-a="unlink">연결 해제</button>' : ''}</div></form></section>
    <section><h2>백업</h2><p class="muted">글, 제시어, 내 인물을 파일 하나로 저장합니다. 불러올 때 지금 있는 글은 지워지지 않고, 내용이 다른 글은 따로 추가됩니다.</p>
      <div class="row"><button class="btn" data-a="export">파일로 내보내기</button><button class="btn" data-a="import">백업 불러오기</button><input id="file" type="file" accept=".json,application/json" hidden></div><p id="bkmsg" role="status"></p></section>`);
  $('#defmin').onchange = e => { const n = C.okMin(parseFloat(e.target.value)); e.target.value = n; saveSettings({minutes: n}); if (dr) { dr.minutes = null; put('draw', dr); } };
  $('#file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = await f.text(); e.target.value = ''; importBackup(t); };
  $('#ghf').addEventListener('submit', connect);
}
async function connect(ev){
  ev.preventDefault(); const f = ev.target.elements, say = t => { const m = $('#ghmsg'); if (m) m.textContent = t; };
  const next = {owner: f.owner.value.trim(), repo: f.repo.value.trim(), token: f.token.value.trim() || (gh ? gh.token : '')};
  if (!C.validCfg(next)) return say('사용자 이름, 저장소 이름, 토큰을 다시 확인해 주세요.');
  say('확인하는 중입니다.');
  try {
    const r = await C.gh(next, '');
    if (r.status === 404) return say('저장소를 찾지 못했습니다. 이름이 맞는지, 토큰에 이 저장소가 포함됐는지 확인해 주세요.');
    if (!r.ok) return say('GitHub가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.');
    if ((await r.json()).private !== true) return say('이 저장소는 공개 상태라 연결하지 않았습니다. 비공개(Private) 저장소를 써 주세요.');
  } catch(e) { return say(e.kind === 'auth' ? '토큰이 맞지 않거나 만료됐습니다.' : '인터넷 연결을 확인해 주세요.'); }
  if (busy) await busy;
  if (!gh || gh.owner !== next.owner || gh.repo !== next.repo) {   // 다른 저장소: 처음부터 다시 맞춘다
    shas = {}; put('shas', shas); cfg.base = 0; put('settings', cfg);
    for (const b of [E, M]) { for (const r of Object.values(b.recs)) r.base = 0; for (const t of Object.values(b.tombs)) t.synced = false; for (const id of [...Object.keys(b.recs), ...Object.keys(b.tombs)]) putRec(b, id); }
  }
  gh = next; put('github', gh); await syncNow();
  if (view === 'settings') { vSettings(); status(); $('#ghmsg').textContent = sync === 'ok' ? '연결했습니다. 이제 다른 기기에서도 같은 글이 보입니다.' : sync === 'auth' ? '글을 올릴 권한이 없습니다. 토큰의 Contents 권한을 Read and write로 바꿔 주세요.' : statusText()[0]; }
}
function exportBackup(){
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(C.makeBackup(entries(), people(), cfg.v), null, 1)], {type: 'application/json'}));
  a.href = url; a.download = `하루한장면-백업-${C.dayKey()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function importBackup(text){
  const say = t => { $('#bkmsg').textContent = t; }, b = C.parseBackup(text);
  if (!b) return say('하루 한 장면의 백업 파일이 아니거나 파일이 손상됐습니다. 바뀐 내용은 없습니다.');
  const be = snap(E), bm = snap(M), r = C.importEntries(E, b.entries);
  let np = 0; for (const p of b.people) if (!M.recs[p.id]) { const t = M.tombs[p.id]; M.recs[p.id] = {v: {...p, updatedAt: t ? C.nextRev(Math.max(t.rev, p.updatedAt)) : p.updatedAt}, base: 0}; delete M.tombs[p.id]; np++; }
  putChanged(E, be); putChanged(M, bm);
  if (b.settings && !cfg.v.updatedAt) { cfg.v = b.settings; put('settings', cfg); $('#defmin').value = cfg.v.minutes; }
  touched();
  if (lsBroken) return say('저장 공간이 부족해 일부를 저장하지 못했습니다. 백업 파일은 그대로 보관해 주세요.');
  say(`글 ${r.added}편을 불러왔습니다.` + (r.copies ? ` 지금 글과 내용이 다른 ${r.copies}편은 따로 추가했습니다.` : '') + (r.same ? ` 이미 있는 ${r.same}편은 건너뛰었습니다.` : '') + (np ? ` 인물 ${np}명도 불러왔습니다.` : '') + (b.skipped ? ` 읽을 수 없는 ${b.skipped}편은 제외했습니다.` : ''));
}

/* ---------- 누르기 ---------- */
const act = {
  lock: b => { const c = b.dataset.c; dr.locks[c] = !dr.locks[c]; put('draw', dr); render(); $(`[data-a=lock][data-c=${c}]`).focus(); },
  roll: b => { const c = b.dataset.c; roll([c]); render(); $(`[data-a=roll][data-c=${c}]`).focus(); },
  mode: b => { takeMinutes(); dr.mode = b.dataset.m; put('draw', dr); render(); $(`[data-m=${dr.mode}]`).focus(); },
  'roll-all': () => { roll(dr.mode === 'opener' ? ['opener'] : KEYS); render(); $('[data-a=roll-all]').focus(); },
  start: () => { takeMinutes(); startWrite(null); },
  resume: b => { const r = E.recs[b.dataset.id]; if (r) startWrite(r.v); },
  leave: () => { location.hash = 'today'; },
  toggle: () => { ses.state === 'running' ? pause() : run(); if (matchMedia('(pointer:fine)').matches) $('#text').focus({preventScroll: true}); },
  time: b => { const t = $('#times'); t.hidden = !t.hidden; b.setAttribute('aria-expanded', String(!t.hidden)); },
  add: b => addTime(+b.dataset.n),
  reset: () => { const p = ses.state === 'paused'; ses.left = ses.total; if (p) { saveSes(); clock(); } else run(); },
  month: b => { const [y, m] = month.split('-').map(Number); month = C.dayKey(new Date(y, m - 1 + +b.dataset.n, 1)).slice(0, 7); cal(); $(`[data-a=month][data-n="${b.dataset.n}"]`).focus(); },
  day: b => { day = day === b.dataset.d ? '' : b.dataset.d; cal(); list(); },
  'day-off': () => { day = ''; cal(); list(); },
  'fav-only': b => { favOnly = !favOnly; b.setAttribute('aria-pressed', String(favOnly)); list(); },
  fav: b => { const e = E.recs[openId].v; saveEntry({...e, fav: !e.fav}); b.setAttribute('aria-pressed', String(!e.fav)); list(); },
  copy: async () => { toast(await copyText(C.asIdea(E.recs[openId].v)) ? '글감으로 복사했습니다' : '복사하지 못했습니다. 본문을 직접 선택해 복사해 주세요.'); },
  edit: () => { editing = editing === openId ? null : openId; detail(); },
  del: () => { const id = openId; confirmBox('이 글을 삭제할까요?', `${C.longDay(E.recs[id].v.date)} · ${firstLine(E.recs[id].v.text).slice(0, 40)}`, '삭제', () => { editing = null; deleteEntry(id); location.hash = 'archive'; }); },
  'p-edit': b => { personForm = b.dataset.id; render(); $('.plist .pform input').focus(); },
  'p-cancel': () => { personForm = null; render(); },
  'p-del': b => { const p = M.recs[b.dataset.id].v; confirmBox('이 인물을 삭제할까요?', `${p.name} · 이미 쓴 글의 제시어는 그대로 남습니다.`, '삭제', () => { C.removeRec(M, p.id, PROFILE); putRec(M, p.id); touched(); render(); }); },
  theme: b => { const t = b.dataset.t; put('theme', t); t === 'auto' ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = t; $$('[data-a=theme]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); },
  sync: async () => { $('#ghmsg').textContent = ''; if (busy) await busy; await syncNow(); if ($('#ghmsg')) $('#ghmsg').textContent = statusText()[0]; },
  unlink: () => { drop('github'); gh = null; sync = 'off'; clearTimeout(timer); timer = null; render(); $('#ghmsg').textContent = '연결을 해제하고 이 기기에서 토큰을 지웠습니다. 글은 그대로 있습니다.'; },
  xl: () => toggleXL(!xl),
  export: exportBackup, import: () => $('#file').click(),
};
function takeMinutes(){ const el = $('#minutes'); if (!el) return; const n = C.okMin(parseFloat(el.value)); el.value = n; dr.minutes = n === cfg.v.minutes ? null : n; put('draw', dr); }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && act[b.dataset.a]) act[b.dataset.a](b); });
document.addEventListener('change', e => { if (e.target.id === 'minutes') takeMinutes(); });

document.addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && e.code === 'KeyX' && !$('dialog[open]')) { e.preventDefault(); toggleXL(!xl); } });

/* ---------- 시작 ---------- */
loadAll();
window.addEventListener('hashchange', route);
if (ses && ses.open && location.hash !== '#write') history.replaceState(null, '', '#write');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
route(); if (gh) syncNow();
})();
