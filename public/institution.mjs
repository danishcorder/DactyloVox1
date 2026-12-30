// Institution mode MVP: pure, local-first logic (unit-testable, no DOM).
// Data lives only on the device (localStorage in institutions.html).
// The PIN is a device lock for editing, NOT account security: only a
// SHA-256 hash of the PIN is stored, never the PIN itself.
export const PROFILE_TYPES = ["care", "access"];
export const LOG_KINDS = ["need", "sos", "pain"];
const MAX_PHRASES = 100;
const MAX_LOG = 1000;

export function emptyState() {
  return { profile: { name: "", type: "care", pinHash: "" }, phrases: [], log: [] };
}

function clean(s, n) {
  return String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
}

// Defensive normalisation of anything read back from storage.
export function normalizeState(raw) {
  const st = emptyState();
  if (!raw || typeof raw !== "object") return st;
  const p = raw.profile && typeof raw.profile === "object" ? raw.profile : {};
  st.profile.name = clean(p.name, 80);
  st.profile.type = PROFILE_TYPES.includes(p.type) ? p.type : "care";
  st.profile.pinHash = /^[0-9a-f]{64}$/.test(String(p.pinHash || "")) ? String(p.pinHash) : "";
  st.phrases = (Array.isArray(raw.phrases) ? raw.phrases : [])
    .map((x) => clean(x, 160)).filter(Boolean).slice(0, MAX_PHRASES);
  st.log = (Array.isArray(raw.log) ? raw.log : [])
    .filter((e) => e && typeof e === "object" && Number.isFinite(e.at))
    .map((e) => ({
      id: clean(e.id, 64) || String(e.at),
      kind: LOG_KINDS.includes(e.kind) ? e.kind : "need",
      text: clean(e.text, 240),
      painLevel: Number.isInteger(e.painLevel) && e.painLevel >= 0 && e.painLevel <= 10 ? e.painLevel : null,
      bodyPart: clean(e.bodyPart, 60),
      at: e.at,
      ackAt: Number.isFinite(e.ackAt) && e.ackAt >= e.at ? e.ackAt : null,
    }))
    .slice(-MAX_LOG);
  return st;
}

export function isValidPin(pin) {
  return /^[0-9]{4,8}$/.test(String(pin ?? ""));
}

export async function hashPin(pin) {
  if (!isValidPin(pin)) throw new Error("PIN must be 4-8 digits");
  const bytes = new TextEncoder().encode(`dactylovox-institution-pin:${pin}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyPin(pin, pinHash) {
  if (!pinHash) return true; // no PIN set yet: editing is open until one is set
  if (!isValidPin(pin)) return false;
  return (await hashPin(pin)) === pinHash;
}

export function setProfile(state, { name, type } = {}) {
  const st = normalizeState(state);
  st.profile.name = clean(name, 80);
  st.profile.type = PROFILE_TYPES.includes(type) ? type : st.profile.type;
  return st;
}

export function addPhrase(state, text) {
  const st = normalizeState(state);
  const t = clean(text, 160);
  if (t && !st.phrases.includes(t) && st.phrases.length < MAX_PHRASES) st.phrases.push(t);
  return st;
}

export function removePhrase(state, text) {
  const st = normalizeState(state);
  st.phrases = st.phrases.filter((p) => p !== clean(text, 160));
  return st;
}

export function addLogEntry(state, { kind = "need", text = "", painLevel = null, bodyPart = "" } = {}, now = Date.now(), id = "") {
  const st = normalizeState(state);
  const entry = {
    id: clean(id, 64) || `${now}-${st.log.length}`,
    kind: LOG_KINDS.includes(kind) ? kind : "need",
    text: clean(text, 240),
    painLevel: Number.isInteger(painLevel) && painLevel >= 0 && painLevel <= 10 ? painLevel : null,
    bodyPart: clean(bodyPart, 60),
    at: now,
    ackAt: null,
  };
  if (!entry.text && entry.kind !== "sos" && entry.painLevel === null) return st;
  st.log.push(entry);
  st.log = st.log.slice(-MAX_LOG);
  return st;
}

// Acknowledge once; a second ack never overwrites the first ack time.
export function ackLogEntry(state, id, now = Date.now()) {
  const st = normalizeState(state);
  const e = st.log.find((x) => x.id === String(id));
  if (e && e.ackAt === null && now >= e.at) e.ackAt = now;
  return st;
}

export function median(nums) {
  const a = nums.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function sameLocalDay(a, b) {
  const d1 = new Date(a), d2 = new Date(b);
  return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
}

export function computeStats(log, now = Date.now()) {
  const entries = normalizeState({ log }).log;
  const today = entries.filter((e) => sameLocalDay(e.at, now));
  const ackMs = entries.filter((e) => e.ackAt !== null).map((e) => e.ackAt - e.at);
  return {
    needsToday: today.filter((e) => e.kind === "need" || e.kind === "pain").length,
    sosToday: today.filter((e) => e.kind === "sos").length,
    sosTotal: entries.filter((e) => e.kind === "sos").length,
    total: entries.length,
    unacked: entries.filter((e) => e.ackAt === null).length,
    medianAckMs: median(ackMs),
  };
}

// Export never includes the PIN hash.
export function buildExport(state, now = Date.now()) {
  const st = normalizeState(state);
  return {
    app: "DactyloVox institution log",
    exportedAt: new Date(now).toISOString(),
    profile: { name: st.profile.name, type: st.profile.type },
    phrases: st.phrases,
    stats: computeStats(st.log, now),
    log: st.log.map((e) => ({
      ...e,
      atIso: new Date(e.at).toISOString(),
      ackAtIso: e.ackAt === null ? null : new Date(e.ackAt).toISOString(),
      ackMs: e.ackAt === null ? null : e.ackAt - e.at,
    })),
  };
}
