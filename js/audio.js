// Pure Pre-Baked 44.1kHz MP3 ASMR Audio Engine + Low-Layer Ambient BGM + Douyin Haptics
// - Zero runtime audio synthesis/filter/compressor nodes (100% compliant with common.runtime-audio)
// - All 31 SFX & BGM assets are pre-baked 44.1 kHz MP3 files inside assets/sfx/
// - BGM attempts playback on Feed visible via new Audio() (and gracefully retries on first tap)
// - Respects Douyin lifecycle hide/show and dy.onAudioInterruptionBegin / End

const SFX_MANIFEST = {
  crispy_1: "assets/sfx/crispy_1.mp3",
  crispy_2: "assets/sfx/crispy_2.mp3",
  crispy_3: "assets/sfx/crispy_3.mp3",
  crispy_big: "assets/sfx/crispy_big.mp3",

  chewy_1: "assets/sfx/chewy_1.mp3",
  chewy_2: "assets/sfx/chewy_2.mp3",
  chewy_3: "assets/sfx/chewy_3.mp3",
  chewy_big: "assets/sfx/chewy_big.mp3",

  juicy_1: "assets/sfx/juicy_1.mp3",
  juicy_2: "assets/sfx/juicy_2.mp3",
  juicy_3: "assets/sfx/juicy_3.mp3",

  slurp_loop: "assets/sfx/slurp_loop.mp3",
  amb_sizzle: "assets/sfx/amb_sizzle.mp3",
  sizzle: "assets/sfx/sizzle.mp3",
  sauce_drizzle: "assets/sfx/sauce_drizzle.mp3",
  clink_bowl: "assets/sfx/clink_bowl.mp3",

  cola_open: "assets/sfx/cola_open.mp3",
  cola_fizz: "assets/sfx/cola_fizz.mp3",
  cola_gulp: "assets/sfx/cola_gulp.mp3",
  cola_gulp_2: "assets/sfx/cola_gulp_2.mp3",
  cola_ahhh: "assets/sfx/cola_ahhh.mp3",
  poprocks: "assets/sfx/poprocks.mp3",

  // Offline-baked former runtime effects (44.1 kHz MP3)
  crystal_crack_0: "assets/sfx/crystal_crack_0.mp3",
  crystal_crack_1: "assets/sfx/crystal_crack_1.mp3",
  crystal_crack_2: "assets/sfx/crystal_crack_2.mp3",
  crystal_crack_final: "assets/sfx/crystal_crack_final.mp3",
  camera_zoom_in: "assets/sfx/camera_zoom_in.mp3",
  camera_zoom_out: "assets/sfx/camera_zoom_out.mp3",
  cheese_stretch: "assets/sfx/cheese_stretch.mp3",
  spicy_puff: "assets/sfx/spicy_puff.mp3",
};

const BGM_URL = "assets/sfx/bgm_midnight.mp3";
const BGM_GAIN_TABLE = 0.22;
const BGM_GAIN_CLOSEUP = 0.14;

const AMBIENCE_GAIN_BY_DISH = {
  skewers: 0.10,
  hotpot: 0.09,
  crayfish: 0.08,
  luosifen: 0.07,
  squid: 0.065,
  chicken: 0.05,
  coldnoodle: 0.05,
  pizza: 0.048,
  tanghulu: 0,
};

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._interrupted = false;

    this._rawArrays = new Map();
    this._buffers = new Map();
    this._decoding = new Set();
    this._preloadStarted = false;

    this._lastPick = new Map();
    this._channelVoices = new Map();

    // Continuous looping Foley streams
    this._slurpVoice = null;
    this._stretchVoice = null;
    this._ambience = null;
    this._pendingAmbienceDish = null;
    this._colaVoices = [];

    // Lightweight HTMLAudio / InnerAudio BGM (plays immediately when Feed is visible!)
    this._bgmAudio = null;
    this._bgmWanted = false;
    this._bgmPaused = false;
    this._bgmMode = "table";
    this._bgmDuckTimer = null;

    this._lastVibrateAt = 0;
    this._bindInterruptions();
  }

  _bindInterruptions() {
    if (typeof dy === "undefined") return;
    if (typeof dy.onAudioInterruptionBegin === "function") {
      dy.onAudioInterruptionBegin(() => {
        this._interrupted = true;
        this.pauseBgm();
        this.stopAllLoops();
      });
    }
    if (typeof dy.onAudioInterruptionEnd === "function") {
      dy.onAudioInterruptionEnd(() => {
        this._interrupted = false;
        this.resumeBgm();
      });
    }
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
  }

  startBgmOnVisible() {
    this._bgmWanted = true;
    this._bgmPaused = false;
    this._ensureBgmPlaying();
  }

  unlock() {
    this.preload();
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          this._decodeAllPending();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this._decodeAllPending();
    this._bgmWanted = true;
    if (!this.muted && !this._bgmPaused && !this._interrupted) {
      this._ensureBgmPlaying();
    }
    return Boolean(this.ctx);
  }

  _decodeAllPending() {
    if (!this.ctx) return;
    for (const key of this._rawArrays.keys()) {
      if (!this._buffers.has(key) && !this._decoding.has(key)) {
        this._decodeKey(key);
      }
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

  _getTargetBgmVol() {
    if (this.muted || this._bgmPaused || this._interrupted) return 0;
    return this._bgmMode === "closeup" ? BGM_GAIN_CLOSEUP : BGM_GAIN_TABLE;
  }

  _ensureBgmPlaying() {
    if (this.muted || this._bgmPaused || this._interrupted || !this._bgmWanted) return;
    if (!this._bgmAudio) {
      try {
        const a = new Audio(BGM_URL);
        a.loop = true;
        a.volume = this._getTargetBgmVol();
        this._bgmAudio = a;
      } catch {
        return;
      }
    }
    try {
      this._bgmAudio.volume = this._getTargetBgmVol();
      const p = this._bgmAudio.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // Ignore autoplay gate until user interaction
    }
  }

  setBgmMode(mode = "table") {
    this._bgmMode = mode === "closeup" ? "closeup" : "table";
    if (this._bgmAudio && !this.muted && !this._bgmPaused) {
      try {
        this._bgmAudio.volume = this._getTargetBgmVol();
      } catch {
        // Ignore
      }
    }
  }

  _duckBgm(level = 0.06, holdSec = 1.2) {
    if (!this._bgmAudio || this.muted || this._bgmPaused) return;
    if (this._bgmDuckTimer !== null) {
      clearTimeout(this._bgmDuckTimer);
      this._bgmDuckTimer = null;
    }
    try {
      this._bgmAudio.volume = Math.min(level, this._getTargetBgmVol());
    } catch {
      // Ignore
    }
    this._bgmDuckTimer = setTimeout(() => {
      this._bgmDuckTimer = null;
      if (!this._bgmAudio || this.muted || this._bgmPaused) return;
      try {
        this._bgmAudio.volume = this._getTargetBgmVol();
      } catch {
        // Ignore
      }
    }, Math.round(holdSec * 1000));
  }

  pauseBgm() {
    this._bgmPaused = true;
    if (this._bgmAudio) {
      try {
        this._bgmAudio.pause();
      } catch {
        // Ignore
      }
    }
    if (this.ctx && this.ctx.state === "running") {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeBgm() {
    this._bgmPaused = false;
    if (this._interrupted || this.muted) return;
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (this._bgmWanted) {
      this._ensureBgmPlaying();
    }
  }

  stopAllLoops() {
    this.stopSlurp();
    this.stopStretch();
    this.stopColaLoop();
    this.stopDishAmbience();
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopAllLoops();
      if (this._bgmAudio) {
        try {
          this._bgmAudio.pause();
        } catch {
          // Ignore
        }
      }
    } else if (this._bgmWanted && !this._bgmPaused && !this._interrupted) {
      this._ensureBgmPlaying();
    }
  }

  vibrate() {
    if (typeof dy === "undefined" || typeof dy.vibrateShort !== "function") return;
    const now = performance.now();
    if (now - this._lastVibrateAt < 75) return;
    this._lastVibrateAt = now;
    try {
      dy.vibrateShort({});
    } catch {
      // Ignore unsupported devices
    }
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
    if (this.muted || this._interrupted || !this.unlock()) return null;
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
      channel = null,
      maxPolyphony = 1,
      handoffFade = 0.165,
    } = opts;

    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const jitter = rateJitter > 0 ? (Math.random() * 2 - 1) * rateJitter : 0;
    src.playbackRate.value = Math.max(0.7, Math.min(1.4, rate + jitter));

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + fadeIn);

    const availDur = Math.max(0.05, (buf.duration - offset) / src.playbackRate.value);
    const playDur = maxDuration ? Math.min(availDur, maxDuration) : availDur;
    const fadeDur = Math.min(fadeOut, playDur * 0.4);
    const endAt = now + playDur;
    g.gain.setValueAtTime(gain, Math.max(now + fadeIn + 0.005, endAt - fadeDur));
    g.gain.exponentialRampToValueAtTime(0.0001, endAt);

    src.connect(g);
    g.connect(this.ctx.destination);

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

  startDishAmbience(dishId = "chicken", isCold = false) {
    this._pendingAmbienceDish = null;
    if (this.muted || this._interrupted || isCold) {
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

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(targetGain, now + 0.42);

    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * Math.min(1.5, Math.max(0.1, buf.duration - 0.5)));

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
      amb.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      amb.src.stop(now + 0.3);
    } catch {
      // Ignore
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

  playCameraZoom(zoomIn = true) {
    this._playSample(zoomIn ? "camera_zoom_in" : "camera_zoom_out", {
      gain: 0.26,
      rate: 1.0,
      rateJitter: 0.02,
      fadeIn: 0.02,
      fadeOut: 0.1,
      channel: "camera",
      maxPolyphony: 1,
    });
  }

  playSoftClick() {
    this._playSample("clink_bowl", {
      gain: 0.22,
      rate: 1.22,
      rateJitter: 0.05,
      maxDuration: 0.14,
      fadeOut: 0.06,
      channel: "ui",
      maxPolyphony: 2,
    });
  }

  playCrunch(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate();
    const rateLift = Math.min(0.04, combo * 0.005) + (isFever ? 0.025 : 0);
    const key = isPerfect || isFever
      ? "crispy_big"
      : this._pickVariant("crispy", ["crispy_1", "crispy_2", "crispy_3"]);
    this._playSample(key, {
      gain: isPerfect ? 0.96 : isFever ? 0.92 : 0.84,
      rate: (isPerfect ? 0.98 : 1.0) + rateLift,
      rateJitter: 0.03,
      fadeIn: 0.01,
      fadeOut: 0.24,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
  }

  playSkewerStrip(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate();
    const key = isPerfect
      ? "chewy_big"
      : this._pickVariant("skewer_chew", ["chewy_1", "chewy_2", "chewy_3"]);
    this._playSample(key, {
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
        channel: "sizzle_accent",
        maxPolyphony: 1,
      });
    }
  }

  playSkewerClink() {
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

  playChewyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate();
    const key = isPerfect || isFever
      ? "chewy_big"
      : this._pickVariant("chewy", ["chewy_1", "chewy_2", "chewy_3"]);
    this._playSample(key, {
      gain: isPerfect ? 0.95 : 0.86,
      rate: 0.99 + Math.min(0.035, combo * 0.004),
      rateJitter: 0.03,
      fadeIn: 0.014,
      fadeOut: 0.22,
      channel: "bite",
      maxPolyphony: 1,
      handoffFade: 0.165,
    });
  }

  startStretch() {
    if (this.muted || this._interrupted || !this.unlock() || this._stretchVoice) return;
    const buf = this._buffers.get("cheese_stretch");
    if (!buf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.12);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    this._stretchVoice = { src, g, stopped: false };
  }

  updateStretch(progress) {
    if (!this._stretchVoice || !this.ctx) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    this._stretchVoice.src.playbackRate.setTargetAtTime(0.92 + p * 0.36, now, 0.06);
    this._stretchVoice.g.gain.setTargetAtTime(0.16 + p * 0.16, now, 0.06);
  }

  stopStretch() {
    if (!this._stretchVoice) return;
    const v = this._stretchVoice;
    this._stretchVoice = null;
    this._fadeOutVoice(v, 0.11);
  }

  playCheeseSnap(isGold) {
    this.stopStretch();
    this.vibrate();
    const key = isGold ? "chewy_big" : this._pickVariant("chewy", ["chewy_1", "chewy_2", "chewy_3"]);
    this._playSample(key, {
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
  }

  playJuicyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate();
    const snapKey = this._pickVariant("juicy", ["juicy_1", "juicy_2", "juicy_3"]);
    this._playSample(snapKey, {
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
      channel: "bite_tail",
      maxPolyphony: 1,
      handoffFade: 0.16,
    });
  }

  startSlurp() {
    if (this.muted || this._interrupted || !this.unlock() || this._slurpVoice) return;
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
    g.connect(this.ctx.destination);
    const offsets = [0.04, 0.98, 1.92, 2.86];
    const startOffset = offsets[Math.floor(Math.random() * offsets.length)] % Math.max(0.5, buf.duration - 0.4);
    src.start(now, startOffset);

    this._slurpVoice = { src, g, stopped: false };
  }

  stopSlurp() {
    if (!this._slurpVoice) return;
    const v = this._slurpVoice;
    this._slurpVoice = null;
    this._fadeOutVoice(v, 0.18);
  }

  playSauceSplash(sauceId = "houttuynia") {
    this.vibrate();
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
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }
    this._playSample("crispy_1", {
      gain: 0.44,
      rate: 1.25,
      maxDuration: 0.42,
      fadeIn: 0.02,
      fadeOut: 0.14,
      channel: "sauce",
      maxPolyphony: 2,
    });
  }

  playSauceCombo() {
    this.vibrate();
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

  playCrystalCrack(step = 0, isFinal = false) {
    this.vibrate();
    const key = isFinal
      ? "crystal_crack_final"
      : ["crystal_crack_0", "crystal_crack_1", "crystal_crack_2"][Math.min(2, Math.max(0, step % 3))];
    this._playSample(key, {
      gain: isFinal ? 0.92 : 0.82,
      rate: isFinal ? 1.0 : 0.98 + Math.min(0.18, step * 0.035),
      rateJitter: 0.02,
      fadeIn: 0.005,
      fadeOut: 0.08,
      channel: "crystal",
      maxPolyphony: 2,
    });
  }

  playColaGulp(step = 0) {
    this.vibrate();
    this._duckBgm(0.06, 0.9);
    if (step === 0) {
      const vOpen = this._playSample("cola_open", {
        gain: 0.48,
        rate: 1.04,
        maxDuration: 0.72,
        fadeIn: 0.008,
        fadeOut: 0.14,
        channel: "cola_fizz",
        maxPolyphony: 1,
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
    });
    if (vGulp) this._colaVoices.push(vGulp);
  }

  playFeverBurst() {
    this.vibrate();
    this.stopColaLoop();
    this._duckAmbience(1.3);
    this._duckBgm(0.05, 1.45);
    this._playSample("cola_fizz", {
      gain: 0.56,
      rate: 1.04,
      maxDuration: 1.4,
      fadeIn: 0.008,
      fadeOut: 0.35,
      channel: "cola_fizz",
      maxPolyphony: 1,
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
    });
  }

  stopColaLoop() {
    for (const v of this._colaVoices) {
      this._fadeOutVoice(v, 0.08);
    }
    this._colaVoices = [];
  }

  playCleanPlate(isFinal = false) {
    this.vibrate();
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
      });
    }
  }

  playSpicyPuff() {
    this.vibrate();
    this._playSample("spicy_puff", {
      gain: 0.52,
      rate: 1.0,
      rateJitter: 0.04,
      fadeIn: 0.01,
      fadeOut: 0.12,
      channel: "spicy",
      maxPolyphony: 1,
    });
  }
}

export const audio = new AsmrAudioEngine();
