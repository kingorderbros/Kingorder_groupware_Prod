// 사용법: node tools/e2e-calendar-live-keep-scroll.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-04 다니엘님 "일정 보기 스크롤이 뒤로 올라가" — 킹오더일정을 오래 켜 두면 내리는 도중 오늘 위치로 끌려 올라감.
//   원인: 다른 직원이 공용 자료(구성원 · 공휴일 등 app_store)를 저장하면 실시간 반영(gwRerenderCurrent)이 navigate('calendar-center') 로
//         다시 그리는데, 일정 화면에 들어갈 때 하는 calendarGoToday()(이번 달로 · 오늘 위치로 스크롤)가 함께 돌았음.
//   확인: 같은 신호를 보낸 뒤에도 ① 킹오더일정 날짜별 목록의 스크롤 ② 그룹웨어 일정캘린더에서 보던 달이 그대로인지.
const http = require('http'), fs = require('fs'), path = require('path'), pp = require('puppeteer-core');
const ROOT = process.argv[2] || '.';
const PORT = 8823;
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
const DAY = '2026-12-10';   // 달 가운데 — 오늘 아래로 넘길 일정이 충분하게
const wait = ms => new Promise(r => setTimeout(r, ms));

async function openPageOn(br, url, w, h) {
    const pg = await br.newPage();
    await pg.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
    await pg.evaluateOnNewDocument(`(()=>{const R=Date,off=new R('${DAY}T09:00:00').getTime()-R.now();class D extends R{constructor(...a){a.length?super(...a):super(R.now()+off)}static now(){return R.now()+off}};window.Date=D;})()`);
    const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    pg.on('dialog', d => d.accept());
    await pg.goto(url, { waitUntil: 'networkidle0' });
    await pg.waitForFunction(() => document.documentElement.hasAttribute('data-kob-ready'), { timeout: 20000 });
    pg.__errs = errs;
    return pg;
}
// 이 달 날마다 일정 4개 (브라우저 안)
function seed() {
    const y = new Date().getFullYear(), m = new Date().getMonth(), last = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= last; d++) for (let k = 0; k < 4; k++) {
        schedules.push({ id: `e2e-live-${d}-${k}`, title: `시험 ${d}-${k}`, date: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
            startTime: `${String(9 + k).padStart(2, '0')}:00`, endTime: `${String(10 + k).padStart(2, '0')}:00`, calendar: 'company', dept: 'admin', salesperson: '정장훈', createdBy: 'daniel@kingorder.co.kr', attendees: [] });
    }
}
// 다른 직원이 '구성원' 자료를 저장했을 때 kob-store 가 보내는 신호와 같은 것
function fireRemoteUsers() {
    const v = localStorage.getItem(USERS_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: USERS_KEY, oldValue: v, newValue: v, storageArea: window.localStorage }));
}

srv.listen(PORT, async () => {
    const br = await pp.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
    const base = `http://localhost:${PORT}/`;
    try {
        console.log('[1] 킹오더일정 날짜별 목록 — 오늘 아래로 내려 둔 채 공용 자료 변경 신호');
        const pg = await openPageOn(br, base + '?mode=calendar', 390, 844);
        await pg.evaluate(u => enterApp(u), ADMIN);
        await wait(500);
        await pg.evaluate(seed);
        await pg.evaluate(() => calmShowToday());
        await wait(1200);
        const s0 = await pg.evaluate(() => { const ms = document.getElementById('main-scroll'); const t = ms.scrollTop; ms.scrollTop = t + 1500; return { today: t, now: ms.scrollTop, max: ms.scrollHeight - ms.clientHeight }; });
        ok(s0.now - s0.today >= 1000, `오늘 아래로 내려감 (오늘 ${Math.round(s0.today)} → ${Math.round(s0.now)}, 끝 ${s0.max})`);
        await pg.evaluate(fireRemoteUsers);
        await wait(1500);   // 신호 모으기 400ms + 부드러운 스크롤 시간
        const s1 = await pg.evaluate(() => ({ st: document.getElementById('main-scroll').scrollTop, view: currentCalendarView, rows: document.querySelectorAll('#cal-grid .calm-card').length }));
        ok(Math.abs(s1.st - s0.now) <= 2, `스크롤 그대로 (전 ${Math.round(s0.now)} · 후 ${Math.round(s1.st)})`);
        ok(s1.view === 'list' && s1.rows > 0, `날짜별 목록 그대로 (보기 ${s1.view} · 카드 ${s1.rows})`);
        ok(!pg.__errs.length, '화면 오류 없음 ' + JSON.stringify(pg.__errs.slice(0, 3)));
        await pg.close();

        console.log('[2] 그룹웨어 일정캘린더 — 다음 달을 보는 중 공용 자료 변경 신호');
        const pc = await openPageOn(br, base, 1400, 800);
        await pc.evaluate(u => enterApp(u), ADMIN);
        await wait(500);
        await pc.evaluate(() => { navigate('calendar-center', document.getElementById('nav-calendar-center')); changeDate(1); });
        await wait(800);
        const m0 = await pc.evaluate(() => `${currentDate.getFullYear()}-${currentDate.getMonth() + 1}`);
        await pc.evaluate(fireRemoteUsers);
        await wait(1500);
        const m1 = await pc.evaluate(() => ({ ym: `${currentDate.getFullYear()}-${currentDate.getMonth() + 1}`, title: document.getElementById('cal-month-year').innerText }));
        ok(m0 === '2027-1' && m1.ym === m0, `보던 달 그대로 (전 ${m0} · 후 ${m1.ym} · 제목 ${m1.title})`);
        // 메뉴로 들어올 때는 예전처럼 이번 달 · 오늘로 (바뀌면 안 되는 것)
        await pc.evaluate(() => { navigate('personal-dashboard', document.getElementById('nav-personal-dashboard')); navigate('calendar-center', document.getElementById('nav-calendar-center')); });
        await wait(500);
        const m2 = await pc.evaluate(() => `${currentDate.getFullYear()}-${currentDate.getMonth() + 1}`);
        ok(m2 === '2026-12', `메뉴로 다시 들어오면 이번 달 (얻음 ${m2})`);
        ok(!pc.__errs.length, '화면 오류 없음 ' + JSON.stringify(pc.__errs.slice(0, 3)));
    } catch (e) { fail++; console.log('  ✗ 시험 중 오류', e && e.message); }
    console.log(`\n통과 ${pass} · 실패 ${fail}`);
    await br.close(); srv.close(); process.exit(fail ? 1 : 0);
});
