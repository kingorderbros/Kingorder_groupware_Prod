// 화면 스타일(Tailwind) 미리 만들기 설정 (2026-11-30, v1.1.57)
//   예전에는 cdn.tailwindcss.com 이 접속할 때마다 화면을 훑어 스타일을 만들었음(약 0.3초) → 미리 만든 css/tw.css 를 씀
//   만들기: npm run build:css   ·  npm run check 가 css/tw.css 가 최신인지 확인합니다(새 class 를 쓰면 다시 만들어 함께 올림)
//   버전은 CDN 과 같은 3.4.17, 설정은 CDN 기본값 그대로(따로 바꾼 것 없음)
const COLORS = ['slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'].join('|');
module.exports = {
    content: ['./index.html', './js/kob-auth.js', './js/kob-db.js', './js/kob-files.js', './js/kob-presence.js', './js/kob-push.js', './js/kob-reads.js', './js/kob-store.js'],
    // 코드에서 색 이름을 이어 붙여 만드는 class (bg-${f.color}-50 · 'border-' + c.color + '-200' · lg:grid-cols-${…}) — 훑어서는 찾지 못해 미리 넣어 둠
    safelist: [
        { pattern: new RegExp(`^(bg|text|border|accent)-(${COLORS})-(50|100|200|500|600|700)$`), variants: ['hover'] },
        ...COLORS.split('|').map(c => `bg-${c}-50/50`),
        'lg:grid-cols-2', 'lg:grid-cols-5'
    ],
    theme: { extend: {} },
    plugins: []
};
