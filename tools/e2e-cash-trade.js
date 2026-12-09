// 사용법: node tools/e2e-cash-trade.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-09 — 현금거래업체: 업체관리 거르기 · 목록 표시 · 가맹점 창/업체 창 체크 저장 · 업무센터 고객조회 · 고객 360 표시
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':p.endsWith('.png')?'image/png':'application/octet-stream'});r.end(b);});});
srv.listen(8906,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.setViewport({width:1500,height:950});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));pg.on('dialog',d=>d.accept());
 await pg.goto('http://localhost:8906/',{waitUntil:'networkidle0'});await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const res=[];const ok=(n,c,d)=>res.push([n,!!c,d]);
 const out=await pg.evaluate(()=>{
   const r={};
   customers.push({id:'cT1',name:'현금시험매장',businessNo:'111-11-11111',ceo:'김현금',phone:'010-1111-1111',kind:'direct',status:'거래중',cashTrade:true,payMethods:['렌탈/할부']});
   customers.push({id:'cT2',name:'일반시험매장',businessNo:'222-22-22222',ceo:'이일반',phone:'010-2222-2222',kind:'direct',status:'거래중'});
   customers.push({id:'cT3',name:'현금시험총판',businessNo:'333-33-33333',kind:'partner',status:'거래중',cashTrade:true});
   commonActiveTab='companies'; navigate('common-partners',document.getElementById('nav-common-partners'));
   companyFilter={q:'시험',kind:'',status:'',cash:'',view:'list',limit:300,cols:{}}; renderCompanies();
   const names=()=>[...document.querySelectorAll('#company-rows tbody tr')].map(t=>t.innerText.replace(/\s+/g,' ')).filter(t=>t.includes('시험'));
   r.sel=!!document.getElementById('company-cash-filter'); r.selText=r.sel?document.getElementById('company-cash-filter').innerText:'';
   r.all=names();
   setCompanyFilter('cash','yes'); r.yes=names();
   setCompanyFilter('cash','no'); r.no=names();
   resetCompanyFilter(); r.reset=companyFilter.cash==='';
   companyFilter.q='시험'; renderCompanies();
   r.chipRow=names().filter(t=>t.includes('현금거래')).map(t=>t.includes('현금시험매장')?'매장':t.includes('현금시험총판')?'총판':'기타');
   // 가맹점 창 — 체크 켜기/끄기 저장, 계약방식은 그대로
   openCustomerModal('cT2'); r.c2Before=document.getElementById('customer-cash-trade').checked;
   document.getElementById('customer-cash-trade').checked=true;
   submitCustomer({preventDefault(){}});
   const c2=customers.find(x=>x.id==='cT2'); r.c2Saved=c2.cashTrade===true;
   openCustomerModal('cT1'); r.c1Open=document.getElementById('customer-cash-trade').checked;
   document.getElementById('customer-cash-trade').checked=false; submitCustomer({preventDefault(){}});
   const c1=customers.find(x=>x.id==='cT1'); r.c1Off=c1.cashTrade===false; r.c1Pay=JSON.stringify(c1.payMethods||[]);
   // 업체 창(총판)
   openPartnerModal('cT3'); r.p3Open=document.getElementById('partner-cash-trade').checked;
   document.getElementById('partner-cash-trade').checked=false; savePartnerModal();
   r.p3Off=customers.find(x=>x.id==='cT3').cashTrade===false;
   document.getElementById('partner-modal').classList.add('hidden');
   // 업무센터 고객조회 — 연결된 업체 값으로 표시
   navigate('ops-work-center',document.getElementById('nav-ops-work-center'));
   wcCustomersInvalidate();
   const wc=wcCustomers('ops').find(x=>x.linkCustomerId==='cT2');
   r.wcFound=!!wc;
   if(wc){ pickWcShop('ops',wc.id); r.wcChip=wcEl('ops','customer-summary').innerHTML.includes('현금거래'); }
   const wc1=wcCustomers('ops').find(x=>x.linkCustomerId==='cT1');
   if(wc1){ pickWcShop('ops',wc1.id); r.wcNoChip=!wcEl('ops','customer-summary').innerHTML.includes('현금거래'); }
   // 고객 360
   openCustomer360Modal('cT2'); r.c360=document.getElementById('c360-name').innerText;
   ['cT1','cT2','cT3'].forEach(id=>{const i=customers.findIndex(x=>x.id===id); if(i>-1) customers.splice(i,1);});
   return r;
 });
 ok('업체관리에 현금거래 거르기 칸',out.sel&&/현금거래업체/.test(out.selText),out.selText);
 ok('전체: 시험 업체 3곳',out.all.length===3,out.all);
 ok('현금거래업체만: 매장 · 총판 2곳',out.yes.length===2&&out.yes.every(t=>/현금시험/.test(t)),out.yes);
 ok('현금거래 아님: 일반 매장 1곳',out.no.length===1&&/일반시험매장/.test(out.no[0]),out.no);
 ok('초기화하면 거르기 풀림',out.reset,out);
 ok('목록 상호 옆 현금거래 표시(2곳)',out.chipRow.length===2,out.chipRow);
 ok('가맹점 창: 체크 켜고 저장',out.c2Before===false&&out.c2Saved,out);
 ok('가맹점 창: 열면 체크됨 · 끄고 저장 · 계약방식 그대로',out.c1Open&&out.c1Off&&out.c1Pay==='["렌탈/할부"]',out);
 ok('업체 창(총판): 열면 체크됨 · 끄고 저장',out.p3Open&&out.p3Off,out);
 ok('업무센터 고객조회: 현금거래 업체는 표시',out.wcFound&&out.wcChip,out);
 ok('업무센터 고객조회: 아닌 업체는 표시 없음',out.wcNoChip,out);
 ok('고객 360 이름 옆 현금거래',/현금거래/.test(out.c360||''),out.c360);
 res.forEach(([n,c,d])=>console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(d))));
 console.log('errors:',errs.length?errs:'없음');const fail=res.filter(x=>!x[1]).length+errs.length;console.log(fail?`실패 ${fail}`:`통과 ${res.length}`);
 await br.close();srv.close();process.exit(fail?1:0);});
