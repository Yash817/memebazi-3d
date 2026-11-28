import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RealtimeDB } from '../db.js';
import { processRoomAction } from '../api_core.js';
import { hashPasscode, verifyPasscode, signSessionToken, verifySessionToken } from '../security.js';

const tmpDb = path.join(os.tmpdir(), `memebazi-e2e-${Date.now()}.db`);
const db = new RealtimeDB(tmpDb);

// 1. User Registration + Password Hash + Session Token
const passHash = hashPasscode('pass1234');
const u1 = db.createUser({
  id: 'usr-1',
  username: 'aman_op',
  displayName: 'Aman OP',
  avatarId: 'orangelegend',
  passHash,
});
assert.equal(u1.username, 'aman_op');
assert.equal(verifyPasscode('pass1234', db.getUserByUsername('aman_op').pass_hash), true);

const tok = signSessionToken({ uid: u1.id, exp: Date.now() + 60_000 }, 'test-secret');
assert.equal(verifySessionToken(tok, 'test-secret').uid, 'usr-1');
assert.equal(verifySessionToken(tok, 'wrong-secret'), null);

// 2. Room Create + Join + Chat + WebRTC Signal Relay + Full 3-Round Match
const createRes = await processRoomAction(db, {
  clientId: 'c1',
  userId: 'usr-1',
  msg: {
    type: 'create_room',
    roomName: 'Production Stage',
    visibility: 'public',
    pack: 'clean',
    rounds: 3,
    playerName: 'Aman OP',
    avatarId: 'orangelegend',
  },
});
assert.equal(createRes.ok, true);
const code = createRes.code;

const joinRes = await processRoomAction(db, {
  clientId: 'c2',
  userId: null,
  msg: {
    type: 'join_room',
    code,
    playerName: 'Priya',
    avatarId: 'shark',
  },
});
assert.equal(joinRes.ok, true);
assert.equal(joinRes.room.members.length, 2);

// WebRTC SDP Offer/Answer push & pop (Vercel HTTP signaling)
const sigRes = await processRoomAction(db, {
  clientId: 'c1',
  msg: { type: 'rtc_signal', code, toClientId: 'c2', signalType: 'offer', payload: { sdp: 'v=0...' } },
});
assert.equal(sigRes.ok, true);
const popped = db.popRtcSignals(code, 'c2');
assert.equal(popped.length, 1);
assert.equal(popped[0].fromClientId, 'c1');

// Start 3-round match and play all 3 rounds
await processRoomAction(db, { clientId: 'c1', msg: { type: 'game_start', code } });
for (let r = 0; r < 3; r++) {
  await processRoomAction(db, { clientId: 'c1', msg: { type: 'start_turns', code } });
  await processRoomAction(db, {
    clientId: 'c1',
    msg: { type: 'submit_turn_score', code, wordScore: 50, deliveryScore: 40, total: 90, transcript: 'cid' },
  });
  const roundEnd = await processRoomAction(db, {
    clientId: 'c2',
    msg: { type: 'submit_turn_score', code, wordScore: 20, deliveryScore: 25, total: 45, transcript: 'nahi' },
  });
  assert.equal(roundEnd.match.phase, 'verdict');
  const nextRes = await processRoomAction(db, { clientId: 'c1', msg: { type: 'next_round', code } });
  if (r < 2) assert.equal(nextRes.match.phase, 'reveal');
  else assert.equal(nextRes.match.phase, 'podium');
}

// Verify account wins/score updated cleanly
const updatedU1 = db.getUserById('usr-1');
assert.equal(updatedU1.wins, 1);
assert.ok(updatedU1.totalScore >= 270);

db.close();
fs.rmSync(tmpDb, { force: true });
console.log('End-to-end Auth, Room, WebRTC Signal & Match tests passed!');
