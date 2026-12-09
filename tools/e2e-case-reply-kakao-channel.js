// 사용법: node tools/e2e-case-reply-kakao-channel.js .   (맥 크롬 헤드리스 · npm run check 에는 넣지 않음)
// 2026-12-09 — 상담관리 조치회신 방식에 '카카오채널'(카톡 바로 아래). 수정 창 목록 · 저장 · 목록 · 상세
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=process.argv[2]||'.';
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end("window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};");}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':p.endsWith('.png')?'image/png':'application/octet-stream'});r.end(b);});});
srv.listen(8902,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});const pg=await br.newPage();await pg.setViewport({width:1400,height:900});
 const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,160)));pg.on('dialog',d=>d.accept());
 await pg.goto('http://localhost:8902/',{waitUntil:'networkidle0'});await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const res=[];const ok=(n,c,d)=>res.push([n,!!c,d]);
 const out=await pg.evaluate(()=>{
   const r={};
   cases.push({id:'CS-KC1',receivedDate:ymd(new Date()),receiver:'정장훈',origin:'전화',customerId:'',type:'제품문의',replyMethod:'카톡',description:'채널 문의',responder:'',completed:false,responseContent:'',extraAction:'',decisionRequest:''});
   navigate('sales-consulting',document.getElementById('nav-sales-work-center'));
   openCaseModal('CS-KC1');
   const sel=document.getElementById('case-reply-method');
   r.opts=[...sel.options].map(o=>o.value); r.before=sel.value;
   sel.value='카카오채널';
   submitCase({preventDefault(){}});
   const c=cases.find(x=>x.id==='CS-KC1'); r.saved=c&&c.replyMethod;
   setCaseFilter('all'); renderCases();
   const tr=[...document.querySelectorAll('#cases-table-body tr')].find(x=>x.innerText.includes('CS-KC1'));
   r.row=tr?tr.innerText.includes('카카오채널'):false;
   openCaseDetail('CS-KC1'); r.detail=document.getElementById('case-detail-modal').innerText.includes('카카오채널');
   document.getElementById('case-detail-modal').classList.add('hidden');
   openCaseModal('CS-KC1'); r.reopen=document.getElementById('case-reply-method').value; closeCaseModal();
   cases.splice(cases.findIndex(x=>x.id==='CS-KC1'),1);
   return r;
 });
 ok('수정 창 목록: 카톡 바로 아래 카카오채널',JSON.stringify(out.opts)===JSON.stringify(['이메일','전화','카톡','카카오채널','기타'])&&out.before==='카톡',out);
 ok('카카오채널 저장',out.saved==='카카오채널',out);
 ok('상담 목록 · 상세에 카카오채널',out.row&&out.detail,out);
 ok('다시 열면 카카오채널 선택됨',out.reopen==='카카오채널',out);
 res.forEach(([n,c,d])=>console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(d))));
 console.log('errors:',errs.length?errs:'없음');const fail=res.filter(x=>!x[1]).length+errs.length;console.log(fail?`실패 ${fail}`:`통과 ${res.length}`);
 await br.close();srv.close();process.exit(fail?1:0);});
