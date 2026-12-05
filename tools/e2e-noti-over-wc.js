// 사용법: node tools/e2e-noti-over-wc.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-05 — 모든 메뉴 화면 × 컴퓨터 · 휴대폰 폭에서 알림함 · 접속 상태 창이 맨 앞인지 (협업업무센터 고정 칸(z-20)이 알림함을 가린 일 재발 방지)
// 2026-10-26 — 알림함 · 접속 상태 창이 운영 · 영업업무센터 고객조회 칸 뒤로 숨던 문제 / 휴대폰 메뉴는 머리 줄보다 위
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.png')?'image/png':'application/octet-stream'});r.end(b);});});
srv.listen(8822,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.setViewport({width:1400,height:900});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));pg.on('dialog',d=>d.accept());
 await pg.goto('http://localhost:8822/',{waitUntil:'networkidle0'});await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const sweep=async(tag)=>pg.evaluate(async(tag)=>{
   const r={bad:[],checked:0};
   if(!collabNotifications.some(n=>String(n.id).startsWith('nx'))){for(let i=0;i<12;i++) collabNotifications.push({id:'nx'+i,type:'collab-comment',title:'시험 알림 '+i,toUser:'정장훈',detail:'내용',date:'2026-10-26',read:false});}
   refreshNotiBell();
   const onTop=(id)=>{const p=document.getElementById(id);if(!p||p.classList.contains('hidden'))return 'hidden';const b=p.getBoundingClientRect();const pts=[];[0.1,0.3,0.5,0.7,0.9].forEach(fy=>[0.1,0.5,0.9].forEach(fx=>pts.push([b.left+b.width*fx,b.top+Math.min(b.height,window.innerHeight-b.top-4)*fy])));const miss=pts.filter(([x,y])=>!p.contains(document.elementFromPoint(x,y)));const de=(el)=>el?(el.tagName+'#'+el.id+'.'+String(el.className).slice(0,50)):'화면 밖';return miss.length?('가림 '+miss.length+'/'+pts.length+' '+de(document.elementFromPoint(miss[0][0],miss[0][1]))+' @'+miss[0].map(Math.round)):true;};
   const secs=[...document.querySelectorAll('[id^="nav-"]')].map(a=>a.id.slice(4)).filter(s=>document.getElementById('sec-'+s)||true);
   for(const sec of [...new Set(secs)]){
     try{navigate(sec,document.getElementById('nav-'+sec));}catch(e){continue;}
     const main=document.querySelector('main .overflow-y-auto, main [class*="overflow-y"]'); 
     for(const scroll of [0,400]){
       document.querySelectorAll('main *').forEach(el=>{if(el.scrollHeight>el.clientHeight+50&&getComputedStyle(el).overflowY!=='visible'){el.scrollTop=scroll;el.dispatchEvent(new Event('scroll'));}});window.dispatchEvent(new Event('resize'));
       await new Promise(r=>setTimeout(r,80)); toggleNotiPanel(); const a=onTop('noti-panel'); closeNotiPanel(); r.checked++;
       if(a!==true) r.bad.push(tag+' '+sec+' 스크롤'+scroll+' 알림함: '+a);
     }
   }
   return r;
 },tag);
 const out={};
 const d=await sweep('컴퓨터'); out.desktopChecked=d.checked; out.desktopBad=d.bad;
 out.titleOneLine=await pg.evaluate(()=>{toggleNotiPanel();const h=document.querySelector('#noti-panel p.text-sm.font-bold');const ok=h.getBoundingClientRect().height<30;closeNotiPanel();return ok;});
 const closeMenu=async()=>{await pg.evaluate(()=>{const sb=document.getElementById('sidebar');sb.classList.add('-translate-x-full');document.getElementById('mobile-overlay').classList.add('hidden');});await new Promise(r=>setTimeout(r,500));};   // 넓은 화면에서 줄였으므로 메뉴를 닫힌 상태로 (휴대폰 첫 화면과 같게)
 await pg.setViewport({width:390,height:844}); await closeMenu();
 const m=await sweep('휴대폰'); out.mobileChecked=m.checked; out.mobileBad=m.bad;
 await pg.setViewport({width:768,height:1024}); await closeMenu();
 const t=await sweep('태블릿'); out.tabletChecked=t.checked; out.tabletBad=t.bad;
 out.allOnTop=!d.bad.length&&!m.bad.length&&!t.bad.length&&d.checked>20;
 await pg.setViewport({width:390,height:844});
 // 휴대폰 — 메뉴를 열면 머리 줄보다 위
 await pg.evaluate(()=>toggleSidebar()); await new Promise(r=>setTimeout(r,600));
 out.mobileSidebar=await pg.evaluate(()=>{ const sb=document.getElementById('sidebar'); const b=sb.getBoundingClientRect(); const el=document.elementFromPoint(Math.min(b.right-10,120),30); const ok=sb.contains(el); toggleSidebar(); return ok; });
 const expect={allOnTop:true,titleOneLine:true,mobileSidebar:true};
 const bad=Object.keys(expect).filter(k=>out[k]!==expect[k]);
 console.log(JSON.stringify(out));console.log(bad.length?'실패: '+bad.join(', '):'통과','· 오류',errs.length,JSON.stringify(errs.slice(0,5)));
 await br.close();srv.close();process.exit(bad.length||errs.length?1:0);});
