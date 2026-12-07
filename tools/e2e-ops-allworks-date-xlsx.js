// 사용법: node tools/e2e-ops-allworks-date-xlsx.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-07 — 운영본부 전체 업무이력: 접수일 기간 검색 · 엑셀 다운로드 (다니엘님 요청)
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
srv.listen(8891,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.setViewport({width:1400,height:900});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));
 await pg.goto('http://localhost:8891/',{waitUntil:'networkidle0'});await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const res=[];const ok=(n,c,d)=>res.push([n,!!c,d]);
 // 시험 자료: 접수일이 다른 업무 5건 (오늘 · 이번 달 1일 · 지난달 · 작년 · 접수일 없음)
 const days=await pg.evaluate(()=>{const t=ymd(new Date());const first=t.slice(0,8)+'01';const d=new Date();d.setDate(0);const prev=ymd(d);const old=(+t.slice(0,4)-1)+'-06-15';
   const ws=WORK_CENTERS.ops.works;ws.splice(0,ws.length);
   const mk=(id,at,st,extra)=>Object.assign({id,type:'as',company:'기간시험'+id,receivedAt:at,receivedTime:'10:00',title:'시험 '+id,receiver:'접수자'+id,assignee:'담당자'+id,status:st,customerId:''},extra||{});
   ws.push(mk('D1',t,'received'),mk('D2',first,'done',{actionNote:'조치 완료'}),mk('D3',prev,'working'),mk('D4',old,'done'),mk('D5','','received'));
   window.__xl=[];window.buildXlsxBlob=(rows,sheet)=>{window.__xl.push({rows,sheet});return new Blob(['x']);};window.downloadBlobAs=(b,name)=>{window.__xl[window.__xl.length-1].name=name;};
   return {t,first,prev,old};});
 await pg.click('#nav-ops-allworks');await new Promise(r=>setTimeout(r,400));
 const rows=()=>pg.evaluate(()=>[...document.querySelectorAll('#wc-allworks-body-ops tbody tr')].filter(r=>r.querySelector('td+td')).map(r=>r.children[3].textContent.trim()));
 const ui=await pg.evaluate(()=>({from:!!document.getElementById('wc-allworks-from-ops'),to:!!document.getElementById('wc-allworks-to-ops'),xl:!!document.getElementById('wc-allworks-xlsx-ops'),
   btnVisible:(()=>{const b=document.getElementById('wc-allworks-xlsx-ops');const r=b&&b.getBoundingClientRect();return !!(r&&r.width>0&&r.height>0);})(),salesFrom:wcAllWorksFrameHtml('sales').includes('wc-allworks-from-')}));
 ok('접수일 시작 · 끝 칸, 엑셀 단추 보임',ui.from&&ui.to&&ui.xl&&ui.btnVisible,ui);
 ok('영업본부 전체 업무이력에도 같은 칸 (v1.1.77)',ui.salesFrom,ui);
 let r=await rows();ok('기간 없으면 5건 전부',r.length===5,r);
 // 날짜 칸에 직접 입력
 const setDate=async(id,v)=>pg.evaluate((id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));},id,v);
 await setDate('wc-allworks-from-ops',days.first);r=await rows();
 ok('시작일만 = 이번 달 1일 → 오늘 · 1일 2건',r.length===2&&r.includes('기간시험D1')&&r.includes('기간시험D2'),r);
 await setDate('wc-allworks-from-ops','');await setDate('wc-allworks-to-ops',days.prev);r=await rows();
 ok('끝일만 = 지난달 말 → 지난달 · 작년 2건 (접수일 없는 건 제외)',r.length===2&&r.includes('기간시험D3')&&r.includes('기간시험D4'),r);
 await setDate('wc-allworks-from-ops',days.prev);r=await rows();
 ok('시작=끝=지난달 말 → 그날 1건',r.length===1&&r[0]==='기간시험D3',r);
 const info=await pg.evaluate(()=>document.querySelector('#wc-allworks-body-ops p').textContent);
 ok('건수 줄에 기간 표시',info.includes('접수일 '+days.prev+' ~ '+days.prev),info);
 await setDate('wc-allworks-from-ops',days.t);await setDate('wc-allworks-to-ops',days.prev);
 const warn=await pg.evaluate(()=>document.querySelector('#wc-allworks-body-ops p').textContent);r=await rows();
 ok('시작일 > 끝일이면 0건 + 안내',r.length===0&&warn.includes('시작일이 끝일보다 늦습니다'),warn);
 // 빠른 선택
 await pg.evaluate(()=>[...document.querySelectorAll('#sec-ops-work-center button')].find(b=>b.textContent.trim()==='오늘').click());r=await rows();
 const v1=await pg.evaluate(()=>[document.getElementById('wc-allworks-from-ops').value,document.getElementById('wc-allworks-to-ops').value]);
 ok('[오늘] → 오늘 1건 · 칸에도 오늘',r.length===1&&r[0]==='기간시험D1'&&v1[0]===days.t&&v1[1]===days.t,{r,v1});
 await pg.evaluate(()=>[...document.querySelectorAll('#sec-ops-work-center button')].find(b=>b.textContent.trim()==='이번 달').click());r=await rows();
 const v1m=await pg.evaluate(()=>[document.getElementById('wc-allworks-from-ops').value,document.getElementById('wc-allworks-to-ops').value]);
 ok('[이번 달] → 1일 ~ 오늘 · 1일 접수 건 포함',v1m[0]===days.first&&v1m[1]===days.t&&r.includes('기간시험D2')&&r.includes('기간시험D1')&&r.length===2,{r,v1m});
 // 엑셀: 화면 조건 그대로
 await pg.evaluate(()=>{const s=[...document.querySelectorAll('#sec-ops-work-center select')].find(x=>[...x.options].some(o=>o.value==='open'));s.value='done';s.dispatchEvent(new Event('change',{bubbles:true}));});
 r=await rows();
 await pg.click('#wc-allworks-xlsx-ops');
 let x=await pg.evaluate(()=>window.__xl.slice(-1)[0]);
 ok('엑셀 = 이번 달 · 처리완료 1건(D2)',x&&x.rows.length===3&&x.rows[2].includes('D2'),x&&x.rows);
 ok('엑셀 제목에 조건 표시',x&&/접수일 .+ ~ .+ · .*처리완료|완료/.test(x.rows[0][0])&&x.rows[0][0].includes('1건'),x&&x.rows[0]);
 const head=x?x.rows[1]:[];
 ok('엑셀 칸: 접수자 다음 담당자, 조치사항 포함',head[head.indexOf('접수자')+1]==='담당자'&&head.includes('조치사항')&&head.includes('no'),head);
 ok('엑셀 값: 담당자 · 조치사항',x&&x.rows[2][head.indexOf('담당자')]==='담당자D2'&&x.rows[2][head.indexOf('조치사항')]==='조치 완료',x&&x.rows[2]);
 ok('파일 이름에 기간',x&&x.name.startsWith('운영업무센터_전체업무이력_'+days.first.replace(/-/g,'')+'-'+days.t.replace(/-/g,'')),x&&x.name);
 // 전체 기간 + 500건 넘어도 엑셀은 전부
 await pg.evaluate(()=>{const s=[...document.querySelectorAll('#sec-ops-work-center select')].find(x=>[...x.options].some(o=>o.value==='open'));s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));
   const ws=WORK_CENTERS.ops.works;for(let i=0;i<600;i++)ws.push({id:'M'+i,type:'as',company:'많음'+i,receivedAt:'2020-01-01',status:'done',customerId:''});
   [...document.querySelectorAll('#sec-ops-work-center button')].find(b=>b.textContent.trim()==='전체 기간').click();});
 const v2=await pg.evaluate(()=>[document.getElementById('wc-allworks-from-ops').value,document.getElementById('wc-allworks-to-ops').value]);
 ok('[전체 기간] → 칸 비움',v2[0]===''&&v2[1]==='',v2);
 await pg.click('#wc-allworks-xlsx-ops');x=await pg.evaluate(()=>window.__xl.slice(-1)[0]);
 ok('화면은 500건까지지만 엑셀은 605건 전부',x&&x.rows.length===2+605&&x.rows[0][0].includes('전체 기간'),x&&[x.rows.length,x.rows[0][0]]);
 ok('기간 없으면 파일 이름에 기간 없음',x&&/^운영업무센터_전체업무이력_\d{8}\.xlsx$/.test(x.name),x&&x.name);
 // 엑셀 순서 = 접수일 최근순 (화면은 미완료 먼저)
 x=await pg.evaluate(()=>window.__xl.slice(-1)[0]);
 const firstIds=x.rows.slice(2,6).map(r=>r[1]);
 ok('엑셀은 접수일 최근순(D1 오늘 → D2 → D3 → D4)',JSON.stringify(firstIds)===JSON.stringify(['D1','D2','D3','D4']),firstIds);
 // 표가 화면에 없어도 현재 조건으로 계산
 const off=await pg.evaluate(()=>{wcAllWorksFilter.q='기간시험D3';const n=window.__xl.length;navigate('dashboard-personal',document.getElementById('nav-dashboard-personal'));downloadWcAllWorksXlsx('ops');const x=window.__xl[n];wcAllWorksFilter.q='';navigate('ops-work-center',document.getElementById('nav-ops-allworks'));return x?x.rows.slice(2).map(r=>r[1]):null;});
 ok('다른 화면에 있어도 지금 조건으로 내려받음',JSON.stringify(off)===JSON.stringify(['D3']),off);
 // 조건 0건이면 알림만
 const alertMsg=await pg.evaluate(()=>{let m='';const o=window.alert;window.alert=s=>m=s;wcAllWorksFilter.q='없는검색어zzz';renderWcAllWorks('ops');const n=window.__xl.length;downloadWcAllWorksXlsx('ops');window.alert=o;return {m,same:window.__xl.length===n};});
 ok('0건이면 내려받지 않고 안내',alertMsg.same&&alertMsg.m.includes('없어'),alertMsg);
 // 메뉴로 다시 들어오면 기간 비움 / 현황 카드도 기간 비움
 await pg.evaluate(()=>{wcAllWorksFilter.q='';wcAllWorksSetRange('ops','today');});
 await pg.click('#nav-ops-work-center');await new Promise(r=>setTimeout(r,300));await pg.click('#nav-ops-allworks');await new Promise(r=>setTimeout(r,300));
 const v3=await pg.evaluate(()=>[wcAllWorksFilter.from,wcAllWorksFilter.to,document.getElementById('wc-allworks-from-ops').value]);
 ok('메뉴로 다시 들어오면 기간 비움',v3.every(v=>v===''),v3);
 const v4=await pg.evaluate(()=>{wcAllWorksSetRange('ops','today');opsDashGo('received','');return [wcAllWorksFilter.from,wcAllWorksFilter.to,wcAllWorksFilter.status];});
 ok('운영본부 현황 카드로 들어오면 기간 비움(카드 숫자와 같게)',v4[0]===''&&v4[1]===''&&v4[2]==='received',v4);
 // 휴대폰 크기: 가로로 넘치지 않음
 await pg.setViewport({width:390,height:844});await new Promise(r=>setTimeout(r,300));
 const mob=await pg.evaluate(()=>{const b=document.getElementById('wc-allworks-xlsx-ops');const row=b.parentElement;const r=b.getBoundingClientRect();return {right:r.right,vw:innerWidth,rowW:row.scrollWidth,rowCW:row.clientWidth};});
 ok('휴대폰(390)에서 단추가 화면 안 · 줄 넘침 없음',mob.right<=mob.vw&&mob.rowW<=mob.rowCW+1,mob);
 res.forEach(([n,c,d])=>console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(d))));
 console.log('errors:',errs.length?errs:'없음');const fail=res.filter(r=>!r[1]).length;console.log(fail?`실패 ${fail}`:`통과 ${res.length}`);
 await br.close();srv.close();process.exit(fail||errs.length?1:0);});
