// 사용법: node tools/e2e-speed-render-rows.js   (맥 크롬 헤드리스) — 고객 목록 · 캘린더 칸을 한 번에 그리기 (2026-11-30, v1.1.53)
//   줄마다 innerHTML += 하던 것을 모아서 한 번에 넣어도 같은 줄 수 · 같은 내용이 나오는지, 시간이 줄었는지
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end(`window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};`);}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
let pass=0,fail=0;const ok=(c,n,x)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
srv.listen(8882,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('dialog',d=>d.accept());await pg.goto('http://localhost:8882/',{waitUntil:'networkidle0'});
 await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const r=await pg.evaluate(async()=>{const out={};
  for(let i=0;i<500;i++) customers.push({id:'RR'+i,name:'목록업체'+i,kind:'shop',type:i%2?'거래고객':'잠재고객',grade:i%3?'일반':'VIP',bizCode:'B'+i,phone:'010-0000-'+String(i).padStart(4,'0')});
  const s=document.getElementById('customer-search-input'); if(s) s.value='';
  const t=performance.now(); renderCustomers(); out.ms=Math.round(performance.now()-t);
  const rows=[...document.querySelectorAll('#customers-table-body tr')];
  out.rows=rows.length; out.last=rows[rows.length-1].textContent.replace(/\s+/g,' ').trim().slice(0,60);
  out.firstHasBtn=!!rows[0].querySelector('button[onclick^="openCustomer360Modal"]');
  out.hasRR=rows.some(tr=>tr.textContent.includes('목록업체'));
  if(s){ s.value='목록업체499'; renderCustomers(); out.searchRows=document.querySelectorAll('#customers-table-body tr').length; out.searchText=document.querySelector('#customers-table-body tr').textContent.includes('목록업체499'); s.value=''; }
  // 캘린더 월 · 주
  const cells=()=>document.querySelectorAll('#cal-grid [data-date]').length;
  currentCalendarView='month'; renderCalendar(); out.month=cells();
  const d=new Date(currentDate.getFullYear(), currentDate.getMonth(), 1); const first=d.getDay(); const dim=new Date(d.getFullYear(), d.getMonth()+1, 0).getDate();
  out.monthExpect=first+dim+((7-((first+dim)%7))%7);
  currentCalendarView='week'; renderCalendar(); out.week=cells();
  currentCalendarView='month'; renderCalendar();
  out.ver=(window.KOB_VERSION||{}).groupware; return out;});
 console.log(JSON.stringify(r));
 ok(r.rows===201,'고객 목록 200줄 + 안내 1줄',r.rows);
 ok(/200건만 표시/.test(r.last),'마지막 줄 "200건만 표시" 안내',r.last);
 ok(r.firstHasBtn && r.hasRR,'줄마다 단추 · 업체 이름 표시');
 ok(r.searchRows===1 && r.searchText,'검색하면 그 업체 1줄',r);
 ok(r.ms<300,'고객 목록 그리기 0.3초 안 — '+r.ms+'ms',r.ms);
 ok(r.month===r.monthExpect,'캘린더 월 칸 수 '+r.month,r);
 ok(r.week===7,'캘린더 주 7칸',r.week);
 ok(/^1\.1\.(5[3-9]|[6-9]\d)/.test(r.ver||''),'버전 1.1.53 이상',r.ver);
 ok(errs.length===0,'페이지 오류 없음',errs);
 console.log(`통과 ${pass} · 실패 ${fail}`);await br.close();srv.close();process.exit(fail?1:0);});
