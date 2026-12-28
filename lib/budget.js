const mem = new Map();

export function reset() {
  mem.clear();
}

export function count(bucket, key, win) {
  if (mem.size > 50000) {
    mem.clear();
  }
  const k = `${bucket}\0${key}\0${win}`;
  const n = (mem.get(k) || 0) + 1;
  mem.set(k, n);
  return n;
}

export function minute() {
  return Math.floor(Date.now() / 60000);
}

export function day() {
  return Math.floor(Date.now() / 86400000);
}

function intEnv(name, fallback) {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? v : fallback;
}

export function groqDailyCap() {
  return intEnv("GROQ_DAILY_CAP", 1500);
}

export function ipDailyCap() {
  return intEnv("LLM_IP_DAILY", 300);
}

export function allowGroqCall() {
  const cap = groqDailyCap();
  if (cap <= 0) return false;
  return count("groq_day", "all", day()) <= cap;
}
