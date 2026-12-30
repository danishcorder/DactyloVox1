import { allowGroqCall } from "./budget.js";

const GROQ = "https://api.groq.com/openai/v1";
const LANG = { en: "English", ur: "Urdu" };
const ADJ = new Set([
  "good", "tired", "hungry", "thirsty", "happy", "sad",
  "fine", "ready", "sick", "cold", "hot",
]);
const CRITICAL = new Set([
  "pain", "help", "doctor", "nurse", "medicine",
  "emergency", "sos", "toilet", "washroom", "breathe", "cannot breathe",
]);
const UR = {
  hello: "السلام علیکم",
  yes: "جی ہاں",
  no: "نہیں",
  good: "اچھا",
  water: "پانی",
  help: "مدد",
  please: "براہ کرم",
  "thank you": "شکریہ",
  i: "میں",
  "i love you": "مجھے آپ سے محبت ہے",
  peace: "سلامتی",
  food: "کھانا",
  lunch: "دوپہر کا کھانا",
  washroom: "بیت الخلا",
  toilet: "بیت الخلا",
  doctor: "ڈاکٹر",
  medicine: "دوا",
  "call me": "مجھے فون کریں",
  pain: "درد",
  nurse: "نرس",
  emergency: "ایمرجنسی",
  wait: "انتظار کریں",
  "please wait.": "براہ کرم رکیں۔",
  "yes.": "جی ہاں۔",
  "no.": "نہیں۔",
  "please say it again.": "براہ کرم دوبارہ کہیں۔",
  "please speak slower.": "براہ کرم آہستہ بولیں۔",
  "please write it.": "براہ کرم لکھ دیں۔",
  "i am deaf. please write or type.": "میں بہرا ہوں۔ براہ کرم لکھیں۔",
  "i understand.": "میں سمجھ گیا۔",
  "one moment please.": "براہ کرم ایک لمحہ رکیں۔",
  "thank you.": "شکریہ۔",
  "i need water.": "مجھے پانی چاہیے۔",
  "i would like lunch.": "مجھے دوپہر کا کھانا چاہیے۔",
  "i need to go to the washroom.": "مجھے بیت الخلا جانا ہے۔",
  "i need my medicine.": "مجھے میری دوا چاہیے۔",
  "i am in pain.": "مجھے درد ہے۔",
  "i need help.": "مجھے مدد چاہیے۔",
};
const EN_FROM_UR = Object.fromEntries(Object.entries(UR).map(([en, ur]) => [ur, en]));

export function fastModel() {
  return process.env.GROQ_MODEL || "openai/gpt-oss-20b";
}

export function smartModel() {
  return process.env.GROQ_MODEL_SMART || "openai/gpt-oss-120b";
}

export function configured() {
  return Boolean(process.env.GROQ_API_KEY);
}

export async function chat(messages, { smart = false, maxTokens = 700, jsonMode = false, temperature = 0.3 } = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;

  const order = smart ? [smartModel(), fastModel()] : [fastModel(), smartModel()];
  for (const model of order) {
    const body = {
      model,
      messages,
      max_completion_tokens: maxTokens,
      temperature,
    };
    if (jsonMode) {
      body.response_format = { type: "json_object" };
    }
    const variants = model.includes("gpt-oss")
      ? [{ ...body, reasoning_effort: "low" }, body]
      : [body];

    for (let i = 0; i < variants.length; i++) {
      if (!(await allowGroqCall())) return null;
      try {
        const res = await fetch(`${GROQ}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(variants[i]),
          signal: AbortSignal.timeout(12000),
        });
        if (res.status === 400 && variants.length > 1 && i === 0) {
          continue;
        }
        if (!res.ok) break;
        const data = await res.json();
        const txt = (data?.choices?.[0]?.message?.content || "").trim();
        if (txt) return txt;
      } catch {
        break;
      }
    }
  }
  return null;
}

function extractJson(txt) {
  if (!txt) return null;
  try {
    const m = txt.match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : null;
  } catch {
    return null;
  }
}

function clean(s, n = 220) {
  const lines = String(s || "").trim().split(/\r?\n/);
  if (!lines.length || !lines[0]) return "";
  return lines[0].trim().replace(/^["“”']+|["“”']+$/g, "").trim().slice(0, n);
}

export function polishFallback(words, lang = "en") {
  const ws = words.map((w) => String(w).trim()).filter(Boolean);
  if (!ws.length) return "";
  if (lang === "ur") {
    return ws.map((w) => UR[w.toLowerCase()] || w).join(" ") + "۔";
  }
  const out = ws.map((w) => (w.toLowerCase() === "i" ? "I" : w.toLowerCase()));
  if (out.length > 1 && out[0] === "I" && ADJ.has(out[1])) {
    out.splice(1, 0, "am");
  }
  let s = out.join(" ");
  s = s[0].toUpperCase() + s.slice(1);
  return /[.!?]$/.test(s) ? s : s + ".";
}

export async function polish(words, lang = "en", context = "") {
  const cleaned = (Array.isArray(words) ? words : [])
    .map((w) => String(w))
    .filter((w) => w.trim())
    .slice(0, 20);

  if (cleaned.some((w) => CRITICAL.has(w.trim().toLowerCase()))) {
    return { sentence: polishFallback(cleaned, lang), engine: "verbatim" };
  }

  const sysP =
    "You are the voice of a person who communicates with hand-gesture keywords. Turn the keywords into ONE " +
    `short, natural, first-person sentence in ${LANG[lang] || "English"}. If the other person's last message ` +
    "is given, make the sentence a fitting reply to it. Use only the meaning of the keywords: never add names, " +
    "numbers, places or facts. Output the sentence only, no quotes.";
  const user =
    "Keywords: " +
    cleaned.join(", ") +
    (context ? `\nOther person said: ${String(context).slice(0, 300)}` : "");

  const txt = cleaned.length
    ? await chat(
        [
          { role: "system", content: sysP },
          { role: "user", content: user },
        ],
        { maxTokens: 300 }
      )
    : null;

  const s = clean(txt);
  if (s) return { sentence: s, engine: "groq" };
  return { sentence: polishFallback(cleaned, lang), engine: "rules" };
}

export function suggestFallback(heard, lang = "en") {
  const h = String(heard || "").toLowerCase();
  const qWords = new Set(["do", "are", "is", "can", "will", "did", "would", "how", "what", "where", "when", "who"]);
  const first = h.split(" ")[0];
  if (lang === "ur") {
    return h.includes("?") || String(heard).includes("؟")
      ? ["جی ہاں", "نہیں", "براہ کرم انتظار کریں"]
      : ["شکریہ", "ٹھیک ہے", "مجھے مدد چاہیے"];
  }
  if (h.includes("?") || qWords.has(first)) {
    return ["Yes.", "No.", "Please wait a moment."];
  }
  return ["Thank you.", "Okay.", "I need some help, please."];
}

export async function suggest(heard, lang = "en") {
  const sysP =
    "A person with limited speech replies by tapping short phrases. Given what the other person just said, " +
    `write 3 distinct, very short (max 7 words), polite replies in ${LANG[lang] || "English"}. ` +
    'Return JSON only: {"replies": ["...", "...", "..."]}';

  const txt = await chat(
    [
      { role: "system", content: sysP },
      { role: "user", content: String(heard || "").slice(0, 400) },
    ],
    { jsonMode: true, maxTokens: 400 }
  );
  const d = extractJson(txt);
  const reps = (Array.isArray(d?.replies) ? d.replies : [])
    .filter((x) => typeof x === "string")
    .map((x) => clean(x, 80))
    .filter(Boolean)
    .slice(0, 3);

  if (reps.length >= 2) {
    return { replies: reps, engine: "groq" };
  }
  return { replies: suggestFallback(heard, lang), engine: "rules" };
}

export async function translate(text, to = "ur") {
  const src = String(text || "").trim().slice(0, 400);
  const txt = await chat(
    [
      { role: "system", content: `Translate to ${LANG[to] || "English"}. Output only the translation.` },
      { role: "user", content: src },
    ],
    { maxTokens: 400 }
  );
  if (txt) {
    return {
      text: clean(txt, 400) || src,
      engine: "groq",
    };
  }
  const key = src.toLowerCase();
  const fallback =
    to === "ur"
      ? UR[key] || UR[key.replace(/[.!?]+$/, "")] || ""
      : EN_FROM_UR[src] || EN_FROM_UR[src.replace(/[۔!?]+$/, "")] || "";
  return {
    text: fallback ? (to === "en" ? fallback.charAt(0).toUpperCase() + fallback.slice(1) : fallback) : src,
    engine: fallback ? "rules" : "none",
  };
}

const COACH_HELP =
  "Tips: keep your whole hand in frame with good light, teach each word with 30 samples while slowly " +
  "rotating the sign a little, make signs clearly different from each other, and re-teach any sign that " +
  "gets confused. Start with everyday words like water, help, pain, doctor and thank you.";

export async function assist(message, history = null, lang = "en") {
  const msgs = [
    {
      role: "system",
      content:
        "You are the DactyloVox coach for people with hearing or speech disabilities and their helpers. DactyloVox reads " +
        "hand shapes with a webcam, lets users teach new signs with ~30 samples, builds sentences with AI and speaks them " +
        "in English or Urdu. Give short, warm, practical answers (max 120 words): which phrases to teach first, practice " +
        `plans, how to make signs more distinct, accessibility tips. Reply in ${LANG[lang] || "English"}.`,
    },
  ];
  for (const h of (Array.isArray(history) ? history : []).slice(-8)) {
    if (h && (h.role === "user" || h.role === "assistant")) {
      msgs.push({ role: h.role, content: String(h.content || "").slice(0, 600) });
    }
  }
  msgs.push({ role: "user", content: String(message || "") });

  const txt = await chat(msgs, { smart: true, maxTokens: 900, temperature: 0.5 });
  return txt ? { reply: txt, engine: "groq" } : { reply: COACH_HELP, engine: "rules" };
}

export async function transcribe(audioBuffer, contentType = "audio/webm", lang = "en") {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY not set");
  if (!(await allowGroqCall())) throw new Error("daily budget reached");

  const ext = contentType.includes("mp4")
    ? "mp4"
    : contentType.includes("ogg")
      ? "ogg"
      : contentType.includes("wav")
        ? "wav"
        : "webm";

  const form = new FormData();
  form.append("file", new Blob([audioBuffer], { type: contentType }), `audio.${ext}`);
  form.append("model", "whisper-large-v3-turbo");
  form.append("language", String(lang || "en").slice(0, 2));
  form.append("response_format", "json");
  form.append("temperature", "0");

  const res = await fetch(`${GROQ}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    throw new Error(`Groq transcription failed (${res.status})`);
  }
  const data = await res.json();
  return String(data?.text || "").trim();
}
