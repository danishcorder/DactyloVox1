import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import * as budget from "./lib/budget.js";
import * as llm from "./lib/llm.js";
import { createRoomsRouter, roomsStoreKind } from "./lib/rooms.js";
import { securityHeaders } from "./lib/security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

function isPrivateIp(ip) {
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith("::ffff:10.") ||
    ip.startsWith("::ffff:192.168.") ||
    /^::ffff:172\.(1[6-9]|2\d|3[01])\./.test(ip)
  );
}

function clientIp(req) {
  const hops = Number.parseInt(process.env.TRUSTED_PROXY_HOPS || "0", 10) || 0;
  const xff = String(req.get("x-forwarded-for") || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (hops > 0 && xff.length >= hops) {
    return xff[xff.length - hops];
  }
  if (process.env.VERCEL) {
    const realIp = String(req.get("x-real-ip") || "").trim();
    if (realIp) return realIp;
    if (xff.length) return xff[0];
  }
  const remote = req.socket?.remoteAddress || "?";
  if (xff.length && isPrivateIp(remote)) {
    return xff[0];
  }
  return remote;
}

function llmLimiter(req, res, next) {
  const limit = Number.parseInt(process.env.RATE_LIMIT_PER_MIN || "45", 10) || 45;
  const ip = clientIp(req);
  if (budget.count("llm_min", ip, budget.minute()) > limit) {
    res.set("Retry-After", "30");
    return res.status(429).json({ detail: "Too many requests, slow down a little." });
  }
  if (budget.count("llm_day", ip, budget.day()) > budget.ipDailyCap()) {
    res.set("Retry-After", "3600");
    return res.status(429).json({ detail: "Daily limit reached for this connection. Try again tomorrow." });
  }
  next();
}

app.use((req, res, next) => {
  const hdrs = securityHeaders(process.env.CSP_REPORT_ONLY === "1");
  for (const [k, v] of Object.entries(hdrs)) {
    if (!res.getHeader(k)) res.setHeader(k, v);
  }
  if (req.path.startsWith("/api/") && !res.getHeader("Cache-Control")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

app.use("/api/transcribe", express.raw({ type: "*/*", limit: "3500000b" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  const store = roomsStoreKind();
  res.json({
    ok: true,
    llm: llm.configured(),
    model: llm.configured() ? llm.fastModel() : null,
    rooms: true,
    rooms_store: store,
    rooms_ephemeral: Boolean(process.env.VERCEL && store === "memory"),
    feedback_url: process.env.FEEDBACK_URL || "",
  });
});

app.post("/api/polish", llmLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const words = Array.isArray(body.words) ? body.words.slice(0, 20) : [];
  const lang = typeof body.lang === "string" ? body.lang : "en";
  const context = typeof body.context === "string" ? body.context.slice(0, 400) : "";
  res.json(await llm.polish(words, lang, context));
});

app.post("/api/suggest", llmLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const heard = typeof body.heard === "string" ? body.heard.trim() : "";
  if (!heard || heard.length > 400) {
    return res.status(422).json({ detail: "invalid_payload" });
  }
  const lang = typeof body.lang === "string" ? body.lang : "en";
  res.json(await llm.suggest(heard, lang));
});

app.post("/api/translate", llmLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 400) {
    return res.status(422).json({ detail: "invalid_payload" });
  }
  const to = typeof body.to === "string" ? body.to : "ur";
  res.json(await llm.translate(text, to));
});

app.post("/api/assistant", llmLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 800) {
    return res.status(422).json({ detail: "invalid_payload" });
  }
  const history = Array.isArray(body.history) ? body.history : null;
  const lang = typeof body.lang === "string" ? body.lang : "en";
  res.json(await llm.assist(message, history, lang));
});

app.post("/api/transcribe", llmLimiter, async (req, res) => {
  const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!audio.length || audio.length > 3_500_000) {
    return res.status(413).json({ detail: "audio missing or too large" });
  }
  try {
    const lang = typeof req.query.lang === "string" ? req.query.lang : "en";
    const text = await llm.transcribe(audio, req.get("content-type") || "audio/webm", lang);
    res.json({ text });
  } catch (err) {
    res.status(503).json({ detail: `transcription unavailable: ${err.message}` });
  }
});

app.use("/api", createRoomsRouter(clientIp));
app.use(express.static(path.join(__dirname, "public")));

const port = Number.parseInt(process.env.PORT || "3000", 10) || 3000;
if (!process.env.VERCEL) {
  app.listen(port, "0.0.0.0", () => {
    console.log(`DactyloVox server listening on http://0.0.0.0:${port}`);
  });
}

export default app;
