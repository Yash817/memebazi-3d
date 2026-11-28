// Pure Web Audio SFX + Speech Playback + Mic Mimicry Scorer
// Designed to work in browser and export scoring helpers for Node tests.

let audioCtx = null;

function getAudioCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSfx(type) {
  const ctx = getAudioCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  if (type === 'countdown') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } else if (type === 'mic_on') {
    [523.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.18, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.2);
    });
  } else if (type === 'boom') {
    // Classic Vine Boom
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.55);
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.68);
  } else if (type === 'splat') {
    // Squishy tomato splat via filtered noise burst + low thud
    const bufferSize = ctx.sampleRate * 0.35;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.08));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.3);
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.34);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.frequency.setValueAtTime(170, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    thudGain.gain.setValueAtTime(0.32, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.17);
  } else if (type === 'fanfare') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.18, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.35);
    });
  } else if (type === 'wheel_tick') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } else if (type === 'fart') {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.55);
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(24, now);
    lfo.connect(lfoGain).connect(osc.frequency);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    lfo.start(now);
    osc.start(now);
    lfo.stop(now + 0.62);
    osc.stop(now + 0.62);
  } else if (type === 'riff') {
    // Catchy guitar/meme riff for "Tudum tudum ting ting tading"
    const notes = [220, 220, 293.66, 329.63, 392, 329.63];
    const times = [0, 0.22, 0.45, 0.72, 0.96, 1.24];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t0 = now + times[idx];
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.15, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  } else if (type === 'drumroll') {
    for (let i = 0; i < 8; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(110 + i * 8, now + i * 0.07);
      gain.gain.setValueAtTime(0.06, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.06);
    }
  }
}

export function playMemeAudio(meme, { muted = false, onTick, onDone } = {}) {
  let stopped = false;
  let audioEl = null;
  let sourceNode = null;
  let analyser = null;
  let rafId = null;

  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {}
    }
    if (onDone) onDone();
  };

  const audioSrc = meme.audioDataUrl || meme.audioSrc;

  if (audioSrc && !muted) {
    const ctx = getAudioCtx();
    audioEl = new Audio(audioSrc);
    audioEl.crossOrigin = 'anonymous';

    if (ctx) {
      try {
        sourceNode = ctx.createMediaElementSource(audioEl);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        sourceNode.connect(analyser);
        analyser.connect(ctx.destination);
      } catch {
        analyser = null;
      }
    }

    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const startTime = performance.now();
    const tickReal = () => {
      if (stopped) return;
      let level = 0;
      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) sum += freqData[i];
        level = Math.min(1, (sum / (freqData.length * 255)) * 2.4);
      } else {
        const elapsed = performance.now() - startTime;
        level = 0.25 + 0.55 * Math.abs(Math.sin(elapsed / 110));
      }
      if (onTick) onTick(level);
      rafId = requestAnimationFrame(tickReal);
    };
    tickReal();

    audioEl.onended = finish;
    audioEl.onerror = () => finish();
    audioEl.play().catch(() => finish());

    return () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (audioEl) {
        audioEl.pause();
        audioEl = null;
      }
      if (sourceNode) {
        try {
          sourceNode.disconnect();
        } catch {}
      }
    };
  }

  // Fallback only for muted mode or text-only custom memes without uploaded audio
  const estDuration = meme.durationMs || 3000;
  const startTime = performance.now();
  const tickLoop = () => {
    if (stopped) return;
    const elapsed = performance.now() - startTime;
    const level = 0.25 + 0.55 * Math.abs(Math.sin(elapsed / 110));
    if (onTick) onTick(level);
    rafId = requestAnimationFrame(tickLoop);
  };
  tickLoop();

  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    const timer = setTimeout(finish, Math.min(2200, estDuration));
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(meme.phrase);
    utter.lang = meme.lang || 'en-IN';
    utter.rate = meme.speechRate || 1.05;
    utter.pitch = meme.speechPitch || 1.1;
    let resolved = false;
    const safety = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        finish();
      }
    }, estDuration + 1500);
    utter.onend = () => {
      if (!resolved) {
        resolved = true;
        clearTimeout(safety);
        finish();
      }
    };
    utter.onerror = () => {
      if (!resolved) {
        resolved = true;
        clearTimeout(safety);
        finish();
      }
    };
    window.speechSynthesis.speak(utter);
  } catch {
    setTimeout(finish, estDuration);
  }

  return () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };
}

// Pure deterministic scoring function (unit-testable!)
export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export function computeMimicScore({
  meme,
  transcript = '',
  activeSamples = 0,
  totalSamples = 1,
  peakCount = 0,
  avgVolume = 0,
  elapsedMs = 0,
  speechSupported = true,
}) {
  const targetNorm = normalizeText(meme.phrase);
  const spokenNorm = normalizeText(transcript);
  const targetWords = targetNorm.split(' ').filter(Boolean);
  const spokenWords = spokenNorm.split(' ').filter(Boolean);

  // 1. Word & keyword accuracy (0..55 when speech recognized)
  let wordScore = 0;
  if (spokenWords.length > 0) {
    const uniqueTarget = [...new Set(targetWords)];
    const aliases = (meme.keywords || []).map(normalizeText).filter(Boolean);

    let targetHits = 0;
    for (const tw of uniqueTarget) {
      const matched = spokenWords.some((sw) => {
        if (sw === tw || sw.includes(tw) || tw.includes(sw)) return true;
        const maxDist = tw.length >= 6 ? 2 : 1;
        return levenshtein(sw, tw) <= maxDist;
      });
      if (matched) targetHits++;
    }

    let aliasHits = 0;
    for (const kw of aliases) {
      const matched = spokenWords.some((sw) => sw === kw || sw.includes(kw) || kw.includes(sw));
      if (matched) aliasHits++;
    }

    const kwRatio = uniqueTarget.length
      ? Math.min(1, Math.max(targetHits, aliasHits) / uniqueTarget.length)
      : 0;
    const charSim = targetNorm.length
      ? Math.max(0, 1 - levenshtein(spokenNorm, targetNorm) / Math.max(targetNorm.length, spokenNorm.length, 1))
      : 0;
    wordScore = Math.round((kwRatio * 0.75 + charSim * 0.25) * 55);
  }

  // 2. Energy & Cadence delivery score (0..45, or up to 85 when browser lacks SpeechRecognition)
  const voiceRatio = totalSamples > 0 ? activeSamples / totalSamples : 0;
  const targetDuration = meme.durationMs || 3500;
  const spokenMs = Math.max(0, elapsedMs);
  const durationFit = spokenMs > 300
    ? Math.max(0, 1 - Math.abs(spokenMs - targetDuration) / (targetDuration * 1.15))
    : 0;
  const expectedBeats = meme.cadenceBeats || Math.max(3, Math.round(targetWords.length * 0.75));
  const beatFit = peakCount > 0
    ? Math.max(0, 1 - Math.abs(peakCount - expectedBeats) / Math.max(expectedBeats + 2, 4))
    : 0;
  const energyFit = Math.min(1, avgVolume / 0.16);
  const activityBonus = Math.min(1, voiceRatio / 0.35);

  const deliveryWeight = speechSupported && spokenWords.length > 0 ? 45 : (activeSamples > 3 ? 78 : 15);
  const deliveryRaw = durationFit * 0.32 + beatFit * 0.28 + energyFit * 0.22 + activityBonus * 0.18;
  const deliveryScore = activeSamples < 3 && spokenWords.length === 0
    ? 4
    : Math.round(deliveryRaw * deliveryWeight);

  // If silence detected, keep score low
  const silent = activeSamples < 3 && spokenWords.length === 0;
  const total = silent ? Math.floor(Math.random() * 12) + 4 : Math.min(99, Math.max(8, wordScore + deliveryScore));

  return {
    total,
    wordScore: Math.min(55, wordScore),
    deliveryScore: Math.min(78, deliveryScore),
    silent,
    transcript: transcript.trim(),
  };
}

// Live Mic Recorder wrapping MediaStream + Web Audio Analyser + Web SpeechRecognition
export class MicMimicSession {
  constructor(meme, { sharedStream = null } = {}) {
    this.meme = meme;
    this.sharedStream = sharedStream;
    this.ownsStream = false;
    this.stream = null;
    this.analyser = null;
    this.source = null;
    this.recognition = null;
    this.rafId = null;
    this.transcript = '';
    this.activeSamples = 0;
    this.totalSamples = 0;
    this.volumeSum = 0;
    this.peakCount = 0;
    this.wasAbove = false;
    this.startTime = 0;
    this.speechSupported = false;
    this.stopped = false;
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.audioUrl = null;
  }

  async start({ onLevel, onTranscript, onError }) {
    this.startTime = performance.now();
    const ctx = getAudioCtx();

    if (this.sharedStream && this.sharedStream.getAudioTracks().some((t) => t.readyState === 'live')) {
      // Clone tracks from active WebRTC mic so stopping never kills live peer voice!
      this.stream = new MediaStream(this.sharedStream.getAudioTracks().map((t) => t.clone()));
      this.ownsStream = true;
    } else {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        this.ownsStream = true;
      } catch (err) {
        if (onError) onError(err);
        return false;
      }
    }

    if (typeof MediaRecorder !== 'undefined') {
      try {
        this.mediaRecorder = new MediaRecorder(this.stream);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.audioChunks.push(ev.data);
        };
        this.mediaRecorder.start(100);
      } catch {
        this.mediaRecorder = null;
      }
    }

    if (ctx) {
      this.source = ctx.createMediaStreamSource(this.stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.source.connect(this.analyser);

      const data = new Uint8Array(this.analyser.frequencyBinCount);
      const poll = () => {
        if (this.stopped) return;
        this.analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        this.totalSamples++;
        this.volumeSum += rms;
        const isLoud = rms > 0.032;
        if (isLoud) this.activeSamples++;
        if (rms > 0.055 && !this.wasAbove) {
          this.peakCount++;
          this.wasAbove = true;
        } else if (rms < 0.03) {
          this.wasAbove = false;
        }
        if (onLevel) onLevel(Math.min(1, rms * 5.2));
        this.rafId = requestAnimationFrame(poll);
      };
      poll();
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      this.speechSupported = true;
      try {
        this.recognition = new SpeechRec();
        this.recognition.lang = this.meme.lang || 'en-IN';
        this.recognition.interimResults = true;
        this.recognition.continuous = true;
        this.recognition.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript + ' ';
          }
          this.transcript = combined.trim();
          if (onTranscript) onTranscript(this.transcript);
        };
        this.recognition.onerror = () => {};
        this.recognition.start();
      } catch {
        this.speechSupported = false;
      }
    }

    return true;
  }

  stop() {
    this.stopped = true;
    const elapsedMs = performance.now() - this.startTime;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {}
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {}
    }

    const avgVolume = this.totalSamples > 0 ? this.volumeSum / this.totalSamples : 0;
    const score = computeMimicScore({
      meme: this.meme,
      transcript: this.transcript,
      activeSamples: this.activeSamples,
      totalSamples: this.totalSamples,
      peakCount: this.peakCount,
      avgVolume,
      elapsedMs,
      speechSupported: this.speechSupported,
    });

    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      return new Promise((resolve) => {
        let resolved = false;
        const finalize = () => {
          if (resolved) return;
          resolved = true;
          if (this.ownsStream && this.stream) this.stream.getTracks().forEach((t) => t.stop());
          if (this.audioChunks.length > 0) {
            const blob = new Blob(this.audioChunks, { type: this.mediaRecorder.mimeType || 'audio/webm' });
            this.audioUrl = URL.createObjectURL(blob);
          }
          resolve({ ...score, audioUrl: this.audioUrl });
        };
        // Safety timeout: if onstop never fires within 700ms, resolve anyway.
        const safetyTimer = setTimeout(finalize, 700);
        this.mediaRecorder.onstop = () => { clearTimeout(safetyTimer); finalize(); };
        try {
          this.mediaRecorder.stop();
        } catch {
          clearTimeout(safetyTimer);
          finalize();
        }
      });
    }

    if (this.ownsStream && this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
    }
    return Promise.resolve({ ...score, audioUrl: null });
  }
}

export function playRecordedVoice(audioUrl, mode = 'normal') {
  if (mode === 'fart') {
    playSfx('fart');
    return null;
  }
  if (!audioUrl) return null;
  const audio = new Audio(audioUrl);
  if (mode === 'chipmunk') {
    audio.preservesPitch = false;
    audio.playbackRate = 1.65;
  } else if (mode === 'demon') {
    audio.preservesPitch = false;
    audio.playbackRate = 0.65;
  } else if (mode === 'echo') {
    audio.play().catch(() => {});
    setTimeout(() => {
      const echo = new Audio(audioUrl);
      echo.volume = 0.55;
      echo.play().catch(() => {});
    }, 260);
    setTimeout(() => {
      const echo2 = new Audio(audioUrl);
      echo2.volume = 0.25;
      echo2.play().catch(() => {});
    }, 520);
    return audio;
  }
  audio.play().catch(() => {});
  return audio;
}

// ---------------- BACKGROUND MUSIC (FLOW MUSIC BGM SLOT + AUTO-DUCKING) ----------------
const BGM_DB_NAME = 'memebazi_bgm_store';
const BGM_STORE = 'tracks';

function openBgmDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
    const req = indexedDB.open(BGM_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(BGM_STORE)) {
        req.result.createObjectStore(BGM_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveUploadedBgm(file) {
  const db = await openBgmDb();
  const buf = await file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BGM_STORE, 'readwrite');
    tx.objectStore(BGM_STORE).put({ name: file.name, type: file.type || 'audio/mpeg', data: buf }, 'active');
    tx.oncomplete = () => resolve(file.name);
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSavedBgm() {
  try {
    const db = await openBgmDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(BGM_STORE, 'readonly');
      const req = tx.objectStore(BGM_STORE).get('active');
      req.onsuccess = () => {
        const val = req.result;
        if (!val || !val.data) return resolve(null);
        const blob = new Blob([val.data], { type: val.type || 'audio/mpeg' });
        resolve({ name: val.name, url: URL.createObjectURL(blob) });
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearSavedBgm() {
  try {
    const db = await openBgmDb();
    const tx = db.transaction(BGM_STORE, 'readwrite');
    tx.objectStore(BGM_STORE).delete('active');
  } catch {}
}

export class BgmController {
  constructor() {
    this.audio = null;
    this.trackUrl = null;
    this.trackName = null;
    this.enabled = true;
    this.ducked = false;
    this.baseVolume = 0.32;
    this.duckVolume = 0.06;
  }

  async init() {
    const saved = await loadSavedBgm();
    if (saved) {
      this.setTrack(saved.url, saved.name);
      return true;
    }
    try {
      const resp = await fetch('/api/bgm');
      if (resp.ok) {
        const info = await resp.json();
        if (info.available && info.url) {
          this.setTrack(info.url, info.url.split('/').pop());
          return true;
        }
      }
    } catch {}
    return false;
  }

  setTrack(url, name = 'Google Flow BGM') {
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    this.trackUrl = url;
    this.trackName = name;
    if (!url) return;
    const el = new Audio(url);
    el.loop = true;
    el.volume = this.ducked ? this.duckVolume : this.baseVolume;
    this.audio = el;
    if (this.enabled) {
      this.audio.play().catch(() => {});
    }
  }

  ensurePlaying() {
    if (this.audio && this.enabled && this.audio.paused) {
      this.audio.play().catch(() => {});
    }
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!this.audio) return;
    if (this.enabled) {
      this.audio.volume = this.ducked ? this.duckVolume : this.baseVolume;
      this.audio.play().catch(() => {});
    } else {
      this.audio.pause();
    }
  }

  setDucked(ducked) {
    this.ducked = Boolean(ducked);
    if (this.audio) {
      this.audio.volume = this.ducked ? this.duckVolume : this.baseVolume;
    }
  }
}
