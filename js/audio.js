// Seamless Single-Session Mukbang ASMR Audio Engine + Lowest-Layer Ambient BGM + Haptics
// - Every dish family uses ONE single close-mic CC0 recording session (same person, same mic,
//   same room tone) with full 2.3-3.1s "bite -> chew" phrases & 165ms smooth crossfades.
// - Continuous warm Close-Up sizzling ambience glue connects bites naturally.
// - Lowest-layer Lo-Fi midnight-diner BGM (`bgm_midnight.mp3`, 32-bar gapless loop) sits gently
//   underneath with automatic ducking in Close-Up and during Iced Cola / FEVER moments.
// - User-approved Iced Cola rhythm/audio, Pop Rocks audio & Tanghulu crystal crack preserved verbatim.

const SFX_MANIFEST = {
  // Single-session studio crispy fried bites (full bite + rhythmic crisp chews)
  crispy_1: "assets/sfx/crispy_1.mp3",
  crispy_2: "assets/sfx/crispy_2.mp3",
  crispy_3: "assets/sfx/crispy_3.mp3",
  crispy_big: "assets/sfx/crispy_big.mp3",

  // Single-session warm closed-mouth chewy bites (skewers, coldnoodle, pizza)
  chewy_1: "assets/sfx/chewy_1.mp3",
  chewy_2: "assets/sfx/chewy_2.mp3",
  chewy_3: "assets/sfx/chewy_3.mp3",
  chewy_big: "assets/sfx/chewy_big.mp3",

  // Single-session crisp-bouncy juicy snaps (hotpot tripe, crayfish)
  juicy_1: "assets/sfx/juicy_1.mp3",
  juicy_2: "assets/sfx/juicy_2.mp3",
  juicy_3: "assets/sfx/juicy_3.mp3",

  // Seamless 4-phrase same-mic noodle/broth slurp loop
  slurp_loop: "assets/sfx/slurp_loop.mp3",

  // Seamless looping hot-table sizzle ambience + one-shot culinary Foley
  amb_sizzle: "assets/sfx/amb_sizzle.mp3",
  sizzle: "assets/sfx/sizzle.mp3",
  sauce_drizzle: "assets/sfx/sauce_drizzle.mp3",
  clink_bowl: "assets/sfx/clink_bowl.mp3",

  // Approved Iced Cola & Pop Rocks clips (kept untouched!)
  cola_open: "assets/sfx/cola_open.mp3",
  cola_fizz: "assets/sfx/cola_fizz.mp3",
  cola_gulp: "assets/sfx/cola_gulp.mp3",
  cola_gulp_2: "assets/sfx/cola_gulp_2.mp3",
  cola_ahhh: "assets/sfx/cola_ahhh.mp3",
  poprocks: "assets/sfx/poprocks.mp3",
};

const BGM_URL = "assets/sfx/bgm_midnight.mp3";
const BGM_GAIN_TABLE = 0.13;
const BGM_GAIN_CLOSEUP = 0.092;

const AMBIENCE_GAIN_BY_DISH = {
  skewers: 0.095,
  hotpot: 0.085,
  crayfish: 0.075,
  luosifen: 0.065,
  squid: 0.062,
  chicken: 0.048,
  coldnoodle: 0.048,
  pizza: 0.045,
  tanghulu: 0,
};

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.foodBus = null;
    this.noiseBuffer = null;
    this.muted = false;

    this._rawArrays = new Map();
    this._buffers = new Map();
    this._decoding = new Set();
    this._preloadStarted = false;

    this._lastPick = new Map();
    this._channelVoices = new Map();

    // Continuous looping Foley streams
    this._slurpVoice = null;
    this._stretchNodes = null;
    this._ambience = null;
    this._pendingAmbienceDish = null;
    this._colaVoices = [];

    // Lowest-layer ambient BGM state
    this._bgmRaw = null;
    this._bgmBuffer = null;
    this._bgmDecoding = false;
    this._bgmSource = null;
    this._bgmGain = null;
    this._bgmWanted = false;
    this._bgmPaused = false;
    this._bgmMode = "table"; // "table" | "closeup"
    this._bgmDuckTimer = null;

    this.preload();
  }

  preload() {
    if (this._preloadStarted) return;
    this._preloadStarted = true;
    for (const [key, url] of Object.entries(SFX_MANIFEST)) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => {
          if (!arr) return;
          this._rawArrays.set(key, arr);
          if (this.ctx) this._decodeKey(key);
        })
        .catch(() => {});
    }
    // Fetch ambient BGM separately so small SFX clips always load & decode first
    fetch(BGM_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (!arr) return;
        this._bgmRaw = arr;
        if (this.ctx) this._decodeBgm();
      })
      .catch(() => {});
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -11;
      comp.knee.value = 18;
      comp.ratio.value = 3.8;
      comp.attack.value = 0.005;
      comp.release.value = 0.15;
      comp.connect(this.ctx.destination);
      this.masterOut = comp;

      // Cohesive warm late-night table tone bus for all non-tanghulu food & Foley
      const warmLow = this.ctx.createBiquadFilter();
      warmLow.type = "lowshelf";
      warmLow.frequency.value = 230;
      warmLow.gain.value = 1.6;

      const silkyHigh = this.ctx.createBiquadFilter();
      silkyHigh.type = "lowpass";
      silkyHigh.frequency.value = 10200;
      silkyHigh.Q.value = 0.6;

      warmLow.connect(silkyHigh);
      silkyHigh.connect(comp);
      this.foodBus = warmLow;

      this.noiseBuffer = this._createNoiseBuffer(1.4);
      this._decodeAllPending();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this._decodeAllPending();
    this._bgmWanted = true;
    if (!this.muted && !this._bgmPaused) {
      this._ensureBgmPlaying();
    }
    return true;
  }

  _decodeAllPending() {
    if (!this.ctx) return;
    for (const key of this._rawArrays.keys()) {
      if (!this._buffers.has(key) && !this._decoding.has(key)) {
        this._decodeKey(key);
      }
    }
    if (this._bgmRaw && !this._bgmBuffer && !this._bgmDecoding) {
      this._decodeBgm();
    }
  }

  _decodeKey(key) {
    if (!this.ctx || this._buffers.has(key) || this._decoding.has(key)) return;
    const raw = this._rawArrays.get(key);
    if (!raw) return;
    this._decoding.add(key);
    try {
      this.ctx
        .decodeAudioData(raw.slice(0))
        .then((audioBuf) => {
          this._buffers.set(key, audioBuf);
          this._decoding.delete(key);
          if (key === "amb_sizzle" && this._pendingAmbienceDish) {
            const pending = this._pendingAmbienceDish;
            this._pendingAmbienceDish = null;
            this.startDishAmbience(pending.id, pending.isCold);
          }
        })
        .catch(() => {
          this._decoding.delete(key);
        });
    } catch {
      this._decoding.delete(key);
    }
  }

  _decodeBgm() {
    if (!this.ctx || !this._bgmRaw || this._bgmBuffer || this._bgmDecoding) return;
    this._bgmDecoding = true;
    try {
      this.ctx
        .decodeAudioData(this._bgmRaw.slice(0))
        .then((audioBuf) => {
          this._bgmBuffer = audioBuf;
          this._bgmDecoding = false;
          this._bgmRaw = null;
          if (this._bgmWanted && !this.muted && !this._bgmPaused) {
            this._ensureBgmPlaying();
          }
        })
        .catch(() => {
          this._bgmDecoding = false;
        });
    } catch {
      this._bgmDecoding = false;
    }
  }

  _getTargetBgmGain() {
    if (this.muted || this._bgmPaused) return 0.0001;
    return this._bgmMode === "closeup" ? BGM_GAIN_CLOSEUP : BGM_GAIN_TABLE;
  }

  _ensureBgmPlaying() {
    if (!this.ctx || !this._bgmBuffer || this.muted || this._bgmPaused) return;
    const now = this.ctx.currentTime;
    if (this._bgmSource && this._bgmGain) {
      this._bgmGain.gain.cancelScheduledValues(now);
      this._bgmGain.gain.setTargetAtTime(this._getTargetBgmGain(), now, 0.35);
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this._bgmBuffer;
    src.loop = true;
    src.loopStart = 0.025;
    src.loopEnd = Math.max(1.0, this._bgmBuffer.duration - 0.025);

    // Warm, recessed low-layer tone so BGM hugs the floor beneath crisp foreground ASMR
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6800;
    lp.Q.value = 0.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(this._getTargetBgmGain(), now + 1.4);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, 0.025);

    this._bgmSource = src;
    this._bgmGain = g;
  }

  setBgmMode(mode = "table") {
    this._bgmMode = mode === "closeup" ? "closeup" : "table";
    if (!this._bgmGain || !this.ctx || this.muted || this._bgmPaused) return;
    const now = this.ctx.currentTime;
    this._bgmGain.gain.cancelScheduledValues(now);
    this._bgmGain.gain.setTargetAtTime(this._getTargetBgmGain(), now, 0.32);
  }

  _duckBgm(level = 0.048, holdSec = 1.2) {
    if (!this._bgmGain || !this.ctx || this.muted || this._bgmPaused) return;
    if (this._bgmDuckTimer !== null) {
      clearTimeout(this._bgmDuckTimer);
      this._bgmDuckTimer = null;
    }
    const now = this.ctx.currentTime;
    const target = Math.min(level, this._getTargetBgmGain());
    this._bgmGain.gain.cancelScheduledValues(now);
    this._bgmGain.gain.setTargetAtTime(target, now, 0.08);
    this._bgmDuckTimer = setTimeout(() => {
      this._bgmDuckTimer = null;
      if (!this._bgmGain || !this.ctx || this.muted || this._bgmPaused) return;
      const t = this.ctx.currentTime;
      this._bgmGain.gain.cancelScheduledValues(t);
      this._bgmGain.gain.setTargetAtTime(this._getTargetBgmGain(), t, 0.45);
    }, Math.round(holdSec * 1000));
  }

  pauseBgm() {
    this._bgmPaused = true;
    if (!this._bgmGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this._bgmGain.gain.cancelScheduledValues(now);
    this._bgmGain.gain.setTargetAtTime(0.0001, now, 0.08);
    if (this.ctx.state === "running") {
      setTimeout(() => {
        if (this._bgmPaused && this.ctx && this.ctx.state === "running") {
          this.ctx.suspend().catch(() => {});
        }
      }, 220);
    }
  }

  resumeBgm() {
    this._bgmPaused = false;
    if (!this.ctx || !this._bgmWanted || this.muted) return;
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this._ensureBgmPlaying();
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopSlurp();
      this.stopStretch();
      this.stopColaLoop();
      this.stopDishAmbience();
      if (this._bgmGain && this.ctx) {
        const now = this.ctx.currentTime;
        this._bgmGain.gain.cancelScheduledValues(now);
        this._bgmGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    } else if (this._bgmWanted && !this._bgmPaused) {
      this.unlock();
      this._ensureBgmPlaying();
    }
  }

  vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported devices
    }
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = white * 0.85 + last * 0.15;
      last = white;
    }
    return buffer;
  }

  _pickVariant(groupKey, keys) {
    if (keys.length <= 1) return keys[0];
    const prev = this._lastPick.get(groupKey);
    const pool = keys.filter((k) => k !== prev && this._buffers.has(k));
    const list = pool.length > 0 ? pool : keys.filter((k) => this._buffers.has(k));
    const source = list.length > 0 ? list : keys;
    const chosen = source[Math.floor(Math.random() * source.length)];
    this._lastPick.set(groupKey, chosen);
    return chosen;
  }

  _playSample(key, opts = {}) {
    if (this.muted || !this.unlock()) return null;
    const buf = this._buffers.get(key);
    if (!buf) return null;

    const {
      gain = 0.85,
      rate = 1.0,
      rateJitter = 0.03,
      delay = 0,
      offset = 0,
      maxDuration = null,
      fadeIn = 0.012,
      fadeOut = 0.14,
      highpass = 0,
      lowpass = 0,
      channel = null,
      maxPolyphony = 1,
      handoffFade = 0.165,
      useFoodBus = true,
    } = opts;

    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const jitter = rateJitter > 0 ? (Math.random() * 2 - 1) * rateJitter : 0;
    src.playbackRate.value = Math.max(0.7, Math.min(1.4, rate + jitter));

    let node = src;
    if (highpass > 0) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(highpass, now);
      node.connect(hp);
      node = hp;
    }
    if (lowpass > 0) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(lowpass, now);
      node.connect(lp);
      node = lp;
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + fadeIn);

    const availDur = Math.max(0.05, (buf.duration - offset) / src.playbackRate.value);
    const playDur = maxDuration ? Math.min(availDur, maxDuration) : availDur;
    const fadeDur = Math.min(fadeOut, playDur * 0.4);
    const endAt = now + playDur;
    g.gain.setValueAtTime(gain, Math.max(now + fadeIn + 0.005, endAt - fadeDur));
    g.gain.exponentialRampToValueAtTime(0.0001, endAt);

    const dest = useFoodBus ? this.foodBus || this.masterOut || this.ctx.destination : this.masterOut || this.ctx.destination;
    node.connect(g);
    g.connect(dest);

    const voice = { src, g, stopped: false };
    if (channel) {
      const list = this._channelVoices.get(channel) || [];
      while (list.length >= maxPolyphony) {
        this._fadeOutVoice(list.shift(), handoffFade);
      }
      list.push(voice);
      this._channelVoices.set(channel, list);
      src.onended = () => {
        const cur = this._channelVoices.get(channel);
        if (cur) {
          const idx = cur.indexOf(voice);
          if (idx >= 0) cur.splice(idx, 1);
        }
      };
    }

    src.start(now, offset, playDur + 0.03);
    return voice;
  }

  _fadeOutVoice(voice, fadeSec = 0.14) {
    if (!voice || voice.stopped || !this.ctx) return;
    voice.stopped = true;
    const now = this.ctx.currentTime;
    try {
      const curVal = Math.max(0.0001, voice.g.gain.value);
      voice.g.gain.cancelScheduledValues(now);
      voice.g.gain.setValueAtTime(curVal, now);
      voice.g.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      voice.src.stop(now + fadeSec + 0.02);
    } catch {
      // Ignore already stopped
    }
  }

  // Soft dry fallback ONLY before MP3 decode completes (zero musical oscillators!)
  _playOrganicDryFallback(isBig = false) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const bursts = isBig ? 3 : 2;
    for (let i = 0; i < bursts; i++) {
      const t = now + i * 0.038;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1800 + i * 550, t);
      bp.Q.value = 1.3;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(isBig ? 0.24 : 0.17, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.foodBus || this.masterOut || this.ctx.destination);
      src.start(t, Math.random() * 0.4, 0.11);
    }
  }

  // === Continuous Close-Up Warm Table Ambience Glue ===
  startDishAmbience(dishId = "chicken", isCold = false) {
    this._pendingAmbienceDish = null;
    if (this.muted || isCold) {
      this.stopDishAmbience();
      return;
    }
    const targetGain = AMBIENCE_GAIN_BY_DISH[dishId] ?? 0.05;
    if (targetGain <= 0) {
      this.stopDishAmbience();
      return;
    }
    if (!this.unlock()) return;

    const buf = this._buffers.get("amb_sizzle");
    if (!buf) {
      this._pendingAmbienceDish = { id: dishId, isCold };
      return;
    }

    const now = this.ctx.currentTime;
    if (this._ambience) {
      this._ambience.dishId = dishId;
      this._ambience.baseGain = targetGain;
      this._ambience.gainNode.gain.cancelScheduledValues(now);
      this._ambience.gainNode.gain.setTargetAtTime(targetGain, now, 0.14);
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(dishId === "skewers" || dishId === "hotpot" ? 5600 : 3800, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(targetGain, now + 0.42);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 1.5);

    this._ambience = { src, gainNode: g, baseGain: targetGain, dishId };
  }

  stopDishAmbience() {
    this._pendingAmbienceDish = null;
    if (!this._ambience || !this.ctx) return;
    const amb = this._ambience;
    this._ambience = null;
    const now = this.ctx.currentTime;
    try {
      amb.gainNode.gain.cancelScheduledValues(now);
      amb.gainNode.gain.setValueAtTime(Math.max(0.0001, amb.gainNode.gain.value), now);
      amb.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.3);
      amb.src.stop(now + 0.34);
    } catch {
      // Ignore already stopped
    }
  }

  _duckAmbience(durationSec = 1.2) {
    if (!this._ambience || !this.ctx) return;
    const now = this.ctx.currentTime;
    const g = this._ambience.gainNode.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(this._ambience.baseGain * 0.28, now, 0.06);
    g.setTargetAtTime(this._ambience.baseGain, now + durationSec, 0.28);
  }

  // Soft cinematic camera focus whoosh
  playCameraZoom(zoomIn = true) {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(zoomIn ? 220 : 540, now);
    bp.frequency.exponentialRampToValueAtTime(zoomIn ? 660 : 200, now + 0.32);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.36);
  }

  // Soft ceramic/wooden UI tap
  playSoftClick() {
    if (this.muted || !this.unlock()) return;
    const played = this._playSample("clink_bowl", {
      gain: 0.22,
      rate: 1.22,
      rateJitter: 0.05,
      maxDuration: 0.14,
      fadeOut: 0.06,
      channel: "ui",
      maxPolyphony: 2,
    });
    if (played) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1050, now);
    bp.Q.value = 2.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.1, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.3, 0.055);
  }

  // === 1. Crispy Fried Chicken (single studio session: crispy_1..3 + crispy_big) ===
  playCrunch(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const rateLift = Math.min(0.04, combo * 0.005) + (isFever ? 0.025 : 0);
    const key = isPerfect || isFever
      ? "crispy_big"
      : this._pickVariant("crispy", ["crispy_1", "crispy_2", "crispy_3"]);
    const played = this._playSample(key, {
      gain: isPerfect ? 0.96 : isFever ? 0.92 : 0.84,
      rate: (isPerfect ? 0.98 : 1.0) + rateLift,
      rateJitter: 0.03,
      fadeIn: 0.01,
      fadeOut: 0.24,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  // === 2. Grilled Skewers (cohesive warm closed-mouth munch + live charcoal ambience) ===
  playSkewerStrip(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const key = isPerfect
      ? "chewy_big"
      : this._pickVariant("skewer_chew", ["chewy_1", "chewy_2", "chewy_3"]);
    const played = this._playSample(key, {
      gain: isPerfect ? 0.96 : 0.86,
      rate: 0.98 + Math.min(0.04, combo * 0.004),
      rateJitter: 0.03,
      fadeIn: 0.014,
      fadeOut: 0.22,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
    if (isPerfect || isFever) {
      this._playSample("sizzle", {
        gain: 0.22,
        rate: 0.98,
        maxDuration: 0.72,
        fadeIn: 0.06,
        fadeOut: 0.26,
        lowpass: 6200,
        channel: "sizzle_accent",
        maxPolyphony: 1,
      });
    }
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  playSkewerClink() {
    if (this.muted || !this.unlock()) return;
    this._playSample("clink_bowl", {
      gain: 0.52,
      rate: 1.15,
      rateJitter: 0.05,
      maxDuration: 0.42,
      fadeOut: 0.14,
      channel: "clink",
      maxPolyphony: 2,
    });
  }

  // === 3. Warm Chewy / Cheese Dishes (coldnoodle & pizza) ===
  playChewyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const key = isPerfect || isFever
      ? "chewy_big"
      : this._pickVariant("chewy", ["chewy_1", "chewy_2", "chewy_3"]);
    const played = this._playSample(key, {
      gain: isPerfect ? 0.95 : 0.86,
      rate: 0.99 + Math.min(0.035, combo * 0.004),
      rateJitter: 0.03,
      fadeIn: 0.014,
      fadeOut: 0.22,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  startStretch() {
    if (this.muted || !this.unlock() || this._stretchNodes) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(320, now);
    bp.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    src.start(now);

    this._stretchNodes = { src, bp, g };
  }

  updateStretch(progress) {
    if (!this._stretchNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    this._stretchNodes.bp.frequency.setTargetAtTime(320 + p * 540, now, 0.06);
    this._stretchNodes.g.gain.setTargetAtTime(0.04 + p * 0.045, now, 0.06);
  }

  stopStretch() {
    if (!this._stretchNodes || !this.ctx) return;
    const { src, g } = this._stretchNodes;
    this._stretchNodes = null;
    const now = this.ctx.currentTime;
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
      g.gain.linearRampToValueAtTime(0.0001, now + 0.11);
      src.stop(now + 0.13);
    } catch {
      // Ignore already stopped
    }
  }

  playStretchTick(progress) {
    if (!this._stretchNodes) this.startStretch();
    this.updateStretch(progress);
  }

  playCheeseSnap(isGold) {
    this.stopStretch();
    this.vibrate(isGold ? [20, 14, 28] : 14);
    if (this.muted || !this.unlock()) return;

    const key = isGold ? "chewy_big" : this._pickVariant("chewy", ["chewy_1", "chewy_2", "chewy_3"]);
    const played = this._playSample(key, {
      gain: isGold ? 0.98 : 0.86,
      rate: isGold ? 0.97 : 1.0,
      rateJitter: 0.025,
      fadeIn: 0.012,
      fadeOut: 0.24,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
    if (isGold) {
      this._playSample(this._pickVariant("chewy_tail", ["chewy_1", "chewy_2", "chewy_3"]), {
        gain: 0.56,
        rate: 0.98,
        delay: 0.42,
        maxDuration: 1.65,
        fadeIn: 0.12,
        fadeOut: 0.28,
        channel: "bite_tail",
        maxPolyphony: 1,
      });
    }
    if (!played) this._playOrganicDryFallback(isGold);
  }

  // === 4. Crisp-Juicy Bouncy Dishes (hotpot tripe & crayfish) ===
  playJuicyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const snapKey = this._pickVariant("juicy", ["juicy_1", "juicy_2", "juicy_3"]);
    const played = this._playSample(snapKey, {
      gain: isPerfect ? 0.94 : 0.84,
      rate: isPerfect ? 0.96 : 1.0 + Math.min(0.04, combo * 0.004),
      rateJitter: 0.035,
      fadeIn: 0.008,
      fadeOut: 0.14,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.14,
    });
    this._playSample(this._pickVariant("juicy_chew", ["chewy_1", "chewy_2", "chewy_3"]), {
      gain: isPerfect ? 0.62 : 0.48,
      rate: 0.98,
      delay: 0.24,
      maxDuration: 1.55,
      fadeIn: 0.11,
      fadeOut: 0.26,
      lowpass: 4600,
      channel: "bite_tail",
      maxPolyphony: 1,
      handoffFade: 0.16,
    });
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  // === 5. Seamless Continuous Noodle / Vermicelli Slurp (squid & luosifen) ===
  startSlurp() {
    if (this.muted || !this.unlock() || this._slurpVoice) return;
    const buf = this._buffers.get("slurp_loop");
    if (!buf) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0.04;
    src.loopEnd = Math.max(0.5, buf.duration - 0.18);
    src.playbackRate.value = 0.98 + Math.random() * 0.04;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.84, now + 0.1);

    src.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    const offsets = [0.04, 0.98, 1.92, 2.86];
    const startOffset = offsets[Math.floor(Math.random() * offsets.length)];
    src.start(now, startOffset);

    this._slurpVoice = { src, g, stopped: false };
  }

  stopSlurp() {
    if (!this._slurpVoice) return;
    const v = this._slurpVoice;
    this._slurpVoice = null;
    this._fadeOutVoice(v, 0.18);
  }

  // === 6. Seasonings (Pop Rocks preserved verbatim) ===
  playSauceSplash(sauceId = "houttuynia") {
    this.vibrate(sauceId === "poprocks" ? [10, 14, 10, 14, 12] : sauceId === "wasabi" ? [16, 10, 20] : [8, 12, 8]);
    if (this.muted || !this.unlock()) return;

    if (sauceId === "poprocks") {
      this._playSample("poprocks", {
        gain: 0.92,
        rate: 1.0,
        rateJitter: 0.04,
        maxDuration: 1.45,
        fadeIn: 0.008,
        fadeOut: 0.2,
        channel: "sauce",
        maxPolyphony: 2,
        useFoodBus: false,
      });
      return;
    }

    if (sauceId === "suansun") {
      this._playSample("sizzle", {
        gain: 0.56,
        rate: 1.02,
        maxDuration: 0.85,
        fadeIn: 0.03,
        fadeOut: 0.24,
        channel: "sauce",
        maxPolyphony: 2,
      });
      this._playSample("juicy_2", {
        gain: 0.38,
        rate: 1.08,
        delay: 0.06,
        maxDuration: 0.45,
        channel: "sauce_layer",
        maxPolyphony: 1,
      });
      return;
    }

    if (sauceId === "sesame") {
      this._playSample("sauce_drizzle", {
        gain: 0.72,
        rate: 0.9,
        maxDuration: 0.95,
        fadeIn: 0.04,
        fadeOut: 0.24,
        lowpass: 2600,
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }

    if (sauceId === "wasabi") {
      this._playSample("sauce_drizzle", {
        gain: 0.56,
        rate: 1.16,
        maxDuration: 0.58,
        fadeIn: 0.03,
        fadeOut: 0.18,
        highpass: 280,
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }

    this._playSample("crispy_1", {
      gain: 0.44,
      rate: 1.25,
      maxDuration: 0.42,
      highpass: 1600,
      fadeIn: 0.02,
      fadeOut: 0.14,
      channel: "sauce",
      maxPolyphony: 2,
    });
  }

  playSauceCombo() {
    this.vibrate([16, 12, 22, 12, 28]);
    if (this.muted || !this.unlock()) return;
    this._playSample("sizzle", {
      gain: 0.58,
      rate: 1.04,
      maxDuration: 0.95,
      fadeIn: 0.04,
      fadeOut: 0.26,
      channel: "sizzle_accent",
      maxPolyphony: 1,
    });
    this._playSample("clink_bowl", {
      gain: 0.46,
      rate: 1.08,
      delay: 0.08,
      maxDuration: 0.55,
      fadeOut: 0.18,
      channel: "clink",
      maxPolyphony: 2,
    });
  }

  // === 7. Tanghulu Crystal Crack — KEPT VERBATIM ===
  playCrystalCrack(step = 0, isFinal = false) {
    this.vibrate(isFinal ? [25, 18, 40] : 18);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.25 + step * 0.08;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(3400, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isFinal ? 0.16 : 0.08));
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.18);

    const base = 1480 + step * 190;
    [base, base * 1.498].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.015);
      og.gain.setValueAtTime(0.16, now + idx * 0.015);
      og.gain.exponentialRampToValueAtTime(0.0001, now + (isFinal ? 0.36 : 0.16));
      osc.connect(og);
      og.connect(this.masterOut || this.ctx.destination);
      osc.start(now + idx * 0.015);
      osc.stop(now + (isFinal ? 0.38 : 0.18));
    });
  }

  // === 8. Iced Cola & Refreshing FEVER — KEPT VERBATIM + soft BGM ducking ===
  playColaGulp(step = 0) {
    this.vibrate(14);
    if (this.muted || !this.unlock()) return;
    this._duckBgm(0.052, 0.9);

    if (step === 0) {
      const vOpen = this._playSample("cola_open", {
        gain: 0.48,
        rate: 1.04,
        maxDuration: 0.72,
        fadeIn: 0.008,
        fadeOut: 0.14,
        channel: "cola_fizz",
        maxPolyphony: 1,
        useFoodBus: false,
      });
      if (vOpen) this._colaVoices.push(vOpen);
    } else if (step === 1) {
      const vFizz = this._playSample("cola_fizz", {
        gain: 0.4,
        rate: 1.02,
        maxDuration: 0.85,
        fadeIn: 0.008,
        fadeOut: 0.18,
        channel: "cola_fizz",
        maxPolyphony: 1,
        useFoodBus: false,
      });
      if (vFizz) this._colaVoices.push(vFizz);
    }

    const gulpKey = step % 2 === 0 ? "cola_gulp" : "cola_gulp_2";
    const vGulp = this._playSample(gulpKey, {
      gain: 0.88,
      rate: 0.98 + step * 0.03,
      rateJitter: 0.03,
      fadeIn: 0.008,
      fadeOut: 0.045,
      channel: "cola_gulp",
      maxPolyphony: 1,
      useFoodBus: false,
    });
    if (vGulp) this._colaVoices.push(vGulp);
  }

  playFeverBurst() {
    this.vibrate([22, 16, 32, 16, 40]);
    if (this.muted || !this.unlock()) return;
    this.stopColaLoop();
    this._duckAmbience(1.3);
    this._duckBgm(0.045, 1.45);

    this._playSample("cola_fizz", {
      gain: 0.56,
      rate: 1.04,
      maxDuration: 1.4,
      fadeIn: 0.008,
      fadeOut: 0.35,
      channel: "cola_fizz",
      maxPolyphony: 1,
      useFoodBus: false,
    });

    this._playSample("cola_ahhh", {
      gain: 0.96,
      rate: 0.99,
      rateJitter: 0.02,
      delay: 0.08,
      maxDuration: 1.32,
      fadeIn: 0.008,
      fadeOut: 0.2,
      channel: "human_breath",
      maxPolyphony: 1,
      useFoodBus: false,
    });
  }

  stopColaLoop() {
    for (const v of this._colaVoices) {
      this._fadeOutVoice(v, 0.08);
    }
    this._colaVoices = [];
  }

  // === 9. Clean Plate & Spicy Exhale ===
  playCleanPlate(isFinal = false) {
    this.vibrate(isFinal ? [24, 18, 36, 18, 48] : [18, 14, 24]);
    if (this.muted || !this.unlock()) return;

    this._playSample("clink_bowl", {
      gain: isFinal ? 0.82 : 0.68,
      rate: isFinal ? 1.0 : 1.05,
      rateJitter: 0.025,
      maxDuration: 0.88,
      fadeOut: 0.22,
      channel: "clink",
      maxPolyphony: 2,
    });
    if (isFinal) {
      this._duckBgm(0.06, 1.3);
      this._playSample("clink_bowl", {
        gain: 0.52,
        rate: 1.12,
        delay: 0.18,
        maxDuration: 0.78,
        fadeOut: 0.22,
        channel: "clink_2",
        maxPolyphony: 1,
      });
      this._playSample("cola_ahhh", {
        gain: 0.48,
        rate: 0.96,
        delay: 0.32,
        maxDuration: 1.15,
        fadeOut: 0.24,
        channel: "human_breath",
        maxPolyphony: 1,
        useFoodBus: false,
      });
    }
  }

  playSpicyPuff() {
    this.vibrate([26, 18, 26]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1350, now);
    lp.frequency.exponentialRampToValueAtTime(300, now + 0.36);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.foodBus || this.masterOut || this.ctx.destination);
    src.start(now, 0, 0.42);
  }
}

export const audio = new AsmrAudioEngine();
