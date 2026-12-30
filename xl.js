/* 엑셀 모드: 같은 화면을 스프레드시트처럼 그린다. 여기서는 HTML만 만들고, 누르기·저장·타이머는 app.js의 data-a와 id를 그대로 쓴다. */
(() => {
const C = window.DSCore, FILE = '업무일지_2026.xlsx', EXTRA = 14;
const ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#1e7145"/><path d="M4 4h8v8H4z" fill="none" stroke="#fff" stroke-width="1.2"/><path d="M4 8h8M8 4v8" stroke="#fff" stroke-width="1.2"/></svg>');
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0'), hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const len = e => C.count(e.text).all.toLocaleString('ko-KR'), first = t => (t.trim().split('\n')[0] || '빈 글').slice(0, 120);
const letters = n => Array.from({length: n}, (_, i) => String.fromCharCode(65 + i));
const FILL = '<span class="xc"></span>'.repeat(EXTRA);

/* 칸: 문자열 또는 [내용, 클래스] */
const row = (n, cells, o = {}) => `<${o.tag || 'div'} class="xr${o.cls ? ' ' + o.cls : ''}"${o.attr ? ' ' + o.attr : ''}><b class="xn">${n}</b>${cells.map(c => `<span class="xc${Array.isArray(c) ? ' ' + c[1] : ''}">${Array.isArray(c) ? c[0] : c}</span>`).join('')}${FILL}</${o.tag || 'div'}>`;
const head = n => `<div class="xr xh" aria-hidden="true"><b class="xn"></b>${letters(n + EXTRA).map(l => `<span class="xc">${l}</span>`).join('')}</div>`;
const blanks = (from, n, cols) => Array.from({length: Math.max(0, n)}, (_, i) => row(from + i, Array(cols).fill(''))).join('');
const btn = (a, t, x = '') => `<button type="button" class="xb" data-a="${a}" ${x}>${t}</button>`;

const TABS = [['today', '작성'], ['archive', '목록'], ['people', '명단'], ['settings', '설정']];
const FX = '<span class="xl-name" id="xl-name">A1</span><span class="xl-fxl">fx</span><span class="xl-val" id="xl-val"></span>';
const frame = (id, body, o = {}) => `<div class="xl-app">
  <div class="xl-top"><span class="xl-file">${FILE}</span><span class="status"></span></div>
  <div class="xl-menu"><a href="#settings">파일</a><span class="on">홈</span><span>삽입</span><span class="opt">페이지 레이아웃</span><span>수식</span><span class="opt">데이터</span><span class="opt">검토</span><button data-a="xl" title="기본 화면으로 (Ctrl+Shift+X)">보기</button></div>
  <div class="xl-ribbon" aria-hidden="true"><span class="big">붙여넣기</span><i></i><span>맑은 고딕 ▾</span><span>11 ▾</span><span class="big">가</span><span class="it">가</span><span class="un">가</span><i></i><span>≡</span><span>≡</span><span>≡</span><i></i><span>일반 ▾</span><span>%</span><span>,</span><i></i><span>조건부 서식 ▾</span><span>표 서식 ▾</span><span>셀 스타일 ▾</span><i></i><span>Σ 자동 합계 ▾</span></div>
  <div class="xl-fx">${o.fx || FX}</div>
  ${o.raw ? body : `<div class="xl-wrap ${id}">${body}</div>`}
  <nav class="xl-tabs" aria-label="메뉴">${TABS.map(([k, n]) => `<a href="#${k}"${k === id || (id === 'write' && k === 'today') ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
  <div class="xl-foot"><span>준비</span><span class="grow"></span>${o.foot || '<span>100%</span>'}</div></div>`;

const CATS = [['who', '인물'], ['where', '장소'], ['rule', '제약']];
const whoHTML = w => esc(w.text) + (w.desc ? ` <span class="desc">${esc(w.desc)}</span>` : '');
const promptRows = p => p.opener ? [['첫 문장', esc(p.opener)]] : CATS.map(([c, n]) => [n, c === 'who' ? whoHTML(p.who) : esc(p[c])]);

function today({today, op, mine, dr, minutes}){
  const r = []; const add = (cells, o) => r.push(row(r.length + 1, cells, o));
  add([C.longDay(today).slice(6).replace(/ \(.*/, ''), '', '', ''], {cls: 'bold'});
  add(['구분', '내용', '고정', '변경'], {cls: 'hd'});
  if (op) add(['첫 문장', [`<span class="opener"><span>${esc(dr.opener)}</span></span>`, 'wrap'], '', '']);
  else CATS.forEach(([c, n]) => { const on = !!dr.locks[c]; add([n, [c === 'who' ? whoHTML(dr.prompt.who) : esc(dr.prompt[c]), 'wrap'],
    btn('lock', on ? '고정됨' : '고정', `data-c="${c}" aria-pressed="${on}" aria-label="${n} 고정"`), btn('roll', '다시', `data-c="${c}" aria-label="${n} 다시 뽑기"${on ? ' disabled' : ''}`)]); });
  add(['', btn('roll-all', op ? '다른 문장 뽑기' : '전체 다시 뽑기'), '', '']);
  add(['', '', '', '']);
  add(['방식', [['cards', '키워드'], ['opener', '첫 문장']].map(([k, n]) => btn('mode', n, `data-m="${k}" aria-pressed="${op === (k === 'opener')}"`)).join(''), '', '']);
  add(['시간(분)', [`<input id="minutes" type="number" inputmode="numeric" min="1" max="180" value="${minutes}" aria-label="쓸 시간(분)">`, 'inp'], '', '']);
  add(['', btn('start', '쓰기 시작'), '', '']);
  if (mine.length) { add(['', '', '', '']); add(['시각', '오늘 쓴 글', '글자 수', ''], {cls: 'hd'});
    mine.forEach(e => add([hm(e.createdAt), btn('resume', esc(first(e.text)), `data-id="${e.id}"`), [len(e), 'num'], ''])); }
  return frame('today', head(4) + r.join('') + blanks(r.length + 1, 40 - r.length, 4));
}

function write(ses){
  const ps = promptRows(ses.prompt);
  return frame('write', `<div class="xl-sheet write-sheet">${head(4)}${ps.map(([k, v], i) => row(i + 1, [k, [v, 'wrap span'], '', ''], {cls: 'pr'})).join('')}
    <div class="xl-body"><div class="xl-gut" data-from="${ps.length + 1}" aria-hidden="true"></div><textarea id="text" aria-label="본문" spellcheck="false" autocapitalize="off"></textarea></div></div><p id="say" class="sr" role="status"></p>`,
  {raw: true, fx: `<span class="xl-time"><button id="clock" data-a="time" title="시간 바꾸기" aria-expanded="false" aria-controls="times"></button><button class="ic" id="toggle" data-a="toggle"></button><span id="paused" hidden>일시정지</span></span><span class="xl-fxl">fx</span><span class="xl-val"><span id="times" hidden>${btn('add', '−1분', 'data-n="-1"')}${btn('add', '+1분', 'data-n="1"')}${btn('add', '+5분', 'data-n="5"')}${btn('reset', `처음부터 (${Math.round(ses.total / 60000)}분)`)}</span></span>`,
    foot: '<span id="count"></span><button data-a="leave">나가기</button>'});
}

const archive = ({q, favOnly, openId}) => frame('archive', openId ? '<div id="detail"></div>' : '<div id="list"></div>',
  openId ? {} : {fx: `<button class="xl-name" data-a="fav-only" aria-pressed="${favOnly}" title="즐겨찾기만 보기">★만 보기</button><span class="xl-fxl">fx</span><input id="q" type="search" class="xl-val" placeholder="본문 검색" aria-label="본문 검색" value="${esc(q)}">`});
function list(hit, {day, any, excerpt}){
  const r = [row(1, ['날짜', '내용', '글자 수', '★'], {cls: 'hd'})]; const add = (c, o) => r.push(row(r.length + 1, c, o));
  if (day) add([day, btn('day-off', '이 날짜만 보는 중 · 전체 보기'), '', '']);
  if (!hit.length) add(['', any ? '조건에 맞는 글이 없습니다.' : '아직 보관한 글이 없습니다.', '', '']);
  hit.forEach(e => add([`${e.date.slice(2)} ${hm(e.createdAt)}`, excerpt(e.text), [len(e), 'num'], e.fav ? '★' : ''], {tag: 'a', attr: `href="#archive/${e.id}"`}));
  return head(4) + r.join('') + blanks(r.length + 1, 40 - r.length, 4);
}
function detail(e, ed){
  const rows = [['날짜', `<span class="when">${C.longDay(e.date)} ${hm(e.createdAt)} <span>${len(e)}자</span></span>`], ...promptRows(e.prompt),
    ['작업', `<a class="xb" href="#archive">목록</a>${btn('fav', '★', `aria-pressed="${e.fav}" aria-label="즐겨찾기"`)}${btn('copy', '글감으로 복사')}${btn('edit', ed ? '수정 마치기' : '수정')}${btn('del', '삭제')}`]];
  return `<div class="xl-sheet">${head(4)}<div>${rows.map(([k, v], i) => row(i + 1, [k, [v, 'wrap span'], '', ''], {cls: 'pr'})).join('')}</div>
    <div class="xl-body"><div class="xl-gut" data-from="${rows.length + 1}" aria-hidden="true"></div>${ed ? '<textarea id="edit" aria-label="본문 수정" spellcheck="false"></textarea>' : '<div class="body"></div>'}</div></div>`;
}

function people(ps, editing, mix){
  const r = []; const add = (c, o) => r.push(row(r.length + 1, c, o));
  const form = p => add([[`<input name="name" maxlength="100" placeholder="이름" aria-label="이름" value="${esc(p ? p.name : '')}" required>`, 'inp'], [`<input name="desc" maxlength="1000" placeholder="한 줄 설명" aria-label="한 줄 설명" value="${esc(p ? p.desc : '')}">`, 'inp'],
    `<button class="xb primary">${p ? '저장' : '등록'}</button>`, p ? btn('p-cancel', '취소') : ''], {tag: 'form', cls: 'pform', attr: `autocomplete="off" data-id="${p ? p.id : ''}"`});
  add(['이름', '설명', '수정', '삭제'], {cls: 'hd'});
  if (!editing) form(null);
  ps.forEach(p => p.id === editing ? form(p) : add([esc(p.name), [esc(p.desc), 'wrap'], btn('p-edit', '수정', `data-id="${p.id}"`), btn('p-del', '삭제', `data-id="${p.id}"`)]));
  add(['', '', '', '']); add(['', `<label class="xcheck"><input type="checkbox" id="mix"${mix ? ' checked' : ''}>제시어에 내 인물 섞기</label>`, '', '']);
  return frame('people', head(4) + r.join('') + blanks(r.length + 1, 40 - r.length, 4));
}
const settings = html => frame('settings', `<main class="settings">${html}</main>`);

/* 왼쪽 줄 번호를 본문 높이에 맞춘다 */
const LH = 22;
function gutter(){
  const g = $('.xl-gut'), el = $('#text,#edit,.xl-body .body'); if (!g || !el) return;
  const n = Math.max(40, Math.ceil(el.scrollHeight / LH) + 1), from = +g.dataset.from;
  if (g.childElementCount !== n) g.innerHTML = Array.from({length: n}, (_, i) => `<span>${from + i}</span>`).join('');
}
function follow(ta){ const g = $('.xl-gut'), s = () => { gutter(); g.scrollTop = ta.scrollTop; }; ta.addEventListener('scroll', s); ta.addEventListener('input', s); s(); }
function after(){ gutter(); const c = $('.xl-wrap .xr:not(.xh) .xc'); if (c && $('#xl-name')) pick(c); }
function pick(c){
  $$('.xc.sel').forEach(x => x.classList.remove('sel')); c.classList.add('sel');
  const r = c.parentElement; $('#xl-name').textContent = letters(26)[[...r.children].indexOf(c) - 1] + r.firstElementChild.textContent;
  const i = c.querySelector('input'); $('#xl-val').textContent = i ? (i.type === 'checkbox' ? c.textContent : i.value) : c.textContent;
}
document.addEventListener('click', e => { const c = e.target.closest && e.target.closest('.xl-wrap .xr:not(.xh) .xc'); if (c && $('#xl-name')) pick(c); });

function dress(on){
  document.documentElement.classList.toggle('xl', on); document.title = on ? FILE : '하루 한 장면';
  $('link[rel=icon]').href = on ? ICON : 'icon-180.png';
}
window.DSXL = Object.freeze({dress, today, write, archive, list, detail, people, settings, gutter, follow, after});
})();
