// Accessibility settings + emergency/partner card UI (local-only storage).
import { SETTINGS_KEY, EMERGENCY_KEY, DEFAULT_SETTINGS, normalizeSettings, normalizeEmergency, emergencyFilled, emergencyLines, PARTNER_CARD, loadJson, saveJson } from './appready.mjs';

const $ = (s) => document.querySelector(s);
let settings = normalizeSettings(loadJson(localStorage, SETTINGS_KEY, DEFAULT_SETTINGS));
let emergency = normalizeEmergency(loadJson(localStorage, EMERGENCY_KEY, {}));

function apply() {
  const h = document.documentElement;
  h.classList.toggle('text-s', settings.textSize === 's');
  h.classList.toggle('text-l', settings.textSize === 'l' || h.classList.contains('big'));
  h.classList.toggle('high-contrast', settings.highContrast);
  h.classList.toggle('night-dim', settings.nightDim);
  window.__dactylovoxTtsRate = settings.ttsRate;
}
function persist() { saveJson(localStorage, SETTINGS_KEY, settings); apply(); }

function el(tag, text, attrs = {}) {
  const n = document.createElement(tag); if (text) n.textContent = text;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function buildPanel() {
  const btn = $('#a11yBtn'); if (!btn || $('#a11yPanel')) return;
  const panel = el('div', '', { id: 'a11yPanel', role: 'dialog', 'aria-label': 'Accessibility and emergency card', hidden: '' });
  panel.append(el('h2', 'Accessibility'));
  const sizeRow = el('div'); sizeRow.append(el('span', 'Text size '));
  for (const [v, label] of [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]) {
    const b = el('button', label, { type: 'button', 'aria-pressed': String(settings.textSize === v) });
    b.onclick = () => { settings.textSize = v; persist(); buildPanelRefresh(); };
    sizeRow.append(b);
  }
  panel.append(sizeRow);
  for (const [key, label] of [['highContrast', 'High contrast'], ['nightDim', 'Night dim (ward)'], ['pressHold', 'Press-and-hold to select (unsteady hands)']]) {
    const lab = el('label'); const cb = el('input', '', { type: 'checkbox' }); cb.checked = settings[key];
    cb.onchange = () => { settings[key] = cb.checked; persist(); };
    lab.append(cb, document.createTextNode(' ' + label)); panel.append(lab);
  }
  const rateLab = el('label', 'Speech speed ');
  const rate = el('input', '', { type: 'range', min: '0.6', max: '1.5', step: '0.1', 'aria-label': 'Speech speed' });
  rate.value = settings.ttsRate;
  rate.oninput = () => { settings.ttsRate = Number(rate.value); persist(); };
  rateLab.append(rate); panel.append(rateLab);

  panel.append(el('h2', 'Emergency / About-me card'));
  panel.append(el('p', 'Stored only on this device. Shown on the SOS screen if filled.'));
  const fields = [['name', 'Name'], ['condition', 'Condition'], ['allergies', 'Allergies'], ['contactName', 'Emergency contact name'], ['contactPhone', 'Emergency contact phone'], ['language', 'Language'], ['notes', 'Notes']];
  const inputs = {};
  for (const [k, label] of fields) {
    const lab = el('label', label + ' '); const inp = el('input', '', { type: k === 'contactPhone' ? 'tel' : 'text', autocomplete: 'off' });
    inp.value = emergency[k]; inputs[k] = inp; lab.append(inp); panel.append(lab);
  }
  const save = el('button', 'Save emergency card', { type: 'button', class: 'go' });
  save.onclick = () => {
    emergency = normalizeEmergency(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])));
    saveJson(localStorage, EMERGENCY_KEY, emergency); renderSosCard();
    save.textContent = 'Saved on this device ✓';
  };
  panel.append(save);

  const partner = el('button', 'Show partner card (for staff/family)', { type: 'button', class: 'sec' });
  partner.onclick = showPartner;
  panel.append(partner);
  const close = el('button', 'Close', { type: 'button' });
  close.onclick = () => { panel.hidden = true; btn.focus(); };
  panel.append(close);
  document.body.append(panel);
  btn.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) panel.querySelector('button,input')?.focus(); };
}
function buildPanelRefresh() { const p = $('#a11yPanel'); if (p) { const wasHidden = p.hidden; p.remove(); buildPanel(); $('#a11yPanel').hidden = wasHidden; } }

function showPartner() {
  let dlg = $('#partnerCard');
  if (!dlg) {
    dlg = el('div', '', { id: 'partnerCard', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Partner card' });
    document.body.append(dlg);
  }
  dlg.replaceChildren(el('h2', 'Please read this'));
  for (const line of PARTNER_CARD.en) dlg.append(el('p', line));
  const ur = el('div', '', { lang: 'ur', dir: 'rtl' });
  for (const line of PARTNER_CARD.ur) ur.append(el('p', line));
  dlg.append(ur);
  const close = el('button', 'Close', { type: 'button', class: 'go big' });
  close.onclick = () => { dlg.hidden = true; };
  dlg.append(close); dlg.hidden = false; close.focus();
}

function renderSosCard() {
  const host = $('#sosView > div'); if (!host) return;
  host.querySelector('#sosEmergency')?.remove();
  if (!emergencyFilled(emergency)) return;
  const box = el('div', '', { id: 'sosEmergency' });
  for (const line of emergencyLines(emergency)) box.append(el('p', line));
  host.append(box);
}

// Press-and-hold guard for board tiles when enabled: a quick brush does nothing.
document.addEventListener('click', (e) => {
  if (!settings.pressHold) return;
  const tile = e.target.closest?.('#vocab button, .voice-tile, [data-press-hold]');
  if (!tile || tile.dataset.holdOk === '1') return;
  e.preventDefault(); e.stopPropagation();
  tile.textContent = 'Hold…';
  setTimeout(() => { tile.dataset.holdOk = '1'; tile.click(); delete tile.dataset.holdOk; }, 600);
}, true);

apply(); buildPanel(); renderSosCard();
window.__dactylovoxSettings = () => settings;

document.querySelector('#sideVoice')?.addEventListener('click', () => document.querySelector('#pickVoice')?.click());
document.querySelector('#sideA11y')?.addEventListener('click', () => document.querySelector('#a11yBtn')?.click());

// Hamburger drawer sidebar: all tabs live inside it.
const drawer=document.querySelector('#sideDrawer'),backdrop=document.querySelector('#sideBackdrop'),menuBtn=document.querySelector('#menuBtn');
function setDrawer(open){
  drawer?.classList.toggle('open',open);
  drawer?.setAttribute('aria-hidden',String(!open));
  if(backdrop)backdrop.hidden=!open;
  menuBtn?.setAttribute('aria-expanded',String(open));
  if(open)document.querySelector('#menuClose')?.focus();else menuBtn?.focus();
}
menuBtn?.addEventListener('click',()=>setDrawer(true));
document.querySelector('#menuClose')?.addEventListener('click',()=>setDrawer(false));
backdrop?.addEventListener('click',()=>setDrawer(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawer?.classList.contains('open'))setDrawer(false)});
drawer?.querySelectorAll('.tabs button,.side-links button,.side-links a').forEach(el=>el.addEventListener('click',()=>setDrawer(false)));
if(new URLSearchParams(location.search).get('menu')==='1')setDrawer(true);

document.querySelector('#sideBigText')?.addEventListener('click', () => document.querySelector('#bigText')?.click());
const aiChip=document.querySelector('#llmChip'),sideAi=document.querySelector('#sideAiStatus');
if(aiChip&&sideAi){const sync=()=>sideAi.textContent=aiChip.textContent;sync();new MutationObserver(sync).observe(aiChip,{childList:true,characterData:true,subtree:true});}
