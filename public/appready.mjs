// App-ready accessibility settings + emergency/partner card logic (pure, unit-tested).
export const SETTINGS_KEY = 'dactylovox.settings.v1';
export const EMERGENCY_KEY = 'dactylovox.emergency.v1';
export const DEFAULT_SETTINGS = { textSize: 'm', highContrast: false, nightDim: false, ttsRate: 1, pressHold: false };

const clean = (s, max = 120) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function normalizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const rate = Number(s.ttsRate);
  return {
    textSize: ['s', 'm', 'l'].includes(s.textSize) ? s.textSize : 'm',
    highContrast: s.highContrast === true,
    nightDim: s.nightDim === true,
    ttsRate: Number.isFinite(rate) ? Math.min(1.5, Math.max(0.6, rate)) : 1,
    pressHold: s.pressHold === true,
  };
}

export function normalizeEmergency(raw) {
  const e = raw && typeof raw === 'object' ? raw : {};
  return {
    name: clean(e.name, 60), condition: clean(e.condition, 120), allergies: clean(e.allergies, 120),
    contactName: clean(e.contactName, 60), contactPhone: clean(e.contactPhone, 30).replace(/[^\d+()\- ]/g, ''),
    language: clean(e.language, 40), notes: clean(e.notes, 200),
  };
}
export const emergencyFilled = (e) => Object.values(normalizeEmergency(e)).some(Boolean);

export function emergencyLines(e, lang = 'en') {
  const c = normalizeEmergency(e); const out = [];
  if (c.name) out.push((lang === 'ur' ? 'نام: ' : 'Name: ') + c.name);
  if (c.condition) out.push((lang === 'ur' ? 'حالت: ' : 'Condition: ') + c.condition);
  if (c.allergies) out.push((lang === 'ur' ? 'الرجی: ' : 'Allergies: ') + c.allergies);
  if (c.contactName || c.contactPhone) out.push((lang === 'ur' ? 'رابطہ: ' : 'Emergency contact: ') + [c.contactName, c.contactPhone].filter(Boolean).join(' '));
  if (c.language) out.push((lang === 'ur' ? 'زبان: ' : 'Language: ') + c.language);
  if (c.notes) out.push(c.notes);
  return out;
}

export const PARTNER_CARD = {
  en: ["I can't speak right now.", 'I understand you. I am not confused.', 'Please ask me yes-or-no questions, one at a time.', 'Give me time to point, tap, or sign.', 'This app helps me communicate. It does not replace a professional interpreter or medical care.'],
  ur: ['میں اس وقت بول نہیں سکتا۔', 'میں آپ کی بات سمجھتا ہوں۔ میں الجھن میں نہیں ہوں۔', 'براہ کرم مجھ سے ایک وقت میں ایک ہاں یا نہ والا سوال پوچھیں۔', 'مجھے اشارہ کرنے، چھونے یا اشارے سے بتانے کا وقت دیں۔', 'یہ ایپ میری بات چیت میں مدد کرتی ہے۔ یہ پیشہ ور مترجم یا طبی دیکھ بھال کا متبادل نہیں ہے۔'],
};

export function loadJson(storage, key, fallback) {
  try { const v = storage?.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
export function saveJson(storage, key, value) {
  try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
