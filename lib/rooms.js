import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import pg from "pg";
import { count, minute } from "./budget.js";

const { Pool } = pg;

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
const DEFAULT_STORE_FILE = path.join(os.tmpdir(), "dactylovox-rooms.json");

export function getDatabaseUrl() {
  return String(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.NEON_DATABASE_URL ||
      ""
  ).trim();
}

export function roomsStoreKind() {
  return getDatabaseUrl() ? "postgres" : "memory";
}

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

export class MemoryRepo {
  constructor({ filePath = DEFAULT_STORE_FILE } = {}) {
    this.filePath = filePath;
    this.rooms = new Map();
    this.members = new Map();
    this.messages = new Map();
    this.live = new Map();
    this.nextId = 0;
    this._load();
  }

  nowSec() {
    return Date.now() / 1000;
  }

  _load() {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      const now = this.nowSec();
      const validCodes = new Set();
      if (Array.isArray(raw.rooms)) {
        for (const [code, room] of raw.rooms) {
          if (room && typeof room.expires === "number" && room.expires > now) {
            this.rooms.set(code, room);
            validCodes.add(code);
          }
        }
      }
      if (Array.isArray(raw.members)) {
        for (const [th, member] of raw.members) {
          if (member && validCodes.has(member.room)) {
            this.members.set(th, member);
          }
        }
      }
      if (Array.isArray(raw.messages)) {
        for (const [code, list] of raw.messages) {
          if (validCodes.has(code) && Array.isArray(list)) {
            this.messages.set(code, list);
          }
        }
      }
      if (Array.isArray(raw.live)) {
        for (const [k, v] of raw.live) {
          const code = String(k).split(":")[0];
          if (validCodes.has(code) && v) {
            this.live.set(k, v);
          }
        }
      }
      if (typeof raw.nextId === "number" && Number.isFinite(raw.nextId)) {
        this.nextId = raw.nextId;
      }
    } catch {
      // Ignore corrupt or unreadable local snapshot
    }
  }

  _save() {
    if (!this.filePath) return;
    try {
      const payload = JSON.stringify({
        rooms: [...this.rooms.entries()],
        members: [...this.members.entries()],
        messages: [...this.messages.entries()],
        live: [...this.live.entries()],
        nextId: this.nextId,
      });
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, payload, "utf8");
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Best-effort snapshot persistence
    }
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
    if (n > 0) this._save();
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
    this._save();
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
    this._save();
    return { role, peer_online: online, status };
  }

  decide(code, tokenHash, accept) {
    this.auth(code, tokenHash);
    const pend = [...this.members.values()].find((m) => m.room === code && m.status === "pending");
    if (!pend) throw new RoomError(404, "no_pending");
    pend.status = accept ? "active" : "rejected";
    this._save();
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
    this._save();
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
    this._save();
  }

  leave(code, tokenHash) {
    this.auth(code, tokenHash, { touch: false, allowPending: true });
    this.members.delete(tokenHash);
    const anyLeft = [...this.members.values()].some((m) => m.room === code);
    if (!anyLeft) this.drop(code);
    this._save();
  }

  deleteRoom(code, tokenHash) {
    this.auth(code, tokenHash, { touch: false });
    this.drop(code);
    this._save();
  }
}

export class PgRepo {
  constructor(connectionString) {
    let isLocal = false;
    let disableSsl = false;
    try {
      const u = new URL(connectionString);
      isLocal = u.hostname === "localhost" || u.hostname === "127.0.0.1";
      disableSsl = u.searchParams.get("sslmode") === "disable";
    } catch {
      // Fall back to SSL enabled for hosted Postgres strings
    }
    this.pool = new Pool({
      connectionString,
      ssl: isLocal || disableSsl ? false : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 5 : 10,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
    });
    this.schemaReady = false;
    this.schemaPromise = null;
  }

  async ensureSchema() {
    if (this.schemaReady) return;
    if (!this.schemaPromise) {
      this.schemaPromise = (async () => {
        const client = await this.pool.connect();
        try {
          await client.query(`
            CREATE TABLE IF NOT EXISTS rooms (
              code TEXT PRIMARY KEY,
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              expires_at TIMESTAMPTZ NOT NULL
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS room_members (
              token_hash TEXT PRIMARY KEY,
              room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
              role TEXT NOT NULL,
              lang TEXT NOT NULL DEFAULT 'en',
              last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              delivered BIGINT NOT NULL DEFAULT 0,
              seen BIGINT NOT NULL DEFAULT 0,
              status TEXT NOT NULL DEFAULT 'active'
            )
          `);
          await client.query(`ALTER TABLE room_members ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`);
          await client.query(`ALTER TABLE room_members ADD COLUMN IF NOT EXISTS delivered BIGINT NOT NULL DEFAULT 0`);
          await client.query(`ALTER TABLE room_members ADD COLUMN IF NOT EXISTS seen BIGINT NOT NULL DEFAULT 0`);
          await client.query(`ALTER TABLE room_members ADD COLUMN IF NOT EXISTS lang TEXT NOT NULL DEFAULT 'en'`);
          await client.query(`ALTER TABLE room_members ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
          await client.query(`
            CREATE TABLE IF NOT EXISTS room_messages (
              id BIGSERIAL PRIMARY KEY,
              room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
              role TEXT NOT NULL,
              kind TEXT NOT NULL,
              text TEXT NOT NULL,
              lang TEXT NOT NULL DEFAULT 'en',
              client_id TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              UNIQUE (room_code, client_id)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS room_live (
              room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
              role TEXT NOT NULL,
              text TEXT NOT NULL DEFAULT '',
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              PRIMARY KEY (room_code, role)
            )
          `);
          await client.query(`CREATE INDEX IF NOT EXISTS idx_room_members_room ON room_members(room_code)`);
          await client.query(`CREATE INDEX IF NOT EXISTS idx_room_messages_room_id ON room_messages(room_code, id)`);
          await client.query(`CREATE INDEX IF NOT EXISTS idx_rooms_expires ON rooms(expires_at)`);
          this.schemaReady = true;
        } finally {
          client.release();
        }
      })().catch((err) => {
        this.schemaPromise = null;
        throw err;
      });
    }
    await this.schemaPromise;
  }

  async _withTx(fn) {
    await this.ensureSchema();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const out = await fn(client);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async _auth(q, code, th, { touch = true, allowPending = false } = {}) {
    const r = await q.query(
      `SELECT m.token_hash, m.room_code, m.role, m.lang, m.status, m.delivered, m.seen,
              (r.expires_at <= NOW()) AS expired
       FROM room_members m
       JOIN rooms r ON r.code = m.room_code
       WHERE m.token_hash = $1`,
      [th]
    );
    const m = r.rows[0];
    if (!m || m.room_code !== code) {
      throw new RoomError(401, "invalid_token");
    }
    if (m.expired) {
      throw new RoomError(410, "room_expired");
    }
    if (m.status !== "active" && !allowPending) {
      throw new RoomError(403, m.status === "pending" ? "pending_approval" : "rejected");
    }
    if (touch) {
      await q.query(`UPDATE room_members SET last_seen = NOW() WHERE token_hash = $1`, [th]);
    }
    return m;
  }

  async purgeExpired() {
    await this.ensureSchema();
    const r = await this.pool.query(`DELETE FROM rooms WHERE expires_at <= NOW()`);
    return r.rowCount || 0;
  }

  async createRoom(code, tokenHash, role, lang) {
    return this._withTx(async (client) => {
      await client.query(`DELETE FROM rooms WHERE code = $1 AND expires_at <= NOW()`, [code]);
      const ins = await client.query(
        `INSERT INTO rooms (code, created_at, expires_at)
         VALUES ($1, NOW(), NOW() + $2 * INTERVAL '1 hour')
         ON CONFLICT (code) DO NOTHING
         RETURNING code`,
        [code, ROOM_TTL_HOURS]
      );
      if (!ins.rowCount) return false;
      await client.query(
        `INSERT INTO room_members (token_hash, room_code, role, lang, last_seen, delivered, seen, status)
         VALUES ($1, $2, $3, $4, NOW(), 0, 0, 'active')`,
        [tokenHash, code, role, lang]
      );
      return true;
    });
  }

  async joinRoom(code, tokenHash, lang) {
    return this._withTx(async (client) => {
      const rm = await client.query(
        `SELECT code, (expires_at <= NOW()) AS expired FROM rooms WHERE code = $1 FOR UPDATE`,
        [code]
      );
      if (!rm.rowCount) throw new RoomError(404, "room_not_found");
      if (rm.rows[0].expired) throw new RoomError(410, "room_expired");

      const ms = await client.query(
        `SELECT role, status, (EXTRACT(EPOCH FROM (NOW() - last_seen)) <= $2) AS online
         FROM room_members
         WHERE room_code = $1 AND status <> 'rejected'`,
        [code, ONLINE_SECS]
      );
      if (ms.rows.length >= 2) throw new RoomError(409, "room_full");

      const active = ms.rows.filter((m) => m.status === "active");
      const role = ms.rows.length ? otherRole(ms.rows[0].role) : "signer";
      const status = active.length ? "pending" : "active";
      const online = Boolean(active.length && active[0].online);

      await client.query(
        `INSERT INTO room_members (token_hash, room_code, role, lang, last_seen, delivered, seen, status)
         VALUES ($1, $2, $3, $4, NOW(), 0, 0, $5)`,
        [tokenHash, code, role, lang, status]
      );
      return { role, peer_online: online, status };
    });
  }

  async decide(code, tokenHash, accept) {
    return this._withTx(async (client) => {
      await this._auth(client, code, tokenHash);
      const pend = await client.query(
        `SELECT token_hash FROM room_members
         WHERE room_code = $1 AND status = 'pending'
         LIMIT 1 FOR UPDATE`,
        [code]
      );
      if (!pend.rowCount) throw new RoomError(404, "no_pending");
      await client.query(`UPDATE room_members SET status = $1 WHERE token_hash = $2`, [
        accept ? "active" : "rejected",
        pend.rows[0].token_hash,
      ]);
      return accept ? "accepted" : "rejected";
    });
  }

  async addMessage(code, tokenHash, kind, text, lang, clientId) {
    await this.ensureSchema();
    const me = await this._auth(this.pool, code, tokenHash);
    if (!ROLE_KINDS[me.role]?.has(kind)) {
      throw new RoomError(403, "kind_not_allowed");
    }
    const ins = await this.pool.query(
      `INSERT INTO room_messages (room_code, role, kind, text, lang, client_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (room_code, client_id) DO NOTHING
       RETURNING id`,
      [code, me.role, kind, text, lang, clientId]
    );
    if (ins.rowCount) {
      await this.pool.query(
        `DELETE FROM room_messages
         WHERE room_code = $1
           AND id NOT IN (
             SELECT id FROM room_messages WHERE room_code = $1 ORDER BY id DESC LIMIT 500
           )`,
        [code]
      );
      return Number(ins.rows[0].id);
    }
    const existing = await this.pool.query(
      `SELECT id FROM room_messages WHERE room_code = $1 AND client_id = $2`,
      [code, clientId]
    );
    return Number(existing.rows[0].id);
  }

  async poll(code, tokenHash, after = 0, seen = 0, limit = 100) {
    await this.ensureSchema();
    const me = await this._auth(this.pool, code, tokenHash, { touch: false, allowPending: true });
    if (me.status === "rejected") throw new RoomError(403, "rejected");
    if (me.status === "pending") {
      await this.pool.query(`UPDATE room_members SET last_seen = NOW() WHERE token_hash = $1`, [tokenHash]);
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

    const mxRes = await this.pool.query(
      `SELECT COALESCE(MAX(id), 0)::bigint AS mx FROM room_messages WHERE room_code = $1`,
      [code]
    );
    const mx = Number(mxRes.rows[0]?.mx || 0);
    const deliv = Math.min(after, mx);
    const sn = Math.min(seen, mx);

    await this.pool.query(
      `UPDATE room_members
       SET last_seen = NOW(),
           delivered = GREATEST(delivered, $2),
           seen = GREATEST(seen, $3)
       WHERE token_hash = $1`,
      [tokenHash, deliv, sn]
    );

    const [membersRes, msgsRes, liveRes] = await Promise.all([
      this.pool.query(
        `SELECT token_hash, role, status, delivered, seen,
                (EXTRACT(EPOCH FROM (NOW() - last_seen)) <= $2) AS online
         FROM room_members
         WHERE room_code = $1`,
        [code, ONLINE_SECS]
      ),
      this.pool.query(
        `SELECT id, role, kind, text, lang, client_id, created_at
         FROM room_messages
         WHERE room_code = $1 AND id > $2
         ORDER BY id ASC
         LIMIT $3`,
        [code, after, limit]
      ),
      this.pool.query(
        `SELECT role, text
         FROM room_live
         WHERE room_code = $1 AND text <> '' AND EXTRACT(EPOCH FROM (NOW() - updated_at)) <= $2`,
        [code, LIVE_FRESH_SECS]
      ),
    ]);

    let peer = null;
    let pendingJoin = false;
    for (const m of membersRes.rows) {
      if (m.status === "pending") pendingJoin = true;
      if (m.token_hash !== tokenHash && m.status === "active") peer = m;
    }

    const live = {};
    for (const row of liveRes.rows) {
      live[row.role] = row.text;
    }

    return {
      status: "active",
      pending_join: pendingJoin,
      messages: msgsRes.rows.map((m) => ({
        id: Number(m.id),
        role: m.role,
        kind: m.kind,
        text: m.text,
        lang: m.lang,
        client_id: m.client_id,
        created_at: new Date(m.created_at).toISOString(),
      })),
      live,
      peer_online: Boolean(peer && peer.online),
      peer_cursor: {
        delivered: peer ? Number(peer.delivered || 0) : 0,
        seen: peer ? Number(peer.seen || 0) : 0,
      },
      role: me.role,
      server_time: new Date().toISOString(),
    };
  }

  async setLive(code, tokenHash, text) {
    await this.ensureSchema();
    const me = await this._auth(this.pool, code, tokenHash);
    await this.pool.query(
      `INSERT INTO room_live (room_code, role, text, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (room_code, role)
       DO UPDATE SET text = EXCLUDED.text, updated_at = NOW()`,
      [code, me.role, text]
    );
  }

  async leave(code, tokenHash) {
    return this._withTx(async (client) => {
      await this._auth(client, code, tokenHash, { touch: false, allowPending: true });
      await client.query(`DELETE FROM room_members WHERE token_hash = $1`, [tokenHash]);
      const left = await client.query(
        `SELECT COUNT(*)::int AS c FROM room_members WHERE room_code = $1`,
        [code]
      );
      if (!left.rows[0]?.c) {
        await client.query(`DELETE FROM rooms WHERE code = $1`, [code]);
      }
    });
  }

  async deleteRoom(code, tokenHash) {
    await this.ensureSchema();
    await this._auth(this.pool, code, tokenHash, { touch: false });
    await this.pool.query(`DELETE FROM rooms WHERE code = $1`, [code]);
  }
}

export function createRoomsRouter(getClientIp, opts = {}) {
  const router = express.Router();
  const dbUrl = getDatabaseUrl();
  const repo = opts.repo || (dbUrl ? new PgRepo(dbUrl) : new MemoryRepo());
  const hits = new Map();
  let lastPurgeAt = 0;

  if (!process.env.VERCEL && !opts.noInterval) {
    setInterval(() => {
      Promise.resolve(repo.purgeExpired()).catch(() => {});
    }, 5 * 60 * 1000).unref();
  }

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

  async function maybePurge(force = false) {
    const now = Date.now() / 1000;
    if (!force && now - lastPurgeAt < 60) return;
    lastPurgeAt = now;
    try {
      await repo.purgeExpired();
    } catch {
      // Non-fatal background cleanup failure
    }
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
    return async (req, res) => {
      try {
        await fn(req, res);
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
    handle(async (req, res) => {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const role = normRole(body.role);
      const lang = normLang(body.lang);
      if (!VALID_ROLES.has(role) || !VALID_LANGS.has(lang)) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      await maybePurge(true);
      const token = newToken();
      const th = hashToken(token);
      for (let i = 0; i < 8; i++) {
        const code = newCode();
        if (await repo.createRoom(code, th, role, lang)) {
          return res.json({ code, token, role, ttl_hours: ROOM_TTL_HOURS });
        }
      }
      return res.status(503).json({ detail: "no_free_code" });
    })
  );

  router.post(
    "/rooms/:code/decision",
    rateLimit("msg"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (typeof body.accept !== "boolean") {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      const result = await repo.decide(code, th, body.accept);
      res.json({ result });
    })
  );

  router.post(
    "/rooms/:code/join",
    rateLimit("create", "ip"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const lang = normLang(body.lang);
      if (!VALID_LANGS.has(lang)) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      await maybePurge(true);
      const token = newToken();
      const r = await repo.joinRoom(code, hashToken(token), lang);
      res.json({ token, role: r.role, peer_online: r.peer_online, code, status: r.status });
    })
  );

  router.post(
    "/rooms/:code/messages",
    rateLimit("msg"),
    handle(async (req, res) => {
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
      const id = await repo.addMessage(code, th, kind, text, lang, clientId);
      res.json({ id });
    })
  );

  router.get(
    "/rooms/:code/poll",
    rateLimit("poll"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const after = Math.max(0, Number.parseInt(String(req.query.after ?? "0"), 10) || 0);
      const seen = Math.max(0, Number.parseInt(String(req.query.seen ?? "0"), 10) || 0);
      await maybePurge(false);
      res.json(await repo.poll(code, th, after, seen));
    })
  );

  router.put(
    "/rooms/:code/live",
    rateLimit("live"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (typeof body.text !== "string" || body.text.length > MAX_TEXT) {
        return res.status(422).json({ detail: "invalid_payload" });
      }
      await repo.setLive(code, th, cleanText(body.text));
      res.json({ ok: true });
    })
  );

  router.post(
    "/rooms/:code/leave",
    rateLimit("msg"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      await repo.leave(code, th);
      res.json({ ok: true });
    })
  );

  router.delete(
    "/rooms/:code",
    rateLimit("msg"),
    handle(async (req, res) => {
      const code = normCode(req.params.code);
      const th = memberHash(req);
      await repo.deleteRoom(code, th);
      res.json({ ok: true });
    })
  );

  router.get(
    "/cron/cleanup",
    handle(async (req, res) => {
      const secret = process.env.CRON_SECRET;
      if (!secret) {
        return res.status(503).json({ detail: "cron_disabled" });
      }
      const expected = Buffer.from(`Bearer ${secret}`, "utf8");
      const got = Buffer.from(req.get("authorization") || "", "utf8");
      if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) {
        return res.status(401).json({ detail: "unauthorized" });
      }
      res.json({ deleted: await repo.purgeExpired() });
    })
  );

  return router;
}
