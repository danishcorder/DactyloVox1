// Voice-loss mode screen. One-tap buttons, phrase board, editable per-patient phrases.
// Everything is spoken VERBATIM with the browser's own voice: this file never calls a server or a model.
// All text is set with textContent only; pictograms come from icons.mjs.
import { setIcon } from './icons.mjs';
import {
  TILES, PHRASES, CATEGORIES, LIMITS, loadState, saveState, allItems, findItem, sayText, isCritical,
  BODY_PARTS, partLabel, painSentence, faceIndex, pushRecent, toggleFav, addCustom, editCustom, removeItem, restoreBuiltins,
} from './voice.mjs';

export function initVoice(B) {
  const { $, $$, t, lang, setLang, speak, toast, toLanding } = B;
  const store = { getItem: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ico = (name, size) => { const s = mk('span', 'ico'); setIcon(s, name, size); return s; };

  let state = loadState(store);
  let pain = { level: null, part: null };
  let link = { connected: false, peerOnline: false, ever: false }, seen = 'none';
  let tab = 'quick', cat = 'all', edit = false, editingId = null, armed = null, armTimer = 0, last = null;
  const persist = () => { if (!saveState(store, state)) toast(t('voice_save_failed')); };
  const itemText = it => sayText(it, lang());
  const catLabel = c => t('cat_' + c.id);

  // ------------------------------------------------------------------ speaking (verbatim)
  function updateLastControls() {
    const has = !!(last && last.text);
    const rb = $('#vRepeatBtn'), sb = $('#vShowBig');
    if (rb) rb.hidden = !has;
    if (sb) sb.hidden = !has;
  }
  function say(text, item) {
    text = String(text || '').trim(); if (!text) return;
    last = { text, critical: isCritical(item), id: item ? item.id : null };
    const el = $('#vSaid'); el.textContent = text; el.lang = lang(); el.classList.remove('empty'); el.classList.toggle('critical', last.critical);
    updateLastControls();
    try { speak(text, lang()); } catch (e) { /* the text stays on screen even if no voice exists */ }
    if (item && !item.pain) { state = pushRecent(state, item.id); persist(); }
    const kind = item && item.pain ? 'pain' : item ? 'board' : 'sentence'; // typed words are sent as a plain sentence
    if (link.connected && B.send?.(kind, text)) { seen = link.peerOnline ? 'sent' : 'offline'; renderLink(); }
  }

  // ------------------------------------------------------------------ staff phone link (rooms; text only)
  function renderLink() {
    const btn = $('#vStaffBtn'), inv = $('#vInviteBtn'), txt = $('#vStaffTxt'), sn = $('#vSeen'), note = $('#vSosNote');
    btn.textContent = t(link.connected ? 'voice_disconnect' : 'voice_staff_btn'); btn.onclick = () => (link.connected ? B.disconnect() : B.connect());
    btn.hidden = !B.canConnect?.();
    if (inv) {
      inv.hidden = !(link.connected && link.code);
      if (link.code) inv.textContent = t('voice_show_code', { code: link.code });
      inv.onclick = () => B.showInvite?.();
    }
    const key = !link.connected ? '' : link.peerOnline ? 'voice_staff_on' : link.ever ? 'voice_staff_off' : 'voice_staff_wait';
    txt.textContent = key ? t(key) : ''; txt.classList.toggle('warn', !!key && !link.peerOnline);
    const nk = link.connected ? 'voice_sos_limit_room' : 'voice_sos_limit'; note.dataset.i18n = nk; note.textContent = t(nk);
    const sk = { sent: 'voice_sent', offline: 'voice_sent_off', acked: 'voice_acked' }[seen];
    sn.hidden = !sk || !link.connected; if (sk) { sn.textContent = t(sk); sn.className = 'vseen ' + seen; }
  }
  function status(x) { const was = link.peerOnline; link = { ...link, ...x }; if (link.peerOnline) link.ever = true; if (!link.connected) seen = 'none'; else if (seen === 'sent' && !link.peerOnline) seen = 'offline'; renderLink(); if (was && !link.peerOnline && link.connected) toast(t('voice_staff_off')); }
  function peer(m) { // a message from the staff phone
    if (m.kind === 'caption') { $('#vSaysText').textContent = m.text; $('#vSays').hidden = false; $('#vSaysText').lang = m.lang || lang(); try { navigator.vibrate?.([120, 80, 120]); } catch (e) { /* none */ } }
    if (m.kind === 'ack') { seen = 'acked'; renderLink(); try { navigator.vibrate?.([200]); } catch (e) { /* none */ } }
  }

  // ------------------------------------------------------------------ quick tiles
  function renderTiles() {
    const box = $('#vTiles'); box.replaceChildren();
    for (const it of TILES) {
      const b = mk('button', 'vtile' + (isCritical(it) ? ' critical' : '')); b.type = 'button'; b.dataset.id = it.id;
      b.append(ico(it.icon, 40), mk('span', 'vlabel', it.label[lang()] || it.label.en));
      b.onclick = () => say(itemText(it), it);
      box.append(b);
    }
  }

  // ------------------------------------------------------------------ phrase board
  const chipDefs = () => [{ id: 'all', text: t('voice_cat_all') }, { id: 'fav', text: t('voice_cat_fav') }, { id: 'recent', text: t('voice_cat_recent') },
    ...CATEGORIES.map(c => ({ id: c.id, text: catLabel(c) }))];
  function renderChips() {
    const box = $('#vChips'); box.replaceChildren();
    for (const c of chipDefs()) {
      const b = mk('button', 'vchip', c.text); b.type = 'button'; b.setAttribute('aria-pressed', String(cat === c.id));
      b.onclick = () => { cat = c.id; renderChips(); renderList(); };
      box.append(b);
    }
  }
  function visibleItems() {
    const items = allItems(state), byId = Object.fromEntries(items.map(i => [i.id, i]));
    if (cat === 'fav') return state.favs.map(id => byId[id]).filter(Boolean);
    if (cat === 'recent') return state.recents.map(id => byId[id]).filter(Boolean);
    const phrases = items.filter(i => !TILES.includes(i));
    return cat === 'all' ? phrases : phrases.filter(i => i.cat === cat);
  }
  function iconBtn(name, label, onclick, pressed) {
    const b = mk('button', 'vicon'); b.type = 'button'; b.append(ico(name, 24)); b.setAttribute('aria-label', label); b.title = label;
    if (pressed != null) b.setAttribute('aria-pressed', String(pressed));
    b.onclick = onclick; return b;
  }
  function textBtn(label, onclick, cls = 'sec') { const b = mk('button', cls, label); b.type = 'button'; b.onclick = onclick; return b; }
  function renderList() {
    const box = $('#vList'); box.replaceChildren();
    const items = visibleItems();
    if (!items.length) { box.append(mk('p', 'mut vempty', cat === 'fav' ? t('voice_empty_fav') : cat === 'recent' ? t('voice_empty_recent') : '')); }
    for (const it of items) {
      const row = mk('div', 'vrow'), text = itemText(it), fav = state.favs.includes(it.id), custom = state.custom.some(c => c.id === it.id);
      const main = mk('button', 'vphrase' + (isCritical(it) ? ' critical' : '')); main.type = 'button'; main.dataset.id = it.id;
      main.append(ico(it.icon || 'speech', 28), mk('span', 'vptext', text)); main.querySelector('.vptext').lang = lang();
      main.onclick = () => say(text, it);
      row.append(main, iconBtn('star', t(fav ? 'voice_unstar' : 'voice_star', { text }), () => { state = toggleFav(state, it.id); persist(); renderList(); }, fav));
      if (edit && !TILES.includes(it)) {
        if (custom) row.append(textBtn(t('voice_change'), () => startEdit(it)));
        const del = textBtn(armed === it.id ? t('voice_delete_sure') : t(custom ? 'voice_delete' : 'voice_hide'), () => confirmRemove(it, custom), armed === it.id ? 'danger' : 'sec');
        row.append(del);
      }
      box.append(row);
    }
    $('#vRestore').hidden = !(edit && state.hidden.length);
  }
  function confirmRemove(it, custom) { // two taps: an accidental tap must not destroy a phrase
    if (armed !== it.id) { armed = it.id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; renderList(); }, 4000); renderList(); return; }
    clearTimeout(armTimer); armed = null; state = removeItem(state, it.id); persist(); renderList(); renderTiles();
  }

  // ------------------------------------------------------------------ add / change a phrase
  function renderEditUI() {
    const btn = $('#vEditBtn'); btn.textContent = t(edit ? 'voice_edit_done' : 'voice_edit'); btn.setAttribute('aria-pressed', String(edit));
    $('#vAddForm').hidden = !edit; $('#vAddGo').textContent = t(editingId ? 'voice_save' : 'voice_add');
    const sel = $('#vAddCat'), cur = sel.value || 'now'; sel.replaceChildren();
    for (const c of CATEGORIES) { const o = mk('option', null, catLabel(c)); o.value = c.id; sel.append(o); }
    sel.value = cur;
  }
  function startEdit(it) { editingId = it.id; $('#vAddText').value = itemText(it); $('#vAddCat').value = it.cat || 'now'; renderEditUI(); $('#vAddText').focus(); }
  function endEdit() { editingId = null; $('#vAddText').value = ''; renderEditUI(); }
  $('#vEditBtn').onclick = () => { edit = !edit; armed = null; if (!edit) endEdit(); renderEditUI(); renderList(); };
  $('#vAddCancel').onclick = endEdit;
  $('#vAddForm').onsubmit = e => {
    e.preventDefault(); const text = $('#vAddText').value;
    if (!text.trim()) { toast(t('voice_empty_text')); $('#vAddText').focus(); return; }
    try {
      if (editingId) state = editCustom(state, editingId, text, lang());
      else state = addCustom(state, text, lang(), $('#vAddCat').value);
    } catch (err) { toast(t(/too many/.test(err.message) ? 'voice_limit' : 'voice_empty_text')); return; }
    persist(); endEdit(); renderList();
  };
  $('#vRestore').onclick = () => { state = restoreBuiltins(state); persist(); renderList(); };


  // ------------------------------------------------------------------ pain: 0-10 faces + body part -> one fixed sentence
  function renderPain() {
    const lv = $('#vLevels'); lv.replaceChildren();
    for (let n = 0; n <= 10; n++) {
      const b = mk('button', 'vlevel'); b.type = 'button'; b.dataset.level = String(n);
      b.append(ico('face' + faceIndex(n), 30), mk('span', 'vnum', String(n)));
      b.setAttribute('aria-label', t('pain_face', { n })); b.setAttribute('aria-pressed', String(pain.level === n));
      b.onclick = () => { pain.level = n; renderPain(); };
      lv.append(b);
    }
    const pt = $('#vParts'); pt.replaceChildren();
    for (const part of BODY_PARTS) {
      const b = mk('button', 'vpart', partLabel(part, lang())); b.type = 'button'; b.dataset.part = part; b.setAttribute('aria-pressed', String(pain.part === part));
      b.onclick = () => { pain.part = pain.part === part ? null : part; renderPain(); };
      pt.append(b);
    }
    const out = $('#vPainText'), go = $('#vPainSay');
    if (pain.level == null) { out.textContent = t('pain_pick'); out.classList.add('empty'); go.disabled = true; }
    else { out.textContent = painSentence(pain, lang()).text; out.classList.remove('empty'); go.disabled = false; }
  }
  $('#vPainSay').onclick = () => {
    if (pain.level == null) return;
    const r = painSentence(pain, lang());
    say(r.text, { id: 'pain-report', critical: r.critical, pain: { level: r.level, part: r.part }, kind: 'pain' });
  };

  // ------------------------------------------------------------------ typed text (spoken, never stored)
  $('#vTypeForm').onsubmit = e => { e.preventDefault(); const i = $('#vType'); const v = i.value.trim(); if (!v) { i.focus(); return; } say(v, null); i.value = ''; i.focus(); };

  // ------------------------------------------------------------------ tabs (WAI-ARIA: roving tabindex + arrow keys, RTL aware)
  const TABS = () => $$('#vTabs [role=tab]');
  function setTab(id, focus) {
    tab = id;
    TABS().forEach(b => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    $$('.vpanel').forEach(p => { p.hidden = p.id !== 'vp-' + id; });
  }
  $('#vTabs').addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) setTab(b.dataset.tab, false); });
  $('#vTabs').addEventListener('keydown', e => {
    const tabs = TABS(), i = tabs.findIndex(b => b.dataset.tab === tab), rtl = document.documentElement.dir === 'rtl'; let n = -1;
    if (e.key === 'ArrowRight') n = i + (rtl ? -1 : 1); else if (e.key === 'ArrowLeft') n = i + (rtl ? 1 : -1);
    else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1; else return;
    e.preventDefault(); setTab(tabs[(n + tabs.length) % tabs.length].dataset.tab, true);
  });

  // ------------------------------------------------------------------ connection notice (tap buttons keep working offline)
  const net = () => { $('#vNet').hidden = navigator.onLine !== false; };
  window.addEventListener('online', net); window.addEventListener('offline', net);

  // ------------------------------------------------------------------ language, back, attention, render
  if ($('#vBellBtn')) $('#vBellBtn').onclick = () => {
    const card = $('.vsaid');
    if (card) { card.classList.remove('attn'); void card.offsetWidth; card.classList.add('attn'); setTimeout(() => card.classList.remove('attn'), 1100); }
    B.bell?.();
  };
  if ($('#vRepeatBtn')) $('#vRepeatBtn').onclick = () => { if (last?.text) { try { speak(last.text, lang()); } catch (e) {} } };
  if ($('#vShowBig')) $('#vShowBig').onclick = () => { if (last?.text) B.showBig?.(last.text, lang()); };
  $('#vEn').onclick = () => setLang('en'); $('#vUr').onclick = () => setLang('ur');
  $('#vBack').onclick = () => { window.speechSynthesis?.cancel?.(); toLanding(); };
  function render() {
    renderTiles(); renderPain(); renderChips(); renderList(); renderEditUI(); setTab(tab, false);
    const said = $('#vSaid'); if (!last) { said.textContent = t('voice_nothing'); said.classList.add('empty'); }
    else { said.lang = lang(); }
    updateLastControls(); renderLink(); net();
    $$('#voice .seg button[data-l]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang())));
  }
  return { render, status, peer, open() { last = null; seen = 'none'; $('#vSays').hidden = true; pain = { level: null, part: null }; render(); $('#vTiles button')?.focus(); }, state: () => state, last: () => last };
}
