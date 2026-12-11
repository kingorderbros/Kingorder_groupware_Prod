// 사용 중 속도 요약 /api/speed (2026-11-27, v1.1.50) — Supabase 는 가짜 fetch. 기준 1.5초 넘으면 ok=false, SQL 실행 전이면 ready=false
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
(async () => {
    const { onRequest } = await import('../functions/api/[[route]].js');
    let reply = { status: 200, body: {} }, calls = [];
    global.fetch = async (u, o) => { calls.push({ u: String(u), o }); return new Response(JSON.stringify(reply.body), { status: reply.status }); };
    const env = { SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const get = async (q = '', e = env) => (await onRequest({ request: new Request('https://gw/api/speed' + q), env: e })).json();

    reply = { status: 200, body: { minutes: 60, reports: 6, users: 3, requests: 240, p90_ms: 420, max_ms: 2100, boot_ms: 2300, slowest: [{ q: 'rest:app_store', ms: 1800, n: 6 }] } };
    let r = await get();
    ok(r.ok === true && r.ready === true && r.limit_ms === 1500 && r.users === 3, '빠름 — ok · ready · 기준 1500ms · 요약 그대로');
    ok(calls[0].u === 'https://x.supabase.co/rest/v1/rpc/gw_speed_summary' && JSON.parse(calls[0].o.body).p_minutes === 60, '서버 키로 gw_speed_summary(60) 호출');
    reply.body = Object.assign({}, reply.body, { p90_ms: 1800 });
    r = await get('?minutes=99999');
    ok(r.ok === false && r.ready === true, '느림(p90 1.8초) — ok=false');
    ok(calls.filter(c => /gw_speed_summary/.test(c.u)).map(c => JSON.parse(c.o.body).p_minutes).pop() === 1440, '조회 범위는 최대 1440분');
    reply.body = { reports: 0, p90_ms: null };
    r = await get();
    ok(r.ok === true && r.ready === true, '사용 기록 없음 — 정상으로 봄');
    reply = { status: 404, body: { message: 'not found' } };
    r = await get();
    ok(r.ok === false && r.ready === false && /SQL/.test(r.error), 'SQL 실행 전 — ready=false · 안내');
    r = await get('', {});
    ok(r.ok === false && r.ready === false, '서버 설정 없음 — ready=false');
    // ---- 킹오더일정 몫 (v1.1.75) ----
    console.log('\n[킹오더일정 몫]');
    const NOW = Date.now();
    let logRows = [], timingRows = [], logStatus = 200;
    global.fetch = async (u, o) => {
        u = String(u); calls.push({ u, o });
        if (/gw_speed_summary/.test(u)) return new Response(JSON.stringify({ minutes: 1440, reports: 9, users: 5, requests: 900, p90_ms: 120, boot_ms: 1500, slowest: [] }), { status: 200 });
        if (/gw_speed_log/.test(u)) return new Response(JSON.stringify(logRows), { status: logStatus });
        if (/gcal_state/.test(u)) return new Response(JSON.stringify(timingRows), { status: 200 });
        return new Response('{}', { status: 404 });
    };
    logRows = [
        { user_id: 'u1', data: { mode: 'calendar', n: 40, p90: 100, boot_ms: 1200, mobile: 1, slow: [{ q: 'api:calendar/sync', ms: 3000 }, { q: 'api:holidays', ms: 2000 }] } },
        { user_id: 'u1', data: { mode: 'calendar', n: 10, p90: 300, slow: [{ q: 'api:calendar/sync', ms: 5000 }] } },
        { user_id: 'u2', data: { mode: 'calendar', n: 30, p90: 200, boot_ms: 1800, mobile: 0, slow: [{ q: 'rest:schedules', ms: 900 }] } }
    ];
    timingRows = [{ sync_token: JSON.stringify({ total: 4700, build: 200, push: 550, pull: 3900, fetch: 3400, skipSave: 47, cals: 47, src: 'cron', slow: [{ k: 'cal:personal:a@b.c', ms: 900 }] }), last_sync_at: '2026-12-05T00:00:00Z' }];
    timingRows[0].google_calendar_id = '__timing_max';
    timingRows.unshift({ google_calendar_id: '__timing_day', sync_token: JSON.stringify({ day: '2026-12-05', n: 2, sum: 9000, over10: 1, prev: null }), last_sync_at: '2026-12-05T01:00:00Z' });
    r = await get('?minutes=1440');
    ok(r.ok === true && r.users === 5 && r.p90_ms === 120, '그룹웨어 요약은 그대로');
    ok(r.calendar && r.calendar.reports === 3 && r.calendar.users === 2 && r.calendar.requests === 80, '일정 몫 — 기록 3 · 사람 2 · 조회 80');
    ok(r.calendar.p90_ms === 200, '일정 조회 90% 는 사람별 값의 중간값(100·200·300 → 200)');
    ok(r.calendar.boot_ms === 1200, '일정 접속은 접속 값이 있는 기록(1200·1800)의 중간값 — 기록 없는 줄은 뺌');
    ok(r.calendar.mobile_reports === 1, '휴대폰 기록 1');
    ok(r.calendar.slowest[0].q === 'api:calendar/sync' && r.calendar.slowest[0].n === 2, '느린 조회 — 동기화가 가장 느림 · 2건');
    ok(r.calendar.sync && r.calendar.sync.total === 4700 && r.calendar.sync.skipSave === 47 && r.calendar.sync.at === '2026-12-05T00:00:00Z', '구글 동기화 측정(합계 · 건너뜀) 포함');
    ok(r.calendar.sync.days && r.calendar.sync.days.today.avg === 4500 && r.calendar.sync.days.today.over10 === 1 && r.calendar.sync.days.prev === null, '하루 평균 · 10초 넘은 횟수 포함 (v1.1.84)');
    ok(!('slow' in r.calendar.sync) && !('src' in r.calendar.sync), '동기화 측정에서 캘린더 이름 · 부른 곳은 내보내지 않음');
    ok(!JSON.stringify(r.calendar).includes('u1') && !JSON.stringify(r.calendar).includes('u2'), '사람 번호는 내보내지 않음');
    const lc = calls.filter(c => /gw_speed_log/.test(c.u)).pop();
    ok(/mode=eq\.calendar/.test(decodeURIComponent(lc.u)) && /at=gte\./.test(lc.u) && lc.o.headers.apikey === 'k', '일정 몫만 · 기간 안만 · 서버 키로 읽음');
    logRows = []; timingRows = [];
    r = await get();
    ok(r.calendar && r.calendar.reports === 0 && r.calendar.p90_ms === null && r.calendar.sync === null, '일정 기록 없음 — 0건 · 값 null');
    logStatus = 500;
    r = await get();
    ok(r.ok === true && r.ready === true && r.calendar && r.calendar.reports === 0, '기록 표를 못 읽어도 그룹웨어 요약은 정상(일정 0건)');
    logStatus = 200;
    // 클라이언트: 일정 화면이 남기는 기록에 mode 표시
    const fs = require('fs');
    const src = fs.readFileSync(require('path').join(__dirname, '../js/kob-store.js'), 'utf8');
    ok(/if \(VIEW_MODE === 'calendar'\) p\.mode = 'calendar';/.test(src), '화면: 일정 모드 기록에 mode=calendar 표시');
    console.log(`\n=========== 통과 ${pass} · 실패 ${fail} ===========`);
    process.exit(fail ? 1 : 0);
})();
