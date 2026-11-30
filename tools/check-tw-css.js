// css/tw.css 가 지금 화면(index.html · js/*.js)에 맞게 만들어져 있는지 확인 (2026-11-30, v1.1.57)
//   다르면: npm run build:css 로 다시 만들어 함께 올립니다. 새 class 를 썼는데 다시 만들지 않으면 그 부분 모양이 빠집니다.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const tmp = path.join(os.tmpdir(), 'kob-tw-check-' + process.pid + '.css');
const bin = path.join(ROOT, 'node_modules', '.bin', 'tailwindcss');
if (!fs.existsSync(bin)) { console.error('tailwindcss 가 없습니다 — npm install 후 다시 실행해 주세요.'); process.exit(1); }
execFileSync(bin, ['-c', 'tailwind.config.js', '-i', 'css/tw.src.css', '-o', tmp], { cwd: ROOT, stdio: 'ignore' });
const want = fs.readFileSync(tmp, 'utf8'); fs.unlinkSync(tmp);
const have = fs.existsSync(path.join(ROOT, 'css/tw.css')) ? fs.readFileSync(path.join(ROOT, 'css/tw.css'), 'utf8') : '';
if (want !== have) { console.error('✗ css/tw.css 가 최신이 아닙니다 — npm run build:css 를 실행해 함께 올려 주세요.'); process.exit(1); }
console.log('✓ css/tw.css 최신 (' + Math.round(have.length / 1024) + 'KB)');
