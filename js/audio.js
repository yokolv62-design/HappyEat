// Close-mic Procedural Tactile Food ASMR Foley Synthesizer
// Models realistic dual-phase biting:
//   Phase 1: Brittle outer crust micro-fracture train (crispy batter / charred skin / amber candy glass)
//   Phase 2: Wet fibrous interior tear + viscous squelch + succulent jaw thump

class AsmrAudioEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.crackleBuffer = null;
    this.muted = false;
    this.lastDragSfxAt = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(1.5);
      this.crackleBuffer = this._createCrackleBuffer(1.5);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
  }

  vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported devices
    }
  }

  _createNoiseBuffer(seconds) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.62 * b0 + 0.38 * w;
      b1 = 0.25 * b1 + 0.75 * w;
      data[i] = w * 0.55 + b1 * 0.3 + b0 * 0.15;
    }
    return buf;
  }

  // Sparse micro-impulse buffer for ultra-realistic crispy crust & glass-sugar fracture crackles
  _createCrackleBuffer(seconds) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const r = Math.random();
      if (r < 0.018) {
        data[i] = (Math.random() * 2 - 1) * (0.65 + Math.random() * 0.35);
      } else if (r < 0.07) {
        data[i] = (Math.random() * 2 - 1) * 0.22;
      } else {
        data[i] = (Math.random() * 2 - 1) * 0.03;
      }
    }
    return buf;
  }

  /**
   * Play realistic close-mic food tearing & biting ASMR foley.
   * @param {"crispy_juicy"|"char_meat"|"gooey_cheese"|"garlic_slurp"|"glass_sugar"} profile
   * @param {"crack"|"devour"} stage - "crack" tears outer skin into inner flesh; "devour" chews through deep flesh
   * @param {boolean} isFever
   */
  playBiteFoley(profile = "crispy_juicy", stage = "crack", isFever = false) {
    this.vibrate(stage === "crack" ? [14, 10, 22] : [18, 12, 16]);
    if (this.muted || !this.unlock()) return;

    const now = this.ctx.currentTime;
    const isCrack = stage === "crack";
    const feverScale = isFever ? 1.15 : 1.0;

    // === LAYER 1: Brittle Outer Crust Micro-Crackles ===
    if (profile === "glass_sugar") {
      // High-frequency caramelized glass candy shatter (3.5kHz - 10.5kHz)
      const count = isCrack ? 7 : 4;
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.012 + Math.random() * 0.014);
        this._burst(this.crackleBuffer, t, {
          dur: 0.045 + Math.random() * 0.03,
          rate: 1.15 + Math.random() * 0.45,
          bpFreq: 4200 + Math.random() * 4800,
          bpQ: 2.8,
          hpFreq: 2600,
          gain: (i === 0 ? 0.56 : 0.34) * feverScale,
        });
      }
      // Crisp sharp candy ping transients
      for (let i = 0; i < (isCrack ? 3 : 2); i++) {
        const t = now + i * 0.018;
        this._microPop(t, 2600 + Math.random() * 2200, 1400 + Math.random() * 800, 0.028, 0.12);
      }
    } else if (profile === "crispy_juicy") {
      // Blistered fried chicken batter: dense crispy crunch cascade + sizzle
      const count = isCrack ? 7 : 4;
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.016 + Math.random() * 0.015);
        this._burst(i % 2 === 0 ? this.crackleBuffer : this.noiseBuffer, t, {
          dur: 0.058 + Math.random() * 0.032,
          rate: 0.92 + Math.random() * 0.35,
          bpFreq: 2100 + i * 520 + Math.random() * 480,
          bpQ: 2.1,
          hpFreq: 1150,
          gain: (i < 2 ? 0.52 : 0.32) * (isCrack ? 1.1 : 0.85) * feverScale,
        });
      }
    } else if (profile === "char_meat") {
      // Charred mahogany pork crust + seared fat sizzle
      const count = isCrack ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.018 + Math.random() * 0.018);
        this._burst(this.crackleBuffer, t, {
          dur: 0.065 + Math.random() * 0.03,
          rate: 0.85 + Math.random() * 0.3,
          bpFreq: 1750 + i * 580,
          bpQ: 2.0,
          hpFreq: 950,
          gain: 0.44 * feverScale,
        });
      }
    } else if (profile === "gooey_cheese") {
      // Crisp blistered egg crust pop (softer crackle, heavy wet gooey squelch below)
      for (let i = 0; i < (isCrack ? 4 : 2); i++) {
        const t = now + i * 0.022;
        this._burst(this.crackleBuffer, t, {
          dur: 0.05,
          rate: 0.88 + Math.random() * 0.25,
          bpFreq: 1550 + i * 480,
          bpQ: 2.2,
          hpFreq: 850,
          gain: 0.3 * feverScale,
        });
      }
    } else if (profile === "garlic_slurp") {
      // Tender snappy squid bite + glossy oil crackle
      for (let i = 0; i < 4; i++) {
        const t = now + i * 0.019;
        this._burst(this.crackleBuffer, t, {
          dur: 0.052,
          rate: 1.0 + Math.random() * 0.3,
          bpFreq: 2000 + i * 620,
          bpQ: 2.6,
          hpFreq: 1100,
          gain: 0.36 * feverScale,
        });
      }
    }

    // === LAYER 2: Wet Fibrous Interior Tear & Juicy Squelch (The @snowy Signature!) ===
    const tearStart = now + (isCrack ? 0.038 : 0.015);
    const wetGain =
      profile === "gooey_cheese" || profile === "garlic_slurp"
        ? 0.42
        : isCrack
        ? 0.34
        : 0.44;
    this._playWetTear(tearStart, {
      dur: profile === "gooey_cheese" ? 0.19 : 0.15,
      fStart: profile === "glass_sugar" ? 1150 : 620 + Math.random() * 180,
      fPeak: profile === "glass_sugar" ? 2400 : 1750 + Math.random() * 450,
      fEnd: 460 + Math.random() * 140,
      q: profile === "gooey_cheese" ? 5.2 : 4.0,
      gain: wetGain * feverScale,
    });

    // Tiny liquid squelch micro-bubbles (gives unmistakable "oozing juicy" realism!)
    const popCount = profile === "gooey_cheese" || profile === "garlic_slurp" ? 4 : 3;
    for (let p = 0; p < popCount; p++) {
      const pt = tearStart + 0.015 + p * (0.026 + Math.random() * 0.018);
      const baseF = 340 + Math.random() * 420;
      this._microPop(pt, baseF, baseF * (1.8 + Math.random() * 0.6), 0.024, 0.095 * feverScale);
    }

    // === LAYER 3: Deep Organic Jaw-Chomp Low Resonance ===
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isCrack ? 148 : 124, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.095);
    og.gain.setValueAtTime(isCrack ? 0.28 : 0.32, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  // Continuous fibrous ripping / sticky molten pull sound while dragging finger across food
  playTearDrag(profile = "crispy_juicy", speed = 1) {
    if (this.muted || !this.unlock()) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDragSfxAt < 72) return;
    this.lastDragSfxAt = nowMs;

    const now = this.ctx.currentTime;
    const intensity = Math.min(1.2, 0.55 + speed * 0.35);

    if (profile === "gooey_cheese" || profile === "garlic_slurp") {
      // Wet sticky cheese/vermicelli pull squelch
      this._playWetTear(now, {
        dur: 0.11,
        fStart: 520,
        fPeak: 1450 + Math.random() * 350,
        fEnd: 680,
        q: 5.5,
        gain: 0.24 * intensity,
      });
      this._microPop(now + 0.02, 420 + Math.random() * 300, 960 + Math.random() * 320, 0.022, 0.075);
    } else {
      // Fibrous tearing + micro-crumb crunch
      this._burst(this.crackleBuffer, now, {
        dur: 0.06,
        rate: 0.95 + Math.random() * 0.3,
        bpFreq: profile === "glass_sugar" ? 4800 : 2400 + Math.random() * 900,
        bpQ: 2.5,
        hpFreq: 1300,
        gain: 0.24 * intensity,
      });
      this._playWetTear(now + 0.015, {
        dur: 0.085,
        fStart: 700,
        fPeak: 1500,
        fEnd: 520,
        q: 3.6,
        gain: 0.18 * intensity,
      });
    }
  }

  // Soft cinematic lens focus whoosh when zooming into macro food or returning to table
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
    g.gain.linearRampToValueAtTime(0.14, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.26);
  }

  // Bamboo skewer light clink when finished
  playSkewerClink() {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    [1360, 2040].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq + Math.random() * 50, now + idx * 0.03);
      g.gain.setValueAtTime(0.11 - idx * 0.03, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.03 + 0.16);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + idx * 0.03 + 0.18);
    });
  }

  // Carbonated iced cola gulp ("吨! 吨! 吨!")
  playColaGulp(step = 0) {
    this.vibrate(15);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;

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
    this._burst(this.noiseBuffer, now, {
      dur: 0.22,
      rate: 1.0,
      bpFreq: 5600,
      bpQ: 0.8,
      hpFreq: 4200,
      gain: 0.18,
    });
  }

  // Refreshing icy FEVER fizz burst
  playFeverBurst() {
    this.vibrate([22, 14, 34, 14, 44]);
    if (this.muted || !this.unlock()) return;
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
    ng.connect(this.ctx.destination);
    src.start(now, 0, 0.55);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  // Warm clean-dish completion chime
  playCleanPlate(isFinal = false) {
    this.vibrate(isFinal ? [26, 18, 40, 18, 52] : [18, 14, 24]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const notes = isFinal ? [587.33, 739.99, 880, 1174.66, 1479.98] : [659.25, 880, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isFinal ? 0.48 : 0.26));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + (isFinal ? 0.5 : 0.28));
    });
  }

  // Subtle warm wooden tap for UI confirmation (e.g. next-episode vote)
  playSoftClick() {
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    this._microPop(now, 680, 420, 0.032, 0.08);
  }

  playSpicyPuff() {
    this.vibrate([26, 18, 26]);
    if (this.muted || !this.unlock()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(280, now + 0.34);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, 0, 0.38);
  }

  _burst(buffer, t, { dur, rate, bpFreq, bpQ, hpFreq, gain }) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(bpFreq, t);
    bp.Q.value = bpQ;

    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(hpFreq, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(hp);
    hp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 0.65, dur + 0.03);
  }

  _playWetTear(t, { dur, fStart, fPeak, fEnd, q, gain }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(fStart, t);
    bp.frequency.exponentialRampToValueAtTime(fPeak, t + dur * 0.38);
    bp.frequency.exponentialRampToValueAtTime(fEnd, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 0.5, dur + 0.04);
  }

  _microPop(t, f0, f1, dur, gain) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }
}

export const audio = new AsmrAudioEngine();
