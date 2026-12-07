// 사용법: node tools/e2e-sales-allworks-date-xlsx.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-07 — 영업본부 전체 업무이력: 접수일 기간 검색 · 엑셀 다운로드 (운영본부와 같게, 다니엘님 "영업본부 전체업무이력에도 똑같이 넣어")
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
srv.listen(8895,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.emulateTimezone('Asia/Seoul');await pg.setViewport({width:1400,height:900});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));
 await pg.goto('http://localhost:8895/',{waitUntil:'networkidle0'});
 const res=[];const ok=(n,c,d)=>res.push([n,!!c,d]);
 await pg.evaluate(async()=>{
   const U=[{id:'u1',name:'대표',dept:'admin',groupId:'admin'},{id:'u2',name:'김영업',dept:'sales',groupId:'sales'},{id:'u4',name:'이영업',dept:'sales',groupId:'sales'},{id:'u3',name:'박운영',dept:'ops',groupId:'ops'}].map(u=>Object.assign({email:u.id+'@x.kr',level:'manager'},u));localUsers.push(...U);
   const S=WORK_CENTERS.sales,O=WORK_CENTERS.ops;S.works=[];O.works=[];
   const mk=(c,id,title,st,as,d,t)=>({id,center:c,type:'activity',title,status:st,priority:'normal',receivedAt:d,receivedTime:t||'',receiver:'대표',assignee:as,company:title.split(' ')[0],contact:'010-1111-2222'});
   S.works.push(mk('sales','S-1','강남치킨 견적','working','김영업','2026-12-05','10:00'),mk('sales','S-2','역삼분식 상담','received','','2026-11-20'),mk('sales','S-3','선릉카페 제안','done','이영업','2026-12-01','09:00'),mk('sales','S-4','날짜없음 상담','received','김영업',''));
   O.works.push(mk('ops','O-2','영업지원 설치','working','김영업','2026-12-03'));
   inboundRecords=[{id:'IN-1',inDate:'2026-12-02',inAt:'2026-12-02 11:29',company:'홍대국밥',phone:'010-1234-5678',kob:{dept:'영업',owner:'김영업',extras:[],contactAt:'2026-12-02'}},
                   {id:'IN-2',inDate:'2026.12.4',company:'점날짜국밥',phone:'010-5555-6666',kob:{dept:'영업',owner:'김영업',extras:[]}}];
   collabRequests.length=0;
   collabRequests.push({id:'collab_901',type:'collab',title:'영업 자료 요청',assignee:'박운영',assigneeUser:'',assigneeUsers:['이영업'],sourceDept:'ops',targetDept:'ops',status:'accepted',date:'2026-10-30',createdAt:'2026-10-30T05:00:00.000Z'},
                       {id:'collab_902',type:'collab',title:'새벽 협업 요청',assignee:'박운영',assigneeUser:'김영업',assigneeUsers:['김영업'],sourceDept:'ops',targetDept:'sales',status:'accepted',createdAt:'2026-12-06T20:00:00.000Z'});
   payDocRequests.length=0;quotes.length=0;
   window.__xl=[];window.buildXlsxBlob=(rows,sheet)=>{window.__xl.push({rows,sheet});return new Blob(['x']);};window.downloadBlobAs=(b,name)=>{window.__xl[window.__xl.length-1].name=name;};
   enterApp(U[0]);await new Promise(r=>setTimeout(r,150));
   navigate('sales-work-center',document.getElementById('nav-sales-allworks'));await new Promise(r=>setTimeout(r,250));});
 const rows=()=>pg.evaluate(()=>[...document.querySelectorAll('#wc-allworks-body-sales tbody tr')].filter(t=>t.children.length>2).map(t=>t.children[3].textContent.trim()));
 const setDate=(id,v)=>pg.evaluate((id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));},id,v);
 const ui=await pg.evaluate(()=>{const b=document.getElementById('wc-allworks-xlsx-sales');const r=b&&b.getBoundingClientRect();return {from:!!document.getElementById('wc-allworks-from-sales'),to:!!document.getElementById('wc-allworks-to-sales'),btn:!!(r&&r.width>0)};});
 ok('영업본부 화면에 접수일 칸 · 엑셀 단추',ui.from&&ui.to&&ui.btn,ui);
 let r=await rows();ok('기간 없으면 9건(영업 4 + 운영업무 1 + 인바운드 2 + 협업 2)',r.length===9,r);
 await setDate('wc-allworks-from-sales','2026-12-01');await setDate('wc-allworks-to-sales','2026-12-07');r=await rows();
 ok('12/1~12/7 → 영업 2 + 운영업무 + 인바운드 2(점 날짜 포함) + 새벽 협업 = 6건 (11/20 · 10/30 · 날짜 없음 제외)',r.length===6&&['강남치킨','선릉카페','영업지원','홍대국밥','점날짜국밥'].every(x=>r.includes(x)),r);
 await setDate('wc-allworks-from-sales','2026-12-06');await setDate('wc-allworks-to-sales','2026-12-06');r=await rows();
 ok('ISO 12/6 20:00(UTC)은 한국 시간 12/7 — 12/6 로 거르면 빠짐',r.length===0,r);
 await setDate('wc-allworks-from-sales','2026-12-07');await setDate('wc-allworks-to-sales','2026-12-07');r=await rows();
 ok('12/7 로 거르면 새벽 협업 1건',r.length===1,r);
 await setDate('wc-allworks-from-sales','2026-10-30');await setDate('wc-allworks-to-sales','2026-10-30');r=await rows();
 ok('ISO 날짜(협업 createdAt)도 기간으로 걸러짐',r.length===1,r);
 const info=await pg.evaluate(()=>document.querySelector('#wc-allworks-body-sales p').textContent);
 ok('건수 줄에 기간',info.includes('접수일 2026-10-30 ~ 2026-10-30'),info);
 await setDate('wc-allworks-from-sales','2026-12-07');await setDate('wc-allworks-to-sales','2026-12-01');r=await rows();
 const warn=await pg.evaluate(()=>document.querySelector('#wc-allworks-body-sales p').textContent);
 ok('시작일 > 끝일이면 0건 + 안내',r.length===0&&warn.includes('시작일이 끝일보다 늦습니다'),warn);
 // 담당자 + 기간 → 엑셀
 await setDate('wc-allworks-from-sales','2026-12-01');await setDate('wc-allworks-to-sales','2026-12-07');
 await pg.evaluate(()=>{const s=[...document.querySelectorAll('#sec-sales-work-center select')].find(x=>[...x.options].some(o=>o.value==='김영업'));s.value='김영업';s.dispatchEvent(new Event('change',{bubbles:true}));});
 r=await rows();ok('담당자 김영업 + 기간 → 5건',r.length===5,r);
 await pg.click('#wc-allworks-xlsx-sales');
 let x=await pg.evaluate(()=>window.__xl.slice(-1)[0]);
 ok('엑셀 = 화면 조건 5건',x&&x.rows.length===7,x&&x.rows.length);
 ok('엑셀 제목에 기간 · 담당자',x&&x.rows[0][0].includes('접수일 2026-12-01 ~ 2026-12-07')&&x.rows[0][0].includes('담당자 김영업'),x&&x.rows[0]);
 ok('엑셀 칸',x&&JSON.stringify(x.rows[1])===JSON.stringify(['처리여부','번호','접수일','업무유형','상호명','연락처','내용','상세','접수자','담당자','상태']),x&&x.rows[1]);
 const dates=x?x.rows.slice(2).map(r=>r[2]):[];
 ok('엑셀 접수일은 한국 시간 한 모양 · 최근순 (ISO → 2026-12-07 05:00, 2026.12.4 → 2026-12-04)',JSON.stringify(dates)===JSON.stringify(['2026-12-07 05:00','2026-12-05 10:00','2026-12-04','2026-12-03','2026-12-02 11:29']),dates);
 ok('그 밖의 일(인바운드 · 운영업무)도 담김',x&&x.rows.some(r=>r[3]==='인바운드')&&x.rows.some(r=>r[3]==='운영업무'),x&&x.rows.map(r=>r[3]));
 ok('파일 이름',x&&/^영업업무센터_전체업무이력_20261201-20261207_\d{8}\.xlsx$/.test(x.name),x&&x.name);
 // 인바운드 접수일은 한 번만 (v1.1.78 — 예전엔 '2026-12-02 2026-12-02 11:29')
 const inbCell=await pg.evaluate(()=>{const t=[...document.querySelectorAll('#wc-allworks-body-sales tbody tr')].find(t=>t.textContent.includes('홍대국밥'));return t?t.children[0].textContent.trim():null;});
 ok('인바운드 접수일이 한 번만 · 시각 포함',inbCell==='2026-12-02 11:29',inbCell);
 ok('엑셀 인바운드 접수일도 시각까지',x&&x.rows.some(r=>r[4]==='홍대국밥'&&r[2]==='2026-12-02 11:29'),x&&x.rows.map(r=>r[2]));
 // 빠른 선택 · 전체 기간
 await pg.evaluate(()=>{const s=[...document.querySelectorAll('#sec-sales-work-center select')].find(x=>[...x.options].some(o=>o.value==='김영업'));s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));
   [...document.querySelectorAll('#sec-sales-work-center button')].find(b=>b.textContent.trim()==='전체 기간').click();});
 r=await rows();const v=await pg.evaluate(()=>[document.getElementById('wc-allworks-from-sales').value,document.getElementById('wc-allworks-to-sales').value]);
 ok('[전체 기간] → 칸 비움 · 9건',v.join('')===''&&r.length===9,{v,r});
 await pg.evaluate(()=>[...document.querySelectorAll('#sec-sales-work-center button')].find(b=>b.textContent.trim()==='이번 달').click());
 const v2=await pg.evaluate(()=>[document.getElementById('wc-allworks-from-sales').value,document.getElementById('wc-allworks-to-sales').value,ymd(new Date())]);
 ok('[이번 달] → 1일 ~ 오늘',v2[0]===v2[2].slice(0,8)+'01'&&v2[1]===v2[2],v2);
 const al=await pg.evaluate(()=>{let m='';const o=window.alert;window.alert=s=>m=s;wcAllWorksFilter.from='2000-01-01';wcAllWorksFilter.to='2000-01-02';const n=window.__xl.length;downloadWcAllWorksXlsx('sales');window.alert=o;return {m,same:window.__xl.length===n};});
 ok('0건이면 내려받지 않고 안내',al.same&&al.m.includes('없어'),al);
 // 메뉴로 다시 들어오면 기간 비움
 await pg.click('#nav-sales-work-center');await new Promise(r=>setTimeout(r,250));await pg.click('#nav-sales-allworks');await new Promise(r=>setTimeout(r,250));
 const v3=await pg.evaluate(()=>[wcAllWorksFilter.from,wcAllWorksFilter.to,document.getElementById('wc-allworks-from-sales').value]);
 ok('메뉴로 다시 들어오면 기간 비움',v3.every(v=>v===''),v3);
 // 휴대폰
 await pg.setViewport({width:390,height:844});await new Promise(r=>setTimeout(r,300));
 const mob=await pg.evaluate(()=>{const b=document.getElementById('wc-allworks-xlsx-sales');const row=b.parentElement;const r=b.getBoundingClientRect();return {right:r.right,vw:innerWidth,rowW:row.scrollWidth,rowCW:row.clientWidth};});
 ok('휴대폰(390)에서 단추가 화면 안 · 줄 넘침 없음',mob.right<=mob.vw&&mob.rowW<=mob.rowCW+1,mob);
 res.forEach(([n,c,d])=>console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(d))));
 console.log('errors:',errs.length?errs:'없음');const fail=res.filter(r=>!r[1]).length;console.log(fail?`실패 ${fail}`:`통과 ${res.length}`);
 await br.close();srv.close();process.exit(fail||errs.length?1:0);});
