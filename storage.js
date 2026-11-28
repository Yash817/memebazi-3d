// Unified Storage Adapter:
// 1. Locally (node server.js): uses ACID SQLite (db.js)
// 2. On Vercel + BLOB_READ_WRITE_TOKEN: uses Vercel Blob private store (persistent, multi-region)
// 3. On Vercel + KV env vars: uses Upstash / Vercel KV REST API
// 4. On Vercel without either: warm-instance memory fallback (reported honestly on /api/health)

const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || '';
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

async function kvCmd(args) {
  const resp = await fetch(KV_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!resp.ok) throw new Error(`KV error ${resp.status}`);
  const data = await resp.json();
  return data.result;
}

class KvStore {
  constructor() {
    this.mode = 'vercel-kv';
  }

  async getJson(key) {
    const raw = await kvCmd(['GET', key]);
    return raw ? JSON.parse(raw) : null;
  }

  async setJson(key, val, ttlSec = null) {
    const args = ['SET', key, JSON.stringify(val)];
    if (ttlSec) args.push('EX', String(ttlSec));
    await kvCmd(args);
  }

  async createUser({ id, username, displayName, avatarId, passHash }) {
    const existing = await this.getJson(`user:name:${username}`);
    if (existing) throw new Error('USERNAME_TAKEN');
    const user = { id, username, displayName, avatarId, passHash, wins: 0, totalScore: 0, createdAt: Date.now() };
    await this.setJson(`user:id:${id}`, user);
    await this.setJson(`user:name:${username}`, id);
    return this.sanitizeUser(user);
  }

  sanitizeUser(u) {
    if (!u) return null;
    const { passHash, ...pub } = u;
    return pub;
  }

  async getUserByUsername(username) {
    const id = await this.getJson(`user:name:${username}`);
    if (!id) return null;
    return this.getJson(`user:id:${id}`);
  }

  async getUserById(id) {
    return this.sanitizeUser(await this.getJson(`user:id:${id}`));
  }

  async updateUserProfile(id, { displayName, avatarId }) {
    const u = await this.getJson(`user:id:${id}`);
    if (!u) return null;
    if (displayName) u.displayName = displayName;
    if (avatarId) u.avatarId = avatarId;
    await this.setJson(`user:id:${id}`, u);
    return this.sanitizeUser(u);
  }

  async incrementUserStats(id, deltaScore, won) {
    if (!id) return;
    const u = await this.getJson(`user:id:${id}`);
    if (!u) return;
    u.totalScore = (u.totalScore || 0) + deltaScore;
    if (won) u.wins = (u.wins || 0) + 1;
    await this.setJson(`user:id:${id}`, u);
  }

  async createRoom(opts) {
    const room = {
      code: opts.code,
      name: opts.name,
      visibility: opts.visibility,
      pass_hash: opts.passHash,
      host_id: opts.hostId,
      pack: opts.pack || 'all',
      rounds: opts.rounds || 3,
      status: 'lobby',
      match: null,
      members: [{
        id: opts.hostId,
        userId: opts.hostUserId || null,
        name: opts.hostName,
        avatarId: opts.avatarId,
        score: 0,
        tomatoes: 0,
        isReady: false,
        isMuted: false,
      }],
      chat: [{
        id: Date.now(),
        senderId: 'system',
        senderName: 'STUDIO',
        type: 'system',
        body: `${opts.hostName} ne room ${opts.code} create kiya!`,
        createdAt: Date.now(),
      }],
      updatedAt: Date.now(),
    };
    await this.setJson(`room:${opts.code}`, room, 14400);
    if (opts.visibility === 'public') {
      await kvCmd(['SADD', 'public_rooms', opts.code]);
    }
    return this.toSnapshot(room);
  }

  toSnapshot(r) {
    if (!r) return null;
    return {
      code: r.code,
      name: r.name,
      visibility: r.visibility,
      hasPasscode: Boolean(r.pass_hash),
      hostId: r.host_id,
      pack: r.pack,
      rounds: r.rounds,
      status: r.status,
      members: r.members,
      chat: r.chat.slice(-50),
    };
  }

  async getRoomRaw(code) { return this.getJson(`room:${code}`); }
  async saveRoom(r) { r.updatedAt = Date.now(); await this.setJson(`room:${r.code}`, r, 14400); }

  async getRoomSnapshot(code) { return this.toSnapshot(await this.getRoomRaw(code)); }
  async getRoomMatch(code) { const r = await this.getRoomRaw(code); return r ? r.match : null; }
  async setRoomMatch(code, match) {
    const r = await this.getRoomRaw(code);
    if (!r) return;
    r.match = match;
    await this.saveRoom(r);
  }

  async addMember({ roomCode, clientId, userId = null, name, avatarId }) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const idx = r.members.findIndex((m) => m.id === clientId);
    if (idx >= 0) {
      r.members[idx].name = name;
      r.members[idx].avatarId = avatarId;
      if (userId) r.members[idx].userId = userId;
    } else {
      r.members.push({ id: clientId, userId, name, avatarId, score: 0, tomatoes: 0, isReady: false, isMuted: false });
    }
    await this.saveRoom(r);
  }

  async removeMember(roomCode, clientId) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return { removed: false, remaining: 0, newHostId: null };
    const idx = r.members.findIndex((m) => m.id === clientId);
    if (idx === -1) return { removed: false, remaining: r.members.length, newHostId: r.host_id };
    const [removed] = r.members.splice(idx, 1);
    if (r.members.length === 0) {
      await kvCmd(['DEL', `room:${roomCode}`]);
      await kvCmd(['SREM', 'public_rooms', roomCode]);
      return { removed: true, memberName: removed.name, remaining: 0, newHostId: null };
    }
    if (r.host_id === clientId) r.host_id = r.members[0].id;
    r.chat.push({ id: Date.now(), senderId: 'system', senderName: 'STUDIO', type: 'system', body: `${removed.name} studio se nikal gaye.`, createdAt: Date.now() });
    await this.saveRoom(r);
    return { removed: true, memberName: removed.name, remaining: r.members.length, newHostId: r.host_id };
  }

  async updateMemberProfile(roomCode, clientId, patch) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const m = r.members.find((x) => x.id === clientId);
    if (!m) return;
    if (patch.name) m.name = patch.name;
    if (patch.avatarId) m.avatarId = patch.avatarId;
    if (typeof patch.isMuted === 'boolean') m.isMuted = patch.isMuted;
    if (typeof patch.isReady === 'boolean') m.isReady = patch.isReady;
    await this.saveRoom(r);
  }

  async updateRoomSettings(roomCode, { status, pack, rounds }) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    if (status) r.status = status;
    if (pack) r.pack = pack;
    if (rounds) r.rounds = rounds;
    await this.saveRoom(r);
  }

  async resetMemberScores(roomCode) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    r.members.forEach((m) => { m.score = 0; m.tomatoes = 0; });
    await this.saveRoom(r);
  }

  async addMemberScore(roomCode, clientId, deltaScore, deltaTomatoes = 0) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const m = r.members.find((x) => x.id === clientId);
    if (!m) return;
    m.score += deltaScore;
    m.tomatoes += deltaTomatoes;
    await this.saveRoom(r);
  }

  async addChat(roomCode, senderId, senderName, type, body) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    r.chat.push({ id: Date.now() + Math.random(), senderId, senderName, type, body, createdAt: Date.now() });
    if (r.chat.length > 60) r.chat = r.chat.slice(-60);
    await this.saveRoom(r);
  }

  async pushRtcSignal(roomCode, fromClientId, toId, signalType, payload) {
    const key = `rtc:${roomCode}:${toId}`;
    const list = (await this.getJson(key)) || [];
    list.push({ fromClientId, signalType, payload });
    await this.setJson(key, list.slice(-25), 60);
  }

  async popRtcSignals(roomCode, toId) {
    const key = `rtc:${roomCode}:${toId}`;
    const list = (await this.getJson(key)) || [];
    if (list.length) await kvCmd(['DEL', key]);
    return list;
  }

  async recordMatch({ winnerName, winnerScore, rounds }) {
    const list = (await this.getJson('leaderboard')) || [];
    list.push({ name: winnerName, score: winnerScore, rounds, finishedAt: Date.now() });
    list.sort((a, b) => b.score - a.score);
    await this.setJson('leaderboard', list.slice(0, 10));
  }

  async listPublicRooms() {
    const codes = (await kvCmd(['SMEMBERS', 'public_rooms'])) || [];
    const out = [];
    for (const c of codes.slice(0, 20)) {
      const r = await this.getRoomRaw(c);
      if (r && r.members.length > 0 && r.visibility === 'public') {
        out.push({ code: r.code, name: r.name, visibility: r.visibility, pack: r.pack, rounds: r.rounds, status: r.status, memberCount: r.members.length, maxMembers: 4 });
      }
    }
    return out;
  }

  async getLeaderboard() {
    return (await this.getJson('leaderboard')) || [];
  }
}

class MemoryFallbackStore {
  constructor() {
    this.mode = 'vercel-memory-ephemeral';
    this.usersById = new Map();
    this.userIdsByName = new Map();
    this.rooms = new Map();
    this.signals = new Map();
    this.leaderboard = [];
  }
  async createUser({ id, username, displayName, avatarId, passHash }) {
    if (this.userIdsByName.has(username)) throw new Error('USERNAME_TAKEN');
    const u = { id, username, displayName, avatarId, passHash, wins: 0, totalScore: 0, createdAt: Date.now() };
    this.usersById.set(id, u);
    this.userIdsByName.set(username, id);
    const { passHash: _, ...pub } = u;
    return pub;
  }
  async getUserByUsername(username) { return this.usersById.get(this.userIdsByName.get(username)) || null; }
  async getUserById(id) {
    const u = this.usersById.get(id);
    if (!u) return null;
    const { passHash: _, ...pub } = u;
    return pub;
  }
  async updateUserProfile(id, { displayName, avatarId }) {
    const u = this.usersById.get(id);
    if (!u) return null;
    if (displayName) u.displayName = displayName;
    if (avatarId) u.avatarId = avatarId;
    return this.getUserById(id);
  }
  async incrementUserStats(id, deltaScore, won) {
    const u = this.usersById.get(id);
    if (!u) return;
    u.totalScore += deltaScore;
    if (won) u.wins += 1;
  }
  async createRoom(opts) {
    const r = {
      code: opts.code, name: opts.name, visibility: opts.visibility, pass_hash: opts.passHash,
      host_id: opts.hostId, pack: opts.pack || 'all', rounds: opts.rounds || 3, status: 'lobby', match: null,
      members: [{ id: opts.hostId, userId: opts.hostUserId || null, name: opts.hostName, avatarId: opts.avatarId, score: 0, tomatoes: 0, isReady: false, isMuted: false }],
      chat: [{ id: Date.now(), senderId: 'system', senderName: 'STUDIO', type: 'system', body: `${opts.hostName} ne room ${opts.code} create kiya!`, createdAt: Date.now() }],
    };
    this.rooms.set(opts.code, r);
    return this.getRoomSnapshot(opts.code);
  }
  async getRoomRaw(code) { return this.rooms.get(code) || null; }
  async getRoomSnapshot(code) {
    const r = this.rooms.get(code);
    if (!r) return null;
    return { code: r.code, name: r.name, visibility: r.visibility, hasPasscode: Boolean(r.pass_hash), hostId: r.host_id, pack: r.pack, rounds: r.rounds, status: r.status, members: r.members, chat: r.chat.slice(-50) };
  }
  async getRoomMatch(code) { return this.rooms.get(code)?.match || null; }
  async setRoomMatch(code, m) { const r = this.rooms.get(code); if (r) r.match = m; }
  async addMember({ roomCode, clientId, userId = null, name, avatarId }) {
    const r = this.rooms.get(roomCode); if (!r) return;
    const m = r.members.find((x) => x.id === clientId);
    if (m) { m.name = name; m.avatarId = avatarId; if (userId) m.userId = userId; }
    else r.members.push({ id: clientId, userId, name, avatarId, score: 0, tomatoes: 0, isReady: false, isMuted: false });
  }
  async removeMember(roomCode, clientId) {
    const r = this.rooms.get(roomCode);
    if (!r) return { removed: false, remaining: 0, newHostId: null };
    const idx = r.members.findIndex((x) => x.id === clientId);
    if (idx === -1) return { removed: false, remaining: r.members.length, newHostId: r.host_id };
    const [rem] = r.members.splice(idx, 1);
    if (r.members.length === 0) { this.rooms.delete(roomCode); return { removed: true, memberName: rem.name, remaining: 0, newHostId: null }; }
    if (r.host_id === clientId) r.host_id = r.members[0].id;
    r.chat.push({ id: Date.now(), senderId: 'system', senderName: 'STUDIO', type: 'system', body: `${rem.name} studio se nikal gaye.`, createdAt: Date.now() });
    return { removed: true, memberName: rem.name, remaining: r.members.length, newHostId: r.host_id };
  }
  async updateMemberProfile(roomCode, clientId, patch) {
    const r = this.rooms.get(roomCode); const m = r?.members.find((x) => x.id === clientId); if (!m) return;
    if (patch.name) m.name = patch.name;
    if (patch.avatarId) m.avatarId = patch.avatarId;
    if (typeof patch.isMuted === 'boolean') m.isMuted = patch.isMuted;
    if (typeof patch.isReady === 'boolean') m.isReady = patch.isReady;
  }
  async updateRoomSettings(roomCode, { status, pack, rounds }) {
    const r = this.rooms.get(roomCode); if (!r) return;
    if (status) r.status = status; if (pack) r.pack = pack; if (rounds) r.rounds = rounds;
  }
  async resetMemberScores(roomCode) { this.rooms.get(roomCode)?.members.forEach((m) => { m.score = 0; m.tomatoes = 0; }); }
  async addMemberScore(roomCode, clientId, ds, dt = 0) {
    const m = this.rooms.get(roomCode)?.members.find((x) => x.id === clientId);
    if (m) { m.score += ds; m.tomatoes += dt; }
  }
  async addChat(roomCode, senderId, senderName, type, body) {
    const r = this.rooms.get(roomCode); if (!r) return;
    r.chat.push({ id: Date.now() + Math.random(), senderId, senderName, type, body, createdAt: Date.now() });
  }
  async pushRtcSignal(roomCode, fromClientId, toId, signalType, payload) {
    const k = `${roomCode}:${toId}`;
    const list = this.signals.get(k) || [];
    list.push({ fromClientId, signalType, payload });
    this.signals.set(k, list.slice(-25));
  }
  async popRtcSignals(roomCode, toId) {
    const k = `${roomCode}:${toId}`;
    const list = this.signals.get(k) || [];
    this.signals.delete(k);
    return list;
  }
  async recordMatch({ winnerName, winnerScore, rounds }) {
    this.leaderboard.push({ name: winnerName, score: winnerScore, rounds, finishedAt: Date.now() });
    this.leaderboard.sort((a, b) => b.score - a.score);
    this.leaderboard = this.leaderboard.slice(0, 10);
  }
  async listPublicRooms() {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === 'public' && r.members.length > 0)
      .map((r) => ({ code: r.code, name: r.name, visibility: r.visibility, pack: r.pack, rounds: r.rounds, status: r.status, memberCount: r.members.length, maxMembers: 4 }));
  }
  async getLeaderboard() { return this.leaderboard; }
}

// ===================== BlobStore (Vercel Blob – private, persistent, multi-region) =====================
class BlobStore {
  constructor() {
    this.mode = 'vercel-blob';
  }

  async _get(pathname) {
    try {
      const { get: blobGet } = await import('@vercel/blob');
      const res = await blobGet(pathname, { access: 'private', useCache: false });
      if (!res) return null;
      const text = await new Response(res.stream).text();
      return JSON.parse(text);
    } catch (e) {
      if (e?.name === 'BlobNotFoundError' || e?.message?.includes('404')) return null;
      throw e;
    }
  }

  async _put(pathname, val) {
    const { put: blobPut } = await import('@vercel/blob');
    await blobPut(pathname, JSON.stringify(val), {
      access: 'private',
      allowOverwrite: true,
      contentType: 'application/json',
    });
  }

  async _del(pathname) {
    try {
      const { del: blobDel } = await import('@vercel/blob');
      await blobDel(pathname);
    } catch {}
  }

  async _list(prefix) {
    const { list: blobList } = await import('@vercel/blob');
    const res = await blobList({ prefix, limit: 100, access: 'private' });
    return res.blobs;
  }

  sanitizeUser(u) {
    if (!u) return null;
    const { passHash, ...pub } = u;
    return pub;
  }

  async createUser({ id, username, displayName, avatarId, passHash }) {
    const existing = await this._get(`users/name/${username}.json`);
    if (existing) throw new Error('USERNAME_TAKEN');
    const user = { id, username, displayName, avatarId, passHash, wins: 0, totalScore: 0, createdAt: Date.now() };
    await this._put(`users/id/${id}.json`, user);
    await this._put(`users/name/${username}.json`, { id });
    return this.sanitizeUser(user);
  }

  async getUserByUsername(username) {
    const ref = await this._get(`users/name/${username}.json`);
    if (!ref) return null;
    return this._get(`users/id/${ref.id}.json`);
  }

  async getUserById(id) {
    return this.sanitizeUser(await this._get(`users/id/${id}.json`));
  }

  async updateUserProfile(id, { displayName, avatarId }) {
    const u = await this._get(`users/id/${id}.json`);
    if (!u) return null;
    if (displayName) u.displayName = displayName;
    if (avatarId) u.avatarId = avatarId;
    await this._put(`users/id/${id}.json`, u);
    return this.sanitizeUser(u);
  }

  async incrementUserStats(id, deltaScore, won) {
    if (!id) return;
    const u = await this._get(`users/id/${id}.json`);
    if (!u) return;
    u.totalScore = (u.totalScore || 0) + deltaScore;
    if (won) u.wins = (u.wins || 0) + 1;
    await this._put(`users/id/${id}.json`, u);
  }

  async createRoom(opts) {
    const room = {
      code: opts.code, name: opts.name, visibility: opts.visibility, pass_hash: opts.passHash,
      host_id: opts.hostId, pack: opts.pack || 'all', rounds: opts.rounds || 3, status: 'lobby', match: null,
      members: [{ id: opts.hostId, userId: opts.hostUserId || null, name: opts.hostName, avatarId: opts.avatarId, score: 0, tomatoes: 0, isReady: false, isMuted: false }],
      chat: [{ id: Date.now(), senderId: 'system', senderName: 'STUDIO', type: 'system', body: `${opts.hostName} ne room ${opts.code} create kiya!`, createdAt: Date.now() }],
      updatedAt: Date.now(),
    };
    await this._put(`rooms/${opts.code}.json`, room);
    if (opts.visibility === 'public') {
      await this._put(`public-rooms/${opts.code}.json`, { code: opts.code });
    }
    return this.toSnapshot(room);
  }

  toSnapshot(r) {
    if (!r) return null;
    return { code: r.code, name: r.name, visibility: r.visibility, hasPasscode: Boolean(r.pass_hash), hostId: r.host_id, pack: r.pack, rounds: r.rounds, status: r.status, members: r.members, chat: r.chat.slice(-50) };
  }

  async getRoomRaw(code) { return this._get(`rooms/${code}.json`); }
  async saveRoom(r) { r.updatedAt = Date.now(); await this._put(`rooms/${r.code}.json`, r); }
  async getRoomSnapshot(code) { return this.toSnapshot(await this.getRoomRaw(code)); }
  async getRoomMatch(code) { const r = await this.getRoomRaw(code); return r ? r.match : null; }

  async setRoomMatch(code, match) {
    const r = await this.getRoomRaw(code);
    if (!r) return;
    r.match = match;
    await this.saveRoom(r);
  }

  async addMember({ roomCode, clientId, userId = null, name, avatarId }) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const idx = r.members.findIndex((m) => m.id === clientId);
    if (idx >= 0) {
      r.members[idx].name = name;
      r.members[idx].avatarId = avatarId;
      if (userId) r.members[idx].userId = userId;
    } else {
      r.members.push({ id: clientId, userId, name, avatarId, score: 0, tomatoes: 0, isReady: false, isMuted: false });
    }
    await this.saveRoom(r);
  }

  async removeMember(roomCode, clientId) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return { removed: false, remaining: 0, newHostId: null };
    const idx = r.members.findIndex((m) => m.id === clientId);
    if (idx === -1) return { removed: false, remaining: r.members.length, newHostId: r.host_id };
    const [removed] = r.members.splice(idx, 1);
    if (r.members.length === 0) {
      await this._del(`rooms/${roomCode}.json`);
      await this._del(`public-rooms/${roomCode}.json`);
      return { removed: true, memberName: removed.name, remaining: 0, newHostId: null };
    }
    if (r.host_id === clientId) r.host_id = r.members[0].id;
    r.chat.push({ id: Date.now(), senderId: 'system', senderName: 'STUDIO', type: 'system', body: `${removed.name} studio se nikal gaye.`, createdAt: Date.now() });
    await this.saveRoom(r);
    return { removed: true, memberName: removed.name, remaining: r.members.length, newHostId: r.host_id };
  }

  async updateMemberProfile(roomCode, clientId, patch) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const m = r.members.find((x) => x.id === clientId);
    if (!m) return;
    if (patch.name) m.name = patch.name;
    if (patch.avatarId) m.avatarId = patch.avatarId;
    if (typeof patch.isMuted === 'boolean') m.isMuted = patch.isMuted;
    if (typeof patch.isReady === 'boolean') m.isReady = patch.isReady;
    await this.saveRoom(r);
  }

  async updateRoomSettings(roomCode, { status, pack, rounds }) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    if (status) r.status = status;
    if (pack) r.pack = pack;
    if (rounds) r.rounds = rounds;
    await this.saveRoom(r);
  }

  async resetMemberScores(roomCode) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    r.members.forEach((m) => { m.score = 0; m.tomatoes = 0; });
    await this.saveRoom(r);
  }

  async addMemberScore(roomCode, clientId, deltaScore, deltaTomatoes = 0) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    const m = r.members.find((x) => x.id === clientId);
    if (!m) return;
    m.score += deltaScore;
    m.tomatoes += deltaTomatoes;
    await this.saveRoom(r);
  }

  async addChat(roomCode, senderId, senderName, type, body) {
    const r = await this.getRoomRaw(roomCode);
    if (!r) return;
    r.chat.push({ id: Date.now() + Math.random(), senderId, senderName, type, body, createdAt: Date.now() });
    if (r.chat.length > 60) r.chat = r.chat.slice(-60);
    await this.saveRoom(r);
  }

  async pushRtcSignal(roomCode, fromClientId, toId, signalType, payload) {
    // Each signal gets its own blob key to avoid concurrent overwrite
    const key = `signals/${roomCode}/${toId}/${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
    await this._put(key, { fromClientId, signalType, payload });
  }

  async popRtcSignals(roomCode, toId) {
    const prefix = `signals/${roomCode}/${toId}/`;
    const blobs = await this._list(prefix);
    if (!blobs.length) return [];
    const results = await Promise.all(blobs.map((b) => this._get(b.pathname)));
    await Promise.all(blobs.map((b) => this._del(b.pathname)));
    return results.filter(Boolean);
  }

  async recordMatch({ winnerName, winnerScore, rounds }) {
    const list = (await this._get('leaderboard.json')) || [];
    list.push({ name: winnerName, score: winnerScore, rounds, finishedAt: Date.now() });
    list.sort((a, b) => b.score - a.score);
    await this._put('leaderboard.json', list.slice(0, 10));
  }

  async listPublicRooms() {
    const blobs = await this._list('public-rooms/');
    const out = [];
    for (const b of blobs.slice(0, 20)) {
      const code = b.pathname.replace('public-rooms/', '').replace('.json', '');
      const r = await this.getRoomRaw(code);
      if (r && r.members.length > 0 && r.visibility === 'public') {
        out.push({ code: r.code, name: r.name, visibility: r.visibility, pack: r.pack, rounds: r.rounds, status: r.status, memberCount: r.members.length, maxMembers: 4 });
      }
    }
    return out;
  }

  async getLeaderboard() {
    return (await this._get('leaderboard.json')) || [];
  }
}

let singletonStore = null;
export async function getStorage() {
  if (singletonStore) return singletonStore;
  if (BLOB_TOKEN) {
    singletonStore = new BlobStore();
    return singletonStore;
  }
  if (KV_URL && KV_TOKEN) {
    singletonStore = new KvStore();
    return singletonStore;
  }
  if (process.env.VERCEL) {
    // Avoid keeping native SQLite write attempts on ephemeral Vercel serverless lambdas
    if (!globalThis.__memebaziMemStore) {
      globalThis.__memebaziMemStore = new MemoryFallbackStore();
    }
    singletonStore = globalThis.__memebaziMemStore;
    return singletonStore;
  }
  const { RealtimeDB } = await import('./db.js');
  const db = new RealtimeDB();
  db.mode = 'sqlite-wal';
  singletonStore = db;
  return singletonStore;
}
