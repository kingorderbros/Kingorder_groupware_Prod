/**
 * 구글 캘린더 연동 — 공통 부분 (2026-09-23)
 *
 * 파일 이름이 밑줄(_)로 시작합니다. Pages Functions 에서 밑줄로 시작하는 파일은 주소가 되지 않고
 * 다른 파일이 불러다 쓰는 모듈로만 쓰입니다. 실제 주소는 [[route]].js 의 /api/calendar/* 입니다.
 *
 * 구조 — 회사 구글 계정 **하나**가 캘린더를 전부 가집니다.
 *   · 공유 캘린더 4종(전사 · 영업진행 · 설치A/S · 부서별) + 직원마다 '개인 – 홍길동' (이름은 그룹웨어 캘린더 이름과 같게 — [[route]].js GCAL_LABELS)
 *   · 각 캘린더를 직원 구글 주소에 '변경 권한'으로 공유 → 직원 폰 기본 캘린더에 그대로 들어갑니다
 *   · 그래서 구글 허용(동의) 화면을 보는 사람은 관리자 한 명뿐입니다
 *
 * 환경변수 (Cloudflare › Settings › Variables and Secrets 의 Runtime)
 *   GOOGLE_CLIENT_ID       Google Cloud › 사용자 인증 정보 의 OAuth 클라이언트 ID
 *   GOOGLE_CLIENT_SECRET   같은 곳의 클라이언트 보안 비밀번호
 *
 * 표는 supabase/schema-v5.sql 의 gcal_account · gcal_calendars · gcal_links · gcal_state 입니다.
 * 넷 다 RLS 정책이 없어 브라우저에서는 못 보고, 여기(service_role)에서만 보입니다.
 */

export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar';
const OAUTH_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN = 'https://oauth2.googleapis.com/token';
const CAL_API = 'https://www.googleapis.com/calendar/v3';

const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
// 끊긴 이유를 알려 주는 오류 — 한 번 요청 제한(timeout) 또는 맞추기 전체 상한(capped)
function abortError(ls, what, ms) {
    if (ls.ac.timedOut) { const t = new Error(`${what} 응답 없음 (${ms / 1000}초)`); t.timeout = true; return t; }
    const c = new Error(`맞추기 시간 상한(${SYNC_HARD_MS / 1000}초)으로 멈춤 — 다음 맞추기에서 이어서 합니다`); c.capped = true; return c;
}

// ============================================================================
// 표 다루기 — Supabase REST
// ============================================================================
// 시간 제한 붙인 신호 (v1.1.83) — 한 번 요청의 제한(ms)과, 맞추기 한 번 전체를 멈추는 신호(run)를 함께 겁니다.
// 둘 중 먼저 오는 쪽에서 끊습니다. done() 으로 타이머를 정리합니다.
export function linkedSignal(ms, run) {
    const ac = new AbortController();
    const timer = ms ? setTimeout(() => { ac.timedOut = true; ac.abort(); }, ms) : null;
    const onRun = () => ac.abort();
    if (run) { if (run.aborted) ac.abort(); else run.addEventListener('abort', onRun); }
    return { signal: ac.signal, ac, done: () => { if (timer) clearTimeout(timer); if (run) run.removeEventListener('abort', onRun); } };
}
// Supabase 한 번 요청 제한 (v1.1.83) — 12/10 00:28 맞추기 159초 때 구글 조회(5초 제한)는 한 번도 끊기지 않았는데
// 캘린더마다 20~47초가 걸렸음. 제한이 없던 Supabase 상태 읽기 · 출입증 받기에서 기다린 것으로 보고 여기에도 제한을 둡니다.
export const DB_TIMEOUT_MS = 8000;
const DB_WRITE_TIMEOUT_MS = 15000;

export function gcalStore(env, opts) {
    const run = (opts && opts.signal) || null;
    const base = str(env.SUPABASE_URL).replace(/\/+$/, '');
    const key = str(env.SUPABASE_SERVICE_ROLE_KEY);
    if (!base || !key) throw new Error('SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 환경변수가 없습니다.');
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

    const call = async (method, path, bodyObj, extra) => {
        const ls = linkedSignal(method === 'GET' ? DB_TIMEOUT_MS : DB_WRITE_TIMEOUT_MS, run);
        let res, text;
        try {
            res = await fetch(`${base}/rest/v1/${path}`, {
                method, headers: Object.assign({}, headers, extra || {}),
                body: bodyObj === undefined ? undefined : JSON.stringify(bodyObj),
                signal: ls.signal
            });
            text = await res.text();
        } catch (e) {
            if (ls.signal.aborted) throw abortError(ls, `Supabase ${method} ${path.split('?')[0]}`, method === 'GET' ? DB_TIMEOUT_MS : DB_WRITE_TIMEOUT_MS);
            throw e;
        } finally { ls.done(); }
        if (!res.ok) throw new Error(`Supabase ${method} ${path} → ${res.status} ${text}`);
        return text ? JSON.parse(text) : null;
    };
    const one = async (path) => { const r = await call('GET', path); return r && r[0] ? r[0] : null; };
    const put = (table, row) => call('POST', table, [row], { Prefer: 'resolution=merge-duplicates,return=minimal' });

    return {
        call, one, put, signal: run,

        // ---- 연결 증서 (한 줄) ----
        account: () => one('gcal_account?select=*&id=eq.main'),
        saveAccount: (row) => put('gcal_account', Object.assign({ id: 'main', updated_at: new Date().toISOString() }, row)),
        clearAccount: () => call('DELETE', 'gcal_account?id=eq.main', undefined, { Prefer: 'return=minimal' }),

        // ---- 연결 도중에 쓰는 임시 표식 (10분짜리) ----
        saveState: (state, who) => put('gcal_account', { id: 'oauth_state', refresh_token: state, connected_by: who, connected_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
        takeState: async () => {
            const row = await one('gcal_account?select=*&id=eq.oauth_state');
            if (row) await call('DELETE', 'gcal_account?id=eq.oauth_state', undefined, { Prefer: 'return=minimal' });
            return row;
        },

        // ---- 캘린더 짝 ----
        calendars: () => call('GET', 'gcal_calendars?select=*&order=key.asc'),
        calendar: (k) => one(`gcal_calendars?select=*&key=eq.${encodeURIComponent(k)}`),
        saveCalendar: (row) => put('gcal_calendars', Object.assign({ updated_at: new Date().toISOString() }, row)),
        // 이미 있는 줄의 몇 칸만 고칩니다.
        // 넣기(upsert)로 하면 안 적은 칸이 null 로 들어가 kind 같은 필수 칸에서 막힙니다(2026-09-23 겪음).
        patchCalendar: (k, row) => call('PATCH', `gcal_calendars?key=eq.${encodeURIComponent(k)}`,
            Object.assign({ updated_at: new Date().toISOString() }, row), { Prefer: 'return=minimal' }),
        dropCalendar: (k) => call('DELETE', `gcal_calendars?key=eq.${encodeURIComponent(k)}`, undefined, { Prefer: 'return=minimal' }),

        // ---- 일정 짝 ----
        link: (kobId) => one(`gcal_links?select=*&kob_id=eq.${encodeURIComponent(kobId)}`),
        linkByEvent: (calId, evId) => one(`gcal_links?select=*&google_calendar_id=eq.${encodeURIComponent(calId)}&google_event_id=eq.${encodeURIComponent(evId)}`),
        saveLink: (row) => put('gcal_links', Object.assign({ updated_at: new Date().toISOString() }, row)),
        dropLink: (kobId) => call('DELETE', `gcal_links?kob_id=eq.${encodeURIComponent(kobId)}`, undefined, { Prefer: 'return=minimal' }),

        // ---- 받아오기 표식 ----
        syncState: (calId) => one(`gcal_state?select=*&google_calendar_id=eq.${encodeURIComponent(calId)}`),
        // 모든 캘린더의 표식을 한 번에 (v1.1.84) — 맞출 때마다 캘린더 47개의 표식을 하나씩 읽어 조회 시간의 약 30%를 썼음
        syncStates: () => call('GET', 'gcal_state?select=*&limit=1000'),
        saveSyncState: (row) => put('gcal_state', Object.assign({ updated_at: new Date().toISOString() }, row)),

        // ---- 일정 본체 (schedules 표) ----
        schedule: async (id) => {
            const r = await one(`schedules?select=id,data,rev&id=eq.${encodeURIComponent(id)}`);
            return r ? Object.assign({ id: r.id }, r.data, { __rev: r.rev }) : null;
        },
        saveSchedule: (id, data, who) => put('schedules', { id, data, updated_by: str(who) || '구글 캘린더' }),
        dropSchedule: (id) => call('DELETE', `schedules?id=eq.${encodeURIComponent(id)}`, undefined, { Prefer: 'return=minimal' }),

        // ---- 설정값 (사용자 목록 · 부서 등) ----
        storeValue: async (k) => {
            const r = await one(`app_store?select=value&key=eq.${encodeURIComponent(k)}`);
            return r ? r.value : null;
        }
    };
}

// ============================================================================
// 구글 허용(OAuth)
// ============================================================================
export function redirectUriOf(request) {
    return new URL(request.url).origin + '/api/calendar/callback';
}

export function oauthUrl(env, redirectUri, state) {
    const id = str(env.GOOGLE_CLIENT_ID);
    if (!id) throw new Error('GOOGLE_CLIENT_ID 환경변수가 없습니다.');
    const q = new URLSearchParams({
        client_id: id,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: GOOGLE_SCOPE,
        access_type: 'offline',      // 다시 들어갈 때 쓸 증서(refresh token)를 받습니다
        prompt: 'consent',           // 이미 허용했어도 증서를 다시 줍니다
        include_granted_scopes: 'true',
        state
    });
    return `${OAUTH_AUTH}?${q.toString()}`;
}

const TOKEN_TIMEOUT_MS = 10000;      // 출입증 받기 제한 (v1.1.83)
async function tokenCall(env, params, run) {
    const id = str(env.GOOGLE_CLIENT_ID), secret = str(env.GOOGLE_CLIENT_SECRET);
    if (!id || !secret) throw new Error('GOOGLE_CLIENT_ID · GOOGLE_CLIENT_SECRET 환경변수가 없습니다.');
    const ls = linkedSignal(TOKEN_TIMEOUT_MS, run);
    let res, data;
    try {
        res = await fetch(OAUTH_TOKEN, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(Object.assign({ client_id: id, client_secret: secret }, params)).toString(),
            signal: ls.signal
        });
        data = await res.json().catch(() => ({}));
    } catch (e) {
        if (ls.signal.aborted) throw abortError(ls, '구글 인증', TOKEN_TIMEOUT_MS);
        throw e;
    } finally { ls.done(); }
    if (!res.ok) throw new Error(`구글 인증 실패 (${res.status}) ${data.error_description || data.error || ''}`);
    return data;
}

// 허용 직후 돌려받은 code 를 증서로 바꿉니다.
export async function exchangeCode(env, redirectUri, code) {
    return tokenCall(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
}

// 증서로 한 시간짜리 출입증(access token)을 받습니다. 같은 Worker 안에서는 잠시 기억해 둡니다.
let tokenCache = { value: '', until: 0 };
export async function accessToken(env, store) {
    if (tokenCache.value && Date.now() < tokenCache.until) return tokenCache.value;
    const acc = await store.account();
    if (!acc || !acc.refresh_token) { const e = new Error('구글 계정이 연결되지 않았습니다.'); e.code = 'not-connected'; throw e; }
    const data = await tokenCall(env, { grant_type: 'refresh_token', refresh_token: acc.refresh_token }, store && store.signal);
    tokenCache = { value: data.access_token, until: Date.now() + Math.max(60, (data.expires_in || 3600) - 120) * 1000 };
    return tokenCache.value;
}
export function forgetToken() { tokenCache = { value: '', until: 0 }; }

// ============================================================================
// 구글 캘린더 API 부르기
// ============================================================================
// opts.timeoutMs — 구글이 이 시간 안에 답하지 않으면 끊습니다(e.timeout=true).
// 없으면 읽기 10초 · 쓰기 15초 (v1.1.83, 예전에는 끝까지 기다렸음). 맞추기 전체 상한(store.signal)에 닿아도 끊습니다(e.capped=true).
const GAPI_GET_TIMEOUT_MS = 10000, GAPI_WRITE_TIMEOUT_MS = 15000;
export async function gapi(env, store, method, path, bodyObj, opts) {
    const token = await accessToken(env, store);
    const tmo = (opts && opts.timeoutMs) || (method === 'GET' ? GAPI_GET_TIMEOUT_MS : GAPI_WRITE_TIMEOUT_MS);
    const ls = linkedSignal(tmo, store && store.signal);
    let res, text;
    try {
        res = await fetch(`${CAL_API}${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: bodyObj === undefined ? undefined : JSON.stringify(bodyObj),
            signal: ls.signal
        });
        text = res.status === 204 ? '' : await res.text();
    } catch (e) {
        if (ls.signal.aborted) throw abortError(ls, '구글 캘린더', tmo);
        throw e;
    } finally { ls.done(); }
    if (res.status === 204) return null;
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
    if (!res.ok) {
        const e = new Error((data && data.error && (data.error.message || data.error.status)) || `구글 캘린더 ${method} ${path} → ${res.status}`);
        e.status = res.status;
        e.googleReason = data && data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
        throw e;
    }
    return data;
}

const enc = encodeURIComponent;

// 맞추기 한 번 시간 (v1.1.83) — 12/10 00:28 예약 실행 한 번이 159.9초(받기 157.7초) 걸렸음.
//   SYNC_SOFT_MS 가 지나면 새 일정 보내기 · 새 캘린더 묻기를 시작하지 않고 남은 것은 다음 맞추기(1분 뒤)로 넘깁니다(표식을 그대로 두어 빠지는 일정 없음).
//   SYNC_HARD_MS 가 되면 아직 끝나지 않은 요청도 모두 끊습니다. 그래서 한 번 실행은 아무리 늦어도 30초 안에 끝납니다.
//   예약 실행이 1분마다라 앞 실행이 다음 실행과 겹치지 않습니다(예전엔 159초 동안 다음 예약 실행 2번이 겹쳐 돌았음).
export const SYNC_SOFT_MS = 20000;
export const SYNC_HARD_MS = 30000;
// 받기에서 새 캘린더 묻기를 멈추는 시간 (v1.1.84) — 구글이 여러 캘린더에 답하지 않는 때 20초까지 가던 것을 줄입니다.
// 넘긴 캘린더는 다음 맞추기(1분 뒤)에서 받습니다. 매번 시작하는 캘린더를 바꿔 같은 캘린더만 계속 밀리지 않습니다.
export const PULL_SOFT_MS = 8000;
let syncTimes = { soft: SYNC_SOFT_MS, hard: SYNC_HARD_MS, pull: PULL_SOFT_MS };
export function setSyncTimesForTest(soft, hard) { syncTimes = { soft: soft || SYNC_SOFT_MS, hard: hard || SYNC_HARD_MS, pull: PULL_SOFT_MS }; }
const pastSoft = store => !!(store && store.deadline && Date.now() > store.deadline);
function deferredError() { const e = new Error('맞추기 시간이 다 되어 다음 맞추기로 넘김'); e.deferred = true; return e; }

// 캘린더 만들기
export const createCalendar = (env, store, summary, description) =>
    gapi(env, store, 'POST', '/calendars', { summary, description: description || '', timeZone: 'Asia/Seoul' });

// 캘린더 이름 고치기
export const renameCalendar = (env, store, calId, summary) =>
    gapi(env, store, 'PATCH', `/calendars/${enc(calId)}`, { summary });

// 사람에게 공유 (role: reader 보기만 / writer 변경 가능)
export const shareCalendar = (env, store, calId, email, role) =>
    gapi(env, store, 'POST', `/calendars/${enc(calId)}/acl?sendNotifications=true`,
        { role: role || 'writer', scope: { type: 'user', value: email } });

export const unshareCalendar = (env, store, calId, email) =>
    gapi(env, store, 'DELETE', `/calendars/${enc(calId)}/acl/${enc('user:' + email)}`);

export const listAcl = (env, store, calId) => gapi(env, store, 'GET', `/calendars/${enc(calId)}/acl`);

// 일정
export const insertEvent = (env, store, calId, ev) =>
    gapi(env, store, 'POST', `/calendars/${enc(calId)}/events?sendUpdates=all`, ev);
export const patchEvent = (env, store, calId, evId, ev) =>
    gapi(env, store, 'PATCH', `/calendars/${enc(calId)}/events/${enc(evId)}?sendUpdates=all`, ev);
export const deleteEvent = (env, store, calId, evId) =>
    gapi(env, store, 'DELETE', `/calendars/${enc(calId)}/events/${enc(evId)}?sendUpdates=all`);
export const getEvent = (env, store, calId, evId) =>
    gapi(env, store, 'GET', `/calendars/${enc(calId)}/events/${enc(evId)}`);

// 일정 받기 시간 제한 (v1.1.81) — 12/9 운영에서 47개 중 개인 캘린더 1개가 한 번 19.1초 동안 답이 없어
// 맞추기 전체가 20.9초 걸렸음(나머지는 각각 0.7초 이하, 바뀐 일정 0건). 평소 한 번에 0.5초 안팎이라 5초에 끊고 한 번만 다시 묻습니다.
// 두 번 다 답이 없으면 이 캘린더는 이번에 건너뛰고(오류로 남김) 다음 맞추기(1분 뒤)에서 다시 받습니다 — 표식은 그대로라 빠지는 일정이 없습니다.
// v1.1.84: 5초 → 2.5초. 12/11 05:52 맞추기 25.9초 때 느린 캘린더가 10.7 · 10.6 · 9.4초(5초 기다림 + 다시 5초)였음. 평소 한 번 0.3초 안팎.
// 처음부터 다 받는 캘린더와 지난번에 답이 없던 캘린더는 예전처럼 5초(FULL) — 원래 오래 걸리는 캘린더가 계속 끊기지 않게.
export const PULL_TIMEOUT_MS = 2500;
const PULL_FULL_TIMEOUT_MS = 5000;
let pullTimeoutMs = PULL_TIMEOUT_MS;
export function setPullTimeoutForTest(ms) { pullTimeoutMs = ms || PULL_TIMEOUT_MS; }   // 시험(tools/test-gcal.js)에서만 짧게
async function gapiGetRetry(env, store, path, full) {
    const timeoutMs = full && pullTimeoutMs === PULL_TIMEOUT_MS ? PULL_FULL_TIMEOUT_MS : pullTimeoutMs;
    try { return await gapi(env, store, 'GET', path, undefined, { timeoutMs }); }
    catch (e) {
        if (!e.timeout || pastSoft(store)) throw e;              // 상한으로 끊겼거나 시간이 다 됐으면 다시 묻지 않습니다
        return await gapi(env, store, 'GET', path, undefined, { timeoutMs });
    }
}

// 바뀐 것만 받아오기. 표식(syncToken)이 없으면 오늘 기준 앞뒤로 훑습니다.
export async function listChanges(env, store, calId, syncToken, slow) {
    const dl = store && store.deadline;
    const q = new URLSearchParams({ maxResults: '250', showDeleted: 'true', singleEvents: 'true' });
    if (syncToken) q.set('syncToken', syncToken);
    else {
        const from = new Date(); from.setMonth(from.getMonth() - 3);
        q.set('timeMin', from.toISOString());
    }
    let page = '', items = [], next = null, guard = 0;
    do {
        if (page && dl && Date.now() > dl) throw deferredError();     // 여러 쪽짜리는 다음 맞추기에서 처음부터 다시 받습니다(표식 그대로)
        if (page) q.set('pageToken', page); else q.delete('pageToken');
        const r = await gapiGetRetry(env, store, `/calendars/${enc(calId)}/events?${q.toString()}`, !syncToken || slow);
        items = items.concat(r.items || []);
        page = r.nextPageToken || '';
        next = r.nextSyncToken || next;
    } while (page && ++guard < 20);
    return { items, syncToken: next };
}

// ============================================================================
// 그룹웨어 일정 ↔ 구글 일정 옮기기 (2026-09-23)
// ============================================================================

// 화면의 참석 응답과 구글의 응답을 맞춥니다
const TO_GOOGLE_RSVP = { pending: 'needsAction', accepted: 'accepted', declined: 'declined', tentative: 'tentative' };
const FROM_GOOGLE_RSVP = { needsAction: 'pending', accepted: 'accepted', declined: 'declined', tentative: 'tentative' };

// 서울 시각으로 날짜·시각을 뽑습니다. 폰이 다른 시간대에서 만들어도 우리 쪽은 늘 한국 시각입니다.
const seoulFmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
});
function seoulParts(iso) {
    const t = seoulFmt.format(new Date(iso));       // 'YYYY-MM-DD HH:MM'
    return { date: t.slice(0, 10), time: t.slice(11, 16) };
}
const addDay = (ymd, n) => {
    const d = new Date(ymd + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
};
const addHour = (hm, n) => {
    const [h, m] = str(hm).split(':').map(v => parseInt(v, 10) || 0);
    return String(Math.min(23, h + n)).padStart(2, '0') + ':' + String(m).padStart(2, '0');
};

// 내용이 바뀌었는지만 가리면 되므로 짧은 셈으로 충분합니다
function hashOf(obj) {
    const s = JSON.stringify(obj);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '-' + s.length;
}

// 사람 찾기 — 이름 ↔ 구글 주소
export async function buildContext(env, store) {
    const [userRows, calRows] = await Promise.all([store.storeValue('gwUsers.v1'), store.calendars()]);
    const users = userRows || [];
    const list = Array.isArray(users) ? users : [];
    const byName = new Map(), byGoogle = new Map(), byEmail = new Map();
    list.forEach(u => {
        const g = str(u.googleEmail).toLowerCase();
        if (str(u.name)) byName.set(str(u.name), u);
        if (str(u.email)) byEmail.set(str(u.email).toLowerCase(), u);
        if (g) byGoogle.set(g, u);
    });
    const cals = calRows || [];
    return {
        users: list, byName, byGoogle, byEmail,
        calByKey: new Map(cals.map(c => [c.key, c])),
        calById: new Map(cals.filter(c => c.google_calendar_id).map(c => [c.google_calendar_id, c])),
        googleOf: (name) => str((byName.get(str(name)) || {}).googleEmail).toLowerCase(),
        nameOfGoogle: (email) => str((byGoogle.get(str(email).toLowerCase()) || {}).name)
    };
}

// 이 일정이 어느 구글 캘린더로 가야 하는지
export function calendarKeyOf(s, ctx) {
    const kind = str(s.calendar) || 'team';
    if (kind === 'personal') {
        const u = ctx.byName.get(str(s.salesperson));
        return u ? 'cal:personal:' + str(u.email).toLowerCase() : '';
    }
    if (kind === 'team') return 'cal:team:' + (str(s.dept) || 'sales');
    return 'cal:' + kind;                       // company · sales-share · install-as
}

// ---------- 폰에서 주최자 · 참석자 이름이 보이게 (2026-10-01) ----------
// 공용 캘린더(전사 · 팀 등)는 회사 구글 계정이 만든 캘린더라, 폰은 주최자를 그 캘린더의 고유 주소
// (…@group.calendar.google.com, 긴 코드)로 보여 줍니다. 이건 구글 쪽 표시라 바꿀 수 없어서,
// 참석자가 있는 일정은 설명 맨 아래에 그룹웨어의 주최자 · 참석자 이름을 적어 보냅니다. 구글 주소가 없는 직원도 여기선 이름으로 보입니다.
// 받아 올 때는 이 부분을 떼어 내므로 그룹웨어의 설명은 그대로입니다.
const PEOPLE_MARK = '──── 그룹웨어 참석 정보 ────';
const RSVP_KO = { pending: '미응답', accepted: '수락', declined: '거부', tentative: '미정' };
function peopleFooter(s) {
    const host = str(s.salesperson);
    const atts = (Array.isArray(s.attendees) ? s.attendees : []).filter(a => a && str(a.name));
    if (!atts.length) return '';                       // 참석자가 없는 일정(개인 일정 등)은 붙이지 않습니다
    const lines = [PEOPLE_MARK];
    if (host) lines.push('주최: ' + host);
    if (atts.length) lines.push('참석: ' + atts.map(a => `${str(a.name)}(${a.self ? '참가' : (RSVP_KO[str(a.status)] || '미응답')})`).join(', '));
    return lines.join('\n');
}
function withPeople(desc, s) {
    const foot = peopleFooter(s);
    return foot ? (desc ? desc + '\n\n' + foot : foot) : desc;
}
// 받아 온 설명에서 우리가 붙인 부분을 뗍니다 (폰에서 그 아래를 고쳐도 무시)
function stripPeople(desc) {
    const d = str(desc);
    const i = d.indexOf(PEOPLE_MARK);
    return i < 0 ? d : d.slice(0, i).replace(/\s+$/, '');
}

// 그룹웨어 일정 → 구글 일정
export function toGoogleEvent(s, ctx) {
    const date = str(s.date);
    const allDay = !!s.allDay || !str(s.startTime);
    const lastDay = str(s.endDate) > date ? str(s.endDate) : date;   // 기간 일정 (2026-11-06)
    const ev = {
        summary: str(s.title) || '(제목 없음)',
        description: withPeople(str(s.description), s),
        start: allDay ? { date } : { dateTime: `${date}T${str(s.startTime)}:00`, timeZone: 'Asia/Seoul' },
        end: allDay ? { date: addDay(lastDay, 1) }
                    : { dateTime: `${lastDay}T${str(s.endTime) || addHour(s.startTime, 1)}:00`, timeZone: 'Asia/Seoul' },
        extendedProperties: { private: { kobId: str(s.id), kobCal: str(s.calendar), kobDept: str(s.dept), kobType: str(s.type), kobProgress: str(s.progress) } }
    };
    const atts = (Array.isArray(s.attendees) ? s.attendees : [])
        .map(a => ({ email: ctx.googleOf(a.name), displayName: str(a.name), responseStatus: TO_GOOGLE_RSVP[str(a.status)] || 'needsAction' }))
        .filter(a => a.email);
    if (atts.length) ev.attendees = atts;
    const rule = recurrenceOf(s, allDay);
    if (rule.length) ev.recurrence = rule;
    return ev;
}

// 반복 일정 → 구글 반복 규칙 (2026-10-12). 그룹웨어 s.recur 와 같은 뜻으로 옮깁니다.
//   매일 · 평일(월~금) · 매주(요일) · 매월 · 매년, 간격, 종료(날짜 · 횟수), 이 날만 지운 회차(EXDATE)
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export function recurrenceOf(s, allDay) {
    const r = s && s.recur;
    if (!r || !r.freq) return [];
    const parts = [];
    if (r.freq === 'weekdays') parts.push('FREQ=WEEKLY', 'BYDAY=MO,TU,WE,TH,FR');
    else {
        const F = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[r.freq];
        if (!F) return [];
        parts.push('FREQ=' + F);
        const n = Math.max(1, Number(r.interval) || 1);
        if (n > 1) parts.push('INTERVAL=' + n);
        if (r.freq === 'weekly' && Array.isArray(r.days) && r.days.length) parts.push('BYDAY=' + r.days.slice().sort().map(d => BYDAY[d]).join(','));
    }
    if (r.end === 'until' && str(r.until)) parts.push('UNTIL=' + str(r.until).replace(/-/g, '') + (allDay ? '' : 'T145959Z'));
    else if (r.end === 'count' && Number(r.count) > 0) parts.push('COUNT=' + Number(r.count));
    const out = ['RRULE:' + parts.join(';')];
    const ex = (Array.isArray(r.exdates) ? r.exdates : []).filter(Boolean);
    if (ex.length) {
        out.push(allDay
            ? 'EXDATE;VALUE=DATE:' + ex.map(d => d.replace(/-/g, '')).join(',')
            : 'EXDATE;TZID=Asia/Seoul:' + ex.map(d => d.replace(/-/g, '') + 'T' + str(s.startTime).replace(':', '') + '00').join(','));
    }
    return out;
}

// 구글 일정 → 그룹웨어 일정 (있던 값은 지키고 바뀐 것만 덮습니다)
// 날짜 · 시간 · 제목 · 참석자 이름 — 이것이 바뀌면 '변경됨' (index.html scheduleChangeSig 와 같게)
function changeSig(s) {
    const names = (Array.isArray(s && s.attendees) ? s.attendees : []).map(a => a && a.name).filter(Boolean).sort();
    return JSON.stringify([s.date || '', s.endDate || '', s.allDay === true, s.startTime || '', s.endTime || '', s.title || '', names]);
}
export function fromGoogleEvent(ev, calRow, before, ctx) {
    const s = Object.assign({}, before || {});
    s.title = str(ev.summary) || '(제목 없음)';
    s.description = stripPeople(ev.description);

    if (ev.start && ev.start.date) {                     // 종일
        s.allDay = true; s.date = str(ev.start.date); s.startTime = ''; s.endTime = '';
        const lastAll = ev.end && ev.end.date ? addDay(str(ev.end.date), -1) : s.date;   // 구글의 종일 끝 날짜는 다음 날입니다
        s.endDate = lastAll > s.date ? lastAll : '';
    } else if (ev.start && ev.start.dateTime) {
        const a = seoulParts(ev.start.dateTime);
        const b = ev.end && ev.end.dateTime ? seoulParts(ev.end.dateTime) : null;
        s.allDay = false; s.date = a.date; s.startTime = a.time;
        s.endTime = b ? b.time : '';
        s.endDate = b && b.date > a.date ? b.date : '';
    }

    // 어느 캘린더에서 왔는지로 소속을 정합니다
    const kind = str(calRow.kind);
    if (!before) {
        s.calendar = kind === 'team' ? 'team' : (kind === 'personal' ? 'personal' : kind);
        s.dept = kind === 'team' ? str(calRow.dept) : (str(calRow.dept) || 'company');
        s.type = s.type || 'other';
        s.progress = s.progress || '';
        if (kind === 'personal') {
            const owner = ctx.byEmail.get(str(calRow.member_email).toLowerCase());
            s.salesperson = owner ? str(owner.name) : '';
        } else {
            s.salesperson = str(ctx.nameOfGoogle((ev.creator && ev.creator.email) || '')) || '';
        }
        s.fromGoogle = true;                              // 폰에서 만든 일정이라는 표시
    }

    // 참석 응답 — 구글에서 누른 것을 가져옵니다
    if (Array.isArray(ev.attendees) && ev.attendees.length) {
        const known = Array.isArray(s.attendees) ? s.attendees : [];
        const fromG = ev.attendees.map(a => {
            const name = ctx.nameOfGoogle(a.email);
            const old = known.find(k => k.name === name) || {};
            return Object.assign({}, old, { name: name || str(a.email), status: FROM_GOOGLE_RSVP[str(a.responseStatus)] || 'pending' });
        }).filter(a => a.name);
        // 구글 주소가 없는 참석자는 구글 일정에 들어갈 수 없으니 구글 목록에 없는 게 당연합니다 — 그대로 남깁니다.
        // 예전엔 구글 목록으로 통째로 덮어 그 사람들이 빠졌습니다 (2026-10-01).
        const gByName = new Map(fromG.map(a => [a.name, a]));
        const merged = [];
        known.forEach(k => {
            if (gByName.has(k.name)) { merged.push(gByName.get(k.name)); gByName.delete(k.name); }
            else if (!ctx.googleOf(k.name)) merged.push(k);          // 구글로 못 가는 사람 — 유지
            // 구글 주소가 있는데 구글 목록에 없으면 폰에서 뺀 것 → 뺍니다
        });
        gByName.forEach(a => merged.push(a));                         // 폰에서 새로 초대한 사람
        s.attendees = merged;
    }
    // 킹오더일정 새 일정 숫자 (2026-11-12) — 등록 시각 · 바뀐 시각 (화면 index.html 의 scheduleChangeSig 와 같은 기준)
    const nowIso = new Date().toISOString();
    // 처음 들어온 일정은 구글이 알려 주는 만든 시각 — 캘린더를 처음 연결할 때 예전 일정이 '새 일정' 으로 쏟아지지 않게 (2026-11-12 검토)
    if (!before) s.createdAt = s.createdAt || str(ev.created) || nowIso;
    else if (changeSig(before) !== changeSig(s)) { s.changedAt = nowIso; s.changedBy = ''; }
    return s;
}

const newScheduleId = () => 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

// ---------------------------------------------------------------------------
// 그룹웨어 → 구글
//   지난번 이후 바뀐 일정만 보냅니다. 표식은 gcal_state 의 '__push' 줄에 둡니다.
// ---------------------------------------------------------------------------
export async function syncPush(env, store, ctx) {
    const mark = await store.syncState('__push');
    const since = (mark && mark.sync_token) || '1970-01-01T00:00:00Z';
    const startedAt = new Date().toISOString();
    const out = { sent: 0, created: 0, deleted: 0, skipped: 0, errors: [], deferred: 0 };

    const PUSH_LIMIT = 300;
    const rows = (await store.call('GET', `schedules?select=id,data,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=${PUSH_LIMIT}`)) || [];
    // 다음 표식 (v1.1.83): 다 보냈으면 시작 시각, 시간이 다 돼 멈췄으면 못 보낸 첫 일정 바로 앞(1ms 전)까지만 —
    // 다음 맞추기에서 그 일정부터 다시 봅니다(앞 일정이 한 번 더 보여도 내용이 같으면 건너뜀). 300개를 꽉 채워 받았으면 마지막 일정까지만.
    let nextMark = rows.length >= PUSH_LIMIT ? rows[rows.length - 1].updated_at : startedAt;
    for (let ri = 0; ri < rows.length; ri++) {
        const r = rows[ri];
        if (pastSoft(store)) {
            const t = Date.parse(r.updated_at);
            nextMark = Number.isFinite(t) ? new Date(t - 1).toISOString() : since;
            out.deferred = rows.length - ri;
            break;
        }
        const s = Object.assign({ id: r.id }, r.data);
        try {
            // 취소 · 삭제 표시한 일정 (2026-10-30) — 그룹웨어에는 '취소됨 · 삭제됨' 으로 남기고 구글에서는 지웁니다. 되살리면 새로 만듭니다.
            if (s.offState) {
                const off = await store.link(s.id);
                if (off) { await deleteEvent(env, store, off.google_calendar_id, off.google_event_id).catch(() => {}); await store.dropLink(s.id); out.deleted++; }
                else out.skipped++;
                continue;
            }
            const key = calendarKeyOf(s, ctx);
            const cal = key && ctx.calByKey.get(key);
            if (!cal || !cal.google_calendar_id) { out.skipped++; continue; }     // 아직 안 만든 캘린더

            const ev = toGoogleEvent(s, ctx);
            const hash = hashOf(ev);
            const link = await store.link(s.id);
            if (link && link.content_hash === hash) { out.skipped++; continue; }  // 안 바뀜 (되돌이 방지)

            if (link && link.google_calendar_id === cal.google_calendar_id) {
                await patchEvent(env, store, cal.google_calendar_id, link.google_event_id, ev);
                out.sent++;
            } else {
                if (link) await deleteEvent(env, store, link.google_calendar_id, link.google_event_id).catch(() => {});  // 캘린더가 바뀐 일정
                const made = await insertEvent(env, store, cal.google_calendar_id, ev);
                await store.saveLink({ kob_id: s.id, google_calendar_id: cal.google_calendar_id, google_event_id: made.id, content_hash: hash, gcal_updated: made.updated, last_dir: 'push' });
                out.created++;
                continue;
            }
            await store.saveLink({ kob_id: s.id, google_calendar_id: cal.google_calendar_id, google_event_id: link.google_event_id, content_hash: hash, last_dir: 'push' });
        } catch (e) {
            out.errors.push({ id: s.id, error: e.message });
        }
    }

    // 그룹웨어에서 지운 일정 → 구글에서도 지웁니다 (시간이 다 됐으면 다음 맞추기에서)
    if (!pastSoft(store)) try {
        const [idRows, linkRows] = await Promise.all([
            store.call('GET', 'schedules?select=id&limit=5000'),
            store.call('GET', 'gcal_links?select=kob_id,google_calendar_id,google_event_id&limit=5000')
        ]);
        const ids = new Set((idRows || []).map(x => x.id));
        const links = linkRows || [];
        for (const l of links) {
            if (ids.has(l.kob_id)) continue;
            await deleteEvent(env, store, l.google_calendar_id, l.google_event_id).catch(() => {});
            await store.dropLink(l.kob_id);
            out.deleted++;
        }
    } catch (e) { out.errors.push({ id: '(삭제 확인)', error: e.message }); }

    await store.saveSyncState({ google_calendar_id: '__push', sync_token: nextMark, last_sync_at: startedAt, last_error: out.errors.length ? out.errors[0].error : null });
    return out;
}

// ---------------------------------------------------------------------------
// 구글 → 그룹웨어
//   캘린더마다 "지난번 이후 바뀐 것만" 받아 옵니다.
// ---------------------------------------------------------------------------
const PULL_PARALLEL = 6;                 // 구글에 동시에 묻는 캘린더 수
export async function syncPull(env, store, ctx) {
    const out = { added: 0, updated: 0, deleted: 0, skipped: 0, errors: [], calMs: [], fetchMs: 0, stateSkipped: 0, deferred: 0 };
    const [calRows, stateRows] = await Promise.all([
        store.calendars(),
        store.syncStates ? store.syncStates().catch(() => null) : null       // 못 읽으면 예전처럼 캘린더마다 읽습니다
    ]);
    const cals = (calRows || []).filter(c => c.google_calendar_id);
    const stateOf = Array.isArray(stateRows) ? new Map(stateRows.map(s => [s.google_calendar_id, s])) : null;
    const first = cals.length ? Math.floor(Math.random() * cals.length) : 0;     // 시작하는 캘린더를 매번 바꿉니다

    // 구글에 묻는 부분만 PULL_PARALLEL 개씩 동시에 합니다 (v1.1.69 — 캘린더 47개를 순서대로 물으면 23초 걸렸음).
    // 그룹웨어에 쓰는 처리(아래 반복)는 예전처럼 캘린더 순서대로 한 개씩이라 결과는 같습니다.
    const fetched = new Array(cals.length);
    const tFetch = Date.now();
    if (cals.length) {
        try { await accessToken(env, store); } catch (e) { /* 아래 캘린더별 오류로 이어집니다 */ }   // 출입증을 한 번만 받아 두고 동시에 씁니다
        let next = 0;
        const worker = async () => {
            while (next < cals.length) {
                if (pastSoft(store)) return;                        // 시간이 다 됨 — 남은 캘린더는 다음 맞추기에서 (v1.1.83)
                const i = (first + next++) % cals.length;
                const calId = cals[i].google_calendar_id, t = Date.now();
                let dbMs = 0;
                try {
                    const st = stateOf ? (stateOf.get(calId) || null) : await store.syncState(calId);
                    dbMs = Date.now() - t;                              // 상태 읽기(Supabase)에 걸린 시간 — 느릴 때 구글 탓인지 가려 보려고
                    let res, reset = false;
                    try { res = await listChanges(env, store, calId, st && st.sync_token, /응답 없음/.test(str(st && st.last_error))); }
                    catch (e) {
                        if (e.status !== 410) throw e;
                        res = await listChanges(env, store, calId, null);      // 표식이 낡으면 처음부터 다시
                        reset = true;                                          // 새 표식을 꼭 저장해야 합니다
                    }
                    fetched[i] = { st, res, reset, ms: Date.now() - t, dbMs };
                } catch (e) { fetched[i] = { err: e, ms: Date.now() - t, dbMs }; }
            }
        };
        await Promise.all(Array.from({ length: Math.min(PULL_PARALLEL, cals.length) }, worker));
    }
    out.fetchMs = Date.now() - tFetch;

    for (let ci = 0; ci < cals.length; ci++) {
        const cal = cals[ci], f = fetched[ci];
        const calId = cal.google_calendar_id;
        // 시간이 다 돼 묻지 못했거나(여러 쪽 받다 멈춤 포함) 상한으로 끊긴 캘린더 — 오류로 남기지 않고 표식도 그대로, 다음 맞추기에서 받습니다.
        // 이미 받아 온 캘린더는 시간이 지났어도 처리합니다(버리면 느린 날 아무것도 못 맞춤). 처리 중 상한에 닿으면 남은 요청이 끊겨 넘김으로 셉니다.
        if (!f || (f.err && (f.err.deferred || f.err.capped)) || (store.signal && store.signal.aborted)) { out.deferred++; continue; }
        const tCal = Date.now();                      // 캘린더 하나에 걸린 시간 (속도 측정용, v1.1.68)
        try {
            if (f.err) throw f.err;
            const st = f.st, res = f.res;

            for (const ev of res.items) {
                if (store.signal && store.signal.aborted) throw deferredError();   // 처리 중 상한 — 표식을 저장하지 않으니 다음에 다시(이미 한 것은 내용이 같아 건너뜀)
                // 반복 일정의 회차(singleEvents 로 펼쳐져 옴) — 우리가 보낸 반복이면 원래 일정을 덮지 않습니다 (2026-10-12).
                // 폰에서 한 회차만 지웠으면 그 날을 원래 일정의 '지운 회차' 로 남깁니다.
                if (ev.recurringEventId) {
                    const masterLink = await store.linkByEvent(calId, ev.recurringEventId);
                    if (masterLink) {
                        if (str(ev.status) === 'cancelled' && ev.originalStartTime) {
                            const m = await store.schedule(masterLink.kob_id);
                            const day = ev.originalStartTime.date ? str(ev.originalStartTime.date) : seoulParts(ev.originalStartTime.dateTime).date;
                            if (m && m.recur && day && (m.recur.exdates || []).indexOf(day) < 0) {
                                const data = Object.assign({}, m, { recur: Object.assign({}, m.recur, { exdates: (m.recur.exdates || []).concat([day]).sort() }) });
                                delete data.__rev;
                                await store.saveSchedule(masterLink.kob_id, data, '구글 캘린더');
                                await store.saveLink(Object.assign({}, masterLink, { content_hash: hashOf(toGoogleEvent(data, ctx)), last_dir: 'pull' }));
                                out.updated++;
                                continue;
                            }
                        }
                        out.skipped++;
                        continue;
                    }
                }
                const link = await store.linkByEvent(calId, ev.id);

                if (str(ev.status) === 'cancelled') {                  // 폰에서 지웠습니다
                    if (link) { await store.dropSchedule(link.kob_id); await store.dropLink(link.kob_id); out.deleted++; }
                    else out.skipped++;
                    continue;
                }

                const before = link ? await store.schedule(link.kob_id) : null;
                const kobId = link ? link.kob_id : ((ev.extendedProperties && ev.extendedProperties.private && ev.extendedProperties.private.kobId) || newScheduleId());
                const s = fromGoogleEvent(ev, cal, before, ctx);
                s.id = kobId;

                const hash = hashOf(toGoogleEvent(s, ctx));
                if (link && link.content_hash === hash) { out.skipped++; continue; }   // 방금 우리가 보낸 것

                // id 는 자료 안에도 남깁니다 — 화면은 s.id 로 일정을 찾습니다 (빼고 저장했더니 폰 일정을 눌러도 안 열렸음 · 2026-09-28)
                const data = Object.assign({}, s); delete data.__rev;
                await store.saveSchedule(kobId, data, '구글 캘린더');
                await store.saveLink({ kob_id: kobId, google_calendar_id: calId, google_event_id: ev.id, content_hash: hash, gcal_updated: ev.updated, last_dir: 'pull' });
                if (before) out.updated++; else out.added++;
            }

            // 바뀐 것이 없으면 상태를 다시 저장하지 않습니다 (v1.1.70 — 47개를 저장하느라 5.4초 걸렸음, 건당 약 0.11초).
            // 지난번 표식은 그대로 쓸 수 있고(받아 보면 같은 빈 결과), 캘린더별 last_sync_at 은 어디서도 읽지 않습니다.
            // 저장해야 하는 경우: 바뀐 일정이 있음 · 표식이 없었음(처음) · 지난 오류를 지워야 함 · 표식이 낡아 처음부터 다시 받음(410).
            if (res.items.length === 0 && !f.reset && st && st.sync_token && !st.last_error) out.stateSkipped++;
            else await store.saveSyncState({ google_calendar_id: calId, sync_token: res.syncToken || (st && st.sync_token) || null, last_sync_at: new Date().toISOString(), last_error: null });
        } catch (e) {
            if (e.deferred || e.capped) { out.deferred++; continue; }
            out.errors.push({ calendar: cal.key, error: e.message });
            await store.saveSyncState({ google_calendar_id: calId, last_error: e.message, last_sync_at: new Date().toISOString() }).catch(() => {});
        }
        out.calMs.push([cal.key, f.ms + (Date.now() - tCal), f.dbMs || 0]);
    }
    return out;
}

// 화면(브라우저)이 부를 때 건너뛰는 간격 (v1.1.81) — 서버 예약 실행이 1분마다 맞추므로, 그 사이에 화면이 또 맞추지 않게 55초.
// 예전 20초일 때는 일정 화면을 연 사람마다 1분마다 47개 캘린더를 다시 물어 예약 실행과 겹쳐 돌았음
// (12/9 운영: 화면 요청 하루 40건 · 조회 90% 6.7초, 하루 최대 1회 20.9초 중 구글 조회 19.4초).
// 예약 실행이 멈추면 55초 뒤부터는 화면이 대신 맞춥니다. 관리자 [지금 맞추기](force)는 기다리지 않습니다.
// v1.1.83: 55초 → 120초. 예약 실행도 1분 간격이라 55초면 화면 요청 10번 중 1번꼴로 예약 실행과 같이 47개를 다시 물었음
// (12/10 운영: 일정 화면 최근 1시간 보고 6건 모두 화면 맞추기 7~8초, 일정 조회 90% 1.03초 · 전날 172ms). 이제 예약 실행이 한 번 이상 빠졌을 때만 화면이 맞춥니다.
export const BROWSER_SYNC_GAP_MS = 120000;
// 마지막 맞추기 시작(__push 의 last_sync_at)이 gapMs 안이면 true
export function recentlySynced(mark, gapMs, now = Date.now()) {
    if (!gapMs || !mark || !mark.last_sync_at) return false;
    const t = new Date(mark.last_sync_at).getTime();
    return Number.isFinite(t) && now - t >= 0 && now - t < gapMs;
}

// 둘 다 — 보내고 나서 받아옵니다.
// 부르는 곳이 셋입니다: 1분마다 도는 예약 실행 · 일정 화면을 보고 있는 브라우저 · 관리자의 [지금 맞추기].
// 여럿이 동시에 불러도 구글을 들볶지 않도록, 방금 돌았으면 건너뜁니다(minGapMs).
export async function syncBoth(env, opts) {
    const runAc = new AbortController();
    const store = gcalStore(env, { signal: runAc.signal });
    const acc = await store.account();
    if (!acc || !acc.refresh_token) return { ok: false, error: '구글 계정이 연결되지 않았습니다.' };

    const gap = (opts && opts.minGapMs) || 0;
    if (gap) {
        const mark = await store.syncState('__push');
        if (recentlySynced(mark, gap)) return { ok: true, skipped: '방금 동기화되었습니다.' };
    }
    const t0 = Date.now();
    store.deadline = t0 + syncTimes.soft;                                    // 이 뒤로는 새로 시작하지 않음 (v1.1.83)
    const hardTimer = setTimeout(() => runAc.abort(), syncTimes.hard);       // 이때는 남은 요청도 모두 끊음
    let ctx = null, push = null, pull = null, tBuild = 0, tPush = 0, capped = '';
    try {
        ctx = await buildContext(env, store);
        tBuild = Date.now();
        push = await syncPush(env, store, ctx);
        tPush = Date.now();
        store.deadline = Math.min(store.deadline, tPush + syncTimes.pull);        // 받기는 8초까지만 새로 묻습니다 (v1.1.84)
        pull = await syncPull(env, store, ctx);
    } catch (e) {
        if (!(e.capped || runAc.signal.aborted)) throw e;
        capped = e.message;                                                  // 상한에 닿음 — 저장 못 한 것은 다음 맞추기에서 다시
    } finally { clearTimeout(hardTimer); }
    const t3 = Date.now();
    push = push || { sent: 0, created: 0, deleted: 0, skipped: 0, errors: [], deferred: 0 };
    pull = pull || { added: 0, updated: 0, deleted: 0, skipped: 0, errors: [], calMs: [], fetchMs: 0, stateSkipped: 0, deferred: 0 };
    const end1 = tBuild || t3, end2 = tPush || (tBuild ? t3 : end1);
    const ms = { total: t3 - t0, build: end1 - t0, push: end2 - end1, pull: t3 - end2,
        fetch: pull.fetchMs || 0, skipSave: pull.stateSkipped || 0, cals: (pull.calMs || []).length,
        deferred: (push.deferred || 0) + (pull.deferred || 0), capped: capped ? 1 : 0 };
    const logStore = gcalStore(env);                                         // 기록은 상한과 무관하게 남깁니다
    await Promise.all([recordTiming(logStore, ms, pull.calMs, (opts && opts.source) || ''), recordDay(logStore, ms.total)]);
    return { ok: true, push, pull, ms, capped: capped || undefined };
}

// 속도 측정 (v1.1.68) — 동기화가 왜 느린지 숫자로 보려고, 최근 24시간 중 가장 오래 걸린 1회를 남깁니다.
// 단계별 시간(준비 · 보내기 · 받기)과 가장 느린 캘린더 5개, 부른 곳(cron · 화면 · 관리자)만 남기고 일정 내용은 남기지 않습니다.
// 기록이 실패해도 동기화에는 영향이 없습니다. 관리자 상태 조회(/api/calendar/status)의 timing 에서 읽습니다.
export async function recordTiming(store, ms, calMs, source) {
    try {
        const cur = await store.syncState('__timing_max');
        let curTotal = -1, fresh = false;
        if (cur && cur.last_sync_at && Date.now() - new Date(cur.last_sync_at).getTime() < 24 * 3600 * 1000) {
            fresh = true;
            try { curTotal = Number(JSON.parse(cur.sync_token).total) || 0; } catch (e) { curTotal = 0; }
        }
        if (fresh && ms.total <= curTotal) return;
        const slow = (calMs || []).slice().sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => ({ k: x[0], ms: x[1], db: x[2] || 0 }));   // db = 그중 상태 읽기(Supabase) 시간 (v1.1.83)
        await store.saveSyncState({ google_calendar_id: '__timing_max', sync_token: JSON.stringify(Object.assign({}, ms, { src: source, slow })), last_sync_at: new Date().toISOString(), last_error: null });
    } catch (e) { /* 측정 기록 실패는 무시 */ }
}

// 하루 평균 (v1.1.84) — __timing_max 는 하루 중 가장 느린 1회라 평소 속도를 알 수 없음. 한국 날짜별 횟수 · 합계 · 10초 넘은 횟수를 남기고 전날 것도 함께 둡니다.
// 동시에 두 번 돌면 한 번이 빠질 수 있지만(합계 참고용) 동기화에는 영향이 없습니다.
export async function recordDay(store, total, now = Date.now()) {
    try {
        const day = new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
        const cur = await store.syncState('__timing_day');
        let v = null; try { v = JSON.parse(cur.sync_token); } catch (e) { v = null; }
        if (!v || v.day !== day) v = { day, n: 0, sum: 0, over10: 0, prev: v ? { day: v.day, n: v.n, sum: v.sum, over10: v.over10 } : null };
        v.n++; v.sum += Math.round(total); if (total > 10000) v.over10++;
        await store.saveSyncState({ google_calendar_id: '__timing_day', sync_token: JSON.stringify(v), last_sync_at: new Date(now).toISOString(), last_error: null });
    } catch (e) { /* 측정 기록 실패는 무시 */ }
}
// 화면 · 속도 조회에 내보내는 모양 — { today: { day, n, avg, over10 }, prev: {…} }
export function dayStats(token) {
    let v = null; try { v = JSON.parse(token); } catch (e) { return null; }
    const f = (x) => x && x.n ? { day: x.day, n: x.n, avg: Math.round(x.sum / x.n), over10: x.over10 || 0 } : null;
    return v ? { today: f(v), prev: f(v.prev) } : null;
}

// 연결된 구글 계정 주소 — userinfo 는 범위가 달라 못 읽으므로 캘린더 쪽에서 가져옵니다
export async function connectedEmail(env, store) {
    const r = await gapi(env, store, 'GET', '/calendars/primary');
    return str(r && r.id);
}
