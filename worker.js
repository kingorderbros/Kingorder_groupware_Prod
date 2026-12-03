// ==================== Cloudflare Worker 입구 (2026-09-21) ====================
// Cloudflare 대시보드의 "Import a repository" 는 Pages 가 아니라 **Worker** 를 만듭니다.
// 그래서 이 저장소를 Worker 로도 돌아가게 했습니다 — 정적 파일(index.html · js · assets …)은
// Workers Static Assets(wrangler.toml 의 [assets]) 가 내주고, /api/* 만 여기서 받아
// functions/api/[[route]].js 의 onRequest 로 넘깁니다. 그 파일은 Pages Functions 모양
// (context.request · context.env) 그대로라 두 방식 모두에서 같은 코드가 돕니다.
import { onRequest } from './functions/api/[[route]].js';
import { syncBoth } from './functions/api/_gcal.js';
import { autoPull as inboundAutoPull } from './functions/api/_inbound.js';
import { runScheduleReminders } from './functions/api/_reminders.js';
import { notifyInboundAdded } from './functions/api/_inbound_notify.js';
import { runProgressReminders } from './functions/api/_progress_remind.js';

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
            return onRequest({
                request, env, params: {}, data: {},
                waitUntil: (p) => ctx.waitUntil(p),
                next: () => env.ASSETS.fetch(request),
            });
        }
        return env.ASSETS.fetch(request);
    },

    // 1분마다 — 구글 캘린더와 주고받습니다 (wrangler.toml 의 [triggers]).
    // 구글이 알려 주는 방식(웹훅)은 도메인 확인이 필요해 지금은 못 씁니다. 도메인을 붙이면 그때 바꿉니다.
    async scheduled(event, env, ctx) {
        // 일정 알림 (2026-10-23) — 알림 시각이 된 일정을 알림함 · 폰/PC 푸시로. 하위 요청이 적어 먼저 돌립니다.
        ctx.waitUntil((async () => {
            try {
                const r = await runScheduleReminders(env);
                if (r && r.made) console.log('[일정 알림]', JSON.stringify(r));
            } catch (e) {
                console.error('[일정 알림] 실패', e && e.message);
            }
        })());
        // 진행 내역 업데이트 요청 (2026-11-20) — 평일 09:00~09:09 에만 점검, 3일 넘게 내역이 없는 영업 진행 건의 담당자에게
        ctx.waitUntil((async () => {
            try {
                const r = await runProgressReminders(env);
                if (r && r.made) console.log('[진행 내역 알림]', JSON.stringify(r));
            } catch (e) {
                console.error('[진행 내역 알림] 실패', e && e.message);
            }
        })());
        ctx.waitUntil((async () => {
            try {
                const r = await syncBoth(env, { source: 'cron' });
                if (!r.ok) return;                       // 아직 연결 안 됨 — 조용히 넘어갑니다
                const n = r.push.created + r.push.sent + r.push.deleted + r.pull.added + r.pull.updated + r.pull.deleted;
                if (n) console.log('[구글캘린더]', JSON.stringify(r));
            } catch (e) {
                console.error('[구글캘린더] 동기화 실패', e && e.message);
            }
        })());
        // 인바운드 자동 수집 (2026-10-08) — 인바운드 관리 › 수집 · 연결에서 켠 소스만, 정한 간격마다 (기본은 모두 꺼짐)
        ctx.waitUntil((async () => {
            try {
                const r = await inboundAutoPull(env);
                if (r && r.ran) console.log('[인바운드 수집]', JSON.stringify(r.ran));
                // 새로 들어온 건은 배정 본부 직원에게 알림함 · 푸시로 (2026-11-19) — 실패해도 '수집 실패'로 적히지 않게 따로
                if (r && r.added && r.added.length) {
                    try { console.log('[인바운드 알림]', JSON.stringify(await notifyInboundAdded(env, r.added))); }
                    catch (e) { console.error('[인바운드 알림] 실패', e && e.message); }
                }
            } catch (e) {
                console.error('[인바운드 수집] 실패', e && e.message);
            }
        })());
    },
};
