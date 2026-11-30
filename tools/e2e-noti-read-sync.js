// 사용법: node tools/e2e-noti-read-sync.js   (맥 크롬 헤드리스) — 알림 읽음 기기 간 맞추기 · 중복 방지 (2026-11-30, v1.1.54)
//   ① 같은 알림을 1분 안에 두 번 쌓지 않음 ② 푸시를 눌러 들어오면(?noti=번호 · 서비스 워커 메시지) 그 알림이 읽음
//   ③ 읽은 알림은 이 기기 알림창(푸시)에서도 닫힘 ④ 화면이 10초 넘게 가려졌다 다시 보이면 알림 표를 다시 받아 다른 기기에서 읽은 것이 반영
const http=require('http'),fs=require('fs'),path=require('path'),pp=require('puppeteer-core');const ROOT=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';if(p==='/config/app-config.js'){r.writeHead(200);return r.end(`window.KOB_CONFIG={env:'dev',supabaseUrl:'',supabaseAnonKey:'',apiBase:''};`);}
 if(p.startsWith('/api/')){r.writeHead(404);return r.end('{}');}
 fs.readFile(path.join(ROOT,p),(e,b)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(b);});});
let pass=0,fail=0;const ok=(c,n,x)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
srv.listen(8883,async()=>{const br=await pp.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});
 const ctx=br.defaultBrowserContext(); await ctx.overridePermissions('http://localhost:8883',['notifications']);
 const pg=await br.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));pg.on('dialog',d=>d.accept());await pg.goto('http://localhost:8883/',{waitUntil:'networkidle0'});
 await pg.evaluate(()=>enterApp({email:'daniel@kingorder.co.kr',dept:'admin',name:'정장훈'}));
 const r=await pg.evaluate(async()=>{const wait=ms=>new Promise(x=>setTimeout(x,ms));const out={};
  const mk=(id,title)=>({id,type:'collab-requested',toUser:'정장훈',title,detail:'내용',ticketId:'T-'+title,date:'2026-11-30',read:false});
  // ① 중복
  const before=collabNotifications.length;
  const a=pushNotification(mk('cnoti_9001','같은 요청')); const b=pushNotification(mk('cnoti_9002','같은 요청'));
  out.dupAdded=collabNotifications.length-before; out.dupSame=a===b;
  pushNotification(mk('cnoti_9003','다른 요청')); out.otherAdded=collabNotifications.length-before;
  // ② 서비스 워커 메시지 / 주소로 들어온 알림 읽음
  await openNotiFromPush('cnoti_9003'); out.readByPush=!!collabNotifications.find(x=>x.id==='cnoti_9003').read;
  closeNotiPanel();
  // ③ 알림창 닫기
  const reg=await navigator.serviceWorker.ready;
  await reg.showNotification('t1',{tag:'kob-cnoti_9001'}); await reg.showNotification('t2',{tag:'kob-cnoti_9003'}); await reg.showNotification('t3',{tag:'kob-schnew-x'});
  await wait(300); await closeReadPushNotis(); await wait(300);
  out.tagsLeft=(await reg.getNotifications()).map(x=>x.tag).sort();
  markNotiRead('cnoti_9001'); await wait(500); out.tagsAfterRead=(await reg.getNotifications()).map(x=>x.tag).sort();
  // ④ 다른 기기에서 읽음 → 다시 보일 때 반영 (서버 대신 로컬 저장소로 흉내)
  const n4=mk('cnoti_9004','네번째'); pushNotification(n4); await wait(50);
  Object.defineProperty(kobDb,'mode',{get:()=>'supabase',configurable:true});
  let loads=0; const origLoad=kobDb.load;
  kobDb.load=async(t,force)=>{loads++; const row=kobDb.get('notifications','cnoti_9004'); row.read=true; await kobDb.save('notifications',row); window.dispatchEvent(new CustomEvent('kob-db-change',{detail:{table:'notifications',reason:'load'}})); return 1;};
  let vis='visible'; Object.defineProperty(document,'visibilityState',{get:()=>vis,configurable:true});
  vis='hidden'; document.dispatchEvent(new Event('visibilitychange')); vis='visible'; document.dispatchEvent(new Event('visibilitychange')); await wait(100);
  out.loadsShort=loads;   // 잠깐 가린 것은 다시 받지 않음
  vis='hidden'; document.dispatchEvent(new Event('visibilitychange')); notiHiddenAt=Date.now()-20000; vis='visible'; document.dispatchEvent(new Event('visibilitychange')); await wait(300);
  out.loadsLong=loads; out.read4=!!(collabNotifications.find(x=>x.id==='cnoti_9004')||{}).read;
  out.badge=document.getElementById('noti-bell-badge').textContent;
  kobDb.load=origLoad;
  // ⑤ 새 알림 번호는 겹치지 않게 · 지연 알림은 건마다 한 번 (여러 사람 화면이 검사해도)
  const ids=new Set(); for(let i=0;i<50;i++) ids.add(newNotiId()); out.idsUnique=ids.size===50; out.idForm=/^cnoti_\d+_[a-z0-9]{1,4}$/.test(newNotiId());
  const pj={id:'P-T1',name:'시험 프로젝트',dept:'it',owner:'정장훈',wbs:[{id:'WB-T1',code:'1',name:'작업',dept:'it',assignee:'정장훈',status:'doing',startPlan:'2026-01-01',startActual:'2026-01-01',endPlan:'2026-01-05',delayNotified:false,predecessors:[],parentId:'',works:[]}]};
  projects.push(pj);
  const cnt=()=>collabNotifications.filter(x=>x.type==='project-delay'&&x.projectId==='P-T1').length;
  checkProjectDelays(); const c1=cnt();
  pj.wbs[0].delayNotified=false; checkProjectDelays(); const c2=cnt();   // 다른 사람 화면(아직 표시 안 됨)이 다시 검사한 것과 같음
  out.delay=[c1,c2]; out.delayId=(collabNotifications.find(x=>x.projectId==='P-T1')||{}).id;
  projects.splice(projects.indexOf(pj),1);
  out.ver=(window.KOB_VERSION||{}).groupware; return out;});
 console.log(JSON.stringify(r));
 ok(r.dupAdded===1 && r.dupSame,'같은 알림을 바로 다시 보내면 한 건만',r);
 ok(r.otherAdded===2,'내용이 다른 알림은 따로 쌓임',r.otherAdded);
 ok(r.readByPush,'푸시를 눌러 들어오면 그 알림이 읽음');
 ok(JSON.stringify(r.tagsLeft)===JSON.stringify(['kob-cnoti_9001','kob-schnew-x']),'읽은 알림은 알림창에서 닫힘 · 안 읽은 것 · 일정 알림은 남음',r.tagsLeft);
 ok(JSON.stringify(r.tagsAfterRead)===JSON.stringify(['kob-schnew-x']),'알림함에서 읽으면 알림창에서도 닫힘',r.tagsAfterRead);
 ok(r.loadsShort===0,'잠깐(10초 안) 가렸다 보이면 다시 받지 않음',r.loadsShort);
 ok(r.loadsLong===1 && r.read4,'오래 가렸다 보이면 알림을 다시 받아 다른 기기에서 읽은 것 반영',r);
 ok(r.idsUnique && r.idForm,'새 알림 번호 겹치지 않음 (cnoti_번호_무작위)',r);
 ok(JSON.stringify(r.delay)==='[1,1]','지연 알림은 같은 건을 다시 검사해도 한 건 — '+r.delayId,r.delay);
 ok(/^1\.1\.(5[4-9]|[6-9]\d)/.test(r.ver||''),'버전 1.1.54 이상',r.ver);
 ok(errs.length===0,'페이지 오류 없음',errs);
 console.log(`통과 ${pass} · 실패 ${fail}`);await br.close();srv.close();process.exit(fail?1:0);});
