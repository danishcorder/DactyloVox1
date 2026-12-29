// Two-person, two-device UI: landing, join/welcome, signer (visual-first) and hearing (simple) interfaces.
// Rules of this file: received text is ONLY ever put on the page with textContent; icons come from icons.mjs
// (fixed markup). Every innerHTML in the project that is not an icon must carry a /*static*/ review mark.
import { RoomClient, loadSession, saveSession, clearSession } from './roomclient.mjs';
import { makeT, LANG_DIR } from './strings.mjs';
import { setIcon, paintIcons } from './icons.mjs';
import { handHint, lightHint, meanLuma } from './hints.mjs';
import { initVoice } from './voice-ui.js';
import { staffInfo, painRows } from './voice.mjs';

const LSK = { lang: 'dactylovox.ui.lang', plain: 'dactylovox.ui.plain', cap: 'dactylovox.cap', size: 'dactylovox.hsize', speak: 'dactylovox.speak', tour: 'dactylovox.tour.v1.', coach: 'dactylovox.coach.v1' };
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
const DISPLAY = new Set(['sentence', 'reply', 'caption', 'board', 'pain']); // kinds shown as chat bubbles
const QUICK = [['yes', 'check'], ['no', 'x'], ['wait', 'clock'], ['repeat', 'repeat'], ['slower', 'slow'], ['write', 'edit'], ['deaf', 'deaf']];
const TOUR = { signer: [['hand', 'camera'], ['check', 'send'], ['speech', 'eye']], hearing: [['mic', 'keyboard'], ['check', 'send'], ['hand', 'speech']] };
const HINTS = { nohand: ['hand', 'hint_nohand'], ok: ['check', 'hint_ok'], closer: ['near', 'hint_closer'], farther: ['far', 'hint_farther'], center: ['center', 'hint_center'], dark: ['moon', 'hint_dark'], bright: ['sun', 'hint_bright'], off: ['camera', 'camera_off'] };
const VIB = { msg: [120, 80, 120], peer: [80], lost: [400], back: [80], ack: [200, 100, 200, 100, 500], sos: [300, 150, 300] };

export async function initRooms(B, health = {}) {
  const { $, $$, st, api, speak, startListening, labels, template, toast, hooks, tidy, stopDemo, drawHand, fitPts, video, switchTab } = B;
  const S = {
    lang: ls.get(LSK.lang) || (/^ur/i.test(navigator.language || '') ? 'ur' : 'en'), plain: ls.get(LSK.plain) === '1',
    speakOn: ls.get(LSK.speak) !== '0', mode: 'solo', role: null, client: null, entries: new Map(), sheet: null,
    peerOnline: false, peerEver: false, cursor: { delivered: 0, seen: 0 }, live: {}, ignoreLive: {}, conn: 'connected',
    draft: [], wid: 0, lastHeard: '', sos: null, pend: '', mic: null, lastFlash: 0, seenAt: 0, lastWordAt: 0, hand: 'nohand', luma: NaN, hintKey: '',
    tourStep: 0, tourRole: 'signer', afterShare: null,
  };
  let voice = null; // voice-loss mode (see voice-ui.js); created after show() exists
  const t = makeT(() => S.lang, () => S.plain);
  const RM = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const vib = p => { try { navigator.vibrate?.(p); } catch (e) { /* unsupported */ } };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ico = name => { const s = mk('span', 'ico'); setIcon(s, name); return s; };
  const peerRole = () => (S.role === 'signer' ? 'hearing' : 'signer');
  const logEl = () => $(S.role === 'signer' ? '#sLog' : '#hLog');
  const P = id => (S.role === 'signer' ? '#s' : '#h') + id; // role-prefixed selector

  // ------------------------------------------------------------------ language / document
  function setDoc(lang) { document.documentElement.lang = lang; document.documentElement.dir = LANG_DIR[lang] || 'ltr'; }
  function applyI18n() {
    $$('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
    $$('[data-i18n-aria]').forEach(e => e.setAttribute('aria-label', t(e.dataset.i18nAria)));
    $$('[data-i18n-title]').forEach(e => e.setAttribute('title', t(e.dataset.i18nTitle)));
    $$('[data-i18n-ph]').forEach(e => e.setAttribute('placeholder', t(e.dataset.i18nPh)));
    $$('.seg button[data-l]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === S.lang)));
    if ($('#mPlain')) $('#mPlain').checked = S.plain;
    renderQuick(); renderDraft(); renderStatus(); renderReceipt(); renderEmpty(); renderSos(); updateHint(true); micUI(); renderResume(); voice?.render();
    if (S.sheet && S.sheet.id === 'tour') renderTour();
  }
  function setLang(l) {
    S.lang = l; ls.set(LSK.lang, l); B.setLang?.(l);
    setDoc(l);
    applyI18n();
    if (S.mic) { micStop(); micStart(); } // speech recognition language changed
  }

  // ------------------------------------------------------------------ screens
  const stageHome = { parent: null, next: null };
  function moveStage(toSigner) {
    const stage = $('#stage'), status = $('#status');
    if (!stage) return;
    if (toSigner) {
      if (!stageHome.parent) { stageHome.parent = stage.parentElement; }
      $('#sStageSlot').append(stage, status);
    } else if (stageHome.parent && stage.parentElement !== stageHome.parent) {
      stageHome.parent.prepend(status); stageHome.parent.prepend(stage);
    }
  }
  function show(mode) {
    S.mode = mode; document.body.dataset.mode = mode;
    ['landing', 'welcome', 'signer', 'hearing', 'voice'].forEach(id => { $('#' + id).hidden = id !== mode; });
    moveStage(mode === 'signer');
    setDoc(S.lang);
    if (mode === 'signer') {
      hooks.word = onSignWord; hooks.unword = unSignWord; hooks.frame = onFrame; hooks.badge = onBadge;
    } else { hooks.word = hooks.unword = hooks.frame = hooks.badge = null; }
    hooks.sheetOpen = () => !!S.sheet;
    if (mode === 'solo') switchTab(st.tab);
    else if (mode === 'signer' || mode === 'hearing') st.tab = 'converse';
    applyI18n();
  }

  // ------------------------------------------------------------------ sheets (dialogs)
  // modal behaviour: while a dialog is open the screens behind it are inert, and Tab cannot leave the dialog
  const SCREENS = ['solo', 'landing', 'voice', 'welcome', 'signer', 'hearing'];
  const shown = el => !!el && !el.hidden && el.getClientRects().length > 0;
  function syncInert() { const on = !!S.sheet || !$('#waitApprove').hidden; SCREENS.forEach(id => $('#' + id)?.toggleAttribute('inert', on)); }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const m = [$('#waitApprove'), $('#hSosView'), S.sheet].find(shown); if (!m) return;
    const f = [...m.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(x => x.getClientRects().length);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], inside = m.contains(document.activeElement);
    if (!inside) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function openSheet(id) {
    closeSheet(); const el = $('#' + id); if (!el) return;
    S.sheet = el; S.prevFocus = document.activeElement; el.hidden = false; syncInert();
    (el.querySelector('button:not([disabled]),textarea,input') || el).focus?.();
    if (id === 'shVocab' || id === 'shFix') animate();
  }
  function closeSheet() {
    if (!S.sheet) return;
    const el = S.sheet; el.hidden = true; S.sheet = null; syncInert();
    if (el.id === 'shConfirm') { const r = S.confirmResolve; S.confirmResolve = null; r?.(false); }
    // give focus back to the opener; if the screen changed meanwhile (e.g. a room was just opened) use the first control of the current screen
    if (shown(S.prevFocus)) S.prevFocus.focus(); else SCREENS.map(id => $('#' + id)).find(shown)?.querySelector('button:not([disabled]),input:not([disabled])')?.focus();
  }
  function confirmDlg(text, yes) {
    return new Promise(res => { $('#cfText').textContent = text; $('#cfYes').textContent = yes; S.confirmResolve = res; openSheet('shConfirm'); });
  }
  $('#cfYes').onclick = () => { const r = S.confirmResolve; S.confirmResolve = null; closeSheet(); r?.(true); };
  $('#cfNo').onclick = () => closeSheet();
  $$('#sheets [data-close]').forEach(b => { b.onclick = () => closeSheet(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !S.sheet) return;
    e.preventDefault(); if (S.sheet.id === 'tour') endTour(); else closeSheet();
  });

  // ------------------------------------------------------------------ alerts: visual + haptic, never sound-only
  function flash() {
    if (RM()) return; // reduced motion: the steady banner is the alert
    const n = Date.now(); if (n - S.lastFlash < 1000) return; S.lastFlash = n; // at most 2 flashes per second, and only 2 per alert
    const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); setTimeout(() => f.classList.remove('go'), 1100);
  }
  function banner(kind, text, icon, persist) {
    const b = $('#sBanner'); b.className = 'banner k-' + kind; setIcon(b.querySelector('.ico'), icon); b.querySelector('b').textContent = text; b.hidden = false;
    clearTimeout(S.bt); if (!persist) S.bt = setTimeout(() => { b.hidden = true; }, 6000);
  }
  function signerAlert(kind, text, icon, persist) {
    banner(kind, text, icon, persist); flash(); vib(VIB[kind] || VIB.msg);
  }
  function hearingCue() { // gentle, visual only
    const h = $('#hearing .rbar'); h.classList.remove('pulse'); void h.offsetWidth; h.classList.add('pulse');
  }

  // ------------------------------------------------------------------ status line
  function peerState() {
    if (!S.peerOnline) return S.peerEver ? 'away' : 'offline';
    if (S.role === 'signer' && S.live.hearing && S.live.hearing !== S.ignoreLive.hearing) return 'talking';
    if (S.role === 'hearing' && ((S.live.signer && S.live.signer !== S.ignoreLive.signer) || Date.now() - S.lastWordAt < 4000)) return 'signing';
    if (S.seenAt && Date.now() - S.seenAt < 6000) return 'reading';
    return 'online';
  }
  function renderStatus() {
    voice?.status({ connected: !!(S.client && S.role === 'signer' && S.mode === 'voice'), peerOnline: S.peerOnline });
    if (!S.role) return;
    const c = S.conn === 'reconnecting', cs = $(P('Conn'));
    cs.className = 'stat ' + (c ? 'bad' : 'good'); setIcon(cs.querySelector('.ico'), c ? 'wifioff' : 'wifi'); $(P('ConnTxt')).textContent = t(c ? 'conn_retry' : 'conn_ok');
    const ps = peerState(), pe = $(P('Peer'));
    pe.className = 'stat p-' + ps; $(P('PeerTxt')).textContent = t('peer_' + ps);
  }
  setInterval(() => { if (S.role) renderStatus(); }, 1000);

  // ------------------------------------------------------------------ conversation log
  S.rc = mk('div', 'receipt');
  function renderEmpty() {
    if (!S.role) return;
    const log = logEl(); let e = log.querySelector('.emptylog');
    if (S.entries.size) { e?.remove(); return; }
    if (!e) { e = mk('p', 'emptylog'); log.append(e); }
    e.textContent = t('log_empty_' + S.role);
  }
  function bubble(m, mine) {
    const vk = m.kind === 'board' || m.kind === 'pain', info = vk ? staffInfo(m.kind, m.text) : null;
    const d = mk('div', 'bub ' + (mine ? 'mine' : 'theirs') + ' r-' + m.role + (vk ? ' k-voice' : '') + (m.kind === 'pain' ? ' k-pain' : '') + (info?.critical ? ' k-crit' : '')); d.dataset.cid = m.client_id;
    const who = mk('div', 'who'); who.append(ico(vk ? 'pain' : m.role === 'signer' ? 'hand' : 'speech'), mk('span', null, vk ? t('voice_who') : t('who_' + m.role) + (mine ? ' ' + t('you') : '')));
    const p = mk('p', 'txt', m.text); p.dir = 'auto'; p.lang = m.lang || 'en'; // textContent: received text is never parsed as HTML
    d.append(who, p);
    if (vk && !mine && S.role === 'hearing') { const b = mk('button', 'ackbtn primary', t('voice_ack_btn')); b.type = 'button'; b.onclick = () => ackMessage(m.client_id); d.append(b); }
    return d;
  }
  // staff acknowledges a patient message: one ack message, the bubble shows it, a pending alert for it closes
  function ackMessage(cid) {
    const e = S.entries.get(cid); if (!e || e.acked) return; e.acked = true;
    S.client?.send('ack', t('voice_ack_text'), S.lang);
    if (e.el) { e.el.classList.add('acked'); e.el.querySelector('.ackbtn')?.replaceWith(mk('span', 'ackdone', '✓ ' + t('voice_acknowledged'))); }
    if (S.alertMsg === cid) { S.alertMsg = null; $('#hSosView').hidden = true; stopSiren(); }
  }
  S.stick = true;
  const stickBottom = () => { if (!S.role || !S.stick) return; const l = logEl(); requestAnimationFrame(() => { l.scrollTop = l.scrollHeight; }); };
  function addEntry(m, mine) {
    if (!DISPLAY.has(m.kind)) return null;
    const log = logEl(); log.querySelector('.emptylog')?.remove();
    const near = S.stick;
    const el = bubble(m, mine); m.el = el; S.entries.set(m.client_id, m); log.append(el);
    if (mine || near) log.scrollTop = log.scrollHeight; else $(P('Jump')).hidden = false; // never jump while someone is reading
    return m;
  }
  function lastOwn() { let l = null; for (const e of S.entries.values()) if (e.role === S.role && e.el) l = e; return l; }
  function renderReceipt() {
    const last = lastOwn(); if (!last) { S.rc.remove(); return; }
    let s = 'sent';
    if (last.status === 'failed') s = 'failed'; else if (!last.id) s = 'sending';
    else if (last.id <= S.cursor.seen) s = 'seen'; else if (last.id <= S.cursor.delivered) s = 'delivered';
    if (s === 'seen' && S.rc.dataset.s !== 'seen') S.seenAt = Date.now();
    S.rc.dataset.s = s; S.rc.className = 'receipt s-' + s;
    S.rc.replaceChildren(ico({ sending: 'clock', sent: 'check', delivered: 'check2', seen: 'eye', failed: 'alert' }[s]), mk('span', null, t('rc_' + s)));
    if (s === 'failed') { S.rc.setAttribute('role', 'button'); S.rc.tabIndex = 0; S.rc.onclick = () => S.client.retry(last); } else { S.rc.removeAttribute('role'); S.rc.removeAttribute('tabindex'); S.rc.onclick = null; }
    last.el.after(S.rc);
  }
  ['#sLog', '#hLog'].forEach(sel => $(sel).addEventListener('scroll', e => {
    const l = e.target; S.stick = l.scrollHeight - l.scrollTop - l.clientHeight < 90; if (S.stick) $(sel === '#sLog' ? '#sJump' : '#hJump').hidden = true;
  }));
  [['#sJump', '#sLog'], ['#hJump', '#hLog']].forEach(([j, l]) => { $(j).onclick = () => { $(l).scrollTop = $(l).scrollHeight; $(j).hidden = true; $(l).focus(); }; });

  // ------------------------------------------------------------------ client events
  function makeClient() {
    return new RoomClient({ on: { state: onState, poll: onPoll, sent: onSent, ended: onEnded } });
  }
  function onState(s) {
    if (s === 'ended') return;
    const was = S.conn; S.conn = s; renderStatus();
    if (S.role === 'signer' && s === 'reconnecting') signerAlert('lost', t('al_lost'), 'wifioff', true);
    if (S.role === 'signer' && s === 'connected' && was === 'reconnecting') signerAlert('back', t('al_back'), 'wifi');
  }
  function onSent(msg) {
    const e = S.entries.get(msg.client_id); if (e) { e.id = msg.id; e.status = msg.status; renderReceipt(); }
    if (S.sos && S.sos.cid === msg.client_id && msg.id) S.sos.id = msg.id;
  }
  function onEnded(code) { $('#waitApprove').hidden = true; syncInert(); if (S.role) leaveToLanding(t(code === 'rejected' ? 't_rejected' : 't_ended')); }
  // join approval: the joiner waits behind an overlay, the opener gets an Accept / Reject prompt that cannot be dismissed by accident
  function askJoin() { vib(VIB.msg); beepOnce(); openSheet('shJoin'); }
  async function decideJoin(accept) {
    S.decidedAt = Date.now();
    try { await S.client.decide(accept); } catch (e) { toast(errText(e)); }
    const after = S.afterShare; S.afterShare = null; closeSheet();
    if (accept) after?.(); else openShare(after); // accepted: carry on with the first-run tour; rejected: show the invite again for the next person
  }
  $('#jnAccept').onclick = () => decideJoin(true); $('#jnReject').onclick = () => decideJoin(false);
  $('#waitCancel').onclick = async () => { try { await S.client?.leave(); } catch (e) { /* ignore */ } $('#waitApprove').hidden = true; syncInert(); leaveToLanding(''); };
  function onPoll(r, { initial }) {
    if (!S.role || !S.client) return;
    if (r.status === 'pending') { if ($('#waitApprove').hidden) { $('#waitApprove').hidden = false; syncInert(); $('#waitCancel').focus(); } return; }       // not accepted yet: nothing else may happen
    if (!$('#waitApprove').hidden) { $('#waitApprove').hidden = true; syncInert(); }
    if (r.pending_join) { if ($('#shJoin').hidden && Date.now() - (S.decidedAt || 0) > 2500) askJoin(); } else if (!$('#shJoin').hidden) closeSheet();
    const was = S.peerOnline;
    S.peerOnline = !!r.peer_online; if (S.peerOnline) S.peerEver = true; S.cursor = r.peer_cursor || S.cursor; S.live = r.live || {};
    if (!S.live[peerRole()]) S.ignoreLive[peerRole()] = null;
    handleMessages(r.messages || [], initial);
    if (S.peerOnline && !was && !initial) {
      if (S.role === 'signer') signerAlert('peer', t('al_peer'), 'speech');
      if (S.sheet && S.sheet.id === 'shShare') { closeSheet(); const a = S.afterShare; S.afterShare = null; a?.(); }
    }
    renderLive(); renderStatus(); renderReceipt();
    if (document.visibilityState !== 'hidden') S.client?.setSeen(S.client.after); // "Seen" = shown on a visible screen
  }
  function handleMessages(list, initial) {
    for (const m of list) {
      const mine = m.role === S.role, known = S.entries.get(m.client_id);
      if (known) { known.id = m.id; if (known.status !== 'failed') known.status = 'sent'; continue; }
      if (DISPLAY.has(m.kind)) addEntry({ ...m, status: 'sent' }, mine);
      if (initial || mine) { if (initial && !mine && m.kind === 'caption') S.lastHeard = m.text; continue; }
      if (S.role === 'signer' && S.mode === 'voice') { voice?.peer(m); continue; } // voice-loss patient: never calls the AI suggestion service
      if (S.role === 'signer') {
        if (m.kind === 'caption') { S.lastHeard = m.text; S.ignoreLive.hearing = S.live.hearing || null; signerAlert('msg', t('al_msg'), 'speech'); suggest(m.text); }
        if (m.kind === 'ack') sosAcked();
      } else {
        if (m.kind === 'word') S.lastWordAt = Date.now();
        if (m.kind === 'sentence' || m.kind === 'reply') {
          S.ignoreLive.signer = S.live.signer || null; S.lastWordAt = 0; hearingCue();
          const e = S.entries.get(m.client_id); e?.el.classList.add('cue');
          if (S.speakOn) speak(m.text, m.lang || S.lang);
        }
        if (m.kind === 'sos') showSosAlert(m);
        if (m.kind === 'board' || m.kind === 'pain') staffAlert(m);
      }
    }
    if (initial) { // resumed: restore pending SOS state without replaying sounds
      const all = list.filter(m => m.kind === 'sos' || m.kind === 'ack');
      const ls_ = [...all].reverse().find(m => m.kind === 'sos'), la = [...all].reverse().find(m => m.kind === 'ack');
      const pending = ls_ && (!la || la.id < ls_.id) && Date.now() - Date.parse(ls_.created_at) < 5 * 60 * 1000;
      if (pending && S.role === 'hearing') showSosAlert(ls_);
      if (pending && S.role === 'signer' && ls_.role === 'signer') { S.sos = { state: 'sent', id: ls_.id, cid: ls_.client_id }; renderSos(); }
    }
    renderEmpty();
  }
  function renderLive() {
    const txt = S.live[peerRole()] || '', ign = S.ignoreLive[peerRole()], on = txt && txt !== ign;
    if (S.role === 'signer') {
      $('#sLive').hidden = !on; if (on) $('#sLiveTxt').textContent = txt; stickBottom();
    } else {
      const box = $('#hSignWords'), words = on ? txt.split(' | ').filter(Boolean) : [];
      $('#hSigning').hidden = !words.length; box.replaceChildren(...words.map(w => mk('span', 'sw', w)));
    }
  }

  // ------------------------------------------------------------------ own messages
  function sendOwn(kind, text) {
    text = (text || '').trim(); if (!text || !S.client) return null;
    const m = S.client.send(kind, text, S.lang);
    addEntry({ client_id: m.client_id, kind, text, lang: S.lang, role: S.role, id: null, status: 'sending' }, true);
    renderReceipt(); return m;
  }

  // ================================================================== SIGNER
  function onSignWord(label) {
    S.draft.push({ id: ++S.wid, label }); S.client?.send('word', label, S.lang); renderDraft(); pushDraft();
  }
  function unSignWord(label) {
    const i = S.draft.map(d => d.label).lastIndexOf(label); if (i >= 0) { S.draft.splice(i, 1); renderDraft(); pushDraft(); }
  }
  function pushDraft() { S.client?.setLive(S.draft.map(d => d.label).join(' | '), !S.draft.length); }
  function renderDraft() {
    const box = $('#sDraft'); if (!box) return; box.replaceChildren();
    if (!S.draft.length) box.append(mk('p', 'draftempty', t('draft_empty')));
    S.draft.forEach((d, i) => {
      const chip = mk('div', 'chip2'), fix = mk('button', 'fixbtn'); fix.type = 'button';
      fix.setAttribute('aria-label', t('wrong_fix_aria', { word: d.label })); fix.append(ico('edit'), mk('span', null, t('wrong_fix')));
      fix.onclick = () => openFix(i); chip.append(mk('span', 'w2', d.label), fix); box.append(chip);
    });
    $('#sDone').disabled = !S.draft.length;
  }
  function renderQuick() {
    const box = $('#sQuick'); box.replaceChildren();
    for (const [k, icon] of QUICK) {
      const b = mk('button', 'qbtn'); b.type = 'button'; b.dataset.q = k; b.setAttribute('aria-label', t('q_' + k) + '. ' + t('q_' + k + '_t')); // accessible name starts with the visible text (WCAG 2.5.3)
      b.append(ico(icon), mk('span', null, t('q_' + k))); b.onclick = () => { sendOwn('reply', t('q_' + k + '_t')); vib(40); renderReplies([]); };
      box.append(b);
    }
  }
  function renderReplies(list) {
    const box = $('#sReplies'); box.replaceChildren();
    stickBottom();
    for (const x of list) { const b = mk('button', 'rbtn', x); b.type = 'button'; b.dir = 'auto'; b.onclick = () => { sendOwn('reply', x); renderReplies([]); }; box.append(b); }
  }
  async function suggest(heard) {
    try { const r = await api('suggest', { heard, lang: S.lang }); if (S.lastHeard === heard) renderReplies(r.replies || []); } catch (e) { /* quick buttons still work */ }
  }
  // preview BEFORE sending: a recognition error is never spoken out loud by surprise
  async function openPreview() {
    const words = S.draft.map(d => d.label); if (!words.length) return;
    S.pv = { text: '', editing: false }; $('#pvWords').textContent = words.join(' · '); $('#pvText').textContent = t('pv_loading'); $('#pvText').hidden = false;
    $('#pvEdit').hidden = true; $('#pvSend').disabled = true; openSheet('shPreview');
    let text = tidy(words);
    try { const r = await api('polish', { words, lang: S.lang, context: S.lastHeard }); if (r.sentence) text = r.sentence; } catch (e) { /* local fallback */ }
    if (!S.sheet || S.sheet.id !== 'shPreview') return;
    S.pv.text = text; $('#pvText').textContent = text; $('#pvSend').disabled = false; $('#pvSend').focus();
  }
  $('#sDone').onclick = openPreview;
  $('#pvEditBtn').onclick = () => { S.pv.editing = true; $('#pvEdit').value = S.pv.text || tidy(S.draft.map(d => d.label)); $('#pvText').hidden = true; $('#pvEdit').hidden = false; $('#pvSend').disabled = false; $('#pvEdit').focus(); };
  $('#pvCancel').onclick = () => closeSheet();
  $('#pvSend').onclick = () => {
    const text = S.pv.editing ? $('#pvEdit').value.trim() : S.pv.text; if (!text) return;
    sendOwn('sentence', text); S.draft = []; renderDraft(); pushDraft(); closeSheet(); toast(t('t_sent'));
  };
  // "Wrong? Tap to fix"
  function openFix(i) {
    S.fixIdx = i; const g = $('#fxGrid'); g.replaceChildren(); fillSigns(g, l => { if (S.draft[i]) { S.draft[i].label = l; S.client?.send('word', l, S.lang); renderDraft(); pushDraft(); } closeSheet(); });
    openSheet('shFix');
  }
  $('#fxRemove').onclick = () => { if (S.draft[S.fixIdx]) { S.draft.splice(S.fixIdx, 1); renderDraft(); pushDraft(); } closeSheet(); };
  // signs with animated hand pictograms (the same skeleton drawings the camera uses)
  function fillSigns(grid, onPick) {
    for (const l of labels()) {
      const b = mk('button', 'vcard'); b.type = 'button'; const c = document.createElement('canvas'); c.width = c.height = 72; c.dataset.l = l;
      b.append(c, mk('span', null, l)); b.onclick = () => onPick(l); grid.append(b);
    }
  }
  function paintCanvases(root, ts) {
    root.querySelectorAll('canvas[data-l]').forEach(c => {
      const f = template(c.dataset.l), g = c.getContext('2d'); if (!f || !g) return;
      g.clearRect(0, 0, 72, 72); drawHand(g, fitPts(f, 72, 72, .1).map(([x, y]) => [x, y + (RM() ? 0 : Math.sin(ts / 350) * 1.6)]), { lw: 2, glow: 4, dots: false });
    });
  }
  function animate() {
    cancelAnimationFrame(S.raf);
    const el = S.sheet; if (!el || !(el.id === 'shVocab' || el.id === 'shFix')) return;
    const tick = ts => { if (S.sheet !== el) return; paintCanvases(el, ts); if (!RM()) S.raf = requestAnimationFrame(tick); };
    S.raf = requestAnimationFrame(tick);
  }
  $('#sVocabBtn').onclick = () => { const g = $('#vcGrid'); g.replaceChildren(); fillSigns(g, l => { onSignWord(l); toast(t('added', { word: l })); }); openSheet('shVocab'); };
  // camera hints: hand framing, distance, light
  function onFrame(p, AR) { S.hand = handHint(p, AR); updateHint(); }
  function updateHint(force) {
    const key = (!st.hl && !st.demo) ? 'off' : st.demo ? 'ok' : (lightHint(S.luma) !== 'ok' ? lightHint(S.luma) : S.hand);
    if (key === S.hintKey && !force) return; S.hintKey = key;
    const h = $('#sHint'), [icon, txt] = HINTS[key]; h.dataset.k = key; setIcon(h.querySelector('.ico'), icon); h.querySelector('.t').textContent = t(txt);
    $('#stage').dataset.hint = key;
  }
  function sampleLight() {
    if (S.mode !== 'signer' || !st.hl || !video || video.readyState < 2) return;
    try { const c = S.lc || (S.lc = Object.assign(document.createElement('canvas'), { width: 32, height: 24 })), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, 32, 24); S.luma = meanLuma(g.getImageData(0, 0, 32, 24).data); updateHint(); } catch (e) { /* not ready */ }
  }
  setInterval(sampleLight, 700);
  setInterval(() => { if (S.mode === 'signer') updateHint(); }, 500);
  function onBadge(label, src, p) {
    const r = $('#holdRing'); r.classList.toggle('on', p > 0); $('#hrVal').style.strokeDashoffset = String(100 * (1 - p)); $('#hrLabel').textContent = p > 0 ? label : '';
  }
  // SOS (signer side): visual states only
  $('#sSosBtn').onclick = () => {
    if (S.sos && S.sos.state === 'sent') { flash(); return; }
    const m = S.client.send('sos', t('sos_text'), S.lang); S.sos = { state: 'sent', cid: m.client_id }; renderSos(); flash(); vib(VIB.sos); // the persistent SOS card below is the banner
    if (!S.peerOnline) signerAlert('lost', t('sos_nopeer'), 'alert', true); // nobody is there to hear it: say so, never imply help is coming
  };
  function sosAcked() { S.sos = { state: 'ack' }; renderSos(); signerAlert('ack', t('al_help'), 'heart', true); }
  function renderSos() {
    const el = $('#sSos'); if (!el) return; el.hidden = !S.sos; if (!S.sos) return;
    const ack = S.sos.state === 'ack'; el.className = 'sosstate ' + (ack ? 'ack' : 'sent'); setIcon(el.querySelector('.ico'), ack ? 'heart' : 'alert');
    el.querySelector('b').textContent = t(ack ? 'sos_ack_title' : 'sos_sent_title'); el.querySelector('small').textContent = t(ack ? 'sos_ack_sub' : 'sos_sent_sub');
  }
  $('#sSosOk').onclick = () => { S.sos = null; renderSos(); $('#sBanner').hidden = true; };

  // ================================================================== HEARING
  function micUI() {
    const on = !!S.mic, b = $('#hMic'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
    $('#hMicTxt').textContent = t(on ? 'mic_stop' : 'mic_start'); setIcon(b.querySelector('.ico'), 'mic');
    b.setAttribute('aria-label', t(on ? 'mic_stop' : 'mic_start'));
  }
  function micStart() {
    unlockAudio();
    const ctl = startListening({
      lang: S.lang,
      onInterim: txt => { const i = $('#hInterim'); i.hidden = false; i.textContent = txt; S.client?.setLive(S.pend ? S.pend + ' ' + txt : txt); },
      onFinal: txt => addHeard(txt),
      onBusy: b => { const i = $('#hInterim'); i.hidden = !b; if (b) i.textContent = t('mic_transcribing'); },
      onEnd: () => { if (S.mic === ctl || !ctl.active) { S.mic = null; micUI(); } },
      onError: e => toast(t(e === 'none' ? 't_mic_none' : 't_mic_denied')),
    });
    S.mic = ctl; if (!ctl.active) S.mic = null; micUI();
  }
  function micStop() { const c = S.mic; S.mic = null; c?.stop(); $('#hInterim').hidden = true; micUI(); }
  $('#hMic').onclick = () => (S.mic ? micStop() : micStart());
  function addHeard(text) {
    text = (text || '').trim(); if (!text) return;
    S.pend = (S.pend ? S.pend + ' ' : '') + text; $('#hHeard').hidden = false; $('#hHeardText').value = S.pend; $('#hInterim').hidden = true;
    S.client?.setLive(S.pend);
  }
  $('#hHeardText').oninput = e => { S.pend = e.target.value; S.client?.setLive(S.pend); };
  $('#hHeardEdit').onclick = () => { const x = $('#hHeardText'); x.focus(); x.setSelectionRange?.(x.value.length, x.value.length); };
  function clearHeard() { S.pend = ''; $('#hHeard').hidden = true; $('#hHeardText').value = ''; S.client?.setLive('', true); }
  $('#hHeardCancel').onclick = clearHeard;
  $('#hHeardSend').onclick = () => { const txt = $('#hHeardText').value.trim(); if (txt) sendOwn('caption', txt); clearHeard(); };
  $('#hText').oninput = e => S.client?.setLive(e.target.value); // the signer sees it as it is typed
  $('#hForm').onsubmit = e => { e.preventDefault(); const x = $('#hText'); if (x.value.trim()) sendOwn('caption', x.value); x.value = ''; S.client?.setLive('', true); };
  $('#hCoachOk').onclick = () => { $('#hCoach').hidden = true; ls.set(LSK.coach, '1'); };
  // SOS (hearing side): full screen, vibration, loud tone, flashing; stops only when someone says "I am helping"
  function unlockAudio() {
    try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { S.ac = S.ac || new AC(); S.ac.resume?.(); } } catch (e) { /* no audio */ }
    try { window.speechSynthesis?.speak(new SpeechSynthesisUtterance('')); } catch (e) { /* ignore */ }
  }
  function startSiren() {
    stopSiren(); const ac = S.ac;
    const beep = () => { try { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 880; g.gain.value = .3; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .25); } catch (e) { /* ignore */ } };
    beep(); vib([300, 150, 300, 150, 600]);
    S.siren = setInterval(() => { beep(); vib([300, 150, 300]); }, 900);
  }
  function stopSiren() { clearInterval(S.siren); S.siren = null; vib(0); }
  function showSosAlert(m) {
    closeSheet(); // an emergency pre-empts any open dialog (otherwise the alert would sit inside an inert screen)
    S.alertMsg = null; $('#hSosTitle').textContent = t('sos_title'); $('#hHelping').textContent = t('im_helping');
    $('#hSosText').textContent = t('sos_incoming'); $('#hSosView').hidden = false; startSiren(); $('#hHelping').focus();
  }
  function beepOnce() { try { const ac = S.ac; if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = 660; g.gain.value = .25; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .2); } catch (e) { /* no audio */ } }
  // a patient message arrived on the staff phone: visual + sound + vibration; critical ones take over the screen until acknowledged
  function staffAlert(m) {
    const info = staffInfo(m.kind, m.text); flash(); hearingCue(); beepOnce(); vib(info.critical ? VIB.sos : VIB.msg);
    if (!info.critical) return;
    closeSheet();
    S.alertMsg = m.client_id; $('#hSosTitle').textContent = t('voice_alert_title'); $('#hSosText').textContent = m.text; $('#hHelping').textContent = t('voice_ack_btn');
    $('#hSosView').hidden = false; startSiren(); $('#hHelping').focus();
  }
  $('#hHelping').onclick = () => {
    const id = S.alertMsg; S.alertMsg = null; $('#hSosView').hidden = true; stopSiren();
    if (id) ackMessage(id); else S.client?.send('ack', t('helping_text'), S.lang);
  };

  // ================================================================== menu, share, tour
  const prefs = {
    cap() { const v = +ls.get(LSK.cap) || 28; $('#signer').style.setProperty('--cap', v + 'px'); return v; },
    size() { const v = +ls.get(LSK.size) || 22; $('#hearing').style.setProperty('--msg', v + 'px'); return v; },
  };
  prefs.cap(); prefs.size();
  $('#mCap').oninput = e => { ls.set(LSK.cap, e.target.value); prefs.cap(); };
  $('#mSize').oninput = e => { ls.set(LSK.size, e.target.value); prefs.size(); };
  $('#mPlain').onchange = e => { S.plain = e.target.checked; ls.set(LSK.plain, S.plain ? '1' : '0'); applyI18n(); };
  $('#mSpeak').onchange = e => { S.speakOn = e.target.checked; ls.set(LSK.speak, S.speakOn ? '1' : '0'); };
  $$('.seg button[data-l]').forEach(b => { b.onclick = () => setLang(b.dataset.l); });
  function openMenu() {
    $('#mCap').value = prefs.cap(); $('#mSize').value = prefs.size(); $('#mSpeak').checked = S.speakOn; $('#mPlain').checked = S.plain;
    const f = $('#mFeedback'); f.hidden = !health.feedback_url; if (health.feedback_url) f.href = health.feedback_url; openSheet('shMenu');
  }
  ['#sMenuBtn', '#hMenuBtn'].forEach(s => { $(s).onclick = openMenu; });
  // teach a new sign from the signer screen (reuses the existing 30-sample few-shot recorder)
  $('#mTeach').onclick = () => {
    const l = $('#mLabel').value.trim(); if (!l) { toast(t('teach_need_word')); return; }
    $('#label').value = l; closeSheet(); $('#teach').click(); $('#mLabel').value = '';
  };
  $('#mTour').onclick = () => { closeSheet(); openTour(S.role); };
  ['#sTourBtn', '#hTourBtn'].forEach(s => { $(s).onclick = () => openTour(S.role); });
  $('#mInvite').onclick = () => openShare();
  // printable pain summary: built with textContent into #printArea, shown only by the print stylesheet
  $('#mPrint').onclick = () => {
    const rows = painRows(S.entries.values()), box = $('#printArea'), staff = S.role === 'hearing', loc = S.lang === 'ur' ? 'ur-PK' : 'en-GB';
    box.replaceChildren(); box.lang = S.lang; box.dir = LANG_DIR[S.lang] || 'ltr';
    box.append(mk('h1', null, t('print_title')), mk('p', null, t('print_now') + ' ' + new Date().toLocaleString(loc)));
    if (!rows.length) box.append(mk('p', null, t('print_none')));
    else {
      const tb = mk('table'), hd = mk('tr'); for (const k of ['print_time', 'print_level', 'print_said', 'print_ack']) hd.append(mk('th', null, t(k))); tb.append(hd);
      for (const r of rows) {
        const tr = mk('tr'); tr.append(mk('td', null, r.at ? new Date(r.at).toLocaleString(loc) : '–'), mk('td', null, r.level == null ? '–' : String(r.level) + (r.critical ? ' !' : '')), mk('td', null, r.text),
          mk('td', null, staff ? t(r.acked ? 'print_yes' : 'print_no') : t('print_na')));
        tb.append(tr);
      }
      box.append(tb);
    }
    box.append(mk('p', 'pnote', t('safety')), mk('p', 'pnote', t('print_note')));
    closeSheet(); setTimeout(() => window.print?.(), 50);
  };

  $('#mDelete').onclick = async () => {
    if (!await confirmDlg(t('confirm_delete'), t('delete_yes'))) return;
    try { await S.client.destroy(); } catch (e) { /* peer may already have deleted it */ }
    leaveToLanding(null); toast(t('t_deleted'));
  };
  $('#mLeave').onclick = async () => { if (!await confirmDlg(t('confirm_leave'), t('leave_yes'))) return; try { await S.client.leave(); } catch (e) { /* ignore */ } leaveToLanding(null); };

  let qrPromise = null;
  function loadQR() {
    if (window.qrcode) return Promise.resolve(true);
    return qrPromise || (qrPromise = new Promise(res => {
      const s = document.createElement('script'); s.src = '/vendor/qrcode-generator-1.4.4.js'; s.onload = () => res(!!window.qrcode); s.onerror = () => res(false); document.head.append(s); setTimeout(() => res(!!window.qrcode), 3000);
    }));
  }
  async function openShare(after) {
    const code = S.client.session.code, url = location.origin + '/?room=' + code;
    $('#shareCode').textContent = code; $('#shareLink').value = url; $('#shShareBtn').hidden = !navigator.share; S.afterShare = after || null;
    $('#qrBox').replaceChildren(); openSheet('shShare');
    if (await loadQR()) { try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('#qrBox').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); /*static*/ } catch (e) { /* link and code still work */ } }
  }
  $('#shCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#shareLink').value); } catch (e) { $('#shareLink').select(); document.execCommand?.('copy'); } toast(t('t_copied')); };
  $('#shShareBtn').onclick = () => navigator.share?.({ title: 'DactyloVox', url: $('#shareLink').value }).catch(() => {});
  $('#shDone').onclick = () => { closeSheet(); const a = S.afterShare; S.afterShare = null; a?.(); };

  function renderTour() {
    const steps = TOUR[S.tourRole], [a, b] = steps[S.tourStep], pic = $('#tourPic'); pic.replaceChildren(ico(a), ico('arrow'), ico(b));
    $('#tourText').textContent = t('tour_step', { n: S.tourStep + 1 }) + '. ' + t(`tour_${S.tourRole}_${S.tourStep + 1}`);
    $('#tourDots').replaceChildren(...steps.map((_, i) => mk('i', i === S.tourStep ? 'on' : '')));
    $('#tourNext').textContent = t(S.tourStep === steps.length - 1 ? 'tour_done' : 'tour_next'); $('#tourBack').hidden = S.tourStep === 0;
  }
  function openTour(role) { S.tourRole = role || 'signer'; S.tourStep = 0; openSheet('tour'); renderTour(); $('#tourNext').focus(); }
  function endTour() { ls.set(LSK.tour + S.tourRole, '1'); closeSheet(); }
  $('#tourNext').onclick = () => { if (S.tourStep >= TOUR[S.tourRole].length - 1) endTour(); else { S.tourStep++; renderTour(); } };
  $('#tourBack').onclick = () => { S.tourStep = Math.max(0, S.tourStep - 1); renderTour(); };
  $('#tourSkip').onclick = endTour;
  function maybeTour() { if (!ls.get(LSK.tour + S.role)) openTour(S.role); }

  // ================================================================== landing / join / resume
  const errText = e => t(({ room_not_found: 'e_room_not_found', room_full: 'e_room_full', room_expired: 'e_room_expired', rooms_disabled: 'e_rooms_off', db_unavailable: 'e_rooms_off' })[e.code] || 'e_generic');
  function landErr(msg) { $('#landErr').textContent = msg || ''; }
  function renderResume() {
    const s = loadSession(), b = $('#resumeBtn'); b.hidden = !s || S.mode !== 'landing'; if (s) b.textContent = t('resume_btn', { code: s.code });
  }
  function stopCamera() {
    try { video?.srcObject?.getTracks().forEach(x => x.stop()); } catch (e) { /* ignore */ }
    if (video) video.srcObject = null; st.hl = null; $('#overlay').hidden = false; $('#start').disabled = false; $('#status').textContent = '';
  }
  function resetRoomState() {
    S.client?.stop(); S.client = null; micStop(); stopSiren(); stopDemo?.(false); closeSheet(); S.entries.clear(); S.draft = []; S.sos = null; S.pend = '';
    S.live = {}; S.ignoreLive = {}; S.cursor = { delivered: 0, seen: 0 }; S.peerOnline = false; S.peerEver = false; S.conn = 'connected'; S.seenAt = 0; S.lastHeard = '';
    ['#sLog', '#hLog'].forEach(s => $(s).replaceChildren()); S.rc.remove(); $('#hSosView').hidden = true; $('#sSos').hidden = true; $('#sBanner').hidden = true;
    $('#sLive').hidden = true; $('#hSigning').hidden = true; $('#hHeard').hidden = true; renderReplies([]);
    if (S.mode === 'signer') stopCamera();
    S.role = null;
  }
  function leaveToLanding(msg) {
    clearSession(); resetRoomState(); history.replaceState(null, '', location.pathname); show('landing'); landErr(msg || ''); renderResume();
  }
  function enterRole(role, opts = {}) {
    S.role = role; show(role); S.client.start(); renderDraft(); renderQuick(); renderEmpty(); renderStatus(); updateHint(true);
    if (role === 'hearing' && !ls.get(LSK.coach)) $('#hCoach').hidden = false;
    if (opts.creator) openShare(maybeTour); else maybeTour();
    micUI();
  }
  async function createRoom(role) {
    unlockAudio(); landErr('');
    try {
      const c = makeClient(); const s = await c.create(role, S.lang); S.client = c; saveSession({ ...s, at: Date.now() }); history.replaceState(null, '', location.pathname);
      enterRole(role, { creator: true });
    } catch (e) { landErr(errText(e)); }
  }
  async function joinRoom(code) {
    landErr(''); code = (code || '').trim().toUpperCase();
    if (code.length !== 6) { show('landing'); landErr(t('e_code')); return; }
    try {
      const c = makeClient(); const s = await c.join(code, S.lang); S.client = c; saveSession({ ...s, at: Date.now() }); history.replaceState(null, '', location.pathname);
      showWelcome(s.role);
    } catch (e) { show('landing'); $('#joinCode').value = code; landErr(errText(e)); }
  }
  function showWelcome(role) {
    show('welcome'); S.role = role; $('#wRole').className = 'rolebadge ' + role; setIcon($('#wIcon'), role === 'signer' ? 'hand' : 'speech');
    $('#wName').textContent = t('welcome_role_' + role); $('#wText').textContent = t('welcome_text_' + role); $('#wStart').focus();
    S.role = null; S.welcomeRole = role;
  }
  $('#wStart').onclick = () => { unlockAudio(); enterRole(S.welcomeRole); };
  function resumeRoom(s) {
    const c = makeClient(); c.resume(s); S.client = c;
    if (s.voice && s.role === 'signer') { S.role = 'signer'; show('voice'); voice.open(); c.start(); renderStatus(); } else enterRole(s.role);
  }
  $('#pickSigner').onclick = () => createRoom('signer');
  $('#pickHearing').onclick = () => createRoom('hearing');
  $('#joinForm').onsubmit = e => { e.preventDefault(); unlockAudio(); joinRoom($('#joinCode').value); };
  $('#resumeBtn').onclick = () => { const s = loadSession(); if (s) resumeRoom(s); };
  $('#soloBtn').onclick = () => show('solo');
  window.addEventListener('dv-lang', e => { if (e.detail && e.detail !== S.lang) setLang(e.detail); }); // the Language select on the solo screen changes the whole UI
  $('#todayBtn').onclick = () => openSheet('shToday');
  voice = initVoice({ $, $$, t, lang: () => S.lang, setLang, speak, toast, toLanding: () => { show('landing'); renderResume(); },
    canConnect: () => !!health.rooms, send: (kind, text) => !!(S.client && S.role === 'signer' && S.mode === 'voice' && sendOwn(kind, text)),
    connect: connectStaff, disconnect: disconnectStaff });
  async function connectStaff() { // the person who cannot speak opens a room; the staff phone joins with the code or QR
    unlockAudio();
    try {
      const c = makeClient(); const s = await c.create('signer', S.lang); S.client = c; S.role = 'signer'; saveSession({ ...s, at: Date.now(), voice: true });
      history.replaceState(null, '', location.pathname); c.start(); renderStatus(); openShare();
    } catch (e) { toast(errText(e)); }
  }
  async function disconnectStaff() {
    if (!await confirmDlg(t('confirm_leave'), t('leave_yes'))) return;
    try { await S.client.leave(); } catch (e) { /* ignore */ }
    clearSession(); resetRoomState(); voice.status({ connected: false, peerOnline: false, ever: false });
  }
  $('#pickVoice').onclick = () => { unlockAudio(); show('voice'); voice.open(); };
  $('#uiEn').onclick = () => setLang('en'); $('#uiUr').onclick = () => setLang('ur');

  // ------------------------------------------------------------------ boot decision
  paintIcons(document); setDoc('en');
  const params = new URLSearchParams(location.search);
  if (!health.rooms) {
    $('#roomsBtn').hidden = true;
    if (params.get('solo') === '1') { show('solo'); return; }
    show('landing'); $('#resumeBtn').hidden = true;
    const code = (params.get('room') || '').toUpperCase();
    if (code) { $('#joinCode').value = code; landErr(t('e_rooms_off')); }
    return;
  }
  document.body.dataset.rooms = 'on'; $('#roomsBtn').onclick = () => { applyI18n(); show('landing'); renderResume(); };
  $('#roomsBtn').textContent = t('talk_two'); // no database (or it is down): room UI stays hidden, single-device mode untouched
  if (params.get('solo') === '1') { show('solo'); return; }
  const code = (params.get('room') || '').toUpperCase(), saved = loadSession();
  if (code && !(saved && saved.code === code)) { show('landing'); await joinRoom(code); return; }
  if (saved) { resumeRoom(saved); return; }
  show('landing'); renderResume();
}
