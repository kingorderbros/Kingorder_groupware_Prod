// 사용법: node tools/e2e-menu-reply-kakao-channel.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-09 — 메뉴 조치 입력 · 조치회신방식에 '카카오채널'(카카오톡 바로 아래). 메뉴 조치 입력 창 · 등록 후 [수정] 창 · 업무이력 상세 · 엑셀
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':p.endsWith('.png')?'image/png':'application/octet-stream'});r.end(b);});});
srv.listen(8897,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.setViewport({width:1400,height:900});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));pg.on('dialog',d=>{errs.push('dialog: '+d.message());d.accept();});
 await pg.goto('http://localhost:8897/',{waitUntil:'networkidle0'});await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const res=[];const ok=(n,c,d)=>res.push([n,!!c,d]);
 const out=await pg.evaluate(()=>{
   const r={};const def=wcDef('ops');
   navigate('ops-work-center',document.getElementById('nav-ops-work-center'));
   const w={id:'W-E2E-MRK',type:'menu',title:'메뉴',company:'시험매장',customerId:'',status:'received',receiver:'정장훈',assignee:'',receivedAt:'2026-12-09',receivedTime:'11:32',memo:'주류 추가',extra:{},contact:'010',channel:'전화',priority:'normal',actionNote:'',replyMethod:''};
   def.works.unshift(w);
   // 메뉴 조치 입력 창
   openMenuActionModal('ops','W-E2E-MRK');
   const sel=document.getElementById('mnu-W-E2E-MRK-reply');
   r.opts=sel?[...sel.options].map(o=>o.text):[];
   document.getElementById('mnu-W-E2E-MRK-reply').value='카카오채널';
   const note=document.querySelector('#menu-action-body textarea'); if(note) note.value='메뉴 추가 후 채널로 답변완료함';
   completeMenuAction('ops','W-E2E-MRK');
   r.saved=w.replyMethod; r.status=w.status; r.modalClosed=document.getElementById('menu-action-modal').classList.contains('hidden');
   // 업무이력 상세에 그대로
   openWorkHistoryDetail('ops','W-E2E-MRK');
   r.detail=document.getElementById('wc-history-body').innerText.includes('카카오채널');
   // 등록 후 [수정] 창 목록
   openWorkOwnEdit('ops','W-E2E-MRK');
   const es=document.getElementById('woe-a-replyMethod');
   r.editOpts=es?[...es.options].map(o=>o.value).filter(Boolean):[];
   r.editSel=es?es.value:'';
   if(typeof closeWorkOwnEdit==='function') closeWorkOwnEdit(); else document.getElementById('work-own-edit-modal').classList.add('hidden');
   closeWorkHistoryDetail();
   def.works=def.works.filter(x=>x.id!=='W-E2E-MRK');
   return r;
 });
 const want=['선택 안 함','전화','문자','카카오톡','카카오채널','이메일','방문','기타'];
 ok('메뉴 조치 입력 창 목록: 카카오톡 바로 아래 카카오채널',JSON.stringify(out.opts)===JSON.stringify(want),out.opts);
 ok('카카오채널 고르고 조치완료 → 저장 · 완료',out.saved==='카카오채널'&&out.status==='done'&&out.modalClosed,out);
 ok('업무이력 상세에 카카오채널',out.detail,out);
 ok('등록 후 [수정] 창 목록도 같음 · 저장 값 선택됨',JSON.stringify(out.editOpts)===JSON.stringify(want.slice(1))&&out.editSel==='카카오채널',out);
 res.forEach(([n,c,d])=>console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(d))));
 console.log('errors:',errs.length?errs:'없음');const fail=res.filter(x=>!x[1]).length+errs.length;console.log(fail?`실패 ${fail}`:`통과 ${res.length}`);
 await br.close();srv.close();process.exit(fail?1:0);});
