// 사용법: node tools/e2e-calendar-mode.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-11-12 — 킹오더일정(?mode=calendar): 휴대폰 전용 일정 화면
const http = require('http'), fs = require('fs'), path = require('path'), pp = require('puppeteer-core');
const ROOT = process.argv[2] || '.';
const SHOTS = process.argv[3] || '';
const PORT = 8817;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    if (p === '/config/app-config.js') { r.writeHead(200); return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};"); }
    if (p.startsWith('/api/')) { r.writeHead(404); return r.end('{}'); }
    fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); r.end(b); });
});
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const ADMIN = { email: 'daniel@kingorder.co.kr', dept: 'admin', name: '정장훈' };

// 시험 일정 — 오늘 · 내일 (브라우저 안에서 실행)
function seedSchedules() {
    const t = ymd(new Date()); const d2 = new Date(); d2.setDate(d2.getDate() + 1); const t2 = ymd(d2);
    schedules.push({ id: 'e2e-a', title: '팀 주간회의', date: t, startTime: '09:30', endTime: '10:00', calendar: 'team', dept: 'admin', salesperson: '정장훈', createdBy: 'daniel@kingorder.co.kr', attendees: [] });
    schedules.push({ id: 'e2e-b', title: '영업 미팅 — 강남 고객사', date: t, startTime: '10:00', endTime: '11:00', calendar: 'sales-share', dept: 'sales', salesperson: '김영업', createdBy: 'kim@kingorder.co.kr', createdAt: new Date().toISOString(), attendees: [{ name: '정장훈', status: 'pending' }] });
    schedules.push({ id: 'e2e-c', title: '키오스크 설치', date: t2, startTime: '14:00', endTime: '16:00', calendar: 'install-as', dept: 'ops', salesperson: '박설치', createdBy: 'park@kingorder.co.kr', createdAt: new Date().toISOString(), attendees: [] });
    renderCalendar();
}

async function openPage(br, url, w, h) {
    const pg = await br.newPage();
    await pg.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
    const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    pg.on('dialog', d => d.accept());
    await pg.goto(url, { waitUntil: 'networkidle0' });
    await pg.waitForFunction(() => document.documentElement.hasAttribute('data-kob-ready'), { timeout: 20000 });
    pg.__errs = errs;
    return pg;
}

// 화면의 '오늘'을 정한 날짜 09:00 으로 맞춰 엽니다 — 월초 · 월말에 따라 결과가 달라지는 시험용 (실제 날짜와 관계없이 같은 결과)
async function openPageOn(br, day, url, w, h) {
    const pg = await br.newPage();
    await pg.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
    await pg.evaluateOnNewDocument(`(()=>{const R=Date,off=new R('${day}T09:00:00').getTime()-R.now();class D extends R{constructor(...a){a.length?super(...a):super(R.now()+off)}static now(){return R.now()+off}};window.Date=D;})()`);
    const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    pg.on('dialog', d => d.accept());
    await pg.goto(url, { waitUntil: 'networkidle0' });
    await pg.waitForFunction(() => document.documentElement.hasAttribute('data-kob-ready'), { timeout: 20000 });
    pg.__errs = errs;
    return pg;
}

srv.listen(PORT, async () => {
    const br = await pp.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
    const base = `http://localhost:${PORT}/`;
    try {
        // ---------- Task 1: 일정 전용 주소 ----------
        console.log('[1] 일정 전용 주소 ?mode=calendar');
        const pg = await openPage(br, base + '?mode=calendar', 390, 844);
        const head = await pg.evaluate(() => ({
            mode: document.documentElement.dataset.mode,
            title: document.title,
            manifest: (document.getElementById('pwa-manifest') || {}).href || '',
            appleTitle: (document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || '',
            loginVisible: !document.getElementById('login-view').classList.contains('hidden') && getComputedStyle(document.getElementById('login-view')).display !== 'none'
        }));
        ok(head.mode === 'calendar', `data-mode = calendar (얻음 ${head.mode})`);
        ok(head.title.includes('일정'), `창 제목에 '일정' (얻음 ${head.title})`);
        ok(/dev-calendar\.webmanifest$/.test(head.manifest), `manifest = dev-calendar.webmanifest (얻음 ${head.manifest})`);
        ok(head.appleTitle === '[DEV]킹오더일정', `홈 화면 이름 [DEV]킹오더일정 (얻음 ${head.appleTitle})`);
        ok(head.loginVisible, '로그인 전에는 로그인 화면');
        const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/pwa/calendar.webmanifest'), 'utf8'));
        ok(mf.start_url === '/?mode=calendar' && mf.short_name === '킹오더일정', 'calendar.webmanifest start_url · short_name');

        await pg.evaluate(u => enterApp(u), ADMIN);
        await new Promise(r => setTimeout(r, 500));
        const inApp = await pg.evaluate(() => {
            const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
            const secs = Array.from(document.querySelectorAll('.content-section')).filter(s => !s.classList.contains('hidden')).map(s => s.id);
            return {
                cal: vis(document.getElementById('sec-calendar-center')),
                others: secs.filter(id => id !== 'sec-calendar-center'),
                sidebar: vis(document.getElementById('sidebar')),
                header: vis(document.querySelector('#app-view header'))
            };
        });
        ok(inApp.cal, '로그인 뒤 일정캘린더 화면이 보임');
        ok(inApp.others.length === 0, `다른 화면은 모두 숨김 (얻음 ${inApp.others.join(',')})`);
        ok(!inApp.sidebar, '왼쪽 메뉴 숨김');
        ok(!inApp.header, '그룹웨어 머리 줄 숨김');
        // 다른 화면으로 가려 해도 일정 화면에 머무름
        await pg.evaluate(() => { try { navigate('dashboard', null); } catch (e) { } });
        ok(await pg.evaluate(() => !document.getElementById('sec-calendar-center').classList.contains('hidden')), '다른 화면으로 이동해도 일정 화면 유지');

        await pg.evaluate(() => handleLogout());
        await new Promise(r => setTimeout(r, 300));
        const out = await pg.evaluate(() => ({ q: location.search, login: !document.getElementById('login-view').classList.contains('hidden') }));
        ok(/mode=calendar/.test(out.q) && out.login, '로그아웃 후 주소에 mode=calendar 유지 · 로그인 칸 보임');
        ok(pg.__errs.length === 0, '스크립트 오류 없음 ' + pg.__errs.join(' | '));
        await pg.close();

        // ---------- Task 2: 휴대폰 배치 ----------
        for (const W of [360, 390, 430]) {
            console.log(`[2] 휴대폰 배치 ${W}px`);
            const m = await openPage(br, base + '?mode=calendar', W, 800);
            await m.evaluate(u => enterApp(u), ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(() => {
                const inView = el => { const b = el.getBoundingClientRect(); return b.left >= -1 && b.right <= innerWidth + 1; };
                const vis = el => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                out.defaultList = currentCalendarView === 'list';
                const cards = Array.from(document.querySelectorAll('#cal-grid [data-sid]'));
                const txt = id => ((cards.find(c => c.dataset.sid === id) || {}).innerText || '');
                out.cards = cards.length;
                out.calNames = txt('e2e-a').includes('팀별') && txt('e2e-b').includes('영업/진행 공유') && txt('e2e-c').includes('설치/AS 공유');
                out.owner = txt('e2e-b').includes('등록 김영업') && txt('e2e-a').includes('등록 정장훈');
                out.bar = vis(document.getElementById('calm-bar')) && inView(document.getElementById('calm-bar'));
                out.top = vis(document.getElementById('calm-top'));
                out.pageNoOverflow = document.documentElement.scrollWidth <= innerWidth + 1;
                setCalendarView('month');
                const g = document.getElementById('cal-grid');
                out.monthNoOverflow = g.scrollWidth <= g.clientWidth + 1 && inView(g);
                // 월 보기에서 일정 제목이 글씨로 보여야 함 (색 막대만 X)
                const chip = Array.from(g.querySelectorAll('[onclick^="event.stopPropagation(); openScheduleDetailModal"]')).find(c => c.getAttribute('onclick').includes('e2e-a'));
                const cs = chip ? getComputedStyle(chip) : null;
                out.monthText = !!chip && parseFloat(cs.fontSize) >= 10 && chip.getBoundingClientRect().height >= 12 && /팀/.test(chip.innerText) && cs.pointerEvents !== 'none';
                setCalendarView('list');
                // 일정 입력창 — 칸이 모두 화면 폭 안에, 저장 단추가 화면 안에
                openScheduleModal();
                const form = document.getElementById('schedule-form');
                const fields = Array.from(form.querySelectorAll('input,select,textarea,button')).filter(vis);
                out.fieldsOut = fields.filter(f => !inView(f)).map(f => f.id || f.name || f.type);
                const save = form.querySelector('button[type="submit"]');
                const sb = save.getBoundingClientRect();
                out.saveInView = vis(save) && sb.bottom <= innerHeight + 1 && sb.top >= 0;
                const panel = document.querySelector('#schedule-modal > div');
                out.full = Math.round(panel.getBoundingClientRect().width) >= innerWidth - 1;
                closeScheduleModal();
                return out;
            });
            ok(r.defaultList, '처음 보기 = 목록');
            ok(r.cards >= 3, `목록에 일정 카드 (얻음 ${r.cards})`);
            ok(r.calNames, '카드마다 캘린더 이름 (팀별 · 영업/진행 공유 · 설치/AS 공유)');
            ok(r.owner, '카드마다 등록한 사람');
            ok(r.top && r.bar, '위 줄 · 아래 줄 보임');
            ok(r.pageNoOverflow, '화면 가로 넘침 없음');
            ok(r.monthNoOverflow, '월 보기 폭 안에');
            ok(r.monthText, '월 보기에서 일정 제목이 글씨로 보이고 누를 수 있음');
            ok(r.fieldsOut.length === 0, '입력창 칸 전부 폭 안에 있음 ' + r.fieldsOut.join(','));
            ok(r.saveInView, '저장 단추가 화면 안에');
            ok(r.full, '입력창 전체 화면');
            if (SHOTS) {
                await m.screenshot({ path: `${SHOTS}/list-${W}.png` });
                await m.evaluate(() => setCalendarView('month')); await m.screenshot({ path: `${SHOTS}/month-${W}.png` });
                await m.evaluate(() => { setCalendarView('list'); openScheduleModal(); }); await m.screenshot({ path: `${SHOTS}/new-${W}.png` });
                await m.evaluate(() => { closeScheduleModal(); openScheduleDetailModal('e2e-b'); }); await m.screenshot({ path: `${SHOTS}/detail-${W}.png` });
            }
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- Task 3: 확인 기록 · 새 일정 숫자 ----------
        console.log('[3] 확인한 사람 · 새 일정 숫자');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobReads.v1'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const badge = (cal) => m.evaluate(c => { const b = document.querySelector(`#calendar-legend [data-cal-new="${c}"]`); return b && !b.classList.contains('hidden') ? b.textContent.trim() : ''; }, cal);
            ok(await badge('sales-share') === '1', '영업/진행 공유 새 일정 숫자 1');
            ok(await badge('install-as') === '1', '설치/AS 공유 새 일정 숫자 1');
            ok(await badge('team') === '', '내가 등록한 팀별 일정은 숫자 없음');
            ok(await m.evaluate(() => !!document.querySelector('#cal-grid [data-sid="e2e-b"] .calm-new')), '목록 카드에 새 일정 표시');
            const saved = await m.evaluate(async () => {
                let n = 0; const orig = kobDb.save; kobDb.save = function (t) { if (t === 'schedules') n++; return orig.apply(this, arguments); };
                openScheduleDetailModal('e2e-b');
                await new Promise(r => setTimeout(r, 300));
                kobDb.save = orig;
                return n;
            });
            ok(saved === 0, '상세를 열어도 kobDb.save(\'schedules\') 가 불리지 않는다');
            const box = await m.evaluate(() => (document.getElementById('detail-schedule-reads') || {}).innerText || '');
            ok(/확인/.test(box) && /정장훈/.test(box), `상세에 확인한 사람 (참석자라 이름이 보임) — ${box.replace(/\n/g, ' ')}`);
            await m.evaluate(() => closeScheduleDetailModal());
            await new Promise(r => setTimeout(r, 200));
            ok(await badge('sales-share') === '', '상세를 열면 그 캘린더 숫자가 줄어듦');
            ok(await m.evaluate(() => !document.querySelector('#cal-grid [data-sid="e2e-b"] .calm-new')), '확인한 카드는 새 일정 표시 없음');
            // 모두 확인
            await m.evaluate(() => calmMarkAllSeen());
            await new Promise(r => setTimeout(r, 200));
            ok(await badge('install-as') === '', '모두 확인 → 숫자 없음');
            // 확인 뒤 남이 시간을 바꾸면 변경됨
            await m.evaluate(() => { const s = schedules.find(x => x.id === 'e2e-c'); s.startTime = '15:00'; s.changedAt = new Date(Date.now() + 1000).toISOString(); s.changedBy = '박설치'; renderCalendar(); });
            ok(await badge('install-as') === '1' && await m.evaluate(() => /변경됨/.test(document.querySelector('#cal-grid [data-sid="e2e-c"]').innerText)), '확인 뒤 남이 바꾸면 변경됨 · 숫자 1');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 캘린더 리스트 (11/12 다니엘님 샘플) ----------
        console.log('[L] 캘린더 리스트 — 캘린더별 · New 표시 · 누르면 그 캘린더 일정');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobReads.v1'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(() => {
                const out = {};
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                out.dot = vis(document.querySelector('#calm-bar [data-view="callist"] .calm-dot'));
                calmOpenCalList();
                const box = document.getElementById('calm-callist');
                out.shown = vis(box) && !vis(document.getElementById('cal-grid'));
                const items = (tab) => { calmCalListTab(tab); return Array.from(box.querySelectorAll('[data-cal-item]')).map(x => x.dataset.calItem); };
                out.all = items('all').join();
                out.share = items('share').join();
                out.mine = items('mine').join();
                calmCalListTab('all');
                const item = (id) => box.querySelector(`[data-cal-item="${id}"]`);
                out.newSales = /New/.test(item('sales-share').innerText) && /New/.test(item('install-as').innerText) && !/New/.test(item('team').innerText);
                out.names = /킹오더 영업일정 및 진행상황 공유/.test(item('sales-share').innerText) && /설치 및 A\/S 일정 공유/.test(item('install-as').innerText);
                out.members = item('sales-share').querySelectorAll('[data-member]').length > 0;
                out.fits = box.scrollWidth <= innerWidth + 1;
                item('sales-share').click();
                // 11/16 다니엘님: 캘린더를 누르면 → 오늘 목록 · 확인하지 않은 일정을 먼저 · 확인할 수 있게
                const fr = document.getElementById('calm-fresh');
                const frCards = fr ? Array.from(fr.querySelectorAll('[data-fresh-sid]')).map(x => x.dataset.freshSid) : [];
                const todayHd = document.querySelector('#cal-grid [data-today="1"]');
                out.after = !vis(box) && (document.getElementById('calendar-filter-cal') || {}).value === 'sales-share' && currentCalendarView === 'list';
                out.freshFirst = vis(fr) && frCards.join() === 'e2e-b' && !!todayHd && !!(fr.compareDocumentPosition(todayHd) & Node.DOCUMENT_POSITION_FOLLOWING)
                    && !!fr.querySelector('[data-fresh-ok]') && /확인하지 않은 일정/.test(fr.innerText);
                out.freshTxt = fr ? fr.innerText.replace(/\n/g, ' ') : '(없음)';
                out.curName = (document.getElementById('calm-cur-cal') || {}).innerText || '';
                calmShowAll();
                out.backAll = (document.getElementById('calendar-filter-cal') || {}).value === '' && /전체/.test((document.getElementById('calm-cur-cal') || {}).innerText || '');
                return out;
            });
            ok(r.dot, '아래 줄 [리스트] 에 새 일정 빨간 점');
            ok(r.shown, '캘린더 리스트 화면이 열림 (일정 칸은 숨김)');
            ok(r.all === 'sales-share,install-as,company,team,personal,birthday', `전체 탭 = 캘린더 6개 (얻음 ${r.all})`);
            ok(r.share === 'sales-share,install-as,company,birthday', `공유 탭 = 전 직원 공유 캘린더 (얻음 ${r.share})`);
            ok(r.mine === 'team,personal', `내 캘린더 탭 = 개인 · 팀별 (얻음 ${r.mine})`);
            ok(r.names, '캘린더 전체 이름 표시');
            ok(r.newSales, '새 일정이 있는 캘린더만 New');
            ok(r.members, '캘린더를 보는 사람 얼굴(첫 글자) 표시');
            ok(r.fits, '리스트 화면 가로 넘침 없음');
            ok(r.after, '캘린더를 누르면 그 캘린더 일정만 날짜별 목록(오늘)으로');
            ok(r.freshFirst, `오늘 목록 위에 확인하지 않은 일정을 먼저 · [확인] 단추 (${r.freshTxt})`);
            ok(/킹오더 영업일정 및 진행상황 공유/.test(r.curName), `위 줄에 고른 캘린더 이름 (얻음 ${r.curName})`);
            ok(r.backAll, '전체 캘린더로 돌아가기');
            if (SHOTS) { await m.evaluate(() => calmOpenCalList()); await m.screenshot({ path: `${SHOTS}/callist-390.png` }); }
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 11/24 다니엘님: 위쪽 '2026년 11월' 줄까지 고정 — 같이 올라가 몇 월 · 어떤 캘린더인지 안 보이던 것 ----------
        console.log('[M] 여러 캘린더 함께 보기 — 팀별 + 전사일정 (2026-11-30)');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => enterApp(u), ADMIN);
            await m.evaluate(() => { schedules.push({ id: 'e2e-co', title: '전사 워크숍', date: ymd(new Date()), startTime: '15:00', endTime: '17:00', calendar: 'company', dept: 'company', salesperson: '정장훈', createdBy: 'daniel@kingorder.co.kr', attendees: [] }); });
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(() => {
                const out = {};
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const box = document.getElementById('calm-callist');
                calmOpenCalList();
                out.barHidden = !vis(box.querySelector('.calm-cl-pickbar'));
                box.querySelector('[data-cal-check="team"]').click();
                box.querySelector('[data-cal-check="company"]').click();
                const bar = box.querySelector('.calm-cl-pickbar');
                out.bar = vis(bar) && /팀별 \+ 전사/.test(bar.innerText) && /2개 함께 보기/.test(bar.innerText);
                out.checks = box.querySelectorAll('.calm-cl-chk.on').length === 2;
                out.fits = box.scrollWidth <= innerWidth + 1;
                const r1 = box.querySelector('[data-cal-check="team"]').getBoundingClientRect();
                out.tap = r1.width >= 24 && r1.height >= 24;
                document.getElementById('calm-cl-pickgo').click();
                const titles = Array.from(document.querySelectorAll('#cal-grid')).map(g => g.innerText).join(' ');
                out.titles = /팀 주간회의/.test(titles) && /전사 워크숍/.test(titles) && !/영업 미팅/.test(titles) && !/키오스크 설치/.test(titles);
                out.cur = (document.getElementById('calm-cur-cal') || {}).innerText || '';
                out.closed = !vis(box);
                calmOpenCalList();
                out.keep = box.querySelectorAll('.calm-cl-chk.on').length === 2;
                calmShowAll();
                out.all = calFilterIds().length === 0 && /전체/.test(document.getElementById('calm-cur-cal').innerText);
                return out;
            });
            ok(r.barHidden, '선택 전에는 [함께 보기] 줄 숨김');
            ok(r.checks && r.bar, '팀별 · 전사일정 동그라미 선택 → "팀별 + 전사 · 2개 함께 보기"');
            ok(r.tap, '선택 동그라미 크기 24px 이상');
            ok(r.fits, '리스트 화면 가로 넘침 없음');
            ok(r.titles && r.closed, '[2개 함께 보기] → 팀별 · 전사 일정만 표시 (영업 · 설치 일정 제외)');
            ok(/팀별 \+ 전사/.test(r.cur), `위 줄에 고른 캘린더 이름 (얻음 ${r.cur})`);
            ok(r.keep, '리스트를 다시 열면 고른 캘린더가 선택된 상태');
            ok(r.all, '전체 캘린더로 돌아가기');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }
        {
            const g = await openPage(br, base, 1400, 900);
            await g.evaluate(u => enterApp(u), ADMIN);
            await g.evaluate(() => { schedules.push({ id: 'e2e-co', title: '전사 워크숍', date: ymd(new Date()), startTime: '15:00', endTime: '17:00', calendar: 'company', dept: 'company', salesperson: '정장훈', createdBy: 'daniel@kingorder.co.kr', attendees: [] }); });
            await g.evaluate(seedSchedules);
            const r = await g.evaluate(() => {
                const out = {};
                navigate('calendar-center', document.getElementById('nav-calendar-center'));
                currentCalendarView = 'month'; renderCalendar();
                const chip = id => document.querySelector(`#calendar-legend [onclick*="${id}"]`);
                const gridTxt = () => document.getElementById('cal-grid').innerText;
                chip('team').click(); chip('company').click();
                const sel = document.getElementById('calendar-filter-cal');
                out.sel = sel.value === '__multi' && /팀별 \+ 전사/.test(sel.options[sel.selectedIndex].text);
                out.pressed = chip('team').getAttribute('aria-pressed') === 'true' && chip('company').getAttribute('aria-pressed') === 'true' && chip('sales-share').getAttribute('aria-pressed') === 'false';
                out.grid = /팀 주간회의/.test(gridTxt()) && /전사 워크숍/.test(gridTxt()) && !/영업 미팅/.test(gridTxt());
                out.day = daySummarySchedules(ymd(new Date())).map(s => s.id).sort().join();
                chip('team').click();
                out.one = sel.value === 'company' && !/팀 주간회의/.test(gridTxt()) && /전사 워크숍/.test(gridTxt());
                sel.value = 'install-as'; sel.dispatchEvent(new Event('change'));
                out.selPick = calFilterIds().join() === 'install-as';
                document.querySelector('#calendar-legend [onclick="filterCalendarBy(\'\')"]').click();
                out.all = calFilterIds().length === 0 && sel.value === '';
                return out;
            });
            ok(r.pressed, '그룹웨어 범례 — 팀별 · 전사일정 두 개 눌림 표시');
            ok(r.sel, '위 선택 칸에 "팀별 + 전사" 표시');
            ok(r.grid, '월 보기에 팀별 · 전사 일정만');
            ok(r.day === 'e2e-a,e2e-co', `하루 요약도 같은 기준 (얻음 ${r.day})`);
            ok(r.one, '다시 누르면 그 캘린더만 빠짐');
            ok(r.selPick, '선택 칸에서 고르면 그 캘린더 하나만');
            ok(r.all, '[전체 보기] → 전체 캘린더');
            ok(g.__errs.length === 0, '스크립트 오류 없음 ' + g.__errs.join(' | '));
            await g.close();
        }

        console.log('[K] 머리 줄 · 캘린더 줄 · 월 줄 · 요일 줄 고정');
        for (const [tw, th] of [[390, 800], [360, 640], [800, 400]]) {
            const m = await openPage(br, base + '?mode=calendar', tw, th);
            await m.evaluate(u => enterApp(u), ADMIN);
            const r = await m.evaluate(async (me) => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const t = new Date();
                for (let k = -20; k <= 20; k++) {
                    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + k);
                    for (let j = 0; j < 3; j++) schedules.push({ id: `e2e-k${k}-${j}`, title: `고정시험 ${k}-${j}`, date: ymd(d), startTime: '10:00', endTime: '11:00', calendar: 'team', dept: 'admin', salesperson: me.name, createdBy: me.email, attendees: [] });
                }
                const sc = document.getElementById('main-scroll');
                // 보이는지: 그 칸 가운데 점을 눌렀을 때 그 칸이 잡히는지 (다른 줄에 가려지면 안 됨)
                const seen = (el) => { if (!el || el.offsetParent === null) return false; const r = el.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= innerHeight) return false; const at = document.elementFromPoint(Math.min(r.left + 20, innerWidth - 5), r.top + r.height / 2); return !!at && (el === at || el.contains(at)); };
                const out = {};
                for (const v of ['list', 'month', 'week', 'day3', 'day']) {
                    setCalendarView(v); calmShowAll(); await sleep(200);
                    sc.scrollTop = 1200; await sleep(300);
                    const day = v === 'list' ? Array.from(document.querySelectorAll('#cal-grid .calm-day')).filter(e => e.getBoundingClientRect().top < innerHeight / 2).pop() : null;
                    out[v] = { scrolled: sc.scrollTop > 0, top: seen(document.getElementById('calm-top')), legend: seen(document.getElementById('calendar-legend')),
                        month: seen(document.getElementById('cal-month-year')), week: v === 'month' ? seen(document.getElementById('cal-day-header')) : true, day: v === 'list' ? seen(day) : true,
                        txt: (document.getElementById('cal-month-year') || {}).innerText };
                }
                return out;
            }, ADMIN);
            for (const v of ['list', 'month', 'week', 'day3', 'day']) {
                const x = r[v];
                const nm = { list: '목록', month: '월간', week: '주간', day3: '3일', day: '1일' }[v];
                ok(x.top && x.legend && x.month && x.week && x.day, `${tw}x${th} ${nm} — 아래로 넘겨도 머리 줄·캘린더 줄·'${x.txt}' 줄${v === 'month' ? '·요일 줄' : v === 'list' ? '·날짜 줄' : ''} 보임 ${JSON.stringify(x)}`);
            }
            if (SHOTS) for (const v of ['list', 'month', 'week', 'day3']) { await m.evaluate(async (v) => { setCalendarView(v); calmShowAll(); await new Promise(r => setTimeout(r, 200)); document.getElementById('main-scroll').scrollTop = 900; await new Promise(r => setTimeout(r, 300)); }, v); await m.screenshot({ path: path.join(SHOTS, `stick-${tw}-${v}.png`) }); }
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 11/17 다니엘님: [오늘] 을 누르면 오늘 날짜 줄이 일정 칸 맨 위에 (가운데 아님) ----------
        console.log('[T] [오늘] — 오늘 날짜를 맨 위로');
        // 날짜는 월 중순(11/15)으로 고정 — 실제 날짜가 1일이면 넘길 내용이 없고 월말이면 맨 위까지 못 올라가 결과가 달라졌습니다 (2026-12-01). 월말은 [NM] 에서 확인
        for (const [tw, th] of [[390, 800], [360, 640], [430, 932], [800, 400], [1200, 838]]) {
            const m = await openPageOn(br, '2026-11-15', base + '?mode=calendar', tw, th);
            await m.evaluate(u => enterApp(u), ADMIN);
            const r = await m.evaluate(async (me) => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const t = new Date();
                for (let k = -20; k <= 20; k++) {                       // 앞뒤로 일정을 넉넉히 — 위아래로 넘길 수 있게
                    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + k);
                    for (let j = 0; j < 2; j++) schedules.push({ id: `e2e-t${k}-${j}`, title: `오늘시험 ${k}-${j}`, date: ymd(d), startTime: '10:00', endTime: '11:00', calendar: 'team', dept: 'admin', salesperson: me.name, createdBy: me.email, attendees: [] });
                }
                calmShowAll(); calmShowToday(); await sleep(1200);
                const hd = document.querySelector('#cal-grid [data-today="1"]');
                let sc = hd && hd.parentElement;
                while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
                // 날짜 줄은 위에 붙는 줄이라 원래 자리로 재고, 기준은 위 머리 줄(#calm-top) 아래 끝 — 머리 줄에 가려지면 실패
                hd.style.position = 'static'; const top = hd.getBoundingClientRect().top; hd.style.position = '';
                // 11/24: 머리 줄 · 캘린더 줄 · 월 줄(· 요일 줄)까지 고정 → 그 아래 끝이 기준
                const bar = Math.max(...['calm-top', 'cal-head', 'calendar-legend', 'cal-nav-bar', 'cal-day-header'].map(id => document.getElementById(id)).filter(e => e && e.offsetParent !== null && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect().bottom));
                const r = hd.getBoundingClientRect();
                const at = document.elementFromPoint(Math.min(60, innerWidth - 5), r.top + r.height / 2);
                return { gap: Math.round(top - bar), seen: !!(at && at.closest('[data-today]')), scrolled: sc ? sc.scrollTop : 0, hasFresh: !!document.getElementById('calm-fresh') };
            }, ADMIN);
            ok(!r.hasFresh && r.scrolled > 0 && Math.abs(r.gap) <= 4 && r.seen, `[오늘] ${tw}x${th} → 오늘 날짜 줄이 고정된 위쪽 줄 바로 아래에 보임 (차이 ${r.gap}px, 보임 ${r.seen}, 넘김 ${r.scrolled})`);
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 12/1 다니엘님: 월말에는 다음 달 초도 보이게 ----------
        console.log('[NM] 월말 — 다음 달 초(1~7일) 일정 이어서 표시');
        {
            const openOn = async (day, w, h) => { const pg = await openPageOn(br, day, base + '?mode=calendar', w, h); await pg.evaluate(u => enterApp(u), ADMIN); return pg; };
            // 오늘 -20일 ~ +20일에 팀별 · 전사 · 영업 일정을 하루 1건씩
            const seedAround = (me) => {
                const t = new Date();
                for (let k = -20; k <= 20; k++) {
                    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + k);
                    ['team', 'company', 'sales-share'].forEach(c => schedules.push({ id: `e2e-nm-${c}${k}`, title: `월말시험 ${c} ${ymd(d)}`, date: ymd(d), startTime: '10:00', endTime: '11:00', calendar: c, dept: c === 'company' ? 'company' : 'admin', salesperson: me.name, createdBy: me.email, attendees: [] }));
                }
            };
            const readList = () => {
                const heads = Array.from(document.querySelectorAll('#cal-grid [data-next-month]')).map(e => e.dataset.nextMonth);
                const head = document.querySelector('#cal-grid [data-next-month-head]');
                return { head: head ? head.innerText.trim() : '', heads, text: document.getElementById('cal-grid').innerText };
            };
            for (const [day, w, h, first, lastDay, label] of [['2026-11-30', 390, 800, '2026-12-01', '2026-12-07', '12월 초'], ['2026-11-28', 360, 640, '2026-12-01', '2026-12-07', '12월 초'], ['2026-12-29', 430, 932, '2027-01-01', '2027-01-07', '1월 초'], ['2026-11-30', 1200, 838, '2026-12-01', '2026-12-07', '12월 초']]) {
                const m = await openOn(day, w, h);
                await m.evaluate(seedAround, ADMIN);
                const r = await m.evaluate(async (fn) => {
                    const sleep = ms => new Promise(r => setTimeout(r, ms));
                    calmShowAll(); calmShowToday(); await sleep(1200);
                    const hd = document.querySelector('#cal-grid [data-today="1"]');
                    hd.style.position = 'static'; const top = hd.getBoundingClientRect().top; hd.style.position = '';
                    const bar = Math.max(...['calm-top', 'cal-head', 'calendar-legend', 'cal-nav-bar', 'cal-day-header'].map(id => document.getElementById(id)).filter(e => e && e.offsetParent !== null && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect().bottom));
                    return Object.assign({ gap: Math.round(top - bar), fits: document.getElementById('cal-grid').scrollWidth <= innerWidth + 1 }, new Function('return (' + fn + ')()')());
                }, readList.toString());
                ok(r.head === `다음 달 ${label} 일정` && r.heads[0] === first && r.heads[r.heads.length - 1] === lastDay && r.heads.length === 7, `${day} ${w}x${h} → '다음 달 ${label} 일정' ${first}~${lastDay} (얻음 ${r.head} · ${r.heads.join(',')})`);
                ok(Math.abs(r.gap) <= 4, `${day} ${w}x${h} → [오늘] 오늘 줄이 고정된 위쪽 줄 바로 아래 (차이 ${r.gap}px)`);
                ok(r.fits, `${day} ${w}x${h} → 목록 가로 넘침 없음`);
                if (SHOTS) await m.screenshot({ path: `${SHOTS}/next-month-${day}-${w}.png` });
                if (day === '2026-11-30' && w === 390) {
                    const f = await m.evaluate(async (fn) => {
                        const read = new Function('return (' + fn + ')()');
                        calmPickCalendar(['team', 'company']);
                        const multi = read();
                        calmShowAll(); setCalendarView('list'); changeDate(-1);
                        const prev = read();
                        changeDate(2);
                        const nextM = read();
                        return { multi, prev, nextM };
                    }, readList.toString());
                    ok(f.multi.heads.length === 7 && /월말시험 team 2026-12-01/.test(f.multi.text) && /월말시험 company 2026-12-01/.test(f.multi.text) && !/월말시험 sales-share/.test(f.multi.text), '다음 달 초도 함께 보기(팀별 + 전사)와 같은 기준');
                    ok(!f.prev.head && !f.nextM.head, '이전 · 다음 달로 넘기면 이어 붙이지 않음');
                }
                ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
                await m.close();
            }
            for (const [day, want] of [['2026-11-15', false], ['2026-11-23', false], ['2026-11-24', true]]) {   // 11월은 24일부터 마지막 7일
                const m = await openOn(day, 390, 800);
                await m.evaluate(seedAround, ADMIN);
                const has = await m.evaluate(() => { calmShowAll(); setCalendarView('list'); return !!document.querySelector('#cal-grid [data-next-month-head]'); });
                ok(has === want, `${day} → 다음 달 초 ${want ? '표시' : '표시 안 함'}`);
                await m.close();
            }
        }

        // ---------- 11/16 다니엘님: 확인하지 않은 일정 — 휴대폰 [확인] · 그룹웨어 일정캘린더 표시 ----------
        console.log('[N] 확인하지 않은 일정 — 휴대폰 [확인]');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobReads.v1'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {};
                calmOpenCalList(); calmShowAll(); calmOpenCalList();
                document.querySelector('#calm-callist [data-cal-item="install-as"]').click();
                await sleep(50);
                const fr = () => document.getElementById('calm-fresh');
                out.one = fr() && fr().querySelectorAll('[data-fresh-sid]').length === 1;
                out.date = fr() && /\d+월 \d+일/.test(fr().innerText);      // 다른 날 일정이라 날짜를 함께
                const rect = fr() ? fr().getBoundingClientRect() : { top: -1, bottom: 99999 };
                out.inView = rect.top >= 0 && rect.top < innerHeight - 100;
                fr().querySelector('[data-fresh-ok]').click();
                await sleep(200);
                out.gone = !fr() && !document.querySelector('#cal-grid [data-sid="e2e-c"] .calm-new');
                const b = document.querySelector('#calendar-legend [data-cal-new="install-as"]');
                out.badge = !b || b.classList.contains('hidden');
                // 전체 캘린더 — 2건 → [모두 확인]
                calmShowAll(); calmShowToday(); await sleep(50);
                out.two = fr() && fr().querySelectorAll('[data-fresh-sid]').length === 1;   // e2e-c 는 확인했으니 e2e-b 만
                return out;
            });
            ok(r.one && r.date, '캘린더 고르면 그 캘린더의 확인하지 않은 일정만 · 날짜 함께 표시');
            ok(r.inView, '확인하지 않은 일정 칸이 화면에 보이게 넘김');
            ok(r.gone && r.badge, '[확인] → 칸에서 빠지고 새 일정 표시 · 숫자도 없어짐');
            ok(r.two, '[오늘] 에서도 확인하지 않은 일정이 먼저');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }
        console.log('[G] 그룹웨어 일정캘린더 — 새 일정 표시');
        {
            const g = await openPage(br, base, 1400, 900);
            await g.evaluate(u => { try { localStorage.removeItem('kobReads.v1'); } catch (e) { } enterApp(u); }, ADMIN);
            await g.evaluate(() => navigate('calendar-center', document.getElementById('nav-calendar-center')));
            await g.evaluate(seedSchedules);
            const r = await g.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                setCalendarView('month'); await sleep(50);
                const chip = (id) => Array.from(document.querySelectorAll('#cal-grid [onclick*="openScheduleDetailModal"]')).find(c => c.getAttribute('onclick').includes(id));
                out.chipNew = !!chip('e2e-b') && !!chip('e2e-b').querySelector('.gw-new') && chip('e2e-b').querySelector('.gw-new').textContent.trim() === 'N';
                out.chipMine = !!chip('e2e-a') && !chip('e2e-a').querySelector('.gw-new');
                setCalendarView('week'); await sleep(50); { const w = chip('e2e-b'); out.otherViews = !!w && !!w.querySelector('.gw-new') && w.querySelector('.gw-new').textContent.trim() === '새'; }   // 주간 보기 칸은 '새'
                setCalendarView('day'); await sleep(50); { const w = chip('e2e-b'); out.otherViews = out.otherViews && !!w && !!w.querySelector('.gw-new') && w.querySelector('.gw-new').textContent.trim() === '새'; }   // 일간 보기도 '새'
                setCalendarView('month'); await sleep(50);
                const bar = document.getElementById('cal-fresh-bar');
                out.bar = vis(bar) && /확인하지 않은 일정\s*2\s*건/.test(bar.innerText);
                document.getElementById('cal-fresh-open').click(); await sleep(50);
                const pan = document.getElementById('cal-fresh-panel');
                out.panel = vis(pan) && pan.querySelectorAll('[data-fresh-sid]').length === 2 && pan.querySelector('[data-fresh-sid="e2e-b"] .gw-new').textContent.trim() === '새' && /키오스크 설치/.test(pan.innerText) && /영업 미팅/.test(pan.innerText);
                pan.querySelector('[data-fresh-sid="e2e-c"] [data-fresh-ok]').click(); await sleep(200);
                out.one = /확인하지 않은 일정\s*1\s*건/.test(document.getElementById('cal-fresh-bar').innerText) && !chip('e2e-c').querySelector('.gw-new');
                // 변경됨
                await sleep(20); const s = schedules.find(x => x.id === 'e2e-c'); s.startTime = '15:00'; s.changedAt = new Date().toISOString(); s.changedBy = '박설치'; renderCalendar(); await sleep(50);
                out.changed = !!chip('e2e-c').querySelector('.gw-new') && /변경/.test(chip('e2e-c').querySelector('.gw-new').textContent);
                document.getElementById('cal-fresh-all').click(); await sleep(200);
                out.allDone = !vis(document.getElementById('cal-fresh-bar')) && !document.querySelector('#cal-grid .gw-new');
                setCalendarView('week'); await sleep(50);
                out.week = true;
                return out;
            });
            ok(r.chipNew && r.chipMine, '월간 보기 칸 일정에 [N] 표시 (내가 등록한 일정은 없음)');
            ok(r.otherViews, '주간 · 일간 보기 화면 칸은 [새] 그대로');
            ok(r.bar, '위쪽에 "확인하지 않은 일정 2건" 줄');
            ok(r.panel, '[보기] → 확인하지 않은 일정 목록');
            ok(r.one, '목록에서 [확인] → 1건으로 · 그 일정 [새] 표시 없어짐');
            ok(r.changed, '확인 뒤 남이 바꾸면 [변경] 표시');
            ok(r.allDone, '[모두 확인] → 줄과 표시 모두 없어짐');
            ok(g.__errs.length === 0, '스크립트 오류 없음 ' + g.__errs.join(' | '));
            await g.close();
        }

        // ---------- 설정 › 일정 표시 방법 (11/12 다니엘님) ----------
        console.log('[V] 설정 › 일정 표시 방법 — 월간 · 시간 단위(1일) · 시간 단위(3일) · 리스트 · 주간');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobCalmView.v1'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(() => {
                const out = {};
                out.bar = Array.from(document.querySelectorAll('#calm-bar > button')).map(b => b.innerText.trim()).join(',');
                calmOpenSettings();
                const opts = Array.from(document.querySelectorAll('#calm-view-opts input[name="calm-view"]'));
                out.opts = opts.map(o => o.value + ':' + o.closest('label').innerText.trim()).join('|');
                out.checked = (opts.find(o => o.checked) || {}).value;
                opts.find(o => o.value === 'day3').click();
                out.view = currentCalendarView;
                out.saved = localStorage.getItem('kobCalmView.v1');
                out.closed = document.getElementById('calm-settings').classList.contains('hidden');
                const cols = Array.from(document.querySelectorAll('#cal-grid [data-day3]')).map(x => x.dataset.day3);
                const t = new Date(); const d = (k) => { const x = new Date(t); x.setDate(t.getDate() + k); return ymd(x); };
                out.cols = cols.join() === [d(0), d(1), d(2)].join();
                const cell = document.querySelector(`#cal-grid [data-day3-cell="${d(1)}|14"]`);
                out.chip = !!cell && /키오스크/.test(cell.innerText);
                out.fits = document.getElementById('cal-grid').scrollWidth <= innerWidth + 1;
                const tl = document.getElementById('cal-day-timeline'); const nh = new Date().getHours();
                out.scrolled = !!tl && tl.scrollHeight > tl.clientHeight + 10 && (nh < 2 || tl.scrollTop > 0);
                const before = ymd(currentDate); changeDate(1); out.step = ymd(currentDate) === (() => { const x = new Date(before + 'T00:00:00'); x.setDate(x.getDate() + 3); return ymd(x); })(); changeDate(-1);
                // 1일 · 주간 · 월간 · 리스트
                const pick = (v) => { calmOpenSettings(); Array.from(document.querySelectorAll('#calm-view-opts input[name="calm-view"]')).find(o => o.value === v).click(); return currentCalendarView; };
                out.others = ['day', 'week', 'month', 'list'].map(pick).join();
                pick('day3');
                // [일정] 단추는 고른 방법으로
                calmOpenCalList(); document.querySelector('#calm-bar [data-view="sched"]').click(); out.schedBtn = currentCalendarView === 'day3' && !document.getElementById('sec-calendar-center').classList.contains('calm-list-open');
                return out;
            });
            ok(r.bar === '캘린더,일정,,오늘,설정', `아래 줄 = 캘린더 · 일정 · + · 오늘 · 설정 (얻음 ${r.bar})`);
            ok(r.opts === 'month:월간|day:시간 단위(1일)|day3:시간 단위(3일)|list:리스트|week:주간', `표시 방법 5가지 (얻음 ${r.opts})`);
            ok(r.checked === 'list', '처음은 리스트');
            ok(r.view === 'day3' && r.saved === 'day3' && r.closed, '고르면 바로 그 방법으로 · 이 기기에 저장 · 설정 창 닫힘');
            ok(r.cols, '시간 단위(3일) = 오늘부터 3일');
            ok(r.chip, '내일 14시 일정이 내일 칸 14시 줄에');
            ok(r.fits, '3일 보기 가로 넘침 없음');
            ok(r.scrolled, '3일 시간표는 안에서 넘겨 보고, 지금 시각 쪽으로 내려가 있음');
            ok(r.step, '3일 보기에서 다음 = 3일 뒤');
            ok(r.others === 'day,week,month,list', `다른 방법도 고른 대로 (얻음 ${r.others})`);
            ok(r.schedBtn, '[일정] 단추는 고른 방법으로 보여 줌');
            if (SHOTS) { await m.screenshot({ path: `${SHOTS}/day3-390.png` }); }
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
            // 다시 열면 고른 방법으로 시작
            const m2 = await openPage(br, base + '?mode=calendar', 390, 800);
            await m2.evaluate(u => enterApp(u), ADMIN);
            ok(await m2.evaluate(() => currentCalendarView) === 'day3', '다시 열어도 고른 방법(3일)으로 시작');
            await m2.evaluate(() => { try { localStorage.removeItem('kobCalmView.v1'); } catch (e) { } });
            await m2.close();
        }

        // ---------- 설정 › 필터 설정 (11/12 다니엘님 샘플) ----------
        console.log('[F] 필터 설정 — 표시할 캘린더 · 공휴일 · 이름 표시 · 펼칠 때 줄 수');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobCalmFilter.v1'); localStorage.setItem('kobCalmView.v1', 'list'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(() => {
                const out = {};
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                calmOpenSettings();
                document.getElementById('calm-open-filter').click();
                const sheet = document.getElementById('calm-filter-sheet');
                out.open = vis(sheet) && /필터 설정/.test(sheet.innerText) && /필터 이름 표시/.test(sheet.innerText) && /표시할 줄 수/.test(sheet.innerText);
                out.listAll = Array.from(sheet.querySelectorAll('[data-filter-row]')).map(x => x.dataset.filterRow).join();
                document.getElementById('calm-filter-pick-btn').click();
                const toggles = Array.from(sheet.querySelectorAll('input[data-filter-cal]'));
                out.toggles = toggles.map(t => t.dataset.filterCal + (t.checked ? '+' : '-')).join();
                toggles.find(t => t.dataset.filterCal === 'install-as').checked = false;
                toggles.find(t => t.dataset.filterCal === 'holiday').checked = false;
                document.getElementById('calm-filter-save').click();
                out.listAfter = Array.from(sheet.querySelectorAll('[data-filter-row]')).map(x => x.dataset.filterRow).join();
                calmCloseFilterSheet();
                const sids = Array.from(document.querySelectorAll('#cal-grid [data-sid]')).map(c => c.dataset.sid).sort().join();
                out.hidden = sids === 'e2e-a,e2e-b';
                out.legend = !document.querySelector('#calendar-legend [onclick="filterCalendarBy(&quot;install-as&quot;)"], #calendar-legend [onclick*="install-as"]');
                out.holidayOff = gwHolidayName('2026-12-25') === '';
                out.saved = JSON.parse(localStorage.getItem('kobCalmFilter.v1') || '{}');
                // 이름 표시 끄기 · 줄 수
                calmOpenFilterSheet();
                const nm = document.getElementById('calm-filter-names'); nm.checked = false; nm.dispatchEvent(new Event('change'));
                const rows = document.getElementById('calm-filter-rows'); rows.value = '3'; rows.dispatchEvent(new Event('change'));
                calmCloseFilterSheet();
                const chip = document.querySelector('#calendar-legend [onclick*="sales-share"]');
                out.noNames = !!chip && !/영업/.test(chip.innerText);
                calmToggleLegend();
                const lg = document.getElementById('calendar-legend');
                out.expanded = lg.classList.contains('calm-legend-open') && getComputedStyle(lg).flexWrap === 'wrap' && parseInt(getComputedStyle(lg).maxHeight) >= 3 * 30;
                return out;
            });
            ok(r.open, '설정 › 필터 설정 창 (필터 이름 표시 · 표시할 줄 수)');
            ok(r.listAll === 'sales-share,install-as,company,team,personal,birthday,holiday', `처음 필터 리스트 = 캘린더 6개 + 공휴일 (얻음 ${r.listAll})`);
            ok(r.toggles === 'sales-share+,install-as+,company+,team+,personal+,birthday+,holiday+', `표시할 필터를 선택 — 처음엔 모두 켜짐 (얻음 ${r.toggles})`);
            ok(r.listAfter === 'sales-share,company,team,personal,birthday', `저장하면 필터 리스트에 켠 것만 (얻음 ${r.listAfter})`);
            ok(r.hidden, '끈 캘린더(설치/AS) 일정은 목록에서 빠짐');
            ok(r.legend, '끈 캘린더는 필터 줄에서도 빠짐');
            ok(r.holidayOff, '공휴일을 끄면 공휴일 표시 없음');
            ok(r.saved && r.saved.show && r.saved.show['install-as'] === false && r.saved.holiday === false, '이 기기에 저장');
            ok(r.noNames, '필터 이름 표시를 끄면 아이콘만');
            ok(r.expanded, '필터 영역을 펼치면 고른 줄 수(3줄)까지');
            if (SHOTS) { await m.evaluate(() => calmOpenFilterSheet()); await m.screenshot({ path: `${SHOTS}/filter-390.png` }); await m.evaluate(() => { document.getElementById('calm-filter-pick-btn').click(); }); await m.screenshot({ path: `${SHOTS}/filter-pick-390.png` }); }
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.evaluate(() => { try { localStorage.removeItem('kobCalmFilter.v1'); } catch (e) { } });
            await m.close();
        }

        // ---------- 위쪽 [필터] = 필터 설정 창 (11/12 다니엘님: 하나로 합치기) ----------
        console.log('[F2] 위쪽 필터 단추 → 필터 설정 · 부서 고르기');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobCalmFilter.v1'); localStorage.setItem('kobCalmView.v1', 'list'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            await m.tap('#calm-filter-btn');
            const r = await m.evaluate(() => {
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                out.sheet = vis(document.getElementById('calm-filter-sheet'));
                out.headHidden = !vis(document.getElementById('cal-head'));
                out.btnOff = !document.getElementById('calm-filter-btn').classList.contains('calm-filter-on');
                const dept = document.getElementById('calm-filter-dept');
                out.deptOpts = dept ? Array.from(dept.options).map(o => o.value).includes('sales') : false;
                dept.value = 'sales'; dept.dispatchEvent(new Event('change'));
                calmCloseFilterSheet();
                out.applied = (document.getElementById('calendar-filter-dept') || {}).value === 'sales'
                    && Array.from(document.querySelectorAll('#cal-grid [data-sid]')).map(c => c.dataset.sid).join() === 'e2e-b';
                out.btnOn = document.getElementById('calm-filter-btn').classList.contains('calm-filter-on');
                out.saved = (JSON.parse(localStorage.getItem('kobCalmFilter.v1') || '{}')).dept === 'sales';
                return out;
            });
            ok(r.sheet && r.headHidden, '위쪽 [필터] → 필터 설정 창 (예전 고르는 칸은 안 펼침)');
            ok(r.deptOpts, '필터 설정에 부서 고르기');
            ok(r.applied, '부서를 고르면 그 부서 일정만');
            ok(r.btnOff && r.btnOn, '필터가 걸리면 [필터] 단추 강조');
            ok(r.saved, '고른 부서는 이 기기에 저장');
            await m.close();
            const m2 = await openPage(br, base + '?mode=calendar', 390, 800);
            await m2.evaluate(u => enterApp(u), ADMIN);
            ok(await m2.evaluate(() => (document.getElementById('calendar-filter-dept') || {}).value) === 'sales', '다시 열어도 고른 부서 유지');
            await m2.evaluate(() => { try { localStorage.removeItem('kobCalmFilter.v1'); localStorage.removeItem('kobCalmView.v1'); } catch (e) { } });
            await m2.close();
        }

        // ---------- 실험실 › 음성으로 일정 만들기 (11/12 다니엘님) ----------
        console.log('[A] 실험실 — 음성으로 일정 만들기');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.removeItem('kobCalmLab.v1'); } catch (e) { } localUsers.push({ id: 'vu1', name: '김영업', dept: 'sales', level: 'leader', email: 'k@k.co' }); enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                out.offFab = !vis(document.getElementById('calm-voice-fab'));
                calmOpenSettings();
                const sw = document.getElementById('calm-lab-voice');
                out.labText = /실험실/.test(document.getElementById('calm-settings').innerText) && !!sw && !sw.checked;
                sw.checked = true; sw.dispatchEvent(new Event('change'));
                calmCloseSettings();
                out.onFab = vis(document.getElementById('calm-voice-fab'));
                out.saved = (JSON.parse(localStorage.getItem('kobCalmLab.v1') || '{}')).voice === true;
                document.getElementById('calm-voice-fab').click();
                await new Promise(r => setTimeout(r, 100));
                out.sheet = vis(document.getElementById('calm-voice-sheet'));
                const ta = document.getElementById('calm-voice-text');
                ta.value = '내일 오후 3시 강남 고객사 미팅 김영업 초대'; ta.dispatchEvent(new Event('input'));
                document.getElementById('calm-voice-make').click();
                await new Promise(r => setTimeout(r, 200));
                const t = new Date(); t.setDate(t.getDate() + 1);
                out.modal = vis(document.getElementById('schedule-modal')) && !vis(document.getElementById('calm-voice-sheet'));
                out.title = document.getElementById('schedule-title').value;
                out.date = document.getElementById('schedule-date').value === ymd(t);
                out.time = document.getElementById('schedule-start-time').value + '~' + document.getElementById('schedule-end-time').value;
                out.att = scheduleDraftAttendees.map(a => a.name).join();
                out.notSaved = !schedules.some(s => s.title === '강남 고객사 미팅');
                closeScheduleModal();
                // 끄면 단추 사라짐
                calmOpenSettings(); const sw2 = document.getElementById('calm-lab-voice'); sw2.checked = false; sw2.dispatchEvent(new Event('change')); calmCloseSettings();
                out.offAgain = !vis(document.getElementById('calm-voice-fab'));
                return out;
            });
            ok(await m.evaluate(() => { const a = document.getElementById('calm-open-gw'); return a.target === '_blank' && /\/$/.test(a.href) && !/mode=calendar/.test(a.href); }), '설정 [그룹웨어 열기] 는 새 창 (킹오더일정은 그대로 남음)');
            ok(r.offFab, '처음에는 꺼져 있어 🎤 단추 없음');
            ok(r.labText, '설정에 실험실 · 음성으로 일정 만들기 (꺼짐)');
            ok(r.onFab && r.saved, '켜면 🎤 단추 · 이 기기에 저장');
            ok(r.sheet, '🎤 를 누르면 듣기 창');
            ok(r.modal && r.notSaved, '[일정 만들기] → 일정 입력창을 채워 열고, 저장은 하지 않음');
            ok(r.title === '강남 고객사 미팅', `제목 채움 (${r.title})`);
            ok(r.date, '날짜 채움 (내일)');
            ok(r.time === '15:00~16:00', `시간 채움 (${r.time})`);
            ok(r.att === '김영업', `참석자 채움 (${r.att})`);
            ok(r.offAgain, '끄면 🎤 단추 사라짐');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 받아쓰기가 멈춰 끝나지 않을 때 (11/12 다니엘님 "멈춰서 안 움직임") ----------
        console.log('[A2] 음성 — 받아쓰기가 끝나지 않으면 멈추지 않고 키보드 받아쓰기로');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                // 아이폰 홈 화면 앱처럼: start() 는 되지만 아무 소식도 오지 않음 (onresult · onend 없음)
                let started = 0, aborted = 0;
                class Hang { start() { started++; } stop() { } abort() { aborted++; } }
                window.SpeechRecognition = Hang; window.webkitSpeechRecognition = Hang;
                window.CALM_VOICE_WAIT_MS = 300;
                document.getElementById('calm-voice-fab').click();
                await new Promise(r => setTimeout(r, 80));
                out.listening = /듣고 있습니다/.test(document.getElementById('calm-voice-status').textContent);
                out.stopBtn = /멈추기/.test(document.getElementById('calm-voice-listen').textContent);
                await new Promise(r => setTimeout(r, 600));
                out.started = started; out.aborted = aborted;
                out.fallback = /키보드/.test(document.getElementById('calm-voice-status').textContent);
                out.noPulse = !document.getElementById('calm-voice-fab').classList.contains('listening');
                out.retryBtn = /다시 듣기/.test(document.getElementById('calm-voice-listen').textContent);
                out.remember = (JSON.parse(localStorage.getItem('kobCalmLab.v1') || '{}')).voiceNative === false;
                // 직접 입력 후 [일정 만들기] 는 그대로 됨
                const ta = document.getElementById('calm-voice-text');
                ta.value = '내일 오후 3시 미팅'; ta.dispatchEvent(new Event('input'));
                document.getElementById('calm-voice-make').click();
                await new Promise(r => setTimeout(r, 200));
                out.modal = vis(document.getElementById('schedule-modal')) && document.getElementById('schedule-title').value === '미팅';
                closeScheduleModal();
                // 다음에 열 때는 바로 키보드 안내 (기다리지 않음) · [다시 듣기] 로 다시 시도 가능
                started = 0;
                document.getElementById('calm-voice-fab').click();
                await new Promise(r => setTimeout(r, 80));
                out.second = started === 0 && /키보드/.test(document.getElementById('calm-voice-status').textContent) && vis(document.getElementById('calm-voice-listen'));
                calmCloseVoice();
                // [멈추기] 를 누르면 바로 멈춤
                const p = calmLabPrefs(); delete p.voiceNative; localStorage.setItem('kobCalmLab.v1', JSON.stringify(p));
                window.CALM_VOICE_WAIT_MS = 60000;
                document.getElementById('calm-voice-fab').click();
                await new Promise(r => setTimeout(r, 80));
                document.getElementById('calm-voice-listen').click();
                await new Promise(r => setTimeout(r, 80));
                out.stopped = !document.getElementById('calm-voice-fab').classList.contains('listening') && !/듣고 있습니다/.test(document.getElementById('calm-voice-status').textContent);
                calmCloseVoice();
                // 정상 받아쓰기: 말이 끝나면 내용이 채워짐
                class Good { start() { setTimeout(() => { this.onresult && this.onresult({ results: [[{ transcript: '모레 오전 10시 교육' }]] }); setTimeout(() => this.onend && this.onend(), 30); }, 50); } stop() { } abort() { } }
                window.SpeechRecognition = Good; window.webkitSpeechRecognition = Good; window.CALM_VOICE_WAIT_MS = 300;
                document.getElementById('calm-voice-fab').click();
                await new Promise(r => setTimeout(r, 500));
                out.good = document.getElementById('calm-voice-text').value === '모레 오전 10시 교육' && /일정 만들기/.test(document.getElementById('calm-voice-status').textContent) && /교육/.test(document.getElementById('calm-voice-preview').textContent);
                out.goodRemember = (JSON.parse(localStorage.getItem('kobCalmLab.v1') || '{}')).voiceNative !== false;
                calmCloseVoice();
                return out;
            });
            ok(r.listening && r.stopBtn, `듣는 동안 '듣고 있습니다' · 단추는 [멈추기] (${JSON.stringify(r)})`);
            ok(r.started === 1 && r.aborted >= 1 && r.fallback && r.noPulse && r.retryBtn, '소식이 없으면 스스로 멈추고 키보드 받아쓰기 안내 · [다시 듣기]');
            ok(r.remember, '이 기기에서 안 되는 것을 기억');
            ok(r.modal, '직접 입력해도 [일정 만들기] 됨');
            ok(r.second, '다음부터는 기다리지 않고 바로 키보드 안내 ([다시 듣기] 로 다시 시도 가능)');
            ok(r.stopped, '[멈추기] 를 누르면 바로 멈춤');
            ok(r.good && r.goodRemember, '정상 받아쓰기는 그대로 채워짐');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 음성 안내로 묻고 답하기 (11/12 다니엘님 — 시리처럼) ----------
        console.log('[A3] 음성 안내 — 묻고 답해서 바로 등록');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => {
                try { localStorage.setItem('kobCalmLab.v1', '{"voice":true}'); } catch (e) { }
                localUsers.push({ id: 'vu2', name: '박설치', dept: 'ops', level: 'staff', email: 'p@k.co' });
                enterApp(u);
            }, ADMIN);
            const r = await m.evaluate(async () => {
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {};
                window.CALM_TTS_OFF = true;
                calmOpenSettings();
                const sw = document.getElementById('calm-lab-talk');
                out.switch = !!sw && !sw.checked;
                sw.checked = true; sw.dispatchEvent(new Event('change')); calmCloseSettings();
                // 차례대로 대답하는 가짜 받아쓰기
                const answers = ['내일 오후 2시', '청주 매장 키오스크 설치', '네', '박설치랑 홍길동', '아니요', '아니요'];
                class Fake { start() { const a = answers.shift(); setTimeout(() => { if (a == null) return; this.onresult && this.onresult({ results: [[{ transcript: a }]] }); setTimeout(() => this.onend && this.onend(), 20); }, 30); } stop() { } abort() { } }
                window.SpeechRecognition = Fake; window.webkitSpeechRecognition = Fake;
                const before = schedules.length;
                document.getElementById('calm-voice-fab').click();
                await sleep(50);
                out.sheet = vis(document.getElementById('calm-talk-sheet')) && !vis(document.getElementById('calm-voice-sheet'));
                for (let k = 0; k < 200 && schedules.length === before; k++) await sleep(50);
                const log = document.getElementById('calm-talk-log').innerText;
                out.log = Array.from(document.querySelectorAll('#calm-talk-log > div')).map(x => x.textContent);
                const s = schedules[schedules.length - 1];
                const t = new Date(); t.setDate(t.getDate() + 1);
                out.saved = schedules.length === before + 1 && s.title === '청주 매장 키오스크 설치' && s.date === ymd(t) && s.startTime === '14:00';
                out.att = (s.attendees || []).map(a => a.name).join();
                out.cal = s.calendar;
                out.closed = !vis(document.getElementById('calm-talk-sheet')) && !vis(document.getElementById('schedule-modal'));
                out.toast = /일정을 등록했습니다/.test((document.getElementById('calm-toast') || {}).textContent || '');
                // 받아쓰기 없는 기기 — [네] · [아니요] · 입력칸으로
                window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined;
                const b2 = schedules.length;
                document.getElementById('calm-voice-fab').click();
                await sleep(400);
                out.hint = /키보드/.test(document.getElementById('calm-talk-hint').textContent);
                const send = async (v) => { document.getElementById('calm-talk-input').value = v; document.getElementById('calm-talk-send').click(); await sleep(40); };
                await send('모레 오전 10시 강남 고객사 미팅');
                document.getElementById('calm-talk-no').click(); await sleep(40);        // 참석자 아니요
                document.getElementById('calm-talk-yes').click(); await sleep(40);       // 세부내용 네
                await send('견적서 챙기기');
                out.confirmQ = /이대로 일정을 등록할까요/.test(document.getElementById('calm-talk-log').innerText);
                document.getElementById('calm-talk-yes').click();
                for (let k = 0; k < 40 && schedules.length === b2; k++) await sleep(50);
                const s2 = schedules[schedules.length - 1];
                out.saved2 = schedules.length === b2 + 1 && s2.title === '강남 고객사 미팅' && s2.startTime === '10:00' && s2.description === '견적서 챙기기';
                // '아니' → 입력창만 열고 저장 안 함 · 취소 → 닫힘
                const b3 = schedules.length;
                document.getElementById('calm-voice-fab').click(); await sleep(40);
                await send('내일 3시 회의'); document.getElementById('calm-talk-no').click(); await sleep(40);
                document.getElementById('calm-talk-yes').click(); await sleep(40); await send('자료 준비');
                document.getElementById('calm-talk-no').click();
                await sleep(600);
                out.edit = vis(document.getElementById('schedule-modal')) && schedules.length === b3 && document.getElementById('schedule-title').value === '회의';
                closeScheduleModal();
                document.getElementById('calm-voice-fab').click(); await sleep(40);
                await send('취소'); await sleep(700);
                out.cancel = !vis(document.getElementById('calm-talk-sheet'));
                return out;
            });
            ok(r.switch, '설정 › 실험실에 음성 안내로 묻고 답하기 (꺼짐)');
            ok(r.sheet, '켜면 🎤 → 묻고 답하기 창');
            ok(r.log.some(x => /어떤 내용으로 일정을 잡을까요/.test(x)), '제목을 안 말하면 → 어떤 내용으로 일정을 잡을까요?');
            ok(r.log.some(x => /참석자를 지정하시겠어요/.test(x)), '참석자를 지정하시겠어요?');
            ok(r.log.some(x => /박설치 님을 참석자로 추가했습니다/.test(x) && /참석자 홍길동을 그룹웨어에서 찾지 못했습니다/.test(x)), '찾으면 바로 추가 · 없으면 그룹웨어에서 찾지 못했습니다');
            ok(r.log.some(x => /바로 이 일정으로 등록하겠습니다/.test(x)), '세부내용 아니요 → 바로 이 일정으로 등록하겠습니다');
            ok(r.saved && r.closed && r.toast, `실제로 등록됨 · 창 닫힘 · 알림 (${JSON.stringify(r.log)})`);
            ok(r.att === '박설치', `참석자 저장 (${r.att})`);
            ok(r.cal === 'install-as', `'설치' → 설치/AS 캘린더 (${r.cal})`);
            ok(r.hint, '받아쓰기가 없는 기기는 [네] · [아니요] · 키보드 🎤 안내');
            ok(r.confirmQ && r.saved2, '세부내용 → 이대로 일정을 등록할까요? → 네 → 등록 (입력 · 단추로)');
            ok(r.edit, '이대로 등록할까요? → 아니요 → 입력창만 열고 저장 안 함');
            ok(r.cancel, "'취소' → 닫힘");
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 음성 안내 소리 (11/12 다니엘님 "음성으로는 안내가 안 돼?") ----------
        console.log('[A4] 음성 안내 — 소리로 읽기');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true,"talk":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {}; const calls = [];
                // 가짜 읽기 — 아이폰처럼: 멈추기(cancel) 바로 뒤에 낸 소리는 버려짐 · 무음이면 시작(onstart)이 안 옴
                let mute = false, lastCancel = -1; const voices = [];  // 아이폰: 처음엔 목소리 목록이 비어 있다가 나중에 Eddy(장난감 목소리)가 맨 앞으로 옴
                const fake = { speaking: false, pending: false, getVoices() { return this._vc++ ? [{ lang: 'ko-KR', name: 'Eddy' }, { lang: 'ko-KR', name: 'Yuna' }] : []; }, _vc: 0, resume() { calls.push('resume'); },
                    cancel() { calls.push('cancel'); lastCancel = calls.length; this.speaking = false; },
                    speak(u) { voices.push(u.voice ? u.voice.name : '기본'); const dropped = lastCancel === calls.length; calls.push('speak:' + u.text.slice(0, 8) + (dropped ? '(버려짐)' : '')); if (dropped || mute) return; this.speaking = true; setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 30); }, 10); } };
                Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
                window.SpeechSynthesisUtterance = function (t) { this.text = t; this.voice = null; };
                window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined;
                document.getElementById('calm-voice-fab').click();
                out.syncSpeak = calls.some(c => c.startsWith('speak:'));                     // 누른 그 순간 읽기 시작 (아이폰 조건)
                await sleep(100);
                out.notDropped = calls.filter(c => c.startsWith('speak:')).every(c => !c.includes('버려짐'));
                // [네] 를 눌러 다음 질문 — 버려지지 않아야 함
                document.getElementById('calm-talk-input').value = '내일 오후 3시 미팅'; document.getElementById('calm-talk-send').click();
                await sleep(300);
                out.calls = calls.slice();
                out.second = calls.filter(c => c.startsWith('speak:') && !c.includes('버려짐')).length >= 2;
                // 다시 듣기 단추
                const n = calls.length;
                const rb = document.getElementById('calm-talk-replay');
                out.replayBtn = !!rb;
                if (rb) { rb.click(); await sleep(100); }
                out.replay = calls.slice(n).some(c => c.startsWith('speak:참석자') && !c.includes('버려짐'));
                // 무음 — 소리가 시작되지 않으면 안내
                mute = true;
                document.getElementById('calm-talk-no').click();
                await sleep(2600);
                out.muteHint = /무음/.test(document.getElementById('calm-talk-hint').textContent);
                out.voices = voices.slice();
                calmCloseTalk();
                return out;
            });
            ok(r.voices.length >= 3 && r.voices.every(v => v === r.voices[0]) && r.voices[0] !== 'Eddy', `모든 질문을 처음 질문과 같은 목소리로 읽음 (${r.voices.join(',')})`);
            ok(r.syncSpeak, '🎤 를 누른 그 순간 읽기 시작 (아이폰은 누른 때만 소리를 냄)');
            ok(r.notDropped && r.second, `멈추기 바로 뒤에 읽어 버려지는 일 없음 (${JSON.stringify(r.calls)})`);
            ok(r.replayBtn && r.replay, '[🔊 다시 듣기] 로 마지막 질문을 다시 읽음');
            ok(r.muteHint, '소리가 시작되지 않으면 무음 모드 · 음량 안내');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 아이폰 증상 (11/12 다니엘님: 잘 듣지 못했다 반복 · 다음 질문 지체 · 안내 없음 · 받아쓰기 됐다 안 됐다) ----------
        console.log('[A5] 음성 안내 — 아이폰 증상');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true,"talk":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {}; const ev = [];
                const T0 = Date.now(); const at = () => Date.now() - T0;
                // 가짜 읽기 — 아이폰처럼 '다 읽었다(onend)' 신호를 안 보냄, speaking 만 false 로 바뀜. dropNext 면 소리 시작 안 됨
                let dropNext = 0;
                const fake = { speaking: false, pending: false, getVoices() { return []; }, resume() { }, cancel() { this.speaking = false; },
                    speak(u) { ev.push(['speak', at(), u.text]); if (dropNext > 0) { dropNext--; return; } this.speaking = true; setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => { this.speaking = false; }, 200); }, 20); } };
                Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
                window.SpeechSynthesisUtterance = function (t) { this.text = t; };
                // 가짜 받아쓰기 — 대본: 'fail' = 소리 받기 전에 바로 꺼짐(aborted), 문자열 = 그 말을 함
                let script = [];
                class Fake { start() { ev.push(['rec', at()]); const a = script.shift();
                    setTimeout(() => { if (a === 'fail') { this.onerror && this.onerror({ error: 'aborted' }); this.onend && this.onend(); return; }
                        if (a == null) return; this.onaudiostart && this.onaudiostart(); this.onresult && this.onresult({ results: [[{ transcript: a }]] }); setTimeout(() => this.onend && this.onend(), 20); }, 30); }
                    stop() { } abort() { } }
                window.SpeechRecognition = Fake; window.webkitSpeechRecognition = Fake;
                // (1) 다 읽은 뒤 바로 듣기 — onend 가 없어도 1.5초 안에
                script = [null];
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 120 && !ev.some(e => e[0] === 'rec'); k++) await sleep(50);
                const sp = ev.find(e => e[0] === 'speak'), rc = ev.find(e => e[0] === 'rec');
                out.gap = rc ? rc[1] - sp[1] : 99999;
                calmCloseTalk(); await sleep(100);
                // (2) 받아쓰기가 바로 꺼지면 '잘 듣지 못했습니다' 가 아니라 다시 듣기 → 말한 것 받음
                ev.length = 0; script = ['fail', '내일 오후 3시 미팅'];
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 100 && !/참석자를 지정/.test(document.getElementById('calm-talk-log').innerText); k++) await sleep(50);
                out.log2 = Array.from(document.querySelectorAll('#calm-talk-log > div')).map(x => x.textContent);
                out.retryOk = out.log2.some(x => /참석자를 지정/.test(x)) && !out.log2.some(x => /잘 듣지 못했습니다/.test(x));
                calmCloseTalk(); await sleep(100);
                // (3) 계속 꺼지면 되묻기 반복 없이 안내만
                ev.length = 0; script = ['fail', 'fail', 'fail', 'fail'];
                document.getElementById('calm-voice-fab').click();
                await sleep(3500);
                out.log3 = Array.from(document.querySelectorAll('#calm-talk-log > div')).map(x => x.textContent);
                out.noLoop = !out.log3.some(x => /잘 듣지 못했습니다/.test(x)) && ev.filter(e => e[0] === 'rec').length <= 2;
                out.failHint = /받아쓰기/.test(document.getElementById('calm-talk-hint').textContent) && /🎤/.test(document.getElementById('calm-talk-hint').textContent);
                calmCloseTalk(); await sleep(100);
                // (4) 받아쓰기 뒤 읽기가 버려지면 한 번 다시 읽기
                ev.length = 0; script = ['내일 오후 3시 미팅', null]; dropNext = 0;
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 60 && ev.filter(e => e[0] === 'rec').length < 1; k++) await sleep(50);
                dropNext = 1;
                for (let k = 0; k < 100 && ev.filter(e => e[0] === 'speak' && /참석자/.test(e[2])).length < 2; k++) await sleep(50);
                out.respeak = ev.filter(e => e[0] === 'speak' && /참석자/.test(e[2])).length >= 2;
                // (5) 진단 기록
                const dg = document.getElementById('calm-talk-diag');
                out.diag = !!dg && /읽기/.test(dg.textContent) && /듣기/.test(dg.textContent);
                calmCloseTalk();
                return out;
            });
            ok(r.gap < 1500, `다 읽은 뒤 바로 듣기 (아이폰은 '다 읽음' 신호를 빠뜨림) — ${r.gap}ms`);
            ok(r.retryOk, `받아쓰기가 시작 못 하고 꺼지면 '잘 듣지 못했습니다' 없이 다시 들음 (${JSON.stringify(r.log2)})`);
            ok(r.noLoop && r.failHint, `계속 안 되면 되묻기 반복 없이 🎤 · 입력 안내 (${JSON.stringify(r.log3)})`);
            ok(r.respeak, '받아쓰기 뒤 안내가 소리 나지 않으면 한 번 다시 읽음');
            ok(r.diag, '창 아래 진단 기록(읽기 · 듣기 순서와 시각)');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 11/16 다니엘님 가이드(모바일캘린더/아이폰 음성 일정 등록 인식 문제 해결 가이드.md) ----------
        console.log('[A6] 음성 안내 — 읽기 끝 → 시작 삐 → 듣기 → 종료 삐 → 마이크 닫힘 → 다음 질문');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true,"talk":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {}; const ev = [];
                const T0 = Date.now(); const at = () => Date.now() - T0;
                window.AudioContext = function () {
                    this.state = 'running'; this.currentTime = 0; this.destination = {};
                    this.resume = () => { this.state = 'running'; return Promise.resolve(); };
                    this.suspend = () => { this.state = 'suspended'; return Promise.resolve(); };
                    const prm = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime() { }, exponentialRampToValueAtTime() { } });
                    this.createOscillator = () => ({ type: '', frequency: prm(), connect() { return this; }, start() { ev.push(['beep', at(), this.frequency.value]); }, stop() { } });
                    this.createGain = () => ({ gain: prm(), connect() { return this; } });
                    this.createBuffer = () => ({}); this.createBufferSource = () => ({ connect() { }, start() { } });
                };
                window.webkitAudioContext = window.AudioContext;
                const fake = { speaking: false, pending: false, getVoices() { return []; }, resume() { }, cancel() { this.speaking = false; },
                    speak(u) { ev.push(['speak', at(), u.text]); this.speaking = true; setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 150); }, 20); } };
                Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
                window.SpeechSynthesisUtterance = function (t) { this.text = t; };
                let script = [];
                class Fake {
                    start() { ev.push(['rec', at()]); this._live = true; const a = script.shift();
                        setTimeout(() => { if (a == null) return; this.onaudiostart && this.onaudiostart(); this.onsoundstart && this.onsoundstart(); this.onspeechstart && this.onspeechstart(); const res = [{ transcript: a }]; if (window.__fin) res.isFinal = true; this.onresult && this.onresult({ results: [res] }); }, 60); }
                    stop() { this.abort(); }
                    abort() { if (!this._live) return; this._live = false; setTimeout(() => { ev.push(['closed', at()]); this.onend && this.onend(); }, 100); }   // 실제처럼 닫히는 데 시간이 걸림
                }
                window.SpeechRecognition = Fake; window.webkitSpeechRecognition = Fake;
                script = ['내일 오후 3시 미팅', null];
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 160 && ev.filter(e => e[0] === 'rec').length < 2; k++) await sleep(50);
                out.ev = ev.map(e => e[0] + (e[0] === 'beep' ? e[2] : '') + '@' + e[1]);
                const idx = (name, from, f) => ev.findIndex((e, i) => i >= (from || 0) && e[0] === name && (!f || f(e)));
                const s1 = idx('speak'), b1 = idx('beep', s1), r1 = idx('rec', s1);
                out.startBeep = s1 >= 0 && b1 > s1 && r1 > b1 && ev[b1][2] < 1000 && ev[r1][1] - ev[b1][1] >= 150;
                const b2 = idx('beep', r1), c1 = idx('closed', r1), s2 = idx('speak', r1);
                out.endBeep = b2 > r1 && s2 > b2 && ev[b2][2] > ev[b1][2];
                out.closedFirst = c1 > r1 && s2 > c1;
                out.second = idx('rec', s2) > s2 && idx('beep', s2) > s2;
                // 진단 기록 — 마이크 켜짐 · 소리 감지 · 말소리 감지 · 결과를 따로, [기록 복사]
                const dtext = document.getElementById('calm-talk-diag-list').textContent;
                out.diagKinds = /마이크 켜짐/.test(dtext) && /소리 감지/.test(dtext) && /말소리 감지/.test(dtext) && /결과 1개: 내일 오후 3시 미팅/.test(dtext);
                let copied = '';
                try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } }, configurable: true }); } catch (e) { }
                const cb = document.getElementById('calm-talk-diag-copy');
                if (cb) { cb.click(); await sleep(100); }
                out.copy = !!cb && /듣기 시작/.test(copied) && /소리 감지/.test(copied) && /아이폰|기기/.test(copied);
                // '말 끝남(isFinal)' 표시가 오면 2.5초 기다리지 않고 바로 종료 삐
                calmCloseTalk(); await sleep(150);
                ev.length = 0; window.__fin = true; script = ['내일 오후 3시 미팅', null];
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 100 && ev.filter(e => e[0] === 'beep').length < 2; k++) await sleep(50);
                const rr = ev.find(e => e[0] === 'rec'), eb = ev.filter(e => e[0] === 'beep')[1];
                out.finalGap = rr && eb ? eb[1] - rr[1] : 99999;
                window.__fin = false;
                calmCloseTalk(); await sleep(150);
                // 원인 확인용: 질문 소리로 읽기 끄기 — 글자로만 묻고 삐 · 듣기는 그대로
                calmOpenSettings();
                const sw = document.getElementById('calm-lab-tts');
                out.ttsSwitch = !!sw && sw.checked;
                if (sw) { sw.checked = false; sw.dispatchEvent(new Event('change')); }
                calmCloseSettings();
                ev.length = 0; script = [null];
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 60 && !ev.some(e => e[0] === 'rec'); k++) await sleep(50);
                out.noSpeak = !ev.some(e => e[0] === 'speak') && ev.some(e => e[0] === 'beep') && ev.some(e => e[0] === 'rec') && /어떤 일정/.test(document.getElementById('calm-talk-log').innerText);
                calmCloseTalk();
                calmSetLab('talkTts', true);
                return out;
            });
            ok(r.startBeep, `질문 읽기가 끝난 뒤 시작 삐, 삐가 끝난 뒤 듣기 (${r.ev.join(' ')})`);
            ok(r.endBeep, '들은 뒤 다른 높이(더 높은) 종료 삐');
            ok(r.closedFirst, '마이크가 완전히 닫힌 뒤 다음 질문 읽기');
            ok(r.second, '두 번째 질문도 읽기 → 삐 → 듣기');
            ok(r.diagKinds, '진단 기록에 마이크 켜짐 · 소리 감지 · 말소리 감지 · 결과(글자)를 따로 남김');
            ok(r.copy, '[기록 복사] — 기기 정보와 기록 전체를 복사');
            ok(r.finalGap < 1000, `'말 끝남' 표시가 오면 바로 종료 삐 (듣기 시작부터 ${r.finalGap}ms)`);
            ok(r.ttsSwitch && r.noSpeak, '실험실 › 질문 소리로 읽기 (기본 켬) — 끄면 글자로만 묻고 삐 · 듣기는 그대로 (원인 확인용)');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 11/16 다니엘님: 음성은 실험실 시험 끝날 때까지 운영에서 숨김 · 읽기 도중 마이크 누르면 듣기 겹침 ----------
        console.log('[A7] 음성 — 운영(prod)에서는 숨김 · 읽기 도중 🎤 는 듣기 한 번만');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true,"talk":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const vis = el => !!el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
                const out = {};
                calmApplyLab();
                out.devFab = vis(document.getElementById('calm-voice-fab'));
                const env0 = window.KOB_CONFIG.env;
                window.KOB_CONFIG.env = 'prod'; calmApplyLab();
                calmOpenSettings();
                out.prodFab = !vis(document.getElementById('calm-voice-fab'));
                out.prodLab = !vis(document.getElementById('calm-lab-voice-box'));
                calmOpenVoice(); await sleep(50);
                out.prodNoOpen = !vis(document.getElementById('calm-talk-sheet')) && !vis(document.getElementById('calm-voice-sheet'));
                calmCloseSettings();
                window.KOB_CONFIG.env = env0; calmApplyLab();
                // 읽기 도중 🎤 — 듣기 한 번만
                const ev = [];
                const fake = { speaking: false, pending: false, getVoices() { return []; }, resume() { }, cancel() { this.speaking = false; if (this._u && this._u.onerror) { const u = this._u; this._u = null; setTimeout(() => u.onerror({ error: 'canceled' }), 5); } },
                    speak(u) { this._u = u; this.speaking = true; setTimeout(() => u.onstart && u.onstart(), 10); } };
                Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
                window.SpeechSynthesisUtterance = function (t) { this.text = t; };
                class Fake { start() { ev.push('rec'); } stop() { } abort() { } }
                window.SpeechRecognition = Fake; window.webkitSpeechRecognition = Fake;
                document.getElementById('calm-voice-fab').click(); await sleep(200);
                document.getElementById('calm-talk-mic').click();
                await sleep(1500);
                out.recs = ev.length;
                calmCloseTalk();
                return out;
            });
            ok(r.devFab, '개발에서는 🎤 보임');
            ok(r.prodFab && r.prodLab && r.prodNoOpen, '운영(prod)에서는 실험실 음성 항목 · 🎤 숨김, 열리지 않음 (설정이 켜져 있어도)');
            ok(r.recs === 1, `읽기 도중 🎤 를 누르면 듣기 한 번만 (${r.recs}번)`);
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- 11/16 서버 받아쓰기 (실험실) — 마이크는 한 번만 열고, 대답마다 녹음 → /api/stt ----------
        console.log('[A8] 음성 — 서버 받아쓰기');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmLab.v1', '{"voice":true,"talk":true}'); } catch (e) { } enterApp(u); }, ADMIN);
            const r = await m.evaluate(async () => {
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const out = {}; const ev = [];
                calmOpenSettings();
                const sw = document.getElementById('calm-lab-stt');
                out.switch = !!sw && !sw.checked;
                if (sw) { sw.checked = true; sw.dispatchEvent(new Event('change')); }
                calmCloseSettings();
                window.CALM_TTS_OFF = true;
                // 가짜 마이크 — 소리 크기를 시험이 정함 (gain 0 = 조용, 1 = 말함)
                const ac2 = new AudioContext(); const osc = ac2.createOscillator(); const g = ac2.createGain(); g.gain.value = 0;
                const dest = ac2.createMediaStreamDestination(); osc.connect(g); g.connect(dest); osc.start();
                let gum = 0;
                navigator.mediaDevices.getUserMedia = async () => { gum++; ev.push('mic-open'); await sleep(700); return dest.stream; };   // 허용 창처럼 늦게 열림
                window.MediaRecorder = class { constructor(st, o) { this.stream = st; this.mimeType = (o && o.mimeType) || 'audio/mp4'; this.state = 'inactive'; }
                    static isTypeSupported(t) { return t === 'audio/mp4'; }
                    start() { this.state = 'recording'; ev.push('rec'); }
                    stop() { if (this.state === 'inactive') return; this.state = 'inactive'; this.ondataavailable && this.ondataavailable({ data: new Blob([new Uint8Array(3000)], { type: this.mimeType }) }); setTimeout(() => this.onstop && this.onstop(), 5); } };
                const answers = ['내일 오후 3시 미팅', '아니요'];
                let stt = 0, sttType = '', noKey = false;
                const realFetch = window.fetch;
                window.fetch = async (url, opt) => {
                    if (String(url).includes('/api/stt')) { stt++; sttType = (opt.headers || {})['Content-Type']; ev.push('stt');
                        if (noKey) return new Response(JSON.stringify({ ok: false, error: 'no-key' }), { status: 503 });
                        return new Response(JSON.stringify({ ok: true, text: answers.shift() || '' }), { status: 200 }); }
                    return realFetch(url, opt);
                };
                const say = async (ms) => { g.gain.value = 1; await sleep(ms); g.gain.value = 0; };
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 60 && !ev.includes('rec'); k++) await sleep(50);
                await sleep(300); await say(700);                                    // 첫 대답
                for (let k = 0; k < 80 && stt < 1; k++) await sleep(50);
                for (let k = 0; k < 80 && ev.filter(e => e === 'rec').length < 2; k++) await sleep(50);
                await sleep(300); await say(500);                                    // 두 번째 대답
                for (let k = 0; k < 80 && stt < 2; k++) await sleep(50);
                await sleep(400);
                const log = Array.from(document.querySelectorAll('#calm-talk-log > div')).map(x => x.textContent);
                out.log = log;
                out.flow = log.includes('내일 오후 3시 미팅') && log.some(x => /참석자를 지정/.test(x)) && log.includes('아니요') && log.some(x => /세부내용/.test(x));
                out.once = gum === 1;
                out.type = sttType === 'audio/mp4';
                out.diag = /말소리 감지/.test(document.getElementById('calm-talk-diag-list').textContent) && /서버로 보냄/.test(document.getElementById('calm-talk-diag-list').textContent);
                calmCloseTalk(); await sleep(50);
                out.closed = dest.stream.getAudioTracks().every(t => t.readyState === 'ended');
                // 말 없음 — 서버로 안 보내고 '잘 듣지 못했습니다'
                window.CALM_VOICE_WAIT_MS = 1200; const s0 = stt;
                const ac3 = new AudioContext(); const d3 = ac3.createMediaStreamDestination();
                navigator.mediaDevices.getUserMedia = async () => { gum++; return d3.stream; };
                document.getElementById('calm-voice-fab').click();
                for (let k = 0; k < 60 && !Array.from(document.querySelectorAll('#calm-talk-log > div')).some(x => /잘 듣지 못했습니다/.test(x.textContent)); k++) await sleep(50);
                out.silent = stt === s0 && Array.from(document.querySelectorAll('#calm-talk-log > div')).some(x => /잘 듣지 못했습니다/.test(x.textContent));
                calmCloseTalk(); await sleep(50);
                // 열쇠 없음 — 안내
                window.CALM_VOICE_WAIT_MS = 7000; noKey = true;
                const ac4 = new AudioContext(); const o4 = ac4.createOscillator(); const g4 = ac4.createGain(); g4.gain.value = 0; const d4 = ac4.createMediaStreamDestination(); o4.connect(g4); g4.connect(d4); o4.start();
                navigator.mediaDevices.getUserMedia = async () => d4.stream;
                document.getElementById('calm-voice-fab').click();
                await sleep(600); g4.gain.value = 1; await sleep(500); g4.gain.value = 0;
                for (let k = 0; k < 60 && !/열쇠/.test(document.getElementById('calm-talk-hint').textContent); k++) await sleep(50);
                out.noKey = /열쇠/.test(document.getElementById('calm-talk-hint').textContent);
                calmCloseTalk();
                window.fetch = realFetch; window.CALM_TTS_OFF = false; calmSetLab('sttServer', false);
                return out;
            });
            ok(r.switch, '실험실 › 서버 받아쓰기 (기본 꺼짐)');
            ok(r.flow, `말하고 멈추면 녹음을 서버로 보내 글자로 받아 다음 질문으로 (${JSON.stringify(r.log)})`);
            ok(r.once, '마이크는 처음 한 번만 열고 두 번째 대답에도 그대로 씀');
            ok(r.type, '녹음 형식을 함께 보냄 (아이폰 audio/mp4)');
            ok(r.diag, '진단 기록에 말소리 감지 · 서버로 보냄');
            ok(r.closed, '창을 닫으면 마이크도 끔');
            ok(r.silent, '말이 없으면 서버로 보내지 않고 잘 듣지 못했습니다');
            ok(r.noKey, '서버 열쇠가 없으면 안내');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- [오늘] = 날짜별 목록을 오늘 위치로 (11/12 다니엘님) ----------
        console.log('[T] 아래 줄 [오늘] → 날짜별 목록 · 오늘');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmView.v1', 'day3'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(seedSchedules);
            const r = await m.evaluate(async () => {
                const out = {};
                calmSetView('day3');
                changeDate(5);
                document.querySelector('#calm-bar [data-view="today"]').click();
                await new Promise(r => setTimeout(r, 300));
                out.view = currentCalendarView;
                out.today = ymd(currentDate) === ymd(new Date());
                out.cards = document.querySelectorAll('#cal-grid [data-sid]').length >= 2 && !!document.querySelector('#cal-grid [data-today="1"]');
                out.on = document.querySelector('#calm-bar [data-view="today"]').classList.contains('calm-on');
                out.pref = localStorage.getItem('kobCalmView.v1');
                document.querySelector('#calm-bar [data-view="sched"]').click();
                out.back = currentCalendarView === 'day3';
                return out;
            });
            ok(r.view === 'list' && r.today && r.cards, `[오늘] → 날짜별 목록 · 오늘 (${JSON.stringify(r)})`);
            ok(r.on, '[오늘] 단추 켜짐 표시');
            ok(r.pref === 'day3' && r.back, '설정의 표시 방법은 그대로 · [일정] 은 고른 방법으로');
            await m.evaluate(() => { try { localStorage.removeItem('kobCalmView.v1'); } catch (e) { } });
            await m.close();
        }

        // ---------- 위 줄 고정 — 페이지 전체가 시계 뒤로 밀려 올라가지 않게 (11/12 다니엘님) ----------
        console.log('[S] 위 제목 줄 고정 · 아래 내용만 넘김');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 700);
            await m.evaluate(u => { try { localStorage.setItem('kobCalmView.v1', 'list'); } catch (e) { } enterApp(u); }, ADMIN);
            await m.evaluate(() => { const d = new Date(); d.setDate(1); for (let k = 0; k < 25; k++) { const x = new Date(d); x.setDate(1 + k); schedules.push({ id: 'sc-' + k, title: '넘김 시험 ' + k, date: ymd(x), startTime: '10:00', calendar: 'team', dept: 'admin', salesperson: '정장훈', attendees: [] }); } renderCalendar(); });
            const r = await m.evaluate(async () => {
                const ms = document.getElementById('main-scroll');
                const out = {};
                out.docFits = document.documentElement.scrollHeight <= innerHeight + 1 && document.body.scrollHeight <= innerHeight + 1;
                window.scrollTo(0, 500); document.scrollingElement.scrollTop = 500;
                out.docStays = (document.scrollingElement.scrollTop || 0) === 0;
                out.bodyLocked = getComputedStyle(document.body).overflow === 'hidden';
                ms.scrollTop = 400; await new Promise(r => setTimeout(r, 50));
                out.inner = ms.scrollTop > 0;
                const top = document.getElementById('calm-top').getBoundingClientRect();
                out.topFixed = Math.abs(top.top) <= 1 && top.height > 30;
                const bar = document.getElementById('calm-bar').getBoundingClientRect();
                out.barBottom = Math.abs(bar.bottom - innerHeight) <= 1;
                return out;
            });
            ok(r.docFits && r.bodyLocked && r.docStays, `페이지 전체는 움직이지 않음 (${JSON.stringify(r)})`);
            ok(r.inner, '일정 내용 칸만 넘겨짐');
            ok(r.topFixed, '내용을 넘겨도 위 제목 줄은 맨 위에 고정');
            ok(r.barBottom, '아래 줄은 맨 아래에 고정');
            await m.evaluate(() => { try { localStorage.removeItem('kobCalmView.v1'); } catch (e) { } });
            await m.close();
        }

        // ---------- Task 4: 초대 알림 ----------
        console.log('[4] 입력창에서 저장하면 새 참석자에게 초대 알림');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => enterApp(u), ADMIN);
            const r = await m.evaluate(async () => {
                const n0 = collabNotifications.length;
                openScheduleModal();
                document.getElementById('schedule-title').value = '초대 시험';
                toggleScheduleAttendee('김영업', true);
                document.getElementById('schedule-form').requestSubmit();
                await new Promise(r => setTimeout(r, 200));
                const s = schedules.find(x => x.title === '초대 시험');
                const inv = collabNotifications.slice(n0).filter(n => n.type === 'schedule-invite');
                // 다시 열어 저장 — 알림 더 없음
                const cnt0 = schedules.length;
                editSchedule(s.id);
                document.getElementById('schedule-title').value = '초대 시험 (고침)';
                document.getElementById('schedule-form').requestSubmit();
                await new Promise(r => setTimeout(r, 200));
                const inv2 = collabNotifications.slice(n0).filter(n => n.type === 'schedule-invite');
                // 수정에서 박설치를 더하면 박설치에게만
                editSchedule(s.id);
                toggleScheduleAttendee('박설치', true);
                document.getElementById('schedule-form').requestSubmit();
                await new Promise(r => setTimeout(r, 200));
                const inv3 = collabNotifications.slice(n0).filter(n => n.type === 'schedule-invite');
                return { n: inv.length, to: inv[0] && inv[0].toUser, by: s && s.attendees[0].invitedBy, again: inv2.length, edited: s.title === '초대 시험 (고침)' && schedules.length === cnt0,
                         third: inv3.length === 2 && inv3[1].toUser === '박설치', text: inv[0] ? notiText(inv[0]) : '' };
            });
            ok(r.n === 1 && r.to === '김영업', '새 참석자 김영업에게 초대 알림 1건');
            ok(r.by === '정장훈', '참석자 정보에 초대한 사람(invitedBy) 정장훈');
            ok(r.edited, '수정 저장 (새 일정이 생기지 않음)');
            ok(r.again === 1, '수정해서 다시 저장해도 기존 참석자에게 알림이 더 가지 않음');
            ok(r.third, '수정에서 박설치를 더하면 박설치에게만 알림');
            ok(/정장훈<\/b> 님이 .*초대했습니다/.test(r.text), '알림 문구: ○○○ 님이 … 초대했습니다');
            ok(m.__errs.length === 0, '스크립트 오류 없음 ' + m.__errs.join(' | '));
            await m.close();
        }

        // ---------- Task 5: 설정 화면 · 알림에서 일정 열기 ----------
        console.log('[5] 설정 — 캘린더별 새 일정 알림 · 주소의 schedule 로 일정 열기');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => enterApp(u), ADMIN);
            await m.evaluate(() => calmOpenSettings());
            await new Promise(r => setTimeout(r, 300));
            const st = await m.evaluate(() => {
                const box = document.getElementById('calm-noti');
                const t = Array.from(box.querySelectorAll('input[type="checkbox"][data-cal]')).map(x => [x.dataset.cal, x.checked]);
                return { t, text: box.innerText };
            });
            ok(st.t.length === 4 && st.t.map(x => x[0]).join() === 'team,sales-share,install-as,company', `캘린더별 켬/끔 4개 (얻음 ${JSON.stringify(st.t)})`);
            ok(st.t.filter(x => x[1]).map(x => x[0]).join() === 'team', '처음 상태 팀별만 켜짐');
            ok(/홈 화면에 추가한 킹오더일정 아이콘으로 열어야 알림을 받을 수 있습니다/.test(st.text) && /iOS 16\.4/.test(st.text), '아이폰 안내 문구');
            await m.evaluate(() => calmCloseSettings());
            await m.close();
            // 알림을 누르고 들어온 주소
            const m2 = await openPage(br, base + '?mode=calendar&schedule=e2e-z', 390, 800);
            const r2 = await m2.evaluate(async (u) => {
                schedules.push({ id: 'e2e-z', title: '알림으로 연 일정', date: ymd(new Date()), startTime: '11:00', calendar: 'team', dept: 'admin', salesperson: '김영업', attendees: [] });
                enterApp(u);
                await new Promise(r => setTimeout(r, 900));
                return { open: !document.getElementById('schedule-detail-modal').classList.contains('hidden'), title: document.getElementById('detail-schedule-title').innerText, q: location.search };
            }, ADMIN);
            ok(r2.open && r2.title === '알림으로 연 일정', '?mode=calendar&schedule=<id> 로 열면 로그인 뒤 그 일정 상세가 열림');
            ok(r2.q === '?mode=calendar', '주소에서 schedule 은 지우고 mode=calendar 는 남김');
            ok(m2.__errs.length === 0, '스크립트 오류 없음 ' + m2.__errs.join(' | '));
            await m2.close();
        }

        // ---------- 검토 C1: 볼 수 없는 사람에게 알림 · 상세가 가지 않게 ----------
        console.log('[C1] 새 일정 알림 받는 사람 = 그 일정을 볼 수 있는 사람만');
        {
            const m = await openPage(br, base + '?mode=calendar', 390, 800);
            await m.evaluate(u => enterApp(u), ADMIN);
            const r = await m.evaluate(() => {
                calendarLevelScope.manager = 'self'; calendarLevelScope.leader = 'dept';
                localUsers.push({ id: 'tu1', name: '시험매니저', dept: 'sales', level: 'manager', email: 'tu1@k.co', groupId: 'sales' });
                localUsers.push({ id: 'tu2', name: '시험팀장', dept: 'sales', level: 'leader', email: 'tu2@k.co', groupId: 'sales' });
                localUsers.push({ id: 'tu3', name: '시험운영', dept: 'ops', level: 'leader', email: 'tu3@k.co', groupId: 'ops' });
                localUsers.push({ id: 'tu4', name: '시험외주', dept: 'vendor', level: 'manager', email: 'tu4@x.co', groupId: 'vendor' });
                localUsers.push({ id: 'tu5', name: '시험퇴사', dept: 'sales', level: 'leader', email: 'tu5@k.co', groupId: 'sales', resigned: true });
                const team = { id: 'c1-t', title: '팀', date: ymd(new Date()), calendar: 'team', dept: 'sales', salesperson: '정장훈', attendees: [{ name: '시험매니저', status: 'pending' }] };
                const share = { id: 'c1-s', title: '공유', date: ymd(new Date()), calendar: 'sales-share', dept: 'sales', salesperson: '정장훈', attendees: [] };
                const v = (s) => scheduleNewViewers(s).filter(id => /^tu/.test(id)).sort().join();
                return { team: v(team), share: v(share), teamNoInvite: v(Object.assign({}, team, { attendees: [] })) };
            });
            ok(r.teamNoInvite === 'tu2', `팀별: 조회 범위가 '본인만' 인 매니저 · 다른 부서 · 외주 · 퇴사자 제외 (얻음 ${r.teamNoInvite})`);
            ok(r.team === 'tu1,tu2', `팀별: 초대받은 매니저는 볼 수 있으니 포함 (얻음 ${r.team})`);
            ok(r.share === 'tu1,tu2,tu3', `공유: 외주 · 퇴사자만 제외 (얻음 ${r.share})`);
            await m.close();
            // 볼 수 없는 일정 번호로 들어와도 상세가 열리지 않음
            const m2 = await openPage(br, base + '?mode=calendar&schedule=c1-p', 390, 800);
            const r2 = await m2.evaluate(async () => {
                schedules.push({ id: 'c1-p', title: '남의 개인 일정', date: ymd(new Date()), calendar: 'personal', dept: 'sales', salesperson: '다른사람', attendees: [] });
                enterApp({ email: 'staff@kingorder.co.kr', dept: 'sales', name: '시험직원' });
                await new Promise(r => setTimeout(r, 900));
                return !document.getElementById('schedule-detail-modal').classList.contains('hidden');
            });
            ok(!r2, '?schedule=<남의 개인 일정> 으로 들어와도 상세가 열리지 않음');
            await m2.close();
            // 그룹웨어(PC) 주소 /?schedule= 로 들어오면 그룹웨어 일정 화면에서 상세
            const g = await openPage(br, base + '?schedule=c1-g', 1400, 900);
            const r3 = await g.evaluate(async (u) => {
                schedules.push({ id: 'c1-g', title: 'PC에서 연 일정', date: ymd(new Date()), calendar: 'team', dept: 'admin', salesperson: '김영업', attendees: [] });
                enterApp(u);
                await new Promise(r => setTimeout(r, 900));
                return { open: !document.getElementById('schedule-detail-modal').classList.contains('hidden'), mode: document.documentElement.dataset.mode, q: location.search };
            }, ADMIN);
            ok(r3.open && r3.mode === 'groupware' && r3.q === '', '그룹웨어 /?schedule=<id> → 그룹웨어 화면에서 상세 (휴대폰 화면 아님)');
            await g.close();
        }

        console.log('[1] 그룹웨어 기본 주소는 그대로');
        const gw = await openPage(br, base, 1400, 900);
        ok(await gw.evaluate(() => document.documentElement.dataset.mode) === 'groupware', '모드 없음 = groupware');
        const verOf = (pg, sel) => pg.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
        const vLogin = await verOf(gw, '#login-card .js-app-ver');
        ok(/^그룹웨어 v\d+\.\d+\.\d+( · .+)?$/.test(vLogin || ''), `로그인 화면 버전 표시 (얻음 ${vLogin})`);
        await gw.evaluate(u => enterApp(u), ADMIN);
        const vSide = await verOf(gw, '#sidebar .js-app-ver');
        ok(/^그룹웨어 v\d+\.\d+\.\d+/.test(vSide || '') && await gw.evaluate(() => document.querySelector('#sidebar .js-app-ver').getBoundingClientRect().height > 0), `왼쪽 메뉴 아래 버전 표시 (얻음 ${vSide})`);
        {
            const cv = await openPage(br, base + '?mode=calendar', 390, 844);
            const vcl = await verOf(cv, '#login-card .js-app-ver');
            ok(/^킹오더일정 v\d+\.\d+\.\d+/.test(vcl || ''), `킹오더일정 로그인 화면 버전 (얻음 ${vcl})`);
            await cv.evaluate(u => enterApp(u), ADMIN);
            const vcs = await verOf(cv, '#calm-settings .js-app-ver');
            ok(/^킹오더일정 v\d+\.\d+\.\d+/.test(vcs || ''), `킹오더일정 설정 창 버전 (얻음 ${vcs})`);
            await cv.close();
        }
        ok(await gw.evaluate(() => getComputedStyle(document.getElementById('sidebar')).display !== 'none'), '그룹웨어는 왼쪽 메뉴 보임');
        await gw.evaluate(() => navigate('calendar-center', document.getElementById('nav-calendar-center')));
        const link = await gw.evaluate(() => { const a = document.getElementById('calm-open-link'); return a ? { href: a.href, vis: a.getBoundingClientRect().width > 0, target: a.target, text: a.innerText } : null; });
        ok(link && link.vis && /\?mode=calendar$/.test(link.href) && link.target === '_blank' && /킹오더일정/.test(link.text), `일정캘린더에 킹오더일정 링크 (얻음 ${JSON.stringify(link)})`);
        await gw.close();
    } catch (e) {
        fail++; console.log('  ✗ 시험 중 오류', e && e.stack || e);
    } finally {
        await br.close(); srv.close();
        console.log(`\n=========== 통과 ${pass} · 실패 ${fail} ===========`);
        process.exit(fail ? 1 : 0);
    }
});
