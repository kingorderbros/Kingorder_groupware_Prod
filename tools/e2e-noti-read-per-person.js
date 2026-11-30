// 사용법: node tools/e2e-noti-read-per-person.js   (맥 크롬 헤드리스) — 부서 알림 사람마다 따로 읽음 (2026-11-30, v1.1.56)
//   ① 부서 앞 알림: A 가 읽어도 B 는 안 읽음 ② 받는 사람이 있는 알림을 같은 부서 다른 사람이 읽어도 받는 사람은 안 읽음
//   ③ 예전 알림(perUser 없음)은 예전 기준 그대로 ④ 읽음 기록 줄은 알림함에 안 보임 ⑤ 다시 받아도(다른 기기) 읽음 유지 ⑥ 모두 읽음
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end(`window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};`);}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
let pass=0,fail=0;const ok=(c,n,x)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
srv.listen(8884,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});
 const pg=await br.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('dialog',d=>d.accept());await pg.goto('http://localhost:8884/',{waitUntil:'networkidle0'});
 const r=await pg.evaluate(async()=>{const wait=ms=>new Promise(x=>setTimeout(x,ms));const out={};
  const as=(name)=>{ currentUserName=name; currentUserRole='it'; };
  enterApp({email:'daniel@kingorder.co.kr',dept:'it',name:'정장훈'}); await wait(50);
  if(!localUsers.some(u=>u.name==='시험이')) localUsers.push({name:'시험이',dept:'it',team:''});
  if(!localUsers.some(u=>u.name==='정장훈')) localUsers.push({name:'정장훈',dept:'it',team:''});
  localUsers.filter(u=>u.name==='정장훈'||u.name==='시험이').forEach(u=>{u.team='';});
  const D=pushNotification({id:'cnoti_pp1',type:'collab-requested',toUser:'',toDept:'it',title:'부서 요청',detail:'d1',date:'2026-11-30',read:false});
  const U=pushNotification({id:'cnoti_pp2',type:'collab-requested',toUser:'시험이',toDept:'it',title:'개인 요청',detail:'d2',date:'2026-11-30',read:false});
  collabNotifications.push({id:'cnoti_pp3',type:'collab-requested',toUser:'',toDept:'it',title:'예전 알림',detail:'d3',date:'2026-10-01',read:true}); refreshNotiBell();
  const st=(name)=>{ as(name); const m={}; myNotifications().forEach(n=>{ if(/^cnoti_pp/.test(n.id)) m[n.id]=isNotiRead(n); }); return m; };
  out.perUserFlag=D.perUser===true;
  out.before={a:st('정장훈'),b:st('시험이')};
  as('정장훈'); markNotiRead('cnoti_pp1'); markNotiRead('cnoti_pp2');
  out.afterA={a:st('정장훈'),b:st('시험이')};
  out.u2read=!!collabNotifications.find(x=>x.id==='cnoti_pp2').read;
  as('시험이'); markNotiRead('cnoti_pp2'); out.afterB2={a:st('정장훈'),b:st('시험이')};
  // ④ 읽음 기록 줄이 알림 목록 · 알림함에 없음
  out.rowInList=collabNotifications.some(x=>/^nread_/.test(x.id)); as('정장훈'); toggleNotiPanel(); out.panelHasRow=document.getElementById('noti-panel-list').textContent.includes('_reads'); closeNotiPanel();
  out.readRow=kobDb.get('notifications','nread_정장훈');
  // ⑤ 다시 받기 (다른 기기와 같음)
  reloadNotificationsFromDb(); out.afterReload=st('정장훈'); out.rowInList2=collabNotifications.some(x=>/^nread_/.test(x.id));
  saveNotifications(); await wait(50); out.rowStillInDb=!!kobDb.get('notifications','nread_정장훈');   // 저장 정리 때 읽음 줄이 지워지지 않음
  // ⑥ 모두 읽음 (시험이)
  as('시험이'); markAllNotiRead(); out.allB=st('시험이'); out.badgeB=unreadNotiCount();
  out.ver=(window.KOB_VERSION||{}).groupware; return out;});
 console.log(JSON.stringify(r));
 ok(r.perUserFlag,'새 알림에 사람별 읽음 표시');
 ok(r.before.a.cnoti_pp1===false && r.before.b.cnoti_pp1===false && r.before.a.cnoti_pp3===true,'처음: 부서 알림 둘 다 안 읽음 · 예전 읽은 알림은 읽음',r.before);
 ok(r.afterA.a.cnoti_pp1===true && r.afterA.b.cnoti_pp1===false,'부서 알림을 정장훈이 읽어도 시험이는 안 읽음',r.afterA);
 ok(r.afterA.a.cnoti_pp2===true && r.afterA.b.cnoti_pp2===false && !r.u2read,'시험이 앞 알림을 같은 부서 정장훈이 읽어도 시험이는 안 읽음',r);
 ok(r.afterB2.b.cnoti_pp2===true && r.afterB2.a.cnoti_pp2===true,'받는 사람이 읽으면 읽음',r.afterB2);
 ok(!r.rowInList && !r.panelHasRow && r.readRow && r.readRow.type==='_reads' && r.readRow.ids.includes('cnoti_pp1'),'읽음 기록은 따로 저장 · 알림함에 안 보임',r.readRow);
 ok(r.afterReload.cnoti_pp1===true && !r.rowInList2 && r.rowStillInDb,'다시 받아도(다른 기기) 읽음 유지 · 저장 때 기록 안 지워짐',r);
 ok(r.allB.cnoti_pp1===true && r.allB.cnoti_pp3===true,'모두 읽음 (사람별)',r.allB);
 ok(/^1\.1\.(5[6-9]|[6-9]\d)/.test(r.ver||''),'버전 1.1.56 이상',r.ver);
 ok(errs.length===0,'페이지 오류 없음',errs);
 console.log(`통과 ${pass} · 실패 ${fail}`);await br.close();srv.close();process.exit(fail?1:0);});
