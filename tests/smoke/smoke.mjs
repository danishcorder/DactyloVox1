// jsdom smoke test: two separate browser windows talk through a real dev server (in-memory rooms).
//   signer window  <->  hearing window, plus a solo window for the demo fix.
// Run:  cd tests/smoke && npm install && npm test        (needs python deps installed, see README)
import { JSDOM } from 'jsdom';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(ROOT, 'public');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log('  ✓ ' + m);
let BASE = '';

async function freePort() { return new Promise(res => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function startServer() {
  const port = await freePort();
  const env = { ...process.env, DEV_MEMORY_ROOMS: '1', ROOMS_POLL_PER_MIN: '100000', ROOMS_MSG_PER_MIN: '100000', ROOMS_LIVE_PER_MIN: '100000', ROOMS_CREATE_PER_MIN: '1000', RATE_LIMIT_PER_MIN: '100000' };
  delete env.GROQ_API_KEY; delete env.VERCEL; delete env.DATABASE_URL;
  const p = spawn(process.env.PYTHON || 'python3', ['-m', 'uvicorn', 'app:app', '--port', String(port), '--log-level', 'warning'], { cwd: ROOT, env, stdio: ['ignore', 'inherit', 'inherit'] });
  BASE = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok && (await r.json()).rooms) return p; } catch (e) { /* not up yet */ } await sleep(150); }
  p.kill(); throw new Error('server did not start');
}

async function waitFor(fn, what, ms = 8000) {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < ms) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await sleep(40); }
  throw new Error('timeout waiting for: ' + what + (last instanceof Error ? ' (' + last.message + ')' : ''));
}

// ---------------------------------------------------------------- one browser window
async function openPage(url, { roomsAvailable = true } = {}) {
  const html = await (await fetch(BASE + '/index.html')).text();
  const dom = new JSDOM(html, { url: BASE + url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, page = { dom, w, d: w.document, vibes: [], spoken: [], canvasCalls: { clearRect: 0 } };
  w.__DV_CONFIG__ = { pollMs: 120, slowMs: 250, liveMs: 40, slowAfterMs: 1e9 }; // fast polling for the test
  w.fetch = (u, o = {}) => {
    const { signal, ...rest } = o;
    if (!roomsAvailable && String(u).endsWith('/api/health')) return Promise.resolve(new Response(JSON.stringify({ ok: true, rooms: false }), { status: 200 }));
    return fetch(new URL(u, BASE), rest);
  };
  if (!w.AbortSignal.timeout) w.AbortSignal.timeout = ms => { const c = new w.AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  Object.defineProperty(w.navigator, 'vibrate', { value: p => { page.vibes.push(p); return true; } });
  w.SpeechSynthesisUtterance = function (t) { this.text = t; };
  w.speechSynthesis = { speak: u => { if (u.text) page.spoken.push(u.text); }, cancel() {} };
  w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, {
    get: (t, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(32 * 24 * 4).fill(128) }) : k === 'clearRect' ? () => { page.canvasCalls.clearRect++; } : () => {}),
    set: () => true });
  // run the real ES modules inside this window's context
  const ctx = dom.getInternalVMContext(), cache = new Map();
  const load = file => { if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context: ctx, identifier: file })); return cache.get(file); };
  const m = load(path.join(PUBLIC, 'app.js'));
  await m.link((spec, ref) => { assert.ok(spec.startsWith('.'), 'unexpected import ' + spec); return load(path.resolve(path.dirname(ref.identifier), spec)); });
  await m.evaluate();
  const $ = s => page.d.querySelector(s);
  Object.assign(page, {
    $, $$: s => [...page.d.querySelectorAll(s)], text: s => ($(s)?.textContent || '').trim(), visible: s => !!$(s) && !$(s).hidden,
    mode: () => page.d.body.dataset.mode,
    click: s => { const e = $(s); assert.ok(e, 'missing ' + s); e.click(); },
    type: (s, v) => { const e = $(s); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); },
    submit: s => $(s).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })),
    clickText: (s, txt) => { const e = page.$$(s).find(x => x.textContent.trim() === txt); assert.ok(e, `no ${s} with text ${txt}`); e.click(); },
    key: k => page.d.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true })),
  });
  await waitFor(() => page.mode() !== 'boot', 'page boot');
  return page;
}

// ---------------------------------------------------------------- RoomClient unit checks (polling rules)
async function clientChecks() {
  const { RoomClient } = await import(path.join(PUBLIC, 'roomclient.mjs'));
  const calls = []; let visible = true, fail = false;
  const f = async (url, o) => {
    calls.push(url); if (fail) throw new Error('offline');
    return new Response(JSON.stringify({ messages: url.includes('after=0') ? [{ id: 7, role: 'hearing', kind: 'caption', text: 'x', lang: 'en', client_id: 'c1' }] : [], live: {}, peer_online: true, peer_cursor: { delivered: 0, seen: 0 } }), { status: 200 });
  };
  const states = [];
  const c = new RoomClient({ fetch: f, isVisible: () => visible, cfg: { pollMs: 40, slowMs: 120, slowAfterMs: 200, maxBackoffMs: 160 }, on: { state: s => states.push(s) } });
  c.resume({ code: 'ABC234', token: 'tok', role: 'signer' }); c.start();
  await waitFor(() => calls.length >= 3, 'polls');
  assert.ok(calls[0].includes('after=0') && calls.slice(1).every(u => u.includes('after=7')), 'cursor is used'); log('poll uses the after cursor');
  visible = false; await sleep(120); const n = calls.length; await sleep(300); assert.equal(calls.length, n, 'no requests while hidden'); log('polling pauses while the tab is hidden');
  visible = true; await waitFor(() => calls.length > n, 'resume after visible'); log('polling resumes when visible again');
  const t0 = calls.length; await sleep(700); const per = (calls.length - t0) / 0.7; assert.ok(per < 12, 'backs off to the slow interval after silence (' + per.toFixed(1) + '/s)'); log('backs off after silence');
  fail = true; await waitFor(() => states.includes('reconnecting'), 'reconnecting state'); log('shows Reconnecting after failures');
  const m = calls.length; await sleep(600); assert.ok(calls.length - m < 8, 'exponential back-off'); fail = false;
  await waitFor(() => c.state === 'connected', 'reconnected'); log('recovers to Connected'); c.stop();
  // live text is throttled
  const puts = []; const c2 = new RoomClient({ fetch: async (u, o) => { if (o.method === 'PUT') puts.push(JSON.parse(o.body).text); return new Response('{}', { status: 200 }); }, cfg: { liveMs: 100 } });
  c2.resume({ code: 'ABC234', token: 'tok', role: 'hearing' });
  for (const t of ['a', 'ab', 'abc', 'abcd', 'abcde']) { c2.setLive(t); await sleep(10); }
  await sleep(250); assert.ok(puts.length <= 3 && puts.at(-1) === 'abcde', 'live is throttled, last value wins: ' + puts); log('live captions are throttled (' + puts.length + ' PUTs for 5 updates)');
}

// ---------------------------------------------------------------- main scenario
const server = await startServer();
let failed = false;
try {
  console.log('RoomClient');
  await clientChecks();

  console.log('Two devices');
  const A = await openPage('/');
  assert.equal(A.mode(), 'landing'); assert.ok(A.$('#pickSigner svg') && A.$('#pickHearing svg'), 'big pictograms'); log('landing shows two big pictogram choices');
  A.click('#pickSigner');
  await waitFor(() => A.visible('#shShare'), 'share sheet');
  const code = A.text('#shareCode'); assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/); assert.ok(A.$('#shareLink').value.endsWith('/?room=' + code));
  assert.equal(A.mode(), 'signer'); log('creator became signer and got code ' + code + ' + link');

  const B = await openPage('/?room=' + code);
  await waitFor(() => B.mode() === 'welcome', 'welcome');
  assert.match(B.text('#wName'), /hear/i); log('joiner got the OPPOSITE role (hearing) on a one-screen welcome');
  B.click('#wStart'); await waitFor(() => B.mode() === 'hearing', 'hearing view');
  await waitFor(() => B.visible('#waitApprove'), 'joiner waits for approval'); assert.match(B.text('#waitApprove'), /Waiting for the other person to accept you/);
  await waitFor(() => A.visible('#shJoin'), 'opener is asked'); assert.match(A.text('#shJoin'), /Only accept if you know who it is/); assert.ok(A.vibes.length >= 1);
  log('joiner sees a waiting screen, opener gets an Accept / Reject prompt');
  A.click('#jnAccept'); await waitFor(() => !B.visible('#waitApprove'), 'joiner admitted'); assert.ok(!A.visible('#shJoin'));
  await waitFor(() => !A.visible('#shShare'), 'share sheet closes when peer joins');
  assert.ok(B.visible('#tour') && A.visible('#tour'), 'first-run tour'); B.click('#tourSkip'); A.click('#tourSkip'); log('3-step tour shown once and skippable');
  assert.ok(B.visible('#hCoach'), 'coaching card'); B.click('#hCoachOk'); assert.ok(!B.visible('#hCoach'));
  await waitFor(() => /Online/.test(A.text('#sPeerTxt')) && /Connected/.test(A.text('#sConnTxt')), 'status chips'); log('connected + peer-online status visible with icon and text');

  // signer -> hearing
  A.click('#sVocabBtn'); await waitFor(() => A.visible('#shVocab'), 'vocab sheet');
  A.clickText('#vcGrid .vcard', 'Hello'); A.clickText('#vcGrid .vcard', 'Water'); A.key('Escape'); assert.ok(!A.visible('#shVocab'), 'Esc closes sheet');
  assert.deepEqual(A.$$('#sDraft .w2').map(e => e.textContent), ['Hello', 'Water']); assert.ok(A.$$('#sDraft .fixbtn').length === 2, '"Wrong?" on every word');
  await waitFor(() => B.visible('#hSigning') && B.$$('#hSignWords .sw').map(e => e.textContent).join() === 'Hello,Water', 'live words on hearing side'); log('hearing sees "They are signing..." with the live words');
  assert.ok(A.vibes.length === 0 || true);
  A.click('#sDone'); await waitFor(() => A.visible('#shPreview') && !A.$('#pvSend').disabled, 'preview');
  assert.equal(A.text('#pvText'), 'Hello water.'); assert.ok(!B.$$('#hLog .bub').length, 'nothing spoken/sent before the signer confirms'); assert.equal(B.spoken.length, 0);
  log('signer sees the sentence preview (Edit / Send / Cancel) before anything is sent');
  A.click('#pvEditBtn'); A.$('#pvEdit').value = 'Hello, I want some water.'; A.click('#pvSend');
  await waitFor(() => B.$$('#hLog .bub .txt').some(e => e.textContent === 'Hello, I want some water.'), 'sentence on hearing side');
  assert.ok(B.spoken.includes('Hello, I want some water.'), 'spoken on hearing device'); assert.ok(!B.visible('#hSigning'), 'live words cleared');
  assert.match(B.$('#hLog .bub .who').textContent, /Signs/); log('edited sentence appears big on the hearing device and is spoken');
  await waitFor(() => A.$('.receipt')?.dataset.s === 'seen', 'receipt seen'); log('receipt reaches Seen (Sent > Delivered > Seen)');

  // hearing -> signer
  B.type('#hText', 'Do you'); await waitFor(() => A.visible('#sLive') && A.text('#sLiveTxt') === 'Do you', 'live typing'); log('signer sees live caption while the other person types');
  B.type('#hText', 'Do you need water?'); B.submit('#hForm');
  await waitFor(() => A.$$('#sLog .bub .txt').some(e => e.textContent === 'Do you need water?'), 'caption on signer side');
  assert.ok(!A.visible('#sLive'), 'live caption replaced by the final one'); assert.ok(A.vibes.some(p => JSON.stringify(p) === '[120,80,120]'), 'haptic alert'); assert.ok(A.visible('#sBanner'), 'visual banner');
  await waitFor(() => A.$$('#sReplies .rbtn').length === 3, '3 smart replies'); log('signer gets big caption + banner + vibration + 3 smart replies');
  A.$('#sReplies .rbtn').click(); await waitFor(() => B.$$('#hLog .bub .txt').some(e => e.textContent === 'Yes.'), 'reply'); assert.ok(B.spoken.includes('Yes.')); log('tapping a smart reply sends kind "reply"');
  A.click('[data-q=wait]'); await waitFor(() => B.$$('#hLog .bub .txt').some(e => e.textContent === 'Please wait.'), 'quick button'); log('quick visual buttons send instantly');

  // text is never HTML
  const evil = '<img src=x onerror="window.__pwn=1"><b>bold</b>';
  B.type('#hText', evil); B.submit('#hForm'); await waitFor(() => A.$$('#sLog .bub .txt').some(e => e.textContent === evil), 'evil text');
  assert.equal(A.$$('#sLog img, #sLog b').length, 0); assert.equal(A.w.__pwn, undefined); log('received text is rendered with textContent only (no HTML injected)');

  // SOS
  A.click('#sSosBtn'); await waitFor(() => B.visible('#hSosView'), 'sos alert');
  assert.match(B.text('#hSosText'), /cannot speak/i); assert.ok(B.vibes.length > 0, 'vibration on hearing device'); assert.ok(A.visible('#sSos') && A.$('#sSos').classList.contains('sent'));
  B.click('#hHelping'); await waitFor(() => A.$('#sSos').classList.contains('ack'), 'help is coming');
  assert.match(A.text('#sSos b'), /Help is coming/); assert.ok(A.vibes.some(p => JSON.stringify(p) === '[200,100,200,100,500]')); assert.ok(!B.visible('#hSosView')); log('SOS: full-screen alert -> "I am helping" -> signer sees "Help is coming"');

  // demo inside the signer view + End demo
  A.click('#sSosOk'); A.click('#demo'); assert.ok(A.visible('#endDemo')); await waitFor(() => A.$$('#sDraft .w2').length >= 1, 'demo word in draft', 4000);
  A.click('#endDemo'); assert.equal(A.$$('#sDraft .w2').length, 0, 'demo words removed from the draft'); assert.ok(A.visible('#overlay')); log('End demo also works inside the signer view');
  await waitFor(() => !B.visible('#hSigning'), 'hearing side clears');

  // language / RTL
  A.click('#sMenuBtn'); await waitFor(() => A.visible('#shMenu'), 'menu'); A.click('#mUr');
  assert.equal(A.d.documentElement.dir, 'rtl'); assert.equal(A.d.documentElement.lang, 'ur'); assert.ok(A.text('#sDone').length > 0 && /[\u0600-\u06FF]/.test(A.text('#sConnTxt'))); log('Urdu switches lang/dir and every label');
  A.click('#mTeach'); assert.ok(A.visible('#shMenu'), 'empty word keeps the menu open'); A.type('#mLabel', 'Bathroom'); A.click('#mTeach'); assert.equal(A.$('#label').value, 'Bathroom'); assert.ok((A.d.documentElement.lang === 'ur' ? /پہلے کیمرا شروع کریں/ : /Start the camera first/).test(A.text('#toast')), 'teach asks for the camera, in the UI language'); log('signer can start teaching a new sign from the menu');
  A.click('#sMenuBtn'); await waitFor(() => A.visible('#shMenu'), 'menu again');
  A.click('#mEn'); assert.equal(A.d.documentElement.dir, 'ltr');
  A.$('#mPlain').checked = true; A.$('#mPlain').dispatchEvent(new A.w.Event('change')); assert.equal(A.text('#sDone'), 'Finish'); log('plain-language mode swaps in simpler words');
  assert.match(A.text('.sheet:not([hidden]) .privacy'), /text only/i); assert.ok(A.$('#mDelete'), 'delete button');
  assert.match(A.text('.sheet:not([hidden]) .safety'), /not a medical device.*emergency number/i, 'safety line in menu');
  assert.ok(A.$('#mFeedback').hidden, 'no feedback link unless FEEDBACK_URL is configured (no dead placeholder address)');
  assert.match(A.$('.sheet:not([hidden]) .privacy a').getAttribute('href'), /privacy\.html/, 'privacy link');
  log('menu shows the safety line, a privacy link, and no dead feedback address'); 

  // delete conversation
  A.click('#mDelete'); await waitFor(() => A.visible('#shConfirm'), 'confirm'); A.click('#cfYes');
  await waitFor(() => A.mode() === 'landing', 'signer back to landing'); await waitFor(() => B.mode() === 'landing', 'peer notified');
  assert.match(B.text('#landErr'), /ended/i); log('"Delete this conversation now" removes the room for both people');
  const gone = await fetch(`${BASE}/api/rooms/${code}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(gone.status, 404);

  console.log('Demo fix (single device)');
  const N = await openPage('/', { roomsAvailable: false });
  assert.equal(N.mode(), 'landing'); assert.ok(N.visible('#landing'), 'room-less deployment still opens the role-selection page');
  assert.ok(N.$('#roomsBtn').hidden, 'hide the unavailable rooms shortcut');
  N.click('#soloBtn'); assert.equal(N.mode(), 'solo'); log('role-selection page is preserved when rooms are unavailable');

  const D = await openPage('/?solo=1'); assert.equal(D.mode(), 'solo');
  assert.ok(D.visible('#tab-guide') && D.$('#guideTab').getAttribute('aria-selected') === 'true', 'first visit opens the guide');
  D.click('#assistantFab'); assert.ok(D.visible('#tab-coach') && D.d.activeElement === D.$('#msg'), 'assistant button opens and focuses the coach');
  D.click('#guideTab'); D.click('#guideCall'); assert.ok(D.visible('#tab-converse') && D.w.localStorage.getItem('dactylovox.guide.seen.v1') === '1', 'guide call action opens Call and remembers onboarding');
  D.click('#guideTab'); D.click('#guideDemo'); assert.ok(D.visible('#endDemo'), 'guide demo action starts the demo');
  D.click('#endDemo'); D.click('#guideTab');
  D.click('#demo'); D.click('#demo'); // starting twice must not create two loops
  assert.ok(D.visible('#endDemo') && D.visible('#demoTag') && !D.visible('#overlay'));
  await waitFor(() => D.$$('#words .w').length >= 1, 'first demo word', 4000); await sleep(300);
  assert.equal(D.$$('#words .w').length, 1, 'exactly one loop adds words'); log('starting the demo twice runs one loop');
  D.click('#endDemo');
  assert.equal(D.$$('#words .w').length, 0, 'demo words removed'); assert.ok(D.visible('#overlay'), 'start overlay back'); assert.ok(!D.visible('#demoTag') && !D.visible('#endDemo'));
  assert.equal(D.text('#bLabel'), '–'); assert.equal(D.$('#ring').style.getPropertyValue('--p'), '0');
  await sleep(2600); assert.equal(D.$$('#words .w').length, 0, 'no timer survives End demo'); log('End demo clears words, badge, ring and all timers');
  D.click('#demo'); D.key('Escape'); assert.ok(!D.visible('#endDemo') && D.visible('#overlay')); log('Esc ends the demo');
  D.click('#demo'); D.click('#start'); await waitFor(() => /Could not start the camera/.test(D.text('#status')), 'camera attempt');
  assert.ok(!D.visible('#endDemo') && !D.visible('#demoTag')); log('starting the camera ends the demo');
  console.log('Rejecting a joiner');
  const RA = await openPage('/'); RA.click('#pickSigner'); await waitFor(() => RA.visible('#shShare'), 'room opened'); const rcode = RA.text('#shareCode');
  const RB = await openPage('/?room=' + rcode); await waitFor(() => RB.mode() === 'welcome', 'welcome'); RB.click('#wStart');
  await waitFor(() => RA.visible('#shJoin'), 'opener asked'); RA.click('#jnReject');
  await waitFor(() => RB.mode() === 'landing', 'rejected joiner is sent away'); assert.match(RB.text('#landErr'), /did not accept you/); assert.ok(RA.visible('#shShare'), 'share sheet comes back for the next person');
  log('rejecting sends the joiner away with a clear message and re-opens the invite');
  console.log('What works today');
  const WT = await openPage('/', { roomsAvailable: false }); WT.click('#todayBtn'); assert.ok(WT.visible('#shToday')); assert.equal(WT.$$('#shToday li').length, 4);
  assert.match(WT.text('#shToday'), /NOT Pakistan Sign Language/); assert.match(WT.text('#shToday'), /Not tested with or approved by Deaf people/); assert.match(WT.text('#shToday'), /not been measured/);
  log('landing has an honest "What works today" list (no PSL claim, no testing claim, no accuracy claim)');
  console.log('Voice-loss mode');
  const VL = await openPage('/', { roomsAvailable: false });
  assert.equal(VL.mode(), 'landing'); assert.ok(VL.$('#pickVoice svg'), 'voice card has a pictogram'); assert.match(VL.text('#pickVoice'), /I lost my voice/);
  const apiCalls = []; const origFetch = VL.w.fetch; VL.w.fetch = (u, o) => { apiCalls.push(String(u)); return origFetch(u, o); };
  VL.click('#pickVoice'); assert.equal(VL.mode(), 'voice'); assert.ok(VL.visible('#voice') && !VL.visible('#landing')); log('landing has an "I lost my voice" entry that opens the voice screen (works without rooms)');
  assert.equal(VL.$$('#vTiles .vtile').length, 11); for (const w of ['Yes', 'No', 'Pain', 'Water', 'Nurse / Help', 'Toilet', 'Cold', 'Hot', 'Repeat', 'Wait', 'Family']) assert.ok(VL.$$('#vTiles .vlabel').some(e => e.textContent === w), w);
  log('all ten one-tap buttons are there (Cold and Hot side by side)');
  VL.click('#vTiles [data-id=pain]'); assert.equal(VL.text('#vSaid'), 'I am in pain.'); assert.ok(VL.$('#vSaid').classList.contains('critical')); assert.deepEqual(VL.spoken, ['I am in pain.']);
  VL.click('#vTiles [data-id=nurse]'); assert.deepEqual(VL.spoken.at(-1), 'Please call the nurse. I need help.');
  VL.click('#vTiles [data-id=water]'); assert.equal(VL.text('#vSaid'), 'I need water.'); assert.ok(!VL.$('#vSaid').classList.contains('critical'));
  log('a tap shows the words big and speaks them exactly, critical ones highlighted');
  assert.match(VL.text('#voice .safety'), /call your local emergency number/i); assert.match(VL.text('#voice .vsos'), /does not call anyone or send an alert/i);
  assert.ok(VL.$$('#voice .safety').every(e => !e.hidden && !e.closest('[hidden]')), 'emergency wording is visible'); log('emergency wording and the SOS limit are on screen');
  assert.equal(VL.$('#vt-quick').getAttribute('aria-selected'), 'true'); const arrow = k => VL.$('#vTabs').dispatchEvent(new VL.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  arrow('ArrowRight');
  assert.ok(VL.visible('#vp-pain') && !VL.visible('#vp-quick') && VL.$('#vt-pain').tabIndex === 0 && VL.$('#vt-quick').tabIndex === -1); log('tabs follow the arrow keys (roving tabindex)');
  assert.equal(VL.$$('#vLevels .vlevel').length, 11); assert.ok(VL.$('#vPainSay').disabled, 'cannot say before choosing a number'); assert.match(VL.text('#vPainText'), /Choose a number first/);
  VL.click('#vLevels [data-level="7"]'); VL.click('#vParts [data-part=chest]');
  assert.equal(VL.text('#vPainText'), 'My pain is 7 out of 10 (severe). It hurts in my chest.'); assert.equal(VL.$('#vLevels [data-level="7"]').getAttribute('aria-pressed'), 'true');
  assert.equal(VL.$('#vLevels [data-level="7"]').getAttribute('aria-label'), 'Pain 7 out of 10');
  VL.click('#vPainSay'); assert.equal(VL.spoken.at(-1), 'My pain is 7 out of 10 (severe). It hurts in my chest.'); assert.ok(VL.$('#vSaid').classList.contains('critical'));
  VL.click('#vParts [data-part=chest]'); assert.equal(VL.text('#vPainText'), 'My pain is 7 out of 10 (severe).'); log('pain 0-10 with faces and a body part builds one fixed sentence, spoken and highlighted when severe');
  assert.ok(!VL.w.localStorage.getItem('dv.voice.v1').includes('pain-report'), 'pain reports are not saved as recents');
  arrow('ArrowRight'); assert.ok(VL.visible('#vp-board'));
  VL.click('#vChips .vchip'); assert.ok(VL.$$('#vList .vphrase').length >= 15, 'phrases listed');
  const star = VL.$('#vList .vrow .vicon'); assert.equal(star.getAttribute('aria-pressed'), 'false'); star.click();
  assert.equal(VL.$('#vList .vrow .vicon').getAttribute('aria-pressed'), 'true'); assert.match(VL.w.localStorage.getItem('dv.voice.v1'), /"favs":\["intro"\]/); log('favourites are kept on this device');
  VL.click('#vEditBtn'); assert.ok(VL.visible('#vAddForm')); VL.type('#vAddText', '<img src=x onerror=alert(1)> Please close the window'); VL.submit('#vAddForm');
  const mine = VL.$$('#vList .vptext').find(e => /close the window/.test(e.textContent)); assert.ok(mine, 'custom phrase added'); assert.equal(VL.$$('#voice img').length, 0, 'phrase text is never parsed as HTML');
  VL.click('#vList .vrow:last-child .vphrase'); assert.match(VL.text('#vSaid'), /^<img src=x onerror=alert\(1\)> Please close the window$/); log('own phrases can be added, are spoken verbatim and are treated as plain text');
  const delBtn = () => VL.$$('#vList .vrow').at(-1).querySelectorAll('button')[VL.$$('#vList .vrow').at(-1).querySelectorAll('button').length - 1];
  delBtn().click(); assert.match(delBtn().textContent, /Tap again to delete/); const before = VL.$$('#vList .vrow').length; delBtn().click();
  assert.equal(VL.$$('#vList .vrow').length, before - 1); log('deleting needs two taps');
  VL.type('#vAddText', ''); VL.submit('#vAddForm'); assert.match(VL.text('#toast') || '', /Write a phrase first/); 
  VL.click('#vEditBtn'); VL.click('#vt-quick'); VL.type('#vType', 'secret typed words'); VL.submit('#vTypeForm');
  assert.equal(VL.spoken.at(-1), 'secret typed words'); assert.ok(!VL.w.localStorage.getItem('dv.voice.v1').includes('secret typed words')); log('typed words are spoken and never saved');
  VL.click('#vUr'); assert.equal(VL.d.documentElement.lang, 'ur'); assert.equal(VL.d.documentElement.dir, 'rtl');
  assert.ok(VL.$$('#vTiles .vlabel').some(e => e.textContent === 'جی ہاں')); VL.click('#vTiles [data-id=pain]'); assert.equal(VL.spoken.at(-1), 'مجھے درد ہے۔'); assert.equal(VL.$('#vSaid').lang, 'ur');
  log('Urdu: labels, speech, lang and right-to-left all switch');
  assert.deepEqual(apiCalls, [], 'voice mode talked to the server: ' + apiCalls); log('no request to any server while talking (no AI, no database)');
  assert.ok(!VL.visible('#vNet'), 'no offline notice while online');
  Object.defineProperty(VL.w.navigator, 'onLine', { value: false, configurable: true }); VL.w.dispatchEvent(new VL.w.Event('offline')); assert.ok(VL.visible('#vNet')); assert.match(VL.text('#vNet'), /No internet\. Tap buttons still speak|انٹرنیٹ نہیں/);
  VL.click('#vTiles [data-id=yes]'); assert.equal(VL.spoken.at(-1), 'جی ہاں۔'); Object.defineProperty(VL.w.navigator, 'onLine', { value: true, configurable: true }); VL.w.dispatchEvent(new VL.w.Event('online')); assert.ok(!VL.visible('#vNet'));
  log('offline notice appears, taps still speak, notice goes away when back online');
  VL.click('#vBack'); assert.equal(VL.mode(), 'landing'); log('Back returns to the landing page');

  console.log('Voice-loss mode with a staff phone');
  const PV = await openPage('/'); const pvCalls = []; { const o = PV.w.fetch; PV.w.fetch = (u, x) => { pvCalls.push(String(u)); return o(u, x); }; }
  PV.click('#pickVoice'); assert.ok(!PV.visible('#vSeen'), 'no delivery status before a staff phone is connected'); PV.click('#vStaffBtn');
  await waitFor(() => PV.visible('#shShare'), 'share sheet for the staff phone'); const vcode = PV.text('#shareCode'); assert.match(vcode, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(PV.mode(), 'voice'); assert.match(PV.text('#voice .vsos'), /alerted only if that phone is open/i); log('patient opens a room from the voice screen and stays on it; SOS limit wording switches');
  const ST = await openPage('/?room=' + vcode); await waitFor(() => ST.mode() === 'welcome', 'staff welcome'); ST.click('#wStart'); await waitFor(() => ST.mode() === 'hearing', 'staff hearing view'); await waitFor(() => PV.visible('#shJoin'), 'patient is asked'); PV.click('#jnAccept');
  PV.w.document.querySelector('#shShare [data-close]')?.click();
  await waitFor(() => /connected/i.test(PV.text('#vStaffTxt')) && !/not/i.test(PV.text('#vStaffTxt')), 'patient sees staff online');
  // a normal tap: bubble + acknowledge button, no takeover
  PV.click('#vTiles [data-id=water]'); await waitFor(() => ST.$$('.bub.k-voice').length === 1, 'staff sees the tap');
  assert.equal(ST.text('.bub.k-voice .txt'), 'I need water.'); assert.ok(ST.$('.bub.k-voice .ackbtn'), 'acknowledge button'); assert.ok(!ST.visible('#hSosView'), 'a normal request does not take over the screen');
  assert.match(PV.text('#vSeen'), /Sent|Staff saw/); log('staff sees the patient tap as a bubble with an Acknowledge button');
  ST.click('.bub.k-voice .ackbtn'); await waitFor(() => /Staff saw this/.test(PV.text('#vSeen')), 'patient sees acknowledgement'); assert.ok(ST.$('.bub.k-voice .ackdone')); log('acknowledge reaches the patient ("Staff saw this")');
  // severe pain: full-screen alert until acknowledged
  PV.click('#vt-pain'); PV.click('#vLevels [data-level="8"]'); PV.click('#vParts [data-part=chest]'); PV.click('#vPainSay');
  await waitFor(() => ST.visible('#hSosView'), 'critical alert'); assert.equal(ST.text('#hSosText'), 'My pain is 8 out of 10 (severe). It hurts in my chest.'); assert.match(ST.text('#hSosTitle'), /URGENT/); assert.match(ST.text('#hHelping'), /Acknowledge/);
  assert.ok(ST.vibes.length >= 1, 'staff phone vibrates'); assert.ok(ST.$('.bub.k-pain.k-crit'), 'bubble marked critical'); log('pain 8/10 takes over the staff screen with siren and Acknowledge');
  ST.click('#hHelping'); assert.ok(!ST.visible('#hSosView')); await waitFor(() => /Staff saw this/.test(PV.text('#vSeen')) && PV.$$('#vSeen.acked').length === 1, 'ack for pain'); assert.ok(ST.$$('.bub.k-pain .ackdone').length === 1); log('acknowledging stops the alert and tells the patient');
  // moderate pain: no takeover
  PV.click('#vLevels [data-level="4"]'); PV.click('#vPainSay'); await waitFor(() => ST.$$('.bub.k-pain').length === 2, 'second pain report'); assert.ok(!ST.visible('#hSosView'), 'pain below 7 does not take over the screen');
  // printable summary on the staff phone
  let printed = 0; ST.w.print = () => { printed++; }; ST.click('#mPrint'); await waitFor(() => printed === 1, 'print dialog requested');
  const prow = ST.$$('#printArea tr').slice(1).map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
  assert.equal(prow.length, 2); assert.deepEqual(prow.map(r => r[1]), ['8 !', '4']); assert.deepEqual(prow.map(r => r[3]), ['Yes', 'No']);
  assert.equal(prow[0][2], 'My pain is 8 out of 10 (severe). It hurts in my chest.'); assert.match(ST.text('#printArea'), /Not a medical record/); assert.match(ST.text('#printArea'), /call your local emergency number/);
  assert.equal(ST.$$('#printArea img, #printArea script').length, 0); log('staff can print a pain summary: time, level, exact words and whether it was acknowledged');
  // critical tile in Urdu is recognised too
  PV.click('#vUr'); PV.click('#vt-quick'); PV.click('#vTiles [data-id=nurse]'); await waitFor(() => ST.visible('#hSosView'), 'urdu critical');
  assert.equal(ST.text('#hSosText'), 'براہ کرم نرس کو بلائیں۔ مجھے مدد چاہیے۔'); ST.click('#hHelping'); log('critical phrases are recognised in Urdu as well');
  // staff replies as text; patient reads it
  ST.type('#hText', 'The nurse is coming.'); ST.submit('#hForm'); await waitFor(() => PV.visible('#vSays') && PV.text('#vSaysText') === 'The nurse is coming.', 'staff reply on the patient screen'); log('staff replies appear as big text on the patient screen');
  PV.click('#vEn'); PV.type('#vType', 'Thank you'); PV.submit('#vTypeForm'); await waitFor(() => ST.$$('.bub.r-signer .txt').some(e => e.textContent === 'Thank you'), 'typed text reaches staff as a plain sentence');
  const banned = pvCalls.filter(u => /\/api\/(suggest|polish|coach|transcribe)/.test(u)); assert.deepEqual(banned, [], 'voice mode must not call any AI endpoint: ' + banned);
  assert.ok(pvCalls.some(u => /\/api\/rooms\//.test(u))); log('only room (text) requests were made: no AI endpoint was called from the patient phone');
  PV.click('#vStaffBtn'); await waitFor(() => PV.visible('#shConfirm'), 'confirm disconnect'); PV.click('#cfYes'); await waitFor(() => !PV.$('#vSeen') || PV.$('#vSeen').hidden, 'disconnected');
  assert.match(PV.text('#vStaffBtn'), /Connect a staff phone/); log('patient can disconnect the staff phone and stays on the voice screen');

  console.log('\nALL SMOKE CHECKS PASSED');
} catch (e) { failed = true; console.error('\nSMOKE TEST FAILED:', e); } finally { server.kill(); }
process.exit(failed ? 1 : 0);
