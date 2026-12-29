import {feat,knn,rules,medoid,fitPts,drawHand} from "./core.mjs";
import {initRooms} from "./room-ui.js";
import {makeT} from "./strings.mjs";
const MP="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
// UI text for the solo screen comes from the shared string table; the language select drives both the UI and the spoken language
const T=makeT(()=>{try{return document.querySelector('#lang').value}catch(e){return 'en'}});
function setStatus(k,v){state_sk=k;state_sv=v||null;document.querySelector('#status').textContent=T(k,v)}
let state_sk='s_status0',state_sv=null,state_chip='s_ai_check';
function setChip(k){state_chip=k;const c=document.querySelector('#llmChip');if(c){c.textContent=T(k);c.classList.toggle('live',k==='s_ai_live')}}
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const LS='dactylovox.mine.v1',GUIDE_SEEN='dactylovox.guide.seen.v1',HOLD=12,REC_N=30;
const st={tab:'guide',seed:[],user:[],AR:4/3,hl:null,delegate:null,cpuFactory:null,switching:false,demo:null,words:[],heard:'',busy:false,idle:null,
  cur:null,hold:0,lastEmit:null,gone:0,rec:{n:0,buf:[],label:'',cd:0},listening:false,hist:[],
  prac:{target:null,score:0,streak:0,best:0},tpl:{}};
const all=()=>st.seed.concat(st.user), lang=()=>$('#lang').value;
// The room UI (room-ui.js) plugs into these; in single-device mode they stay null and nothing changes.
const hooks={word:null,unword:null,frame:null,badge:null,sheetOpen:null};
const v=$('#v'),cv=$('#c'),ctx=cv.getContext('2d');

// ---------- helpers ----------
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2600)}
async function api(path,body,method='POST'){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw new Error(r.status);return r.json();
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const labels=()=>[...new Set(all().map(s=>s.l))];
function template(l){
  if(!st.tpl[l]){const mine=st.user.filter(s=>s.l===l),src=mine.length?mine:st.seed.filter(s=>s.l===l);
    st.tpl[l]=src.length?medoid(src.map(s=>s.f)):null}
  return st.tpl[l];
}
function saveMine(){try{localStorage.setItem(LS,JSON.stringify(st.user))}catch(e){}}

// ---------- vocabulary ----------
function renderVocab(){
  st.tpl={};const box=$('#vocab');box.innerHTML='';
  for(const l of labels()){
    const f=template(l),mine=st.user.some(s=>s.l===l),b=document.createElement('button');
    b.className='vc'+(mine?' mine':'');b.innerHTML=`<canvas width="64" height="64"></canvas>${esc(l)}`;
    if(f)drawHand(b.firstChild.getContext('2d'),fitPts(f,64,64,.1),{lw:1.6,glow:4,dots:false});
    b.onclick=()=>{addWord(l);if(st.tab!=='converse')switchTab('converse')};
    box.append(b);
  }
  const m=$('#mine');m.innerHTML=st.user.length?[...new Set(st.user.map(s=>s.l))].map(l=>`<span class="chipx">${esc(l)} (${st.user.filter(s=>s.l===l).length})<b data-l="${encodeURIComponent(l)}" title="${esc(T('s_delete'))}">×</b></span>`).join(''):`<span class="hint">${esc(T('s_no_custom'))}</span>`;
}
$('#mine').onclick=e=>{const l=e.target.dataset?.l;if(!l)return;const x=decodeURIComponent(l);st.user=st.user.filter(s=>s.l!==x);saveMine();renderVocab()};

// ---------- sentence building + speech ----------
function renderWords(){
  const w=$('#words');w.replaceChildren();if(!st.words.length){const e=document.createElement('span');e.className='empty';e.textContent=T('s_words_empty');w.append(e)}
  st.words.forEach((x,i)=>{const s=document.createElement('span');s.className='w';s.textContent=x;s.title=T('s_remove');s.onclick=()=>{st.words.splice(i,1);renderWords()};w.append(s)});
}
function addWord(l){
  if(st.demo)st.demo.added.push(l);
  if(hooks.word){hooks.word(l);return}
  st.words.push(l);renderWords();clearTimeout(st.idle);
  if($('#auto').checked)st.idle=setTimeout(send,3500);
}
const tidy=w=>{const s=w.join(' ');return s?s[0].toUpperCase()+s.slice(1)+(/[.!?]$/.test(s)?'':'.'):''};
function addLog(who,text,engine){
  const l=$('#log');l.querySelector('.empty')?.remove();
  const d=document.createElement('div');d.className='b '+who;d.dir='auto';
  d.innerHTML=`${esc(text)}<small>${who==='me'?T('s_you'):T('s_they')}${engine==='groq'?' · Groq AI':''}</small>`;
  l.append(d);l.scrollTop=1e9;
}
async function send(){
  if(st.busy||!st.words.length)return;clearTimeout(st.idle);st.busy=true;$('#send').disabled=true;
  const words=st.words.slice();st.words=[];renderWords();
  let sentence=tidy(words),engine='local';
  if($('#polish').checked){try{const r=await api('polish',{words,lang:lang(),context:st.heard});sentence=r.sentence;engine=r.engine}catch(e){}}
  addLog('me',sentence,engine);st.heard='';speak(sentence);
  st.busy=false;$('#send').disabled=false;
}
function speaking(on){document.body.classList.toggle('speaking',on)}
// Browser voice only (speechSynthesis). We run no voice service. Some browsers offer online voices run by the browser vendor (see privacy.html).
function speak(text,L=lang()){
  if(!text)return;
  if(!('speechSynthesis' in window)){toast(L==='ur'?'اس ڈیوائس پر آواز دستیاب نہیں۔ تحریر دیکھیں۔':'No voice on this device. Read the text instead.');return}
  let vs=[];try{vs=speechSynthesis.getVoices?.()||[]}catch(e){}
  if(vs.length&&!vs.some(x=>x.lang.toLowerCase().startsWith(L)))toast(L==='ur'?'اس ڈیوائس پر اردو آواز نہیں ہے۔ تحریر دیکھیں۔':'No voice for this language on this device. Read the text instead.');
  const u=new SpeechSynthesisUtterance(text);u.lang=L==='ur'?'ur-PK':'en-US';u.onstart=()=>speaking(true);u.onend=()=>speaking(false);u.onerror=()=>speaking(false);
  speechSynthesis.cancel();speechSynthesis.speak(u);
}
$('#send').onclick=send;
$('#undo').onclick=()=>{st.words.pop();renderWords()};
$('#clear').onclick=()=>{st.words=[];renderWords();clearTimeout(st.idle)};

// ---------- SOS ----------
$('#sos').onclick=()=>{
  const L=lang()==='ur'?'ur':'en',TL=makeT(()=>L),t=[TL('s_sosv_1'),TL('s_sosv_2'),TL('s_sosv_3')].join(' ');
  $('#sosV1').textContent=TL('s_sosv_1');$('#sosV2').textContent=TL('s_sosv_2');$('#sosV3').textContent=TL('s_sosv_3');$('#sosView').lang=L;
  $('#sosView').hidden=false;navigator.vibrate?.([300,150,300,150,600]);speak(t);addLog('me',t,'local');
};
$('#sosView').onclick=()=>{$('#sosView').hidden=true;window.speechSynthesis?.cancel();speaking(false)};

// ---------- listening (hearing person) ----------
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
// Reusable speech-to-text controller: Web Speech API with interim results, or Groq Whisper when the browser has none.
function startListening({lang:L=lang(),onInterim,onFinal,onEnd,onError,onBusy}={}){
  const ctl={active:true,stop(){}};
  if(SR){
    const sr=new SR();sr.continuous=true;sr.interimResults=true;sr.lang=L==='ur'?'ur-PK':'en-US';
    sr.onresult=e=>{let im='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)onFinal?.(r[0].transcript);else im+=r[0].transcript}if(im)onInterim?.(im)};
    sr.onend=()=>{if(ctl.active)try{sr.start()}catch(e){}else onEnd?.()};
    sr.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'){ctl.active=false;onError?.('denied');onEnd?.()}};
    ctl.stop=()=>{ctl.active=false;try{sr.stop()}catch(e){}};
    try{sr.start()}catch(e){ctl.active=false;onError?.('unavailable');onEnd?.()}
  }else{ // Groq Whisper fallback for browsers without speech recognition: record, then transcribe on stop
    (async()=>{try{
      const s=await navigator.mediaDevices.getUserMedia({audio:true});if(!ctl.active){s.getTracks().forEach(t=>t.stop());return}
      const chunks=[],mr=new MediaRecorder(s);
      mr.ondataavailable=e=>chunks.push(e.data);
      mr.onstop=async()=>{s.getTracks().forEach(t=>t.stop());onBusy?.(true);
        try{const type=(mr.mimeType||'audio/webm').split(';')[0];
          const r=await fetch('/api/transcribe?lang='+L,{method:'POST',headers:{'Content-Type':type},body:new Blob(chunks,{type})});
          if(!r.ok)throw 0;onFinal?.((await r.json()).text)}catch(e){onError?.('transcribe')}
        onBusy?.(false);onEnd?.()};
      ctl.stop=()=>{ctl.active=false;if(mr.state!=='inactive')mr.stop()};
      mr.start();
    }catch(e){ctl.active=false;onError?.(e&&e.name==='NotFoundError'?'none':'denied');onEnd?.()}})();
  }
  return ctl;
}
let listenCtl=null;
function heardFinal(t){
  t=(t||'').trim();if(!t)return;st.heard=t;addLog('them',t);$('#caption').textContent=t;
  api('suggest',{heard:t,lang:lang()}).then(r=>{
    const box=$('#suggest');box.innerHTML='';
    r.replies.forEach(x=>{const b=document.createElement('button');b.textContent=x;b.dir='auto';b.onclick=()=>{addLog('me',x,r.engine);st.heard='';speak(x);box.innerHTML=''};box.append(b)});
  }).catch(()=>{});
}
function applyStatic(){ // the solo screen translates itself, so it never shows blanks even if the rooms UI fails to start
  const root='#solo,#sosView',q=a=>$$(root.split(',').map(r=>r+' ['+a+']').join(','));
  q('data-i18n').forEach(e=>{e.textContent=T(e.dataset.i18n)});
  q('data-i18n-aria').forEach(e=>e.setAttribute('aria-label',T(e.dataset.i18nAria)));
  q('data-i18n-title').forEach(e=>e.setAttribute('title',T(e.dataset.i18nTitle)));
  q('data-i18n-ph').forEach(e=>e.setAttribute('placeholder',T(e.dataset.i18nPh)));
}
function soloRefresh(){ // plus the dynamic texts that data-i18n cannot reach, re-rendered in the current language
  applyStatic();try{renderVocab()}catch(e){}setStatus(state_sk,state_sv);setChip(state_chip);micUI(!!st.micOn);renderWords();
  if(document.body.dataset.mode==='solo'){const L=T('s_tab_call')&&lang();document.documentElement.lang=L;document.documentElement.dir=L==='ur'?'rtl':'ltr'}
}
$('#lang').addEventListener('change',()=>{soloRefresh();window.dispatchEvent(new CustomEvent('dv-lang',{detail:lang()}))});
function micUI(on){st.micOn=on;$('#mic').textContent=T(on?'s_stop':'s_listen');$('#micState').textContent=on?T('s_listening'):''}
function toggleListen(){
  if(st.listening){st.listening=false;micUI(false);listenCtl?.stop();return}
  st.listening=true;micUI(true);
  listenCtl=startListening({onInterim:t=>$('#caption').textContent=t,onFinal:heardFinal,
    onBusy:b=>{if(b)$('#caption').textContent=T('s_transcribing')},
    onEnd:()=>{if(!listenCtl?.active){st.listening=false;micUI(false)}},
    onError:e=>{if(e==='denied')toast(T('s_mic_denied'));else if(e==='transcribe')$('#caption').textContent=T('s_no_transcribe');else toast(T('s_mic_unavail'))}});
}
$('#mic').onclick=toggleListen;

// ---------- recognition core ----------
function predict(p){
  const f=feat(p,st.AR);
  const k=knn(f,all());if(k)return {l:k.l,src:'learned',conf:k.conf};
  const r=rules(p,st.AR);return r?{l:r.l,src:'built-in',conf:r.conf}:null;
}
function badge(label,src,p){$('#bLabel').textContent=label;$('#bSrc').textContent=src;$('#ring').style.setProperty('--p',p);hooks.badge?.(label,src,p)}
function onPred(r){
  if(!r){st.cur=null;st.hold=0;badge('?',T('s_unknown'),0);return}
  if(r.l===st.cur)st.hold++;else{st.cur=r.l;st.hold=1}
  badge(r.l,`${r.src}${r.conf?' · '+Math.round(r.conf*100)+'%':''}`,Math.min(1,st.hold/HOLD));
  if(st.hold===HOLD){
    if(st.tab==='converse'&&r.l!==st.lastEmit){st.lastEmit=r.l;addWord(r.l)}
    else if(st.tab==='practice')practiceHit(r.l);
  }
}

// ---------- camera loop ----------
let lastT=-1,fc=0,msAcc=0;
const errorMessage=e=>e instanceof Error?e.message:String(e);
function handleDetectionError(e){
  console.error('Hand detection failed',e);
  if(st.delegate==='GPU'&&st.cpuFactory&&!st.switching){
    const gpu=st.hl;st.hl=null;st.delegate='switching';st.switching=true;
    setStatus('s_gpu_fail');
    try{gpu?.close()}catch(closeError){console.warn('Could not release GPU hand tracker',closeError)}
    st.cpuFactory().then(detector=>{
      st.hl=detector;st.delegate='CPU';st.switching=false;
      setStatus('s_cpu_live');
    }).catch(cpuError=>{
      st.switching=false;st.delegate=null;
      console.error('CPU hand tracking fallback failed',cpuError);
      setStatus('s_track_fail',{err:errorMessage(cpuError)});
    });
    return;
  }
  st.hl=null;st.delegate=null;
  setStatus('s_track_fail',{err:errorMessage(e)});
}
function frame(){
  requestAnimationFrame(frame);
  if(!st.hl||v.readyState<2||v.currentTime===lastT)return;lastT=v.currentTime;
  if(cv.width!==v.videoWidth){cv.width=v.videoWidth;cv.height=v.videoHeight;st.AR=v.videoWidth/v.videoHeight}
  ctx.clearRect(0,0,cv.width,cv.height);
  const t0=performance.now();let res;
  try{res=st.hl.detectForVideo(v,t0)}catch(e){handleDetectionError(e);return}
  msAcc+=performance.now()-t0;
  if(++fc===20){$('#fps').textContent=T('s_msframe',{n:(msAcc/20).toFixed(0)});fc=0;msAcc=0}
  const p=res.landmarks?.[0];
  if(!p){if(++st.gone>15){st.lastEmit=null;st.cur=null;st.hold=0}badge('–',T('s_nohand'),0);hooks.frame?.(null,st.AR);return}
  st.gone=0;hooks.frame?.(p,st.AR);
  drawHand(ctx,p.map(q=>[q.x*cv.width,q.y*cv.height]),{lw:4,glow:14});
  if(st.rec.n>0){
    st.rec.buf.push(feat(p,st.AR).map(x=>+x.toFixed(2)));st.rec.n--;$('#tBar').style.width=((REC_N-st.rec.n)/REC_N*100)+'%';
    if(!st.rec.n)finishTeach();return;
  }
  onPred(predict(p));
}
$('#start').onclick=async()=>{
  if(st.tab==='guide')switchTab('converse');
  stopDemo(false);$('#start').disabled=true;setStatus('s_loading_model');
  st.hl=null;st.delegate=null;st.switching=false;
  try{
    v.srcObject=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:'user'}});await v.play();
    const {HandLandmarker,FilesetResolver}=await import(MP+"/+esm");
    const fs=await FilesetResolver.forVisionTasks(MP+"/wasm");
    const base={modelAssetPath:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"};
    st.cpuFactory=()=>HandLandmarker.createFromOptions(fs,{baseOptions:base,runningMode:'VIDEO',numHands:1});
    try{st.hl=await HandLandmarker.createFromOptions(fs,{baseOptions:{...base,delegate:'GPU'},runningMode:'VIDEO',numHands:1});st.delegate='GPU'}
    catch(e){console.warn('GPU hand tracker unavailable; using CPU',e);st.hl=await st.cpuFactory();st.delegate='CPU'}
    $('#overlay').hidden=true;setStatus('s_live');frame();
  }catch(e){st.hl=null;st.delegate=null;st.cpuFactory=null;$('#overlay').hidden=false;setStatus('s_cam_fail',{err:errorMessage(e)});$('#start').disabled=false}
};

// ---------- simulated demo (no camera) ----------
// Ends the demo completely: timers, canvas, badge and ring, and the words the demo added. Safe to call any time.
function stopDemo(showOverlay=true){
  const d=st.demo;if(!d)return;
  clearTimeout(d.t);st.demo=null;                       // every pending callback checks `st.demo===me`, so none can fire again
  for(const l of d.added.slice().reverse()){            // take back only what the demo added, not what the user tapped
    if(hooks.unword)hooks.unword(l);
    else{const i=st.words.lastIndexOf(l);if(i>=0)st.words.splice(i,1)}
  }
  if(!hooks.word){renderWords();if(!st.words.length)clearTimeout(st.idle)}
  ctx.clearRect(0,0,cv.width,cv.height);badge('–','no hand',0);
  st.cur=null;st.hold=0;st.lastEmit=null;
  $('#demoTag').hidden=true;$('#endDemo').hidden=true;
  if(showOverlay&&!st.hl){$('#overlay').hidden=false;setStatus('s_status0')}
}
function startDemo(){
  if(st.demo)return;                                    // starting twice must never create a second loop
  const me=st.demo={t:0,added:[]},alive=()=>st.demo===me;
  $('#overlay').hidden=true;$('#demoTag').hidden=false;$('#endDemo').hidden=false;cv.width=640;cv.height=480;
  setStatus('s_demo_running');
  const script=['Hello','I','Water','Please'].filter(l=>template(l));let i=0;
  const run=()=>{
    if(!alive())return;
    const l=st.tab==='practice'&&st.prac.target?st.prac.target:script[i++%script.length],f=template(l);
    if(!f){me.t=setTimeout(run,500);return}
    let k=0;const tick=()=>{
      if(!alive())return;ctx.clearRect(0,0,640,480);
      drawHand(ctx,fitPts(f,640,480,.12).map(([x,y])=>[x+Math.sin(k/6)*4,y+Math.cos(k/7)*3]),{lw:5,glow:18});
      k++;badge(l,'demo · simulated',Math.min(1,k/(HOLD*2)));
      if(k<HOLD*2)me.t=setTimeout(tick,45);
      else{st.lastEmit=null;if(st.tab==='converse'){st.lastEmit=l;addWord(l)}else if(st.tab==='practice')practiceHit(l);me.t=setTimeout(run,900)}
    };tick();
  };run();
}
// From the Guide tab nothing would be added (words only register on Call), so move there first.
$('#demo').onclick=()=>{if(st.tab==='guide')switchTab('converse');startDemo()};
$('#endDemo').onclick=()=>stopDemo();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&st.demo&&!hooks.sheetOpen?.()){e.preventDefault();stopDemo()}});

// ---------- teach ----------
$('#teach').onclick=()=>{
  const l=$('#label').value.trim();
  if(!l)return toast(T('s_type_word'));
  if(!st.hl)return toast(T('s_start_cam_first'));
  st.rec.label=l;st.rec.cd=3;$('#count').hidden=false;$('#count').textContent=3;
  const t=setInterval(()=>{
    if(--st.rec.cd>0)$('#count').textContent=st.rec.cd;
    else{clearInterval(t);$('#count').hidden=true;st.rec.buf=[];st.rec.n=REC_N;$('#tBar').style.width='0'}
  },1000);
};
function finishTeach(){
  st.user.push(...st.rec.buf.map(f=>({l:st.rec.label,f})));saveMine();renderVocab();
  toast(T('s_learned',{label:st.rec.label}));$('#label').value='';
}
$('#exp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(st.user)],{type:'application/json'}));a.download='dactylovox-signs.json';a.click()};
$('#imp').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{try{const d=JSON.parse(await e.target.files[0].text());
  if(!Array.isArray(d)||d.some(x=>typeof x.l!=='string'||!Array.isArray(x.f)||x.f.length!==63))throw 0;
  st.user.push(...d.map(x=>({l:x.l.slice(0,40),f:x.f})));saveMine();renderVocab();toast(T('s_imported',{n:d.length}))}catch(err){toast(T('s_bad_file'))}};
$('#reset').onclick=()=>{if(confirm(T('s_confirm_reset'))){st.user=[];saveMine();renderVocab()}};

// ---------- practice ----------
function nextTarget(){const ls=labels().filter(l=>l!==st.prac.target);st.prac.target=ls[Math.floor(Math.random()*ls.length)];$('#pTarget').textContent=st.prac.target;$('#pBar').style.width='0'}
function practiceHit(l){
  const P=st.prac;if(l!==P.target)return;
  P.streak++;P.score+=10+P.streak*2;P.best=Math.max(P.best,P.streak);toast(T('s_nice',{n:10+P.streak*2}));
  $('#pScore').textContent=P.score;$('#pStreak').textContent=P.streak;$('#pBest').textContent=P.best;st.hold=0;nextTarget();
}
$('#pSkip').onclick=()=>{st.prac.streak=0;$('#pStreak').textContent=0;nextTarget()};
setInterval(()=>{
  if(st.tab!=='practice'||!st.prac.target)return;
  const c=$('#pc').getContext('2d'),f=template(st.prac.target);c.clearRect(0,0,260,260);
  if(f)drawHand(c,fitPts(f,260,260,.14).map(([x,y])=>[x,y+Math.sin(Date.now()/350)*3]),{lw:4,glow:14});
  $('#pBar').style.width=(st.cur===st.prac.target?Math.min(100,st.hold/HOLD*100):0)+'%';
},60);

// ---------- coach ----------
async function ask(text){
  const m=(text??$('#msg').value).trim();if(!m)return;$('#msg').value='';
  const add=(c,t)=>{const p=document.createElement('p');p.className=c;p.textContent=t;p.dir='auto';$('#chat').append(p);$('#chat').scrollTop=1e9;return p};
  add('u',m);const w=add('a','…');
  try{const r=await api('assistant',{message:m,history:st.hist,lang:lang()});w.textContent=r.reply;st.hist.push({role:'user',content:m},{role:'assistant',content:r.reply})}
  catch(e){w.textContent=T('s_coach_off')}
}
$('#ask').onclick=()=>ask();$('#msg').onkeydown=e=>{if(e.key==='Enter')ask()};
$$('.qb').forEach(b=>b.onclick=()=>{switchTab('coach');ask(b.textContent)});

// ---------- tabs / misc ----------
function switchTab(t){
  st.tab=t;
  if(t!=='guide'){try{localStorage.setItem(GUIDE_SEEN,'1')}catch(e){}}
  $$('.tabs button').forEach(b=>{
    const active=b.dataset.tab===t;
    b.classList.toggle('on',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1; // roving tabindex: one tab stop, arrows move
  });
  $$('.pane').forEach(p=>p.hidden=p.id!=='tab-'+t);
  if(t==='practice'&&!st.prac.target)nextTarget();
}
$$('.tabs button').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
$('.tabs').addEventListener('keydown',e=>{ // WAI-ARIA tabs: arrows / Home / End move focus and select
  const tabs=$$('.tabs button'),i=tabs.indexOf(document.activeElement),rtl=document.documentElement.dir==='rtl';let n=-1;
  if(i<0)return;
  if(e.key==='ArrowRight')n=i+(rtl?-1:1);else if(e.key==='ArrowLeft')n=i+(rtl?1:-1);else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;else return;
  e.preventDefault();const b=tabs[(n+tabs.length)%tabs.length];switchTab(b.dataset.tab);b.focus();
});
$('#guideCall').onclick=()=>switchTab('converse');
$('#guideDemo').onclick=()=>{switchTab('converse');startDemo()};
$('#assistantFab').onclick=()=>{switchTab('coach');$('#msg').focus()};
$('#bigText').onclick=()=>$('#bigText').setAttribute('aria-pressed',String(document.documentElement.classList.toggle('big')));
$('#lang').onchange=()=>{if(st.listening){toggleListen();toggleListen()}};

// ---------- boot ----------
(async()=>{
  try{st.user=JSON.parse(localStorage.getItem(LS)||'[]')}catch(e){}
  try{if(localStorage.getItem(GUIDE_SEEN)==='1')switchTab('converse')}catch(e){}
  try{st.seed=await (await fetch('/seed.json')).json()}catch(e){toast(T('s_seed_fail'))}
  renderVocab();renderWords();
  let h={};
  try{h=await (await fetch('/api/health')).json();const c=$('#llmChip');
    setChip(h.llm?'s_ai_live':'s_ai_off')}catch(e){setChip('s_ai_off')}
  // Two-person rooms. Hidden automatically when the database is missing or down: single-device mode keeps working.
  soloRefresh();
  try{await initRooms({$,$$,st,api,speak,startListening,labels,template,toast,hooks,tidy,switchTab,stopDemo,drawHand,fitPts,video:v,
    setLang:l=>{$('#lang').value=l;soloRefresh()},getLang:lang,soloRefresh},h)}catch(e){console.error('rooms UI failed to start',e);document.body.dataset.mode='solo'}
})();
