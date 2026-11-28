import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStorage } from './storage.js';
import {
  SECURITY_HEADERS,
  RateLimiter,
  buildSessionCookie,
  clampInt,
  clearSessionCookie,
  generateRoomCode,
  getAuthSecret,
  hashPasscode,
  parseCookies,
  sanitizeRoomCode,
  sanitizeText,
  sanitizeUsername,
  signSessionToken,
  verifyPasscode,
  verifySessionToken,
} from './security.js';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const CHAOS_POOL = ['tomato2x', 'chipmunk', 'demon', 'fart', 'echo', 'bonus'];
export const MEME_IDS_CLEAN = [
  'cid-gadbad', 'cid-daya', 'indian-army', 'sajjan-takleef', 'jiyan-hai-aap',
  'khatam-tata', 'bhai-kya-kar-raha', 'gunda-banega', 'chhoti-bachi',
  'aayein-baingan', 'moye-moye', 'emotional-damage', 'why-running', 'inky-pinky', 'tralalero',
];
export const MEME_IDS_SPICY = [
  'pakad-mc', 'cid-theme', 'abbe-saale', 'chal-bhosdike',
  'tumse-na-ho-payega', 'pehli-fursat', 'mat-kar-launde',
];

export const apiLimiter = new RateLimiter();

export function pickMemeQueue(pack, rounds) {
  let pool = [...MEME_IDS_CLEAN, ...MEME_IDS_SPICY];
  if (pack === 'clean') pool = [...MEME_IDS_CLEAN];
  else if (pack === 'spicy') pool = [...MEME_IDS_SPICY];
  const shuffled = pool.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, rounds);
}

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'local';
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 16384) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function sendJsonRes(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

export async function getSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.memebazi_sid;
  if (!token) return null;
  const secret = getAuthSecret(ROOT);
  const payload = verifySessionToken(token, secret);
  if (!payload || !payload.uid) return null;
  const store = await getStorage();
  return store.getUserById(payload.uid);
}

export async function handleHealth(req, res) {
  const store = await getStorage();
  const rooms = await store.listPublicRooms();
  sendJsonRes(res, 200, {
    ok: true,
    storage: store.mode || 'sqlite-wal',
    vercel: Boolean(process.env.VERCEL),
    rooms: rooms.length,
  });
}

export async function handleBgm(req, res) {
  const candidates = ['bgm.mp3', 'bgm.wav', 'bgm.ogg', 'bgm.m4a'];
  const found = candidates.find((name) => fs.existsSync(path.join(PUBLIC_DIR, 'assets', name)));
  sendJsonRes(res, 200, { available: Boolean(found), url: found ? `/assets/${found}` : null });
}

export async function handleAuth(req, res) {
  const store = await getStorage();
  const url = new URL(req.url, 'http://localhost');
  const action = url.searchParams.get('action') || '';
  const ip = getClientIp(req);
  const isHttps = req.headers['x-forwarded-proto'] === 'https';

  if (req.method === 'GET') {
    const user = await getSessionUser(req);
    return sendJsonRes(res, 200, { user });
  }

  if (req.method !== 'POST') {
    return sendJsonRes(res, 405, { error: 'Method Not Allowed' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return sendJsonRes(res, 400, { error: 'Invalid JSON request' });
  }

  if (action === 'logout' || body.action === 'logout') {
    return sendJsonRes(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
  }

  const effectiveAction = action || body.action;

  if (effectiveAction === 'register') {
    if (!apiLimiter.allow(`reg:${ip}`, 10, 60_000)) {
      return sendJsonRes(res, 429, { error: 'Bahut zyada signup attempts! 1 min wait karo.' });
    }
    const username = sanitizeUsername(body.username);
    const password = String(body.password || '');
    const displayName = sanitizeText(body.displayName || username, 18) || username;
    const avatarId = sanitizeText(body.avatarId || 'orangelegend', 20);

    if (!username) {
      return sendJsonRes(res, 400, { error: 'Username 3-18 letters/numbers/underscore hona chahiye.' });
    }
    if (password.length < 4 || password.length > 64) {
      return sendJsonRes(res, 400, { error: 'Password kam se kam 4 characters ka rakho.' });
    }

    const existing = await store.getUserByUsername(username);
    if (existing) {
      return sendJsonRes(res, 409, { error: `@${username} pehle se registered hai!` });
    }

    const user = await store.createUser({
      id: crypto.randomUUID(),
      username,
      displayName,
      avatarId,
      passHash: hashPasscode(password),
    });

    const token = signSessionToken({ uid: user.id, exp: Date.now() + 7 * 86400_000 }, getAuthSecret(ROOT));
    return sendJsonRes(res, 201, { user }, { 'Set-Cookie': buildSessionCookie(token, isHttps) });
  }

  if (effectiveAction === 'login') {
    if (!apiLimiter.allow(`login:${ip}`, 12, 60_000)) {
      return sendJsonRes(res, 429, { error: 'Bahut zyada login attempts! 1 min wait karo.' });
    }
    const username = sanitizeUsername(body.username);
    const password = String(body.password || '');
    if (!username || !password) {
      return sendJsonRes(res, 400, { error: 'Username aur password dono daalo.' });
    }
    const rawUser = await store.getUserByUsername(username);
    const storedHash = rawUser?.pass_hash || rawUser?.passHash;
    if (!rawUser || !verifyPasscode(password, storedHash)) {
      return sendJsonRes(res, 401, { error: 'Username ya password galat hai!' });
    }
    const user = await store.getUserById(rawUser.id);
    const token = signSessionToken({ uid: user.id, exp: Date.now() + 7 * 86400_000 }, getAuthSecret(ROOT));
    return sendJsonRes(res, 200, { user }, { 'Set-Cookie': buildSessionCookie(token, isHttps) });
  }

  if (effectiveAction === 'profile') {
    const user = await getSessionUser(req);
    if (!user) return sendJsonRes(res, 401, { error: 'Login required' });
    const displayName = sanitizeText(body.displayName || user.displayName, 18);
    const avatarId = sanitizeText(body.avatarId || user.avatarId, 20);
    const updated = await store.updateUserProfile(user.id, { displayName, avatarId });
    return sendJsonRes(res, 200, { user: updated });
  }

  return sendJsonRes(res, 400, { error: 'Unknown auth action' });
}

export async function processRoomAction(store, { clientId, userId = null, remoteIp = 'local', msg }) {
  const { type } = msg;

  if (type === 'list_rooms') {
    return {
      ok: true,
      rooms: await store.listPublicRooms(),
      leaderboard: await store.getLeaderboard(),
    };
  }

  if (type === 'create_room') {
    if (!apiLimiter.allow(`create:${remoteIp}`, 10, 60_000)) {
      return { ok: false, status: 429, error: 'Bahut zyada rooms banaye! 1 minute wait karo.' };
    }
    const roomName = sanitizeText(msg.roomName || 'Meme Studio', 28) || 'Meme Studio';
    const playerName = sanitizeText(msg.playerName || 'Player', 16) || 'Player';
    const avatarId = sanitizeText(msg.avatarId || 'orangelegend', 20);
    const visibility = msg.visibility === 'private' ? 'private' : 'public';
    const pack = ['all', 'clean', 'spicy'].includes(msg.pack) ? msg.pack : 'all';
    const rounds = [3, 5].includes(Number(msg.rounds)) ? Number(msg.rounds) : 3;
    const passcode = visibility === 'private' ? sanitizeText(msg.passcode || '', 32) : '';

    if (visibility === 'private' && passcode.length < 3) {
      return { ok: false, status: 400, error: 'Private room ke liye kam se kam 3 chars ka passcode rakho.' };
    }

    let code = generateRoomCode();
    while (await store.getRoomRaw(code)) code = generateRoomCode();

    const passHash = visibility === 'private' ? hashPasscode(passcode) : null;
    const room = await store.createRoom({
      code,
      name: roomName,
      visibility,
      passHash,
      hostId: clientId,
      hostUserId: userId,
      hostName: playerName,
      avatarId,
      pack,
      rounds,
    });
    return { ok: true, code, room, match: null, directoryChanged: true };
  }

  if (type === 'join_room') {
    const code = sanitizeRoomCode(msg.code);
    if (!code) return { ok: false, status: 400, error: 'Valid Room Code daalo (4-8 characters).' };
    const raw = await store.getRoomRaw(code);
    if (!raw) return { ok: false, status: 404, error: `Room ${code} nahi mila!` };

    const snap = await store.getRoomSnapshot(code);
    const alreadyIn = snap.members.some((m) => m.id === clientId);
    if (!alreadyIn && snap.members.length >= 4) {
      return { ok: false, status: 409, error: 'Room full hai (Max 4 players)!' };
    }
    if (raw.visibility === 'private') {
      if (!apiLimiter.allow(`pass:${remoteIp}:${code}`, 8, 60_000)) {
        return { ok: false, status: 429, error: 'Galat passcode attempts zyada ho gaye. 1 min wait karo.' };
      }
      if (!verifyPasscode(msg.passcode || '', raw.pass_hash)) {
        return { ok: false, status: 401, error: 'Galat Private Room passcode!' };
      }
      apiLimiter.clear(`pass:${remoteIp}:${code}`);
    }

    const playerName = sanitizeText(msg.playerName || 'Player', 16) || 'Player';
    const avatarId = sanitizeText(msg.avatarId || 'shark', 20);
    await store.addMember({ roomCode: code, clientId, userId, name: playerName, avatarId });
    if (!alreadyIn) {
      await store.addChat(code, 'system', 'STUDIO', 'system', `${playerName} studio mein aa gaye!`);
    }
    return {
      ok: true,
      code,
      room: await store.getRoomSnapshot(code),
      match: await store.getRoomMatch(code),
      directoryChanged: true,
    };
  }

  const code = sanitizeRoomCode(msg.code);
  if (!code) return { ok: false, status: 400, error: 'Room code missing' };
  const room = await store.getRoomSnapshot(code);
  if (!room) return { ok: false, status: 404, error: 'Room not found' };

  if (type === 'leave_room') {
    const res = await store.removeMember(code, clientId);
    return {
      ok: true,
      left: true,
      code,
      remaining: res.remaining,
      room: res.remaining > 0 ? await store.getRoomSnapshot(code) : null,
      match: res.remaining > 0 ? await store.getRoomMatch(code) : null,
      directoryChanged: true,
    };
  }

  if (type === 'update_profile') {
    const name = msg.playerName !== undefined ? sanitizeText(msg.playerName, 16) : undefined;
    const avatarId = msg.avatarId !== undefined ? sanitizeText(msg.avatarId, 20) : undefined;
    await store.updateMemberProfile(code, clientId, {
      name: name || undefined,
      avatarId,
      isMuted: typeof msg.isMuted === 'boolean' ? msg.isMuted : undefined,
      isReady: typeof msg.isReady === 'boolean' ? msg.isReady : undefined,
    });
    return { ok: true, code, room: await store.getRoomSnapshot(code), match: await store.getRoomMatch(code) };
  }

  if (type === 'chat_message') {
    if (!apiLimiter.allow(`chat:${clientId}`, 8, 5000)) {
      return { ok: false, status: 429, error: 'Chat spam mat karo — thoda slow!' };
    }
    const body = sanitizeText(msg.body, 180);
    if (!body) return { ok: false, status: 400, error: 'Empty message' };
    const sender = room.members.find((m) => m.id === clientId);
    if (!sender) return { ok: false, status: 403, error: 'Not a member' };
    await store.addChat(code, sender.id, sender.name, 'chat', body);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match: await store.getRoomMatch(code) };
  }

  if (type === 'rtc_signal') {
    const toId = sanitizeText(msg.toClientId, 64);
    const recipient = room.members.find((m) => m.id === toId);
    if (!recipient || toId === clientId) return { ok: false, status: 400, error: 'Invalid recipient' };
    await store.pushRtcSignal(code, clientId, toId, msg.signalType, msg.payload);
    return { ok: true, code, relay: { toId, fromClientId: clientId, signalType: msg.signalType, payload: msg.payload } };
  }

  if (type === 'game_start') {
    if (room.hostId !== clientId) {
      return { ok: false, status: 403, error: 'Sirf Room Host match start kar sakta hai!' };
    }
    const pack = ['all', 'clean', 'spicy'].includes(msg.pack) ? msg.pack : room.pack;
    const rounds = [3, 5].includes(Number(msg.rounds)) ? Number(msg.rounds) : room.rounds;
    await store.resetMemberScores(code);
    await store.updateRoomSettings(code, { status: 'playing', pack, rounds });
    await store.addChat(code, 'system', 'STUDIO', 'system', 'Match shuru ho gaya! Sabka mic live hai.');
    const match = {
      phase: 'reveal',
      memeQueue: pickMemeQueue(pack, rounds),
      roundIndex: 0,
      turnIndex: 0,
      roundResults: [],
      chaosId: null,
    };
    await store.setRoomMatch(code, match);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match, directoryChanged: true };
  }

  if (type === 'start_turns') {
    if (room.hostId !== clientId) return { ok: false, status: 403, error: 'Host only' };
    const match = await store.getRoomMatch(code);
    if (!match) return { ok: false, status: 400, error: 'No active match' };
    match.phase = 'mic_turn';
    match.turnIndex = 0;
    match.roundResults = [];
    await store.setRoomMatch(code, match);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match };
  }

  if (type === 'submit_turn_score') {
    const match = await store.getRoomMatch(code);
    if (!match || match.phase !== 'mic_turn') return { ok: false, status: 400, error: 'Not in mic turn' };
    const activePlayer = room.members[match.turnIndex];
    if (!activePlayer || activePlayer.id !== clientId) {
      return { ok: false, status: 403, error: 'Not your turn' };
    }

    const wordScore = clampInt(msg.wordScore, 0, 55);
    const deliveryScore = clampInt(msg.deliveryScore, 0, 78);
    const total = clampInt(msg.total, 0, 100);
    const transcript = sanitizeText(msg.transcript || '', 160);

    await store.addMemberScore(code, clientId, total, 0);
    match.roundResults.push({
      playerId: clientId,
      name: activePlayer.name,
      avatarId: activePlayer.avatarId,
      wordScore,
      deliveryScore,
      total,
      transcript,
    });

    match.turnIndex++;
    if (match.turnIndex >= room.members.length) {
      const chaosId = CHAOS_POOL[Math.floor(Math.random() * CHAOS_POOL.length)];
      match.chaosId = chaosId;
      match.phase = 'verdict';

      if (chaosId === 'bonus' && match.roundResults.length > 0) {
        const bestEnergy = [...match.roundResults].sort((a, b) => b.deliveryScore - a.deliveryScore)[0];
        bestEnergy.total = Math.min(100, bestEnergy.total + 15);
        await store.addMemberScore(code, bestEnergy.playerId, 15, 0);
      }

      const sorted = [...match.roundResults].sort((a, b) => b.total - a.total);
      const topScore = sorted[0]?.total ?? 0;
      const lowScore = sorted[sorted.length - 1]?.total ?? 0;
      const loserIds = sorted.length > 1 && topScore !== lowScore
        ? sorted.filter((r) => r.total === lowScore).map((r) => r.playerId)
        : sorted.filter((r) => r.total < 45).map((r) => r.playerId);

      const tomatoDelta = chaosId === 'tomato2x' ? 2 : 1;
      for (const lid of loserIds) {
        await store.addMemberScore(code, lid, 0, tomatoDelta);
      }
      match.loserIds = loserIds;
      match.winnerIds = sorted.filter((r) => r.total === topScore).map((r) => r.playerId);
    }

    await store.setRoomMatch(code, match);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match };
  }

  if (type === 'next_round') {
    if (room.hostId !== clientId) return { ok: false, status: 403, error: 'Host only' };
    const match = await store.getRoomMatch(code);
    if (!match) return { ok: false, status: 400, error: 'No match' };

    match.roundIndex++;
    if (match.roundIndex >= match.memeQueue.length) {
      match.phase = 'podium';
      await store.updateRoomSettings(code, { status: 'podium' });
      const latest = await store.getRoomSnapshot(code);
      const ranked = [...latest.members].sort((a, b) => b.score - a.score);
      if (ranked[0]) {
        await store.recordMatch({
          roomCode: code,
          winnerName: ranked[0].name,
          winnerScore: ranked[0].score,
          rounds: room.rounds,
        });
      }
      for (let i = 0; i < ranked.length; i++) {
        if (ranked[i].userId) {
          await store.incrementUserStats(ranked[i].userId, ranked[i].score, i === 0);
        }
      }
      await store.setRoomMatch(code, match);
      return { ok: true, code, room: await store.getRoomSnapshot(code), match, directoryChanged: true };
    }

    match.phase = 'reveal';
    match.turnIndex = 0;
    match.roundResults = [];
    match.chaosId = null;
    await store.setRoomMatch(code, match);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match };
  }

  if (type === 'back_to_room_lobby') {
    if (room.hostId !== clientId) return { ok: false, status: 403, error: 'Host only' };
    await store.setRoomMatch(code, null);
    await store.updateRoomSettings(code, { status: 'lobby' });
    await store.resetMemberScores(code);
    return { ok: true, code, room: await store.getRoomSnapshot(code), match: null, directoryChanged: true };
  }

  return { ok: false, status: 400, error: 'Unknown action' };
}

export async function handleRoomsHttp(req, res) {
  const store = await getStorage();
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET') {
    const code = sanitizeRoomCode(url.searchParams.get('code') || '');
    const clientId = sanitizeText(url.searchParams.get('clientId') || '', 64);
    if (!code) {
      return sendJsonRes(res, 200, {
        rooms: await store.listPublicRooms(),
        leaderboard: await store.getLeaderboard(),
      });
    }
    const room = await store.getRoomSnapshot(code);
    if (!room) return sendJsonRes(res, 404, { error: 'Room not found' });
    const match = await store.getRoomMatch(code);
    const signals = clientId ? await store.popRtcSignals(code, clientId) : [];
    return sendJsonRes(res, 200, { room, match, signals });
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJsonRes(res, 400, { error: 'Invalid JSON' });
    }
    const user = await getSessionUser(req);
    const clientId = sanitizeText(body.clientId || '', 64) || crypto.randomUUID();
    const resObj = await processRoomAction(store, {
      clientId,
      userId: user?.id || null,
      remoteIp: getClientIp(req),
      msg: body,
    });
    if (!resObj.ok) {
      return sendJsonRes(res, resObj.status || 400, { error: resObj.error });
    }
    return sendJsonRes(res, 200, {
      clientId,
      room: resObj.room || null,
      match: resObj.match || null,
      rooms: await store.listPublicRooms(),
      leaderboard: await store.getLeaderboard(),
    });
  }

  return sendJsonRes(res, 405, { error: 'Method Not Allowed' });
}
