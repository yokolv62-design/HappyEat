// Zero-dependency procedural Web Audio ASMR Synthesizer + Haptic Feedback
// Migrated 1:1 from jq branch dish-linked audio system + smooth dual-view zoom whoosh:
// Generates layered near-field crunchy bites (combo pitch & perfect double-sparkle),
// skewer sizzle & bamboo clinks, cheese stretch ticks & golden snap, continuous LFO
// vermicelli slurps, escalating glassy tanghulu cracks, fizzy iced cola gulps & FEVER chord.

const DEV_SFX_MANIFEST = {
  cola_open: "assets/sfx/cola_open.mp3",
  cola_fizz: "assets/sfx/cola_fizz.mp3",
  cola_gulp: "assets/sfx/cola_gulp.mp3",
  cola_gulp_2: "assets/sfx/cola_gulp_2.mp3",
  cola_ahhh: "assets/sfx/cola_ahhh.mp3",
  poprocks: "assets/sfx/poprocks.mp3",
};

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.slurpNodes = null;
    this._colaVoices = [];
    this._rawArrays = new Map();
    this._buffers = new Map();
    this._decoding = new Set();
    this._channelVoices = new Map();
    this._preloadStarted = false;
    this.preload();
  }

  preload() {
    if (this._preloadStarted) return;
    this._preloadStarted = true;
    for (const [key, url] of Object.entries(DEV_SFX_MANIFEST)) {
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
      this.ctx
        .decodeAudioData(raw.slice(0))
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

  _playSample(key, opts = {}) {
    if (this.muted || !this.unlock()) return null;
    const buf = this._buffers.get(key);
    if (!buf) return null;
    const {
      gain = 0.85,
      rate = 1.0,
      rateJitter = 0.04,
      delay = 0,
      maxDuration = null,
      fadeOut = 0.045,
      channel = null,
      maxPolyphony = 2,
    } = opts;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const jitter = rateJitter > 0 ? (Math.random() * 2 - 1) * rateJitter : 0;
    src.playbackRate.value = Math.max(0.65, Math.min(1.45, rate + jitter));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    const availDur = Math.max(0.04, buf.duration / src.playbackRate.value);
    const playDur = maxDuration ? Math.min(availDur, maxDuration) : availDur;
    const fadeDur = Math.min(fadeOut, playDur * 0.35);
    const endAt = now + playDur;
    g.gain.setValueAtTime(gain, Math.max(now + 0.01, endAt - fadeDur));
    g.gain.exponentialRampToValueAtTime(0.0001, endAt);
    src.connect(g);
    g.connect(this.masterOut || this.ctx.destination);
    const voice = { src, g, stopped: false };
    if (channel) {
      const list = this._channelVoices.get(channel) || [];
      while (list.length >= maxPolyphony) {
        this._fadeOutVoice(list.shift(), 0.05);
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
    src.start(now, 0, playDur + 0.02);
    return voice;
  }

  _fadeOutVoice(voice, fadeSec = 0.06) {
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
      // Slightly colored crisp noise
      const white = Math.random() * 2 - 1;
      data[i] = white * 0.85 + last * 0.15;
      last = white;
    }
    return buffer;
  }

  // Soft cinematic camera focus whoosh when switching between Table Overview and Food Close-Up
  playCameraZoom(zoomIn = true) {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(zoomIn ? 260 : 720, now);
    bp.frequency.exponentialRampToValueAtTime(zoomIn ? 860 : 240, now + 0.22);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.13, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.25);
  }

  playSoftClick() {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  // Multi-layered near-field crispy crunch (2kHz - 8kHz transient bursts + warm jaw thump)
  playCrunch(combo = 0, isPerfect = false, isFever = false) {
    this.vibrate(isPerfect || isFever ? [18, 12, 24] : 16);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const pitchBoost = Math.min(0.28, combo * 0.025) + (isPerfect ? 0.08 : 0) + (isFever ? 0.12 : 0);
    const randRate = 0.93 + Math.random() * 0.16 + pitchBoost;

    // Layer 1: rapid crispy crust micro-cracks (5 bursts for juicy Perfect big bite!)
    const bursts = isPerfect ? 5 : isFever ? 4 : 3;
    for (let i = 0; i < bursts; i++) {
      const t = now + i * (0.022 + Math.random() * 0.015);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = randRate * (0.88 + Math.random() * 0.25);

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime((2250 + i * 880) * (isFever ? 1.15 : 1), t);
      bp.Q.value = 1.8;

      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(1400, t);

      const gain = this.ctx.createGain();
      const peak = (i === 0 ? 0.44 : 0.29) * (isPerfect ? 1.24 : 1);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.072 + Math.random() * 0.025);

      src.connect(bp);
      bp.connect(hp);
      hp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t, Math.random() * 0.5, 0.12);
    }

    // Layer 2: Soft low-end juicy bite thump (deeper jaw-chomp on Perfect big bite)
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = "triangle";
    if (isPerfect) {
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      oscGain.gain.setValueAtTime(0.32, now);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    } else {
      osc.frequency.setValueAtTime(165 * randRate, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      oscGain.gain.setValueAtTime(0.24, now);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    }
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    if (isPerfect) {
      const rootFreq = 660 + Math.min(360, combo * 28);
      this._playSparkleNote(rootFreq, 0.11);
      setTimeout(() => this._playSparkleNote(rootFreq * 1.498, 0.14), 45);
    }
  }

  // Skewer meat strip + crisp sizzle
  playSkewerStrip(combo = 0, isPerfect = false, isFever = false) {
    this.playCrunch(combo, isPerfect, isFever);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1200, now);
    bp.frequency.exponentialRampToValueAtTime(4200, now + 0.09);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.3, 0.13);
  }

  // Bamboo skewer flying into skewer cup ("叮!")
  playSkewerClink() {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    [1380, 2070].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq + Math.random() * 60, now + idx * 0.03);
      g.gain.setValueAtTime(0.14 - idx * 0.04, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.03 + 0.18);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + idx * 0.03 + 0.2);
    });
  }

  // Distinct per-seasoning procedural ASMR audio textures (5 curated flavors!)
  playSauceSplash(sauceId = "houttuynia") {
    this.vibrate(sauceId === "poprocks" ? [10, 14, 10, 14, 12] : sauceId === "wasabi" ? [16, 10, 22] : [8, 12, 8]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    if (sauceId === "houttuynia") {
      // 1) Houttuynia: crisp airy herb & crunchy root-segment sprinkle rustle (3 bursts + soft stalks)
      [0, 0.048, 0.098].forEach((offset, idx) => {
        const t = now + offset;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1950 + idx * 420, t);
        bp.frequency.exponentialRampToValueAtTime(3600 + idx * 240, t + 0.065);
        bp.Q.value = 2.5;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.24 - idx * 0.03, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.078);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.ctx.destination);
        src.start(t, Math.random() * 0.4, 0.095);
      });
      return;
    }

    if (sauceId === "suansun") {
      // 2) Pickled bamboo shoots in red chili oil: crisp shoot scatter + sizzling warm chili-oil splash
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(760, now);
      bp.frequency.exponentialRampToValueAtTime(2850, now + 0.07);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.28);
      bp.Q.value = 2.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now, Math.random() * 0.3, 0.32);

      // Crunchy pickled bamboo micro-taps
      [0.03, 0.085, 0.14].forEach((offset, idx) => {
        const t = now + offset;
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(980 + idx * 180, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.035);
        og.gain.setValueAtTime(0.09, t);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        osc.connect(og);
        og.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.045);
      });
      return;
    }

    if (sauceId === "wasabi") {
      // 3) Wasabi paste: viscous tube-squeeze squelch + crisp nose-tingling high "zing!" ping
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(480, now);
      bp.frequency.exponentialRampToValueAtTime(1480, now + 0.11);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.24);
      bp.Q.value = 3.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.25, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now, Math.random() * 0.3, 0.28);

      // Sharp nostril-zing upward sine glide!
      const zing = this.ctx.createOscillator();
      const zg = this.ctx.createGain();
      zing.type = "sine";
      zing.frequency.setValueAtTime(1180, now + 0.06);
      zing.frequency.exponentialRampToValueAtTime(2420, now + 0.20);
      zg.gain.setValueAtTime(0.0001, now + 0.06);
      zg.gain.linearRampToValueAtTime(0.12, now + 0.09);
      zg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      zing.connect(zg);
      zg.connect(this.ctx.destination);
      zing.start(now + 0.06);
      zing.stop(now + 0.30);
      return;
    }

    if (sauceId === "sesame") {
      // 4) Rich thick Beijing sesame sauce: velvety low-mid pour cascade + warm glug
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(860, now + 0.12);
      bp.frequency.exponentialRampToValueAtTime(310, now + 0.32);
      bp.Q.value = 1.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.30, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now, Math.random() * 0.3, 0.36);

      // Thick creamy dollop pitch contour
      const glug = this.ctx.createOscillator();
      const gg = this.ctx.createGain();
      glug.type = "sine";
      glug.frequency.setValueAtTime(240, now + 0.02);
      glug.frequency.exponentialRampToValueAtTime(390, now + 0.11);
      glug.frequency.exponentialRampToValueAtTime(185, now + 0.22);
      gg.gain.setValueAtTime(0.16, now + 0.02);
      gg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      glug.connect(gg);
      gg.connect(this.ctx.destination);
      glug.start(now + 0.02);
      glug.stop(now + 0.25);
      return;
    }

    // 5) Pop Rocks (邪修跳跳糖): real recorded crackling Pop Rocks ASMR!
    if (
      this._playSample("poprocks", {
        gain: 0.92,
        rate: 1.0,
        rateJitter: 0.04,
        maxDuration: 1.45,
        fadeOut: 0.2,
        channel: "sauce",
        maxPolyphony: 2,
      })
    ) {
      return;
    }

    const popCount = 14;
    for (let i = 0; i < popCount; i++) {
      const delay = i < 4 ? i * 0.024 : 0.09 + Math.pow((i - 3) / (popCount - 3), 1.25) * 0.92 + (Math.random() - 0.5) * 0.04;
      const t = now + Math.max(0, delay);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.4 + Math.random() * 0.9;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(3400 + Math.random() * 2600, t);
      const g = this.ctx.createGain();
      const peak = (0.16 + Math.random() * 0.20) * (1 - (i / popCount) * 0.35);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.026 + Math.random() * 0.016);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.ctx.destination);
      src.start(t, Math.random() * 0.6, 0.05);

      if (i % 3 === 0) {
        const spark = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        spark.type = "sine";
        spark.frequency.setValueAtTime(2200 + Math.random() * 1900, t);
        sg.gain.setValueAtTime(0.06, t);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        spark.connect(sg);
        sg.connect(this.ctx.destination);
        spark.start(t);
        spark.stop(t + 0.05);
      }
    }
  }

  // Celebratory bright chime arpeggio when triggering a hidden viral seasoning combo!
  playSauceCombo() {
    this.vibrate([18, 12, 26, 12, 34]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66, 1567.98].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.30);
    });
  }

  // Cheese stretch elastic hum & pop
  playStretchTick(progress) {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220 + progress * 340, now);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playCheeseSnap(isGold) {
    this.vibrate(isGold ? [20, 15, 30] : 16);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isGold ? 520 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(isGold ? 1180 : 190, now + 0.09);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.playCrunch(isGold ? 5 : 1, isGold, false);
  }

  // Continuous garlic vermicelli slurp loop ("滋溜滋溜~")
  startSlurp() {
    if (this.muted || !this.unlock() || this.slurpNodes) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.value = 4.5;

    // LFO modulates formant frequency for wet slurp texture
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 11.5;
    lfoGain.gain.value = 550;
    lfo.connect(lfoGain);
    lfoGain.connect(bp.frequency);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.06);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);

    src.start(now);
    lfo.start(now);
    this.slurpNodes = { src, lfo, g };
  }

  stopSlurp() {
    if (!this.slurpNodes || !this.ctx) return;
    const { src, lfo, g } = this.slurpNodes;
    this.slurpNodes = null;
    const now = this.ctx.currentTime;
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.linearRampToValueAtTime(0.0001, now + 0.05);
      src.stop(now + 0.06);
      lfo.stop(now + 0.06);
    } catch {
      // Ignore already stopped
    }
  }

  // Crystal tanghulu high-frequency glassy shatter ("咔嚓!!")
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
    g.connect(this.ctx.destination);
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
      og.connect(this.ctx.destination);
      osc.start(now + idx * 0.015);
      osc.stop(now + (isFinal ? 0.38 : 0.18));
    });
  }

  // Real carbonated iced cola open + clean human gulps ("吨! 吨! 吨!")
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
    if (vGulp) {
      this._colaVoices.push(vGulp);
      return;
    }

    // Lightweight fallback only before MP3 finishes decoding
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(4600, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(this.masterOut || this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.24);
  }

  // Refreshing real human "哈——❄️" exhale + crisp ice-cold carbonation fizz on FEVER trigger!
  playFeverBurst() {
    this.vibrate([22, 16, 32, 16, 40]);
    if (this.muted || !this.unlock()) return;
    this.stopColaLoop();

    const vFizz = this._playSample("cola_fizz", {
      gain: 0.56,
      rate: 1.04,
      maxDuration: 1.4,
      fadeOut: 0.35,
      channel: "cola_fizz",
      maxPolyphony: 1,
    });
    const vAhhh = this._playSample("cola_ahhh", {
      gain: 0.96,
      rate: 0.99,
      rateJitter: 0.02,
      delay: 0.08,
      maxDuration: 1.32,
      fadeOut: 0.2,
      channel: "human_breath",
      maxPolyphony: 1,
    });
    if (vFizz || vAhhh) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(6400, now + 0.35);
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.32, now + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterOut || this.ctx.destination);
    src.start(now, 0, 0.55);
  }

  stopColaLoop() {
    for (const v of this._colaVoices) {
      this._fadeOutVoice(v, 0.08);
    }
    this._colaVoices = [];
  }

  // Clean plate chime ("光盘+1 ✨")
  playCleanPlate(isFinal = false) {
    this.vibrate(isFinal ? [30, 20, 45, 20, 60] : [20, 15, 28]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const notes = isFinal ? [587.33, 739.99, 880, 1174.66, 1479.98] : [659.25, 880, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isFinal ? 0.5 : 0.28));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + (isFinal ? 0.52 : 0.3));
    });
  }

  // Spicy fire cute puff
  playSpicyPuff() {
    this.vibrate([30, 20, 30]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(280, now + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, 0, 0.4);
  }

  _playSparkleNote(freq, dur) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }
}

export const audio = new AsmrAudioEngine();
