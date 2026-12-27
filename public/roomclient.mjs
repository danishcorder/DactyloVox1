// Client for the rooms API. Neon is not a push service, so we poll:
//   ~1 s while the tab is visible, 3 s after 30 s of silence, paused while the tab is hidden,
//   `after` cursor so responses stay tiny, exponential back-off with a clear Connected/Reconnecting state.
// Interim captions and "typing" text go through PUT /live (throttled), never through the messages table.
export const SESSION_KEY = 'dactylovox.room.v1';
export class ApiError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }

export const loadSession = (store = globalThis.localStorage) => { try { const s = JSON.parse(store.getItem(SESSION_KEY) || 'null'); return s && s.code && s.token ? s : null; } catch (e) { return null; } };
export const saveSession = (s, store = globalThis.localStorage) => { try { store.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } };
export const clearSession = (store = globalThis.localStorage) => { try { store.removeItem(SESSION_KEY); } catch (e) { /* ignore */ } };

const DEFAULTS = { pollMs: 1000, slowMs: 3000, slowAfterMs: 30000, liveMs: 400, maxBackoffMs: 15000, timeoutMs: 8000, failsBeforeReconnecting: 2, sendRetries: 6 };

export class RoomClient {
  constructor({ fetch: f, base = '/api', cfg = {}, on = {}, isVisible, now } = {}) {
    this.f = f || ((...a) => globalThis.fetch(...a));
    this.base = base;
    this.cfg = { ...DEFAULTS, ...(globalThis.__DV_CONFIG__ || {}), ...cfg }; // __DV_CONFIG__ is a test hook (fast polling)
    this.on = { state() {}, poll() {}, sent() {}, ended() {}, ...on };
    this.visible = isVisible || (() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
    this.now = now || (() => Date.now());
    this.session = null; this.after = 0; this.seen = 0; this.state = 'idle';
    this.running = false; this._busy = false; this._fails = 0; this._first = true; this.lastActivity = this.now();
    this._liveAt = 0; this._liveSent = ''; this._liveWant = ''; this._liveT = null; this._t = null;
    this._onVis = () => { if (this.running && this.visible()) this._schedule(0); };
  }

  // ---------- http ----------
  async api(method, path, body, auth = true) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), this.cfg.timeoutMs);
    const headers = { 'Content-Type': 'application/json' };
    if (auth && this.session) headers['X-Member-Token'] = this.session.token;
    let r;
    try { r = await this.f(this.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal }); }
    catch (e) { throw new ApiError(0, 'network'); } finally { clearTimeout(to); }
    if (!r.ok) {
      let code = 'http_' + r.status; try { const j = await r.json(); if (typeof j.detail === 'string') code = j.detail; } catch (e) { /* not json */ }
      const err = new ApiError(r.status, code); err.retryAfter = +r.headers?.get?.('Retry-After') || 0; throw err;
    }
    return r.json();
  }

  // ---------- rooms ----------
  async create(role, lang) {
    const r = await this.api('POST', '/rooms', { role, lang }, false);
    return this._adopt({ code: r.code, token: r.token, role: r.role, lang });
  }
  async join(code, lang) {
    const r = await this.api('POST', `/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, { lang }, false);
    return this._adopt({ code: r.code, token: r.token, role: r.role, lang, status: r.status });
  }
  async decide(accept) { return (await this.api('POST', `/rooms/${this.session.code}/decision`, { accept })).result; }
  resume(session) { return this._adopt(session); }
  _adopt(s) { this.session = s; this.after = 0; this.seen = 0; this._first = true; return s; }

  start() {
    if (this.running || !this.session) return;
    this.running = true; this._fails = 0; this.lastActivity = this.now();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this._onVis);
    this._schedule(0);
  }
  stop() {
    this.running = false; clearTimeout(this._t); clearTimeout(this._liveT); this._liveT = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this._onVis);
  }
  _schedule(ms) { clearTimeout(this._t); this._t = setTimeout(() => this._tick(), ms); }
  _setState(s) { if (s !== this.state) { this.state = s; this.on.state(s); } }
  setSeen(id) { if (id > this.seen) this.seen = id; }

  async _tick() {
    if (!this.running || this._busy) return;
    if (!this.visible()) { this._schedule(1000); return; } // paused while the tab is hidden: no requests at all
    this._busy = true; let next = this.cfg.pollMs;
    try {
      const r = await this.api('GET', `/rooms/${this.session.code}/poll?after=${this.after}&seen=${this.seen}`);
      this._fails = 0; this._setState('connected');
      const msgs = r.messages || [];
      for (const m of msgs) if (m.id > this.after) this.after = m.id;
      const key = JSON.stringify([r.live, r.peer_online, r.peer_cursor]);
      if (msgs.length || key !== this._lastKey || Object.keys(r.live || {}).length) this.lastActivity = this.now();
      this._lastKey = key;
      const initial = this._first; this._first = false;
      this.on.poll(r, { initial });
      if (this.now() - this.lastActivity > this.cfg.slowAfterMs) next = this.cfg.slowMs; // quiet room: poll less
    } catch (e) {
      if ([401, 403, 404, 410].includes(e.status)) { this.stop(); this._setState('ended'); this.on.ended(e.code); this._busy = false; return; }
      if (e.status === 429) next = Math.max(2000, (e.retryAfter || 3) * 1000);
      else { this._fails++; next = Math.min(this.cfg.maxBackoffMs, 1000 * 2 ** (this._fails - 1)); if (this._fails >= this.cfg.failsBeforeReconnecting) this._setState('reconnecting'); }
    }
    this._busy = false;
    if (this.running) this._schedule(next);
  }

  // ---------- messages (idempotent by client_id, retried with back-off) ----------
  static cid() { return (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2, 12))).replace(/[^A-Za-z0-9_-]/g, ''); }
  send(kind, text, lang) {
    const msg = { client_id: RoomClient.cid(), kind, text, lang, status: 'sending', id: null };
    msg.done = this._deliver(msg); return msg;
  }
  retry(msg) { msg.status = 'sending'; this.on.sent(msg); msg.done = this._deliver(msg); return msg.done; }
  async _deliver(msg) {
    for (let n = 0; n <= this.cfg.sendRetries; n++) {
      try {
        const r = await this.api('POST', `/rooms/${this.session.code}/messages`, { kind: msg.kind, text: msg.text, lang: msg.lang, client_id: msg.client_id });
        msg.id = r.id; msg.status = 'sent'; this.on.sent(msg); return msg;
      } catch (e) {
        if (e.status && e.status < 500 && e.status !== 429) { msg.status = 'failed'; this.on.sent(msg); if ([401, 404, 410].includes(e.status)) this.on.ended(e.code); return msg; }
        await new Promise(r => setTimeout(r, Math.min(8000, 500 * 2 ** n)));
        if (!this.session) return msg;
      }
    }
    msg.status = 'failed'; this.on.sent(msg); return msg;
  }

  // ---------- live caption / typing text (throttled upsert) ----------
  setLive(text, immediately = false) {
    this._liveWant = text;
    if (immediately || text === '') { clearTimeout(this._liveT); this._liveT = null; return this._sendLive(); }
    const since = this.now() - this._liveAt;
    if (since >= this.cfg.liveMs) return this._sendLive();
    if (!this._liveT) this._liveT = setTimeout(() => { this._liveT = null; this._sendLive(); }, this.cfg.liveMs - since);
  }
  _sendLive() {
    if (!this.session || this._liveWant === this._liveSent) return;
    const text = this._liveWant; this._liveAt = this.now(); const prev = this._liveSent; this._liveSent = text;
    return this.api('PUT', `/rooms/${this.session.code}/live`, { text }).catch(() => { this._liveSent = prev; });
  }

  // ---------- leaving ----------
  async leave() { const s = this.session; this.stop(); this.session = null; if (s) { try { this.session = s; await this.api('POST', `/rooms/${s.code}/leave`); } catch (e) { /* best effort */ } this.session = null; } }
  async destroy() { const s = this.session; if (!s) return; try { await this.api('DELETE', `/rooms/${s.code}`); } finally { this.stop(); this.session = null; } }
}
