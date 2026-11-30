// 사용법: node tools/e2e-tw-same.js   (맥 크롬 헤드리스 · 인터넷 필요 · npm run check 에는 넣지 않음)
// 미리 만든 css/tw.css(v1.1.57)와 예전 CDN(cdn.tailwindcss.com)의 화면이 같은지 — 같은 가짜 자료로 모든 메뉴 화면 · 파트너센터 · 운행일지 · 킹오더일정을 열어
// 모든 요소의 계산된 모양(크기 · 여백 · 색 · 글자 · 테두리 · 배치 등)을 비교합니다.
const http = require('http'), fs = require('fs'), path = require('path'), pp = require('puppeteer-core'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const NEW = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const OLD = NEW.replace('<link rel="stylesheet" href="css/tw.css">', '').replace('<!-- Tailwind CSS — 미리 만든', '<script src="https://cdn.tailwindcss.com"></script><!-- ');
function serve(port, html) {
    return http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(html); }
        if (p === '/config/app-config.js') { r.writeHead(200); return r.end(`window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};`); }
        if (p.startsWith('/api/')) { r.writeHead(404); return r.end('{}'); }
        fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': p.endsWith('.css') ? 'text/css' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(b); }); }).listen(port);
}
const PROPS = ['display', 'position', 'width', 'height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'color', 'background-color', 'font-size', 'font-weight', 'line-height', 'border-top-width', 'border-top-color', 'border-radius', 'flex-direction', 'justify-content', 'align-items', 'gap', 'grid-template-columns', 'opacity', 'visibility', 'z-index', 'box-shadow', 'text-align', 'overflow-x', 'white-space', 'top', 'left'];
const SECTIONS = 'dashboard-personal admin-center archive calendar-center collab-center common common-contract exec-center inbound-center it it-work-center management management-work-center ops ops-work-center org-chart partner-center-it partner-center-ops partner-center-payment partner-center-sales payment payment-work-center project-center sales sales-consulting sales-customers sales-quote sales-supply sales-work-center settings team-overview'.split(' ');
async function shots(br, port, w, h) {
    const pg = await br.newPage(); await pg.setViewport({ width: w, height: h });
    const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 150))); pg.on('dialog', d => d.dismiss());
    const out = {};
    const grab = async (key) => { await new Promise(r => setTimeout(r, 900)); out[key] = await pg.evaluate((PROPS) => { const res = []; document.querySelectorAll('body *').forEach((el, i) => { if (el.closest('svg,script,style')) return; const cs = getComputedStyle(el); res.push((el.id || el.className && String(el.className).slice(0, 60) || el.tagName) + '|' + PROPS.map(p => cs.getPropertyValue(p)).join(';')); }); return res; }, PROPS); };
    await pg.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle0' });
    await grab('로그인');
    await pg.evaluate(() => enterApp({ email: 'daniel@kingorder.co.kr', dept: 'admin', name: '정장훈' }));
    for (const s of SECTIONS) { await pg.evaluate((s) => { try { navigate(s, document.getElementById('nav-' + s)); } catch (e) { } }, s); await grab(s); }
    await pg.evaluate(() => { try { toggleNotiPanel(); } catch (e) { } }); await grab('알림함');
    for (const m of ['mobile', 'calendar', 'partner']) { await pg.goto(`http://localhost:${port}/?mode=${m}`, { waitUntil: 'networkidle0' }); await grab('mode-' + m); }
    await pg.close(); return { out, errs };
}
(async () => {
    const a = serve(8885, OLD), b = serve(8886, NEW);
    const br = await pp.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
    let pass = 0, fail = 0;
    for (const [w, h, label] of [[1440, 900, '컴퓨터'], [390, 844, '휴대폰']]) {
        const o = await shots(br, 8885, w, h), n = await shots(br, 8886, w, h);
        for (const k of Object.keys(o.out)) {
            const A = o.out[k], B = n.out[k] || [];
            const diffs = []; const len = Math.max(A.length, B.length);
            for (let i = 0; i < len; i++) if (A[i] !== B[i]) diffs.push([A[i], B[i]]);
            if (diffs.length) { fail++; console.log(`  ✗ ${label} ${k}: ${diffs.length}곳 다름 (요소 ${A.length}/${B.length})`); diffs.slice(0, 3).forEach(d => { const x = (d[0] || '').split('|'), y = (d[1] || '').split('|'); const pa = (x[1] || '').split(';'), pb = (y[1] || '').split(';'); const ch = PROPS.map((p, j) => pa[j] !== pb[j] ? `${p}: ${pa[j]} → ${pb[j]}` : '').filter(Boolean).join(', '); console.log(`      ${x[0]} ${ch}`); }); }
            else pass++;
        }
        if (n.errs.length) { fail++; console.log('  ✗ 페이지 오류', n.errs); }
    }
    console.log(`통과 ${pass} · 실패 ${fail}`); await br.close(); a.close(); b.close(); process.exit(fail ? 1 : 0);
})();
