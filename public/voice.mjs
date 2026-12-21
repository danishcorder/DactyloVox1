// Voice-loss mode: pure logic (no DOM, no network). Everything here is spoken VERBATIM:
// there is deliberately no call to any language model or server in this file, and a test enforces that.
// Urdu wording below has NOT been reviewed by a native speaker yet (flagged in docs and in the UI notes).

export const LANGS = ['en', 'ur'];

// ---- the ten one-tap buttons (Cold and Hot share a tile but are two separate big buttons)
// say = exactly what is spoken and shown to staff. critical = staff alert is louder and sticks until acknowledged.
export const TILES = [
  { id: 'yes',    icon: 'check',  label: { en: 'Yes',        ur: 'جی ہاں' },    say: { en: 'Yes.',                               ur: 'جی ہاں۔' } },
  { id: 'no',     icon: 'x',      label: { en: 'No',         ur: 'نہیں' },      say: { en: 'No.',                                ur: 'نہیں۔' } },
  { id: 'pain',   icon: 'pain',   label: { en: 'Pain',       ur: 'درد' },       say: { en: 'I am in pain.',                      ur: 'مجھے درد ہے۔' }, critical: true },
  { id: 'water',  icon: 'water',  label: { en: 'Water',      ur: 'پانی' },      say: { en: 'I need water.',                      ur: 'مجھے پانی چاہیے۔' } },
  { id: 'nurse',  icon: 'help',   label: { en: 'Nurse / Help', ur: 'نرس / مدد' }, say: { en: 'Please call the nurse. I need help.', ur: 'براہ کرم نرس کو بلائیں۔ مجھے مدد چاہیے۔' }, critical: true },
  { id: 'toilet', icon: 'toilet', label: { en: 'Toilet',     ur: 'بیت الخلا' }, say: { en: 'I need the toilet.',                 ur: 'مجھے بیت الخلا جانا ہے۔' }, critical: true },
  { id: 'cold',   icon: 'cold',   label: { en: 'Cold',       ur: 'سردی' },      say: { en: 'I am cold.',                         ur: 'مجھے سردی لگ رہی ہے۔' }, group: 'temp' },
  { id: 'hot',    icon: 'hot',    label: { en: 'Hot',        ur: 'گرمی' },      say: { en: 'I am hot.',                          ur: 'مجھے گرمی لگ رہی ہے۔' }, group: 'temp' },
  { id: 'repeat', icon: 'repeat', label: { en: 'Repeat',     ur: 'دوبارہ' },    say: { en: 'Please say that again.',             ur: 'براہ کرم دوبارہ کہیں۔' } },
  { id: 'wait',   icon: 'clock',  label: { en: 'Wait',       ur: 'رکیں' },      say: { en: 'Please wait.',                       ur: 'براہ کرم انتظار کریں۔' } },
  { id: 'family', icon: 'family', label: { en: 'Family',     ur: 'گھر والے' },  say: { en: 'Please call my family.',             ur: 'براہ کرم میرے گھر والوں کو بلائیں۔' } },
];

// ---- phrase board: categories of phrases (own wording, own icons; nothing copied from any other app)
export const CATEGORIES = [
  { id: 'now',    label: { en: 'Now',      ur: 'ابھی' },     icon: 'speech' },
  { id: 'needs',  label: { en: 'Needs',    ur: 'ضرورت' },    icon: 'water' },
  { id: 'body',   label: { en: 'My body',  ur: 'میرا جسم' }, icon: 'pain' },
  { id: 'people', label: { en: 'People',   ur: 'لوگ' },      icon: 'family' },
];

export const PHRASES = [
  { id: 'intro',   cat: 'now',    icon: 'speech', say: { en: 'I cannot speak right now. Please read my screen.', ur: 'ابھی میرے لیے بولنا ممکن نہیں۔ براہ کرم میری اسکرین پڑھیں۔' } },
  { id: 'thanks',  cat: 'now',    icon: 'heart',  say: { en: 'Thank you.', ur: 'شکریہ۔' } },
  { id: 'please',  cat: 'now',    icon: 'hand',   say: { en: 'Please.', ur: 'براہ کرم۔' } },
  { id: 'slower',  cat: 'now',    icon: 'slow',   say: { en: 'Please speak slowly.', ur: 'براہ کرم آہستہ بولیں۔' } },
  { id: 'write',   cat: 'now',    icon: 'edit',   say: { en: 'Please write it down for me.', ur: 'براہ کرم مجھے لکھ کر دیں۔' } },
  { id: 'food',    cat: 'needs',  icon: 'food',   say: { en: 'I am hungry. I would like some food.', ur: 'مجھے بھوک لگی ہے۔ مجھے کھانا چاہیے۔' } },
  { id: 'blanket', cat: 'needs',  icon: 'cold',   say: { en: 'I need a blanket.', ur: 'مجھے کمبل چاہیے۔' } },
  { id: 'pillow',  cat: 'needs',  icon: 'bed',    say: { en: 'Please help me sit up or lie down.', ur: 'براہ کرم مجھے بیٹھنے یا لیٹنے میں مدد دیں۔' } },
  { id: 'light',   cat: 'needs',  icon: 'sun',    say: { en: 'Please change the light.', ur: 'براہ کرم روشنی بدل دیں۔' } },
  { id: 'medicine', cat: 'needs', icon: 'pill',   say: { en: 'I need my medicine.', ur: 'مجھے میری دوا چاہیے۔' }, critical: true },
  { id: 'doctor',  cat: 'people', icon: 'help',   say: { en: 'I need to see the doctor.', ur: 'مجھے ڈاکٹر سے ملنا ہے۔' }, critical: true },
  { id: 'phone',   cat: 'people', icon: 'phone',  say: { en: 'Please help me call someone.', ur: 'براہ کرم کسی کو فون کرنے میں میری مدد کریں۔' } },
  { id: 'breathe', cat: 'body',   icon: 'breath', say: { en: 'I cannot breathe well. Please come now.', ur: 'مجھے سانس لینے میں دشواری ہے۔ براہ کرم ابھی آئیں۔' }, critical: true },
  { id: 'dizzy',   cat: 'body',   icon: 'alert',  say: { en: 'I feel dizzy.', ur: 'مجھے چکر آ رہے ہیں۔' } },
  { id: 'sick',    cat: 'body',   icon: 'alert',  say: { en: 'I feel sick.', ur: 'میری طبیعت خراب ہے۔' } },
  { id: 'tired',   cat: 'body',   icon: 'moon',   say: { en: 'I am very tired.', ur: 'مجھے بہت تھکاوٹ ہے۔' } },
  { id: 'scared',  cat: 'body',   icon: 'heart',  say: { en: 'I am scared.', ur: 'مجھے ڈر لگ رہا ہے۔' } },
];

export const CRITICAL_IDS = new Set([...TILES, ...PHRASES].filter(p => p.critical).map(p => p.id));

// ---- pain: 0-10 scale with six faces (our own drawings) and a body-part list. Not a validated clinical
// instrument: staff must still assess the patient. The sentence is built from fixed templates, never by a model.
export const BODY_PARTS = ['head', 'face', 'neck', 'throat', 'chest', 'stomach', 'back', 'left-arm', 'right-arm', 'hand',
  'left-leg', 'right-leg', 'foot', 'other'];
const PART_TEXT = {
  en: { head: 'head', face: 'face', neck: 'neck', throat: 'throat', chest: 'chest', stomach: 'stomach', back: 'back',
    'left-arm': 'left arm', 'right-arm': 'right arm', hand: 'hand', 'left-leg': 'left leg', 'right-leg': 'right leg', foot: 'foot', other: 'another place' },
  ur: { head: 'سر', face: 'چہرہ', neck: 'گردن', throat: 'گلا', chest: 'سینہ', stomach: 'پیٹ', back: 'کمر',
    'left-arm': 'بایاں بازو', 'right-arm': 'دایاں بازو', hand: 'ہاتھ', 'left-leg': 'بائیں ٹانگ', 'right-leg': 'دائیں ٹانگ', foot: 'پاؤں', other: 'کوئی اور جگہ' },
};
export const partLabel = (part, lang) => (PART_TEXT[lang] || PART_TEXT.en)[part] || part;
export function severity(level) { return level === 0 ? 'none' : level <= 3 ? 'mild' : level <= 6 ? 'moderate' : 'severe'; }
export const faceIndex = level => Math.min(5, Math.floor(level / 2)); // 0-1 -> 0, 2-3 -> 1 ... 10 -> 5
const SEV_TEXT = { en: { none: 'no pain', mild: 'mild', moderate: 'moderate', severe: 'severe' },
  ur: { none: 'درد نہیں', mild: 'ہلکا', moderate: 'درمیانہ', severe: 'شدید' } };

export function painSentence({ level, part } = {}, lang = 'en') {
  if (!Number.isInteger(level) || level < 0 || level > 10) throw new RangeError('pain level must be a whole number from 0 to 10');
  if (part != null && !BODY_PARTS.includes(part)) throw new RangeError('unknown body part: ' + part);
  const L = lang === 'ur' ? 'ur' : 'en', sev = severity(level), w = SEV_TEXT[L][sev], p = part ? partLabel(part, L) : null;
  let text;
  if (L === 'ur') {
    text = level === 0 ? 'مجھے درد نہیں ہے۔' : `میرا درد ${level} میں سے 10 ہے (${w})۔` + (p ? ` درد ${p} میں ہے۔` : '');
  } else {
    text = level === 0 ? 'I have no pain.' : `My pain is ${level} out of 10 (${w}).` + (p ? (part === 'other' ? ' It hurts in another place.' : ` It hurts in my ${p}.`) : '');
  }
  return { text, level, part: part || null, severity: sev, critical: level >= 7 };
}

// ---- local state (recents, favourites, per-patient custom phrases). Lives only in this browser (localStorage).
export const STATE_KEY = 'dv.voice.v1';
export const LIMITS = { recents: 8, custom: 40, textLen: 120 };

const clean = s => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
export const emptyState = () => ({ custom: [], hidden: [], favs: [], recents: [] });

export function loadState(storage) {
  try {
    const raw = JSON.parse(storage.getItem(STATE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return emptyState();
    const ids = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string' && x.length <= 40) : []);
    const custom = (Array.isArray(raw.custom) ? raw.custom : []).filter(c => c && typeof c.id === 'string' && c.say && typeof c.say === 'object')
      .map(c => ({ id: c.id.slice(0, 40), cat: CATEGORIES.some(k => k.id === c.cat) ? c.cat : 'now', icon: 'speech',
        say: Object.fromEntries(LANGS.filter(l => clean(c.say[l])).map(l => [l, clean(c.say[l]).slice(0, LIMITS.textLen)])) }))
      .filter(c => Object.keys(c.say).length).slice(0, LIMITS.custom);
    return { custom, hidden: ids(raw.hidden), favs: ids(raw.favs), recents: ids(raw.recents).slice(0, LIMITS.recents) };
  } catch (e) { return emptyState(); }
}
export function saveState(storage, state) { try { storage.setItem(STATE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; } }

export const allItems = state => [...TILES, ...PHRASES.filter(p => !state.hidden.includes(p.id)), ...state.custom];
export const findItem = (state, id) => [...TILES, ...PHRASES, ...state.custom].find(p => p.id === id) || null;
// what is said for this item in this language; a custom phrase typed in one language is used for both if only one exists
export function sayText(item, lang) { return item.say[lang] || item.say.en || item.say.ur || ''; }
export const isCritical = item => !!(item && (item.critical || CRITICAL_IDS.has(item.id)));

export function pushRecent(state, id) {
  return { ...state, recents: [id, ...state.recents.filter(x => x !== id)].slice(0, LIMITS.recents) };
}
export function toggleFav(state, id) {
  return { ...state, favs: state.favs.includes(id) ? state.favs.filter(x => x !== id) : [...state.favs, id] };
}
export function addCustom(state, text, lang, cat = 'now', makeId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)) {
  const t = clean(text).slice(0, LIMITS.textLen);
  if (!t) throw new Error('empty phrase');
  if (state.custom.length >= LIMITS.custom) throw new Error('too many phrases');
  const L = LANGS.includes(lang) ? lang : 'en';
  return { ...state, custom: [...state.custom, { id: makeId(), cat, icon: 'speech', say: { [L]: t } }] };
}
export function editCustom(state, id, text, lang) {
  const t = clean(text).slice(0, LIMITS.textLen), L = LANGS.includes(lang) ? lang : 'en';
  if (!t) throw new Error('empty phrase');
  return { ...state, custom: state.custom.map(c => (c.id === id ? { ...c, say: { ...c.say, [L]: t } } : c)) };
}
export function removeItem(state, id) { // custom phrases are deleted, built-in phrases are hidden (tiles can never be hidden)
  const strip = a => a.filter(x => x !== id);
  if (state.custom.some(c => c.id === id)) return { ...state, custom: state.custom.filter(c => c.id !== id), favs: strip(state.favs), recents: strip(state.recents) };
  if (TILES.some(t => t.id === id) || !PHRASES.some(p => p.id === id)) return state;
  return { ...state, hidden: [...state.hidden, id], favs: strip(state.favs), recents: strip(state.recents) };
}
export const restoreBuiltins = state => ({ ...state, hidden: [] });

// ---- staff side: decide how loud an incoming message is. Pure, deterministic, no model.
// A board message is critical only if its text is exactly a critical built-in phrase (either language);
// a pain report is critical from level 7. The level is read from the first whole number in the sentence.
const CRIT_TEXTS = new Set([...TILES, ...PHRASES].filter(p => p.critical).flatMap(p => LANGS.map(l => p.say[l])));
export function parsePainLevel(text) {
  if (LANGS.some(l => painSentence({ level: 0 }, l).text === String(text || '').trim())) return 0; // "no pain" has no digit
  const m = String(text || '').match(/\d{1,2}/); const n = m ? +m[0] : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 10 ? n : null;
}
export function staffInfo(kind, text) {
  if (kind === 'pain') { const level = parsePainLevel(text); return { critical: level != null && level >= 7, level }; }
  if (kind === 'board') return { critical: CRIT_TEXTS.has(String(text || '').trim()), level: null };
  return { critical: false, level: null };
}

// ---- printable summary: one row per pain report, oldest first. entries = iterable of room messages
// ({id, kind, text, created_at?, acked?}). Pure so it can be unit tested; the page renders it with textContent.
export function painRows(entries) {
  const rows = [...entries].filter(e => e && e.kind === 'pain').map((e, i) => {
    const info = staffInfo('pain', e.text), at = e.created_at ? Date.parse(e.created_at) : NaN;
    return { order: Number.isFinite(e.id) ? e.id : 1e15 + i, at: Number.isFinite(at) ? at : null, level: info.level, critical: info.critical, text: e.text, acked: e.acked === true };
  });
  return rows.sort((a, b) => a.order - b.order).map(({ order, ...r }) => r);
}
