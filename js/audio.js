// Zero-dependency procedural Web Audio ASMR Synthesizer + Haptic Feedback
// Generates layered near-field crunchy bites, bamboo clinks, cheese stretches,
// vermicelli slurps, carbonated iced cola gulps, and crystal tanghulu cracks.

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.slurpNodes = null;
    this.colaNodes = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(1.2);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return true;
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
  playSkewerStrip(combo = 0, isPerfect = false) {
    this.playCrunch(combo, isPerfect, false);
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

  // Distinct per-sauce ASMR splash / pour / herb-sprinkle textures
  playSauceSplash(sauceId = "chili") {
    this.vibrate(sauceId === "houttuynia" ? [8, 12, 8] : 12);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    if (sauceId === "houttuynia") {
      // Crisp airy herb-sprinkle rustle (3 short delicate high-band bursts)
      [0, 0.045, 0.095].forEach((offset, idx) => {
        const t = now + offset;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1850 + idx * 450, t);
        bp.frequency.exponentialRampToValueAtTime(3400 + idx * 250, t + 0.06);
        bp.Q.value = 2.6;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22 - idx * 0.03, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.ctx.destination);
        src.start(t, Math.random() * 0.4, 0.09);
      });
      return;
    }

    const isCreamy = sauceId === "cheese" || sauceId === "milk";
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    if (isCreamy) {
      // Smooth creamy drizzle sweep
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(1320, now + 0.09);
      bp.frequency.exponentialRampToValueAtTime(390, now + 0.24);
      bp.Q.value = 2.0;
    } else {
      // Bright sizzling chili-oil splash
      bp.frequency.setValueAtTime(720, now);
      bp.frequency.exponentialRampToValueAtTime(2650, now + 0.065);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.26);
      bp.Q.value = 2.5;
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isCreamy ? 0.26 : 0.34, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isCreamy ? 0.25 : 0.28));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.3);

    // Warm wet bloop
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isCreamy ? 210 : 300, now);
    osc.frequency.exponentialRampToValueAtTime(isCreamy ? 440 : 620, now + 0.1);
    og.gain.setValueAtTime(0.15, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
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

  // Carbonated iced cola gulp ("吨! 吨! 吨!")
  playColaGulp(step = 0) {
    this.vibrate(15);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    // Deep liquid glug
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190 + step * 25, now);
    osc.frequency.exponentialRampToValueAtTime(410 + step * 35, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.15);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // Fizzy carbonation hiss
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
    ng.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.24);
  }

  // Refreshing "哈——❄️" FEVER trigger chord + icy sparkle sweep
  playFeverBurst() {
    this.vibrate([24, 16, 36, 16, 48]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

    // Exhaling crisp cold fizz wave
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
    ng.connect(this.ctx.destination);
    src.start(now, 0, 0.55);

    // Ascending icy major-9 arpeggio
    [523.25, 659.25, 783.99, 1046.5, 1174.66].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  stopColaLoop() {
    this.colaNodes = null;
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
