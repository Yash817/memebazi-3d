import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RateLimiter,
  clampInt,
  hashPasscode,
  isSafeStaticPath,
  sanitizeRoomCode,
  sanitizeText,
  verifyPasscode,
} from '../security.js';
import { RealtimeDB } from '../db.js';

// 1. Security helpers
assert.equal(isSafeStaticPath('/'), true);
assert.equal(isSafeStaticPath('/index.html'), true);
assert.equal(isSafeStaticPath('/assets/memes/cid-gadbad.mp3'), true);
assert.equal(isSafeStaticPath('/vendor/three/three.module.js'), true);
assert.equal(isSafeStaticPath('/node_modules/three/build/three.module.js'), false);
assert.equal(isSafeStaticPath('/server.js'), false);
assert.equal(isSafeStaticPath('/db.js'), false);
assert.equal(isSafeStaticPath('/data/memebazi.db'), false);
assert.equal(isSafeStaticPath('/../secret.txt'), false);
assert.equal(isSafeStaticPath('/.env'), false);

const hash = hashPasscode('secret123');
assert.ok(hash && hash.includes(':'));
assert.equal(verifyPasscode('secret123', hash), true);
assert.equal(verifyPasscode('wrongpass', hash), false);

assert.equal(sanitizeRoomCode('ab-12!'), 'AB12');
assert.equal(sanitizeRoomCode('x'), '');
assert.equal(sanitizeText('  hello\x00world  ', 20), 'helloworld');
assert.equal(clampInt(150, 0, 100), 100);
assert.equal(clampInt('abc', 0, 100), 0);

const rl = new RateLimiter();
assert.equal(rl.allow('k1', 2, 10_000), true);
assert.equal(rl.allow('k1', 2, 10_000), true);
assert.equal(rl.allow('k1', 2, 10_000), false);

// 2. Real-time SQLite DB lifecycle
const tmpDbPath = path.join(os.tmpdir(), `memebazi-test-${Date.now()}.db`);
const db = new RealtimeDB(tmpDbPath);

const roomSnap = db.createRoom({
  code: 'TEST99',
  name: 'CID Room',
  visibility: 'private',
  passHash: hash,
  hostId: 'u1',
  hostName: 'Aman',
  avatarId: 'orangelegend',
  pack: 'spicy',
  rounds: 3,
});
assert.equal(roomSnap.code, 'TEST99');
assert.equal(roomSnap.hasPasscode, true);
assert.equal(roomSnap.members.length, 1);
assert.equal(db.listPublicRooms().length, 0); // private rooms stay hidden from public list

db.addMember({ roomCode: 'TEST99', clientId: 'u2', name: 'Priya', avatarId: 'shark' });
db.addChat('TEST99', 'u2', 'Priya', 'chat', 'Hello studio!');
db.addMemberScore('TEST99', 'u2', 88, 1);

const snap2 = db.getRoomSnapshot('TEST99');
assert.equal(snap2.members.length, 2);
assert.equal(snap2.members[1].score, 88);
assert.equal(snap2.members[1].tomatoes, 1);
assert.ok(snap2.chat.some((c) => c.body === 'Hello studio!'));

// Host exit transfers host to remaining member
const leaveRes = db.removeMember('TEST99', 'u1');
assert.equal(leaveRes.remaining, 1);
assert.equal(leaveRes.newHostId, 'u2');

db.recordMatch({ roomCode: 'TEST99', winnerName: 'Priya', winnerScore: 88, rounds: 3 });
assert.equal(db.getLeaderboard()[0].name, 'Priya');

// Last member exit cleans up room
const lastLeave = db.removeMember('TEST99', 'u2');
assert.equal(lastLeave.remaining, 0);
assert.equal(db.getRoomSnapshot('TEST99'), null);

db.close();
fs.rmSync(tmpDbPath, { force: true });
console.log('Security & SQLite DB tests passed!');
