import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { getStorage } from './storage.js';
import {
  PUBLIC_DIR,
  getClientIp,
  getSessionUser,
  handleAuth,
  handleBgm,
  handleHealth,
  handleRoomsHttp,
  processRoomAction,
} from './api_core.js';
import {
  SECURITY_HEADERS,
  RateLimiter,
  isSafeStaticPath,
} from './security.js';

const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

const store = await getStorage();
const wsLimiter = new RateLimiter();
const socketsById = new Map(); // clientId -> ws

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

async function broadcastRoom(roomCode, payload) {
  const snap = await store.getRoomSnapshot(roomCode);
  if (!snap) return;
  for (const m of snap.members) {
    const targetWs = socketsById.get(m.id);
    if (targetWs) sendJson(targetWs, payload);
  }
}

async function broadcastPublicDirectory() {
  const rooms = await store.listPublicRooms();
  const leaderboard = await store.getLeaderboard();
  const msg = JSON.stringify({ type: 'directory_update', rooms, leaderboard });
  for (const ws of socketsById.values()) {
    if (ws.readyState === 1 && !ws.roomCode) {
      ws.send(msg);
    }
  }
}

async function emitRoomState(roomCode) {
  const room = await store.getRoomSnapshot(roomCode);
  if (!room) return;
  const match = await store.getRoomMatch(roomCode);
  await broadcastRoom(roomCode, { type: 'room_state', room, match });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health') return handleHealth(req, res);
  if (urlPath === '/api/bgm') return handleBgm(req, res);
  if (urlPath === '/api/auth') return handleAuth(req, res);
  if (urlPath === '/api/rooms') return handleRoomsHttp(req, res);

  if (!isSafeStaticPath(urlPath)) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, safeRel);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
      });
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 8192 });

wss.on('connection', async (ws, req) => {
  const clientId = crypto.randomUUID();
  const remoteIp = getClientIp(req);
  const sessionUser = await getSessionUser(req).catch(() => null);

  ws.clientId = clientId;
  ws.userId = sessionUser?.id || null;
  ws.roomCode = null;
  socketsById.set(clientId, ws);

  sendJson(ws, {
    type: 'welcome',
    clientId,
    rooms: await store.listPublicRooms(),
    leaderboard: await store.getLeaderboard(),
  });

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON payload' });
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (!wsLimiter.allow(`ws:${clientId}`, 50, 5000)) {
      sendJson(ws, { type: 'error', message: 'Thoda ruk jao! Rate limit hit hua.' });
      return;
    }

    if ((msg.type === 'create_room' || msg.type === 'join_room') && ws.roomCode) {
      await handleLeave(ws);
    }

    const res = await processRoomAction(store, {
      clientId,
      userId: ws.userId,
      remoteIp,
      msg: { ...msg, code: msg.code || ws.roomCode },
    });

    if (!res.ok) {
      sendJson(ws, { type: 'error', message: res.error });
      return;
    }

    if (msg.type === 'list_rooms') {
      sendJson(ws, { type: 'directory_update', rooms: res.rooms, leaderboard: res.leaderboard });
      return;
    }

    if (msg.type === 'leave_room') {
      await handleLeave(ws, res);
      sendJson(ws, {
        type: 'left_room',
        rooms: await store.listPublicRooms(),
        leaderboard: await store.getLeaderboard(),
      });
      return;
    }

    if (res.relay) {
      const targetWs = socketsById.get(res.relay.toId);
      if (targetWs) {
        sendJson(targetWs, {
          type: 'rtc_signal',
          fromClientId: res.relay.fromClientId,
          signalType: res.relay.signalType,
          payload: res.relay.payload,
        });
      }
      return;
    }

    if (msg.type === 'create_room' || msg.type === 'join_room') {
      ws.roomCode = res.code;
    }

    if (res.code) {
      await emitRoomState(res.code);
    }
    if (res.directoryChanged) {
      await broadcastPublicDirectory();
    }
  });

  ws.on('close', () => {
    socketsById.delete(clientId);
    if (ws.roomCode) {
      handleLeave(ws).catch(() => {});
    }
  });
});

async function handleLeave(ws, preRemoved = null) {
  const code = ws.roomCode;
  if (!code) return;
  ws.roomCode = null;
  const res = preRemoved || (await store.removeMember(code, ws.clientId));
  if (res.remaining > 0) {
    await emitRoomState(code);
    await broadcastRoom(code, { type: 'peer_left', clientId: ws.clientId });
  }
  await broadcastPublicDirectory();
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MEMEBAZI 3D running at http://127.0.0.1:${PORT}`);
});
