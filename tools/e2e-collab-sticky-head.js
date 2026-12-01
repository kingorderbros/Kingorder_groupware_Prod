// 사용법: node tools/e2e-collab-sticky-head.js   (맥 크롬 헤드리스) — 협업업무센터 위 카드 · 탭 · 필터 고정 (2026-12-01, v1.1.59)
//   컴퓨터 · 태블릿(768px 이상): 아래로 스크롤해도 카드 · 필터는 위에 그대로, 목록만 올라감 · 배경이 칠해져 목록이 비치지 않음
//   휴대폰(390px): 카드는 함께 올라가고 탭 · 필터만 위에 고정 (v1.1.60)
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end(`window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};`);}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
let pass=0,fail=0;const ok=(c,n,x)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
srv.listen(8889,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});
 const run=async(w,h)=>{const pg=await br.newPage();await pg.setViewport({width:w,height:h});const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('dialog',d=>d.dismiss());
  await pg.goto('http://localhost:8889/',{waitUntil:'networkidle0'});
  const r=await pg.evaluate(async()=>{const wait=ms=>new Promise(x=>setTimeout(x,ms));
   enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'});
   const LONG='MID:ezpgqr588m_KEY:'+'pwAbC1234567890xyz'.repeat(8);   // 띄어쓰기 없는 긴 글자 (v1.1.61)
   collabRequests.push({id:'collab_stlong',title:'긴글자'+LONG,type:'collab',status:'completed',sourceDept:'sales',targetDept:'admin',requester:'김민수',assignee:'정장훈',date:'2026-12-01',content:LONG,completedNote:LONG,completedAt:'2026-12-01'});
   for(let i=0;i<40;i++) collabRequests.push({id:'collab_st'+i,title:'고정 시험 요청 '+i,type:'collab',status:'pending',sourceDept:'sales',targetDept:'admin',requester:'김민수',assignee:'정장훈',date:'2026-12-01',content:'내용 '+i});
   navigate('collab-center',document.getElementById('nav-collab-center')); renderCollabCenter(); await wait(300);
   const ms=document.getElementById('main-scroll'), head=document.getElementById('collab-sticky-head'), list=document.getElementById('collab-received-list');
   const msTop=ms.getBoundingClientRect().top;
   const wideX=ms.scrollWidth-ms.clientWidth;   // 가로로 밀리는 폭 (0 이어야 함)
   const b0={head:head.getBoundingClientRect().top-msTop, list:list.getBoundingClientRect().top-msTop, filter:document.getElementById('collab-filter-q').getBoundingClientRect().top-msTop};
   ms.scrollTop=900; await wait(200);
   const tabRow=document.querySelector('#collab-sticky-head .collab-tab').parentElement, card=document.querySelector('#collab-sticky-head [data-collab-kpi="inbox"]');
   const b1={head:head.getBoundingClientRect().top-msTop, list:list.getBoundingClientRect().top-msTop, filter:document.getElementById('collab-filter-q').getBoundingClientRect().top-msTop, scrolled:ms.scrollTop, tabs:Math.round(tabRow.getBoundingClientRect().top-msTop), cardBottom:Math.round(card.getBoundingClientRect().bottom-msTop)};
   // 고정된 카드 · 필터 아래쪽에 목록이 비치지 않는지 — 머리 영역 가운데 아래쪽 점에 맨 위로 보이는 요소가 머리 안의 것인지
   const hr=head.getBoundingClientRect(); const el=document.elementFromPoint(hr.left+hr.width/2, hr.bottom-4);
   const bg=getComputedStyle(head).backgroundColor; const pos=getComputedStyle(head).position;
   // 스크롤한 상태에서 카드를 누르면 목록이 고정 영역 밑에 가리지 않음
   ms.scrollTop=2500; await wait(100); showCollabKpi('inbox'); await wait(2500);
   const kv=document.getElementById('collab-view-kpi'); const kpiGap=kv? Math.round(kv.getBoundingClientRect().top - head.getBoundingClientRect().bottom) : null;
   ms.scrollTop=0; await wait(100);
   return {b0,b1,kpiGap,wideX,coverOk:!!(el&&head.contains(el)),bg,pos,inputFocus:(()=>{const i=document.getElementById('collab-filter-q');i.focus();return document.activeElement===i;})(),ver:KOB_VERSION.groupware};});
  await pg.close(); return {r,errs};};
 const d=await run(1440,900), m=await run(390,844), l=await run(844,390);
 console.log(JSON.stringify({d:d.r,m:m.r,l:l.r}));
 ok(d.r.pos==='sticky' && d.r.b1.scrolled>0,'컴퓨터: 고정 영역(sticky) · 아래로 스크롤됨',d.r);
 ok(Math.abs(d.r.b1.head)<=1 && Math.abs(d.r.b1.filter - (d.r.b0.filter - d.r.b0.head))<=2,'컴퓨터: 스크롤해도 카드 · 필터가 위에 그대로',d.r);
 ok(d.r.b1.list < d.r.b0.list - 500,'컴퓨터: 목록은 위로 올라감',d.r);
 ok(d.r.coverOk && d.r.bg!=='rgba(0, 0, 0, 0)','컴퓨터: 배경이 칠해져 목록이 비치지 않음',d.r.bg);
 ok(d.r.kpiGap!==null && d.r.kpiGap>=0,'컴퓨터: 카드를 눌러 이동해도 목록이 고정 영역 밑에 가리지 않음 (간격 '+d.r.kpiGap+'px)',d.r.kpiGap);
 ok(d.r.inputFocus,'컴퓨터: 고정된 검색칸 입력 가능');
 ok(m.r.pos==='sticky' && Math.abs(m.r.b1.tabs)<=1,'휴대폰: 스크롤하면 탭이 맨 위에 고정',m.r.b1);
 ok(m.r.b1.cardBottom<=0,'휴대폰: 카드는 화면 위로 올라감',m.r.b1);
 ok(m.r.b1.filter>0 && m.r.b1.filter<350 && m.r.b1.list < m.r.b0.list - 500,'휴대폰: 필터는 보이고 목록만 올라감',m.r.b1);
 ok(m.r.coverOk,'휴대폰: 목록이 탭 · 필터 뒤로 비치지 않음');
 ok(m.r.kpiGap!==null && m.r.kpiGap>=0,'휴대폰: 카드를 눌러 이동해도 목록이 필터 밑에 가리지 않음 (간격 '+m.r.kpiGap+'px)',m.r.kpiGap);
 ok(d.r.wideX<=1 && m.r.wideX<=1 && l.r.wideX<=1,'긴 글자(띄어쓰기 없음)가 있어도 가로로 밀리지 않음 — 컴퓨터 '+d.r.wideX+' · 휴대폰 '+m.r.wideX+' · 가로 '+l.r.wideX+'px',[d.r.wideX,m.r.wideX,l.r.wideX]);
 ok(l.r.pos==='static' && l.r.b1.head < l.r.b0.head - 300,'휴대폰 가로(높이 390): 고정하지 않고 함께 스크롤 — 목록 볼 자리 확보',l.r);
 ok(/^1\.1\.(59|[6-9]\d)/.test(d.r.ver),'버전 1.1.59 이상',d.r.ver);
 ok(d.errs.length===0 && m.errs.length===0 && l.errs.length===0,'페이지 오류 없음',d.errs.concat(m.errs,l.errs));
 console.log(`통과 ${pass} · 실패 ${fail}`);await br.close();srv.close();process.exit(fail?1:0);});
