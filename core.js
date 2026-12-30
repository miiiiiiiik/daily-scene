/* 화면과 무관한 부분: 형식 검사, 제시어 뽑기, 기기 간 합치기, 백업, GitHub 통신.
   글마다 updatedAt을 '판 번호'로 쓴다. 고칠 때마다 반드시 커지고(nextRev),
   base(마지막으로 GitHub와 맞춘 판)와 다르면 아직 올리지 않은 변경이 있다는 뜻이다. */
(() => {
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const okId = v => typeof v === 'string' && ID_RE.test(v) && !['__proto__', 'constructor', 'prototype'].includes(v);
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const rev = v => Number.isFinite(v) && v > 0 && v < 1e14 ? Math.floor(v) : 1;
const nextRev = prev => Math.max(Date.now(), (prev || 0) + 1);
const uid = p => p + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(5)), b => b.toString(36).padStart(2, '0')).join('');
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const okDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(fromDay(s)) === s;
const longDay = s => { const d = fromDay(s); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`; };
function hash(s){ let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

/* ---------- 형식 검사 ---------- */
const normPrompt = p => {
  p = p && typeof p === 'object' ? p : {};
  if (typeof p.opener === 'string' && p.opener) return {opener: str(p.opener, 500)};   // 첫 문장으로 쓴 글
  const w = p.who && typeof p.who === 'object' ? p.who : {text: p.who};
  const who = {text: str(w.text, 300), desc: str(w.desc, 1000)};
  if (okId(w.pid)) who.pid = w.pid;
  return {who, where: str(p.where, 300), rule: str(p.rule, 300)};
};
function normEntry(e){
  if (!e || !okId(e.id) || !okDay(e.date) || typeof e.text !== 'string') return null;
  return {id: e.id, date: e.date, createdAt: rev(e.createdAt), updatedAt: rev(e.updatedAt), prompt: normPrompt(e.prompt), text: e.text, fav: !!e.fav};
}
function normPerson(p){
  if (!p || !okId(p.id) || !str(p.name, 100).trim()) return null;
  return {id: p.id, name: str(p.name, 100), desc: str(p.desc, 1000), updatedAt: rev(p.updatedAt)};
}
const okMin = n => Number.isFinite(n) ? Math.min(180, Math.max(1, Math.round(n))) : 10;
const normSettings = s => ({minutes: okMin(s && s.minutes), mix: !s || s.mix !== false, updatedAt: s && s.updatedAt ? rev(s.updatedAt) : 0});
const normList = (a, f) => (Array.isArray(a) ? a : []).map(f).filter(Boolean);
const normRemoved = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => okId(k) && Number.isFinite(v)));

/* ---------- 제시어 ---------- */
const KEEP = 30, MIX = 0.25;   // 최근 30개는 다시 나오지 않는다 / 내 인물이 나올 확률
function pickFrom(pool, avoid, rnd){
  let c = pool.filter(x => !avoid.has(x)); if (!c.length) c = pool;
  return c[Math.floor(rnd() * c.length)];
}
/* recent: 최근 나온 것(오래된 것부터). 내 인물은 'p:아이디'로 적는다. used: 최근 글에 쓴 제시어 */
function draw(cat, pool, recent, used, people, rnd = Math.random){
  const avoid = new Set([...recent.slice(-KEEP), ...used]);
  if (cat === 'who' && people.length && rnd() < MIX) {
    const last = recent.filter(x => x.startsWith('p:'));
    const block = new Set(people.length > 1 ? last.slice(-Math.min(people.length - 1, KEEP)) : recent.slice(-3));
    const c = people.filter(p => !block.has('p:' + p.id));
    if (c.length) { const p = c[Math.floor(rnd() * c.length)]; return {key: 'p:' + p.id, value: {text: p.name, desc: p.desc, pid: p.id}}; }
  }
  const t = pickFrom(pool, avoid, rnd);
  return {key: t, value: cat === 'who' ? {text: t, desc: ''} : t};
}

/* ---------- 합치기 ----------
   box = {recs: {id: {v, base}}, tombs: {id: {rev, file, synced}}}
   삭제 표시의 rev는 '이 판까지는 지웠다'는 뜻. 그보다 새 판이 다른 기기에 있으면 글이 살아남는다. */
const isDirty = r => r.v.updatedAt !== r.base;
function mergeBox(box, file, inFile, list, removed, keepBoth){
  const {recs, tombs} = box, renames = [], there = new Set();
  for (const r of list) {
    there.add(r.id);
    const t = tombs[r.id];
    if (t) { if (r.updatedAt <= t.rev) { t.synced = false; continue; } delete tombs[r.id]; }
    const l = recs[r.id];
    if (!l) { recs[r.id] = {v: r, base: r.updatedAt}; continue; }
    if (r.updatedAt <= l.base) { l.base = r.updatedAt; continue; }
    if (!isDirty(l)) { recs[r.id] = {v: r, base: r.updatedAt}; continue; }
    const mine = () => { l.v = {...l.v, updatedAt: Math.max(l.v.updatedAt, r.updatedAt + 1)}; l.base = r.updatedAt; };
    const theirs = () => { recs[r.id] = {v: r, base: r.updatedAt}; };
    if (!keepBoth || l.v.text === r.text) {
      if (JSON.stringify({...l.v, updatedAt: 0}) === JSON.stringify({...r, updatedAt: 0})) theirs();
      else l.v.updatedAt > r.updatedAt ? mine() : theirs();
    }
    else if (l.v.text.startsWith(r.text)) mine();      // 한쪽이 다른 쪽을 이어 쓴 것이면 긴 쪽
    else if (r.text.startsWith(l.v.text)) theirs();
    else {                                             // 서로 다르게 고쳤으면 둘 다 남긴다
      const id = (r.id.slice(0, 80) + '-c' + hash(l.v.text));
      recs[id] = {v: {...l.v, id}, base: 0}; theirs(); renames.push({from: r.id, to: id});
    }
  }
  for (const [id, v] of Object.entries(removed)) {
    if (there.has(id)) continue;
    there.add(id);
    const l = recs[id];
    if (l) { if (l.v.updatedAt > v) { l.base = 0; continue; } delete recs[id]; }
    const t = tombs[id];
    tombs[id] = {rev: Math.max(v, t ? t.rev : 0), file, synced: !t || t.rev <= v};
  }
  for (const [id, l] of Object.entries(recs)) if (!there.has(id) && inFile(l.v)) l.base = 0;      // GitHub에 없으면 다시 올린다
  for (const [id, t] of Object.entries(tombs)) if (!there.has(id) && t.file === file) t.synced = false;
  return renames;
}
function removeRec(box, id, file){
  const l = box.recs[id]; if (!l) return;
  box.tombs[id] = {rev: l.base || l.v.updatedAt, file, synced: false};
  delete box.recs[id];
}

/* ---------- 백업 ---------- */
const makeBackup = (entries, people, settings) => ({app: 'daily-scene', version: 1, exportedAt: new Date().toISOString(), entries, people, settings});
function parseBackup(text){
  let d; try { d = JSON.parse(text.replace(/^\uFEFF/, '')); } catch(e) { return null; }
  if (!d || d.app !== 'daily-scene' || !Array.isArray(d.entries)) return null;
  const entries = normList(d.entries, normEntry), people = normList(d.people, normPerson);
  return {entries, people, settings: d.settings ? normSettings(d.settings) : null, skipped: d.entries.length - entries.length};
}
/* 있는 글은 지우거나 덮어쓰지 않는다. 내용이 다르면 백업 쪽을 별도 글로 더한다. */
function importEntries(box, list){
  const res = {added: 0, same: 0, copies: 0};
  const add = e => { const t = box.tombs[e.id]; box.recs[e.id] = {v: {...e, updatedAt: t ? nextRev(Math.max(t.rev, e.updatedAt)) : e.updatedAt}, base: 0}; delete box.tombs[e.id]; };
  for (const e of list) {
    const l = box.recs[e.id];
    if (!l) { add(e); res.added++; continue; }
    if (l.v.text.startsWith(e.text)) { res.same++; continue; }
    const id = e.id.slice(0, 80) + '-b' + hash(e.text);
    if (box.recs[id]) { res.same++; continue; }
    add({...e, id}); res.copies++;
  }
  return res;
}

/* ---------- 글감 텍스트 ---------- */
const whoText = w => w.text + (w.desc ? ` — ${w.desc}` : '');
const asIdea = e => `[하루 한 장면] ${longDay(e.date)}\n\n${e.prompt.opener ? '첫 문장: ' + e.prompt.opener : `인물: ${whoText(e.prompt.who)}\n장소: ${e.prompt.where}\n제약: ${e.prompt.rule}`}\n\n${e.text.trim()}\n`;
const count = t => { const s = t.replace(/\r?\n/g, ''); return {all: [...s].length, tight: [...s.replace(/\s/g, '')].length}; };

/* ---------- GitHub ---------- */
const validCfg = c => !!c && typeof c === 'object' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(c.owner || '')
  && /^[A-Za-z0-9._-]{1,100}$/.test(c.repo || '') && /^[A-Za-z0-9_]{20,255}$/.test(c.token || '');
const fail = kind => Object.assign(new Error(kind), {kind});
async function gh(cfg, path, opt = {}){
  const headers = {Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', Authorization: 'Bearer ' + cfg.token, 'X-GitHub-Api-Version': '2022-11-28'};
  const body = opt.body && JSON.stringify(opt.body);
  if (body) headers['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {method: opt.method || 'GET', headers, body, keepalive: !!body && body.length < 60000, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'}); }
  catch(e) { throw fail('offline'); }
  if (r.status === 401) throw fail('auth');
  if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after')))) throw fail('offline');
  if (r.status === 403) throw fail('auth');
  return r;
}
function b64(s){ const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); }

window.DSCore = Object.freeze({okId, rev, nextRev, uid, dayKey, fromDay, okDay, longDay, normPrompt, normEntry, normPerson, normSettings, normList, normRemoved, okMin,
  KEEP, draw, isDirty, mergeBox, removeRec, makeBackup, parseBackup, importEntries, whoText, asIdea, count, validCfg, fail, gh, b64});
/* 아이폰은 글자가 16px보다 작은 칸을 누르면 화면을 확대한다. 아이폰에서만 그 자동 확대를 끈다(두 손가락 확대는 그대로 된다). */
if (/iPhone|iPod/.test(navigator.userAgent)) document.querySelector('meta[name=viewport]').content += ', maximum-scale=1';
try { const t = JSON.parse(localStorage.getItem('daily-scene:theme')); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch(e) {}
})();
