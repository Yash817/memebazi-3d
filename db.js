import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(ROOT, 'data', 'memebazi.db');

export class RealtimeDB {
  constructor(dbPath = DEFAULT_DB_PATH) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'orangelegend',
        pass_hash TEXT NOT NULL,
        wins INTEGER NOT NULL DEFAULT 0,
        total_score INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
        pass_hash TEXT,
        host_id TEXT NOT NULL,
        pack TEXT NOT NULL DEFAULT 'all',
        rounds INTEGER NOT NULL DEFAULT 3,
        status TEXT NOT NULL DEFAULT 'lobby',
        match_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS room_members (
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        client_id TEXT NOT NULL,
        user_id TEXT,
        name TEXT NOT NULL,
        avatar_id TEXT NOT NULL,
        score INTEGER NOT NULL DEFAULT 0,
        tomatoes INTEGER NOT NULL DEFAULT 0,
        is_ready INTEGER NOT NULL DEFAULT 0,
        is_muted INTEGER NOT NULL DEFAULT 0,
        joined_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        PRIMARY KEY (room_code, client_id)
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        msg_type TEXT NOT NULL DEFAULT 'chat',
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS match_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL,
        winner_name TEXT NOT NULL,
        winner_score INTEGER NOT NULL,
        rounds INTEGER NOT NULL,
        finished_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rtc_signals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        signal_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    // Safe additive migrations for existing DB files
    const roomCols = this.db.prepare("PRAGMA table_info('rooms')").all().map((c) => c.name);
    if (!roomCols.includes('match_json')) {
      this.db.exec('ALTER TABLE rooms ADD COLUMN match_json TEXT');
    }
    const memCols = this.db.prepare("PRAGMA table_info('room_members')").all().map((c) => c.name);
    if (!memCols.includes('user_id')) {
      this.db.exec('ALTER TABLE room_members ADD COLUMN user_id TEXT');
    }
    if (!memCols.includes('last_seen')) {
      this.db.exec('ALTER TABLE room_members ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0');
    }
  }

  // ---- USER ACCOUNTS ----
  createUser({ id, username, displayName, avatarId, passHash }) {
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO users (id, username, display_name, avatar_id, pass_hash, wins, total_score, created_at)
      VALUES (?, ?, ?, ?, ?, 0, 0, ?)
    `).run(id, username, displayName, avatarId, passHash, now);
    return this.getUserById(id);
  }

  getUserByUsername(username) {
    return this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) || null;
  }

  getUserById(id) {
    const row = this.db.prepare(
      'SELECT id, username, display_name AS displayName, avatar_id AS avatarId, wins, total_score AS totalScore, created_at AS createdAt FROM users WHERE id = ?'
    ).get(id);
    return row || null;
  }

  updateUserProfile(id, { displayName, avatarId }) {
    const cur = this.getUserById(id);
    if (!cur) return null;
    this.db.prepare('UPDATE users SET display_name = ?, avatar_id = ? WHERE id = ?').run(
      displayName ?? cur.displayName,
      avatarId ?? cur.avatarId,
      id
    );
    return this.getUserById(id);
  }

  incrementUserStats(id, deltaScore, won) {
    if (!id) return;
    this.db.prepare('UPDATE users SET total_score = total_score + ?, wins = wins + ? WHERE id = ?').run(
      deltaScore,
      won ? 1 : 0,
      id
    );
  }

  // ---- ROOMS ----
  createRoom({ code, name, visibility, passHash, hostId, hostUserId = null, hostName, avatarId, pack = 'all', rounds = 3 }) {
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO rooms (code, name, visibility, pass_hash, host_id, pack, rounds, status, match_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'lobby', NULL, ?, ?)
    `).run(code, name, visibility, passHash, hostId, pack, rounds, now, now);

    this.addMember({ roomCode: code, clientId: hostId, userId: hostUserId, name: hostName, avatarId });
    this.addChat(code, 'system', 'STUDIO', 'system', `${hostName} ne room ${code} create kiya!`);
    return this.getRoomSnapshot(code);
  }

  getRoomRaw(code) {
    return this.db.prepare('SELECT * FROM rooms WHERE code = ?').get(code) || null;
  }

  setRoomMatch(code, matchObj) {
    this.db.prepare('UPDATE rooms SET match_json = ?, updated_at = ? WHERE code = ?').run(
      matchObj ? JSON.stringify(matchObj) : null,
      Date.now(),
      code
    );
  }

  getRoomMatch(code) {
    const row = this.db.prepare('SELECT match_json FROM rooms WHERE code = ?').get(code);
    if (!row || !row.match_json) return null;
    try {
      return JSON.parse(row.match_json);
    } catch {
      return null;
    }
  }

  addMember({ roomCode, clientId, userId = null, name, avatarId }) {
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO room_members (room_code, client_id, user_id, name, avatar_id, score, tomatoes, is_ready, is_muted, joined_at, last_seen)
      VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?)
      ON CONFLICT(room_code, client_id) DO UPDATE SET
        name = excluded.name,
        avatar_id = excluded.avatar_id,
        user_id = COALESCE(excluded.user_id, room_members.user_id),
        last_seen = excluded.last_seen
    `).run(roomCode, clientId, userId, name, avatarId, now, now);
    this.db.prepare('UPDATE rooms SET updated_at = ? WHERE code = ?').run(now, roomCode);
  }

  touchMember(roomCode, clientId) {
    this.db.prepare('UPDATE room_members SET last_seen = ? WHERE room_code = ? AND client_id = ?').run(
      Date.now(),
      roomCode,
      clientId
    );
  }

  removeMember(roomCode, clientId) {
    const member = this.db.prepare(
      'SELECT name FROM room_members WHERE room_code = ? AND client_id = ?'
    ).get(roomCode, clientId);
    if (!member) return { removed: false, remaining: 0, newHostId: null };

    this.db.prepare('DELETE FROM room_members WHERE room_code = ? AND client_id = ?').run(roomCode, clientId);
    const leftMembers = this.db.prepare(
      'SELECT client_id FROM room_members WHERE room_code = ? ORDER BY joined_at ASC'
    ).all(roomCode);

    if (leftMembers.length === 0) {
      this.db.prepare('DELETE FROM rooms WHERE code = ?').run(roomCode);
      return { removed: true, memberName: member.name, remaining: 0, newHostId: null };
    }

    const room = this.getRoomRaw(roomCode);
    let newHostId = room ? room.host_id : null;
    if (room && room.host_id === clientId) {
      newHostId = leftMembers[0].client_id;
      this.db.prepare('UPDATE rooms SET host_id = ?, updated_at = ? WHERE code = ?').run(newHostId, Date.now(), roomCode);
    }

    this.addChat(roomCode, 'system', 'STUDIO', 'system', `${member.name} studio se nikal gaye.`);
    return { removed: true, memberName: member.name, remaining: leftMembers.length, newHostId };
  }

  updateMemberProfile(roomCode, clientId, { name, avatarId, isMuted, isReady }) {
    const cur = this.db.prepare(
      'SELECT * FROM room_members WHERE room_code = ? AND client_id = ?'
    ).get(roomCode, clientId);
    if (!cur) return;

    this.db.prepare(`
      UPDATE room_members
      SET name = ?, avatar_id = ?, is_muted = ?, is_ready = ?, last_seen = ?
      WHERE room_code = ? AND client_id = ?
    `).run(
      name ?? cur.name,
      avatarId ?? cur.avatar_id,
      typeof isMuted === 'boolean' ? (isMuted ? 1 : 0) : cur.is_muted,
      typeof isReady === 'boolean' ? (isReady ? 1 : 0) : cur.is_ready,
      Date.now(),
      roomCode,
      clientId
    );
  }

  updateRoomSettings(roomCode, { status, pack, rounds }) {
    const cur = this.getRoomRaw(codeOrNull(roomCode));
    if (!cur) return;
    this.db.prepare(`
      UPDATE rooms SET status = ?, pack = ?, rounds = ?, updated_at = ? WHERE code = ?
    `).run(status ?? cur.status, pack ?? cur.pack, rounds ?? cur.rounds, Date.now(), roomCode);
  }

  resetMemberScores(roomCode) {
    this.db.prepare('UPDATE room_members SET score = 0, tomatoes = 0 WHERE room_code = ?').run(roomCode);
  }

  addMemberScore(roomCode, clientId, deltaScore, deltaTomatoes = 0) {
    this.db.prepare(`
      UPDATE room_members
      SET score = score + ?, tomatoes = tomatoes + ?
      WHERE room_code = ? AND client_id = ?
    `).run(deltaScore, deltaTomatoes, roomCode, clientId);
  }

  addChat(roomCode, senderId, senderName, msgType, body) {
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO chat_messages (room_code, sender_id, sender_name, msg_type, body, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(roomCode, senderId, senderName, msgType, body, now);
    this.db.prepare(`
      DELETE FROM chat_messages
      WHERE room_code = ? AND id NOT IN (
        SELECT id FROM chat_messages WHERE room_code = ? ORDER BY id DESC LIMIT 60
      )
    `).run(roomCode, roomCode);
  }

  pushRtcSignal(roomCode, fromId, toId, signalType, payload) {
    const now = Date.now();
    this.db.prepare('DELETE FROM rtc_signals WHERE created_at < ?').run(now - 30_000);
    this.db.prepare(`
      INSERT INTO rtc_signals (room_code, from_id, to_id, signal_type, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(roomCode, fromId, toId, signalType, JSON.stringify(payload), now);
  }

  popRtcSignals(roomCode, toId) {
    const rows = this.db.prepare(
      'SELECT id, from_id AS fromClientId, signal_type AS signalType, payload_json AS payloadJson FROM rtc_signals WHERE room_code = ? AND to_id = ? ORDER BY id ASC'
    ).all(roomCode, toId);
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      this.db.prepare(`DELETE FROM rtc_signals WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
    }
    return rows.map((r) => ({
      fromClientId: r.fromClientId,
      signalType: r.signalType,
      payload: JSON.parse(r.payloadJson),
    }));
  }

  recordMatch({ roomCode, winnerName, winnerScore, rounds }) {
    this.db.prepare(`
      INSERT INTO match_history (room_code, winner_name, winner_score, rounds, finished_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(roomCode, winnerName, winnerScore, rounds, Date.now());
  }

  listPublicRooms() {
    const rows = this.db.prepare(`
      SELECT r.code, r.name, r.visibility, r.pack, r.rounds, r.status, r.created_at,
             COUNT(m.client_id) AS member_count
      FROM rooms r
      LEFT JOIN room_members m ON r.code = m.room_code
      WHERE r.visibility = 'public'
      GROUP BY r.code
      HAVING member_count > 0
      ORDER BY r.updated_at DESC
      LIMIT 20
    `).all();
    return rows.map((r) => ({
      code: r.code,
      name: r.name,
      visibility: r.visibility,
      pack: r.pack,
      rounds: r.rounds,
      status: r.status,
      memberCount: r.member_count,
      maxMembers: 4,
    }));
  }

  getLeaderboard() {
    return this.db.prepare(`
      SELECT winner_name AS name, winner_score AS score, rounds, finished_at AS finishedAt
      FROM match_history
      ORDER BY winner_score DESC, finished_at DESC
      LIMIT 8
    `).all();
  }

  getRoomSnapshot(code) {
    const room = this.getRoomRaw(code);
    if (!room) return null;

    const members = this.db.prepare(`
      SELECT client_id AS id, user_id AS userId, name, avatar_id AS avatarId, score, tomatoes,
             is_ready AS isReady, is_muted AS isMuted, joined_at AS joinedAt
      FROM room_members
      WHERE room_code = ?
      ORDER BY joined_at ASC
    `).all(code).map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.name,
      avatarId: m.avatarId,
      score: m.score,
      tomatoes: m.tomatoes,
      isReady: Boolean(m.isReady),
      isMuted: Boolean(m.isMuted),
    }));

    const chat = this.db.prepare(`
      SELECT id, sender_id AS senderId, sender_name AS senderName, msg_type AS type, body, created_at AS createdAt
      FROM chat_messages
      WHERE room_code = ?
      ORDER BY id ASC
      LIMIT 50
    `).all(code);

    return {
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      hasPasscode: Boolean(room.pass_hash),
      hostId: room.host_id,
      pack: room.pack,
      rounds: room.rounds,
      status: room.status,
      members,
      chat,
    };
  }

  close() {
    this.db.close();
  }
}

function codeOrNull(c) {
  return c || '';
}
