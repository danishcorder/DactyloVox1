import crypto from "node:crypto";
import express from "express";
import { count, minute } from "./budget.js";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LEN = 6;
const ROOM_TTL_HOURS = 12;
const ONLINE_SECS = 15;
const LIVE_FRESH_SECS = 20;
const MAX_TEXT = 400;
const VALID_LANGS = new Set(["en", "ur"]);
const VALID_ROLES = new Set(["signer", "hearing"]);
const VALID_KINDS = new Set(["sentence", "word", "caption", "reply", "sos", "ack", "board", "pain"]);
const ROLE_KINDS = {
  signer: new Set(["word", "sentence", "reply", "sos", "board", "pain"]),
  hearing: new Set(["caption", "ack"]),
};
const CTRL_RE = /[\x00-\x08\x0b-\x1f\x7f\u2028\u2029]/g;

class RoomError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function cleanText(s) {
  return String(s || "").replace(CTRL_RE, " ").replace(/\s+/g, " ").trim();
}

function newCode() {
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) {
    out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  return out;
}

function newToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

function otherRole(role) {
  return role === "signer" ? "hearing" : "signer";
}

class MemoryRepo {
  constructor() {
    this.rooms = new Map();
    this.members = new Map();
    this.messages = new Map();
    this.live = new Map();
    this.nextId = 0;
  }

  nowSec() {
    return Date.now() / 1000;
  }

  auth(code, th, { touch = true, allowPending = false } = {}) {
    const m = this.members.get(th);
    const room = this.rooms.get(code);
    if (!m || m.room !== code || !room) {
      throw new RoomError(401, "invalid_token");
    }
    if (room.expires <= this.nowSec()) {
      throw new RoomError(410, "room_expired");
    }
    if (m.status !== "active" && !allowPending) {
      throw new RoomError(403, m.status === "pending" ? "pending_approval" : "rejected");
    }
    if (touch) {
      m.lastSeen = this.nowSec();
    }
    return m;
  }

  drop(code) {
    this.rooms.delete(code);
    this.messages.delete(code);
    for (const k of this.live.keys()) {
      if (k.startsWith(code + ":")) this.live.delete(k);
    }
    for (const [t, m] of this.members.entries()) {
      if (m.room === code) this.members.delete(t);
    }
  }

  purgeExpired() {
    const now = this.nowSec();
    let n = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (room.expires <= now) {
        this.drop(code);
        n++;
      }
    }
    return n;
  }

  createRoom(code, tokenHash, role, lang) {
    const existing = this.rooms.get(code);
    if (existing) {
      if (existing.expires <= this.nowSec()) this.drop(code);
      else return false;
    }
    const now = this.nowSec();
    this.rooms.set(code, { created: now, expires: now + ROOM_TTL_HOURS * 3600 });
    this.messages.set(code, []);
    this.members.set(tokenHash, {
      room: code,
      role,
      lang,
      lastSeen: now,
      delivered: 0,
      seen: 0,
      status: "active",
    });
    return true;
  }

  joinRoom(code, tokenHash, lang) {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError(404, "room_not_found");
    if (room.expires <= this.nowSec()) throw new RoomError(410, "room_expired");

    const ms = [...this.members.values()].filter((m) => m.room === code && m.status !== "rejected");
    if (ms.length >= 2) throw new RoomError(409, "room_full");

    const active = ms.filter((m) => m.status === "active");
    const role = ms.length ? otherRole(ms[0].role) : "signer";
    const status = active.length ? "pending" : "active";
    const now = this.nowSec();
    const online = Boolean(active.length && now - active[0].lastSeen <= ONLINE_SECS);

    this.members.set(tokenHash, {
      room: code,
      role,
      lang,
      lastSeen: now,
      delivered: 0,
      seen: 0,
      status,
    });
    return { role, peer_online: online, status };
  }

  decide(code, tokenHash, accept) {
    this.auth(code, tokenHash);
    const pend = [...this.members.values()].find((m) => m.room === code && m.status === "pending");
    if (!pend) throw new RoomError(404, "no_pending");
    pend.status = accept ? "active" : "rejected";
    return accept ? "accepted" : "rejected";
  }

  addMessage(code, tokenHash, kind, text, lang, clientId) {
    const me = this.auth(code, tokenHash);
    if (!ROLE_KINDS[me.role]?.has(kind)) {
      throw new RoomError(403, "kind_not_allowed");
    }
    const list = this.messages.get(code) || [];
    const existing = list.find((m) => m.client_id === clientId);
    if (existing) return existing.id;

    this.nextId += 1;
    list.push({
      id: this.nextId,
      role: me.role,
      kind,
      text,
      lang,
      client_id: clientId,
      created_at: new Date().toISOString(),
    });
    if (list.length > 500) {
      list.splice(0, list.length - 500);
    }
    return this.nextId;
  }

  poll(code, tokenHash, after = 0, seen = 0, limit = 100) {
    const me = this.auth(code, tokenHash, { touch: false, allowPending: true });
    if (me.status === "rejected") throw new RoomError(403, "rejected");
    const now = this.nowSec();
    if (me.status === "pending") {
      me.lastSeen = now;
      return {
        status: "pending",
        messages: [],
        live: {},
        peer_online: false,
        peer_cursor: { delivered: 0, seen: 0 },
        role: me.role,
        server_time: new Date().toISOString(),
      };
    }

    const msgs = this.messages.get(code) || [];
    const mx = msgs.length ? msgs[msgs.length - 1].id : 0;
    me.lastSeen = now;
    me.delivered = Math.max(me.delivered, Math.min(after, mx));
    me.seen = Math.max(me.seen, Math.min(seen, mx));

    let peer = null;
    let pendingJoin = false;
    for (const [t, m] of this.members.entries()) {
      if (m.room !== code) continue;
      if (m.status === "pending") pendingJoin = true;
      if (t !== tokenHash && m.status === "active") peer = m;
    }

    const live = {};
    for (const [k, v] of this.live.entries()) {
      if (k.startsWith(code + ":") && v.text && now - v.at <= LIVE_FRESH_SECS) {
        const role = k.slice(code.length + 1);
        live[role] = v.text;
      }
    }

    return {
      status: "active",
      pending_join: pendingJoin,
      messages: msgs.filter((m) => m.id > after).slice(0, limit),
      live,
      peer_online: Boolean(peer && now - peer.lastSeen <= ONLINE_SECS),
      peer_cursor: {
        delivered: peer ? peer.delivered : 0,
        seen: peer ? peer.seen : 0,
      },
      role: me.role,
      server_time: new Date().toISOString(),
    };
  }

  setLive(code, tokenHash, text) {
    const me = this.auth(code, tokenHash);
    this.live.set(`${code}:${me.role}`, { text, at: this.nowSec() });
  }

  leave(code, tokenHash) {
    this.auth(code, tokenHash, { touch: false, allowPending: true });
    this.members.delete(tokenHash);
    const anyLeft = [...this.members.values()].some((m) => m.room === code);
    if (!anyLeft) this.drop(code);
  }

  deleteRoom(code, tokenHash) {
    this.auth(code, tokenHash, { touch: false });
    this.drop(code);
  }
}

export function createRoomsRouter(getClientIp) {
  const router = express.Router();
  const repo = new MemoryRepo();
  const hits = new Map();
  let lastPurgeAt = 0;
  setInterval(() => repo.purgeExpired(), 5 * 60 * 1000).unref();

  const LIMITS = {
    create: ["ROOMS_CREATE_PER_MIN", 60],
    poll: ["ROOMS_POLL_PER_MIN", 180],
    msg: ["ROOMS_MSG_PER_MIN", 120],
    live: ["ROOMS_LIVE_PER_MIN", 240],
  };

  function rateLimit(bucket, by = "token") {
    const [envName, def] = LIMITS[bucket];
    return (req, res, next) => {
      const parsed = Number.parseInt(process.env[envName] ?? "", 10);
      const perMin = Number.isFinite(parsed) ? parsed : def;
      if (by === "ip") {
        if (count("rooms_" + bucket, getClientIp(req), minute()) > perMin) {
          res.set("Retry-After", "30");
          return res.status(429).json({ detail: "rate_limited" });
        }
        return next();
      }
      const key = req.get("x-member-token") || getClientIp(req);
      const mapKey = `${bucket}\0${key}`;
      const now = Date.now() / 1000;
      let q = hits.get(mapKey);
      if (!q) {
        q = [];
        hits.set(mapKey, q);
      }
      while (q.length && now - q[0] > 60) q.shift();
      if (q.length >= perMin) {
        res.set("Retry-After", String(Math.max(1, Math.floor(60 - (now - q[0])))));
        return res.status(429).json({ detail: "rate_limited" });
      }
      q.push(now);
      if (hits.size > 20000) {
        for (const [k, v] of hits.entries()) {
          if (!v.length || now - v[v.length - 1] > 60) hits.delete(k);
        }
      }
      next();
    };
  }

  function maybePurge(force = false) {
    const now = Date.now() / 1000;
    if (!force && now - lastPurgeAt < 60) return;
    lastPurgeAt = now;
    repo.purgeExpired();
  }

  function normCode(raw) {
    const c = String(raw || "").trim().toUpperCase();
    if (c.length !== CODE_LEN || [...c].some((ch) => !ALPHABET.includes(ch))) {
      throw new RoomError(404, "room_not_found");
    }
    return c;
  }

  function normLang(raw) {
    const s = String(raw ?? "en").trim().toLowerCase();
    if (!s || s === "en" || s.startsWith("en-") || s.startsWith("en_")) return "en";
    if (s === "ur" || s.startsWith("ur-") || s.startsWith("ur_")) return "ur";
    return s;
  }

  function normRole(raw) {
    return String(raw ?? "signer").trim().toLowerCase();
  }

  function memberHash(req) {
    const tok = req.get("x-member-token");
    if (!tok || tok.length > 128) {
      throw new RoomError(401, "missing_token");
    }
    return hashToken(tok);
  }

  function handle(fn) {
    return (req, res) => {
      try {
        fn(req, res);
      } catch (err) {
        if (err instanceof RoomError) {
          return res.status(err.status).json({ detail: err.code });
        }
        console.error("rooms backend failure", err);
        return res.status(503).json({ detail: "db_unavailable" });
      }
    };
  }

  router.post(
    "/rooms",
    rateLimit("create", "ip"),
    handle((req, res) => {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const role = normRole(body.role);
      const lang = normLang(body.lang);
      if (!VALID_ROLES.has(role) || !VALID_LANGS.has(lang)) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      maybePurge(true);
      const token = newToken();
      const th = hashToken(token);
      for (let i = 0; i < 8; i++) {
        const code = newCode();
        if (repo.createRoom(code, th, role, lang)) {
          return res.json({ code, token, role, ttl_hours: ROOM_TTL_HOURS });
        }
      }
      return res.status(503).json({ detail: "no_free_code" });
    })
  );

  router.post(
    "/rooms/:code/decision",
    rateLimit("msg"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (typeof body.accept !== "boolean") {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      const result = repo.decide(code, th, body.accept);
      res.json({ result });
    })
  );

  router.post(
    "/rooms/:code/join",
    rateLimit("create", "ip"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const lang = normLang(body.lang);
      if (!VALID_LANGS.has(lang)) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      maybePurge(true);
      const token = newToken();
      const r = repo.joinRoom(code, hashToken(token), lang);
      res.json({ token, role: r.role, peer_online: r.peer_online, code, status: r.status });
    })
  );

  router.post(
    "/rooms/:code/messages",
    rateLimit("msg"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const kind = body.kind;
      const lang = normLang(body.lang);
      const clientId = String(body.client_id || "");
      const text = cleanText(body.text);
      if (
        !VALID_KINDS.has(kind) ||
        !VALID_LANGS.has(lang) ||
        !text ||
        text.length > MAX_TEXT ||
        !/^[A-Za-z0-9_-]{8,64}$/.test(clientId)
      ) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      const id = repo.addMessage(code, th, kind, text, lang, clientId);
      res.json({ id });
    })
  );

  router.get(
    "/rooms/:code/poll",
    rateLimit("poll"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const after = Math.max(0, Number.parseInt(String(req.query.after ?? "0"), 10) || 0);
      const seen = Math.max(0, Number.parseInt(String(req.query.seen ?? "0"), 10) || 0);
      maybePurge(false);
      res.json(repo.poll(code, th, after, seen));
    })
  );

  router.put(
    "/rooms/:code/live",
    rateLimit("live"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (typeof body.text !== "string" || body.text.length > MAX_TEXT) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      repo.setLive(code, th, cleanText(body.text));
      res.json({ ok: true });
    })
  );

  router.post(
    "/rooms/:code/leave",
    rateLimit("msg"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      repo.leave(code, th);
      res.json({ ok: true });
    })
  );

  router.delete(
    "/rooms/:code",
    rateLimit("msg"),
    handle((req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      repo.deleteRoom(code, th);
      res.json({ ok: true });
    })
  );

  router.get("/cron/cleanup", (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      return res.status(503).json({ detail: "cron_disabled" });
    }
    const expected = Buffer.from(`Bearer ${secret}`, "utf8");
    const got = Buffer.from(req.get("authorization") || "", "utf8");
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) {
      return res.status(401).json({ detail: "unauthorized" });
    }
    res.json({ deleted: repo.purgeExpired() });
  });

  return router;
}
