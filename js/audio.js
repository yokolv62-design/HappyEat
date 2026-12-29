// Real-Recording Mukbang ASMR Audio Engine + Haptic Feedback
// Uses curated close-mic CC0 real human eating, crispy crunching, chewy biting,
// clean noodle slurping, charcoal sizzle, iced cola fizz/gulps & refreshing exhale
// recordings under assets/sfx/*.mp3 (zero electronic synth tones on food/drink),
// while preserving the beloved glassy sugar-shell crack for Tanghulu (冰糖葫芦).

const SFX_MANIFEST = {
  crunch_1: "assets/sfx/crunch_1.mp3",
  crunch_2: "assets/sfx/crunch_2.mp3",
  crunch_3: "assets/sfx/crunch_3.mp3",
  crunch_4: "assets/sfx/crunch_4.mp3",
  crunch_big: "assets/sfx/crunch_big.mp3",
  chewy_1: "assets/sfx/chewy_1.mp3",
  chewy_2: "assets/sfx/chewy_2.mp3",
  juicy_1: "assets/sfx/juicy_1.mp3",
  juicy_2: "assets/sfx/juicy_2.mp3",
  sizzle: "assets/sfx/sizzle.mp3",
  slurp_1: "assets/sfx/slurp_1.mp3",
  slurp_2: "assets/sfx/slurp_2.mp3",
  cola_open: "assets/sfx/cola_open.mp3",
  cola_fizz: "assets/sfx/cola_fizz.mp3",
  cola_gulp: "assets/sfx/cola_gulp.mp3",
  cola_gulp_2: "assets/sfx/cola_gulp_2.mp3",
  cola_ahhh: "assets/sfx/cola_ahhh.mp3",
  poprocks: "assets/sfx/poprocks.mp3",
  sauce_drizzle: "assets/sfx/sauce_drizzle.mp3",
  clink_bowl: "assets/sfx/clink_bowl.mp3",
};

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.noiseBuffer = null;
    this.muted = false;

    this._rawArrays = new Map();
    this._buffers = new Map();
    this._decoding = new Set();
    this._preloadStarted = false;

    this._lastPick = new Map();
    this._channelVoices = new Map();
    this._slurpActive = false;
    this._slurpTimer = null;
    this._slurpVoice = null;
    this._colaVoices = [];

    // Start fetching compact MP3 bytes immediately (no AudioContext needed yet)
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
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      // Gentle broadcast-style master compressor so real close-mic ASMR stays warm and never clips
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -11;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;
      comp.connect(this.ctx.destination);
      this.masterOut = comp;

      this.noiseBuffer = this._createNoiseBuffer(1.2);
      this._decodeAllPending();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this._decodeAllPending();
    return true;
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
      const copy = raw.slice(0);
      this.ctx
        .decodeAudioData(copy)
        .then((audioBuf) => {
          this._buffers.set(key, audioBuf);
          this._decoding.delete(key);
        })
        .catch(() => {
          this._decoding.delete(key);
        });
    } catch {
      this._decoding.delete(key);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopSlurp();
      this.stopColaLoop();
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
    const chosen = (list.length > 0 ? list : keys)[Math.floor(Math.random() * (list.length > 0 ? list.length : keys.length))];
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
      rateJitter = 0.04,
      delay = 0,
      offset = 0,
      maxDuration = null,
      fadeOut = 0.045,
      highpass = 0,
      lowpass = 0,
      channel = null,
      maxPolyphony = 2,
    } = opts;

    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const jitter = rateJitter > 0 ? (Math.random() * 2 - 1) * rateJitter : 0;
    src.playbackRate.value = Math.max(0.65, Math.min(1.45, rate + jitter));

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
    g.gain.linearRampToValueAtTime(gain, now + 0.008);

    const availDur = Math.max(0.04, (buf.duration - offset) / src.playbackRate.value);
    const playDur = maxDuration ? Math.min(availDur, maxDuration) : availDur;
    const fadeDur = Math.min(fadeOut, playDur * 0.35);
    const endAt = now + playDur;
    g.gain.setValueAtTime(gain, Math.max(now + 0.01, endAt - fadeDur));
    g.gain.exponentialRampToValueAtTime(0.0001, endAt);

    node.connect(g);
    g.connect(this.masterOut || this.ctx.destination);

    const voice = { src, g, stopped: false };
    if (channel) {
      const list = this._channelVoices.get(channel) || [];
      while (list.length >= maxPolyphony) {
        const oldest = list.shift();
        this._fadeOutVoice(oldest, 0.045);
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

    src.start(now, offset, playDur + 0.02);
    return voice;
  }

  _fadeOutVoice(voice, fadeSec = 0.05) {
    if (!voice || voice.stopped || !this.ctx) return;
    voice.stopped = true;
    const now = this.ctx.currentTime;
    try {
      voice.g.gain.cancelScheduledValues(now);
      voice.g.gain.setValueAtTime(Math.max(0.0001, voice.g.gain.value), now);
      voice.g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      voice.src.stop(now + fadeSec + 0.015);
    } catch {
      // Ignore already stopped
    }
  }

  // Organic dry-noise fallback ONLY if an MP3 hasn't decoded yet (zero musical oscillators!)
  _playOrganicDryFallback(isBig = false) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const bursts = isBig ? 3 : 2;
    for (let i = 0; i < bursts; i++) {
      const t = now + i * 0.032;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1900 + i * 700, t);
      bp.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(isBig ? 0.28 : 0.2, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterOut || this.ctx.destination);
      src.start(t, Math.random() * 0.4, 0.08);
    }
  }

  // Soft cinematic camera focus whoosh when switching between Table Overview and Food Close-Up
  playCameraZoom(zoomIn = true) {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(zoomIn ? 240 : 620, now);
    bp.frequency.exponentialRampToValueAtTime(zoomIn ? 740 : 210, now + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.31);
  }

  // Warm wooden/table tactile click (replaces electronic sine blip)
  playSoftClick() {
    if (this.muted || !this.unlock()) return;
    const played = this._playSample("clink_bowl", {
      gain: 0.24,
      rate: 1.24,
      rateJitter: 0.06,
      maxDuration: 0.14,
      fadeOut: 0.05,
      channel: "ui",
      maxPolyphony: 2,
    });
    if (played) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.3, 0.05);
  }

  // Real crispy fried bite (爆汁脆皮鸡排 / 酥脆外皮大口咬合) — zero synth beeps!
  playCrunch(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const rateLift = Math.min(0.06, combo * 0.008) + (isFever ? 0.03 : 0);
    if (isPerfect || isFever) {
      const main = this._playSample("crunch_big", {
        gain: isPerfect ? 1.0 : 0.92,
        rate: 0.98 + rateLift,
        rateJitter: 0.035,
        channel: "bite",
        maxPolyphony: 2,
      });
      // Subtle crisp outer-skin layer on big bite
      this._playSample(this._pickVariant("crunch_layer", ["crunch_1", "crunch_3"]), {
        gain: 0.42,
        rate: 1.04,
        delay: 0.03,
        maxDuration: 0.55,
        highpass: 1400,
        channel: "bite_layer",
        maxPolyphony: 1,
      });
      if (!main) this._playOrganicDryFallback(true);
      return;
    }

    const key = this._pickVariant("crunch", ["crunch_1", "crunch_2", "crunch_3", "crunch_4"]);
    const played = this._playSample(key, {
      gain: 0.86,
      rate: 0.99 + rateLift,
      rateJitter: 0.05,
      channel: "bite",
      maxPolyphony: 2,
    });
    if (!played) this._playOrganicDryFallback(false);
  }

  // Real juicy crisp-tender bite (成都九宫格毛肚脆弹 / 蒜蓉小龙虾Q弹剥壳)
  playJuicyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const key = this._pickVariant("juicy", ["juicy_1", "juicy_2", "crunch_4"]);
    const played = this._playSample(key, {
      gain: isPerfect ? 0.98 : 0.86,
      rate: isPerfect ? 0.96 : 1.0 + Math.min(0.05, combo * 0.006),
      rateJitter: 0.05,
      channel: "bite",
      maxPolyphony: 2,
    });
    // Subtle warm hotpot / hot garlic oil sizzle bed
    this._playSample("sizzle", {
      gain: isPerfect ? 0.28 : 0.18,
      rate: 1.02,
      maxDuration: 0.42,
      fadeOut: 0.14,
      highpass: 650,
      channel: "sizzle",
      maxPolyphony: 1,
    });
    if (isPerfect) {
      this._playSample("crunch_big", {
        gain: 0.44,
        rate: 0.95,
        delay: 0.04,
        maxDuration: 0.65,
        channel: "bite_layer",
        maxPolyphony: 1,
      });
    }
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  // Real warm toasted chewy bite (烤冷面 / 披萨软韧微脆咬合)
  playChewyBite(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const key = this._pickVariant("chewy", ["chewy_1", "chewy_2"]);
    const played = this._playSample(key, {
      gain: isPerfect ? 0.96 : 0.85,
      rate: isPerfect ? 0.95 : 0.99 + Math.min(0.04, combo * 0.005),
      rateJitter: 0.04,
      channel: "bite",
      maxPolyphony: 2,
    });
    if (isPerfect || isFever) {
      this._playSample("crunch_3", {
        gain: 0.46,
        rate: 0.98,
        delay: 0.035,
        maxDuration: 0.6,
        channel: "bite_layer",
        maxPolyphony: 1,
      });
    }
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  // Real grilled skewer meat strip + authentic charcoal sizzle (炭烤焦香五花肉串)
  playSkewerStrip(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 14);
    if (this.muted || !this.unlock()) return;

    const biteKey = isPerfect
      ? "crunch_big"
      : this._pickVariant("skewer_bite", ["chewy_2", "crunch_3", "chewy_1"]);
    const played = this._playSample(biteKey, {
      gain: isPerfect ? 0.95 : 0.84,
      rate: 0.97 + Math.min(0.05, combo * 0.006),
      rateJitter: 0.045,
      channel: "bite",
      maxPolyphony: 2,
    });
    // Authentic hot charcoal pork-belly sizzle ("滋滋~")
    this._playSample("sizzle", {
      gain: isPerfect ? 0.42 : 0.3,
      rate: 0.98,
      rateJitter: 0.06,
      maxDuration: isPerfect ? 0.68 : 0.48,
      fadeOut: 0.16,
      channel: "sizzle",
      maxPolyphony: 1,
    });
    if (!played) this._playOrganicDryFallback(isPerfect);
  }

  // Real bamboo skewer / tableware clink ("叮~", replaces electronic sine pair)
  playSkewerClink() {
    if (this.muted || !this.unlock()) return;
    this._playSample("clink_bowl", {
      gain: 0.56,
      rate: 1.14,
      rateJitter: 0.06,
      maxDuration: 0.42,
      fadeOut: 0.12,
      channel: "clink",
      maxPolyphony: 2,
    });
  }

  // Distinct real-Foley seasoning sounds (5 curated flavors, zero synth tones!)
  playSauceSplash(sauceId = "houttuynia") {
    this.vibrate(sauceId === "poprocks" ? [10, 14, 10, 14, 12] : sauceId === "wasabi" ? [16, 10, 20] : [8, 12, 8]);
    if (this.muted || !this.unlock()) return;

    if (sauceId === "poprocks") {
      // 100% real crackling Pop Rocks candy fireworks!
      this._playSample("poprocks", {
        gain: 0.92,
        rate: 1.0,
        rateJitter: 0.04,
        maxDuration: 1.45,
        fadeOut: 0.2,
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }

    if (sauceId === "suansun") {
      // Hot red-oil sizzle + crisp bamboo shoot crunch
      this._playSample("sizzle", {
        gain: 0.58,
        rate: 1.04,
        maxDuration: 0.72,
        fadeOut: 0.18,
        channel: "sauce",
        maxPolyphony: 2,
      });
      this._playSample("juicy_2", {
        gain: 0.45,
        rate: 1.12,
        delay: 0.05,
        maxDuration: 0.4,
        channel: "sauce_layer",
        maxPolyphony: 1,
      });
      return;
    }

    if (sauceId === "sesame") {
      // Rich thick warm Beijing sesame sauce pour
      this._playSample("sauce_drizzle", {
        gain: 0.72,
        rate: 0.88,
        maxDuration: 0.82,
        fadeOut: 0.2,
        lowpass: 2400,
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }

    if (sauceId === "wasabi") {
      // Viscous wasabi squeeze + crisp fresh inhale rustle (no laser sine!)
      this._playSample("sauce_drizzle", {
        gain: 0.55,
        rate: 1.18,
        maxDuration: 0.48,
        fadeOut: 0.14,
        highpass: 300,
        channel: "sauce",
        maxPolyphony: 2,
      });
      return;
    }

    // houttuynia: crisp herb sprinkle rustle
    const played = this._playSample("crunch_4", {
      gain: 0.48,
      rate: 1.24,
      rateJitter: 0.08,
      highpass: 1300,
      channel: "sauce",
      maxPolyphony: 2,
    });
    if (played) {
      this._playSample("crunch_4", {
        gain: 0.34,
        rate: 1.32,
        delay: 0.075,
        highpass: 1600,
        channel: "sauce_layer",
        maxPolyphony: 1,
      });
    } else {
      this._playOrganicDryFallback(false);
    }
  }

  // Real culinary excitement accent for viral seasoning combo (hot sizzle + crisp ceramic tap, zero synth arpeggio!)
  playSauceCombo() {
    this.vibrate([16, 12, 22, 12, 28]);
    if (this.muted || !this.unlock()) return;
    this._playSample("sizzle", {
      gain: 0.62,
      rate: 1.04,
      maxDuration: 0.9,
      fadeOut: 0.22,
      channel: "sizzle",
      maxPolyphony: 1,
    });
    this._playSample("clink_bowl", {
      gain: 0.48,
      rate: 1.08,
      delay: 0.06,
      maxDuration: 0.55,
      channel: "clink",
      maxPolyphony: 2,
    });
  }

  // Gentle soft warm pull rustle while holding cheese stretch (NO electronic rising sine beep!)
  playStretchTick(progress) {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(340 + progress * 420, now);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045 + progress * 0.035, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.5, 0.16);
  }

  // Real warm toasted cheese-pull bite on release (replaces triangle synth chirp!)
  playCheeseSnap(isGold) {
    this.vibrate(isGold ? [20, 14, 28] : 14);
    if (this.muted || !this.unlock()) return;
    const played = this._playSample(isGold ? "chewy_1" : this._pickVariant("chewy_snap", ["chewy_1", "chewy_2"]), {
      gain: isGold ? 1.0 : 0.86,
      rate: isGold ? 0.96 : 1.02,
      rateJitter: 0.035,
      channel: "bite",
      maxPolyphony: 2,
    });
    if (isGold) {
      this._playSample("crunch_big", {
        gain: 0.52,
        rate: 0.96,
        delay: 0.045,
        maxDuration: 0.72,
        channel: "bite_layer",
        maxPolyphony: 1,
      });
    }
    if (!played) this._playOrganicDryFallback(isGold);
  }

  // Real human clean noodle/broth slurp ("吸溜~~") — alternates two natural recordings, zero robot LFO!
  startSlurp() {
    if (this.muted || !this.unlock() || this._slurpActive) return;
    this._slurpActive = true;
    const triggerSlurpBurst = () => {
      if (!this._slurpActive || this.muted) return;
      const key = this._pickVariant("slurp", ["slurp_1", "slurp_2"]);
      this._slurpVoice = this._playSample(key, {
        gain: 0.82,
        rate: 0.98,
        rateJitter: 0.05,
        maxDuration: 0.98,
        fadeOut: 0.12,
        channel: "slurp",
        maxPolyphony: 1,
      });
      this._slurpTimer = setTimeout(triggerSlurpBurst, 860);
    };
    triggerSlurpBurst();
  }

  stopSlurp() {
    this._slurpActive = false;
    if (this._slurpTimer !== null) {
      clearTimeout(this._slurpTimer);
      this._slurpTimer = null;
    }
    if (this._slurpVoice) {
      this._fadeOutVoice(this._slurpVoice, 0.08);
      this._slurpVoice = null;
    }
  }

  // Crystal tanghulu high-frequency glassy shatter ("咔嚓!!") — KEPT INTACT as user's favorite!
  playCrystalCrack(step = 0, isFinal = false) {
    this.vibrate(isFinal ? [25, 18, 40] : 18);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    // Glassy high-pass crack burst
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

    // Sparkling crystal bell pings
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

  // Real carbonated iced cola open + clean human gulps ("吨! 吨! 吨!") — zero cartoon synth!
  playColaGulp(step = 0) {
    this.vibrate(14);
    if (this.muted || !this.unlock()) return;

    if (step === 0) {
      const vOpen = this._playSample("cola_open", {
        gain: 0.48,
        rate: 1.04,
        maxDuration: 0.72,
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
      channel: "cola_gulp",
      maxPolyphony: 1,
    });
    if (vGulp) this._colaVoices.push(vGulp);
  }

  // Refreshing real human "哈——❄️" exhale + crisp ice-cold carbonation fizz on FEVER trigger!
  playFeverBurst() {
    this.vibrate([22, 16, 32, 16, 40]);
    if (this.muted || !this.unlock()) return;
    this.stopColaLoop();

    // Real fizzy ice-cold soda effervescence
    this._playSample("cola_fizz", {
      gain: 0.56,
      rate: 1.04,
      maxDuration: 1.4,
      fadeOut: 0.35,
      channel: "cola_fizz",
      maxPolyphony: 1,
    });

    // Real human refreshing "Ahhh~" exhale (the signature decompression breath!)
    this._playSample("cola_ahhh", {
      gain: 0.96,
      rate: 0.99,
      rateJitter: 0.02,
      delay: 0.08,
      maxDuration: 1.32,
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

  // Warm real ceramic bowl/chopsticks clink on clean plate (zero arcade victory synth!)
  playCleanPlate(isFinal = false) {
    this.vibrate(isFinal ? [24, 18, 36, 18, 48] : [18, 14, 24]);
    if (this.muted || !this.unlock()) return;

    this._playSample("clink_bowl", {
      gain: isFinal ? 0.85 : 0.72,
      rate: isFinal ? 1.0 : 1.05,
      rateJitter: 0.03,
      maxDuration: 0.85,
      fadeOut: 0.18,
      channel: "clink",
      maxPolyphony: 2,
    });
    if (isFinal) {
      this._playSample("clink_bowl", {
        gain: 0.55,
        rate: 1.12,
        delay: 0.16,
        maxDuration: 0.75,
        fadeOut: 0.2,
        channel: "clink_2",
        maxPolyphony: 1,
      });
      // Soft satisfied breath on full-table clean plate!
      this._playSample("cola_ahhh", {
        gain: 0.52,
        rate: 0.96,
        delay: 0.28,
        maxDuration: 1.15,
        fadeOut: 0.22,
        channel: "human_breath",
        maxPolyphony: 1,
      });
    }
  }

  // Cute spicy exhale puff (natural filtered breath, zero synth)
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
    g.connect(this.masterOut || this.ctx.destination);
    src.start(now, 0, 0.42);
  }
}

export const audio = new AsmrAudioEngine();
