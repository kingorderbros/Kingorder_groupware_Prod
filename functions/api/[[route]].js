/**
 * 법인차량 API — Cloudflare Pages Functions (개발환경 · 2026-09-16)
 *
 * 시연본의 server.js(Node · data/*.json 파일 저장)를 그대로 옮겼습니다. 저장은 Supabase 표 두 개에 합니다.
 *   vehicle_logs(id text pk, data jsonb)          운행일지
 *   vehicle_reservations(id text pk, data jsonb)  차량 예약
 * 차량 · 운전자 목록은 화면이 저장소(app_store)에 둔 값(gwVehicles.v1 · gwUsers.v1)을 읽습니다 — 서버에 따로 박아 두지 않습니다.
 *
 * 환경변수 (Cloudflare Pages › Settings › Environment variables · 로컬은 .dev.vars)
 *   SUPABASE_URL                Supabase 프로젝트 URL
 *   SUPABASE_SERVICE_ROLE_KEY   service_role 키 — **서버에서만** 씁니다. 브라우저 설정(app-config.js)에 넣지 않습니다.
 *
 * 엔드포인트 (server.js 와 같음)
 *   GET  /api/health
 *   GET  /api/speed           — 사용 중 속도 요약(최근 1시간, 숫자만) · 운영 점검용
 *   GET  /api/vehicles                     GET /api/drivers[?reservedOnly=1]
 *   GET  /api/reservations[?driver=이름]   POST /api/reservations   POST /api/reservations/action
 *   GET  /api/vehicle-logs[?status=&driver=]  POST /api/vehicle-logs   POST /api/vehicle-logs/complete
 *
 * 로그인 계정 관리 (2026-09-16 · Supabase Auth 관리자 API — service_role 이 필요해 서버에서만)
 *   GET    /api/auth/status      아직 로그인 계정이 하나도 없는지 (처음 설정 안내용)
 *   POST   /api/auth/bootstrap   { email }             계정이 하나도 없을 때만 — 첫 관리자 계정 + 임시 비밀번호
 *   POST   /api/auth/users       { email, name }       계정 만들기 · 이미 있으면 임시 비밀번호로 초기화 → { password }
 *   PATCH  /api/auth/users       { email, newEmail, name }  로그인 이메일 · 이름 변경
 *   DELETE /api/auth/users       { email }             계정 삭제
 *   bootstrap · status 를 뺀 나머지는 **관리자 그룹 로그인 토큰**(Authorization: Bearer) 이 있어야 합니다.
 *   임시 비밀번호로 만든 계정은 user_metadata.must_change_password = true 라 첫 로그인 때 바꾸게 됩니다.
 *
 * 구글 캘린더 연동 (2026-09-23 · 자세한 것은 _gcal.js)
 *   GET  /api/calendar/callback    구글이 허용을 마치고 되돌아오는 곳 (로그인 토큰 없음 — state 로 확인)
 *   GET  /api/calendar/status      연결 상태 · 캘린더 준비 정도 · 구글 주소가 없는 직원
 *   POST /api/calendar/connect     허용 화면 주소 만들기 → 화면이 새 창으로 엽니다
 *   POST /api/calendar/disconnect  연결 끊기 (구글의 캘린더·일정은 그대로 둡니다)
 *   POST /api/calendar/setup       캘린더 만들기 · 직원에게 공유 — { limit } 만큼씩 나눠서
 *   callback 을 뺀 나머지는 관리자만 (requireAdmin).
 *   환경변수 GOOGLE_CLIENT_ID · GOOGLE_CLIENT_SECRET 이 더 필요합니다.
 *
 * 파트너센터 (2026-09-28 · 자료 보호 2단계 — 판단은 _partner.js)
 *   POST /api/partner/login   { loginId, pw }                → { token, session }   (예전 평문 · 1만 회 비밀번호는 이때 10만 회로 바꿈)
 *   GET  /api/partner/boot    그 파트너사 몫의 자료만         (Authorization: Bearer 토큰)
 *   POST /api/partner/save    { key, upserts, removes }       그 파트너사 것만 반영 → 반영된 목록
 *   2026-10-05 보안 · 회원가입 (판단은 _signup.js)
 *   POST /api/partner/password        { current, next }       본인 비밀번호 바꾸기 (임시 비밀번호여도 됨)
 *   GET  /api/partner/signup/config   봇 확인 사이트 키 (환경변수 TURNSTILE_SITE_KEY · 비밀 키 TURNSTILE_SECRET_KEY)
 *   GET  /api/partner/signup/parents?kind=hq|partner&q=   가입 화면의 상위업체 찾기 (상호만)
 *   POST /api/partner/signup          가입 신청 → 승인대기
 *   POST /api/partner/signup-decide   { id, decision, reason }  상위업체(본사 · 파트너사) 승인 — 켜져 있을 때만
 *   POST /api/partner-admin/temp-password · unlock · signup-decide   관리자 또는 파트너센터 권한(gwPartnerAdminPerm.v1 의 ids · signups)을 받은 직원만
 *   POST /api/auth/lookup     { id }                          로그인 창 아이디 → 이메일 (1단계)
 *   GET  /api/auth/logins     모든 직원의 마지막 로그인 시각 (관리자만 · 2026-09-29)
 *
 * 첨부파일 (2026-09-29 · 3단계 — 판단은 _files.js)
 *   POST /api/files/session             로그인 토큰 → 파일용 쿠키 (직원 · 파트너 모두)
 *   POST /api/files/upload?name=&type=  본문 = 파일 → { file: { path, name, type, size } }
 *   GET  /api/files/get?p=경로&n=이름[&dl=1]
 *
 * 대한민국 공휴일 (2026-09-29)
 *   GET /api/holidays[?refresh=1]  { updatedAt, days: { 'YYYY-MM-DD': '이름' } } — 하루 한 번 구글 공휴일 캘린더에서 새로
 *
 * 폰 · PC 푸시 알림 (2026-09-29 · 9단계 — 판단 · 암호는 _push.js)
 *   GET /api/push/key · GET /api/push/status · POST /api/push/subscribe · unsubscribe · prefs · send
 *
 * 인바운드 수집 (2026-10-08 · 소스별 가져오기는 _inbound.js)
 *   POST /api/inbound/form[?dry=1]  홈페이지 문의 폼이 보냅니다 — 로그인 없음 · 허용 사이트(Origin)만. dry=1 이면 저장하지 않고 정리 결과만
 *   GET  /api/inbound/status        설정 · 비밀 값을 넣었는지 · 자동 수집 결과     (관리자)
 *   POST /api/inbound/preview       { source, settings? } 소스에서 가져와 미리보기 — 저장하지 않습니다 (관리자)
 *   POST /api/inbound/secret        { name, value } 비밀 값 저장 · value '' 이면 지움 (관리자)
 */

import * as gcal from './_gcal.js';
import * as pc from './_partner.js';
import * as su from './_signup.js';
import * as fs from './_files.js';
import * as push from './_push.js';
import * as hol from './_holidays.js';
import * as inb from './_inbound.js';
import { notifyInboundAdded } from './_inbound_notify.js';

const ACTIVE_RESERVE_STATUSES = ['신청완료', '승인대기중', '승인완료', '반납요청'];
const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v) || 0);
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const bad = (msg) => json(400, { ok: false, error: msg });

// ---------- Supabase REST (PostgREST) — 의존성 없이 fetch 로 ----------
function db(env) {
    const base = str(env.SUPABASE_URL).replace(/\/+$/, '');
    const key = str(env.SUPABASE_SERVICE_ROLE_KEY);
    if (!base || !key) throw new Error('SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.');
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    const call = async (method, path, body, extra) => {
        const res = await fetch(`${base}/rest/v1/${path}`, { method, headers: Object.assign({}, headers, extra || {}), body: body === undefined ? undefined : JSON.stringify(body) });
        if (!res.ok) throw new Error(`Supabase ${method} ${path} → ${res.status} ${await res.text()}`);
        const text = await res.text();
        return text ? JSON.parse(text) : null;
    };
    return {
        rows: async (table) => (await call('GET', `${table}?select=id,data&order=id.asc`)).map(r => Object.assign({ id: r.id }, r.data)),
        // 조건으로 골라 읽기 — q 는 PostgREST 거르기 그대로 (예: 'id=in.("c1","p17")' · 'data->>parentId=eq.p17') · 2026-10-05 업체 통합
        rowsWhere: async (table, q) => (await call('GET', `${table}?select=id,data&${q}`) || []).map(r => Object.assign({}, r.data, { id: r.id })),
        upsert: (table, id, data) => call('POST', table, [{ id, data }], { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        storeValue: async (key) => { const r = await call('GET', `app_store?select=value&key=eq.${encodeURIComponent(key)}`); return r && r[0] ? r[0].value : null; },
        // 여러 키를 한 번에 — { key → 값 } (2026-09-28 파트너센터)
        storeValues: async (keys) => {
            const list = keys.map(k => '"' + String(k).replace(/"/g, '') + '"').join(',');
            const r = await call('GET', `app_store?select=key,value&key=in.(${encodeURIComponent(list)})`);
            const out = {}; (r || []).forEach(x => { out[x.key] = x.value; }); return out;
        },
        remove: (table, id) => call('DELETE', `${table}?id=eq.${encodeURIComponent(id)}`, undefined, { Prefer: 'return=minimal' }),
        // 접두어로 시작하는 키 전부 — [{ key, value }] (2026-09-29 푸시 구독: 사람마다 키)
        storeLike: async (prefix) => (await call('GET', `app_store?select=key,value&key=like.${encodeURIComponent(String(prefix).replace(/[*%]/g, '') + '*')}`)) || [],
        // 표의 한 줄 그대로 — { id, data, rev, updated_by, updated_at } 또는 null
        rowRaw: async (table, id) => { const r = await call('GET', `${table}?select=id,data,rev,updated_by,updated_at&id=eq.${encodeURIComponent(id)}`); return r && r[0] ? r[0] : null; },
        // 2026-10-05 회원가입 승인 — 번호 목록 · 새 줄 넣기 · 판 번호를 맞춰 고치기 (화면 kobDb 와 같은 rev 규칙)
        ids: async (table) => ((await call('GET', `${table}?select=id`)) || []).map(r => r.id),
        insertRow: (table, id, data, by) => call('POST', table, [{ id, data, rev: 1, updated_at: new Date().toISOString(), updated_by: by || null }], { Prefer: 'return=minimal' }),
        patchRow: async (table, id, data, rev, by) => {
            const r = await call('PATCH', `${table}?id=eq.${encodeURIComponent(id)}&rev=eq.${Number(rev) || 0}`, { data, rev: (Number(rev) || 0) + 1, updated_at: new Date().toISOString(), updated_by: by || null }, { Prefer: 'return=representation' });
            if (!r || !r.length) throw new Error('다른 사용자가 이 업체 정보를 먼저 수정했습니다. 다시 시도해 주세요.');
            return r[0];
        },
        setStore: (key, value) => call('POST', 'app_store?on_conflict=key', [{ key, value, updated_at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' })
    };
}
// ---------- 파트너센터가 업체를 찾는 통로 (2026-10-05 업체 통합) — _partner.js 의 resolvePartner 에 넘깁니다 ----------
function partnerIo(store) {
    const q = (v) => '"' + String(v).replace(/["\\]/g, '') + '"';
    return {
        storeValues: (keys) => store.storeValues(keys),
        companies: (ids) => (ids && ids.length ? store.rowsWhere('customers', `id=in.(${encodeURIComponent(ids.map(q).join(','))})`) : []),
        children: (id) => store.rowsWhere('customers', `data->>parentId=eq.${encodeURIComponent(String(id))}&limit=5000`)
    };
}
// ---------- Supabase Auth 관리자 API (GoTrue /auth/v1/admin) ----------
function authAdmin(env) {
    const base = str(env.SUPABASE_URL).replace(/\/+$/, '');
    const key = str(env.SUPABASE_SERVICE_ROLE_KEY);
    if (!base || !key) throw new Error('SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.');
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    const call = async (method, path, body) => {
        const res = await fetch(`${base}/auth/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
        const text = await res.text();
        let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
        if (!res.ok) { const e = new Error((data && (data.msg || data.message || data.error_description || data.error)) || `Supabase Auth ${method} ${path} → ${res.status}`); e.status = res.status; throw e; }
        return data;
    };
    const findByEmail = async (email) => {
        const want = str(email).toLowerCase();
        for (let page = 1; page <= 25; page++) {                 // 사내 계정은 수십 명 — 페이지를 훑어도 충분합니다
            const r = await call('GET', `/admin/users?page=${page}&per_page=200`);
            const users = (r && r.users) || [];
            const hit = users.find(u => str(u.email).toLowerCase() === want);
            if (hit) return hit;
            if (users.length < 200) return null;
        }
        return null;
    };
    return {
        call, findByEmail,
        isEmpty: async () => { const r = await call('GET', '/admin/users?page=1&per_page=1'); return !((r && r.users) || []).length; },
        // 지금 요청을 보낸 사람 — 브라우저가 보낸 로그인 토큰으로 확인합니다
        whoami: async (request) => {
            const token = str(request.headers.get('Authorization')).replace(/^Bearer\s+/i, '');
            if (!token) return null;
            const res = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
            if (!res.ok) return null;
            const u = await res.json();
            return u && u.email ? u : null;
        }
    };
}
// 임시 비밀번호 — 화면(js/kob-auth.js)과 같은 규칙. 헷갈리는 글자(0 O o l 1 I) 제외, 영문+숫자 10자
function tempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const a = new Uint32Array(10); crypto.getRandomValues(a);
    let pw = Array.from(a, n => chars[n % chars.length]).join('');
    if (!/[0-9]/.test(pw)) pw = pw.slice(0, 9) + '7';
    if (!/[A-Za-z]/.test(pw)) pw = 'k' + pw.slice(1);
    return pw;
}
// 로그인한 그룹웨어 직원인가 (2026-09-28 · 4단계 — 법인차량 · 운행일지)
//   { rec: 직원 기록, admin: 관리자인가, can(perms): 권한 그룹에 그중 하나가 켜져 있는가 }
// 권한 그룹 여러 개 (2026-10-30) — groupId(대표) + groupIds(고른 그룹 전부). 메뉴 · 권한은 고른 그룹을 모두 합칩니다.
function recGroupIds(rec) {
    if (!rec) return [];
    return Array.from(new Set([rec.groupId].concat(Array.isArray(rec.groupIds) ? rec.groupIds : []).filter(Boolean)));
}
function recIsAdmin(rec) {
    return !!rec && (recGroupIds(rec).includes('admin') || rec.dept === 'admin' || rec.level === 'admin' || rec.isAdmin === true);
}
function recPermissions(rec, pg) {
    const groups = Array.isArray(pg) ? pg : (pg && Array.isArray(pg.groups) ? pg.groups : []);   // 저장 모양: { groups: [...], version } (예전엔 배열)
    const ids = recGroupIds(rec);
    const out = new Set();
    groups.forEach(g => { if (g && ids.includes(g.id) && Array.isArray(g.permissions)) g.permissions.forEach(p => out.add(p)); });
    return out;
}
async function requireStaff(env, store, request) {
    const me = await authAdmin(env).whoami(request);
    if (!me) return { error: json(401, { ok: false, error: '로그인이 필요합니다. 그룹웨어 아이디로 로그인해 주세요.' }) };
    const v = await store.storeValues(['gwUsers.v1', 'gwPermissionGroups.v2']);
    const users = Array.isArray(v['gwUsers.v1']) ? v['gwUsers.v1'] : [];
    const rec = users.find(u => str(u.email).toLowerCase() === str(me.email).toLowerCase() && u.resigned !== true);   // 퇴사자 제외 (2026-10-19)
    if (!rec) return { error: json(403, { ok: false, error: '직원 목록에 없는 계정입니다. 관리자에게 문의해 주세요.' }) };
    const admin = recIsAdmin(rec);
    const perms = recPermissions(rec, v['gwPermissionGroups.v2']);
    return { me, rec, admin, can: (list) => admin || list.some(p => perms.has(p)) };
}
// 고치기 · 지우기 권한 (2026-09-28) — 관리자 이거나, 권한 그룹에 perms 중 하나가 켜져 있으면 통과.
//   'data-admin' = 권한 관리의 '전체 자료 수정 · 삭제'. 화면(canManageAllData)과 같은 기준입니다.
async function requirePerm(env, store, request, perms) {
    const me = await authAdmin(env).whoami(request);
    if (!me) return { error: json(401, { ok: false, error: '로그인이 필요합니다.' }) };
    const v = await store.storeValues(['gwUsers.v1', 'gwPermissionGroups.v2']);
    const users = Array.isArray(v['gwUsers.v1']) ? v['gwUsers.v1'] : [];
    const rec = users.find(u => str(u.email).toLowerCase() === str(me.email).toLowerCase() && u.resigned !== true);   // 퇴사자 제외 (2026-10-19)
    let ok = recIsAdmin(rec);
    if (!ok && rec) {
        const have = recPermissions(rec, v['gwPermissionGroups.v2']);
        ok = perms.some(p => have.has(p));
    }
    if (!ok) return { error: json(403, { ok: false, error: '수정 또는 삭제 권한이 없습니다.' }) };
    return { me, rec };
}
// 관리자 그룹 · 소속없는 관리자 · 직책 관리자 · 겸직 관리자 — /api/auth/users 와 같은 기준 (2026-09-21)
async function requireAdmin(env, store, request) {
    const me = await authAdmin(env).whoami(request);
    if (!me) return { error: json(401, { ok: false, error: '로그인이 필요합니다.' }) };
    const users = (await store.storeValue('gwUsers.v1')) || [];
    const rec = (Array.isArray(users) ? users : []).find(u => str(u.email).toLowerCase() === str(me.email).toLowerCase() && u.resigned !== true);
    const ok = recIsAdmin(rec);
    if (!ok) return { error: json(403, { ok: false, error: '관리자만 사용할 수 있는 기능입니다.' }) };
    return { me, rec, users: Array.isArray(users) ? users : [] };
}

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(e));

const escapeForHtml = (v) => str(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 구글에 있어야 할 캘린더 목록을 셉니다 — 화면의 CALENDARS 구성과 같은 축입니다.
//   공유 3종(전사 · 영업진행 · 설치A/S) + 부서마다 1개 + 구글 주소가 있는 직원마다 1개
const GCAL_HIDDEN_DEPTS = ['vendor', 'admin', 'company'];
// 구글에 보이는 캘린더 이름 — 그룹웨어 일정캘린더(index.html CALENDARS 의 name)와 똑같이 씁니다 (UAT 2026-10-08).
// 팀별 · 개인은 구글에 여러 개가 생기므로 그룹웨어 이름 뒤에 부서명 · 이름만 붙여 구분합니다.
const GCAL_LABELS = { company: '전사일정', 'sales-share': '킹오더 영업일정 및 진행상황 공유', 'install-as': '설치 및 A/S 일정 공유', team: '팀별', personal: '개인' };
const googleAddrOf = (u) => str(u && u.googleEmail).toLowerCase();
// 개발환경(KOB_ENV 가 prod 가 아닌 곳)은 구글 캘린더 이름 앞에 [DEV] 를 붙입니다 (2026-10-12).
// dev · prod 가 같은 구글 계정에 연결돼도 캘린더가 두 벌로 구분되게 — [구글 캘린더 준비] 를 누르면 이미 만든 dev 캘린더 이름도 바뀝니다.
function gcalNamePrefix(env) { return (str((env || {}).KOB_ENV) || 'dev') === 'prod' ? '' : '[DEV]'; }

function calendarPlan(users, depts, env) {
    const pre = gcalNamePrefix(env);
    // 퇴사자는 공유하지 않고, 이미 공유돼 있으면 [구글 캘린더 준비] 때 해제합니다 (2026-10-19)
    const people = (users || []).filter(u => str(u.dept) !== 'vendor' && u.resigned !== true);
    const everyone = people.map(googleAddrOf).filter(Boolean);
    const keep = new Set(everyone);
    const revoke = Array.from(new Set((users || []).filter(u => u.resigned === true).map(googleAddrOf).filter(a => a && !keep.has(a))));
    const missingGoogle = people.filter(u => !googleAddrOf(u)).map(u => ({ name: str(u.name), email: str(u.email) }));
    const wanted = [
        { key: 'cal:company', kind: 'company', label: pre + GCAL_LABELS.company, shareTo: everyone },
        { key: 'cal:sales-share', kind: 'sales-share', label: pre + GCAL_LABELS['sales-share'], shareTo: everyone },
        { key: 'cal:install-as', kind: 'install-as', label: pre + GCAL_LABELS['install-as'], shareTo: everyone }
    ];
    (depts || []).filter(d => !GCAL_HIDDEN_DEPTS.includes(str(d.id))).forEach(d => {
        wanted.push({
            key: 'cal:team:' + str(d.id), kind: 'team', dept: str(d.id),
            label: pre + GCAL_LABELS.team + ' – ' + str(d.name),
            shareTo: people.filter(u => str(u.dept) === str(d.id)).map(googleAddrOf).filter(Boolean)
        });
    });
    people.forEach(u => {
        const addr = googleAddrOf(u);
        if (!addr) return;
        wanted.push({
            key: 'cal:personal:' + str(u.email).toLowerCase(), kind: 'personal', member: str(u.email).toLowerCase(),
            label: pre + GCAL_LABELS.personal + ' – ' + str(u.name), shareTo: [addr]
        });
    });
    wanted.forEach(w => { w.revoke = revoke; });
    return { wanted, missingGoogle };
}

const nextId = (rows, prefix, width) => {
    const max = rows.reduce((m, r) => Math.max(m, parseInt(String(r.id).replace(/\D/g, ''), 10) || 0), 0);
    return prefix + String(max + 1).padStart(width, '0');
};

// ---------- 운행일지 정리 (server.js normalizeLog 그대로) ----------
function computeStatus(endKm) { return endKm > 0 ? '완료' : '진행중'; }
function normalizeLog(input, id) {
    const date = str(input.date), vehicle = str(input.vehicle), driver = str(input.driver);
    if (!date) throw new Error('운행일자(date)는 필수입니다.');
    if (!vehicle) throw new Error('차량(vehicle)은 필수입니다.');
    if (!driver) throw new Error('운전자(driver)는 필수입니다.');
    const from = str(input.from), to = str(input.to);
    if (!from) throw new Error('출발지(from)는 필수입니다.');
    if (!to) throw new Error('도착지(to)는 필수입니다.');
    const startKm = num(input.startKm), endKm = num(input.endKm);
    if (!(startKm > 0)) throw new Error('출발 주행거리(startKm)는 필수입니다.');
    if (endKm && startKm && endKm < startKm) throw new Error('도착 주행거리는 출발보다 작을 수 없습니다.');
    const status = computeStatus(endKm);
    return {
        id, date, vehicle, driver, from, to, startKm, endKm,
        departTime: str(input.departTime), arriveTime: str(input.arriveTime),
        passengers: str(input.passengers), fuel: num(input.fuel), toll: num(input.toll), memo: str(input.memo),
        status,
        source: (str(input.source) === 'direct') ? 'direct' : 'mobile',   // 모바일 입력 / 관리자 직접 입력
        createdAt: new Date().toISOString(),
        completedAt: status === '완료' ? new Date().toISOString() : ''
    };
}

export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const method = request.method;
    const body = async () => { try { return await request.json(); } catch (e) { return {}; } };

    if (path === '/api/health') return json(200, { ok: true, time: new Date().toISOString(), env: env.KOB_ENV || 'dev' });

    // 사용 중 속도 요약 (v1.1.50, SQL 20261127_jh_speed_log.sql) — 직원 화면이 남긴 조회 시간의 최근 N분 요약. 숫자와 조회 이름만(사람 · 자료 내용 없음)
    //   ok=false: 사람별 p90 의 중간값이 기준(1.5초)보다 느림 → 운영 점검 플랫폼이 확인해 경고 (킹오더챗 /api/speed 와 같은 모양)
    if (path === '/api/speed' && method === 'GET') {
        const minutes = Math.max(5, Math.min(1440, Number(url.searchParams.get('minutes')) || 60));
        const LIMIT = 1500;
        const base = str(env.SUPABASE_URL).replace(/\/+$/, ''), key = str(env.SUPABASE_SERVICE_ROLE_KEY);
        if (!base || !key) return json(200, { ok: false, ready: false, error: '서버 설정(SUPABASE_URL · 키)이 없습니다.' });
        try {
            const r = await fetch(base + '/rest/v1/rpc/gw_speed_summary', {
                method: 'POST',
                headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
                body: JSON.stringify({ p_minutes: minutes }),
            });
            if (!r.ok) return json(200, { ok: false, ready: false, error: '속도 기록을 읽지 못했습니다 (SQL 20261127_jh_speed_log 실행 전이거나 조회 실패, ' + r.status + ')' });
            const sm = (await r.json()) || {};
            const slow = Number(sm.reports) > 0 && Number(sm.p90_ms) > LIMIT;
            // 킹오더일정 몫 (v1.1.75) — 일정 화면(?mode=calendar)이 남긴 기록만 따로 요약 + 구글 동기화 측정(하루 중 가장 오래 걸린 1회).
            // 사람 번호 · 일정 내용은 내보내지 않고 숫자 · 조회 이름만. 읽지 못하면 calendar 는 null (그룹웨어 요약은 그대로).
            let calendar = null;
            try {
                const hd = { apikey: key, Authorization: 'Bearer ' + key };
                const since = new Date(Date.now() - minutes * 60000).toISOString();
                const [lr, tr] = await Promise.all([
                    fetch(base + '/rest/v1/gw_speed_log?select=user_id,data&at=gte.' + encodeURIComponent(since) + '&data->>mode=eq.calendar&limit=5000', { headers: hd }),
                    fetch(base + '/rest/v1/gcal_state?select=google_calendar_id,sync_token,last_sync_at&google_calendar_id=in.(__timing_max,__timing_day)', { headers: hd })
                ]);
                const rows = lr.ok ? ((await lr.json()) || []) : [];
                const med = (a) => { a = a.filter(v => Number.isFinite(v)).sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor((a.length - 1) / 2)]) : null; };
                const pctl = (a, q) => { a = a.slice().sort((x, y) => x - y); return a.length ? Math.round(a[Math.min(a.length - 1, Math.floor(a.length * q))]) : null; };
                const byQ = new Map();
                rows.forEach(x => ((x.data && x.data.slow) || []).forEach(sl => { if (sl && sl.q && Number.isFinite(Number(sl.ms))) { if (!byQ.has(sl.q)) byQ.set(sl.q, []); byQ.get(sl.q).push(Number(sl.ms)); } }));
                let sync = null;
                if (tr.ok) {
                    const trs = (await tr.json()) || [];
                    const t = trs.find(x => x.google_calendar_id !== '__timing_day'), td = trs.find(x => x.google_calendar_id === '__timing_day');
                    if (t && t.sync_token) { try { sync = Object.assign({}, JSON.parse(t.sync_token), { at: t.last_sync_at }); delete sync.slow; delete sync.src; } catch (e) { sync = null; } }
                    if (sync && td) sync.days = gcal.dayStats(td.sync_token);      // 하루 평균 (v1.1.84)
                }
                calendar = {
                    reports: rows.length,
                    users: new Set(rows.map(x => x.user_id)).size,
                    requests: rows.reduce((n, x) => n + (Number(x.data && x.data.n) || 0), 0),
                    p90_ms: med(rows.map(x => Number(x.data && x.data.p90))),
                    boot_ms: med(rows.filter(x => x.data && x.data.boot_ms != null).map(x => Number(x.data.boot_ms))),
                    mobile_reports: rows.filter(x => x.data && String(x.data.mobile) === '1').length,
                    slowest: [...byQ].map(([q, a]) => ({ q, ms: pctl(a, 0.9), n: a.length })).sort((x, y) => y.ms - x.ms).slice(0, 5),
                    sync
                };
            } catch (e) { calendar = null; }
            return json(200, Object.assign({ ok: !slow, ready: true, limit_ms: LIMIT }, sm, { calendar }));
        } catch (e) { return json(200, { ok: false, ready: false, error: '속도 기록 조회 실패' }); }
    }

    let store;
    try { store = db(env); } catch (e) { return json(500, { ok: false, error: e.message }); }

    try {
        // ---------- 서버 받아쓰기 (2026-11-16 · 킹오더일정 음성 안내 실험실) ----------
        // 아이폰 웹 받아쓰기가 두 번째부터 소리를 못 받는 문제 → 휴대폰은 녹음만, 글자는 여기서 OpenAI 로.
        // 직원 이름(퇴사자 제외)을 함께 넘겨 이름을 잘 알아듣게 합니다. 열쇠는 환경변수 OPENAI_API_KEY, 모델은 STT_MODEL(기본 gpt-transcribe).
        if (path === '/api/stt' && method === 'POST') {
            const who = await requireStaff(env, store, request);
            if (who.error) return who.error;
            const keyAi = str(env.OPENAI_API_KEY);
            if (!keyAi) return json(503, { ok: false, error: 'no-key', message: '서버 받아쓰기 열쇠(OPENAI_API_KEY)가 아직 없습니다.' });
            const type = str(request.headers.get('Content-Type')).toLowerCase();
            const buf = await request.arrayBuffer();
            if (!buf.byteLength) return json(400, { ok: false, error: '녹음이 비어 있습니다.' });
            if (buf.byteLength > 8 * 1024 * 1024) return json(413, { ok: false, error: '녹음이 너무 깁니다.' });
            const ext = /webm/.test(type) ? 'webm' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : /mpeg|mp3/.test(type) ? 'mp3' : 'm4a';
            const uv = await store.storeValues(['gwUsers.v1']);
            const names = (Array.isArray(uv['gwUsers.v1']) ? uv['gwUsers.v1'] : []).filter(u => u && u.name && u.resigned !== true).map(u => str(u.name));
            const prompt = `킹오더브라더스 회사 일정 등록 대화. 날짜·시간은 숫자로 (예: 오후 2시 30분, 11월 20일). 직원 이름: ${Array.from(new Set(names)).join(', ')}. 네, 아니요, 참석자, 세부내용, 취소.`;
            const fd = new FormData();
            fd.append('file', new Blob([buf], { type: type || 'audio/mp4' }), 'speech.' + ext);
            fd.append('model', str(env.STT_MODEL) || 'gpt-transcribe');
            fd.append('language', 'ko');
            fd.append('prompt', prompt.slice(0, 900));
            fd.append('response_format', 'json');
            const t0 = Date.now();
            const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${keyAi}` }, body: fd });
            let j = {}; try { j = await r.json(); } catch (e) { }
            if (!r.ok) return json(502, { ok: false, error: (j && j.error && j.error.message) || ('받아쓰기 서버 오류 ' + r.status) });
            return json(200, { ok: true, text: str(j.text).trim(), ms: Date.now() - t0 });
        }

        // ---------- 대한민국 공휴일 (2026-09-29 · 판단은 _holidays.js) ----------
        // 공개 자료라 로그인 없이. 저장된 것이 하루 넘었으면 구글 공휴일 캘린더를 새로 받아 app_store 에 둡니다.
        if (path === '/api/holidays' && method === 'GET') {
            const cur = await store.storeValue(hol.KEY);
            let force = false;
            if (url.searchParams.get('refresh') === '1') {                  // 억지로 새로 받기는 관리자만 (2026-09-29 검토)
                const ad = await requireAdmin(env, store, request);
                if (ad.error) return ad.error;
                force = true;
            }
            if (!force && !hol.isStale(cur)) return json(200, { ok: true, cached: true, value: cur });
            if (!force && cur && hol.recentlyFailed(cur)) return json(200, { ok: true, cached: true, stale: true, value: cur });   // 방금 실패 — 1시간 쉼
            try {
                const res = await fetch(hol.ICS_URL, { headers: { 'User-Agent': 'kingorder-groupware' } });
                if (!res.ok) throw new Error('구글 공휴일 캘린더 ' + res.status);
                const days = hol.parseIcs(await res.text());
                if (Object.keys(days).length < 10) throw new Error('공휴일 데이터가 비정상적으로 적습니다');
                const value = { updatedAt: new Date().toISOString(), source: 'google-ko-holiday', days };
                await store.setStore(hol.KEY, value);
                return json(200, { ok: true, cached: false, value });
            } catch (e) {
                if (cur && cur.days) {                                        // 받기 실패 — 예전 것으로, 실패 시각을 남겨 1시간은 다시 안 감
                    try { await store.setStore(hol.KEY, Object.assign({}, cur, { failedAt: new Date().toISOString() })); } catch (e2) { /* 무시 */ }
                    return json(200, { ok: true, cached: true, stale: true, value: cur, error: e.message });
                }
                return json(502, { ok: false, error: '공휴일 정보를 불러올 수 없습니다: ' + e.message });
            }
        }

        // ---------- 인바운드 수집 (2026-10-08 · 소스별 가져오기는 _inbound.js) ----------
        if (path.startsWith('/api/inbound/')) {
            // 홈페이지 문의 폼 — 사이트(다른 주소)가 브라우저에서 바로 보내므로 CORS 를 엽니다. 허용 목록에 있는 사이트만.
            if (path === '/api/inbound/form') {
                const cfg = inb.withDefaults(await store.storeValue(inb.SOURCES_KEY));
                const origin = str(request.headers.get('Origin'));
                const sameSite = origin && origin === url.origin;
                const allowed = !origin || sameSite || (cfg.form.origins || []).map(str).includes(origin);
                const cors = allowed && origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' } : {};
                const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors) });
                if (method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
                if (method !== 'POST') return reply(405, { ok: false, error: 'Method Not Allowed' });
                if (!allowed) return reply(403, { ok: false, error: '허용되지 않은 사이트입니다: ' + origin });
                if (!cfg.form.enabled) return reply(403, { ok: false, error: '홈페이지 문의 접수가 비활성화되어 있습니다.' });
                if (Number(request.headers.get('Content-Length') || 0) > 20000) return reply(413, { ok: false, error: '내용이 너무 깁니다.' });
                const input = await body();
                if (str(input._hp)) return reply(200, { ok: true });                     // 숨은 칸을 채운 것은 로봇 — 받은 척만
                const rec = inb.formToRecord(input, cfg.rules);
                if (!str(rec.phone) && !str(rec.email)) return reply(400, { ok: false, error: '연락처 또는 이메일 중 하나를 입력해 주세요.' });
                if (url.searchParams.get('dry') === '1') return reply(200, { ok: true, dry: true, record: rec });
                const r = await inb.appendRecords(store, [rec], cfg.rules);
                // 새 건이면 배정 본부 직원에게 알림함 · 푸시로 — 문의한 사람의 응답은 기다리게 하지 않습니다 (2026-11-19)
                if (r.added.length) {
                    const job = notifyInboundAdded(env, r.added).catch(e => console.error('[인바운드 알림] 실패', e && e.message));
                    if (typeof context.waitUntil === 'function') context.waitUntil(job); else await job;
                }
                return reply(200, { ok: true, id: r.added[0] ? r.added[0].id : '', duplicate: !r.added.length });
            }

            // 비밀 값 저장 — 관리자만
            if (path === '/api/inbound/secret' && method === 'POST') {
                const ad = await requireAdmin(env, store, request);
                if (ad.error) return ad.error;
                const input = await body();
                const name = str(input.name);
                if (!inb.SECRETS[name]) return bad('알 수 없는 항목입니다: ' + name);
                const ss = inb.secretStore(env);
                if (str(input.value)) await ss.put(name, str(input.value), str(ad.me.email));
                else await ss.drop(name);
                return json(200, { ok: true });
            }

            // 여기부터는 관리자만 — 수집 · 연결 / 경로 분석 / 배정 규칙은 관리자 전용 (UAT 2026-10-12, 전에는 'inbound-sources' 권한)
            const who = await requireAdmin(env, store, request);
            if (who.error) return who.error;

            if (path === '/api/inbound/status' && method === 'GET') {
                const sec = await inb.readSecrets(env);
                const secrets = {};
                Object.keys(inb.SECRETS).forEach(n => {
                    secrets[n] = { label: inb.SECRETS[n].label, envName: inb.SECRETS[n].env, set: !!sec.from[n], from: sec.from[n],
                        updatedAt: sec.from[n] === 'table' ? str(sec.table[n].updated_at) : '', updatedBy: sec.from[n] === 'table' ? str(sec.table[n].updated_by) : '' };
                });
                return json(200, { ok: true, secrets, tableError: sec.tableError, auto: (await store.storeValue(inb.AUTO_STATE_KEY)) || {}, formUrl: url.origin + '/api/inbound/form' });
            }

            if (path === '/api/inbound/preview' && method === 'POST') {
                const input = await body();
                // 화면에서 아직 저장하지 않은 설정으로도 시험할 수 있게, 보내 온 설정을 저장된 설정 위에 얹습니다
                const saved = (await store.storeValue(inb.SOURCES_KEY)) || {};
                const merged = Object.assign({}, saved);
                if (input.settings && typeof input.settings === 'object') Object.keys(input.settings).forEach(k => { merged[k] = Object.assign({}, saved[k] || {}, input.settings[k]); });
                const cfg = inb.withDefaults(merged);
                const { values } = await inb.readSecrets(env);
                try {
                    const r = await inb.runSource(str(input.source), cfg, values, {});
                    return json(200, Object.assign({ ok: true, source: str(input.source), at: new Date().toISOString() }, r));
                } catch (e) {
                    return json(200, { ok: false, source: str(input.source), error: String(e.message || e) });
                }
            }
            return json(404, { ok: false, error: 'Not Found: ' + path });
        }

        // ---------- 자료실 파일서버 — 본부 공용 계정 비밀번호 (2026-10-15) ----------
        // 비밀번호는 app_store(로그인한 모든 직원에게 내려감)가 아니라 서버 전용 표(inbound_secrets · RLS 정책 없음)에
        // 'archivePw:<본부 id>' 이름으로 둡니다. 아이디 · 안내 문구는 그대로 gwArchive.v1 에 있습니다.
        //   · 저장 · 현황 : 전체 자료 권한(data-admin) — 화면 canManageAllData 와 같은 기준
        //   · 받기       : 로그인한 직원은 자기 본부 것만, 전체 자료 권한은 아무 본부나
        if (path === '/api/archive/password' || path === '/api/archive/password/status') {
            const ARC_PW = 'archivePw:';
            const ss = inb.secretStore(env);
            if (path === '/api/archive/password' && method === 'POST') {
                const pr = await requirePerm(env, store, request, ['data-admin']);
                if (pr.error) return pr.error;
                const input = await body();
                const dept = str(input.dept);
                if (!/^[\w-]{1,40}$/.test(dept)) return bad('본부가 올바르지 않습니다.');
                if (str(input.value)) await ss.put(ARC_PW + dept, str(input.value), str(pr.me.email));
                else await ss.drop(ARC_PW + dept);
                return json(200, { ok: true });
            }
            if (path === '/api/archive/password/status' && method === 'GET') {
                const pr = await requirePerm(env, store, request, ['data-admin']);
                if (pr.error) return pr.error;
                const all = await ss.all();
                const set = {};
                Object.keys(all).filter(n => n.indexOf(ARC_PW) === 0)
                    .forEach(n => { set[n.slice(ARC_PW.length)] = { updatedAt: str(all[n].updated_at), updatedBy: str(all[n].updated_by) }; });
                return json(200, { ok: true, set });
            }
            if (path === '/api/archive/password' && method === 'GET') {
                const st = await requireStaff(env, store, request);
                if (st.error) return st.error;
                const mine = str(st.rec.dept);
                const want = str(url.searchParams.get('dept')) || mine;
                if (want !== mine && !st.can(['data-admin'])) return json(403, { ok: false, error: '다른 본부의 비밀번호는 볼 수 없습니다.' });
                const conf = await store.storeValue('gwArchive.v1');
                if (conf && conf.account === 'personal') return json(409, { ok: false, error: '개인 계정 방식에서는 본부 공용 비밀번호를 사용하지 않습니다.' });
                const all = await ss.all();
                const r = all[ARC_PW + want];
                return json(200, { ok: true, dept: want, value: r ? str(r.value) : '' });
            }
            return json(405, { ok: false, error: 'Method Not Allowed' });
        }

        // ---------- 폰 · PC 푸시 알림 (2026-09-29 · 9단계 — 판단 · 암호는 _push.js) ----------
        if (path.startsWith('/api/push/')) {
            if (path === '/api/push/key' && method === 'GET') {
                return json(200, { ok: true, ready: push.keysReady(env), publicKey: push.keysReady(env) ? str(env.VAPID_PUBLIC_KEY) : '' });
            }
            const st = await requireStaff(env, store, request);
            if (st.error) return st.error;
            if (!st.rec.id) return json(400, { ok: false, error: '구성원 번호가 없는 계정입니다.' });
            const input = method === 'POST' ? await body() : {};
            const myKey = push.keyOf(st.rec.id);
            const loadMine = async () => {
                const v = await store.storeValue(myKey);
                if (v) return push.normRec(v);
                // 예전 모양(한 목록 'gwPushSubs.v1')에 내 기록이 있으면 옮겨 옵니다 (2026-09-29 오전에 켠 사람)
                const old = await store.storeValue('gwPushSubs.v1');
                const mine = Array.isArray(old) ? old.find(r => r && r.id === st.rec.id) : null;
                if (!mine) return push.normRec(null);
                const rec = push.normRec(mine);
                await store.setStore(myKey, rec);
                return rec;
            };
            if (path === '/api/push/status' && method === 'GET') {
                const rec = await loadMine();
                const ep = url.searchParams.get('endpoint');
                return json(200, { ok: true, ready: push.keysReady(env), thisDevice: ep ? push.hasSub(rec, ep) : undefined,
                                   devices: rec.subs.map(x => ({ device: x.device, at: x.at, endpointTail: String(x.endpoint).slice(-12) })),
                                   prefs: Object.fromEntries(push.CATEGORIES.map(c => [c.id, push.wants(rec, c.id)])), categories: push.CATEGORIES,
                                   calNew: Object.fromEntries(push.CAL_NEW_IDS.map(id => [id, push.calNewWanted(rec, id)])), calNames: push.CAL_SHORT,
                                   thisApps: ep ? ((rec.subs.find(x => x.endpoint === ep) || {}).apps || []) : undefined });
            }
            if (path === '/api/push/subscribe' && method === 'POST') {
                if (!push.validSubscription(input.subscription)) {
                    // 받지 않는 알림 서비스면 그 이름(주소의 도메인)만 함께 알려 원인을 바로 알 수 있게 (2026-11-26)
                    let host = ''; try { host = new URL(String(input.subscription && input.subscription.endpoint)).hostname.slice(0, 80); } catch (e) { }
                    return bad('알림 구독 정보가 올바르지 않습니다.' + (host ? ` (알림 서비스: ${host})` : ''));
                }
                const ep = input.subscription.endpoint;
                // 같은 기기를 전에 다른 사람이 쓰고 있었으면 그 사람 기록에서 뺍니다 (그 사람 알림이 이 기기로 오지 않게)
                for (const r of await store.storeLike(push.PREFIX)) {
                    if (r.key !== myKey && push.hasSub(r.value, ep)) await store.setStore(r.key, push.removeSub(r.value, ep));
                }
                await store.setStore(myKey, push.addSub(await loadMine(), input.subscription, input.device, null, str(input.app)));
                return json(200, { ok: true });
            }
            if (path === '/api/push/unsubscribe' && method === 'POST') {
                await store.setStore(myKey, push.removeSub(await loadMine(), str(input.endpoint)));   // 내 기록에서만
                return json(200, { ok: true });
            }
            if (path === '/api/push/prefs' && method === 'POST') {
                await store.setStore(myKey, push.setPrefs(await loadMine(), input.prefs || {}));
                return json(200, { ok: true });
            }
            if (path === '/api/push/send' && method === 'POST') {
                const nid = str(input.id || (input.n && input.n.id));
                if (!nid) return bad('발송할 알림이 없습니다.');
                if (!push.keysReady(env)) return json(200, { ok: true, sent: 0, skipped: 'VAPID 키가 설정되지 않았습니다.' });
                // 요청 본문을 믿지 않고 저장된 알림을 다시 읽습니다 — 화면이 저장을 막 보내는 중일 수 있어 잠깐 기다려 가며
                let row = null;
                for (let i = 0; i < 5 && !row; i++) {
                    row = await store.rowRaw('notifications', nid);
                    if (!row) await new Promise(r => setTimeout(r, 600));
                }
                if (!row) return json(404, { ok: false, error: '알림을 찾을 수 없습니다.' });
                const age = Date.now() - new Date(row.updated_at).getTime();
                if (row.rev !== 1 || str(row.updated_by).toLowerCase() !== str(st.me.email).toLowerCase() || !(age < 10 * 60 * 1000)) {
                    return json(403, { ok: false, error: '본인이 방금 생성한 알림만 발송할 수 있습니다.' });
                }
                const n = Object.assign({}, row.data || {}, { id: row.id });
                const users = (await store.storeValue('gwUsers.v1')) || [];
                const cat = push.categoryOf(n.type);
                const payload = push.payloadOf(n, { [n.type]: str(input.label) });
                const recips = push.recipientsOf(users, n, st.me.email);
                const recs = recips.length ? await store.storeValues(recips.map(u => push.keyOf(u.id))) : {};
                let targets = recips.map(u => ({ key: push.keyOf(u.id), rec: push.normRec(recs[push.keyOf(u.id)]) }))
                    .filter(x => push.wants(x.rec, cat)).flatMap(x => push.pickSubsFor(x.rec, cat).filter(push.validSubscription).map(sub => ({ key: x.key, sub })));   // 저장된 주소도 알려진 푸시 서버인지 다시 확인 (2026-10-28) · 일정 알림은 킹오더일정 앱으로 (2026-11-12)
                const total = targets.length;
                targets = targets.slice(0, push.MAX_TARGETS);
                let sent = 0; const gone = [];
                await Promise.all(targets.map(async ({ key, sub }) => {
                    try {
                        const q = await push.buildRequest(sub, push.forSub(payload, sub), env);
                        const res = await fetch(q.url, q.init);
                        if (res.status === 404 || res.status === 410) gone.push({ key, ep: sub.endpoint });   // 브라우저가 구독을 버림
                        else if (res.ok) sent++;
                        else console.warn('[push] 보내기 실패', res.status, (await res.text()).slice(0, 200));
                    } catch (e) { console.warn('[push] 보내기 오류', e && e.message); }
                }));
                for (const g of gone) await store.setStore(g.key, push.removeSub(recs[g.key], g.ep));
                return json(200, { ok: true, sent, targets: total, skipped: total - targets.length, removed: gone.length });
            }
            // 새 일정 알림 (킹오더일정 · 2026-11-12) — 받는 사람은 서버가 캘린더 · 부서 · 각자 켬/끔으로 고릅니다.
            //   요청 본문을 믿지 않고 저장된 일정을 다시 읽어, 내가 방금(10분 안) 새로 만든 일정(rev 1)일 때만 보냅니다.
            //   한 번에 MAX_TARGETS 대씩 — 남으면 next 를 돌려주고 화면이 이어서 부릅니다.
            if (path === '/api/push/schedule-new' && method === 'POST') {
                const sid = str(input.id);
                if (!sid) return bad('일정이 없습니다.');
                if (!push.keysReady(env)) return json(200, { ok: true, sent: 0, total: 0, skipped: 'VAPID 키가 설정되지 않았습니다.' });
                let row = null;
                for (let i = 0; i < 5 && !row; i++) {
                    row = await store.rowRaw('schedules', sid);
                    if (!row) await new Promise(r => setTimeout(r, 600));
                }
                if (!row) return json(404, { ok: false, error: '일정을 찾을 수 없습니다.' });
                const age = Date.now() - new Date(row.updated_at).getTime();
                if (row.rev !== 1 || str(row.updated_by).toLowerCase() !== str(st.me.email).toLowerCase() || !(age < 10 * 60 * 1000)) {
                    return json(403, { ok: false, error: '본인이 방금 등록한 일정만 알릴 수 있습니다.' });
                }
                const sch = Object.assign({}, row.data || {}, { id: row.id });
                if (sch.offState) return json(200, { ok: true, sent: 0, total: 0 });
                const users = (await store.storeValue('gwUsers.v1')) || [];
                const recips = push.scheduleNewRecipients(users, sch, st.me.email, input.viewers);
                const recs = recips.length ? await store.storeValues(recips.map(u => push.keyOf(u.id))) : {};
                const all = recips.map(u => ({ key: push.keyOf(u.id), rec: push.normRec(recs[push.keyOf(u.id)]) }))
                    .filter(x => push.calNewWanted(x.rec, str(sch.calendar)))
                    .flatMap(x => push.pickSubsFor(x.rec, 'schedule').filter(push.validSubscription).map(sub => ({ key: x.key, sub })));
                const offset = Math.max(0, Math.floor(Number(input.offset) || 0));
                const batch = all.slice(offset, offset + push.MAX_TARGETS);
                const payload = push.scheduleNewPayload(sch);
                let sent = 0; const gone = [];
                await Promise.all(batch.map(async ({ key, sub }) => {
                    try {
                        const q = await push.buildRequest(sub, push.forSub(payload, sub), env);
                        const res = await fetch(q.url, q.init);
                        if (res.status === 404 || res.status === 410) gone.push({ key, ep: sub.endpoint });
                        else if (res.ok) sent++;
                        else console.warn('[push] 새 일정 보내기 실패', res.status, (await res.text()).slice(0, 200));
                    } catch (e) { console.warn('[push] 새 일정 보내기 오류', e && e.message); }
                }));
                for (const g of gone) await store.setStore(g.key, push.removeSub(recs[g.key], g.ep));
                const next = offset + batch.length < all.length ? offset + batch.length : undefined;
                return json(200, { ok: true, sent, total: all.length, next, removed: gone.length });
            }
            return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
        }

        // ---------- 첨부파일 (2026-09-29 · 3단계 — 판단은 _files.js) ----------
        if (path.startsWith('/api/files/')) {
            const secret = str(env.SUPABASE_SERVICE_ROLE_KEY);
            const base = str(env.SUPABASE_URL).replace(/\/+$/, '');
            const skey = { apikey: secret, Authorization: `Bearer ${secret}` };
            const objUrl = (p) => `${base}/storage/v1/object/files/${p.split('/').map(encodeURIComponent).join('/')}`;
            // 파트너 토큰이면 그 계정 (중지 · 삭제면 null)
            const partnerWho = async (token) => {
                const t = await pc.readToken(secret, token);
                if (!t) return null;
                const r = await pc.resolvePartner(partnerIo(store), t.loginId);
                if (!r || r.missing || r.acct.active === false || r.acct.partnerId !== t.partnerId) return null;
                return r.me;
            };
            if (path === '/api/files/session' && method === 'POST') {
                const token = str(request.headers.get('Authorization')).replace(/^Bearer\s+/i, '');
                let who = null;
                const pt = token ? await partnerWho(token) : null;
                if (pt) who = { k: 'partner', id: pt.loginId, p: pt.partnerId };
                else {
                    const st = await requireStaff(env, store, request);
                    if (st.error) return st.error;
                    who = { k: 'staff', id: str(st.me.email).toLowerCase() };
                }
                const value = await fs.makeCookieValue(secret, who);
                return new Response(JSON.stringify({ ok: true, kind: who.k, hours: fs.COOKIE_HOURS }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': fs.setCookieHeader(value, url.protocol === 'https:') }
                });
            }
            // 로그아웃 — 파일용 쿠키를 지웁니다 (같이 쓰는 PC 에서 다음 사람이 파일을 열지 못하게 · 2026-09-29 검토)
            if (path === '/api/files/logout' && method === 'POST') {
                return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
                    'Set-Cookie': `${fs.COOKIE}=; Path=/api/files; HttpOnly; SameSite=Lax; Max-Age=0${url.protocol === 'https:' ? '; Secure' : ''}` } });
            }
            const who = await fs.readCookieValue(secret, fs.cookieFrom(request));
            if (!who) return json(401, { ok: false, error: '파일 접근 인증이 만료되었습니다. 다시 로그인해 주세요.' });
            // 직원도 그사이 직원 목록에서 빠졌는지 한 번 더 봅니다
            if (who.k === 'staff') {
                const users = (await store.storeValue('gwUsers.v1')) || [];
                if (!(Array.isArray(users) ? users : []).some(u => str(u.email).toLowerCase() === who.id)) return json(401, { ok: false, error: '직원 목록에 없는 계정입니다.' });
            }
            // 파트너는 그사이 중지 · 삭제되었는지 한 번 더 봅니다
            let pview = null;
            if (who.k === 'partner') {
                const r = await pc.resolvePartner(partnerIo(store), who.id);
                if (!r || r.missing || r.acct.active === false || r.acct.partnerId !== who.p) return json(401, { ok: false, error: '다시 로그인해 주세요.' });
                pview = pc.partnerView(await store.storeValues(pc.ALL_KEYS), r.me);
            }
            if (path === '/api/files/upload' && method === 'POST') {
                const name = str(url.searchParams.get('name')).slice(0, 200) || 'file';
                const type = str(url.searchParams.get('type')).slice(0, 100) || 'application/octet-stream';
                const len = Number(request.headers.get('Content-Length') || 0);
                if (len > fs.MAX_BYTES) return json(413, { ok: false, error: '파일당 최대 20MB까지 업로드할 수 있습니다.' });
                const buf = await request.arrayBuffer();
                if (!buf.byteLength) return bad('빈 파일입니다.');
                if (buf.byteLength > fs.MAX_BYTES) return json(413, { ok: false, error: '파일당 최대 20MB까지 업로드할 수 있습니다.' });
                const p = fs.newPath(who, name);
                const res = await fetch(objUrl(p), { method: 'POST', headers: Object.assign({ 'Content-Type': type, 'x-upsert': 'false' }, skey), body: buf });
                if (!res.ok) return json(502, { ok: false, error: '파일 저장소 업로드에 실패했습니다 (' + res.status + ').', detail: (await res.text()).slice(0, 300) });
                return json(200, { ok: true, file: { path: p, name, type, size: buf.byteLength } });
            }
            if (path === '/api/files/get' && method === 'GET') {
                const p = str(url.searchParams.get('p'));
                if (!fs.validPath(p)) return bad('파일 주소가 올바르지 않습니다.');
                if (who.k === 'partner' && !fs.partnerMayRead(p, who, pview, pc.SHARED_KEYS)) return json(403, { ok: false, error: '열람 권한이 없는 파일입니다.' });
                const res = await fetch(objUrl(p), { headers: skey });
                if (res.status === 404 || res.status === 400) return json(404, { ok: false, error: '파일이 존재하지 않습니다 (삭제되었을 수 있습니다).' });
                if (!res.ok) return json(502, { ok: false, error: '파일 저장소에서 파일을 불러올 수 없습니다 (' + res.status + ').' });
                const type = res.headers.get('Content-Type') || 'application/octet-stream';
                const dl = url.searchParams.get('dl') === '1' || !fs.inlineSafe(type);
                return new Response(res.body, {
                    status: 200,
                    headers: {
                        'Content-Type': type,
                        'Content-Disposition': fs.dispositionHeader(url.searchParams.get('n') || p.split('/').pop(), dl),
                        'Cache-Control': 'private, max-age=3600',
                        'X-Content-Type-Options': 'nosniff'
                    }
                });
            }
            return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
        }

        // ---------- 파트너센터 (2026-09-28 · 자료 보호 2단계 — 판단은 _partner.js · 2026-10-05 보안 · 회원가입 — 판단은 _signup.js) ----------
        if (path.startsWith('/api/partner/') || path.startsWith('/api/partner-admin/')) {
            const secret = str(env.SUPABASE_SERVICE_ROLE_KEY);
            const ip = str(request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() || 'unknown';
            const nowMs = Date.now();
            // 기록 한 줄 (실패해도 본 일은 막지 않습니다)
            const logAudit = async (e) => {
                try { await store.setStore(su.AUDIT_KEY, su.auditAppend(await store.storeValue(su.AUDIT_KEY), Object.assign({ ip }, e), nowMs)); }
                catch (err) { console.error('[partner] 기록 실패', err && err.message); }
            };
            // 아이디 한 개만 고쳐 저장 — 그사이 바뀐 목록 위에 그 아이디만 (직원 화면과 서로 덮지 않게)
            const updateAccount = async (loginId, fn) => {
                const list = (await store.storeValue('gwPartnerAccounts.v1')) || [];
                const all = Array.isArray(list) ? list : [];
                const a = all.find(x => str(x.loginId).toLowerCase() === str(loginId).toLowerCase());
                if (!a) return null;
                fn(a);
                all.forEach(x => { if (x && x.loginId && !x.id) x.id = x.loginId; });    // 저장 계층이 id 로 합칠 수 있게
                await store.setStore('gwPartnerAccounts.v1', all);
                return a;
            };
            // 새 업체 번호 — 지금 표에 있는 c 번호 중 가장 큰 것 + 1 (화면의 newCompanyId 와 같은 규칙)
            const newCompanyId = async () => {
                const ids = await store.ids('customers');
                const max = ids.reduce((m, id) => { const r = /^c(\d+)$/.exec(String(id)); return r ? Math.max(m, Number(r[1])) : m; }, 0);
                return 'c' + (max + 1);
            };
            // 승인 — 업체(새로 · 기존 연결)와 아이디 · 메뉴를 만들고 신청서를 '승인' 으로
            const approve = async (sid, opts) => {
                const signups = (await store.storeValue(su.SIGNUP_KEY)) || [];
                const list = Array.isArray(signups) ? signups : [];
                const i = list.findIndex(x => x && x.id === sid);
                if (i < 0) return { error: '가입 신청을 찾을 수 없습니다.' };
                const rec = list[i];
                if (rec.status !== 'pending') return { error: '이미 처리된 신청입니다.' };
                const accounts = (await store.storeValue('gwPartnerAccounts.v1')) || [];
                if ((Array.isArray(accounts) ? accounts : []).some(a => str(a.loginId).toLowerCase() === rec.loginId)) return { error: `'${rec.loginId}'는 이미 다른 계정에서 사용 중인 아이디입니다. 반려 후 재신청을 안내해 주세요.` };
                let existing = null;
                if (opts.linkCompanyId) {
                    const raw = await store.rowRaw('customers', opts.linkCompanyId);
                    if (!raw) return { error: '연결할 업체를 찾을 수 없습니다.' };
                    existing = Object.assign({}, raw.data, { id: raw.id });
                    if (opts.parentOnly && str(existing.parentId) !== str(rec.parentId)) return { error: '다른 소속의 업체에는 연결할 수 없습니다. 킹오더 담당자에게 문의해 주세요.' };
                    existing.__rev = raw.rev;
                }
                const companyId = existing ? existing.id : await newCompanyId();
                const firstOfCompany = !(Array.isArray(accounts) ? accounts : []).some(a => a.partnerId === companyId);
                const r = su.approveSignup(rec, { companyId, existing, by: opts.by, nowMs, firstOfCompany });
                if (existing) { const rev = existing.__rev; delete r.company.__rev; await store.patchRow('customers', companyId, r.company, rev, opts.by); }
                else await store.insertRow('customers', companyId, r.company, opts.by);
                const fresh = (await store.storeValue('gwPartnerAccounts.v1')) || [];
                await store.setStore('gwPartnerAccounts.v1', (Array.isArray(fresh) ? fresh : []).map(x => (x && x.loginId && !x.id ? Object.assign({}, x, { id: x.loginId }) : x)).concat([r.account]));
                const perm = (await store.storeValue('gwPartnerDeptPerm.v1')) || {};
                await store.setStore('gwPartnerDeptPerm.v1', Object.assign({}, perm && typeof perm === 'object' ? perm : {}, { [r.account.loginId]: r.menus }));
                const latest = (await store.storeValue(su.SIGNUP_KEY)) || [];
                await store.setStore(su.SIGNUP_KEY, (Array.isArray(latest) ? latest : []).map(x => (x && x.id === sid ? r.signup : x)));
                await logAudit({ action: 'signup-approve', loginId: rec.loginId, by: opts.by, ok: true, note: `${rec.id} → ${companyId}${existing ? ' (기존 업체 연결)' : ''}` });
                return { ok: true, companyId, loginId: rec.loginId };
            };
            const reject = async (sid, reason, by, parentOnly) => {
                const signups = (await store.storeValue(su.SIGNUP_KEY)) || [];
                const list = Array.isArray(signups) ? signups : [];
                const rec = list.find(x => x && x.id === sid);
                if (!rec) return { error: '가입 신청을 찾을 수 없습니다.' };
                if (rec.status !== 'pending') return { error: '이미 처리된 신청입니다.' };
                if (parentOnly && str(rec.parentId) !== str(parentOnly)) return { error: '우리 업체 소속 신청이 아닙니다.' };
                await store.setStore(su.SIGNUP_KEY, list.map(x => (x && x.id === sid ? su.rejectSignup(rec, reason, by, nowMs) : x)));
                await logAudit({ action: 'signup-reject', loginId: rec.loginId, by, ok: true, note: `${rec.id} · ${str(reason).slice(0, 80)}` });
                return { ok: true };
            };

            // ===== 직원(그룹웨어)만 — 업체 관리 › 파트너센터 아이디 · 가입 승인 =====
            if (path.startsWith('/api/partner-admin/')) {
                // 그룹웨어 관리자 또는 '사용자/권한관리 › 파트너센터 권한' 에서 고른 직원만 (2026-10-05)
                const st = await requireStaff(env, store, request);
                if (st.error) return st.error;
                const by = str(st.me.email).toLowerCase();
                // 대리 접수 (영업본부 보완 2026-10-30) — 파트너센터 접수함을 처리하는 직원이 그 업체로 2시간짜리 접수 창을 엽니다.
                // 누가 냈는지 접수에 남도록 토큰에 직원 이메일 · 이름을 담습니다.
                if (path === '/api/partner-admin/proxy' && method === 'POST') {
                    if (!st.admin && !st.can(['partner-center', 'partner-center-sales', 'partner-center-payment', 'partner-center-ops', 'partner-center-it'])) {
                        return json(403, { ok: false, error: '대리 접수 권한이 없습니다. 파트너센터 접수함 권한이 있는 직원만 사용할 수 있습니다.' });
                    }
                    const input = await body();
                    const partnerId = str(input.partnerId);
                    const rows = partnerId ? await partnerIo(store).companies([partnerId]) : [];
                    const company = Array.isArray(rows) ? rows[0] : null;
                    if (!company) return json(404, { ok: false, error: '업체를 찾을 수 없습니다.' });
                    const name = str(st.rec.name) || by;
                    const token = await pc.makeToken(secret, pc.PROXY_LOGIN_PREFIX + by, partnerId, nowMs, { proxy: { by, name } });
                    await logAudit({ action: 'proxy', loginId: pc.PROXY_LOGIN_PREFIX + by, by, ok: true, note: `${partnerId} · ${str(company.name).slice(0, 40)}` });
                    return json(200, { ok: true, token, hours: pc.PROXY_TTL_SEC / 3600 });
                }
                const permAll = (await store.storeValue('gwPartnerAdminPerm.v1')) || {};
                const myPerm = ((permAll && permAll.users) || {})[by] || {};
                const need = path === '/api/partner-admin/signup-decide' ? 'signups' : 'ids';
                if (!st.admin && myPerm[need] !== true) return json(403, { ok: false, error: need === 'signups' ? '가입 승인 권한이 없습니다. 그룹웨어 관리자에게 파트너센터 권한을 요청해 주세요.' : '파트너센터 아이디 관리 권한이 없습니다. 그룹웨어 관리자에게 파트너센터 권한을 요청해 주세요.' });
                const input = method === 'POST' ? await body() : {};
                // 임시 비밀번호 — 서버가 만들어 바로 암호화하고, 화면에는 이번 한 번만 돌려줍니다 (72시간 · 첫 로그인 때 바꾸게)
                if (path === '/api/partner-admin/temp-password' && method === 'POST') {
                    const loginId = str(input.loginId).toLowerCase();
                    const pw = su.tempPassword();
                    const h = await pc.hashPassword(pw);
                    const a = await updateAccount(loginId, (x) => {
                        Object.assign(x, h); delete x.pw;
                        x.mustChangePw = true; x.tempPwUntil = new Date(nowMs + su.TEMP_HOURS * 3600000).toISOString();
                        x.tempIssuedAt = new Date(nowMs).toISOString(); x.tempIssuedBy = by;
                    });
                    if (!a) return json(404, { ok: false, error: '아이디를 찾을 수 없습니다.' });
                    await store.setStore(su.GUARD_KEY, su.guardClear(await store.storeValue(su.GUARD_KEY), loginId));
                    await logAudit({ action: 'temp-password', loginId, by, ok: true });
                    return json(200, { ok: true, password: pw, account: pc.publicAccount(a), hours: su.TEMP_HOURS });   // 암호값(pwHash · pwSalt)은 돌려주지 않음 (2026-10-28)
                }
                if (path === '/api/partner-admin/unlock' && method === 'POST') {
                    const loginId = str(input.loginId).toLowerCase();
                    await store.setStore(su.GUARD_KEY, su.guardClear(await store.storeValue(su.GUARD_KEY), loginId));
                    await logAudit({ action: 'unlock', loginId, by, ok: true });
                    return json(200, { ok: true });
                }
                if (path === '/api/partner-admin/signup-decide' && method === 'POST') {
                    const sid = str(input.id);
                    const r = input.decision === 'approve'
                        ? await approve(sid, { by, linkCompanyId: str(input.linkCompanyId) })
                        : (input.decision === 'reject' ? await reject(sid, input.reason, by) : { error: '승인 또는 반려를 선택해 주세요.' });
                    return r.error ? json(400, { ok: false, error: r.error }) : json(200, r);
                }
                return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
            }

            // ===== 로그인 없이 — 회원가입 =====
            if (path === '/api/partner/signup/config' && method === 'GET') {
                return json(200, { ok: true, turnstileSiteKey: str(env.TURNSTILE_SITE_KEY), consentVersion: su.CONSENT_VERSION });
            }
            if (path === '/api/partner/signup/parents' && method === 'GET') {
                const kind = str(url.searchParams.get('kind'));
                const q = str(url.searchParams.get('q')).slice(0, 40);
                if (q.replace(/\s+/g, '').length < 2 || !['hq', 'partner'].includes(kind)) return json(200, { ok: true, list: [] });
                const rows = await store.rowsWhere('customers', `data->>kind=eq.${encodeURIComponent(kind)}&limit=2000`);
                return json(200, { ok: true, list: su.parentSearch(rows, kind, q) });
            }
            if (path === '/api/partner/signup' && method === 'POST') {
                const input = await body();
                // 봇 확인 (Cloudflare Turnstile) — 비밀 키가 설정돼 있을 때만
                if (str(env.TURNSTILE_SECRET_KEY)) {
                    const fd = new FormData();
                    fd.append('secret', str(env.TURNSTILE_SECRET_KEY)); fd.append('response', str(input.turnstileToken)); fd.append('remoteip', ip);
                    let okBot = false, codes = [];
                    try {
                        const vr = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
                        const vj = await vr.json();
                        okBot = !!vj.success; codes = Array.isArray(vj['error-codes']) ? vj['error-codes'] : [];
                    } catch (e) { okBot = false; codes = ['fetch-failed']; }
                    if (!okBot) {
                        // 원인을 가릴 수 있게 Cloudflare 가 준 오류 코드를 함께 돌려줍니다 (비밀 값은 들어 있지 않음 · 2026-10-05)
                        console.warn('[signup] Turnstile 실패', codes.join(','), str(input.turnstileToken) ? '토큰 있음' : '토큰 없음');
                        return json(400, { ok: false, botCodes: codes, error: '자동 가입 방지 확인에 실패했습니다. 확인란을 다시 선택해 주세요.' + (codes.length ? ` (${codes.join(', ')})` : '') });
                    }
                }
                const rate = su.rateCheck(await store.storeValue(su.RATE_KEY), ip, nowMs);
                await store.setStore(su.RATE_KEY, rate.rate);
                if (!rate.ok) return json(429, { ok: false, error: '가입 신청 횟수가 제한을 초과했습니다. 1시간 후 다시 시도해 주세요.' });
                const v = await store.storeValues(['gwPartnerAccounts.v1', su.SIGNUP_KEY]);
                const signups = Array.isArray(v[su.SIGNUP_KEY]) ? v[su.SIGNUP_KEY] : [];
                const parentId = str(input.parentId);
                const parent = parentId ? (await store.rowsWhere('customers', `id=eq.${encodeURIComponent(parentId)}`))[0] || null : null;
                const digitsBiz = str(input.businessNo).replace(/\D/g, '');
                let existing = null;
                if (digitsBiz.length === 10) {
                    const fmt = su.bizNoFormat(digitsBiz);
                    existing = (await store.rowsWhere('customers', `biz_no=in.(${encodeURIComponent('"' + fmt + '","' + digitsBiz + '"')})&limit=1`))[0] || null;
                }
                const r = su.validateSignup(input, { accounts: v['gwPartnerAccounts.v1'], signups, parent, existing, nowMs, ip });
                if (r.error) return json(400, { ok: false, error: r.error });
                Object.assign(r.rec, await pc.hashPassword(String(input.pw)));
                const fresh = (await store.storeValue(su.SIGNUP_KEY)) || [];
                const list = Array.isArray(fresh) ? fresh : [];
                r.rec.id = su.nextSignupId(list);
                await store.setStore(su.SIGNUP_KEY, list.concat([r.rec]));
                await logAudit({ action: 'signup', loginId: r.rec.loginId, ok: true, note: `${r.rec.id} · ${r.rec.company.name}` });
                return json(200, { ok: true, id: r.rec.id });
            }

            // ===== 로그인 =====
            if (path === '/api/partner/login' && method === 'POST') {
                const input = await body();
                const loginId = str(input.loginId).toLowerCase();
                const pw = input.pw === undefined || input.pw === null ? '' : String(input.pw);
                const guard = await store.storeValue(su.GUARD_KEY);
                const g = su.guardState(guard, loginId, nowMs);
                if (loginId && g.locked) {
                    await logAudit({ action: 'login', loginId, ok: false, note: '잠김' });
                    return json(200, { ok: false, locked: true, error: `비밀번호를 ${su.LOCK_FAILS}회 잘못 입력하여 계정이 잠겼습니다. ${Math.ceil((g.until - nowMs) / 60000)}분 후 다시 시도하거나 킹오더브라더스 담당자에게 잠금 해제를 요청해 주세요.` });
                }
                const f = loginId && pw ? await pc.resolvePartner(partnerIo(store), loginId) : null;
                const chk = f ? await pc.checkPassword(f.acct, pw) : { ok: false };
                if (!chk.ok) {
                    // 아직 승인 전인 회원가입 아이디면 그렇게 알려 줍니다 (비밀번호가 맞을 때만 — 남의 신청 여부를 떠보지 못하게)
                    if (!f && loginId && pw) {
                        const sl = (await store.storeValue(su.SIGNUP_KEY)) || [];
                        const mine = (Array.isArray(sl) ? sl : []).filter(x => x && x.loginId === loginId).pop();
                        if (mine && mine.status === 'pending' && mine.pwHash && (await pc.checkPassword(mine, pw)).ok) return json(200, { ok: false, pending: true, error: '가입 승인 대기 중입니다. 승인 후 이 아이디로 로그인할 수 있습니다.' });
                        if (mine && mine.status === 'rejected') return json(200, { ok: false, error: '가입 신청이 반려되었습니다' + (mine.reason ? ` (사유: ${mine.reason})` : '') + '. 다시 신청하거나 킹오더브라더스 담당자에게 문의해 주세요.' });
                    }
                    if (f) {
                        const r = su.guardFail(guard, loginId, nowMs);
                        await store.setStore(su.GUARD_KEY, r.guard);
                        await logAudit({ action: 'login', loginId, ok: false, note: `${r.fails}번째 실패${r.locked ? ' · 잠금' : ''}` });
                        if (r.locked) return json(200, { ok: false, locked: true, error: `비밀번호를 ${su.LOCK_FAILS}회 잘못 입력하여 ${su.LOCK_MINUTES}분 동안 계정이 잠겼습니다.` });
                        return json(200, { ok: false, error: `아이디 또는 비밀번호가 일치하지 않습니다. (${r.fails}/${su.LOCK_FAILS}, ${su.LOCK_FAILS}회 실패 시 ${su.LOCK_MINUTES}분간 잠금)` });
                    }
                    return json(200, { ok: false, error: '아이디 또는 비밀번호가 일치하지 않습니다.' });
                }
                if (f.acct.active === false) return json(200, { ok: false, error: '사용이 중지된 아이디입니다. 킹오더브라더스 담당자에게 문의해 주세요.' });
                // 업체 통합 (2026-10-05) — 업체 관리에서 업체가 지워졌으면 아이디도 쓸 수 없습니다
                if (f.missing) return json(200, { ok: false, error: '이 아이디의 업체가 등록되어 있지 않습니다. 킹오더브라더스 담당자에게 문의해 주세요.' });
                if (f.acct.mustChangePw && f.acct.tempPwUntil && Date.parse(f.acct.tempPwUntil) < nowMs) {
                    await logAudit({ action: 'login', loginId, ok: false, note: '임시 비밀번호 기간 지남' });
                    return json(200, { ok: false, error: `임시 비밀번호의 사용 기간(${su.TEMP_HOURS}시간)이 만료되었습니다. 킹오더브라더스 담당자에게 새 임시 비밀번호를 요청해 주세요.` });
                }
                if (g.fails) await store.setStore(su.GUARD_KEY, su.guardClear(guard, loginId));
                if (chk.needUpgrade) {
                    // 예전 평문 · 1만 회 비밀번호 — 이번에 10만 회 암호화로 바꿔 둡니다
                    try { const h = await pc.hashPassword(pw); await updateAccount(loginId, (a) => { Object.assign(a, h); delete a.pw; }); }
                    catch (e) { console.error('[partner] 비밀번호 암호화 저장 실패', e && e.message); }
                }
                await logAudit({ action: 'login', loginId, ok: true });
                const token = await pc.makeToken(secret, f.acct.loginId, f.acct.partnerId);
                return json(200, { ok: true, token, session: { loginId: f.acct.loginId, partnerId: f.acct.partnerId, partnerName: f.me.partnerName, mustChangePw: f.acct.mustChangePw === true } });
            }

            // ===== 로그인한 파트너 =====
            const isBoot = path === '/api/partner/boot' && method === 'GET';
            const t = await pc.readToken(secret, str(request.headers.get('Authorization')).replace(/^Bearer\s+/i, ''));
            const rp = !t ? null : t.proxyBy ? await pc.resolveProxy(partnerIo(store), t, { withShops: isBoot })
                : await pc.resolvePartner(partnerIo(store), t.loginId, { withShops: isBoot });
            if (!rp || rp.missing || rp.acct.active === false || rp.acct.partnerId !== t.partnerId) return json(401, { ok: false, error: t && t.proxyBy ? '대리 접수 시간이 끝났습니다. 그룹웨어에서 다시 열어 주세요.' : '다시 로그인해 주세요.' });
            const me = rp.me;
            const session = { loginId: me.loginId, partnerId: me.partnerId, partnerName: me.partnerName, mustChangePw: me.mustChangePw };
            if (me.proxyBy) {
                // 대리 접수 세션 — 직원이 아직 재직 중인지 매번 확인하고, 비밀번호 · 가입 승인 같은 계정 일은 막습니다
                const users = (await store.storeValue('gwUsers.v1')) || [];
                const staff = (Array.isArray(users) ? users : []).find(u => str(u.email).toLowerCase() === str(me.proxyBy).toLowerCase() && u.resigned !== true);
                if (!staff) return json(401, { ok: false, error: '대리 접수 권한이 없습니다. 그룹웨어에서 다시 열어 주세요.' });
                if (path === '/api/partner/password' || path === '/api/partner/signup-decide') return json(403, { ok: false, error: '대리 접수 중에는 사용할 수 없습니다.' });
                session.proxyName = me.proxyName; session.proxyBy = me.proxyBy;
            }
            // 비밀번호 바꾸기 (S3 · S4) — 임시 비밀번호로 들어온 사람도 이것만은 됩니다
            if (path === '/api/partner/password' && method === 'POST') {
                const input = await body();
                const cur = String(input.current === undefined ? '' : input.current), next = String(input.next === undefined ? '' : input.next);
                if (!(await pc.checkPassword(rp.acct, cur)).ok) {
                    await logAudit({ action: 'password-change', loginId: me.loginId, ok: false, note: '지금 비밀번호 틀림' });
                    return json(400, { ok: false, error: '현재 비밀번호가 일치하지 않습니다.' });
                }
                const err = su.passwordProblem(next, me.loginId);
                if (err) return json(400, { ok: false, error: err });
                if (cur === next) return json(400, { ok: false, error: '현재 비밀번호와 다른 비밀번호를 입력해 주세요.' });
                const h = await pc.hashPassword(next);
                await updateAccount(me.loginId, (a) => { Object.assign(a, h); delete a.pw; a.mustChangePw = false; delete a.tempPwUntil; a.pwChangedAt = new Date(nowMs).toISOString(); });
                await logAudit({ action: 'password-change', loginId: me.loginId, by: me.loginId, ok: true });
                return json(200, { ok: true });
            }
            // 임시 비밀번호로 들어왔으면 바꾸기 전에는 다른 일을 못 합니다 (S4)
            if (me.mustChangePw) return json(403, { ok: false, mustChange: true, session, error: '임시 비밀번호로 로그인했습니다. 새 비밀번호로 변경해 주세요.' });
            // 상위업체 승인 — 전체 스위치 · 업체 설정 · 업체관리자 아이디가 모두 켜져 있을 때만
            const pv = await store.storeValues([su.POLICY_KEY, 'gwUsers.v1']);
            const staff = Array.isArray(pv['gwUsers.v1']) ? pv['gwUsers.v1'] : [];
            // 스위치 · 업체 체크를 켠 사람이 지금도 그룹웨어 관리자인가 (requireAdmin 과 같은 기준)
            const isAdminEmail = (email) => { const e = str(email).toLowerCase(); const u = e && staff.find(x => str(x.email).toLowerCase() === e);
                                              return recIsAdmin(u); };
            const canApprove = su.parentMayApprove(pv[su.POLICY_KEY], me.company, rp.acct, isAdminEmail);
            if (isBoot) {
                const v = await store.storeValues(pc.ALL_KEYS.concat([su.SIGNUP_KEY]));
                if (canApprove) me.shopSignups = su.parentSignupView(v[su.SIGNUP_KEY], me.partnerId);
                const view = pc.partnerView(v, me);
                // 발주 장비 목록 — 그 계정 단가만 (2026-10-07). 못 읽어도 다른 자료는 그대로 내려 줍니다
                try {
                    // 프랜차이즈 본사 · 가맹점은 그 브랜드의 사전 협의 장비단가를 씁니다 (영업본부 보완 2026-10-30) — 브랜드가 없으면 공급 단가표
                    const fr = (me.kind === 'hq' || me.kind === 'franchise' || ['hq', 'franchise'].includes(str((me.company || {}).custType)))
                        ? pc.franchisePriceView(await store.storeValue(pc.FRANCHISE_PRICE_KEY), me.company) : null;
                    view['gwPartnerPriceItems.v1'] = fr && fr.length ? fr : pc.partnerPriceView(await store.rowsWhere('price_book', 'limit=5000'), me.company, me.partnerId);
                }
                catch (e) { console.error('[partner] 공급 단가표 읽기 실패', e && e.message); view['gwPartnerPriceItems.v1'] = []; }
                return json(200, { ok: true, session, store: view });
            }
            if (path === '/api/partner/signup-decide' && method === 'POST') {
                if (!canApprove) return json(403, { ok: false, error: '가입 승인 권한이 없습니다.' });
                const input = await body();
                const sl = (await store.storeValue(su.SIGNUP_KEY)) || [];
                const rec = (Array.isArray(sl) ? sl : []).find(x => x && x.id === str(input.id));
                if (!rec || str(rec.parentId) !== str(me.partnerId)) return json(403, { ok: false, error: '우리 업체 소속 신청이 아닙니다.' });
                const by = 'partner:' + me.loginId;
                // 상위업체가 승인하면 그 업체 아래에만 · 유형도 신청 그대로 (기존 업체 연결은 같은 소속일 때만)
                const r = input.decision === 'approve'
                    ? await approve(rec.id, { by, linkCompanyId: rec.existingCompanyId || '', parentOnly: true })
                    : (input.decision === 'reject' ? await reject(rec.id, input.reason, by, me.partnerId) : { error: '승인 또는 반려를 선택해 주세요.' });
                return r.error ? json(400, { ok: false, error: r.error }) : json(200, r);
            }
            if (path === '/api/partner/save' && method === 'POST') {
                const input = await body();
                const key = str(input.key);
                if (!pc.WRITE_KEYS.includes(key)) return json(403, { ok: false, error: '저장할 수 없는 데이터입니다.' });
                const cur = await store.storeValue(key);
                const r = pc.applyPartnerWrite(key, cur, input.upserts, input.removes, me);
                await store.setStore(key, r.list);
                // 외주업체가 새로 넣은 인바운드 건 → 직원에게 알림함 · 푸시로 (2026-11-19)
                if (key === 'gwInboundRecords.v1') {
                    const before = new Set(((cur && cur.records) || []).map(x => x && x.id));
                    const fresh = ((r.list && r.list.records) || []).filter(x => x && x.id && !before.has(x.id));
                    if (fresh.length) {
                        const job = notifyInboundAdded(env, fresh).catch(e => console.error('[인바운드 알림] 실패', e && e.message));
                        if (typeof context.waitUntil === 'function') context.waitUntil(job); else await job;
                    }
                }
                const view = pc.partnerView({ [key]: r.list }, me)[key];
                return json(200, { ok: true, value: view, renamed: r.renamed, rejected: r.rejected });
            }
            return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
        }

        // ---------- 로그인 계정 ----------
        if (path.startsWith('/api/auth/')) {
            const auth = authAdmin(env);
            if (path === '/api/auth/status' && method === 'GET') {
                return json(200, { ok: true, empty: await auth.isEmpty() });
            }
            if (path === '/api/auth/lookup' && method === 'POST') {
                // 로그인 창의 아이디 → 이메일 (2026-09-28)
                // 직원 목록(gwUsers.v1)을 로그인 전 브라우저에 내려보내지 않기 위해 서버가 대신 찾습니다.
                // 이메일 앞부분만 넣어도 되고('sales.lee'), 겹치면 전체 주소를 넣어 달라고만 합니다(목록은 알려 주지 않음).
                const input = await body();
                const typed = str(input.id).toLowerCase();
                if (!typed) return bad('아이디를 입력해 주세요.');
                const users = (await store.storeValue('gwUsers.v1')) || [];
                const list = Array.isArray(users) ? users : [];
                const localPart = (v) => str(v).toLowerCase().split('@')[0];
                const hits = typed.includes('@')
                    ? list.filter(u => str(u.email).toLowerCase() === typed)
                    : list.filter(u => localPart(u.email) === typed);
                if (hits.length > 1) return json(200, { ok: false, error: `'${typed}' 로 시작하는 계정이 ${hits.length}개 있습니다. 이메일 전체를 입력해 주세요.` });
                if (!hits.length) return json(200, { ok: false, error: '등록되지 않은 계정입니다. 관리자에게 계정 발급을 요청해 주세요.' });
                if (hits[0].resigned === true) return json(200, { ok: false, error: '퇴사 처리된 계정입니다. 로그인할 수 없습니다.' });   // 2026-10-19
                return json(200, { ok: true, email: str(hits[0].email).toLowerCase() });
            }
            if (path === '/api/auth/bootstrap' && method === 'POST') {
                // 계정이 하나도 없을 때 한 번만 — 화면의 관리자(gwUsers.v1 의 dept 'admin') 이메일로 첫 계정을 만듭니다
                const input = await body();
                const email = str(input.email).toLowerCase();
                if (!validEmail(email)) return bad('이메일 형식이 아닙니다.');
                if (!(await auth.isEmpty())) return json(409, { ok: false, error: '초기 설정이 이미 완료되었습니다. 로그인해 주세요.' });
                const users = (await store.storeValue('gwUsers.v1')) || [];
                let rec = (Array.isArray(users) ? users : []).find(u => str(u.email).toLowerCase() === email);
                // 완전히 새 환경(운영 첫 설정 등) — 직원 목록이 서버에 아직 없습니다. 화면은 로그인 전에는 저장하지 않으므로
                // 여기서 관리자 한 명짜리 목록을 만들어 둡니다 (2026-09-28 검토: 없으면 첫 계정을 영영 못 만듦)
                if (!rec && !(Array.isArray(users) && users.length)) {
                    rec = { id: 'u1', name: str(input.name) || '관리자', dept: 'admin', team: '', rank: '관리자', email, groupId: 'admin', level: 'admin',
                            duty: '시스템 관리', phone: '', mobile: '', birthday: '', joinedAt: '', note: '처음 설정에서 만든 관리자 계정' };
                    await store.setStore('gwUsers.v1', [rec]);
                }
                if (!rec || rec.groupId !== 'admin') return json(403, { ok: false, error: '초기 설정에는 관리자 그룹 계정의 이메일만 사용할 수 있습니다.' });
                const password = tempPassword();
                await auth.call('POST', '/admin/users', { email, password, email_confirm: true, user_metadata: { name: str(rec.name), must_change_password: true } });
                return json(200, { ok: true, password });
            }
            // 모든 직원의 마지막 로그인 시각 — 사용자 관리 표용 (2026-09-29 · 관리자만)
            //   Supabase Auth 의 last_sign_in_at = 아이디 · 비밀번호로 실제 로그인한 때 (자동 로그인 유지 중에는 바뀌지 않습니다)
            if (path === '/api/auth/logins' && method === 'GET') {
                const ad = await requireAdmin(env, store, request);
                if (ad.error) return ad.error;
                const out = {};
                for (let page = 1; page <= 25; page++) {
                    const r = await auth.call('GET', `/admin/users?page=${page}&per_page=200`);
                    const list = (r && r.users) || [];
                    list.forEach(u => { if (u.email) out[str(u.email).toLowerCase()] = { lastSignIn: u.last_sign_in_at || '', createdAt: u.created_at || '' }; });
                    if (list.length < 200) break;
                }
                return json(200, { ok: true, logins: out });
            }
            if (path === '/api/auth/users') {
                // 관리자 그룹(gwUsers.v1 의 groupId 'admin') 으로 로그인한 사람만
                const me = await auth.whoami(request);
                if (!me) return json(401, { ok: false, error: '로그인이 필요합니다.' });
                const users = (await store.storeValue('gwUsers.v1')) || [];
                const meRec = (Array.isArray(users) ? users : []).find(u => str(u.email).toLowerCase() === str(me.email).toLowerCase() && u.resigned !== true);
                // 관리자 그룹, 소속 없는 관리자 계정(dept 'admin'), 직책 관리자, 겸직 관리자(isAdmin) 모두 됩니다 (2026-09-21)
                const meAdmin = recIsAdmin(meRec);
                if (!meAdmin) return json(403, { ok: false, error: '관리자만 계정을 관리할 수 있습니다.' });

                const input = await body();
                const email = str(input.email).toLowerCase();
                if (!validEmail(email)) return bad('이메일 형식이 아닙니다.');
                const existing = await auth.findByEmail(email);

                if (method === 'POST') {
                    // 만들기 — 이미 있으면 임시 비밀번호로 초기화 (비밀번호 초기화 버튼도 이 길을 씁니다)
                    const password = tempPassword();
                    const meta = Object.assign({}, existing ? existing.user_metadata : {}, { name: str(input.name), must_change_password: true });
                    if (existing) await auth.call('PUT', `/admin/users/${existing.id}`, { password, email_confirm: true, user_metadata: meta });
                    else await auth.call('POST', '/admin/users', { email, password, email_confirm: true, user_metadata: meta });
                    return json(200, { ok: true, password, created: !existing });
                }
                if (method === 'PATCH') {
                    if (!existing) return json(200, { ok: true, existed: false });   // 아직 비밀번호를 발급하지 않은 계정 — 바꿀 것이 없습니다
                    const newEmail = str(input.newEmail).toLowerCase();
                    const patch = {};
                    if (input.name !== undefined) patch.user_metadata = Object.assign({}, existing.user_metadata, { name: str(input.name) });
                    // 퇴사 · 복직 (2026-10-19) — 로그인 계정을 중지(ban) · 재개합니다. 계정과 자료는 지우지 않습니다.
                    if (typeof input.active === 'boolean') {
                        if (!input.active && str(me.email).toLowerCase() === email) return bad('현재 로그인한 본인 계정은 중지할 수 없습니다.');
                        patch.ban_duration = input.active ? 'none' : '876000h';
                    }
                    if (newEmail && newEmail !== email) {
                        if (!validEmail(newEmail)) return bad('새 이메일 형식이 아닙니다.');
                        if (await auth.findByEmail(newEmail)) return bad('이미 다른 계정에서 사용 중인 이메일입니다.');
                        patch.email = newEmail; patch.email_confirm = true;
                    }
                    await auth.call('PUT', `/admin/users/${existing.id}`, patch);
                    return json(200, { ok: true, existed: true });
                }
                if (method === 'DELETE') {
                    if (str(me.email).toLowerCase() === email) return bad('현재 로그인한 본인 계정은 삭제할 수 없습니다.');
                    if (existing) await auth.call('DELETE', `/admin/users/${existing.id}`);
                    return json(200, { ok: true, existed: !!existing });
                }
            }
            return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
        }

        // ---------- 구글 캘린더 연동 (2026-09-23) ----------
        if (path.startsWith('/api/calendar/')) {
            const g = gcal.gcalStore(env);

            // 구글이 허용을 마치고 되돌아오는 곳 — 로그인 토큰이 없으므로 state 로 확인합니다
            if (path === '/api/calendar/callback' && method === 'GET') {
                const page = (title, msg, ok) => new Response(
                    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${title}</title>` +
                    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
                    `<style>body{font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;padding:40px;text-align:center;color:#1f2937}` +
                    `h1{font-size:20px;margin:0 0 12px}p{color:#6b7280;line-height:1.7}` +
                    `.m{font-size:48px}b{color:${ok ? '#059669' : '#dc2626'}}</style></head>` +
                    `<body><div class="m">${ok ? '&#9989;' : '&#9888;&#65039;'}</div><h1><b>${title}</b></h1><p>${msg}</p>` +
                    `<p><button onclick="window.close()" style="padding:10px 20px;font-size:15px;border:1px solid #d1d5db;border-radius:8px;background:#fff;cursor:pointer">창 닫기</button></p>` +
                    `</body></html>`,
                    { status: ok ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

                const err = url.searchParams.get('error');
                if (err) return page('연결에 실패했습니다', `구글에서 권한이 거부되었습니다 (${escapeForHtml(err)}). 그룹웨어에서 다시 시도해 주세요.`, false);
                const code = str(url.searchParams.get('code'));
                const state = str(url.searchParams.get('state'));
                if (!code || !state) return page('연결에 실패했습니다', '필수 값이 전달되지 않았습니다. 그룹웨어에서 다시 시도해 주세요.', false);

                const saved = await g.takeState();
                if (!saved || saved.refresh_token !== state) return page('연결에 실패했습니다', '연결 요청을 확인할 수 없습니다. 그룹웨어에서 다시 시도해 주세요.', false);
                if (Date.now() - new Date(saved.connected_at).getTime() > 10 * 60 * 1000) return page('요청 시간이 만료되었습니다', '연결 요청은 10분 이내에 완료해야 합니다. 그룹웨어에서 다시 시도해 주세요.', false);

                let tok;
                try { tok = await gcal.exchangeCode(env, gcal.redirectUriOf(request), code); }
                catch (e) { return page('연결에 실패했습니다', escapeForHtml(e.message), false); }
                if (!tok.refresh_token) return page('연결에 실패했습니다', '구글에서 갱신 토큰(refresh token)이 발급되지 않았습니다. 구글 계정 › 보안 › 서드파티 앱에서 이 앱의 권한을 삭제한 후 다시 시도해 주세요.', false);

                // 어느 계정으로 허용했는지 확인합니다
                let who = '';
                try {
                    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } });
                    if (r.ok) who = str((await r.json()).email);
                } catch (e) { /* 주소를 못 읽어도 연결 자체는 됩니다 */ }

                await g.saveAccount({ google_email: who, refresh_token: tok.refresh_token, scope: str(tok.scope), connected_by: str(saved.connected_by), connected_at: new Date().toISOString(), last_error: null });
                gcal.forgetToken();
                return page('구글 캘린더에 연결되었습니다', `${escapeForHtml(who || '구글 계정')}(으)로 연결되었습니다. 이 창을 닫고 그룹웨어로 돌아가 주세요.`, true);
            }

            // 보내기 — 관리자만이 아니라 **로그인한 사람이면** 됩니다. 일정을 저장한 직후 화면이 부릅니다.
            // 누가 부르든 하는 일은 같습니다(지난번 이후 바뀐 일정을 전부 훑어 보냅니다).
            // 한꺼번에 맞추기 — 일정 화면을 보고 있는 브라우저도 1분마다 부릅니다.
            // 서버의 예약 실행이 꺼져 있어도 누군가 그룹웨어를 보고 있으면 맞춰집니다.
            // 관리자의 [지금 맞추기] 는 기다리지 않도록 force 로 부릅니다.
            if (path === '/api/calendar/sync' && method === 'POST') {
                const me = await authAdmin(env).whoami(request);
                if (!me) return json(401, { ok: false, error: '로그인이 필요합니다.' });
                const input = await body();
                try { return json(200, Object.assign({ ok: true }, await gcal.syncBoth(env, { minGapMs: input.force ? 0 : gcal.BROWSER_SYNC_GAP_MS, source: input.force ? 'admin' : 'browser' }))); }
                catch (e) {
                    if (e.code === 'not-connected') return json(409, { ok: false, error: '먼저 [구글 캘린더 연결]을 클릭해 주세요.' });
                    return json(500, { ok: false, error: e.message });
                }
            }

            if (path === '/api/calendar/push' && method === 'POST') {
                const me = await authAdmin(env).whoami(request);
                if (!me) return json(401, { ok: false, error: '로그인이 필요합니다.' });
                try {
                    const ctx = await gcal.buildContext(env, g);
                    return json(200, { ok: true, push: await gcal.syncPush(env, g, ctx) });
                } catch (e) {
                    if (e.code === 'not-connected') return json(200, { ok: true, skipped: '구글 계정이 연결되지 않았습니다.' });
                    return json(500, { ok: false, error: e.message });
                }
            }

            // 여기부터는 관리자만
            const who = await requireAdmin(env, store, request);
            if (who.error) return who.error;

            // 지금 상태 — 연결 여부 · 캘린더 몇 개 준비됐는지 · 구글 주소가 없는 직원
            if (path === '/api/calendar/status' && method === 'GET') {
                let acc = await g.account();
                if (acc && acc.refresh_token && !str(acc.google_email)) {
                    try { const em = await gcal.connectedEmail(env, g); if (em) { await g.saveAccount({ google_email: em }); acc.google_email = em; } }
                    catch (e) { /* 못 읽어도 연결 자체는 쓸 수 있습니다 */ }
                }
                const cals = (await g.calendars()) || [];
                const plan = calendarPlan(who.users, (await store.storeValue('gwOrgDepts.v1')) || [], env);
                const madeKeys = new Set(cals.filter(c => c.google_calendar_id).map(c => c.key));
                const labelOf = new Map(cals.map(c => [c.key, str(c.label)]));
                return json(200, {
                    ok: true,
                    configured: !!str(env.GOOGLE_CLIENT_ID),
                    connected: !!(acc && acc.refresh_token),
                    googleEmail: acc ? str(acc.google_email) : '',
                    connectedAt: acc ? acc.connected_at : null,
                    lastError: acc ? acc.last_error : null,
                    timing: await (async () => { try { const t = await g.syncState('__timing_max'); return t && t.sync_token ? Object.assign(JSON.parse(t.sync_token), { at: t.last_sync_at }) : null; } catch (e) { return null; } })(),
                    calendars: cals.map(c => ({ key: c.key, kind: c.kind, label: c.label, ready: !!c.google_calendar_id, shareState: c.share_state, error: c.last_error })),
                    planned: plan.wanted.length,
                    ready: plan.wanted.filter(w => madeKeys.has(w.key)).length,
                    // 이미 만들었지만 구글 이름이 그룹웨어 이름과 다른 캘린더 수 — [구글 캘린더 준비] 를 누르면 맞춥니다
                    renameNeeded: plan.wanted.filter(w => madeKeys.has(w.key) && labelOf.get(w.key) !== w.label).length,
                    missingGoogle: plan.missingGoogle
                });
            }

            // 연결 시작 — 허용 화면 주소를 만들어 돌려줍니다 (화면이 새 창으로 엽니다)
            if (path === '/api/calendar/connect' && method === 'POST') {
                if (!str(env.GOOGLE_CLIENT_ID) || !str(env.GOOGLE_CLIENT_SECRET)) {
                    return json(500, { ok: false, error: 'GOOGLE_CLIENT_ID · GOOGLE_CLIENT_SECRET 환경변수가 설정되지 않았습니다. Cloudflare 설정에 등록해 주세요.' });
                }
                const state = crypto.randomUUID();
                await g.saveState(state, str(who.me.email));
                return json(200, { ok: true, url: gcal.oauthUrl(env, gcal.redirectUriOf(request), state), redirectUri: gcal.redirectUriOf(request) });
            }

            // 연결 끊기 — 증서만 지웁니다. 구글에 만든 캘린더와 일정은 그대로 둡니다.
            if (path === '/api/calendar/disconnect' && method === 'POST') {
                await g.clearAccount();
                gcal.forgetToken();
                return json(200, { ok: true });
            }

            // 캘린더 만들기 · 직원에게 공유하기 — 한 번에 다 하지 않고 나눠서 합니다
            if (path === '/api/calendar/setup' && method === 'POST') {
                const input = await body();
                // Cloudflare 는 요청 한 번에 바깥 호출(subrequest)을 50번까지만 허용합니다(무료 요금제).
                // 구글 호출뿐 아니라 Supabase 저장도 하나씩 세고, 앞의 로그인 확인 · 목록 읽기 몫(약 6번)을 남겨 36 까지만 씁니다.
                // 남은 일은 remaining 으로 돌려주고 화면이 저절로 다시 부릅니다 (2026-10-12 — dev 캘린더 19개 이름 바꾸다 한도 초과)
                const budget = Math.min(Math.max(parseInt(input.limit, 10) || 30, 1), 36);
                const depts = (await store.storeValue('gwOrgDepts.v1')) || [];
                const plan = calendarPlan(who.users, depts, env);
                const existing = new Map(((await g.calendars()) || []).map(c => [c.key, c]));

                const made = [], renamed = [], shared = [], unshared = [], failed = [];
                let used = 0, remaining = 0, next = null;
                // 어디서부터 이어서 할지 (화면이 앞 응답의 next 를 돌려줍니다). 매번 처음부터 훑으면
                // 이미 끝난 앞쪽 캘린더의 공유 확인에 한도를 다 써서 뒤쪽에 영영 닿지 못합니다 (2026-10-12 시험에서 확인)
                const start = Math.min(Math.max(parseInt(input.from, 10) || 0, 0), plan.wanted.length);

                for (let i = start; i < plan.wanted.length; i++) {
                    const want = plan.wanted[i];
                    if (used >= budget) { next = i; remaining = plan.wanted.length - i; break; }
                    let row = existing.get(want.key);
                    let cut = false;                       // 이 캘린더의 공유를 다 못 하고 한도에 닿음 — 다음에 이 캘린더부터
                    try {
                        if (!row || !row.google_calendar_id) {
                            const cal = await gcal.createCalendar(env, g, want.label, '킹오더브라더스 그룹웨어에서 관리하는 캘린더입니다. 그룹웨어 일정캘린더와 양방향으로 동기화됩니다.');
                            used++;
                            row = { key: want.key, kind: want.kind, label: want.label, dept: want.dept || null, member_email: want.member || null, google_calendar_id: cal.id, share_state: 'none', last_error: null };
                            await g.saveCalendar(row);
                            used++;
                            existing.set(want.key, row);
                            made.push({ key: want.key, label: want.label });
                        } else if (str(row.label) !== want.label && used < budget) {
                            // 이미 있는 캘린더 — 이름이 바뀌었으면(옛 '킹오더 …' 이름 · 부서명 · 직원 이름 변경) 구글 쪽 이름도 맞춥니다
                            await gcal.renameCalendar(env, g, row.google_calendar_id, want.label);
                            used++;
                            await g.patchCalendar(want.key, { label: want.label });
                            used++;
                            row = Object.assign({}, row, { label: want.label });
                            existing.set(want.key, row);
                            renamed.push({ key: want.key, label: want.label });
                        }
                        // 공유 — 이미 공유된 사람은 건너뜁니다
                        if (used < budget && (want.shareTo.length || (want.revoke || []).length)) {
                            const acl = await gcal.listAcl(env, g, row.google_calendar_id);
                            used++;
                            const have = new Set(((acl && acl.items) || []).map(i => str(i.scope && i.scope.value).toLowerCase()));
                            // 퇴사자 공유 해제 (2026-10-19)
                            for (const em of (want.revoke || [])) {
                                if (!have.has(em.toLowerCase())) continue;
                                if (used >= budget) { cut = true; break; }
                                await gcal.unshareCalendar(env, g, row.google_calendar_id, em);
                                used++;
                                unshared.push({ key: want.key, email: em });
                            }
                            for (const em of (cut ? [] : want.shareTo)) {
                                if (have.has(em.toLowerCase())) continue;
                                if (used >= budget) { cut = true; break; }
                                await gcal.shareCalendar(env, g, row.google_calendar_id, em, 'writer');
                                used++;
                                shared.push({ key: want.key, email: em });
                            }
                            if (!cut) { await g.patchCalendar(want.key, { share_state: 'ok', last_error: null }); used++; }
                        } else if (want.shareTo.length || (want.revoke || []).length) {
                            cut = true;                    // 공유 확인을 못 했습니다 — 다음에 이 캘린더부터
                        }
                    } catch (e) {
                        if (e.code === 'not-connected') return json(409, { ok: false, error: '먼저 [구글 캘린더 연결]을 클릭해 주세요.' });
                        failed.push({ key: want.key, error: e.message });
                        used += 2;                                // 실패한 구글 호출 + 아래 오류 기록
                        // 이미 있는 줄은 오류만 적습니다 — 이름까지 덮으면 구글 이름을 못 바꿨는데도 바뀐 것으로 남습니다
                        try {
                            if (existing.has(want.key)) await g.patchCalendar(want.key, { last_error: e.message });
                            else await g.saveCalendar({ key: want.key, kind: want.kind, label: want.label, last_error: e.message });
                        } catch (e2) { /* 기록 실패는 넘어갑니다 */ }
                    }
                    if (cut) { next = i; remaining = plan.wanted.length - i; break; }
                }
                return json(200, { ok: true, made, renamed, shared, unshared, failed, remaining, next, total: plan.wanted.length, missingGoogle: plan.missingGoogle, done: remaining === 0 && !failed.length });
            }

            // 받아오기 — 관리자가 손으로 확인할 때 씁니다
            if (path === '/api/calendar/pull' && method === 'POST') {
                try {
                    const ctx = await gcal.buildContext(env, g);
                    return json(200, { ok: true, pull: await gcal.syncPull(env, g, ctx) });
                } catch (e) {
                    if (e.code === 'not-connected') return json(409, { ok: false, error: '먼저 [구글 캘린더 연결]을 클릭해 주세요.' });
                    return json(500, { ok: false, error: e.message });
                }
            }

            return json(404, { ok: false, error: '존재하지 않는 경로입니다: ' + path });
        }

        // ---------- 법인차량 · 운행일지 — 로그인한 직원만 (2026-09-28 · 4단계) ----------
        //   · 운전자(일반 직원)는 **자기 이름으로만** 예약 · 운행일지 · 반납 요청을 합니다(이름은 로그인한 사람으로 서버가 적음)
        //   · 승인 · 차키 전달 · 반납 확인은 차량 담당(예약관리 권한) · 관리자만. 취소는 신청한 본인도.
        let staff = null;
        if (['/api/vehicles', '/api/drivers', '/api/reservations', '/api/reservations/action', '/api/vehicle-logs', '/api/vehicle-logs/complete'].includes(path)) {
            staff = await requireStaff(env, store, request);
            if (staff.error) return staff.error;
        }
        const carManager = () => staff && staff.can(['data-admin', 'management-vehicle-reserve', 'management-vehicle', 'management-work-center']);
        if (path === '/api/vehicles' && method === 'GET') {
            const list = (await store.storeValue('gwVehicles.v1')) || [];
            // 화면(법인차량관리)이 쓰는 모양 그대로 — 모바일은 plate · model 로 표시합니다
            return json(200, { vehicles: (Array.isArray(list) ? list : []).filter(v => !v.status || v.status === '운행가능').map(v => ({ id: v.id, plate: v.plate, model: v.model, label: `${v.plate || ''} (${v.model || ''})` })) });   // 화면의 vehicleLabel() 과 같은 모양
        }
        if (path === '/api/drivers' && method === 'GET') {
            if (str(url.searchParams.get('reservedOnly'))) {
                const reserves = await store.rows('vehicle_reservations');
                return json(200, { drivers: [...new Set(reserves.filter(r => r.status !== '취소' && r.applicant).map(r => r.applicant))] });
            }
            const users = (await store.storeValue('gwUsers.v1')) || [];
            return json(200, { drivers: (Array.isArray(users) ? users : []).map(u => u.name).filter(Boolean) });
        }
        // 법인차량 예약 · 운행일지 고치기 · 지우기 (2026-09-28)
        //   예전에는 서버에 이 길이 없어 화면에서만 바뀌고 새로 불러오면 되돌아갔습니다.
        //   고치기: 관리자 · 전체 자료 권한 · 그 화면 권한(예약관리 / 운행내역). 지우기: 관리자 · 전체 자료 권한만.
        // 차량번호 · 모델을 바꾸면 기존 예약 · 운행내역의 차량 이름도 한 번에 (2026-09-29 — 예전엔 화면에서만 바뀌어 새로고침하면 옛 이름으로 돌아가 차량과 끊겼음)
        if (path === '/api/vehicles/rename' && method === 'POST') {
            const gate = await requirePerm(env, store, request, ['data-admin', 'management-vehicle', 'management-vehicle-reserve']);
            if (gate.error) return gate.error;
            const input = await body();
            const from = str(input.from), to = str(input.to);
            if (!from || !to || from === to) return bad('변경할 차량 이름이 필요합니다.');
            let changed = 0;
            for (const table of ['vehicle_reservations', 'vehicle_logs']) {
                for (const row of await store.rows(table)) {
                    if (row.vehicle !== from) continue;
                    const { id, ...data } = row;
                    data.vehicle = to;
                    await store.upsert(table, id, data);
                    changed++;
                }
            }
            return json(200, { ok: true, changed });
        }
        if ((path === '/api/reservations' || path === '/api/vehicle-logs') && (method === 'PATCH' || method === 'DELETE')) {
            const isRes = path === '/api/reservations';
            const perms = method === 'DELETE' ? ['data-admin'] : ['data-admin', isRes ? 'management-vehicle-reserve' : 'management-vehicle'];
            const gate = await requirePerm(env, store, request, perms);
            if (gate.error) return gate.error;
            const table = isRes ? 'vehicle_reservations' : 'vehicle_logs';
            const input = await body();
            const id = str(input.id);
            if (!id) return bad('id 가 필요합니다.');
            const cur = (await store.rows(table)).find(x => x.id === id);
            if (!cur) return bad('찾을 수 없습니다: ' + id);
            if (method === 'DELETE') { await store.remove(table, id); return json(200, { ok: true, deleted: id }); }
            const patch = input.patch && typeof input.patch === 'object' ? Object.assign({}, input.patch) : {};
            delete patch.id;
            const next = Object.assign({}, cur, patch, { editedAt: new Date().toISOString(), editedBy: str((gate.rec || {}).name) });
            if (isRes) {
                // 새로 신청할 때와 같은 겹침 확인 (자기 자신은 빼고) — 2026-09-28 검토
                if (next.start && next.end && new Date(next.end) <= new Date(next.start)) return bad('사용 종료 시간은 시작 시간보다 뒤여야 합니다.');
                if (ACTIVE_RESERVE_STATUSES.includes(next.status) && next.start && next.end) {
                    const s0 = new Date(next.start).getTime(), e0 = new Date(next.end).getTime();
                    const clash = (await store.rows('vehicle_reservations')).find(r => r.id !== id && r.vehicle === next.vehicle
                        && ACTIVE_RESERVE_STATUSES.includes(r.status) && r.start && r.end && s0 < new Date(r.end).getTime() && e0 > new Date(r.start).getTime());
                    if (clash) return bad(`이미 예약된 시간과 겹칩니다: ${clash.id} (${clash.applicant})`);
                }
            }
            await store.upsert(table, id, next);
            return json(200, { ok: true, item: next });
        }
        if (path === '/api/reservations' && method === 'GET') {
            const driver = str(url.searchParams.get('driver'));
            let list = (await store.rows('vehicle_reservations')).filter(r => r.status !== '취소');
            if (driver) list = list.filter(r => r.applicant === driver);
            list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
            return json(200, { reservations: list });
        }
        if (path === '/api/reservations' && method === 'POST') {
            const input = await body();
            if (!carManager()) input.applicant = str(staff.rec.name);           // 차량 담당이 아니면 본인 이름으로만
            const vehicle = str(input.vehicle), applicant = str(input.applicant), start = str(input.start), end = str(input.end);
            if (!vehicle) return bad('차량(vehicle)은 필수입니다.');
            if (!applicant) return bad('신청자(applicant)는 필수입니다.');
            if (!start || !end) return bad('사용 시작/종료 시간은 필수입니다.');
            if (new Date(end) <= new Date(start)) return bad('사용 종료 시간은 시작 시간보다 뒤여야 합니다.');
            const reserves = await store.rows('vehicle_reservations');
            const s = new Date(start).getTime(), e = new Date(end).getTime();
            const conflict = reserves.find(r => r.vehicle === vehicle && ACTIVE_RESERVE_STATUSES.includes(r.status) && r.start && r.end
                && s < new Date(r.end).getTime() && e > new Date(r.start).getTime());
            if (conflict) return bad(`이미 예약된 시간과 겹칩니다: ${conflict.id} (${conflict.applicant})`);
            const reserve = { id: nextId(reserves, 'VR-', 4), vehicle, applicant, start, end, destination: str(input.destination), purpose: str(input.purpose), status: '승인대기중', createdAt: new Date().toISOString() };
            await store.upsert('vehicle_reservations', reserve.id, reserve);
            return json(201, { ok: true, reservation: reserve });
        }
        if (path === '/api/reservations/action' && method === 'POST') {
            const input = await body();
            const id = str(input.id), action = str(input.action);
            if (!id) return bad('예약 id가 필요합니다.');
            const r = (await store.rows('vehicle_reservations')).find(x => x.id === id);
            if (!r) return bad('해당 예약을 찾을 수 없습니다.');
            const mine = str(r.applicant) === str(staff.rec.name);
            const managerOnly = ['approve', 'handover', 'return-confirm'].includes(action);
            if ((managerOnly && !carManager()) || (!managerOnly && !mine && !carManager())) {
                return json(403, { ok: false, error: managerOnly ? '승인, 차키 전달, 반납 확인은 차량 담당자만 처리할 수 있습니다.' : '본인이 신청한 예약만 처리할 수 있습니다.' });
            }
            const now = new Date().toISOString();
            if (action === 'approve') {
                if (r.status !== '승인대기중' && r.status !== '신청완료') return bad('승인 대기 상태의 예약만 승인할 수 있습니다.');
                r.status = '승인완료'; r.approvedAt = now;
            } else if (action === 'handover') {
                if (r.status !== '승인완료') return bad('승인완료된 예약만 차키를 전달할 수 있습니다.');
                r.keyHandedOver = true; r.keyHandedAt = now;
            } else if (action === 'return-request') {
                if (r.status !== '승인완료') return bad('승인완료(사용중)인 예약만 반납 요청할 수 있습니다.');
                const startKm = num(input.startKm), endKm = num(input.endKm);
                if (!(startKm >= 0)) return bad('처음 키로수를 입력해 주세요.');
                if (!(endKm > 0)) return bad('최종 키로수를 입력해 주세요.');
                if (endKm < startKm) return bad('최종 키로수는 처음 키로수보다 작을 수 없습니다.');
                r.returnInfo = { startKm, endKm, purpose: str(input.purpose), fuel: num(input.fuel), requestedAt: now };
                r.status = '반납요청';
            } else if (action === 'return-confirm') {
                if (r.status !== '반납요청') return bad('반납요청 상태의 예약만 반납 확인할 수 있습니다.');
                r.status = '반납완료'; r.returnConfirmedAt = now;
            } else if (action === 'cancel') {
                r.status = '취소'; r.canceledAt = now;
            } else return bad('알 수 없는 action 입니다: ' + action);
            await store.upsert('vehicle_reservations', r.id, r);
            return json(200, { ok: true, reservation: r });
        }
        if (path === '/api/vehicle-logs/complete' && method === 'POST') {
            const input = await body();
            const id = str(input.id), endKm = num(input.endKm);
            if (!id) return bad('완료할 운행일지 id가 필요합니다.');
            if (!(endKm > 0)) return bad('도착 주행거리를 입력해 주세요.');
            const log = (await store.rows('vehicle_logs')).find(l => l.id === id);
            if (!log) return bad('해당 운행일지를 찾을 수 없습니다.');
            if (str(log.driver) !== str(staff.rec.name) && !carManager()) return json(403, { ok: false, error: '본인 운행일지만 완료 처리할 수 있습니다.' });
            if (endKm < num(log.startKm)) return bad('도착 주행거리는 출발보다 작을 수 없습니다.');
            log.endKm = endKm;
            if (input.fuel !== undefined && str(input.fuel) !== '') log.fuel = num(input.fuel);
            if (input.toll !== undefined && str(input.toll) !== '') log.toll = num(input.toll);
            if (str(input.arriveTime)) log.arriveTime = str(input.arriveTime);
            if (input.passengers !== undefined) log.passengers = str(input.passengers);
            if (input.memo !== undefined) log.memo = str(input.memo);
            log.status = '완료'; log.completedAt = new Date().toISOString();
            await store.upsert('vehicle_logs', log.id, log);
            return json(200, { ok: true, log });
        }
        if (path === '/api/vehicle-logs') {
            if (method === 'GET') {
                const status = str(url.searchParams.get('status')), driver = str(url.searchParams.get('driver'));
                let logs = await store.rows('vehicle_logs');
                if (status) logs = logs.filter(l => (l.status || '완료') === status);
                if (driver) logs = logs.filter(l => l.driver === driver);
                logs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
                return json(200, { logs });
            }
            if (method === 'POST') {
                const input = await body();
                if (!carManager()) input.driver = str(staff.rec.name);           // 차량 담당이 아니면 본인 이름으로만
                const logs = await store.rows('vehicle_logs');
                let log;
                try { log = normalizeLog(input, nextId(logs, 'VL-', 4)); } catch (e) { return bad(e.message); }
                await store.upsert('vehicle_logs', log.id, log);
                return json(201, { ok: true, log });
            }
            return json(405, { ok: false, error: 'Method Not Allowed' });
        }
        return json(404, { ok: false, error: 'Not Found: ' + path });
    } catch (e) {
        return json(500, { ok: false, error: e.message || String(e) });
    }
}
