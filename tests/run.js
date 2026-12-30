/* 실제 브라우저로 앱을 조작한다. GitHub는 메모리 안의 가짜 저장소로 대신한다. */
const {chromium, devices} = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const DIR = path.join(__dirname, '..'), SHOT = process.env.SHOTS;
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? '통과  ' : '실패  ') + n + (c ? '' : '  → ' + JSON.stringify(x))); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const repo = {files: {}, blobs: {}, private: true, puts: 0, offline: false};
const TOKEN = 'github_pat_TESTTESTTESTTESTTEST';
async function mock(ctx){
  await ctx.route('https://api.github.com/**', async rt => {
    if (repo.offline) return rt.abort();
    const rq = rt.request(), u = new URL(rq.url()), p = u.pathname.replace('/repos/me/daily-scene-data', '');
    const h = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'};
    const send = (status, b) => rt.fulfill({status, headers: h, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b)});
    if (rq.method() === 'OPTIONS') return send(204, '');
    if (rq.headers().authorization !== 'Bearer ' + TOKEN) return send(401, {});
    if (p === '') return send(200, {private: repo.private});
    if (p === '/contents/data') return Object.keys(repo.files).length ? send(200, Object.entries(repo.files).map(([path, sha]) => ({path, sha}))) : send(404, {});
    if (p.startsWith('/git/blobs/')) return send(200, repo.blobs[p.slice(11)]);
    if (rq.method() === 'PUT' && repo.readonly) return send(403, {});
    if (rq.method() === 'PUT') { const f = p.slice(10), b = rq.postDataJSON(); if ((repo.files[f] || undefined) !== b.sha) return send(409, {}); const t = Buffer.from(b.content, 'base64').toString(), sha = crypto.createHash('sha1').update(t + Math.random()).digest('hex'); repo.files[f] = sha; repo.blobs[sha] = t; repo.puts++; return send(200, {content: {sha}}); }
    send(404, {});
  });
}
(async () => {
  const srv = http.createServer((q, s) => { const f = path.join(DIR, q.url.split('?')[0] === '/' ? 'index.html' : path.normalize(q.url.split('?')[0])); fs.readFile(f, (e, b) => e ? (s.writeHead(404), s.end()) : (s.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'text/plain'}), s.end(b))); }).listen(0);
  await new Promise(r => srv.once('listening', r)); const URL0 = `http://localhost:${srv.address().port}/`;
  const br = await chromium.launch(), errs = [];
  const open = async (opt = {}) => { const c = await br.newContext({viewport: {width: 1180, height: 760}, deviceScaleFactor: SHOT ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...opt}); await mock(c); if (!SHOT) await c.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({contentType: 'text/css', body: ''})); c.setDefaultTimeout(6000); const p = await c.newPage(); watch(p); await p.goto(URL0); return p; };
  const watch = p => { p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); }); };
  const shot = async (p, n) => { if (SHOT) { await p.evaluate(() => document.fonts.ready); await wait(250); await p.screenshot({path: path.join(SHOT, n + '.png')}); } };
  const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem('daily-scene:' + k)), k);
  const allE = p => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('daily-scene:e:')).map(k => JSON.parse(localStorage[k]).v));
  const slots = p => p.$$eval('.slot p', a => a.map(x => x.textContent));
  const go = async (p, h) => { await p.evaluate(h => { location.hash = h; }, h); await wait(80); };
  const connect = async (p) => { await go(p, 'settings'); await p.fill('[name=owner]', 'me'); await p.fill('[name=token]', TOKEN); await p.click('#ghf .primary'); await p.waitForFunction(() => /연결했|않았|만료|못했|없습니다/.test(document.querySelector('#ghmsg')?.textContent || '')); return p.textContent('#ghmsg'); };
  const syncUI = async p => { await go(p, 'settings'); await p.evaluate(() => { document.querySelector('#ghmsg').textContent = ''; }); await p.click('[data-a=sync]'); await p.waitForFunction(() => document.querySelector('#ghmsg').textContent); return p.textContent('#ghmsg'); };

  console.log('\n[제시어]');
  let A = await open();
  const cnt = await A.evaluate(() => Object.values(DSPrompts).map(x => new Set(x).size)); console.log('      개수', cnt.join(' ')); ok('종류별 60개 이상, 중복 없음', cnt.every(n => n >= 60), cnt);

  await A.click('[data-a=lock][data-c=where]'); await shot(A, 'today-pc'); const s0 = await slots(A); const seen = [[s0[0]], [s0[1]], [s0[2]]];
  for (let i = 0; i < 28; i++) { await A.click('[data-a=roll-all]'); (await slots(A)).forEach((t, j) => seen[j].push(t)); }
  ok('고정한 항목은 그대로', new Set(seen[1]).size === 1); ok('29번 뽑는 동안 겹치지 않음', new Set(seen[0]).size === 29 && new Set(seen[2]).size === 29);
  const b1 = await slots(A); await A.click('[data-a=roll][data-c=rule]'); const b2 = await slots(A); ok('항목 하나만 다시 뽑기', b1[0] === b2[0] && b1[1] === b2[1] && b1[2] !== b2[2]);
  await A.reload(); ok('새로고침해도 제시어 유지', (await slots(A)).join() === b2.join());
  await go(A, 'people'); await A.fill('[name=name]', '서윤'); await A.fill('[name=desc]', '비밀을 못 지키는 약사'); await A.keyboard.press('Enter'); await A.fill('[name=name]', '도현'); await A.keyboard.press('Enter');
  ok('내 인물 등록', (await A.$$('.plist li')).length === 2);
  await A.click('.plist li:has-text("도현") [data-a=p-edit]'); await A.fill('.plist [name=desc]', '전직 형사'); await A.keyboard.press('Enter'); ok('내 인물 수정', /전직 형사/.test(await A.textContent('.plist'))); await shot(A, 'people-pc');
  const rate = async () => { await go(A, 'today'); let n = 0; for (let i = 0; i < 120; i++) { await A.click('[data-a=roll][data-c=who]'); if (/서윤|도현/.test((await slots(A))[0])) n++; } return n; };
  const r1 = await rate(); ok(`내 인물이 가끔 나옴 (120번 중 ${r1}번)`, r1 > 5 && r1 < 60);
  await go(A, 'people'); await A.uncheck('#mix'); ok('끄면 나오지 않음', await rate() === 0);
  await go(A, 'people'); await A.click('.plist li:has-text("도현") [data-a=p-del]'); await A.click('dialog .danger'); ok('내 인물 삭제', (await A.$$('.plist li')).length === 1);

  console.log('\n[쓰기, 자동 저장, 복구]');
  await go(A, 'today'); const pr = await slots(A); await A.click('[data-a=start]'); await A.waitForSelector('#text');
  ok('타이머 기본 10분', /^(10:00|09:5\d)$/.test(await A.textContent('#clock')), await A.textContent('#clock'));
  await A.keyboard.type('비가 그쳤다.\n아무도 우산을 접지 않았다.'); await wait(2200);
  ok('글자 수', /^22자 · 공백 빼고 18자$/.test(await A.textContent('#count')), await A.textContent('#count')); await shot(A, 'write-pc');
  const before = await A.textContent('#clock'); await A.reload(); await A.waitForSelector('#text');
  ok('새로고침 후 글 복구', await A.inputValue('#text') === '비가 그쳤다.\n아무도 우산을 접지 않았다.');
  const af = await A.textContent('#clock'); const sec = t => { const [m, s] = t.split(':').map(Number); return m * 60 + s; }; ok(`새로고침 후 남은 시간 복구 (${before} → ${af}, 일시정지)`, Math.abs(sec(before) - sec(af)) <= 1 && await A.isVisible('#paused'));
  const ctxA = A.context(); await A.type('#text', ' 끝.'); await A.close({runBeforeUnload: false}); A = await ctxA.newPage(); watch(A); await A.goto(URL0); await A.waitForSelector('#text');
  ok('창을 닫았다 열어도 마지막 글자까지 복구', (await A.inputValue('#text')).endsWith(' 끝.'));

  console.log('\n[타이머]');
  const t1 = await A.textContent('#clock'); await wait(1500); ok('일시정지 중에는 줄지 않음', t1 === await A.textContent('#clock'));
  await A.click('#toggle'); await wait(1600); const t2 = await A.textContent('#clock'); ok('계속하면 다시 줄어듦', sec(t2) < sec(t1), [t1, t2]);
  await A.click('#toggle'); await A.click('#clock'); const t3 = sec(await A.textContent('#clock')); await A.click('[data-a=add][data-n="5"]'); ok('5분 늘리기', sec(await A.textContent('#clock')) === t3 + 300);
  await A.click('[data-a=leave]'); await A.click('[data-a=resume]'); ok('나갔다 이어 써도 글 유지', (await A.inputValue('#text')).endsWith(' 끝.')); await A.click('[data-a=leave]');
  const F = await open(); await F.clock.install(); await F.reload(); await F.fill('#minutes', '3'); await F.click('[data-a=start]'); await F.clock.runFor(100); ok('시작 전 시간 변경 (3분)', (await F.textContent('#clock')) === '03:00', await F.textContent('#clock'));
  await F.type('#text', '아직 쓰는 중'); await F.clock.runFor(181000); ok('0이 되면 화면에 표시', await F.textContent('#clock') === '시간이 다 됐습니다'); await F.type('#text', ' 그래도 이어서'); await shot(F, 'write-done');
  ok('끝난 뒤에도 쓰고 저장됨', (await allE(F))[0].text === '아직 쓰는 중 그래도 이어서'); ok('소리 재생 코드 없음', !/new Audio|AudioContext|<audio/.test(fs.readFileSync(DIR + '/app.js', 'utf8')));
  await F.context().close();

  console.log('\n[보관함]');
  await go(A, 'today'); await A.click('[data-a=roll-all]'); await A.click('[data-a=start]'); await A.type('#text', '두 번째 글. 고양이가 <b>창틀</b>에 앉았다.'); await A.click('[data-a=leave]');
  await A.click('[data-a=start]'); await A.click('[data-a=leave]'); ok('하루 두 편 저장, 빈 글은 남지 않음', (await allE(A)).length === 2);
  await go(A, 'archive'); ok('달력에 쓴 날 표시', (await A.$$('.days button')).length === 1);
  await A.fill('#q', '고양이'); ok('본문 검색', (await A.$$('#list li')).length === 1 && await A.textContent('mark') === '고양이'); await A.click('#list a');
  ok('HTML이 글자로만 보임', (await A.textContent('.body')).includes('<b>창틀</b>')); await A.click('[data-a=fav]'); await A.fill('#q', ''); await A.click('[data-a=fav-only]'); ok('즐겨찾기만 보기', (await A.$$('#list li')).length === 1); await A.click('[data-a=fav-only]');
  await A.click('#list li:has-text("비가")>a'); await A.waitForFunction(() => /비가/.test(document.querySelector('.body').textContent)); const pd = await A.$$eval('#detail dd', a => a.map(x => x.textContent.trim())); ok('당시 제시어 함께 저장', pd[1] === pr[1] && pd[2] === pr[2], [pd, pr]);
  await A.click('[data-a=copy]'); await wait(150); const clip = (await A.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, ''); ok('글감으로 복사', /^\[하루 한 장면\] \d{4}년 .+\n\n인물: .+\n장소: .+\n제약: .+\n\n비가 그쳤다\.\n/.test(clip), clip); console.log(clip.replace(/^/gm, '      | '));
  await A.click('[data-a=edit]'); await A.type('#edit', ' (고침)'); await A.reload(); ok('수정 자동 저장', (await A.textContent('.body')).includes('(고침)')); await shot(A, 'archive-pc');

  console.log('\n[첫 문장]');
  await go(A, 'today'); const kw = await slots(A); await A.click('[data-m=opener]'); const op = () => A.textContent('.opener p'); const os0 = [await op()]; for (let i = 0; i < 28; i++) { await A.click('[data-a=roll-all]'); os0.push(await op()); }
  ok('29번 뽑는 동안 겹치지 않음', new Set(os0).size === 29); await shot(A, 'opener-pc'); await A.reload(); ok('새로고침해도 방식과 문장 유지', await op() === os0[28]);
  const n0 = (await allE(A)).length; await A.click('[data-a=start]'); ok('첫 문장이 본문에 들어가 있음', await A.inputValue('#text') === os0[28] + ' '); await A.reload(); await A.waitForSelector('#text'); ok('쓰기 전에 새로고침해도 첫 문장 유지', await A.inputValue('#text') === os0[28] + ' ');
  await A.click('[data-a=leave]'); ok('이어 쓰지 않으면 보관하지 않음', (await allE(A)).length === n0);
  await A.click('[data-a=start]'); await A.waitForSelector('#text'); await A.keyboard.type('그리고 이어 쓴 글.'); await A.reload(); await A.waitForSelector('#text'); ok('이어 쓴 글 복구', await A.inputValue('#text') === os0[28] + ' 그리고 이어 쓴 글.'); await shot(A, 'opener-write');
  await A.click('[data-a=leave]'); const oe = (await allE(A)).find(e => e.prompt.opener); await go(A, 'archive/' + oe.id); ok('보관함에 첫 문장 함께 저장', (await A.textContent('#detail .prompt')).includes(os0[28])); await A.click('[data-a=copy]'); await wait(150); ok('글감 복사 형식', (await A.evaluate(() => navigator.clipboard.readText())).includes('첫 문장: ' + os0[28]));
  ok('백업을 거쳐도 첫 문장 정보 유지', await A.evaluate(e => DSCore.parseBackup(JSON.stringify(DSCore.makeBackup([e], [], null))).entries[0].prompt.opener === e.prompt.opener, oe));
  await A.click('[data-a=del]'); await A.click('dialog .danger'); await go(A, 'today'); await A.click('[data-m=cards]'); ok('키워드는 그대로 남아 있음', (await slots(A)).join() === kw.join());

  console.log('\n[엑셀 모드]');
  { const G = await open(), t0 = await G.title(), chk = async (n, p) => { const o = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.xl-app')].map(x => x.scrollWidth - innerWidth)]); ok(n + ': 가로 넘침 없음', o.every(v => v <= 0), o); };
  await go(G, 'settings'); await G.click('[data-a=xl]'); ok('설정에서 켜기, 탭 제목이 파일 이름으로 바뀜', /xlsx$/.test(await G.title()) && await G.isVisible('.xl-app')); await G.reload(); ok('새로고침해도 유지', await G.isVisible('.xl-app'));
  await go(G, 'today'); const kw0 = await G.$$eval('.xc.wrap', a => a.map(x => x.textContent)); await G.click('[data-a=lock][data-c=who]'); await G.click('[data-a=roll-all]'); const kw1 = await G.$$eval('.xc.wrap', a => a.map(x => x.textContent)); ok('고정과 다시 뽑기', kw0[0] === kw1[0] && kw0[1] !== kw1[1]); await shot(G, 'xl-today');
  await G.click('[data-a=start]'); await G.waitForSelector('#text'); await G.keyboard.type('엑셀에서 쓴 글\n둘째 줄'); await wait(1200); ok('타이머와 글자 수', sec(await G.textContent('#clock')) < 600 && /^12자/.test(await G.textContent('#count')), [await G.textContent('#clock'), await G.textContent('#count')]); await shot(G, 'xl-write');
  await G.keyboard.press('Control+Shift+X'); ok('쓰는 중 단축키로 기본 화면, 글과 제목 그대로', await G.title() === t0 && await G.isVisible('.write') && (await G.inputValue('#text')).endsWith('둘째 줄')); await G.keyboard.type('!'); await G.keyboard.press('Control+Shift+X'); await G.reload(); await G.waitForSelector('.xl-app #text'); ok('엑셀 모드에서도 새로고침 복구', (await G.inputValue('#text')).endsWith('둘째 줄!'));
  await G.click('[data-a=toggle]'); await wait(1300); const c1 = await G.textContent('#clock'); await G.click('[data-a=toggle]'); await G.click('#clock'); await G.click('[data-a=add][data-n="5"]'); ok('일시정지와 시간 늘리기', sec(await G.textContent('#clock')) >= sec(c1) + 298); await G.click('[data-a=leave]');
  await go(G, 'archive'); await G.fill('#q', '엑셀에서'); ok('검색', (await G.$$('a.xr')).length === 1); await shot(G, 'xl-archive'); await G.click('a.xr'); await G.click('[data-a=edit]'); await G.type('#edit', ' 고침'); await G.click('[data-a=edit]'); await G.click('[data-a=fav]'); const ge = (await allE(G))[0]; ok('수정과 즐겨찾기', ge.text.endsWith('고침') && ge.fav); await shot(G, 'xl-detail');
  await go(G, 'people'); await G.fill('[name=name]', '김대리'); await G.keyboard.press('Enter'); ok('인물 등록', /김대리/.test(await G.textContent('.xl-wrap'))); await shot(G, 'xl-people');
  const I = await open({...(({defaultBrowserType, ...d}) => d)(devices['iPhone 14']), permissions: []}); await I.evaluate(([e, p]) => { for (const [k, v] of e) localStorage.setItem(k, v); }, [await G.evaluate(() => Object.entries(localStorage))]); await I.reload();
  for (const h of ['today', 'archive', 'archive/' + ge.id, 'people', 'settings']) { await go(I, h); await shot(I, 'xl-phone-' + h.slice(0, 9).replace('/', '-d')); await chk('휴대폰 ' + h.split('-')[0].slice(0, 8), I); } await go(I, 'today'); await I.tap('[data-a=start]'); await I.type('#text', '휴대폰에서 쓰는 글'); await shot(I, 'xl-phone-write'); await chk('휴대폰 쓰기', I);
  await go(G, 'archive/' + ge.id); await G.click('[data-a=del]'); await G.click('dialog .danger'); ok('삭제', !(await allE(G)).length); await G.click('.xl-menu [data-a=xl]'); ok("'보기'로 기본 화면", !(await G.isVisible('.xl-app')) && await G.title() === t0); await G.context().close(); await I.context().close(); }

  console.log('\n[백업]');
  await go(A, 'settings'); const [dl] = await Promise.all([A.waitForEvent('download'), A.click('[data-a=export]')]); const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ds-')), 'b.json'); await dl.saveAs(tmp); const orig = await allE(A);
  await go(A, 'archive'); await A.click('#list li:has-text("고양이")>a'); await A.click('[data-a=del]'); await A.click('dialog [value=no]'); ok('삭제 취소하면 그대로', (await allE(A)).length === 2); await A.click('[data-a=del]'); await A.click('dialog .danger'); ok('확인 후 삭제', (await allE(A)).length === 1);
  const imp = async (p, f) => { await go(p, 'settings'); await p.setInputFiles('#file', f); await p.waitForFunction(() => document.querySelector('#bkmsg').textContent); return p.textContent('#bkmsg'); };
  let msg = await imp(A, tmp); ok('지운 글을 백업에서 되살림: ' + msg, (await allE(A)).length === 2);
  await A.reload(); await imp(A, tmp); ok('같은 백업을 다시 불러와도 늘지 않음', (await allE(A)).length === 2);
  const N = await open(); await imp(N, tmp); const strip = a => JSON.stringify(a.map(({updatedAt, ...x}) => x).sort((x, y) => x.id < y.id ? -1 : 1)); ok('빈 브라우저에 불러오면 글·제시어·즐겨찾기 모두 같음', strip(await allE(N)) === strip(orig)); await go(N, 'people'); ok('내 인물도 복구', /서윤/.test(await N.textContent('main')));
  fs.writeFileSync(tmp + '2', '{"깨진'); ok('깨진 파일은 거절', /바뀐 내용은 없습니다/.test(await imp(N, tmp + '2')) && (await allE(N)).length === 2);
  const mod = JSON.parse(fs.readFileSync(tmp)); mod.entries.find(e => /비가/.test(e.text)).text = '전혀 다른 내용'; fs.writeFileSync(tmp + '3', JSON.stringify(mod)); await go(N, 'today'); await imp(N, tmp + '3'); const after = await allE(N); ok('내용이 다르면 덮어쓰지 않고 따로 추가', after.length === 3 && after.some(e => /비가/.test(e.text)) && after.some(e => e.text === '전혀 다른 내용'));
  await N.context().close();

  console.log('\n[두 기기 맞추기 - 가짜 GitHub]');
  repo.private = false; ok('공개 저장소는 연결 거부', /공개 상태/.test(await connect(A)) && !repo.puts && !(await ls(A, 'github'))); repo.private = true;
  { const Z = await open(); repo.readonly = true; const m = await connect(Z); ok('빈 앱도 읽기 전용 토큰이면 알려 줌', /권한이 없습니다/.test(m), m); repo.readonly = false; const m2 = await connect(Z); ok('빈 앱을 연결하면 설정 파일을 올림', /연결했습니다/.test(m2) && !!repo.files['data/profile.json'], m2); const n = repo.puts; await syncUI(Z); ok('그 뒤에는 다시 올리지 않음', repo.puts === n); await Z.context().close(); }
  ok('연결', /연결했습니다/.test(await connect(A)), await A.textContent('#ghmsg')); await shot(A, 'settings-pc');
  const iph = {...devices['iPhone 14']}; delete iph.defaultBrowserType; const B = await open({...iph, colorScheme: 'dark', permissions: []}); await connect(B);
  ok('휴대폰에서 같은 글이 보임', strip(await allE(A)) === strip(await allE(B)));
  await go(A, 'today'); await A.click('[data-a=start]'); await A.type('#text', 'PC에서 쓴 글'); await go(B, 'today'); await B.tap('[data-a=start]'); await B.type('#text', '휴대폰에서 쓴 글'); await shot(B, 'write-phone'); await A.click('[data-a=leave]'); await B.tap('[data-a=leave]'); await wait(1500); await syncUI(A); await syncUI(B); await syncUI(A);
  ok('양쪽에서 동시에 쓴 글이 모두 합쳐짐', (await allE(A)).length === 4 && strip(await allE(A)) === strip(await allE(B)), [(await allE(A)).length, (await allE(B)).length]);
  const id = (await allE(A)).find(e => e.text === 'PC에서 쓴 글').id; const edit = async (p, t) => { await go(p, 'archive/' + id); await p.click('[data-a=edit]'); await p.type('#edit', t); await p.click('[data-a=edit]'); };
  await edit(A, ' 가'); await edit(B, ' 나'); await syncUI(A); await syncUI(B); await syncUI(A); const tx = (await allE(A)).map(e => e.text); ok('같은 글을 다르게 고치면 둘 다 남음', tx.includes('PC에서 쓴 글 가') && tx.includes('PC에서 쓴 글 나') && strip(await allE(A)) === strip(await allE(B)), tx);
  await go(A, 'archive/' + id); await A.click('[data-a=del]'); await A.click('dialog .danger'); await syncUI(A); await syncUI(B); ok('삭제도 다른 기기에 반영', (await allE(B)).length === 4 && !(await allE(B)).some(e => e.id === id));
  repo.offline = true; await go(B, 'today'); await B.tap('[data-a=start]'); await B.type('#text', '인터넷 없이 쓴 글'); await B.tap('[data-a=leave]'); await wait(300); const st = await B.textContent('.status'); repo.offline = false; await syncUI(B); await syncUI(A); ok(`끊겨도 보관 후 올림 ("${st}")`, /이 기기에 보관/.test(st) && (await allE(A)).some(e => e.text === '인터넷 없이 쓴 글'));
  const p0 = repo.puts; await syncUI(A); await syncUI(B); ok('바뀐 게 없으면 올리지 않음', repo.puts === p0, repo.puts - p0);
  ok('토큰이 올라간 파일이나 백업에 없음', !Object.values(repo.blobs).some(t => t.includes(TOKEN)) && !fs.readFileSync(tmp, 'utf8').includes('github_pat'));
  for (const h of ['today', 'archive', 'archive/' + (await allE(B))[0].id, 'people', 'settings']) { await go(B, h); await shot(B, 'phone-' + h.split('/').map((x, i) => i ? 'detail' : x).join('-')); const o = await B.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`휴대폰 ${h.split('/').length > 1 ? '글 보기' : h}: 가로 넘침 없음`, o <= 0, o); }
  await B.emulateMedia({colorScheme: 'light'}); await go(B, 'today'); await shot(B, 'phone-today-light'); await A.emulateMedia({colorScheme: 'dark'}); await go(A, 'archive/' + (await allE(A))[0].id); await shot(A, 'archive-pc-dark');
  ok('화면 오류 없음', !errs.length, errs); await br.close(); srv.close(); console.log(bad ? `\n실패 ${bad}개` : '\n모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
