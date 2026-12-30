import { normalizeState, setProfile, addPhrase, removePhrase, addLogEntry,
  ackLogEntry, computeStats, buildExport, hashPin, verifyPin, isValidPin } from "/institution.mjs";

const KEY = "dactylovox.institution.v1";
const $ = (id) => document.getElementById(id);
let state = load();
let unlocked = !state.profile.pinHash;

function load() {
  try { return normalizeState(JSON.parse(localStorage.getItem(KEY) || "null")); }
  catch { return normalizeState(null); }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function fmtMs(ms) {
  if (ms === null) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? s + "s" : Math.floor(s / 60) + "m " + (s % 60) + "s";
}

function render() {
  const st = computeStats(state.log);
  $("stNeeds").textContent = String(st.needsToday);
  $("stSos").textContent = String(st.sosToday);
  $("stUnacked").textContent = String(st.unacked);
  $("stMedian").textContent = fmtMs(st.medianAckMs);
  $("profileSummary").textContent = state.profile.name
    ? state.profile.name + " · " + (state.profile.type === "care" ? "Care ward" : "Access branch")
    : "No profile set yet.";
  $("profName").value = state.profile.name;
  $("profType").value = state.profile.type;
  const locked = Boolean(state.profile.pinHash) && !unlocked;
  $("lockMsg").textContent = !state.profile.pinHash
    ? "No PIN set: editing is open. Set a PIN to lock profile/phrase editing on this device."
    : locked ? "Editing is locked. Enter the PIN and tap Unlock editing."
    : "Editing unlocked for this visit.";
  for (const id of ["phraseBtn", "profBtn", "setPinBtn"]) $(id).disabled = locked;
  $("phraseText").disabled = locked; $("profName").disabled = locked; $("profType").disabled = locked;

  const pl = $("phraseList"); pl.replaceChildren();
  if (!state.phrases.length) pl.append(el("li", "No custom phrases yet.", "mut"));
  for (const phrase of state.phrases) {
    const li = el("li");
    const txt = el("span", phrase, "txt"); txt.dir = "auto";
    const log = el("button", "Log need"); log.type = "button";
    log.addEventListener("click", () => {
      state = addLogEntry(state, { kind: "need", text: phrase }, Date.now(),
        Date.now() + "-" + Math.random().toString(36).slice(2, 8));
      save(); render();
    });
    const del = el("button", "Delete"); del.type = "button"; del.disabled = locked;
    del.addEventListener("click", () => { state = removePhrase(state, phrase); save(); render(); });
    const btns = el("span"); btns.append(log, del);
    li.append(txt, btns); pl.append(li);
  }

  const ll = $("logList"); ll.replaceChildren();
  if (!state.log.length) ll.append(el("li", "Nothing logged yet.", "mut"));
  for (const e of [...state.log].reverse()) {
    const li = el("li");
    const left = el("span", undefined, "txt");
    const detail = [e.text, e.painLevel !== null ? "pain " + e.painLevel + "/10" : "", e.bodyPart]
      .filter(Boolean).join(" · ");
    left.append(el("span", e.kind, "tag" + (e.kind === "sos" ? " sos" : "")),
      document.createTextNode(" " + (detail || "(no detail)") + " — " +
        new Date(e.at).toLocaleString()));
    li.append(left);
    if (e.ackAt !== null) {
      li.append(el("span", "Acked in " + fmtMs(e.ackAt - e.at), "ack"));
    } else {
      const ack = el("button", "Acknowledge"); ack.type = "button";
      ack.addEventListener("click", () => { state = ackLogEntry(state, e.id); save(); render(); });
      li.append(ack);
    }
    ll.append(li);
  }
}

$("logBtn").addEventListener("click", () => {
  const kind = $("logKind").value;
  const painRaw = $("logPain").value.trim();
  const painLevel = kind === "pain" && painRaw !== "" ? Number(painRaw) : null;
  const before = state.log.length;
  state = addLogEntry(state, { kind, text: $("logText").value, painLevel,
    bodyPart: kind === "pain" ? $("logPart").value : "" }, Date.now(),
    Date.now() + "-" + Math.random().toString(36).slice(2, 8));
  $("logMsg").textContent = state.log.length > before ? "Logged." : "Add some text (or a pain level) first.";
  if (state.log.length > before) { $("logText").value = ""; $("logPain").value = ""; $("logPart").value = ""; }
  save(); render();
});
$("sosBtn").addEventListener("click", () => {
  state = addLogEntry(state, { kind: "sos", text: $("logText").value || "SOS — help needed" },
    Date.now(), Date.now() + "-" + Math.random().toString(36).slice(2, 8));
  $("logMsg").textContent = "SOS logged on this device. It does not call anyone — follow your escalation process.";
  save(); render();
});
$("phraseBtn").addEventListener("click", () => {
  state = addPhrase(state, $("phraseText").value); $("phraseText").value = ""; save(); render();
});
$("profBtn").addEventListener("click", () => {
  state = setProfile(state, { name: $("profName").value, type: $("profType").value });
  save(); render();
});
$("unlockBtn").addEventListener("click", async () => {
  unlocked = await verifyPin($("pinInput").value, state.profile.pinHash);
  $("pinInput").value = ""; render();
  if (!unlocked) $("lockMsg").textContent = "Wrong PIN. Editing stays locked.";
});
$("setPinBtn").addEventListener("click", async () => {
  const pin = $("pinInput").value;
  if (!isValidPin(pin)) { $("lockMsg").textContent = "PIN must be 4–8 digits."; return; }
  state.profile.pinHash = await hashPin(pin);
  unlocked = true; $("pinInput").value = ""; save(); render();
});
$("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(buildExport(state), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dactylovox-institution-log.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
render();
