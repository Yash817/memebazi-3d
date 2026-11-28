import { AVATARS, getAvatar } from './avatars.js';
import { DEFAULT_MEMES, loadCustomMemes, saveCustomMeme } from './memes.js';
import { playSfx, playMemeAudio, computeMimicScore, MicMimicSession, playRecordedVoice, BgmController, saveUploadedBgm, clearSavedBgm } from './audio.js';
import { Stage3D } from './stage3d.js';
import { WebRTCVoiceMesh } from './webrtc.js';

const $ = (id) => document.getElementById(id);

const CHAOS_EFFECTS = [
  { id: 'tomato2x', label: 'DOUBLE TOMATO SPLAT!', fxMode: 'normal', desc: 'Loser par double tamatar barsenge!' },
  { id: 'chipmunk', label: 'CHIPMUNK SABOTAGE!', fxMode: 'chipmunk', desc: 'Loser ki voice squeaky chipmunk ban gayi!' },
  { id: 'demon', label: 'SLOW-MO DEMON FX!', fxMode: 'demon', desc: 'Loser ki awaaz bhaari monster ban gayi!' },
  { id: 'fart', label: 'FART SWAP SABOTAGE!', fxMode: 'fart', desc: 'Loser ki mimicry ko fart sound se badal diya!' },
  { id: 'echo', label: 'ECHO CHAMBER!', fxMode: 'echo', desc: 'Studio mein voice goonj rahi hai!' },
  { id: 'bonus', label: '+15 DRAMA BONUS!', fxMode: 'normal', desc: 'Sabse high energy wale ko +15 bonus points!' },
];

const state = {
  hubMode: 'online',
  mode: 'solo',
  rounds: 3,
  pack: 'all',
  muted: false,
  rtcMuted: false,
  customMemes: loadCustomMemes(),
  authMode: 'login',
  currentUser: null,

  // Real-time transport (WebSocket locally, automatic HTTP polling on Vercel)
  transport: 'ws', // 'ws' | 'http'
  ws: null,
  pollTimer: null,
  clientId: localStorage.getItem('memebazi_cid') || crypto.randomUUID?.() || `c-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  onlineProfile: { name: 'Player 1', avatarId: 'orangelegend' },
  activeRoom: null,
  onlineMatch: null,
  lastPhaseKey: '',
  unreadChat: 0,

  // Local state
  players: [],
  memeQueue: [],
  roundIndex: 0,
  turnIndex: 0,
  roundResults: [],
  activeChaos: CHAOS_EFFECTS[0],
  stopMemeAudio: null,
  activeMicSession: null,
  micTimerId: null,
  simTimerId: null,
  setupProfiles: [
    { name: 'Player 1', avatarId: 'orangelegend' },
    { name: 'Player 2', avatarId: 'shark' },
    { name: 'Player 3', avatarId: 'chaiuncle' },
    { name: 'Player 4', avatarId: 'ballerina' },
  ],
};

try {
  localStorage.setItem('memebazi_cid', state.clientId);
} catch {}

const stage3D = new Stage3D($('stage-3d'));
const bgm = new BgmController();

const rtcMesh = new WebRTCVoiceMesh({
  sendSignal: (toClientId, signalType, payload) => {
    sendAction({ type: 'rtc_signal', toClientId, signalType, payload });
  },
  onPeerLevel: (peerId, level) => {
    stage3D.setPeerAudioLevel(peerId, level);
  },
  onStatus: (status) => {
    const pill = $('rtc-status-pill');
    if (!pill) return;
    pill.textContent =
      status === 'mic-ready'
        ? 'Live Bi-Directional Mic: ON'
        : 'Live Voice: Listen Only (No Mic)';
  },
});

// ---------------- USER ACCOUNTS ----------------
async function refreshSession() {
  try {
    const resp = await fetch('/api/auth');
    if (!resp.ok) return;
    const data = await resp.json();
    applyUserSession(data.user || null);
  } catch {}
}

function applyUserSession(user) {
  state.currentUser = user;
  const btn = $('btn-auth');
  const statsPill = $('account-stats-pill');
  if (user) {
    btn.textContent = `@${user.username}`;
    statsPill.textContent = `@${user.username} • ${user.wins}W • ${user.totalScore} pts`;
    statsPill.classList.remove('hidden');
    state.onlineProfile.name = user.displayName || user.username;
    if (user.avatarId) state.onlineProfile.avatarId = user.avatarId;
    $('online-player-name').value = state.onlineProfile.name;
    syncOnlinePreview3D();
    $('auth-logged-out').classList.add('hidden');
    $('auth-logged-in').classList.remove('hidden');
    $('auth-user-summary').textContent = `Logged in as @${user.username} (${user.displayName}) — Wins: ${user.wins}, Total Score: ${user.totalScore}`;
  } else {
    btn.textContent = 'Account / Login';
    statsPill.classList.add('hidden');
    $('auth-logged-out').classList.remove('hidden');
    $('auth-logged-in').classList.add('hidden');
  }
}

$('btn-auth').addEventListener('click', () => {
  $('auth-error').textContent = '';
  $('modal-auth').classList.remove('hidden');
});
$('btn-close-auth').addEventListener('click', () => $('modal-auth').classList.add('hidden'));

document.querySelectorAll('#auth-mode-tabs .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#auth-mode-tabs .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.authMode = btn.dataset.auth;
    const isReg = state.authMode === 'register';
    $('auth-displayname').classList.toggle('hidden', !isReg);
    $('btn-auth-submit').textContent = isReg ? 'Create Account' : 'Log In';
    $('auth-error').textContent = '';
  });
});

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('auth-error').textContent = '';
  const username = $('auth-username').value.trim();
  const password = $('auth-password').value;
  const displayName = $('auth-displayname').value.trim();

  try {
    const resp = await fetch(`/api/auth?action=${state.authMode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        displayName,
        avatarId: state.onlineProfile.avatarId,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      $('auth-error').textContent = data.error || 'Auth failed';
      return;
    }
    applyUserSession(data.user);
    e.target.reset();
    $('modal-auth').classList.add('hidden');
    showToast(`Welcome @${data.user.username}!`);
  } catch {
    $('auth-error').textContent = 'Network error. Dobara try karo.';
  }
});

$('btn-auth-save-profile').addEventListener('click', async () => {
  try {
    const resp = await fetch('/api/auth?action=profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: state.onlineProfile.name,
        avatarId: state.onlineProfile.avatarId,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      applyUserSession(data.user);
      showToast('Account profile saved!');
    }
  } catch {}
});

$('btn-auth-logout').addEventListener('click', async () => {
  await fetch('/api/auth?action=logout', { method: 'POST' }).catch(() => {});
  applyUserSession(null);
  $('modal-auth').classList.add('hidden');
  showToast('Logged out.');
});

// ---------------- BGM CONTROLS ----------------
function updateBgmUi() {
  const btn = $('btn-bgm');
  const lbl = $('bgm-current-label');
  const tgl = $('btn-bgm-toggle');
  if (!bgm.trackUrl) {
    btn.textContent = 'BGM: Add Track';
    lbl.textContent = 'Abhi koi BGM track set nahi hai (flowmusic.app se export upload karein).';
    tgl.textContent = 'BGM: OFF';
  } else {
    btn.textContent = bgm.enabled ? 'BGM: ON' : 'BGM: OFF';
    lbl.textContent = `Active BGM: ${bgm.trackName} (${bgm.enabled ? 'Playing' : 'Paused'})`;
    tgl.textContent = bgm.enabled ? 'Pause BGM' : 'Play BGM';
  }
}

$('btn-bgm').addEventListener('click', () => {
  updateBgmUi();
  $('modal-bgm').classList.remove('hidden');
});
$('btn-close-bgm').addEventListener('click', () => $('modal-bgm').classList.add('hidden'));
$('btn-bgm-toggle').addEventListener('click', () => {
  bgm.setEnabled(!bgm.enabled);
  updateBgmUi();
});
$('btn-bgm-clear').addEventListener('click', async () => {
  await clearSavedBgm();
  bgm.setTrack(null, null);
  updateBgmUi();
});
$('bgm-file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  await saveUploadedBgm(file);
  bgm.setTrack(URL.createObjectURL(file), file.name);
  bgm.setEnabled(true);
  updateBgmUi();
  showToast(`BGM Loaded: ${file.name}`);
});

// ---------------- 3D CINEMATIC PRELOADER ----------------
function runPreloader() {
  const fill = $('preloader-bar-fill');
  const status = $('preloader-status');
  const enterBtn = $('btn-enter-studio');
  let pct = 15;
  fill.style.width = `${pct}%`;

  const timer = setInterval(() => {
    pct = Math.min(100, pct + 22);
    fill.style.width = `${pct}%`;
    if (pct >= 60) status.textContent = 'Accounts, WebRTC Voice & Real-Time DB Ready...';
    if (pct >= 100) {
      clearInterval(timer);
      status.textContent = '3D Studio Ready!';
      enterBtn.classList.remove('hidden');
      setTimeout(dismissPreloader, 500);
    }
  }, 220);

  enterBtn.addEventListener('click', dismissPreloader);
}

function dismissPreloader() {
  const ov = $('preloader-overlay');
  if (ov.classList.contains('fade-out')) return;
  ov.classList.add('fade-out');
  stage3D.setSceneState({ cameraMode: 'lobby' });
  bgm.ensurePlaying();
}

// ---------------- 2D FX OVERLAY ----------------
const fxCanvas = $('fx-canvas');
const fxCtx = fxCanvas.getContext('2d');
const fxEntities = [];
let fxAnimating = false;

function resizeFxCanvas() {
  fxCanvas.width = window.innerWidth;
  fxCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeFxCanvas);
resizeFxCanvas();

function startFxLoop() {
  if (fxAnimating) return;
  fxAnimating = true;
  const step = () => {
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    for (let i = fxEntities.length - 1; i >= 0; i--) {
      const e = fxEntities[i];
      e.x += e.vx;
      e.y += e.vy;
      e.vy += e.gravity;
      e.life -= 0.024;
      if (e.life <= 0) {
        fxEntities.splice(i, 1);
        continue;
      }
      fxCtx.globalAlpha = Math.max(0, e.life);
      fxCtx.fillStyle = e.color;
      fxCtx.beginPath();
      fxCtx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      fxCtx.fill();
      fxCtx.globalAlpha = 1;
    }
    if (fxEntities.length > 0) requestAnimationFrame(step);
    else {
      fxAnimating = false;
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }
  };
  requestAnimationFrame(step);
}

function spawnScreenSplat(el) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height * 0.4;
  const colors = ['#ef233c', '#d90429', '#ff4d6d', '#ffbe0b'];
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 2 + Math.random() * 6;
    fxEntities.push({
      x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2,
      gravity: 0.25, size: 3 + Math.random() * 5, color: colors[i % colors.length], life: 1,
    });
  }
  startFxLoop();
}

function showToast(msg) {
  const el = $('toast-banner');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3800);
}

// ---------------- DUAL REAL-TIME CLIENT (WS + VERCEL HTTP POLLING) ----------------
async function sendAction(obj) {
  if (state.transport === 'ws' && state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify(obj));
    return;
  }
  try {
    const payload = { ...obj, clientId: state.clientId, code: obj.code || state.activeRoom?.code };
    const resp = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      if (data.error) showToast(data.error);
      return;
    }
    if (data.clientId) state.clientId = data.clientId;
    if (obj.type === 'leave_room') {
      renderPublicDirectory(data.rooms || [], data.leaderboard || []);
      return;
    }
    if (data.room) {
      await handleRoomStateUpdate(data.room, data.match);
    } else if (data.rooms) {
      renderPublicDirectory(data.rooms, data.leaderboard);
    }
  } catch {
    showToast('Server connection issue.');
  }
}

function startHttpPolling() {
  state.transport = 'http';
  $('net-pill').textContent = 'LIVE CLOUD • HTTP';
  $('net-pill').classList.remove('offline');
  if (state.pollTimer) clearInterval(state.pollTimer);
  let pollInFlight = false;
  let consecutiveErrors = 0;

  const poll = async () => {
    if (pollInFlight) return;
    pollInFlight = true;
    try {
      const code = state.activeRoom?.code;
      const url = code
        ? `/api/rooms?code=${encodeURIComponent(code)}&clientId=${encodeURIComponent(state.clientId)}`
        : '/api/rooms';
      const resp = await fetch(url);
      if (!resp.ok) {
        // Only bail out of room on repeated 404s (room deleted), not transient errors
        if (resp.status === 404) {
          consecutiveErrors++;
          if (consecutiveErrors >= 3) {
            showToast('Room not found — host ne room close kar diya.');
            state.activeRoom = null;
            if (state.pollTimer) clearInterval(state.pollTimer);
          }
        }
        return;
      }
      consecutiveErrors = 0;
      const data = await resp.json();
      if (code && data.room) {
        // ⚠️ handleRoomStateUpdate MUST run before signals so initLocalMic() sets up localStream first
        await handleRoomStateUpdate(data.room, data.match);
        if (Array.isArray(data.signals)) {
          for (const sig of data.signals) {
            await rtcMesh.handleSignal(sig.fromClientId, sig.signalType, sig.payload);
          }
        }
      } else if (data.rooms) {
        renderPublicDirectory(data.rooms, data.leaderboard);
      }
    } catch {} finally {
      pollInFlight = false;
    }
  };

  poll();
  state.pollTimer = setInterval(poll, 900);
}

function connectRealtime() {
  const urlCode = new URLSearchParams(location.search).get('room');
  if (urlCode) {
    $('jr-code').value = urlCode.toUpperCase();
  }

  // Vercel Serverless doesn't host stateful WebSockets -> use HTTP sync directly
  if (location.hostname.endsWith('.vercel.app')) {
    startHttpPolling();
    return;
  }

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let opened = false;
  const ws = new WebSocket(`${proto}//${location.host}`);
  state.ws = ws;

  const fallbackTimer = setTimeout(() => {
    if (!opened) {
      try { ws.close(); } catch {}
      startHttpPolling();
    }
  }, 1800);

  ws.onopen = () => {
    opened = true;
    clearTimeout(fallbackTimer);
    state.transport = 'ws';
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    $('net-pill').textContent = 'LIVE DB • WS';
    $('net-pill').classList.remove('offline');
  };

  ws.onclose = () => {
    if (!opened) {
      startHttpPolling();
      return;
    }
    $('net-pill').textContent = 'RECONNECTING...';
    $('net-pill').classList.add('offline');
    setTimeout(connectRealtime, 2000);
  };

  ws.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    if (msg.type === 'welcome') {
      state.clientId = msg.clientId;
      renderPublicDirectory(msg.rooms, msg.leaderboard);
    } else if (msg.type === 'directory_update' || msg.type === 'left_room') {
      renderPublicDirectory(msg.rooms, msg.leaderboard);
    } else if (msg.type === 'error') {
      showToast(msg.message);
    } else if (msg.type === 'rtc_signal') {
      rtcMesh.handleSignal(msg.fromClientId, msg.signalType, msg.payload);
    } else if (msg.type === 'room_state') {
      handleRoomStateUpdate(msg.room, msg.match);
    }
  };
}

function renderPublicDirectory(rooms = [], leaderboard = []) {
  const list = $('public-rooms-list');
  list.innerHTML = '';
  if (!rooms.length) {
    list.innerHTML = '<div class="mic-tip">Abhi koi public room active nahi hai — left side se naya banao!</div>';
  } else {
    rooms.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'room-list-item';
      row.innerHTML = `
        <div>
          <strong>${escapeHtml(r.name)}</strong> <span class="tag-chip">${escapeHtml(r.code)}</span>
          <small style="color:var(--muted);margin-left:6px;">${r.memberCount}/4 • ${escapeHtml(r.pack)}</small>
        </div>
        <button type="button" class="mini-btn" style="background:var(--accent);color:#140f24;">Join</button>
      `;
      row.querySelector('button').addEventListener('click', () => {
        sendAction({
          type: 'join_room',
          code: r.code,
          playerName: state.onlineProfile.name,
          avatarId: state.onlineProfile.avatarId,
        });
      });
      list.appendChild(row);
    });
  }

  const lb = $('leaderboard-list');
  lb.innerHTML = '';
  if (!leaderboard.length) {
    lb.innerHTML = '<span class="mic-tip">Abhi koi match complete nahi hua.</span>';
  } else {
    leaderboard.slice(0, 5).forEach((row) => {
      const chip = document.createElement('span');
      chip.className = 'leader-chip';
      chip.textContent = `${row.name}: ${row.score} pts`;
      lb.appendChild(chip);
    });
  }
}

async function handleRoomStateUpdate(room, match) {
  const wasInRoom = Boolean(state.activeRoom);
  state.activeRoom = room;
  state.onlineMatch = match;

  if (!wasInRoom) {
    await rtcMesh.initLocalMic();
    await rtcMesh.attachLocalTracksToPeers();
  }
  await rtcMesh.syncMembers(state.clientId, room.members);

  // setPlayers is now internally idempotent — only rebuilds on membership change
  stage3D.setPlayers(room.members);
  renderRoomChat(room.chat);

  if (!match || room.status === 'lobby') {
    state.lastPhaseKey = '';
    bgm.setDucked(false);
    showScreen('screen-room-lobby');
    $('btn-rtc-mute').classList.remove('hidden');
    $('btn-chat-toggle').classList.add('hidden');
    $('stage-chat-drawer').classList.add('hidden');
    $('room-badge-title').textContent = room.name;
    $('room-code-display').textContent = room.code;
    $('room-lock-badge').textContent = room.visibility === 'private' ? 'PRIVATE' : 'PUBLIC';
    stage3D.setSceneState({ cameraMode: 'wide' });

    const strip = $('room-members-strip');
    strip.innerHTML = '';
    room.members.forEach((m) => {
      const av = getAvatar(m.avatarId);
      const chip = document.createElement('div');
      chip.className = 'hud-chip';
      chip.innerHTML = `
        <div class="hud-chip-av">${av.svg('idle')}</div>
        <span>${escapeHtml(m.name)}${m.id === room.hostId ? ' (Host)' : ''}${m.isMuted ? ' [Muted]' : ''}</span>
      `;
      strip.appendChild(chip);
    });

    const isHost = room.hostId === state.clientId;
    $('btn-room-start').classList.toggle('hidden', !isHost);
    $('room-wait-note').textContent = isHost
      ? 'Invite link share karo aur Start dabao — aap dono ki live voice har turn mein sunai degi!'
      : 'Host ke Start karne ka intezaar hai — tab tak live mic par baat karo!';
    renderHudScorecards(room.members);
    return;
  }

  $('btn-rtc-mute').classList.remove('hidden');
  $('btn-chat-toggle').classList.remove('hidden');

  if (match.phase === 'podium') {
    bgm.setDucked(false);
    showOnlinePodium(room);
    refreshSession();
    return;
  }

  showScreen('screen-stage');
  $('round-pill').textContent = `ROUND ${match.roundIndex + 1} / ${match.memeQueue.length}`;

  const memeId = match.memeQueue[match.roundIndex];
  const meme = getAllMemes().find((m) => m.id === memeId) || DEFAULT_MEMES[0];
  const phaseKey = `${match.roundIndex}:${match.phase}:${match.turnIndex}`;
  const phaseChanged = state.lastPhaseKey !== phaseKey;
  state.lastPhaseKey = phaseKey;

  if (match.phase === 'reveal') {
    $('phase-pill').textContent = 'REVEAL';
    renderHudScorecards(room.members);
    stage3D.setSceneState({ cameraMode: 'reveal' });
    showStagePanel('phase-meme');

    const isHost = room.hostId === state.clientId;
    $('btn-go-mic').classList.toggle('hidden', !isHost);
    $('meme-tag').textContent = meme.tag || 'Viral';
    $('meme-title').textContent = meme.title;
    $('meme-phrase').textContent = `"${meme.phrase}"`;
    $('meme-avatar-box').innerHTML = getAvatar(meme.avatarId).svg('singing');
    // Show waiting note for non-host so they know why the button is hidden
    const revealNote = $('reveal-wait-note');
    if (revealNote) revealNote.textContent = isHost ? '' : `${room.members.find(m => m.id === room.hostId)?.name || 'Host'} GO! Mic button dabayenge — tab turn shuru hoga.`;

    if (phaseChanged) {
      buildWaveBars();
      playCurrentMeme(meme);
    }
  } else if (match.phase === 'mic_turn') {
    bgm.setDucked(true);
    const activePlayer = room.members[match.turnIndex] || room.members[0];
    const isMyTurn = activePlayer.id === state.clientId;
    $('phase-pill').textContent = 'GO! LIVE MIC';
    renderHudScorecards(room.members, activePlayer.id);
    stage3D.setSceneState({ cameraMode: 'perform', activePlayerId: activePlayer.id });
    showStagePanel('phase-mic');

    $('turn-banner').textContent = isMyTurn ? 'AAPKA TURN! Mic Par Mimic Karo!' : `${activePlayer.name} Live Mimic Kar Rahe Hain!`;
    $('mic-target-phrase').textContent = `"${meme.phrase}"`;

    if (phaseChanged) {
      $('mic-vu-fill').style.width = '0%';
      $('mic-timer-fill').style.width = '100%';
      $('live-transcript').classList.add('hidden');
      $('btn-start-mic').classList.toggle('hidden', !isMyTurn);
      $('btn-start-mic').disabled = false;
      $('btn-stop-mic').classList.add('hidden');
      $('btn-simulate-mic').classList.toggle('hidden', !isMyTurn);
      $('btn-simulate-mic').disabled = false;
      $('mic-status-text').textContent = isMyTurn
        ? 'Mic button dabao — room mein sabko aapki live mimicry sunai degi!'
        : `${activePlayer.name} ki live mimicry suno!`;
    }
  } else if (match.phase === 'verdict' && phaseChanged) {
    const chaosObj = CHAOS_EFFECTS.find((c) => c.id === match.chaosId) || CHAOS_EFFECTS[0];
    state.activeChaos = chaosObj;
    runChaosWheelThenVerdict(meme, match.roundResults, match.winnerIds, match.loserIds, room.members, room.hostId === state.clientId, match.roundIndex, match.memeQueue.length);
  }
}

function renderRoomChat(messages = []) {
  const renderInto = (box) => {
    box.innerHTML = '';
    messages.forEach((m) => {
      const div = document.createElement('div');
      div.className = `chat-line ${m.type === 'system' ? 'system' : ''}`;
      div.innerHTML = m.type === 'system'
        ? escapeHtml(m.body)
        : `<strong>${escapeHtml(m.senderName)}:</strong> ${escapeHtml(m.body)}`;
      box.appendChild(div);
    });
    box.scrollTop = box.scrollHeight;
  };
  renderInto($('room-chat-messages'));
  renderInto($('stage-chat-messages'));
  state.unreadChat = !$('stage-chat-drawer').classList.contains('hidden') ? 0 : messages.length;
  $('btn-chat-toggle').textContent = `Chat (${state.unreadChat})`;
}

// ---------------- NAVIGATION & HUB CONTROLS ----------------
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(screenId).classList.add('active');
  const inHub = screenId === 'screen-lobby';
  $('btn-home').classList.toggle('hidden', inHub);
  $('stage-hud-center').classList.toggle('hidden', inHub);
}

function showStagePanel(panelId) {
  document.querySelectorAll('.stage-panel').forEach((p) => p.classList.remove('active'));
  $(panelId).classList.add('active');
}

function setupSegmented(containerId, attr, onSelect) {
  const container = $(containerId);
  container.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      onSelect(btn.dataset[attr]);
    });
  });
}

setupSegmented('hub-mode-tabs', 'hub', (val) => {
  state.hubMode = val;
  $('hub-online-panel').classList.toggle('hidden', val !== 'online');
  $('hub-local-panel').classList.toggle('hidden', val !== 'local');
  if (val === 'online') syncOnlinePreview3D();
  else renderLobbyPlayers();
});
setupSegmented('mode-selector', 'mode', (val) => { state.mode = val; renderLobbyPlayers(); });
setupSegmented('rounds-selector', 'rounds', (val) => { state.rounds = Number(val); });
setupSegmented('pack-selector', 'pack', (val) => { state.pack = val; });

function syncOnlinePreview3D() {
  stage3D.setPlayers([{ id: 'preview', name: state.onlineProfile.name, avatarId: state.onlineProfile.avatarId }]);
  stage3D.setSceneState({ cameraMode: 'lobby' });
  const av = getAvatar(state.onlineProfile.avatarId);
  $('online-avatar-preview').innerHTML = av.svg('idle');
  $('online-avatar-label').textContent = av.name;
}

$('online-player-name').addEventListener('input', (e) => {
  state.onlineProfile.name = e.target.value.trim() || 'Player 1';
  syncOnlinePreview3D();
});

const cycleOnlineAvatar = (dir) => {
  const idx = AVATARS.findIndex((a) => a.id === state.onlineProfile.avatarId);
  const next = (idx + dir + AVATARS.length) % AVATARS.length;
  state.onlineProfile.avatarId = AVATARS[next].id;
  syncOnlinePreview3D();
};
$('btn-av-prev').addEventListener('click', () => cycleOnlineAvatar(-1));
$('btn-av-next').addEventListener('click', () => cycleOnlineAvatar(1));

$('cr-visibility').addEventListener('change', (e) => {
  $('cr-passcode').classList.toggle('hidden', e.target.value !== 'private');
});

$('create-room-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sendAction({
    type: 'create_room',
    roomName: $('cr-name').value.trim(),
    visibility: $('cr-visibility').value,
    passcode: $('cr-passcode').value,
    pack: $('cr-pack').value,
    rounds: Number($('cr-rounds').value),
    playerName: state.onlineProfile.name,
    avatarId: state.onlineProfile.avatarId,
  });
});

$('join-code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sendAction({
    type: 'join_room',
    code: $('jr-code').value.trim(),
    passcode: $('jr-pass').value,
    playerName: state.onlineProfile.name,
    avatarId: state.onlineProfile.avatarId,
  });
});

function exitCurrentRoom() {
  cleanupActiveTurn();
  rtcMesh.destroyAll();
  const oldCode = state.activeRoom?.code;
  state.activeRoom = null;
  state.onlineMatch = null;
  bgm.setDucked(false);
  $('btn-rtc-mute').classList.add('hidden');
  $('btn-chat-toggle').classList.add('hidden');
  $('stage-chat-drawer').classList.add('hidden');
  sendAction({ type: 'leave_room', code: oldCode });
  showScreen('screen-lobby');
  syncOnlinePreview3D();
}

$('btn-leave-room').addEventListener('click', exitCurrentRoom);
$('btn-home').addEventListener('click', () => {
  if (state.activeRoom) exitCurrentRoom();
  else {
    cleanupActiveTurn();
    bgm.setDucked(false);
    showScreen('screen-lobby');
    renderLobbyPlayers();
  }
});

async function shareRoomInvite() {
  if (!state.activeRoom) return;
  const url = `${location.origin}/?room=${state.activeRoom.code}`;
  const text = `MEMEBAZI 3D mein aao! Room Code: ${state.activeRoom.code}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'MEMEBAZI 3D Room Invite', text, url });
      return;
    } catch {}
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Invite Link Copied: ${url}`);
  } catch {
    showToast(`Room Code: ${state.activeRoom.code}`);
  }
}

$('btn-copy-invite').addEventListener('click', shareRoomInvite);
$('btn-share-room').addEventListener('click', shareRoomInvite);
$('btn-room-start').addEventListener('click', () => sendAction({ type: 'game_start' }));

$('btn-rtc-mute').addEventListener('click', () => {
  state.rtcMuted = !state.rtcMuted;
  rtcMesh.setMuted(state.rtcMuted);
  $('btn-rtc-mute').textContent = state.rtcMuted ? 'Live Mic: MUTED' : 'Live Mic: ON';
  sendAction({ type: 'update_profile', isMuted: state.rtcMuted });
});

$('btn-chat-toggle').addEventListener('click', () => {
  $('stage-chat-drawer').classList.toggle('hidden');
  state.unreadChat = 0;
  $('btn-chat-toggle').textContent = 'Chat (0)';
});
$('btn-close-stage-chat').addEventListener('click', () => $('stage-chat-drawer').classList.add('hidden'));

const bindChatSubmit = (formId, inputId) => {
  $(formId).addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $(inputId).value.trim();
    if (!val) return;
    sendAction({ type: 'chat_message', body: val });
    $(inputId).value = '';
  });
};
bindChatSubmit('room-chat-form', 'room-chat-input');
bindChatSubmit('stage-chat-form', 'stage-chat-input');

// ---------------- LOCAL MODE LOBBY ----------------
function playerCountForMode(mode) {
  if (mode === 'duo') return 2;
  if (mode === 'squad') return 4;
  return 1;
}

function syncLocalPreview3D() {
  const count = playerCountForMode(state.mode);
  const preview = [];
  for (let i = 0; i < count; i++) {
    preview.push({
      id: `p${i}`,
      name: state.setupProfiles[i].name || `Player ${i + 1}`,
      avatarId: state.setupProfiles[i].avatarId,
    });
  }
  if (state.mode === 'solo') preview.push({ id: 'bot', name: 'Meme Bot 3000', avatarId: 'sigma' });
  stage3D.setPlayers(preview);
  stage3D.setSceneState({ cameraMode: 'lobby' });
}

function renderLobbyPlayers() {
  const count = playerCountForMode(state.mode);
  const grid = $('players-setup-grid');
  grid.innerHTML = '';

  for (let i = 0; i < count; i++) {
    const profile = state.setupProfiles[i];
    const avatar = getAvatar(profile.avatarId);
    const card = document.createElement('div');
    card.className = 'player-setup-card';
    card.innerHTML = `
      <div class="avatar-wrap">${avatar.svg('idle')}</div>
      <input type="text" value="${escapeHtml(profile.name)}" maxlength="16" aria-label="Player ${i + 1} name" />
      <div class="avatar-picker-row">
        <button type="button" class="mini-btn" data-dir="-1">&lt;</button>
        <span>${avatar.name}</span>
        <button type="button" class="mini-btn" data-dir="1">&gt;</button>
      </div>
    `;
    card.querySelector('input').addEventListener('input', (e) => {
      profile.name = e.target.value.trim() || `Player ${i + 1}`;
      syncLocalPreview3D();
    });
    card.querySelectorAll('.mini-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = Number(btn.dataset.dir);
        const curIdx = AVATARS.findIndex((a) => a.id === profile.avatarId);
        const nextIdx = (curIdx + dir + AVATARS.length) % AVATARS.length;
        profile.avatarId = AVATARS[nextIdx].id;
        renderLobbyPlayers();
      });
    });
    grid.appendChild(card);
  }
  if (state.hubMode === 'local') syncLocalPreview3D();
}

$('btn-mute').addEventListener('click', () => {
  state.muted = !state.muted;
  $('btn-mute').textContent = state.muted ? 'SFX: OFF' : 'SFX: ON';
  $('btn-mute').setAttribute('aria-pressed', String(state.muted));
  if (state.muted && state.stopMemeAudio) state.stopMemeAudio();
});

// ---------------- ROOM MIC MUTE/UNMUTE ----------------
// btn-room-mic: visible in Room Lobby — lets players mute/unmute their voice before & during game
{
  const btn = $('btn-room-mic');
  if (btn) {
    btn.addEventListener('click', () => {
      rtcMesh.unlockAudio(); // Resume AudioContext on user gesture
      state.rtcMuted = !state.rtcMuted;
      rtcMesh.setMuted(state.rtcMuted);
      btn.textContent = state.rtcMuted ? '🔇 Room Mic: MUTED' : '🎙 Room Mic: ON';
      btn.setAttribute('aria-pressed', String(state.rtcMuted));
      if (state.activeRoom) sendAction({ type: 'update_profile', isMuted: state.rtcMuted });
    });
  }
}

// ---------------- CUSTOM MEME DECK MODAL ----------------
function getAllMemes() {
  return [...state.customMemes, ...DEFAULT_MEMES];
}

function renderDeckModal() {
  const list = $('deck-list');
  list.innerHTML = '';
  getAllMemes().forEach((m) => {
    const item = document.createElement('div');
    item.className = 'deck-item';
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(m.title)}</strong> <span class="tag-chip">${escapeHtml(m.tag || 'Custom')}</span>
        <small>"${escapeHtml(m.phrase)}"</small>
      </div>
      <button type="button" class="mini-btn">Play</button>
    `;
    item.querySelector('button').addEventListener('click', () => {
      if (state.stopMemeAudio) state.stopMemeAudio();
      state.stopMemeAudio = playMemeAudio(m, { muted: state.muted });
    });
    list.appendChild(item);
  });
}

$('btn-deck').addEventListener('click', () => {
  renderDeckModal();
  $('modal-custom-meme').classList.remove('hidden');
});
$('btn-close-modal').addEventListener('click', () => $('modal-custom-meme').classList.add('hidden'));

$('custom-meme-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('cm-title').value.trim();
  const phrase = $('cm-phrase').value.trim();
  const lang = $('cm-lang').value;
  const roast = $('cm-roast').value.trim() || 'Custom meme mimic failed! Tamatar incoming!';
  const file = $('cm-audio').files[0];
  if (!title || !phrase) return;

  const words = phrase.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  const newMeme = {
    id: `custom-${Date.now()}`,
    title,
    tag: 'Custom Desi',
    pack: 'clean',
    phrase,
    keywords: words,
    lang,
    durationMs: Math.max(2500, Math.min(6000, words.length * 500)),
    cadenceBeats: Math.max(3, Math.round(words.length * 0.7)),
    avatarId: AVATARS[Math.floor(Math.random() * AVATARS.length)].id,
    roast,
  };
  if (file) newMeme.audioDataUrl = URL.createObjectURL(file);

  state.customMemes.unshift(newMeme);
  const storable = { ...newMeme };
  delete storable.audioDataUrl;
  saveCustomMeme(storable);
  e.target.reset();
  renderDeckModal();
});

// ---------------- LOCAL GAME LOOP ----------------
function buildMemeQueue(roundsCount) {
  let pool = getAllMemes();
  if (state.pack === 'clean') {
    const filtered = pool.filter((m) => m.pack === 'clean' || !m.pack);
    if (filtered.length >= roundsCount) pool = filtered;
  } else if (state.pack === 'spicy') {
    const filtered = pool.filter((m) => m.pack === 'spicy');
    if (filtered.length >= roundsCount) pool = filtered;
  }
  return [...pool].sort(() => Math.random() - 0.5).slice(0, roundsCount);
}

function startLocalGame() {
  cleanupActiveTurn();
  state.activeRoom = null;
  state.onlineMatch = null;
  const count = playerCountForMode(state.mode);
  state.players = [];
  for (let i = 0; i < count; i++) {
    const prof = state.setupProfiles[i];
    state.players.push({
      id: `p${i}`, name: prof.name || `Player ${i + 1}`, avatarId: prof.avatarId,
      score: 0, tomatoes: 0, isBot: false,
    });
  }
  if (state.mode === 'solo') {
    state.players.push({ id: 'bot', name: 'Meme Bot 3000', avatarId: 'sigma', score: 0, tomatoes: 0, isBot: true });
  }
  stage3D.setPlayers(state.players);
  state.memeQueue = buildMemeQueue(state.rounds);
  state.roundIndex = 0;
  showScreen('screen-stage');
  startLocalRound();
}

$('btn-start-game').addEventListener('click', startLocalGame);
$('btn-play-again').addEventListener('click', () => {
  if (state.activeRoom) {
    if (state.activeRoom.hostId === state.clientId) sendAction({ type: 'game_start' });
  } else {
    startLocalGame();
  }
});
$('btn-back-lobby').addEventListener('click', () => {
  if (state.activeRoom) sendAction({ type: 'back_to_room_lobby' });
  else {
    showScreen('screen-lobby');
    renderLobbyPlayers();
  }
});

function renderHudScorecards(playersList, activePlayerId = null, splattedIds = []) {
  const hud = $('stage-hud-center');
  hud.innerHTML = '';
  playersList.forEach((p) => {
    const av = getAvatar(p.avatarId);
    const isSplatted = splattedIds.includes(p.id);
    const mood = isSplatted ? 'splatted' : activePlayerId === p.id ? 'singing' : 'idle';
    const chip = document.createElement('div');
    chip.className = `hud-chip ${activePlayerId === p.id ? 'active-turn' : ''} ${isSplatted ? 'splatted-card' : ''}`;
    chip.innerHTML = `<div class="hud-chip-av">${av.svg(mood)}</div><span>${escapeHtml(p.name)}: <strong>${p.score}</strong></span>`;
    hud.appendChild(chip);
  });
}

function buildWaveBars() {
  const barsContainer = $('meme-wave-bars');
  barsContainer.innerHTML = '';
  for (let i = 0; i < 20; i++) {
    const bar = document.createElement('div');
    bar.className = 'wave-bar';
    barsContainer.appendChild(bar);
  }
}

function startLocalRound() {
  const meme = state.memeQueue[state.roundIndex];
  state.turnIndex = 0;
  state.roundResults = [];

  $('round-pill').textContent = `ROUND ${state.roundIndex + 1} / ${state.rounds}`;
  $('phase-pill').textContent = 'REVEAL';
  renderHudScorecards(state.players);
  stage3D.setSceneState({ cameraMode: 'reveal' });
  showStagePanel('phase-meme');
  $('btn-go-mic').classList.remove('hidden');

  $('meme-tag').textContent = meme.tag || 'Viral';
  $('meme-title').textContent = meme.title;
  $('meme-phrase').textContent = `"${meme.phrase}"`;
  $('meme-avatar-box').innerHTML = getAvatar(meme.avatarId).svg('singing');
  buildWaveBars();
  playCurrentMeme(meme);
}

function playCurrentMeme(meme) {
  if (state.stopMemeAudio) state.stopMemeAudio();
  bgm.setDucked(true);
  const bars = Array.from($('meme-wave-bars').children);
  state.stopMemeAudio = playMemeAudio(meme, {
    muted: state.muted,
    onTick: (level) => {
      stage3D.setAudioLevel(level);
      bars.forEach((bar, idx) => {
        const wave = Math.abs(Math.sin(performance.now() / 120 + idx * 0.55));
        bar.style.height = `${Math.round(6 + level * wave * 24)}px`;
      });
    },
    onDone: () => {
      stage3D.setAudioLevel(0);
      bgm.setDucked(false);
      bars.forEach((b) => { b.style.height = '8px'; });
    },
  });
}

function getActiveMeme() {
  if (state.activeRoom && state.onlineMatch) {
    const id = state.onlineMatch.memeQueue[state.onlineMatch.roundIndex];
    return getAllMemes().find((m) => m.id === id) || DEFAULT_MEMES[0];
  }
  return state.memeQueue[state.roundIndex];
}

$('btn-replay-meme').addEventListener('click', () => playCurrentMeme(getActiveMeme()));

$('btn-go-mic').addEventListener('click', () => {
  rtcMesh.unlockAudio(); // User gesture — unlock AudioContext for peer audio
  if (state.stopMemeAudio) state.stopMemeAudio();
  stage3D.setAudioLevel(0);
  const btn = $('btn-go-mic');
  btn.disabled = true;
  setTimeout(() => { btn.disabled = false; }, 3000);
  if (state.activeRoom) sendAction({ type: 'start_turns' });
  else prepareLocalTurn();
});

// ---------------- MIC PERFORMANCE TURN ----------------
function prepareLocalTurn() {
  bgm.setDucked(true);
  const player = state.players[state.turnIndex];
  const meme = getActiveMeme();

  stage3D.setSceneState({ cameraMode: 'perform', activePlayerId: player.id });
  renderHudScorecards(state.players, player.id);

  if (player.isBot) {
    runBotTurn(player, meme);
    return;
  }

  $('phase-pill').textContent = 'GO! MIC ON';
  showStagePanel('phase-mic');
  $('turn-banner').textContent = `${player.name} ka Turn!`;
  $('mic-target-phrase').textContent = `"${meme.phrase}"`;
  $('mic-vu-fill').style.width = '0%';
  $('mic-timer-fill').style.width = '100%';
  $('mic-status-text').textContent = 'Mic button dabao aur 3D mic par mimic karo!';
  $('live-transcript').classList.add('hidden');
  $('btn-start-mic').classList.remove('hidden');
  $('btn-start-mic').disabled = false;
  $('btn-stop-mic').classList.add('hidden');
  $('btn-simulate-mic').classList.remove('hidden');
  $('btn-simulate-mic').disabled = false;
}

function runBotTurn(bot, meme) {
  $('phase-pill').textContent = 'BOT MIMIC';
  showStagePanel('phase-mic');
  $('turn-banner').textContent = `${bot.name} Mic Par Aa Raha Hai...`;
  $('mic-target-phrase').textContent = `"${meme.phrase}"`;
  $('btn-start-mic').classList.add('hidden');
  $('btn-stop-mic').classList.add('hidden');
  $('btn-simulate-mic').classList.add('hidden');
  $('mic-status-text').textContent = 'Meme Bot 3D stage par mimicry kar raha hai...';

  let step = 0;
  const botInterval = setInterval(() => {
    step++;
    const lvl = 0.3 + Math.random() * 0.65;
    stage3D.setAudioLevel(lvl);
    $('mic-vu-fill').style.width = `${Math.round(lvl * 100)}%`;
    $('mic-timer-fill').style.width = `${Math.max(0, 100 - step * 10)}%`;
    if (step >= 10) {
      clearInterval(botInterval);
      stage3D.setAudioLevel(0);
      const botScore = 52 + Math.floor(Math.random() * 34);
      recordLocalTurnResult(bot, {
        total: botScore, wordScore: Math.round(botScore * 0.55),
        deliveryScore: Math.round(botScore * 0.45), silent: false, transcript: meme.phrase, audioUrl: null,
      });
    }
  }, 140);
}

$('btn-start-mic').addEventListener('click', async () => {
  rtcMesh.unlockAudio(); // User gesture — unlock AudioContext so peers can hear audio
  const meme = getActiveMeme();
  $('btn-start-mic').disabled = true;
  $('btn-simulate-mic').disabled = true;

  // Ensure peer players hear this player's live mimicry over WebRTC!
  if (state.activeRoom && state.rtcMuted) {
    state.rtcMuted = false;
    rtcMesh.setMuted(false);
    const roomMicBtn = $('btn-room-mic');
    if (roomMicBtn) { roomMicBtn.textContent = '🎙 Room Mic: ON'; roomMicBtn.setAttribute('aria-pressed', 'false'); }
    $('btn-rtc-mute').textContent = 'Live Mic: ON';
    sendAction({ type: 'update_profile', isMuted: false });
  }

  const session = new MicMimicSession(meme, {
    sharedStream: state.activeRoom ? rtcMesh.localStream : null,
  });
  state.activeMicSession = session;
  const ok = await session.start({
    onLevel: (lvl) => {
      stage3D.setAudioLevel(lvl);
      $('mic-vu-fill').style.width = `${Math.round(lvl * 100)}%`;
    },
    onTranscript: (text) => {
      if (text) {
        $('live-transcript').classList.remove('hidden');
        $('live-transcript').textContent = `Sunai diya: "${text}"`;
      }
    },
    onError: () => {
      $('mic-status-text').textContent = 'Mic access nahi mila! "Test / Simulate Voice" dabao.';
      $('btn-start-mic').disabled = false;
      $('btn-simulate-mic').disabled = false;
      state.activeMicSession = null;
    },
  });
  if (!ok) return;

  if (!state.muted) playSfx('mic_on');
  $('mic-status-text').textContent = state.activeRoom
    ? 'LIVE MIC ON! Sabko aapki awaaz sunai de rahi hai — bolo!'
    : 'LIVE MIC ON! Ab dialogue bolo...';
  $('btn-start-mic').classList.add('hidden');
  $('btn-stop-mic').classList.remove('hidden');

  const maxMs = (meme.durationMs || 3500) + 2500;
  const start = performance.now();
  state.micTimerId = setInterval(() => {
    const elapsed = performance.now() - start;
    $('mic-timer-fill').style.width = `${Math.max(0, 100 - (elapsed / maxMs) * 100)}%`;
    if (elapsed >= maxMs) finishLiveMicTurn();
  }, 60);
});

async function finishLiveMicTurn() {
  if (!state.activeMicSession) return;
  clearInterval(state.micTimerId);
  state.micTimerId = null;
  const session = state.activeMicSession;
  state.activeMicSession = null;
  stage3D.setAudioLevel(0);
  $('btn-stop-mic').disabled = true;
  try {
    const result = await session.stop();
    submitResolvedScore(result);
  } finally {
    $('btn-stop-mic').disabled = false;
  }
}

$('btn-stop-mic').addEventListener('click', finishLiveMicTurn);

$('btn-simulate-mic').addEventListener('click', () => {
  const meme = getActiveMeme();
  $('btn-start-mic').classList.add('hidden');
  $('btn-simulate-mic').disabled = true;
  $('mic-status-text').textContent = 'Simulated mimicry 3D stage par chal rahi hai...';
  if (!state.muted) playSfx('mic_on');

  let ticks = 0;
  state.simTimerId = setInterval(() => {
    ticks++;
    const lvl = 0.25 + Math.random() * 0.7;
    stage3D.setAudioLevel(lvl);
    $('mic-vu-fill').style.width = `${Math.round(lvl * 100)}%`;
    $('mic-timer-fill').style.width = `${Math.max(0, 100 - ticks * 10)}%`;
    if (ticks >= 10) {
      clearInterval(state.simTimerId);
      state.simTimerId = null;
      stage3D.setAudioLevel(0);
      const simulatedHits = Math.random() > 0.35;
      const simTranscript = simulatedHits ? meme.phrase : meme.keywords.slice(0, 2).join(' ');
      const result = computeMimicScore({
        meme,
        transcript: simTranscript,
        activeSamples: simulatedHits ? 34 : 18,
        totalSamples: 45,
        peakCount: meme.cadenceBeats || 4,
        avgVolume: simulatedHits ? 0.14 : 0.07,
        elapsedMs: meme.durationMs * (simulatedHits ? 0.95 : 0.6),
        speechSupported: true,
      });
      submitResolvedScore({ ...result, audioUrl: null });
    }
  }, 140);
});

function submitResolvedScore(scoreObj) {
  if (state.activeRoom) {
    sendAction({
      type: 'submit_turn_score',
      wordScore: scoreObj.wordScore,
      deliveryScore: scoreObj.deliveryScore,
      total: scoreObj.total,
      transcript: scoreObj.transcript || '',
    });
  } else {
    recordLocalTurnResult(state.players[state.turnIndex], scoreObj);
  }
}

function recordLocalTurnResult(player, scoreObj) {
  player.score += scoreObj.total;
  state.roundResults.push({
    playerId: player.id,
    name: player.name,
    avatarId: player.avatarId,
    wordScore: scoreObj.wordScore,
    deliveryScore: scoreObj.deliveryScore,
    total: scoreObj.total,
    transcript: scoreObj.transcript,
    audioUrl: scoreObj.audioUrl,
  });

  state.turnIndex++;
  if (state.turnIndex < state.players.length) {
    prepareLocalTurn();
  } else {
    const chaosObj = CHAOS_EFFECTS[Math.floor(Math.random() * CHAOS_EFFECTS.length)];
    state.activeChaos = chaosObj;
    if (chaosObj.id === 'bonus') {
      const best = [...state.roundResults].sort((a, b) => b.deliveryScore - a.deliveryScore)[0];
      if (best) {
        best.total = Math.min(100, best.total + 15);
        const p = state.players.find((pl) => pl.id === best.playerId);
        if (p) p.score += 15;
      }
    }
    const sorted = [...state.roundResults].sort((a, b) => b.total - a.total);
    const topScore = sorted[0].total;
    const lowScore = sorted[sorted.length - 1].total;
    const winnerIds = sorted.filter((r) => r.total === topScore).map((r) => r.playerId);
    const loserIds = sorted.length > 1 && topScore !== lowScore
      ? sorted.filter((r) => r.total === lowScore).map((r) => r.playerId)
      : sorted.filter((r) => r.total < 45).map((r) => r.playerId);
    loserIds.forEach((id) => {
      const p = state.players.find((pl) => pl.id === id);
      if (p) p.tomatoes += chaosObj.id === 'tomato2x' ? 2 : 1;
    });
    runChaosWheelThenVerdict(getActiveMeme(), state.roundResults, winnerIds, loserIds, state.players, true, state.roundIndex, state.rounds);
  }
}

// ---------------- CHAOS WHEEL + VERDICT ----------------
function runChaosWheelThenVerdict(meme, roundResults, winnerIds, loserIds, playersList, isHostControl, roundIdx, totalRounds) {
  bgm.setDucked(false);
  $('phase-pill').textContent = 'CHAOS WHEEL';
  stage3D.setSceneState({ cameraMode: 'wheel' });
  showStagePanel('phase-wheel');

  const pickIdx = Math.max(0, CHAOS_EFFECTS.findIndex((c) => c.id === state.activeChaos.id));
  const disc = $('chaos-wheel-disc');
  const pill = $('wheel-result-pill');
  pill.classList.add('hidden');
  $('wheel-status').textContent = 'Chaos Wheel ghoom raha hai...';

  disc.style.transition = 'none';
  disc.style.transform = 'rotate(0deg)';
  void disc.offsetWidth;
  disc.style.transition = 'transform 1.35s cubic-bezier(0.15, 0.9, 0.2, 1)';
  disc.style.transform = `rotate(${1080 + pickIdx * 60 + 30}deg)`;

  let ticks = 0;
  const tickTimer = setInterval(() => {
    ticks++;
    if (!state.muted) playSfx('wheel_tick');
    if (ticks >= 8) clearInterval(tickTimer);
  }, 140);

  setTimeout(() => {
    clearInterval(tickTimer);
    if (!state.muted) playSfx('boom');
    $('wheel-status').textContent = state.activeChaos.desc;
    pill.textContent = state.activeChaos.label;
    pill.classList.remove('hidden');

    setTimeout(() => {
      renderVerdictScreen(meme, roundResults, winnerIds, loserIds, playersList, isHostControl, roundIdx, totalRounds);
    }, 950);
  }, 1450);
}

function renderVerdictScreen(meme, roundResults, winnerIds, loserIds, playersList, isHostControl, roundIdx, totalRounds) {
  $('phase-pill').textContent = 'VERDICT';
  showStagePanel('phase-verdict');
  if (!state.muted) playSfx('drumroll');

  stage3D.setSceneState({ cameraMode: 'verdict', winnerIds, splattedIds: [] });
  renderHudScorecards(playersList, null, loserIds);

  const winnerNames = playersList.filter((p) => winnerIds.includes(p.id)).map((p) => p.name).join(' & ');
  $('verdict-headline').textContent = loserIds.length
    ? `${winnerNames} Jeete! (${state.activeChaos.label})`
    : `${winnerNames} Sabse Accurate Nikle!`;

  const grid = $('verdict-cards');
  grid.innerHTML = '';
  const loserEls = [];

  roundResults.forEach((r) => {
    const isWin = winnerIds.includes(r.playerId);
    const isLose = loserIds.includes(r.playerId);
    const mood = isLose ? 'splatted' : isWin ? 'singing' : 'idle';
    const card = document.createElement('div');
    card.className = `verdict-card ${isWin ? 'winner' : ''} ${isLose ? 'loser' : ''}`;
    card.innerHTML = `
      <span class="verdict-badge ${isLose ? 'badge-tomato' : 'badge-win'}">
        ${isLose ? 'TOMATO TARGET' : isWin ? 'MEME WINNER' : 'SURVIVED'}
      </span>
      <div class="verdict-avatar">${getAvatar(r.avatarId).svg(mood)}</div>
      <div class="cast-name">${escapeHtml(r.name)}</div>
      <div class="score-big">${r.total} / 100</div>
      <small>Words: ${r.wordScore} | Rhythm: ${r.deliveryScore}</small>
      ${r.audioUrl ? `
        <div style="margin-top:6px;display:flex;gap:6px;justify-content:center;flex-wrap:wrap;">
          <button type="button" class="mini-btn btn-play-voice">Play Mimic</button>
          ${isLose ? '<button type="button" class="mini-btn btn-sabotage-voice" style="background:#ef233c;">Sabotage FX</button>' : ''}
        </div>
      ` : ''}
    `;
    const playBtn = card.querySelector('.btn-play-voice');
    if (playBtn) playBtn.addEventListener('click', () => playRecordedVoice(r.audioUrl, 'normal'));
    const sabBtn = card.querySelector('.btn-sabotage-voice');
    if (sabBtn) {
      sabBtn.addEventListener('click', () => {
        const fx = state.activeChaos.fxMode === 'normal' ? 'chipmunk' : state.activeChaos.fxMode;
        playRecordedVoice(r.audioUrl, fx);
      });
    }
    grid.appendChild(card);
    if (isLose) loserEls.push(card);
  });

  const roastBanner = $('roast-banner');
  if (loserIds.length > 0) {
    const loserNames = playersList.filter((p) => loserIds.includes(p.id)).map((p) => p.name).join(', ');
    roastBanner.textContent = `${loserNames} Roast: "${meme.roast}"`;
    roastBanner.classList.remove('hidden');
  } else {
    roastBanner.classList.add('hidden');
  }

  $('btn-next-round').classList.toggle('hidden', !isHostControl);
  $('btn-next-round').textContent = roundIdx + 1 >= totalRounds ? 'Final Results Dekho' : 'Next Meme Round';

  setTimeout(() => {
    if (!state.muted) playSfx('fanfare');
    stage3D.spawnConfettiBurst();
    if (loserIds.length > 0) {
      stage3D.launchTomatoesAt(loserIds);
      loserEls.forEach((el) => spawnScreenSplat(el));
      if (!state.muted) setTimeout(() => playSfx(state.activeChaos.fxMode === 'fart' ? 'fart' : 'splat'), 380);
    }
  }, 350);
}

$('btn-next-round').addEventListener('click', () => {
  rtcMesh.unlockAudio();
  const btn = $('btn-next-round');
  btn.disabled = true;
  setTimeout(() => { btn.disabled = false; }, 3000);
  if (state.activeRoom) sendAction({ type: 'next_round' });
  else {
    state.roundIndex++;
    if (state.roundIndex >= state.rounds) showLocalPodium();
    else startLocalRound();
  }
});

// ---------------- PODIUM ----------------
function renderPodiumList(list, isHost) {
  showScreen('screen-podium');
  const ranked = [...list].sort((a, b) => b.score - a.score);
  const champ = ranked[0];
  $('podium-winner-title').textContent = `${champ.name} Bane MEMEBAZI 3D Champion!`;

  stage3D.setSceneState({
    cameraMode: 'podium',
    winnerIds: [champ.id],
    splattedIds: ranked.length > 1 ? [ranked[ranked.length - 1].id] : [],
  });
  stage3D.spawnConfettiBurst();

  const grid = $('podium-grid');
  grid.innerHTML = '';
  ranked.forEach((p, idx) => {
    const isLast = idx === ranked.length - 1 && ranked.length > 1;
    const card = document.createElement('div');
    card.className = `verdict-card ${idx === 0 ? 'winner' : isLast ? 'loser' : ''}`;
    card.innerHTML = `
      <span class="verdict-badge ${isLast ? 'badge-tomato' : 'badge-win'}">
        #${idx + 1} ${idx === 0 ? 'MEME KING' : isLast ? 'TOMATO MAGNET' : 'CONTENDER'}
      </span>
      <div class="verdict-avatar">${getAvatar(p.avatarId).svg(isLast ? 'splatted' : 'singing')}</div>
      <div class="cast-name">${escapeHtml(p.name)}</div>
      <div class="score-big">${p.score} pts</div>
      <small>Tomatoes Khaa Liye: ${p.tomatoes}</small>
    `;
    grid.appendChild(card);
  });

  $('btn-play-again').classList.toggle('hidden', !isHost);
  $('btn-back-lobby').classList.toggle('hidden', !isHost);
  if (!state.muted) playSfx('fanfare');
}

function showLocalPodium() { renderPodiumList(state.players, true); }
function showOnlinePodium(room) { renderPodiumList(room.members, room.hostId === state.clientId); }

function cleanupActiveTurn() {
  if (state.stopMemeAudio) { state.stopMemeAudio(); state.stopMemeAudio = null; }
  if (state.activeMicSession) { state.activeMicSession.stop(); state.activeMicSession = null; }
  if (state.micTimerId) { clearInterval(state.micTimerId); state.micTimerId = null; }
  if (state.simTimerId) { clearInterval(state.simTimerId); state.simTimerId = null; }
  stage3D.setAudioLevel(0);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Init
syncOnlinePreview3D();
renderLobbyPlayers();
refreshSession();
connectRealtime();
bgm.init().then(updateBgmUi);
runPreloader();
