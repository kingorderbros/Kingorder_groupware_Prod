// ==================== 킹오더브라더스 서비스 워커 ====================
// 세 화면(그룹웨어 · 파트너센터 · 운행일지)이 같은 문서를 ?mode= 로 갈라 쓰므로
// 서비스 워커도 하나만 둡니다. (2026-09-05)
//
// 화면(HTML)은 자주 고쳐지므로 **네트워크 먼저**, 안 되면 캐시로 — 옛 화면이 남지 않게 합니다.
// 스크립트(js) · 스타일(css) · 설정도 **네트워크 먼저** 입니다 (2026-09-28).
//   예전에는 캐시 먼저라, 배포 뒤에도 옛 js/kob-store.js · js/kob-auth.js 를 계속 써서
//   새 화면(index.html)과 옛 스크립트가 섞여 돌았습니다 — 파트너센터 로그인이 안 되던 원인.
// 그림 · 글꼴처럼 잘 안 바뀌는 파일만 **캐시 먼저** 로 빠르게 띄웁니다.
// 운행일지 등 /api/ 요청은 캐시하지 않습니다 — 지난 값이 남으면 안 되는 자료입니다.
const CACHE = 'kob-dev-v4';   // 이름을 올리면 activate 에서 옛 캐시를 지웁니다 (2026-09-05 · v3 2026-09-28 옛 스크립트 정리 · v4 2026-09-29 푸시 알림)
const OFFLINE_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>연결 없음</title></head>
<body style="font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:#f8fafc;color:#334155">
<div style="text-align:center;padding:24px">
  <p style="font-size:40px;margin:0 0 8px">📡</p>
  <h1 style="font-size:18px;margin:0 0 6px">네트워크에 연결되어 있지 않습니다</h1>
  <p style="font-size:13px;color:#64748b;margin:0">네트워크 연결 후 다시 시도해 주세요.</p>
</div></body></html>`;

self.addEventListener('install', (e) => {
    self.skipWaiting();                       // 새 버전을 곧바로 씁니다
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));   // 옛 캐시 정리
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;                       // 저장·전송은 그대로 통과
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;        // 바깥 주소(CDN 등)는 건드리지 않습니다
    if (url.pathname.startsWith('/api/')) return;           // 자료 요청은 캐시하지 않습니다
    // manifest 는 홈 화면 이름이 바뀔 수 있어 캐시하지 않습니다 —
    // 캐시가 남으면 이름을 고쳐도 옛 이름으로 계속 담깁니다. (2026-09-05)
    if (url.pathname.endsWith('.webmanifest')) return;

    // 화면 이동 · HTML · 스크립트 · 스타일 — 네트워크 먼저 (안 되면 캐시)
    const code = /\.(js|mjs|css|json)$/i.test(url.pathname);
    if (code || req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        e.respondWith((async () => {
            try {
                const fresh = await fetch(req, code ? { cache: 'no-cache' } : undefined);
                if (fresh && fresh.ok) {
                    const cache = await caches.open(CACHE);
                    cache.put(req, fresh.clone());
                }
                return fresh;
            } catch (err) {
                const hit = await caches.match(req, { ignoreSearch: true });
                if (hit) return hit;
                if (code) return new Response('', { status: 504, statusText: 'Offline' });
                return new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
            }
        })());
        return;
    }

    // 딸린 파일 — 캐시 먼저, 없으면 받아서 담아 둡니다
    e.respondWith((async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        try {
            const fresh = await fetch(req);
            if (fresh && fresh.ok && fresh.type === 'basic') {
                const cache = await caches.open(CACHE);
                cache.put(req, fresh.clone());
            }
            return fresh;
        } catch (err) {
            return new Response('', { status: 504, statusText: 'Offline' });
        }
    })());
});

// ==================== 폰 · PC 푸시 알림 (2026-09-29 · 9단계) ====================
// 서버(/api/push/send)가 보낸 알림을 띄우고, 누르면 그룹웨어를 열어 알림함을 펼칩니다.
self.addEventListener('push', (e) => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: '킹오더 그룹웨어', body: e.data ? e.data.text() : '' }; }
    e.waitUntil(self.registration.showNotification(d.title || '킹오더 그룹웨어', {
        body: d.body || '',
        tag: d.tag || undefined,                     // 같은 알림이 두 번 오면 하나로
        icon: 'assets/pwa/icon-192.png',
        badge: 'assets/pwa/icon-192.png',
        data: { url: d.url || '/' }
    }));
});
self.addEventListener('notificationclick', (e) => {
    e.notification.close();
    const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
    e.waitUntil((async () => {
        const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        // 이미 열린 그룹웨어 창이 있으면 그 창으로 (파트너센터 · 운행일지 창은 빼고)
        // 일정 알림(?mode=calendar&schedule=…)은 열린 킹오더일정 창에서 그 일정을 엽니다 (2026-11-12)
        const sid = new URL(url).searchParams.get('schedule');
        if (/[?&]mode=calendar/.test(url)) {
            const cal = list.find(c => c.url.startsWith(self.location.origin) && /[?&]mode=calendar/.test(c.url));
            if (cal) { cal.postMessage({ type: 'kob-open-schedule', id: sid }); return cal.focus(); }
            return self.clients.openWindow(url);
        }
        const hit = list.find(c => c.url.startsWith(self.location.origin) && !/[?&]mode=(partner|mobile|calendar)/.test(c.url));
        if (hit) { hit.postMessage({ type: 'kob-open-noti', id: new URL(url).searchParams.get('noti') || '' }); return hit.focus(); }   // 누른 알림 번호 — 화면이 읽음으로 (2026-11-30)
        return self.clients.openWindow(url);
    })());
});
