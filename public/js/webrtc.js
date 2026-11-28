// Real-Time Peer-to-Peer WebRTC Voice Chat Mesh with Live Audio Level Metering

const RTC_CONFIG = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export class WebRTCVoiceMesh {
  constructor({ sendSignal, onPeerLevel, onStatus }) {
    this.sendSignal = sendSignal;
    this.onPeerLevel = onPeerLevel;
    this.onStatus = onStatus;
    this.myId = null;
    this.localStream = null;
    this.muted = false;
    this.peers = new Map(); // peerId -> { pc, audioEl, analyser, pendingIce, remoteReady }
    this.audioCtx = null;
    this.localAnalyser = null;
    this.meterRaf = null;
    this.bin = document.getElementById('rtc-audio-bin') || document.body;
  }

  getAudioCtx() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.audioCtx = new Ctx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  async initLocalMic() {
    if (this.localStream) return true;
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !this.muted;
      });
      this.setupLocalMeter();
      if (this.onStatus) this.onStatus('mic-ready');
      return true;
    } catch {
      if (this.onStatus) this.onStatus('listen-only');
      return false;
    }
  }

  setupLocalMeter() {
    const ctx = this.getAudioCtx();
    if (!ctx || !this.localStream) return;
    try {
      const src = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      this.localAnalyser = analyser;
      this.startMeterLoop();
    } catch {}
  }

  startMeterLoop() {
    if (this.meterRaf) return;
    const buf = new Uint8Array(64);
    const tick = () => {
      if (this.myId && this.localAnalyser) {
        if (this.muted) {
          this.onPeerLevel?.(this.myId, 0);
        } else {
          this.localAnalyser.getByteTimeDomainData(buf);
          this.onPeerLevel?.(this.myId, this.computeRms(buf));
        }
      }
      for (const [peerId, peer] of this.peers.entries()) {
        if (peer.analyser) {
          peer.analyser.getByteTimeDomainData(buf);
          this.onPeerLevel?.(peerId, this.computeRms(buf));
        }
      }
      this.meterRaf = requestAnimationFrame(tick);
    };
    this.meterRaf = requestAnimationFrame(tick);
  }

  computeRms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 5.0);
  }

  // Unlock AudioContext and attempt to play any stalled remote <audio> elements.
  // Must be called from a user-gesture handler (click, touchstart).
  unlockAudio() {
    const ctx = this.getAudioCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    for (const entry of this.peers.values()) {
      if (entry.audioEl && entry.audioEl.paused) {
        entry.audioEl.play().catch(() => {});
      }
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
  }

  async attachLocalTracksToPeers() {
    if (!this.localStream) return;
    for (const entry of this.peers.values()) {
      const senders = entry.pc.getSenders();
      const hasAudio = senders.some((s) => s.track && s.track.kind === 'audio');
      if (!hasAudio) {
        this.localStream.getTracks().forEach((track) => {
          entry.pc.addTrack(track, this.localStream);
        });
      }
    }
  }

  async syncMembers(myId, members) {
    this.myId = myId;
    const activeRemoteIds = new Set(members.map((m) => m.id).filter((id) => id !== myId));

    for (const peerId of [...this.peers.keys()]) {
      if (!activeRemoteIds.has(peerId)) {
        this.removePeer(peerId);
      }
    }

    for (const remoteId of activeRemoteIds) {
      if (!this.peers.has(remoteId) && myId > remoteId) {
        await this.createOffer(remoteId);
      }
    }
  }

  createPeerConnection(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry = {
      pc,
      audioEl: null,
      analyser: null,
      pendingIce: [],
      remoteReady: false,
    };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localStream);
      });
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(peerId, 'ice', ev.candidate);
      }
    };

    pc.onnegotiationneeded = async () => {
      // Only the offerer side triggers renegotiation (when a local track is added late).
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.sendSignal(peerId, 'offer', pc.localDescription);
      } catch {}
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0];
      if (!stream) return;
      if (!entry.audioEl) {
        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.playsInline = true;
        audio.srcObject = stream;
        this.bin.appendChild(audio);
        audio.play().catch(() => {});
        entry.audioEl = audio;
      }
      const ctx = this.getAudioCtx();
      if (ctx && !entry.analyser) {
        try {
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          entry.analyser = analyser;
          this.startMeterLoop();
        } catch {}
      }
    };

    return entry;
  }

  async createOffer(peerId) {
    const entry = this.createPeerConnection(peerId);
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this.sendSignal(peerId, 'offer', entry.pc.localDescription);
    } catch {}
  }

  async handleSignal(fromClientId, signalType, payload) {
    const entry = this.createPeerConnection(fromClientId);
    const { pc } = entry;
    try {
      if (signalType === 'offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        entry.remoteReady = true;
        for (const c of entry.pendingIce) await pc.addIceCandidate(c).catch(() => {});
        entry.pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(fromClientId, 'answer', pc.localDescription);
      } else if (signalType === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        entry.remoteReady = true;
        for (const c of entry.pendingIce) await pc.addIceCandidate(c).catch(() => {});
        entry.pendingIce = [];
      } else if (signalType === 'ice' && payload) {
        const cand = new RTCIceCandidate(payload);
        if (entry.remoteReady) {
          await pc.addIceCandidate(cand).catch(() => {});
        } else {
          entry.pendingIce.push(cand);
        }
      }
    } catch {}
  }

  removePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {}
    if (entry.audioEl) {
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    }
    this.peers.delete(peerId);
    this.onPeerLevel?.(peerId, 0);
  }

  destroyAll() {
    if (this.meterRaf) {
      cancelAnimationFrame(this.meterRaf);
      this.meterRaf = null;
    }
    for (const peerId of [...this.peers.keys()]) {
      this.removePeer(peerId);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.localAnalyser = null;
  }
}
