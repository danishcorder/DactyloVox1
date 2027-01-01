import {feat,knn,rules,medoid,fitPts,drawHand,FACE_STARTERS,faceFeat,faceRules,drawFace} from "./core.mjs";
import {initRooms} from "./room-ui.js";
const MP="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const LS='dactylovox.mine.v1',GUIDE_SEEN='dactylovox.guide.seen.v1',HOLD=12,FACE_HOLD=14,REC_N=30;
const st={tab:'guide',seed:[],user:[],AR:4/3,hl:null,fl:null,delegate:null,cpuFactory:null,faceCpuFactory:null,switching:false,trackMode:'both',
  demo:null,words:[],heard:'',busy:false,idle:null,
  cur:null,hold:0,lastEmit:null,gone:0,rec:{n:0,buf:[],label:'',kind:'hand',cd:0,cdTimer:null},listening:false,hist:[],
  care:{lastText:'',mic:null},prac:{target:null,score:0,streak:0,best:0},tpl:{}};
const isFaceSample=s=>s&&(s.k==='face'||(Array.isArray(s.f)&&s.f.length===25));
const handAll=()=>st.seed.concat(st.user.filter(s=>!isFaceSample(s)));
const faceUser=()=>st.user.filter(isFaceSample);
const all=()=>st.seed.concat(st.user), lang=()=>$('#lang').value;
// The room UI (room-ui.js) plugs into these; in single-device mode they stay null and nothing changes.
const hooks={word:null,unword:null,frame:null,badge:null,camState:null,sheetOpen:null,onTeachDone:null,showBig:null};
const v=$('#v'),cv=$('#c'),ctx=cv.getContext('2d');

// ---------- helpers ----------
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2600)}
async function api(path,body,method='POST'){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw new Error(r.status);return r.json();
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const CARE_NEED_MAP={
  water:{en:'I need water.',ur:'مجھے پانی چاہیے۔'},
  lunch:{en:'I would like lunch.',ur:'مجھے دوپہر کا کھانا چاہیے۔'},
  washroom:{en:'I need to go to the washroom.',ur:'مجھے بیت الخلا جانا ہے۔'},
  toilet:{en:'I need to go to the washroom.',ur:'مجھے بیت الخلا جانا ہے۔'},
  medicine:{en:'I need my medicine.',ur:'مجھے میری دوا چاہیے۔'},
  pain:{en:'I am in pain.',ur:'مجھے درد ہے۔'},
  help:{en:'I need help.',ur:'مجھے مدد چاہیے۔'},
  food:{en:'I would like some food.',ur:'مجھے کھانا چاہیے۔'},
  yes:{en:'Yes.',ur:'جی ہاں۔'},
  no:{en:'No.',ur:'نہیں۔'},
};
function expandCarePhrase(label,L=lang()){
  const k=String(label||'').trim().toLowerCase();
  const row=CARE_NEED_MAP[k];
  return row?row[L==='ur'?'ur':'en']:String(label||'').trim();
}
const labels=()=>[...new Set(all().map(s=>s.l))];
function template(l){
  if(!st.tpl[l]){const mine=st.user.filter(s=>!isFaceSample(s)&&s.l===l),src=mine.length?mine:st.seed.filter(s=>s.l===l);
    st.tpl[l]=src.length?medoid(src.map(s=>s.f)):null}
  return st.tpl[l];
}
function saveMine(){try{localStorage.setItem(LS,JSON.stringify(st.user))}catch(e){}}
function getCustomList(){
  const seen=new Map();
  for(const s of st.user){
    const kind=isFaceSample(s)?'face':'hand',key=kind+'::'+s.l;
    const cur=seen.get(key)||{label:s.l,kind,count:0};
    cur.count++;seen.set(key,cur);
  }
  return [...seen.values()];
}
function removeCustomGesture(label,kind){
  st.user=st.user.filter(s=>!(s.l===label&&(!kind||(isFaceSample(s)?'face':'hand')===kind)));
  saveMine();renderVocab();hooks.onTeachDone?.();
}

// ---------- vocabulary ----------
function drawFaceBadge(g,w=64,h=64){
  g.save();g.strokeStyle='#a78bfa';g.lineWidth=2.5;g.beginPath();g.arc(w/2,h/2,w*.32,0,Math.PI*2);g.stroke();
  g.fillStyle='#4fd1ff';g.beginPath();g.arc(w*.4,h*.44,2.8,0,7);g.arc(w*.6,h*.44,2.8,0,7);g.fill();
  g.strokeStyle='#5cf2a0';g.beginPath();g.arc(w/2,h*.54,w*.14,.15*Math.PI,.85*Math.PI);g.stroke();g.restore();
}
function renderMineChips(box){
  if(!box)return;
  const list=getCustomList();
  if(!list.length){box.innerHTML='<span class="hint">No custom gestures yet.</span>';return}
  box.replaceChildren(...list.map(it=>{
    const sp=document.createElement('span');sp.className='chipx';
    sp.textContent=`${it.label} · ${it.kind} (${it.count}) `;
    const b=document.createElement('b');b.textContent='×';b.title='Delete';b.setAttribute('role','button');b.tabIndex=0;
    const rm=()=>removeCustomGesture(it.label,it.kind);
    b.onclick=rm;b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();rm()}};
    sp.append(b);return sp;
  }));
}
// The vocabulary cards (medoid search + glowing canvas per sign) are only drawn when they can be seen: at start-up the solo
// screen is hidden behind the landing page, so drawing them there only delayed the first tap.
let vocabWatch=null;
function renderVocab(){
  st.tpl={};
  renderMineChips($('#mine'));renderMineChips($('#careTaught'));
  const box=$('#vocab');
  if(!('IntersectionObserver' in window)||box.parentElement.getClientRects().length){vocabWatch?.disconnect();vocabWatch=null;drawVocab();return}
  if(vocabWatch)return;
  vocabWatch=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){vocabWatch.disconnect();vocabWatch=null;drawVocab()}},{rootMargin:'300px'});
  vocabWatch.observe(box.parentElement);
}
function drawVocab(){
  const box=$('#vocab');box.innerHTML='';
  for(const l of labels()){
    const f=template(l),mine=st.user.some(s=>s.l===l),faceOnly=!f&&st.user.some(s=>isFaceSample(s)&&s.l===l),b=document.createElement('button');
    b.className='vc'+(mine?' mine':'')+(faceOnly?' face':'');b.innerHTML=`<canvas width="64" height="64"></canvas>${esc(l)}`;
    const g=b.firstChild.getContext('2d');
    if(f)drawHand(g,fitPts(f,64,64,.1),{lw:1.6,glow:4,dots:false});
    else if(faceOnly)drawFaceBadge(g,64,64);
    b.onclick=()=>{
      if(st.tab==='care'){onCareGesture(l,faceOnly?'face':'hand');return}
      addWord(l);if(st.tab!=='converse')switchTab('converse');
    };
    box.append(b);
  }
}


// ---------- sentence building + speech ----------
function renderWords(){
  const w=$('#words');w.innerHTML=st.words.length?'':'<span class="empty">Hold a sign for half a second…</span>';
  st.words.forEach((x,i)=>{const s=document.createElement('span');s.className='w';s.textContent=x;s.title='Remove';s.onclick=()=>{st.words.splice(i,1);renderWords()};w.append(s)});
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
  d.innerHTML=`${esc(text)}<small>${who==='me'?'You':'They'}${engine==='groq'?' · Groq AI':''}</small>`;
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
  const u=new SpeechSynthesisUtterance(text);u.lang=L==='ur'?'ur-PK':'en-US';u.rate=window.__dactylovoxTtsRate||1;const live=document.querySelector('#speakLive');if(live)live.textContent=text;u.onstart=()=>speaking(true);u.onend=()=>speaking(false);u.onerror=()=>speaking(false);
  speechSynthesis.cancel();speechSynthesis.speak(u);
}
$('#send').onclick=send;
$('#undo').onclick=()=>{st.words.pop();renderWords()};
$('#clear').onclick=()=>{st.words=[];renderWords();clearTimeout(st.idle)};

// ---------- SOS ----------
function closeSoloSos(){$('#sosView').hidden=true;window.speechSynthesis?.cancel();speaking(false);$('#sos').focus()}
$('#sos').onclick=()=>{
  const ur=lang()==='ur',t=ur?'میں بول نہیں سکتا۔ مجھے مدد چاہیے۔ براہ کرم کسی کو بلائیں۔':'I cannot speak. I need help. Please call for assistance.';
  $('#sosView').hidden=false;navigator.vibrate?.([300,150,300,150,600]);speak(t);addLog('me',t,'local');$('#sosView').focus();
};
$('#sosView').onclick=closeSoloSos;
$('#sosView').onkeydown=e=>{if(e.key==='Enter'||e.key===' '||e.key==='Escape'){e.preventDefault();closeSoloSos()}};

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
function micUI(on){$('#mic').textContent=on?'■ Stop':'🎤 Listen';$('#micState').textContent=on?'● listening':''}
function toggleListen(){
  if(st.listening){st.listening=false;micUI(false);listenCtl?.stop();return}
  st.listening=true;micUI(true);
  listenCtl=startListening({onInterim:t=>$('#caption').textContent=t,onFinal:heardFinal,
    onBusy:b=>{if(b)$('#caption').textContent='Transcribing…'},
    onEnd:()=>{if(!listenCtl?.active){st.listening=false;micUI(false)}},
    onError:e=>{if(e==='denied')toast('Microphone permission denied');else if(e==='transcribe')$('#caption').textContent='Could not transcribe.';else toast('Microphone unavailable')}});
}
$('#mic').onclick=toggleListen;

// ---------- recognition core ----------
function predict(p,fb,flm){
  if(p&&st.trackMode!=='face'){
    const f=feat(p,st.AR);
    const k=knn(f,handAll());if(k)return {l:k.l,src:'hand · learned',conf:k.conf,kind:'hand'};
    const r=rules(p,st.AR);if(r)return {l:r.l,src:'hand · built-in',conf:r.conf,kind:'hand'};
  }
  if((fb||flm)&&st.trackMode!=='hand'){
    const ff=faceFeat(fb,flm);
    const fk=knn(ff,faceUser(),5,0.78);if(fk)return {l:fk.l,src:'face · learned',conf:fk.conf,kind:'face'};
    const fr=faceRules(fb,flm);if(fr)return {l:fr.l,src:'face · built-in',conf:fr.conf,kind:'face'};
  }
  return null;
}
function badge(label,src,p){$('#bLabel').textContent=label;$('#bSrc').textContent=src;$('#ring').style.setProperty('--p',p);hooks.badge?.(label,src,p)}
function onPred(r){
  if(!r){st.cur=null;st.hold=0;badge('?',st.trackMode==='face'?'neutral face':'unknown sign',0);return}
  if(r.l===st.cur&&r.kind===st.curKind)st.hold++;else{st.cur=r.l;st.curKind=r.kind;st.hold=1}
  const need=r.kind==='face'?FACE_HOLD:HOLD;
  badge(r.l,`${r.src}${r.conf?' · '+Math.round(r.conf*100)+'%':''}`,Math.min(1,st.hold/need));
  if(st.hold===need){
    if(st.tab==='care'&&r.l!==st.lastEmit){st.lastEmit=r.l;onCareGesture(r.l,r.kind)}
    else if(st.tab==='converse'&&r.l!==st.lastEmit){st.lastEmit=r.l;addWord(r.l)}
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
    $('#status').textContent='GPU hand tracking failed. Switching to CPU…';
    try{gpu?.close()}catch(closeError){console.warn('Could not release GPU hand tracker',closeError)}
    st.cpuFactory().then(detector=>{
      st.hl=detector;st.delegate='CPU';st.switching=false;
      $('#status').textContent='Live on CPU. Show a hand or facial gesture and hold it steady.';
    }).catch(cpuError=>{
      st.switching=false;st.delegate=null;
      console.error('CPU hand tracking fallback failed',cpuError);
      $('#status').textContent='Hand tracking failed: '+errorMessage(cpuError)+'. Reload and try again.';
    });
    return;
  }
  st.hl=null;st.delegate=null;
  $('#status').textContent='Hand tracking failed: '+errorMessage(e)+'. Reload and try again.';
}
function setTeachBars(pct){
  const w=Math.max(0,Math.min(100,pct))+'%';
  if($('#tBar'))$('#tBar').style.width=w;
  if($('#careTeachBar'))$('#careTeachBar').style.width=w;
  if($('#stTeachBar'))$('#stTeachBar').style.width=w;
}
function frame(){
  requestAnimationFrame(frame);
  if((!st.hl&&!st.fl)||v.readyState<2||v.currentTime===lastT)return;lastT=v.currentTime;
  if(cv.width!==v.videoWidth){cv.width=v.videoWidth;cv.height=v.videoHeight;st.AR=v.videoWidth/v.videoHeight}
  ctx.clearRect(0,0,cv.width,cv.height);
  const t0=performance.now();let res=null,fres=null;
  const wantHand=st.hl&&(st.trackMode!=='face'||(st.rec.n>0&&st.rec.kind==='hand'));
  const wantFace=st.fl&&(st.trackMode!=='hand'||(st.rec.n>0&&st.rec.kind==='face'));
  if(wantHand){try{res=st.hl.detectForVideo(v,t0)}catch(e){handleDetectionError(e);return}}
  if(wantFace){try{fres=st.fl.detectForVideo(v,t0)}catch(e){console.warn('Face tracking paused',e);st.fl=null}}
  msAcc+=performance.now()-t0;
  if(++fc===20){$('#fps').textContent=`${(msAcc/20).toFixed(0)} ms/frame on-device`;fc=0;msAcc=0}
  const p=res?.landmarks?.[0]||null,flm=fres?.faceLandmarks?.[0]||null,fb=fres?.faceBlendshapes?.[0]||null;
  if(flm)drawFace(ctx,flm,cv.width,cv.height,{glow:8});
  if(p)drawHand(ctx,p.map(q=>[q.x*cv.width,q.y*cv.height]),{lw:4,glow:14});
  if(st.rec.n>0){
    if(st.rec.kind==='face'){
      if(!fb&&!flm)return;
      st.rec.buf.push(faceFeat(fb,flm));
    }else{
      if(!p)return;
      st.rec.buf.push(feat(p,st.AR).map(x=>+x.toFixed(2)));
    }
    st.rec.n--;setTeachBars((REC_N-st.rec.n)/REC_N*100);
    if(!st.rec.n)finishTeach();return;
  }
  hooks.frame?.(p,st.AR,flm);
  if(!p&&!flm){if(++st.gone>15){st.lastEmit=null;st.cur=null;st.hold=0}badge('–',st.trackMode==='face'?'no face':'no hand',0);return}
  st.gone=0;
  onPred(predict(p,fb,flm));
}
$('#start').onclick=async()=>{
  if(st.tab==='guide')switchTab('converse');
  stopDemo(false);$('#start').disabled=true;$('#status').textContent='Loading hand & facial models…';
  st.hl=null;st.fl=null;st.delegate=null;st.switching=false;
  try{
    v.srcObject=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:'user'}});await v.play();
    const {HandLandmarker,FaceLandmarker,FilesetResolver}=await import(MP+"/+esm");
    const fs=await FilesetResolver.forVisionTasks(MP+"/wasm");
    const base={modelAssetPath:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"};
    st.cpuFactory=()=>HandLandmarker.createFromOptions(fs,{baseOptions:base,runningMode:'VIDEO',numHands:1});
    try{st.hl=await HandLandmarker.createFromOptions(fs,{baseOptions:{...base,delegate:'GPU'},runningMode:'VIDEO',numHands:1});st.delegate='GPU'}
    catch(e){console.warn('GPU hand tracker unavailable; using CPU',e);st.hl=await st.cpuFactory();st.delegate='CPU'}
    const faceBase={modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"};
    try{
      st.faceCpuFactory=()=>FaceLandmarker.createFromOptions(fs,{baseOptions:faceBase,runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true});
      try{st.fl=await FaceLandmarker.createFromOptions(fs,{baseOptions:{...faceBase,delegate:'GPU'},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true})}
      catch(fe){st.fl=await st.faceCpuFactory()}
    }catch(faceErr){console.warn('Face tracker unavailable; hand tracking active',faceErr);st.fl=null}
    $('#overlay').hidden=true;$('#status').textContent=st.fl?'Live (Hand + Face). Show a gesture and hold it steady.':'Live (Hand). Show a sign and hold it steady.';
    hooks.camState?.('live');frame();
  }catch(e){st.hl=null;st.fl=null;st.delegate=null;st.cpuFactory=null;$('#overlay').hidden=false;$('#status').textContent='Could not start the camera: '+errorMessage(e)+'. Use the demo or tap vocabulary cards.';$('#start').disabled=false;hooks.camState?.('off')}
};

// ---------- simulated demo (no camera) ----------
const STATUS0='Click Start camera and allow access, or try the demo.';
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
  if(showOverlay&&!st.hl){$('#overlay').hidden=false;$('#status').textContent=STATUS0}
  hooks.camState?.(st.hl?'live':'off');
}
function startDemo(){
  if(!st.seed.length){seedReady.then(()=>{if(st.seed.length)startDemo()});return}   // starter signs still loading
  if(st.demo)return;                                    // starting twice must never create a second loop
  const me=st.demo={t:0,added:[]},alive=()=>st.demo===me;
  $('#overlay').hidden=true;$('#demoTag').hidden=false;$('#endDemo').hidden=false;cv.width=640;cv.height=480;
  $('#status').textContent='Simulated demo running. Press End demo (or Esc) to stop.';
  hooks.camState?.('demo');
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
      else{st.lastEmit=null;if(st.tab==='converse'){st.lastEmit=l;addWord(l)}else if(st.tab==='care'){st.lastEmit=l;onCareGesture(l,'hand')}else if(st.tab==='practice')practiceHit(l);me.t=setTimeout(run,900)}
    };tick();
  };run();
}
// From the Guide tab nothing would be added (words only register on Call), so move there first.
$('#demo').onclick=()=>{if(st.tab==='guide')switchTab('converse');startDemo()};
$('#endDemo').onclick=()=>stopDemo();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&st.demo&&!hooks.sheetOpen?.()){e.preventDefault();stopDemo()}});

// ---------- teach (Hand or Facial gesture) ----------
function startTeach(labelText,kind='hand'){
  const l=String(labelText||'').trim().slice(0,40);
  if(!l){toast('Type a word or need first');return false}
  if(!st.hl&&!st.fl){toast('Start the camera first');return false}
  if(kind==='face'&&!st.fl){toast('Facial model not available on this browser');return false}
  if(kind==='hand'&&!st.hl){toast('Start the camera first');return false}
  clearInterval(st.rec.cdTimer);
  st.rec.label=l;st.rec.kind=kind==='face'?'face':'hand';st.rec.cd=3;
  $('#count').hidden=false;$('#count').textContent=3;setTeachBars(0);
  st.rec.cdTimer=setInterval(()=>{
    if(--st.rec.cd>0)$('#count').textContent=st.rec.cd;
    else{clearInterval(st.rec.cdTimer);st.rec.cdTimer=null;$('#count').hidden=true;st.rec.buf=[];st.rec.n=REC_N;setTeachBars(0)}
  },1000);
  return true;
}
$('#teach').onclick=()=>{
  const kind=$('#teachKind')?.value||'hand';
  startTeach($('#label').value,kind);
};
function finishTeach(){
  const kind=st.rec.kind==='face'?'face':'hand',label=st.rec.label;
  st.user.push(...st.rec.buf.map(f=>({l:label,f,k:kind})));saveMine();renderVocab();
  toast(`Learned "${label}" (${kind}). Show it anytime.`);
  if($('#label'))$('#label').value='';
  if($('#careTeachWord'))$('#careTeachWord').value='';
  if($('#stWord'))$('#stWord').value='';
  hooks.onTeachDone?.(label,kind);
}
$('#exp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(st.user)],{type:'application/json'}));a.download='dactylovox-signs.json';a.click()};
$('#imp').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{try{const d=JSON.parse(await e.target.files[0].text());
  if(!Array.isArray(d)||d.some(x=>typeof x.l!=='string'||!Array.isArray(x.f)||(x.f.length!==63&&x.f.length!==25)))throw 0;
  st.user.push(...d.map(x=>({l:x.l.slice(0,40),f:x.f,k:x.f.length===25?'face':'hand'})));saveMine();renderVocab();hooks.onTeachDone?.();toast('Imported '+d.length+' samples')}catch(err){toast('Not a valid DactyloVox file')}};
$('#reset').onclick=()=>{if(confirm('Delete all custom gestures you taught?')){st.user=[];saveMine();renderVocab();hooks.onTeachDone?.()}};
$$('#teachPresetRow [data-preset]').forEach(b=>{b.onclick=()=>{if($('#label')){$('#label').value=b.dataset.preset;$('#label').focus()}}});

// ---------- 1-to-1 Patient & Relative Care ----------
const CARE_QUICK=['Water','Lunch','Washroom','Medicine','Pain','Help','Yes','No'];
const CARE_URGENT=new Set(['Pain','Help','Washroom','Medicine']);
function setTrackMode(mode){
  st.trackMode=['both','hand','face'].includes(mode)?mode:'both';
  $$('[data-track]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.track===st.trackMode)));
}
$$('#careTrackSeg [data-track]').forEach(b=>{b.onclick=()=>setTrackMode(b.dataset.track)});
const careLang=()=>$('#careLang')?.value||lang();
if($('#careLang'))$('#careLang').onchange=e=>{if($('#lang'))$('#lang').value=e.target.value;if(st.care.mic){stopCareMic();}};
function addCareEntry(who,text,sub){
  const log=$('#careLog');if(!log)return;log.querySelector('.empty')?.remove();
  const d=document.createElement('div');d.className='b '+who;d.dir='auto';
  d.textContent=text;
  const sm=document.createElement('small');sm.textContent=sub;d.append(sm);
  log.append(d);log.scrollTop=1e9;
}
function deliverCarePatient(sentence,label,kind){
  if(!sentence)return;
  st.care.lastText=sentence;
  const lt=$('#careLatest'),box=$('#careBanner');
  if(lt){lt.textContent=sentence;lt.classList.remove('empty');lt.lang=careLang();lt.dir=careLang()==='ur'?'rtl':'ltr'}
  if(box)box.classList.add('active');
  if($('#careSpeakLast'))$('#careSpeakLast').hidden=false;
  if($('#careBigBtn'))$('#careBigBtn').hidden=false;
  const sub=kind==='tap'?'Patient · Tap':`Patient · ${kind==='face'?'Facial gesture':'Hand gesture'} (${label})`;
  addCareEntry('them',sentence,sub);
  navigator.vibrate?.([80]);
  if($('#careSpeak')?.checked)speak(sentence,careLang());
}
function onCareGesture(label,kind='hand'){
  const L=careLang(),sentence=expandCarePhrase(label,L);
  if($('#careAutoSend')?.checked!==false){deliverCarePatient(sentence,label,kind);return}
  st.care.lastText=sentence;
  const lt=$('#careLatest');
  if(lt){lt.textContent=sentence;lt.classList.remove('empty');lt.lang=L}
  if($('#careSpeakLast'))$('#careSpeakLast').hidden=false;
  if($('#careBigBtn'))$('#careBigBtn').hidden=false;
}
function renderCareUI(){
  const fg=$('#careFaceGuide');
  if(fg&&!fg.children.length){
    fg.replaceChildren(...FACE_STARTERS.map(x=>{
      const d=document.createElement('div');d.className='care-cue-item';
      const b=document.createElement('b');b.textContent=x.label;
      const s=document.createElement('span');s.textContent=x.cue;
      d.append(b,s);return d;
    }));
  }
  const cq=$('#careQuick');
  if(cq&&!cq.children.length){
    cq.replaceChildren(...CARE_QUICK.map(name=>{
      const b=document.createElement('button');b.type='button';
      b.className='care-qbtn'+(CARE_URGENT.has(name)?' urgent':'');
      b.textContent=name;
      b.onclick=()=>deliverCarePatient(expandCarePhrase(name,careLang()),name,'tap');
      return b;
    }));
  }
}
renderCareUI();
if($('#careSpeakLast'))$('#careSpeakLast').onclick=()=>{if(st.care.lastText)speak(st.care.lastText,careLang())};
if($('#careBigBtn'))$('#careBigBtn').onclick=()=>{if(st.care.lastText)hooks.showBig?.(st.care.lastText,careLang())};
if($('#careClearLog'))$('#careClearLog').onclick=()=>{
  const log=$('#careLog');if(log)log.innerHTML='<p class="empty">Patient gestures and relative replies appear here.</p>';
  const lt=$('#careLatest');if(lt){lt.textContent='Waiting for hand or facial gesture…';lt.classList.add('empty')}
  $('#careBanner')?.classList.remove('active');st.care.lastText='';
  if($('#careSpeakLast'))$('#careSpeakLast').hidden=true;if($('#careBigBtn'))$('#careBigBtn').hidden=true;
};
if($('#careReplyForm'))$('#careReplyForm').onsubmit=e=>{
  e.preventDefault();const inp=$('#careReplyInput'),txt=inp?.value.trim();if(!txt)return;
  addCareEntry('me',txt,'Relative');inp.value='';
};
function stopCareMic(){
  if(st.care.mic){const c=st.care.mic;st.care.mic=null;c.stop()}
  const b=$('#careMic');if(b){b.classList.remove('on');b.setAttribute('aria-pressed','false');b.textContent='🎤 Speak'}
}
if($('#careMic'))$('#careMic').onclick=()=>{
  const b=$('#careMic');if(st.care.mic){stopCareMic();return}
  const ctl=startListening({
    lang:careLang(),
    onInterim:txt=>{if($('#careReplyInput'))$('#careReplyInput').value=txt},
    onFinal:txt=>{const clean=txt.trim();if(clean){addCareEntry('me',clean,'Relative · Voice');if($('#careReplyInput'))$('#careReplyInput').value=''}},
    onEnd:()=>{if(st.care.mic===ctl||!ctl.active)stopCareMic()},
    onError:()=>toast('Microphone unavailable; you can type instead.'),
  });
  st.care.mic=ctl.active?ctl:null;
  if(b){b.classList.toggle('on',!!st.care.mic);b.setAttribute('aria-pressed',String(!!st.care.mic));b.textContent=st.care.mic?'■ Stop':'🎤 Speak'}
};
$$('#carePresetRow [data-preset]').forEach(b=>{b.onclick=()=>{if($('#careTeachWord')){$('#careTeachWord').value=b.dataset.preset;$('#careTeachWord').focus()}}});
if($('#careTeachBtn'))$('#careTeachBtn').onclick=()=>startTeach($('#careTeachWord')?.value,$('#careTeachKind')?.value||'face');

// ---------- practice ----------
function nextTarget(){const ls=labels().filter(l=>l!==st.prac.target);st.prac.target=ls[Math.floor(Math.random()*ls.length)];$('#pTarget').textContent=st.prac.target;$('#pBar').style.width='0'}
function practiceHit(l){
  const P=st.prac;if(l!==P.target)return;
  P.streak++;P.score+=10+P.streak*2;P.best=Math.max(P.best,P.streak);toast('Nice! +'+(10+P.streak*2));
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
  catch(e){w.textContent='The coach is unavailable right now.'}
}
$('#ask').onclick=()=>ask();$('#msg').onkeydown=e=>{if(e.key==='Enter')ask()};
$$('.qb').forEach(b=>b.onclick=()=>{switchTab('coach');ask(b.textContent)});

// ---------- tabs / misc ----------
function switchTab(t,focus){
  st.tab=t;
  if(t!=='guide'){try{localStorage.setItem(GUIDE_SEEN,'1')}catch(e){}}
  $$('.tabs button').forEach(b=>{
    const active=b.dataset.tab===t;
    b.classList.toggle('on',active);b.setAttribute('aria-selected',String(active));
    b.tabIndex=active?0:-1;
    if(active&&focus)b.focus();
  });
  $$('.pane').forEach(p=>p.hidden=p.id!=='tab-'+t);
  if(t==='practice'&&!st.prac.target)nextTarget();
}
const soloTabs=()=>$$('.tabs button');
soloTabs().forEach(b=>{
  b.onclick=()=>switchTab(b.dataset.tab);
  b.onkeydown=e=>{
    const tabs=soloTabs(),i=tabs.indexOf(b);let n=-1;
    if(e.key==='ArrowRight')n=i+1;else if(e.key==='ArrowLeft')n=i-1;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;else return;
    e.preventDefault();switchTab(tabs[(n+tabs.length)%tabs.length].dataset.tab,true);
  };
});
if($('#guideCare'))$('#guideCare').onclick=()=>switchTab('care');
$('#guideCall').onclick=()=>switchTab('converse');
$('#guideDemo').onclick=()=>{switchTab('converse');startDemo()};
$('#assistantFab').onclick=()=>{switchTab('coach');$('#msg').focus()};
$('#bigText').onclick=()=>document.documentElement.classList.toggle('big');
$('#lang').onchange=()=>{if($('#careLang'))$('#careLang').value=$('#lang').value;if(st.listening){toggleListen();toggleListen()}};

// ---------- boot ----------
let seedReady=Promise.resolve();
async function fetchHealth(){
  for(let attempt=0;attempt<2;attempt++){
    try{
      const r=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(r.ok)return await r.json();
    }catch(e){}
    if(attempt===0)await new Promise(r=>setTimeout(r,600));
  }
  return null;
}
(async()=>{
  try{st.user=JSON.parse(localStorage.getItem(LS)||'[]')}catch(e){}
  try{if(localStorage.getItem(GUIDE_SEEN)==='1')switchTab('converse')}catch(e){}
  // The starter signs (about 300 KB) are not needed to show the app, so they load in parallel and never delay the first screen.
  seedReady=fetch('/seed.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
    .then(d=>{st.seed=d;st.tpl={};renderVocab()}).catch(()=>toast('Could not load starter signs'));
  renderWords();
  // The app does not wait for the server: a slow or stalled health check (weak signal, cold start) used to hold the splash
  // for seconds. `h` starts with safe defaults and is filled in place when the answer arrives; room-ui reads it when needed.
  const h={rooms:true};
  fetchHealth().then(res=>{
    const c=$('#llmChip');
    if(!res){c.textContent='AI: offline mode';return}
    Object.assign(h,res);
    c.textContent=h.llm?'Groq AI · live':'AI: offline mode (rules)';c.classList.toggle('live',!!h.llm);
    if(h.rooms===false){const r=$('#roomsBtn');if(r)r.hidden=true}
  });
  // Two-person rooms. Hidden automatically when explicitly disabled: single-device mode keeps working.
  try{await initRooms({$,$$,st,api,speak,startListening,labels,template,toast,hooks,tidy,switchTab,stopDemo,drawHand,fitPts,video:v,
    setTrackMode,startTeach,removeCustomGesture,getCustomList,expandCarePhrase,isFaceSample,
    setLang:l=>{$('#lang').value=l;if($('#careLang'))$('#careLang').value=l},getLang:lang},h)}catch(e){console.error('rooms UI failed to start',e);document.body.dataset.mode='solo'}
  window.__dvBooted?.();
})();
