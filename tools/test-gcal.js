// 구글 캘린더 연동 — 옮기는 규칙만 따로 시험합니다 (npm run check)
// 구글에 실제로 부르지 않고, 일정 ↔ 구글 일정 사이의 변환과 캘린더 고르기만 봅니다.
let pass = 0, fail = 0;
const ok = (t, c) => { if (c) { pass++; console.log('  ✓ ' + t); } else { fail++; console.error('  ✗ ' + t); } };
const eq = (t, a, b) => ok(t + (a === b ? '' : `  (나온 값: ${JSON.stringify(a)} · 기대: ${JSON.stringify(b)})`), a === b);

const USERS = [
    { id: 'u1', name: '홍길동', email: 'hong@kingorder.co.kr', googleEmail: 'hong.kob@gmail.com', dept: 'sales' },
    { id: 'u2', name: '김영희', email: 'kim@kingorder.co.kr', googleEmail: 'kim.kob@gmail.com', dept: 'ops' },
    { id: 'u3', name: '박철수', email: 'park@kingorder.co.kr', googleEmail: '', dept: 'sales' }
];
const CALS = [
    { key: 'cal:company', kind: 'company', google_calendar_id: 'g-company' },
    { key: 'cal:sales-share', kind: 'sales-share', google_calendar_id: 'g-sales' },
    { key: 'cal:install-as', kind: 'install-as', google_calendar_id: 'g-as' },
    { key: 'cal:team:sales', kind: 'team', dept: 'sales', google_calendar_id: 'g-team-sales' },
    { key: 'cal:personal:hong@kingorder.co.kr', kind: 'personal', member_email: 'hong@kingorder.co.kr', google_calendar_id: 'g-hong' }
];
const fakeStore = { storeValue: async () => USERS, calendars: async () => CALS };

(async () => {
    const G = await import('../functions/api/_gcal.js');
    const ctx = await G.buildContext({}, fakeStore);

    console.log('\n[1] 이 일정이 어느 구글 캘린더로 가는가');
    eq('개인 일정은 그 사람의 캘린더로', G.calendarKeyOf({ calendar: 'personal', salesperson: '홍길동' }, ctx), 'cal:personal:hong@kingorder.co.kr');
    eq('팀 일정은 부서 캘린더로', G.calendarKeyOf({ calendar: 'team', dept: 'sales' }, ctx), 'cal:team:sales');
    eq('전사일정', G.calendarKeyOf({ calendar: 'company' }, ctx), 'cal:company');
    eq('영업 공유', G.calendarKeyOf({ calendar: 'sales-share' }, ctx), 'cal:sales-share');
    eq('설치/AS 공유', G.calendarKeyOf({ calendar: 'install-as' }, ctx), 'cal:install-as');
    eq('구글 주소가 없는 사람의 개인 일정은 보낼 곳이 없다', G.calendarKeyOf({ calendar: 'personal', salesperson: '없는사람' }, ctx), '');
    eq('캘린더를 안 고르면 팀으로 본다', G.calendarKeyOf({ dept: 'sales' }, ctx), 'cal:team:sales');

    console.log('\n[2] 그룹웨어 일정 → 구글 일정');
    const timed = G.toGoogleEvent({ id: 's1', title: '가맹점 방문', date: '2026-09-24', startTime: '14:00', endTime: '15:30', calendar: 'team', dept: 'sales', type: 'visit', description: '설치 확인' }, ctx);
    eq('제목', timed.summary, '가맹점 방문');
    eq('시작 시각', timed.start.dateTime, '2026-09-24T14:00:00');
    eq('시간대는 서울', timed.start.timeZone, 'Asia/Seoul');
    eq('종료 시각', timed.end.dateTime, '2026-09-24T15:30:00');
    eq('설명', timed.description, '설치 확인');
    eq('그룹웨어 일정 번호를 숨겨 둔다', timed.extendedProperties.private.kobId, 's1');

    const noEnd = G.toGoogleEvent({ id: 's2', title: '상담', date: '2026-09-24', startTime: '09:00', calendar: 'team', dept: 'sales' }, ctx);
    eq('종료를 안 적으면 1시간짜리로', noEnd.end.dateTime, '2026-09-24T10:00:00');

    const allDay = G.toGoogleEvent({ id: 's3', title: '창립기념일', date: '2026-10-01', allDay: true, calendar: 'company' }, ctx);
    eq('종일이면 날짜만', allDay.start.date, '2026-10-01');
    eq('종일의 끝은 다음 날 (구글 규칙)', allDay.end.date, '2026-10-02');
    ok('종일에는 시각이 없다', !allDay.start.dateTime);

    const noTime = G.toGoogleEvent({ id: 's4', title: '휴가', date: '2026-10-05', startTime: '', calendar: 'personal', salesperson: '홍길동' }, ctx);
    eq('시작 시각이 비면 종일로 본다', noTime.start.date, '2026-10-05');

    const withAtt = G.toGoogleEvent({ id: 's5', title: '회의', date: '2026-09-25', startTime: '10:00', calendar: 'team', dept: 'sales', attendees: [{ name: '홍길동', status: 'accepted' }, { name: '김영희', status: 'pending' }, { name: '박철수', status: 'accepted' }] }, ctx);
    eq('참석자는 구글 주소로 바뀐다', (withAtt.attendees || []).length, 2);
    eq('수락 → accepted', withAtt.attendees[0].responseStatus, 'accepted');
    eq('미응답 → needsAction', withAtt.attendees[1].responseStatus, 'needsAction');
    ok('구글 주소가 없는 사람은 초대에서 빠진다', !withAtt.attendees.some(a => !a.email));
    eq('참석자에 이름이 붙는다 (폰에서 주소 대신 이름)', withAtt.attendees[0].displayName, '홍길동');

    // 폰에서 주최자 · 참석자 이름이 보이게 — 설명 맨 아래 (2026-10-01)
    const meet = G.toGoogleEvent({ id: 's6', title: '전체 미팅', date: '2026-10-01', startTime: '14:00', calendar: 'company', salesperson: '서해융', description: '안건 공유',
        attendees: [{ name: '송기진', status: 'pending' }, { name: '정장훈', status: 'accepted', self: true }, { name: '박철수', status: 'declined' }] }, ctx);
    ok('설명 원문은 앞에 그대로', meet.description.startsWith('안건 공유\n\n'));
    ok('주최자 이름이 설명에', meet.description.includes('주최: 서해융'));
    ok('참석자 이름 · 응답 (구글 주소 없는 사람도)', meet.description.includes('참석: 송기진(미응답), 정장훈(참가), 박철수(거부)'));
    eq('참석자가 없으면 설명에 아무것도 안 붙는다', timed.description, '설치 확인');
    eq('담당자만 있는 일정(개인 일정 등)도 안 붙는다', noTime.description, '');
    const fromPhone = G.fromGoogleEvent({ id: 'ev6', summary: '전체 미팅', description: meet.description, start: { dateTime: '2026-10-01T14:00:00+09:00' }, end: { dateTime: '2026-10-01T15:00:00+09:00' } },
        CALS[0], { id: 's6', calendar: 'company', salesperson: '서해융' }, ctx);
    eq('받아 올 때는 붙인 부분을 뗀다 (그룹웨어 설명 그대로)', fromPhone.description, '안건 공유');
    // 킹오더일정 새 일정 숫자 (2026-11-12) — 폰에서 새로 만든 일정에도 등록 시각, 기존 일정의 시간이 바뀌면 변경 시각
    const phoneNew = G.fromGoogleEvent({ id: 'ev9', summary: '폰 일정', start: { dateTime: '2026-10-02T09:00:00+09:00' }, end: { dateTime: '2026-10-02T10:00:00+09:00' } }, CALS[0], null, ctx);
    ok('폰에서 새로 만든 일정에 createdAt', /^\d{4}-\d\d-\d\dT/.test(phoneNew.createdAt || ''));
    const oldEv = G.fromGoogleEvent({ id: 'ev10', created: '2025-03-01T02:00:00.000Z', summary: '예전 일정', start: { date: '2025-03-05' } }, CALS[0], null, ctx);
    ok('구글 캘린더를 처음 연결해도 예전 일정은 구글의 만든 시각(created)으로 — 새 일정으로 쏟아지지 않음', oldEv.createdAt === '2025-03-01T02:00:00.000Z');
    ok('같은 내용으로 다시 받으면 changedAt 없음', !G.fromGoogleEvent({ id: 'ev9', summary: '폰 일정', start: { dateTime: '2026-10-02T09:00:00+09:00' }, end: { dateTime: '2026-10-02T10:00:00+09:00' } }, CALS[0], phoneNew, ctx).changedAt);
    const phoneMoved = G.fromGoogleEvent({ id: 'ev9', summary: '폰 일정', start: { dateTime: '2026-10-02T11:00:00+09:00' }, end: { dateTime: '2026-10-02T12:00:00+09:00' } }, CALS[0], phoneNew, ctx);
    ok('폰에서 시간을 바꾸면 changedAt', /^\d{4}-/.test(phoneMoved.changedAt || '') && phoneMoved.createdAt === phoneNew.createdAt);
    const onlyFoot = G.fromGoogleEvent({ id: 'ev7', summary: 'x', description: G.toGoogleEvent({ id: 's7', title: 'x', date: '2026-10-01', calendar: 'company', salesperson: '서해융', attendees: [{ name: '송기진', status: 'pending' }] }, ctx).description, start: { date: '2026-10-01' } },
        CALS[0], { id: 's7', calendar: 'company', salesperson: '서해융' }, ctx);
    eq('설명이 비어 있던 일정은 다시 빈 설명으로', onlyFoot.description, '');

    // 구글 주소 없는 참석자가 되받을 때 빠지던 문제 (2026-10-01 실제로 '전체 미팅' 4명 → 1명)
    const mtg = { id: 's8', title: '전체 미팅', date: '2026-10-01', startTime: '14:00', calendar: 'company', salesperson: '서해융',
        attendees: [{ name: '박철수', status: 'pending' }, { name: '홍길동', status: 'accepted', self: true }, { name: '김영희', status: 'pending' }] };
    const mtgEv = G.toGoogleEvent(mtg, ctx);
    const mtgBack = G.fromGoogleEvent(Object.assign({ id: 'ev8' }, mtgEv, { start: { dateTime: '2026-10-01T14:00:00+09:00' }, end: { dateTime: '2026-10-01T15:00:00+09:00' },
        attendees: [{ email: 'hong.kob@gmail.com', responseStatus: 'accepted' }, { email: 'kim.kob@gmail.com', responseStatus: 'declined' }] }), CALS[0], mtg, ctx);
    eq('구글 주소 없는 참석자(박철수)는 되받아도 남는다', mtgBack.attendees.map(a => a.name).join(','), '박철수,홍길동,김영희');
    eq('구글에서 누른 응답은 들어온다', mtgBack.attendees[2].status, 'declined');
    const mtgDrop = G.fromGoogleEvent(Object.assign({ id: 'ev8' }, mtgEv, { start: { dateTime: '2026-10-01T14:00:00+09:00' }, attendees: [{ email: 'hong.kob@gmail.com', responseStatus: 'accepted' }] }), CALS[0], mtg, ctx);
    eq('구글 주소 있는 사람을 폰에서 빼면 빠진다 · 없는 사람은 남는다', mtgDrop.attendees.map(a => a.name).join(','), '박철수,홍길동');
    const same = G.fromGoogleEvent(Object.assign({ id: 'ev8' }, mtgEv, { start: { dateTime: '2026-10-01T14:00:00+09:00' }, end: { dateTime: '2026-10-01T15:00:00+09:00' } }), CALS[0], mtg, ctx);
    eq('보낸 그대로 되돌아오면 같은 일정 (다시 저장 안 함)', JSON.stringify(G.toGoogleEvent(same, ctx)), JSON.stringify(mtgEv));

    console.log('\n[3] 구글 일정 → 그룹웨어 일정');
    const teamCal = CALS.find(c => c.key === 'cal:team:sales');
    const fromTimed = G.fromGoogleEvent({
        id: 'ev1', summary: '폰에서 만든 일정', description: '메모',
        start: { dateTime: '2026-09-24T14:00:00+09:00' }, end: { dateTime: '2026-09-24T15:00:00+09:00' },
        creator: { email: 'hong.kob@gmail.com' }
    }, teamCal, null, ctx);
    eq('제목', fromTimed.title, '폰에서 만든 일정');
    eq('날짜', fromTimed.date, '2026-09-24');
    eq('시작 시각', fromTimed.startTime, '14:00');
    eq('종료 시각', fromTimed.endTime, '15:00');
    eq('부서 캘린더에서 왔으면 팀 일정', fromTimed.calendar, 'team');
    eq('부서도 그 캘린더의 부서로', fromTimed.dept, 'sales');
    eq('만든 사람을 구글 주소로 찾아 넣는다', fromTimed.salesperson, '홍길동');
    ok('폰에서 온 일정이라는 표시', fromTimed.fromGoogle === true);

    const utc = G.fromGoogleEvent({ id: 'ev2', summary: '외국 시간대로 온 일정', start: { dateTime: '2026-09-24T05:00:00Z' }, end: { dateTime: '2026-09-24T06:00:00Z' } }, teamCal, null, ctx);
    eq('다른 시간대로 와도 한국 시각으로 바꾼다', utc.startTime, '14:00');
    eq('날짜도 한국 기준', utc.date, '2026-09-24');

    const fromAllDay = G.fromGoogleEvent({ id: 'ev3', summary: '연차', start: { date: '2026-10-05' }, end: { date: '2026-10-06' } }, CALS.find(c => c.kind === 'personal'), null, ctx);
    ok('종일로 들어온다', fromAllDay.allDay === true);
    eq('종일이면 시각은 비운다', fromAllDay.startTime, '');
    eq('개인 캘린더 일정은 개인으로', fromAllDay.calendar, 'personal');
    eq('개인 캘린더 주인이 담당자가 된다', fromAllDay.salesperson, '홍길동');

    console.log('\n[4] 고친 일정 · 참석 응답');
    const before = { id: 's9', title: '옛 제목', date: '2026-09-20', startTime: '09:00', endTime: '10:00', calendar: 'team', dept: 'sales', type: 'visit', progress: 'done', salesperson: '홍길동', attendees: [{ name: '김영희', status: 'pending', self: true }] };
    const after = G.fromGoogleEvent({
        id: 'ev9', summary: '새 제목', start: { dateTime: '2026-09-21T11:00:00+09:00' }, end: { dateTime: '2026-09-21T12:00:00+09:00' },
        attendees: [{ email: 'kim.kob@gmail.com', responseStatus: 'declined' }]
    }, teamCal, before, ctx);
    eq('제목이 바뀐다', after.title, '새 제목');
    eq('날짜가 바뀐다', after.date, '2026-09-21');
    eq('화면에만 있는 값(구분)은 지켜진다', after.type, 'visit');
    eq('진행상황도 지켜진다', after.progress, 'done');
    eq('담당자도 지켜진다', after.salesperson, '홍길동');
    eq('폰에서 누른 불참이 들어온다', after.attendees[0].status, 'declined');
    eq('참석자 이름을 되찾는다', after.attendees[0].name, '김영희');
    ok('참석자에 원래 있던 값도 남는다', after.attendees[0].self === true);

    console.log('\n[5] 되돌이 방지 — 왔다 갔다 해도 같은 내용이어야 합니다');
    const orig = { id: 's10', title: '회의', date: '2026-09-24', startTime: '14:00', endTime: '15:00', calendar: 'team', dept: 'sales', type: 'meeting', description: '메모', attendees: [{ name: '홍길동', status: 'accepted' }] };
    const ev = G.toGoogleEvent(orig, ctx);
    const back = G.fromGoogleEvent(Object.assign({ id: 'ev10' }, ev, { start: { dateTime: '2026-09-24T14:00:00+09:00' }, end: { dateTime: '2026-09-24T15:00:00+09:00' }, attendees: [{ email: 'hong.kob@gmail.com', responseStatus: 'accepted' }] }), teamCal, orig, ctx);
    const again = G.toGoogleEvent(Object.assign({ id: 's10' }, back), ctx);
    eq('두 번 옮겨도 같은 구글 일정이 된다', JSON.stringify(again), JSON.stringify(ev));

    console.log('\n[6] 구글 캘린더 이름 = 그룹웨어 캘린더 이름 (UAT 2026-10-08)');
    {
        const fs = require('fs'), path = require('path');
        const route = fs.readFileSync(path.join(__dirname, '../functions/api/[[route]].js'), 'utf8');
        const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
        const labels = eval('(' + route.match(/const GCAL_LABELS = (\{[^\n]*\});/)[1] + ')');
        ['personal', 'team', 'sales-share', 'install-as', 'company'].forEach(id => {
            const m = html.match(new RegExp(`id: '${id}', name: '([^']+)'`));
            eq(`${id} — 화면 이름 '${m && m[1]}'`, labels[id], m && m[1]);
        });
        ok('옛 이름(킹오더 일정 – · 킹오더 전사일정 …)이 서버에 남아 있지 않다', !/'킹오더 (일정|전사일정|설치·A\/S|영업일정·진행상황)/.test(route));
    }

    console.log('\n[7] 반복 일정 → 구글 반복 규칙 (2026-10-12)');
    {
        const R = (recur, extra) => G.recurrenceOf(Object.assign({ date: '2026-10-12', startTime: '10:00', recur }, extra || {}), !(extra && extra.startTime !== undefined) ? false : false);
        eq('반복 없음', JSON.stringify(G.recurrenceOf({ date: '2026-10-12' }, true)), '[]');
        eq('매일', G.recurrenceOf({ recur: { freq: 'daily', interval: 1, end: 'never' } }, true)[0], 'RRULE:FREQ=DAILY');
        eq('평일', G.recurrenceOf({ recur: { freq: 'weekdays', end: 'never' } }, true)[0], 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
        eq('2주마다 월·수 · 10회', G.recurrenceOf({ recur: { freq: 'weekly', interval: 2, days: [3, 1], end: 'count', count: 10 } }, true)[0], 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10');
        eq('매월 · 날짜까지(종일)', G.recurrenceOf({ recur: { freq: 'monthly', end: 'until', until: '2026-12-31' } }, true)[0], 'RRULE:FREQ=MONTHLY;UNTIL=20261231');
        eq('매년', G.recurrenceOf({ recur: { freq: 'yearly', end: 'never' } }, true)[0], 'RRULE:FREQ=YEARLY');
        const ex = G.recurrenceOf({ startTime: '10:00', recur: { freq: 'daily', end: 'never', exdates: ['2026-10-14'] } }, false);
        eq('시간 일정의 지운 회차', ex[1], 'EXDATE;TZID=Asia/Seoul:20261014T100000');
        const ev = G.toGoogleEvent({ id: 'sR', title: '주간회의', date: '2026-10-12', startTime: '10:00', endTime: '11:00', calendar: 'team', dept: 'sales', recur: { freq: 'weekly', days: [1], end: 'never' } }, ctx);
        ok('구글 일정에 recurrence 가 붙는다', Array.isArray(ev.recurrence) && ev.recurrence[0] === 'RRULE:FREQ=WEEKLY;BYDAY=MO');
        void R;
    }

    console.log('\n[8] 개발환경 구글 캘린더 이름에 [DEV] (2026-10-12)');
    {
        const fs = require('fs'), path = require('path');
        const route = fs.readFileSync(path.join(__dirname, '../functions/api/[[route]].js'), 'utf8');
        const pick = name => route.slice(route.indexOf('function ' + name), route.indexOf('\n}\n', route.indexOf('function ' + name)) + 2);
        const str = v => (v == null ? '' : String(v)).trim();
        const GCAL_LABELS = eval('(' + route.match(/const GCAL_LABELS = (\{[^\n]*\});/)[1] + ')');
        const GCAL_HIDDEN_DEPTS = [];
        const googleAddrOf = u => u.googleEmail || u.email;
        const gcalNamePrefix = eval('(' + route.match(/function gcalNamePrefix[^\n]*\}/)[0] + ')');   // 한 줄 함수
        const calendarPlan = eval('(' + pick('calendarPlan') + ')');
        const users = [{ name: '홍길동', email: 'hong@kingorder.co.kr', dept: 'sales' }];
        const depts = [{ id: 'sales', name: '영업본부' }];
        const dev = calendarPlan(users, depts, { KOB_ENV: 'dev' }).wanted.map(w => w.label);
        const prod = calendarPlan(users, depts, { KOB_ENV: 'prod' }).wanted.map(w => w.label);
        const none = calendarPlan(users, depts, {}).wanted.map(w => w.label);
        ok('dev — 모든 캘린더 앞에 [DEV]', dev.length === 5 && dev.every(l => l.startsWith('[DEV]')));
        eq('dev — 전사일정', dev[0], '[DEV]전사일정');
        eq('dev — 팀별', dev[3], '[DEV]팀별 – 영업본부');
        ok('prod — 접두어 없음 (화면 이름 그대로)', prod[0] === '전사일정' && prod.every(l => !l.startsWith('[DEV]')));
        ok('KOB_ENV 가 비면 dev 로 봄 (/api/health 와 같게)', none.every(l => l.startsWith('[DEV]')));
        ok('상태 · 준비 두 곳 모두 env 를 넘긴다', (route.match(/calendarPlan\(who\.users,[^\n]*, env\);/g) || []).length === 2);
    }

    console.log('\n[9] 동기화 속도 측정 기록 (v1.1.68)');
    {
        const rows = {};
        let boom = false;
        const st = {
            syncState: async k => { if (boom) throw new Error('db down'); return rows[k] || null; },
            saveSyncState: async r => { if (boom) throw new Error('db down'); rows[r.google_calendar_id] = Object.assign({}, rows[r.google_calendar_id], r); }
        };
        const cals = [['cal:a', 120], ['cal:b', 900], ['cal:c', 40], ['cal:d', 700], ['cal:e', 10], ['cal:f', 500]];
        await G.recordTiming(st, { total: 3000, build: 100, push: 200, pull: 2700, cals: 6 }, cals, 'browser');
        const first = JSON.parse(rows['__timing_max'].sync_token);
        eq('처음 1회는 남긴다 — 합계', first.total, 3000);
        eq('부른 곳', first.src, 'browser');
        eq('느린 캘린더는 5개만, 가장 느린 것부터', first.slow.map(x => x.k).join(','), 'cal:b,cal:d,cal:f,cal:a,cal:c');
        eq('캘린더 이름(key) · 시간(ms · db) 외 일정 내용은 없다', Object.keys(first.slow[0]).sort().join(','), 'db,k,ms');
        await G.recordTiming(st, { total: 1000, build: 1, push: 1, pull: 998, cals: 6 }, cals, 'cron');
        eq('더 빠른 회차는 덮어쓰지 않는다', JSON.parse(rows['__timing_max'].sync_token).total, 3000);
        await G.recordTiming(st, { total: 9000, build: 1, push: 1, pull: 8998, cals: 6 }, cals, 'cron');
        const worse = JSON.parse(rows['__timing_max'].sync_token);
        eq('더 느린 회차는 덮어쓴다', worse.total, 9000);
        eq('덮어쓴 부른 곳', worse.src, 'cron');
        rows['__timing_max'].last_sync_at = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
        await G.recordTiming(st, { total: 500, build: 1, push: 1, pull: 498, cals: 6 }, cals, 'admin');
        eq('24시간이 지나면 더 빨라도 새로 남긴다', JSON.parse(rows['__timing_max'].sync_token).total, 500);
        boom = true;
        let threw = false;
        try { await G.recordTiming(st, { total: 1, build: 0, push: 0, pull: 1, cals: 0 }, [], ''); } catch (e) { threw = true; }
        ok('기록이 실패해도 동기화를 막지 않는다(던지지 않음)', !threw);
        boom = false;
        rows['__timing_max'].sync_token = 'not-json';
        rows['__timing_max'].last_sync_at = new Date().toISOString();
        await G.recordTiming(st, { total: 77, build: 0, push: 0, pull: 77, cals: 0 }, [], 'browser');
        eq('저장값이 깨졌으면 새 값으로 바꾼다', JSON.parse(rows['__timing_max'].sync_token).total, 77);
    }

    console.log('\n[10] 받기 — 캘린더별 걸린 시간을 모은다 (v1.1.68)');
    {
        const calsPull = [{ key: 'cal:x', google_calendar_id: 'gx' }, { key: 'cal:y', google_calendar_id: 'gy' }, { key: 'cal:none' }];
        const saved = [];
        const st = {
            calendars: async () => calsPull,
            syncState: async () => ({ sync_token: 't' }),
            saveSyncState: async r => { saved.push(r.google_calendar_id); }
        };
        const origFetch = globalThis.fetch;
        const body = { access_token: 'a', expires_in: 3600, items: [], nextSyncToken: 'n' };
        globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
        try {
            const out = await G.syncPull({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, Object.assign(st, { account: async () => ({ refresh_token: 'r' }) }), ctx);
            eq('준비된 캘린더만(2개) 시간을 잰다', out.calMs.length, 2);
            eq('캘린더 이름과 숫자(ms) 쌍', out.calMs.map(x => x[0]).join(','), 'cal:x,cal:y');
            ok('걸린 시간은 0 이상의 숫자', out.calMs.every(x => typeof x[1] === 'number' && x[1] >= 0));
            eq('오류 없음', out.errors.length, 0);
        } finally { globalThis.fetch = origFetch; }
    }

    console.log('\n[11] 받기 — 구글 조회는 동시에, 처리는 순서대로 (v1.1.69)');
    {
        const N = 14;
        const calsPull = Array.from({ length: N }, (_, i) => ({ key: 'cal:' + i, google_calendar_id: 'g' + i }));
        const savedOrder = [];
        const tokens = { g3: 'old-token', g9: null };               // g3 = 표식이 낡음(410), g9 = 구글 오류(500)
        const st = {
            calendars: async () => calsPull,
            syncState: async k => ({ sync_token: tokens[k] === undefined ? null : tokens[k] }),   // 표식 없음 = 처음 받기라 저장됨
            saveSyncState: async r => { savedOrder.push(r.google_calendar_id + (r.last_error ? '!' : '')); },
            account: async () => ({ refresh_token: 'r' })
        };
        let active = 0, maxActive = 0, tokenCalls = 0; const asked = [];
        const origFetch = globalThis.fetch;
        globalThis.fetch = async (url, init) => {
            url = String(url);
            const json = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (url.includes('/events')) {
                const id = decodeURIComponent(url.split('/calendars/')[1].split('/events')[0]);
                const hasToken = /syncToken=/.test(url);
                active++; maxActive = Math.max(maxActive, active); asked.push(id + (hasToken ? '+' : '-'));
                await new Promise(r => setTimeout(r, 30));
                active--;
                if (id === 'g9') return json(500, { error: { message: 'boom' } });
                if (id === 'g3' && hasToken) return json(410, { error: { message: 'gone' } });
                return json(200, { items: [], nextSyncToken: 'new-' + id });
            }
            tokenCalls++;
            return json(200, { access_token: 'a', expires_in: 3600 });
        };
        G.forgetToken();                                            // 앞 시험에서 받아 둔 출입증을 비웁니다
        try {
            const t0 = Date.now();
            const out = await G.syncPull({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, st, ctx);
            const took = Date.now() - t0;
            ok('동시에 6개를 넘지 않는다 (최대 ' + maxActive + ')', maxActive <= 6);
            ok('실제로 동시에 나간다 (최대 ' + maxActive + ' ≥ 2)', maxActive >= 2);
            ok('순서대로 했다면 14×30ms=420ms 이상 — 훨씬 짧아야 한다 (' + took + 'ms)', took < 300);
            eq('출입증은 정확히 한 번만 받는다', tokenCalls, 1);
            eq('모든 캘린더를 물었다', new Set(asked.map(x => x.slice(0, -1))).size, N);
            ok('표식이 낡은(410) 캘린더는 표식 없이 다시 받는다', asked.includes('g3+') && asked.includes('g3-'));
            eq('오류는 그 캘린더 한 곳만', out.errors.map(e => e.calendar).join(','), 'cal:9');
            eq('캘린더별 시간 14개', out.calMs.length, N);
            eq('처리(저장)는 캘린더 순서대로', savedOrder.map(x => x.replace('!', '')).join(','), calsPull.map(c => c.google_calendar_id).join(','));
            ok('오류 캘린더는 오류로 기록, 나머지는 정상 기록', savedOrder.includes('g9!') && !savedOrder.includes('g0!'));
            ok('조회에 걸린 전체 시간(fetchMs)을 남긴다', typeof out.fetchMs === 'number' && out.fetchMs > 0);
        } finally { globalThis.fetch = origFetch; }
    }

    console.log('\n[12] 받기 — 바뀐 것 없는 캘린더는 상태 저장을 건너뛴다 (v1.1.70)');
    {
        // 캘린더별 처음 상태(st)와 구글이 돌려줄 일정(items)을 정해 두고, 저장된 곳을 센다
        const CASES = {
            same:   { st: { sync_token: 't1' },                                 items: [] },                    // 건너뜀
            changed:{ st: { sync_token: 't1' },                                 items: [{ id: 'e1', status: 'cancelled' }] },   // 저장
            first:  { st: null,                                                 items: [] },                    // 처음 — 저장
            notoken:{ st: { sync_token: null },                                 items: [] },                    // 표식 없음 — 저장
            hadErr: { st: { sync_token: 't1', last_error: '이전 오류' },        items: [] },                    // 오류 지우기 — 저장
            stale:  { st: { sync_token: 'old' },                                items: [], gone: true }         // 410 — 저장
        };
        const keys = Object.keys(CASES);
        const calsPull = keys.map(k => ({ key: 'cal:' + k, google_calendar_id: 'g-' + k }));
        const saved = {};
        const st = {
            calendars: async () => calsPull,
            syncState: async id => CASES[id.slice(2)].st,
            saveSyncState: async r => { saved[r.google_calendar_id.slice(2)] = r; },
            linkByEvent: async () => null,
            account: async () => ({ refresh_token: 'r' })
        };
        const origFetch = globalThis.fetch;
        globalThis.fetch = async url => {
            url = String(url);
            const j = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (!url.includes('/events')) return j(200, { access_token: 'a', expires_in: 3600 });
            const k = decodeURIComponent(url.split('/calendars/')[1].split('/events')[0]).slice(2);
            if (CASES[k].gone && /syncToken=/.test(url)) return j(410, { error: { message: 'gone' } });
            return j(200, { items: CASES[k].items, nextSyncToken: 'new-' + k });
        };
        G.forgetToken();
        try {
            const out = await G.syncPull({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, st, ctx);
            eq('오류 없음', out.errors.length, 0);
            ok('바뀐 것 없음(same)은 저장하지 않는다', !('same' in saved));
            ok('바뀐 일정이 있으면(changed) 저장한다', 'changed' in saved);
            eq('저장하는 표식은 새 표식', saved.changed && saved.changed.sync_token, 'new-changed');
            ok('처음 받는 캘린더(first)는 저장한다', 'first' in saved);
            ok('표식이 없던 캘린더(notoken)는 저장한다', 'notoken' in saved);
            ok('지난 오류가 남은 캘린더(hadErr)는 저장해 오류를 지운다', 'hadErr' in saved && saved.hadErr.last_error === null);
            ok('표식이 낡아 다시 받은 캘린더(stale, 410)는 빈 결과여도 새 표식을 저장한다', 'stale' in saved && saved.stale.sync_token === 'new-stale');
            eq('건너뛴 수', out.stateSkipped, 1);
            eq('저장한 수', Object.keys(saved).length, keys.length - 1);
        } finally { globalThis.fetch = origFetch; }
    }

    console.log('\n[13] 받기 — 구글이 답하지 않는 캘린더는 시간 제한으로 끊고 한 번 다시 묻는다 (v1.1.81)');
    {
        // hang: 늘 답 없음 → 두 번 끊기고 오류로 남음 / once: 첫 번째만 답 없음 → 다시 물어 정상 / 나머지 바로 답
        const calsPull = ['ok1', 'hang', 'once', 'ok2'].map(k => ({ key: 'cal:' + k, google_calendar_id: 'g-' + k }));
        const calls = {}; const saved = {};
        const st = {
            calendars: async () => calsPull,
            syncState: async () => ({ sync_token: 't1' }),
            saveSyncState: async r => { saved[r.google_calendar_id.slice(2)] = r; },
            linkByEvent: async () => null,
            account: async () => ({ refresh_token: 'r' })
        };
        const origFetch = globalThis.fetch;
        globalThis.fetch = (url, init) => {
            url = String(url);
            const j = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (!url.includes('/events')) return Promise.resolve(j(200, { access_token: 'a', expires_in: 3600 }));
            const k = decodeURIComponent(url.split('/calendars/')[1].split('/events')[0]).slice(2);
            calls[k] = (calls[k] || 0) + 1;
            const hang = k === 'hang' || (k === 'once' && calls[k] === 1);
            if (!hang) return Promise.resolve(j(200, { items: [], nextSyncToken: 't1' }));
            return new Promise((_, rej) => { const sg = init && init.signal; if (sg) sg.addEventListener('abort', () => rej(new Error('aborted'))); });   // 끊기 전까지 답 없음
        };
        G.forgetToken(); G.setPullTimeoutForTest(150);
        const t0 = Date.now();
        try {
            const out = await G.syncPull({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, st, ctx);
            const took = Date.now() - t0;
            eq('기본 시간 제한 2.5초 (v1.1.84, 예전 5초)', G.PULL_TIMEOUT_MS, 2500);
            ok('답 없는 캘린더 때문에 끝없이 기다리지 않는다 (제한 0.15초 × 2번 안쪽)', took < 1500);
            eq('답 없는 캘린더는 두 번 묻고 멈춤', calls.hang, 2);
            eq('한 번만 늦은 캘린더는 다시 물어 받음', calls.once, 2);
            eq('오류는 답 없는 캘린더 1개만', out.errors.length, 1);
            ok('오류 내용에 응답 없음', out.errors[0] && out.errors[0].calendar === 'cal:hang' && /응답 없음/.test(out.errors[0].error));
            ok('답 없는 캘린더는 표식을 바꾸지 않고 오류만 남김(다음에 다시 받음)', saved.hang && saved.hang.sync_token === undefined && /응답 없음/.test(saved.hang.last_error));
            ok('나머지 캘린더는 정상(바뀐 것 없어 저장 건너뜀)', !('ok1' in saved) && !('ok2' in saved) && !('once' in saved));
        } finally { globalThis.fetch = origFetch; G.setPullTimeoutForTest(0); }
    }

    console.log('\n[15] 받기 더 빠르게 — 표식 한 번에 읽기 · 시작 캘린더 바꾸기 · 하루 평균 (v1.1.84)');
    {
        const cals = Array.from({ length: 47 }, (_, i) => ({ key: 'cal:' + i, google_calendar_id: 'g' + i }));
        let bulk = 0, single = 0, failBulk = false; const asked = [], saved = [];
        const st = {
            calendars: async () => cals,
            syncStates: async () => { bulk++; if (failBulk) throw new Error('읽기 실패'); return cals.slice(0, 46).map(c => ({ google_calendar_id: c.google_calendar_id, sync_token: 'tok-' + c.google_calendar_id })); },
            syncState: async id => { single++; return { sync_token: 'tok-' + id }; },
            saveSyncState: async r => { saved.push(r.google_calendar_id); },
            linkByEvent: async () => null, account: async () => ({ refresh_token: 'r' })
        };
        const origFetch = globalThis.fetch;
        globalThis.fetch = async url => {
            url = String(url);
            const j = (status, body) => ({ ok: true, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (!url.includes('/events')) return j(200, { access_token: 'a', expires_in: 3600 });
            const k = decodeURIComponent(url.split('/calendars/')[1].split('/events')[0]);
            asked.push([k, (url.match(/syncToken=([^&]*)/) || [])[1] || '']);
            return j(200, { items: [], nextSyncToken: 'n' });
        };
        const env2 = { GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' };
        const origRandom = Math.random;
        try {
            G.forgetToken(); Math.random = () => 0.5;
            const out = await G.syncPull(env2, st, ctx);
            eq('표식은 한 번에 읽는다', bulk, 1); eq('캘린더마다 따로 읽지 않는다', single, 0);
            eq('47곳을 모두 한 번씩 묻는다', new Set(asked.map(x => x[0])).size + '/' + asked.length, '47/47');
            ok('각자 자기 표식으로 묻는다 · 표식 없는 곳은 처음부터', asked.every(([k, t]) => k === 'g46' ? t === '' : t === 'tok-' + k));
            eq('시작하는 캘린더가 바뀐다 (가운데부터)', asked[0][0], 'g23');
            eq('오류 없음', out.errors.length, 0); eq('표식 없던 곳만 저장', saved.join(','), 'g46');
            failBulk = true; asked.length = 0; G.forgetToken();
            const out2 = await G.syncPull(env2, st, ctx);
            eq('한 번에 읽기가 실패하면 예전처럼 하나씩', single, 47); eq('그래도 오류 없이 모두 받음', out2.errors.length + '/' + asked.length, '0/47');
        } finally { globalThis.fetch = origFetch; Math.random = origRandom; G.forgetToken(); }

        const box = {};
        const ds = { syncState: async k => box[k] || null, saveSyncState: async r => { box[r.google_calendar_id] = r; } };
        const t = Date.parse('2026-12-11T14:50:00Z');                      // 한국 12/11 23:50
        await G.recordDay(ds, 4000, t); await G.recordDay(ds, 12000, t + 60000); await G.recordDay(ds, 3000, t + 20 * 60000);   // 세 번째는 12/12
        const d = G.dayStats(box.__timing_day.sync_token);
        eq('한국 날짜로 나눈다 · 오늘', JSON.stringify(d.today), JSON.stringify({ day: '2026-12-12', n: 1, avg: 3000, over10: 0 }));
        eq('전날 평균 · 10초 넘은 횟수', JSON.stringify(d.prev), JSON.stringify({ day: '2026-12-11', n: 2, avg: 8000, over10: 1 }));
        eq('기록이 깨졌으면 없음', G.dayStats('x'), null);
        let threw = false; try { await G.recordDay({ syncState: async () => { throw new Error('x'); } }, 1); } catch (e) { threw = true; }
        ok('기록 실패는 동기화를 막지 않는다', !threw);
    }

    console.log('\n[화면 맞추기 간격] 예약 실행이 1분마다 맞추므로 화면은 120초 안이면 건너뜀 (v1.1.83, 예전 55초)');
    {
        const now = Date.parse('2026-12-09T10:00:00Z');
        const at = sec => ({ last_sync_at: new Date(now - sec * 1000).toISOString() });
        eq('간격 120초', G.BROWSER_SYNC_GAP_MS, 120000);
        eq('10초 전에 맞췄으면 건너뜀', G.recentlySynced(at(10), G.BROWSER_SYNC_GAP_MS, now), true);
        eq('30초 전(예전 20초 간격이면 다시 돌던 경우)도 건너뜀', G.recentlySynced(at(30), G.BROWSER_SYNC_GAP_MS, now), true);
        eq('59초 전(예약 실행 직전 — 55초일 때 다시 돌던 경우)도 건너뜀', G.recentlySynced(at(59), G.BROWSER_SYNC_GAP_MS, now), true);
        eq('119초 전도 건너뜀', G.recentlySynced(at(119), G.BROWSER_SYNC_GAP_MS, now), true);
        eq('121초 전이면(예약 실행이 빠짐) 화면이 맞춤', G.recentlySynced(at(121), G.BROWSER_SYNC_GAP_MS, now), false);
        eq('기록이 없으면 맞춤', G.recentlySynced(null, G.BROWSER_SYNC_GAP_MS, now), false);
        eq('관리자 [지금 맞추기](간격 0)는 늘 맞춤', G.recentlySynced(at(1), 0, now), false);
        eq('시각이 깨졌으면 맞춤', G.recentlySynced({ last_sync_at: 'x' }, G.BROWSER_SYNC_GAP_MS, now), false);
        const route = require('fs').readFileSync(require('path').join(__dirname, '../functions/api/[[route]].js'), 'utf8');
        ok('화면 요청(/api/calendar/sync)이 이 간격을 씀 · force 는 0', /minGapMs: input\.force \? 0 : gcal\.BROWSER_SYNC_GAP_MS/.test(route));
    }


    console.log('\n[14] 맞추기 한 번 시간 상한 (v1.1.83) — 12/10 00:28 159.9초');
    eq('새로 시작하지 않는 시각 20초', G.SYNC_SOFT_MS, 20000);
    eq('모두 끊는 상한 30초', G.SYNC_HARD_MS, 30000);
    eq('Supabase 읽기 제한 8초', G.DB_TIMEOUT_MS, 8000);
    {
        // 받기: 캘린더마다 구글이 60ms — 120ms 가 지나면 남은 캘린더는 묻지 않고 넘김, 넘긴 곳은 오류도 저장도 없음
        const calsPull = Array.from({ length: 30 }, (_, i) => ({ key: 'cal:' + i, google_calendar_id: 'g' + i }));
        const saved = [];
        const st = { calendars: async () => calsPull, syncState: async () => ({ sync_token: 't1' }), saveSyncState: async r => { saved.push(r.google_calendar_id); },
            linkByEvent: async () => null, account: async () => ({ refresh_token: 'r' }), deadline: Date.now() + 120 };
        const asked = new Set();
        const origFetch = globalThis.fetch;
        globalThis.fetch = async url => {
            url = String(url);
            const j = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (!url.includes('/events')) return j(200, { access_token: 'a', expires_in: 3600 });
            asked.add(url.split('/calendars/')[1].split('/events')[0]);
            await new Promise(r => setTimeout(r, 60));
            return j(200, { items: [{ id: 'x', status: 'cancelled' }], nextSyncToken: 't2' });
        };
        G.forgetToken();
        try {
            const t0 = Date.now();
            const out = await G.syncPull({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, st, ctx);
            const took = Date.now() - t0;
            ok('시간이 다 되면 멈춘다 (' + took + 'ms, 30개 다 물으면 300ms 이상)', took < 260);
            ok('일부만 물었다 (' + asked.size + '/30)', asked.size > 0 && asked.size < 30);
            eq('넘긴 수 + 처리한 수 = 30', out.deferred + out.calMs.length, 30);
            eq('넘긴 캘린더는 오류가 아니다', out.errors.length, 0);
            ok('넘긴 캘린더는 표식을 저장하지 않는다(다음에 다시 받음)', saved.length === out.calMs.length && saved.length < 30);
            ok('시간이 지나도 이미 받아 온 캘린더는 처리한다 (' + out.calMs.length + '곳)', out.calMs.length >= 6);
            ok('캘린더별 시간에 상태 읽기 시간(db)을 함께 남긴다', out.calMs.every(x => x.length === 3 && typeof x[2] === 'number'));
        } finally { globalThis.fetch = origFetch; }
    }
    {
        // 보내기: 일정마다 구글 60ms — 시간이 다 되면 멈추고, 표식은 못 보낸 첫 일정 1ms 전까지만
        const rows = Array.from({ length: 10 }, (_, i) => ({ id: 'p' + i, updated_at: new Date(Date.UTC(2026, 11, 10, 0, 0, i)).toISOString(), data: { title: 't' + i, date: '2026-12-10', calendar: 'company' } }));
        let mark = null; const links = {};
        const st = {
            syncState: async () => ({ sync_token: '2026-12-09T00:00:00Z' }),
            saveSyncState: async r => { mark = r; },
            call: async (m, path) => path.startsWith('schedules?select=id,data') ? rows : [],
            link: async id => links[id] || null,
            saveLink: async r => { links[r.kob_id] = r; },
            account: async () => ({ refresh_token: 'r' }),
            deadline: Date.now() + 100
        };
        const origFetch = globalThis.fetch;
        globalThis.fetch = async url => {
            url = String(url);
            const j = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
            if (!url.includes('/events')) return j(200, { access_token: 'a', expires_in: 3600 });
            await new Promise(r => setTimeout(r, 60));
            return j(200, { id: 'ev' + Math.random(), updated: 'u' });
        };
        G.forgetToken();
        try {
            const out = await G.syncPush({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }, st, ctx);
            const sent = out.created + out.sent;
            ok('일부만 보내고 멈춘다 (' + sent + '/10)', sent > 0 && sent < 10);
            eq('넘긴 수', out.deferred, 10 - sent);
            eq('표식은 못 보낸 첫 일정 1ms 전', mark && mark.sync_token, new Date(Date.parse(rows[sent].updated_at) - 1).toISOString());
            ok('화면 간격용 시각(last_sync_at)은 시작 시각', mark && mark.last_sync_at !== mark.sync_token);
        } finally { globalThis.fetch = origFetch; }
    }
    {
        // 보내기: 300개를 꽉 채워 받으면 표식은 마지막 일정까지만(예전엔 시작 시각으로 넘겨 301번째부터 빠졌음)
        const rows = Array.from({ length: 300 }, (_, i) => ({ id: 'q' + i, updated_at: new Date(Date.UTC(2026, 11, 10, 0, 0, 0, i)).toISOString(), data: { title: 'x', date: '2026-12-10', calendar: 'company', offState: 'deleted' } }));
        let mark = null;
        const st = { syncState: async () => null, saveSyncState: async r => { mark = r; }, call: async (m, path) => path.startsWith('schedules?select=id,data') ? rows : [], link: async () => null, account: async () => ({ refresh_token: 'r' }) };
        const out = await G.syncPush({}, st, ctx);
        eq('300개 모두 처리', out.skipped, 300);
        eq('표식은 마지막 일정 시각', mark && mark.sync_token, rows[299].updated_at);
    }
    {
        // 전체: Supabase 상태 읽기가 답하지 않아도(12/10 의심 원인) 상한에서 끊고 정상 반환, 기록은 남긴다
        G.setSyncTimesForTest(150, 300); G.setPullTimeoutForTest(100);
        const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' };
        const writes = [];
        const origFetch = globalThis.fetch;
        globalThis.fetch = (url, init) => {
            url = String(url); init = init || {};
            const j = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => body === null ? '' : JSON.stringify(body) });
            if (url.startsWith('https://db.test/rest/v1/')) {
                const path = url.slice('https://db.test/rest/v1/'.length);
                if (init.method !== 'GET') { writes.push(path.split('?')[0] + ':' + (init.body || '')); return j(201, null); }
                if (path.startsWith('gcal_account')) return j(200, [{ id: 'main', refresh_token: 'r' }]);
                if (path.startsWith('app_store')) return j(200, [{ value: USERS }]);
                if (path.startsWith('gcal_calendars')) return j(200, CALS);
                if (path.startsWith('schedules')) return j(200, []);
                if (path.startsWith('gcal_links')) return j(200, []);
                if (path.includes('google_calendar_id=eq.__')) return j(200, []);
                if (path.startsWith('gcal_state')) return new Promise((_, rej) => { if (init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted'))); });   // 답 없음
                return j(200, []);
            }
            if (url.includes('oauth2') || url.includes('/token')) return j(200, { access_token: 'a', expires_in: 3600 });
            return j(200, { items: [], nextSyncToken: 't' });
        };
        G.forgetToken();
        try {
            const t0 = Date.now();
            const r = await G.syncBoth(env, { source: 'cron' });
            const took = Date.now() - t0;
            ok('상한(0.3초)에서 끝난다 (' + took + 'ms)', took < 800);
            eq('오류로 던지지 않고 정상 반환', r.ok, true);
            ok('상한에 닿았다고 알려 준다', r.ms.capped === 1 || r.ms.deferred > 0);
            ok('속도 기록(__timing_max)은 남긴다', writes.some(w => w.startsWith('gcal_state:') && w.includes('__timing_max')));
            ok('답 없는 캘린더를 오류로 저장하지 않는다', !writes.some(w => w.includes('last_error') && w.includes('g-company') && w.includes('응답')));
        } finally { globalThis.fetch = origFetch; G.setSyncTimesForTest(0, 0); G.setPullTimeoutForTest(0); }
    }

    console.log(`\n=========== 통과 ${pass} · 실패 ${fail} ===========`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
