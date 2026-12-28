// 60fps First-Person POV Mukbang Canvas 2D Engine
// Features: Depth-of-field 5-dish night-market table, offscreen destination-out crescent bites
// with procedural crispy crust / molten cheese rims, sauce glaze clipping, Bezier cheese pull,
// continuous vermicelli slurp, flying bamboo skewers & clean-plate tower, icy FEVER wave,
// comic SFX popups, diner banter bubbles, and bottom-15% POV Taotie Paw / Chef White Glove.

import { DISHES, SAUCES, GAME_CONFIG } from "../data/gameData.js";

const LOGICAL_W = 540;
const LOGICAL_H = 960;

// Hero center positioned cleanly inside Douyin safe zone (left of right-15%, above bottom-18%)
const HERO_X = 248;
const HERO_Y = 445;
const HERO_PLATE_R = 166;
const DISH_DRAW_SIZE = 328;

// Clean-plate & skewer tower spot (upper-right, safely left of Douyin right-15% bar)
const TOWER_X = 412;
const TOWER_Y = 278;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

export class FeastEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = LOGICAL_W * this.dpr;
    this.canvas.height = LOGICAL_H * this.dpr;

    // Offscreen canvas for live destructive biting & sauce glaze on current dish
    this.dishCanvas = document.createElement("canvas");
    this.dishCanvas.width = 480;
    this.dishCanvas.height = 480;
    this.dishCtx = this.dishCanvas.getContext("2d");

    this.images = {};
    this.assetsReady = false;

    // Visual state
    this.time = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishSlideT = 1; // 0 -> 1 push-in camera animation
    this.pawLunge = 0; // 0..1 paw forward chopstick lunge
    this.pawX = HERO_X + 60;
    this.pawSkin = "taotie"; // "taotie" | "glove"
    this.showSafeZones = false;

    // Gameplay visual mirrors
    this.currentDishIndex = 0;
    this.clearedCount = 0;
    this.skewerTowerCount = 0;
    this.biteIndex = 0;
    this.slurpProgress = 0; // 0..100 for Dish 4
    this.heat = 0; // 0..100
    this.feverTimeLeft = 0;
    this.feverFlash = 0;
    this.spicyPuffTime = 0;
    this.slowMoTime = 0;
    this.victoryReveal = false;
    this.packedUpReveal = false;
    this.packAnimT = 0;
    this.hasFirstBite = false;

    // Hold states
    this.isHoldingStretch = false;
    this.stretchProgress = 0; // 0..1
    this.isHoldingSlurp = false;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0; // 0..1

    // Rhythm ring phase (0..1)
    this.rhythmPhase = 0;
    this.rhythmActive = false;

    // Effects pools
    this.particles = [];
    this.steamWisps = [];
    this.sfxPopups = [];
    this.banters = [];
    this.flyingProps = [];
    this.sauceSplashes = [];
    this.appliedSauces = new Set();

    // Pre-seed ambient steam wisps
    for (let i = 0; i < 14; i++) {
      this.steamWisps.push(this._makeSteam(Math.random()));
    }
  }

  async loadAssets() {
    const entries = [
      ["bg_table", "assets/bg_table.webp"],
      ["prop_cola", "assets/prop_cola.webp"],
      ["paw_taotie", "assets/paw_taotie.webp"],
      ...DISHES.map((d) => [d.id, d.asset]),
    ];

    await Promise.all(
      entries.map(
        ([key, src]) =>
          new Promise((resolve) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => {
              this.images[key] = img;
              resolve();
            };
            img.onerror = () => resolve();
            img.src = src;
          })
      )
    );
    this.assetsReady = true;
    this.prepareDish(0, false);
  }

  resetVisuals() {
    this.currentDishIndex = 0;
    this.clearedCount = 0;
    this.skewerTowerCount = 0;
    this.biteIndex = 0;
    this.slurpProgress = 0;
    this.heat = 0;
    this.feverTimeLeft = 0;
    this.feverFlash = 0;
    this.spicyPuffTime = 0;
    this.slowMoTime = 0;
    this.victoryReveal = false;
    this.packedUpReveal = false;
    this.packAnimT = 0;
    this.hasFirstBite = false;
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0;
    this.rhythmActive = false;
    this.particles = [];
    this.sfxPopups = [];
    this.banters = [];
    this.flyingProps = [];
    this.sauceSplashes = [];
    this.appliedSauces.clear();
    this.prepareDish(0, false);
  }

  setPawSkin(skin) {
    this.pawSkin = skin === "glove" ? "glove" : "taotie";
  }

  prepareDish(dishIdx, animateSlide = true) {
    this.currentDishIndex = dishIdx;
    this.biteIndex = 0;
    this.slurpProgress = 0;
    this.appliedSauces.clear();
    this.dishSlideT = animateSlide ? 0 : 1;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;

    const dish = DISHES[dishIdx];
    const dctx = this.dishCtx;
    dctx.clearRect(0, 0, 480, 480);

    if (!dish) return;
    const img = this.images[dish.id];
    if (img) {
      const scale = Math.min(420 / img.width, 420 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      dctx.save();
      dctx.globalCompositeOperation = "source-over";
      dctx.drawImage(img, (480 - dw) / 2, (480 - dh) / 2, dw, dh);
      dctx.restore();
    }
  }

  isInRhythmSweetSpot() {
    if (!this.rhythmActive) return false;
    const dist = Math.min(this.rhythmPhase, 1 - this.rhythmPhase);
    return dist <= GAME_CONFIG.rhythmSweetHalfWidth;
  }

  // Trigger a visceral bite on the current dish offscreen mask + juice effects
  performBiteEffect({
    mode,
    biteStep,
    totalBites,
    isPerfect = false,
    isFever = false,
    sfxWord = "咔哧!!",
    scoreGain = 200,
    launchSkewer = false,
    isFinalBerry = false,
    tapX = HERO_X,
    tapY = HERO_Y,
  }) {
    const dish = DISHES[this.currentDishIndex];
    if (!dish) return;

    this.hasFirstBite = true;
    this.biteIndex = biteStep;
    this.pawLunge = 1.0;
    this.pawX = clamp(tapX + 45, 160, 390);

    // 2.5D Mouth-Cam lunge + micro-shake
    this.dishScaleSpring = isFever || isPerfect ? 1.17 : 1.12;
    this.dishScaleVel = 0;
    this.shakeTime = isFinalBerry ? 0.28 : isPerfect || isFever ? 0.16 : 0.1;
    this.shakeMag = isFinalBerry ? 11 : isPerfect || isFever ? 7 : 4.5;

    if (isFinalBerry) {
      this.slowMoTime = 0.35;
    }

    // Carve destructive bite on offscreen dish canvas
    const biteCoord = this._carveDishMask(dish, mode, biteStep, totalBites, isFever);

    // Convert offscreen coord (0..480) to logical stage coord
    const worldX = HERO_X + ((biteCoord.x - 240) / 480) * DISH_DRAW_SIZE;
    const worldY = HERO_Y + ((biteCoord.y - 240) / 480) * DISH_DRAW_SIZE;

    // Spawn crunchy crumbs, oil sparkles, molten droplets
    const count = isFever ? 22 : isPerfect ? 18 : 13;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * (isFever ? 340 : 250);
      const isIce = isFever && i % 3 === 0;
      const isJuice = i % 4 === 0;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 26,
        y: worldY + (Math.random() - 0.5) * 26,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 110,
        gravity: isIce ? 260 : 540,
        size: isIce ? 5 + Math.random() * 6 : isJuice ? 4 + Math.random() * 5 : 3.5 + Math.random() * 6,
        color: isIce
          ? "#a8f0ff"
          : isJuice
          ? dish.juiceColor
          : dish.crumbColors[i % dish.crumbColors.length],
        alpha: 1,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 14,
        shape: isIce ? "diamond" : isJuice ? "drop" : "crumb",
      });
    }

    // Comic SFX Popup ("咔哧!!" / "绝佳咔哧 ×1.5")
    this.addSfxPopup(
      sfxWord,
      worldX + (Math.random() - 0.5) * 44,
      worldY - 26,
      isFever ? "#72efdd" : isPerfect ? "#ffe066" : "#fff4d6",
      isFever || isPerfect ? 34 : 28,
      `+${scoreGain}`
    );

    if (launchSkewer) {
      this._launchFlyingSkewer(worldX, worldY);
    }
  }

  _carveDishMask(dish, mode, step, total, isFever) {
    const dctx = this.dishCtx;
    const progress = clamp(step / Math.max(1, total), 0, 1);

    if (mode === "crystal") {
      // Tanghulu: 5 plump berries aligned slightly diagonally from top-right to bottom-left
      const berryPoints = [
        { x: 266, y: 112, r: 62 },
        { x: 252, y: 172, r: 62 },
        { x: 238, y: 232, r: 62 },
        { x: 224, y: 292, r: 62 },
        { x: 210, y: 350, r: 66 },
      ];
      const bp = berryPoints[Math.min(step - 1, berryPoints.length - 1)] || berryPoints[4];
      dctx.save();
      dctx.globalCompositeOperation = "destination-out";
      dctx.beginPath();
      dctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
      dctx.fill();
      dctx.restore();
      return bp;
    }

    if (mode === "skewer") {
      // 3 diagonal skewers, 3 chunks each
      const skewerIdx = Math.min(2, Math.floor((step - 1) / 3));
      const chunkIdx = (step - 1) % 3;
      const baseYs = [170, 240, 310];
      const bx = 135 + chunkIdx * 92 + skewerIdx * 24;
      const by = baseYs[skewerIdx] - chunkIdx * 28;
      const r = isFever ? 84 : 72;

      dctx.save();
      dctx.globalCompositeOperation = "destination-out";
      this._traceScallopedBite(dctx, bx, by, r);
      dctx.fill();
      dctx.restore();
      return { x: bx, y: by };
    }

    if (mode === "slurp") {
      // Progressive shrinking holes in center/bottom vermicelli & squid
      const ang = step * 0.65;
      const rad = 25 + (1 - progress) * 115;
      const bx = 240 + Math.cos(ang) * rad * 0.72;
      const by = 240 + Math.sin(ang) * rad * 0.55;
      const r = 34 + progress * 22;
      dctx.save();
      dctx.globalCompositeOperation = "destination-out";
      dctx.beginPath();
      dctx.arc(bx, by, r, 0, Math.PI * 2);
      dctx.fill();
      dctx.restore();
      return { x: bx, y: by };
    }

    // Default "bite" (Chicken Cutlet) & "stretch" (Cold Noodle): realistic outer-edge scalloped chomps!
    const biteTargets =
      total <= 4
        ? [
            { x: 358, y: 155, r: 92 },
            { x: 268, y: 148, r: 96 },
            { x: 185, y: 215, r: 104 },
            { x: 245, y: 275, r: 165 },
          ]
        : [
            { x: 368, y: 158, r: 84 },
            { x: 302, y: 145, r: 86 },
            { x: 215, y: 175, r: 92 },
            { x: 288, y: 272, r: 98 },
            { x: 195, y: 278, r: 160 },
          ];

    const target = biteTargets[Math.min(step - 1, biteTargets.length - 1)] || { x: 240, y: 240, r: 130 };
    const r = target.r * (isFever ? 1.12 : 1);

    // 1) Draw procedural crispy golden / molten cheese inner bite rim BEFORE cutting hole
    dctx.save();
    dctx.globalCompositeOperation = "source-atop";
    this._traceScallopedBite(dctx, target.x, target.y, r + 9);
    dctx.fillStyle = dish.juiceColor;
    dctx.fill();
    this._traceScallopedBite(dctx, target.x, target.y, r + 4);
    dctx.fillStyle = "#fff3c4";
    dctx.fill();
    dctx.restore();

    // 2) Carve clean jagged crescent tooth bite out of the dish
    dctx.save();
    dctx.globalCompositeOperation = "destination-out";
    this._traceScallopedBite(dctx, target.x, target.y, r);
    dctx.fill();
    dctx.restore();

    return target;
  }

  _traceScallopedBite(ctx, cx, cy, r) {
    ctx.beginPath();
    const teeth = 8;
    for (let i = 0; i <= teeth * 4; i++) {
      const a = (i / (teeth * 4)) * Math.PI * 2;
      const scallop = 1 + 0.13 * Math.sin(a * teeth) + 0.06 * Math.cos(a * 3);
      const px = cx + Math.cos(a) * r * scallop;
      const py = cy + Math.sin(a) * r * 0.88 * scallop;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // Splash glowing sauce coating clipped onto remaining food pixels
  applySauceEffect(sauce) {
    this.appliedSauces.add(sauce.id);
    const dctx = this.dishCtx;
    dctx.save();
    dctx.globalCompositeOperation = "source-atop";

    // Glossy organic sauce drizzle streaks & drips
    for (let i = 0; i < 6; i++) {
      const sx = 120 + Math.random() * 240;
      const sy = 125 + Math.random() * 220;
      const rx = 28 + Math.random() * 44;
      const ry = 14 + Math.random() * 22;
      dctx.save();
      dctx.translate(sx, sy);
      dctx.rotate((Math.random() - 0.5) * 1.4);
      dctx.fillStyle = sauce.color;
      dctx.globalAlpha = sauce.id === "milk" ? 0.72 : 0.52;
      dctx.beginPath();
      dctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      dctx.fill();

      // Glossy specular shine on sauce
      dctx.fillStyle = sauce.highlight;
      dctx.globalAlpha = 0.65;
      dctx.beginPath();
      dctx.ellipse(-rx * 0.22, -ry * 0.25, rx * 0.35, ry * 0.22, 0, 0, Math.PI * 2);
      dctx.fill();
      dctx.restore();
    }

    // Extra texture flecks for Houttuynia (fresh green herb dice) or Chili (sesame/pepper flakes)
    if (sauce.id === "houttuynia" || sauce.id === "chili") {
      for (let i = 0; i < 18; i++) {
        dctx.fillStyle = sauce.id === "houttuynia" ? "#2d6a4f" : "#ffba08";
        dctx.globalAlpha = 0.85;
        dctx.fillRect(110 + Math.random() * 260, 120 + Math.random() * 240, 7, 5);
      }
    }
    dctx.restore();

    // Splash particles bursting onto center
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 180;
      this.particles.push({
        x: HERO_X + (Math.random() - 0.5) * 90,
        y: HERO_Y + (Math.random() - 0.5) * 70,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        gravity: 480,
        size: 5 + Math.random() * 6,
        color: i % 3 === 0 ? sauce.highlight : sauce.color,
        alpha: 1,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        rot: 0,
        vrot: 0,
        shape: "drop",
      });
    }

    this.dishScaleSpring = 1.07;
    this.addSfxPopup(`${sauce.icon}${sauce.sfxWord}`, HERO_X, HERO_Y - 75, sauce.highlight, 30);
  }

  triggerDishClear(clearedDishIndex) {
    const dish = DISHES[clearedDishIndex];
    this.clearedCount = clearedDishIndex + 1;

    // Launch gleaming empty plate to the Clean-Plate Tower!
    this.flyingProps.push({
      type: "plate",
      x: HERO_X,
      y: HERO_Y,
      startX: HERO_X,
      startY: HERO_Y,
      endX: TOWER_X,
      endY: TOWER_Y - this.clearedCount * 11,
      t: 0,
      dur: 0.52,
      plateColor: dish?.plateColor || "#f4efe6",
      plateRim: dish?.plateRim || "#d64535",
    });

    this.addSfxPopup(`✨ 光盘 +1`, HERO_X, HERO_Y - 35, "#ffe066", 38, "一粒不剩!");

    // Sparkle celebration burst
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const spd = 120 + Math.random() * 200;
      this.particles.push({
        x: HERO_X,
        y: HERO_Y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        gravity: 220,
        size: 5 + Math.random() * 5,
        color: i % 2 === 0 ? "#ffe066" : "#ffffff",
        alpha: 1,
        life: 0.65 + Math.random() * 0.25,
        maxLife: 0.9,
        rot: Math.random() * Math.PI,
        vrot: 8,
        shape: "diamond",
      });
    }
  }

  triggerFeverVisual() {
    this.feverFlash = 1.0;
    this.shakeTime = 0.26;
    this.shakeMag = 8;
    this.addSfxPopup("哈——❄️ 冰爽暴走!", HERO_X, HERO_Y - 95, "#90f1ef", 36, "6秒无限暴风吸入!");

    for (let i = 0; i < 36; i++) {
      const x = Math.random() * LOGICAL_W;
      const y = LOGICAL_H * 0.85 - Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: -260 - Math.random() * 340,
        gravity: -40,
        size: 5 + Math.random() * 10,
        color: i % 2 === 0 ? "#a8f0ff" : "#ffffff",
        alpha: 0.95,
        life: 0.7 + Math.random() * 0.5,
        maxLife: 1.2,
        rot: 0,
        vrot: 4,
        shape: i % 3 === 0 ? "diamond" : "bubble",
      });
    }
  }

  triggerSpicyPuff() {
    this.spicyPuffTime = 0.85;
    this.shakeTime = 0.2;
    this.shakeMag = 7;
    this.addSfxPopup("🔥 辣喷火啦!", HERO_X, HERO_Y - 85, "#ff7b54", 34, "快长按右下冰可乐!");
  }

  triggerPackUpReveal() {
    this.packedUpReveal = true;
    this.packAnimT = 0;
  }

  _launchFlyingSkewer(x, y) {
    this.skewerTowerCount += 1;
    this.flyingProps.push({
      type: "skewer",
      x,
      y,
      startX: x,
      startY: y,
      endX: TOWER_X + 44 + (this.skewerTowerCount % 3) * 6,
      endY: TOWER_Y - 18,
      t: 0,
      dur: 0.45,
      rot: -0.4,
    });
  }

  addSfxPopup(text, x, y, color = "#fff4d6", size = 30, sub = "") {
    this.sfxPopups.push({
      text,
      sub,
      x: clamp(x, 85, 420),
      y: clamp(y, 200, 620),
      color,
      size,
      t: 0,
      dur: 0.78,
      rot: (Math.random() - 0.5) * 0.22,
    });
  }

  addBanter(text, highlight = false) {
    // Keep at most 3 live diner chatter bubbles so screen stays crisp
    if (this.banters.length >= 3) this.banters.shift();
    const lanes = [242, 276, 310];
    const usedY = new Set(this.banters.map((b) => b.y));
    const laneY = lanes.find((y) => !usedY.has(y)) ?? lanes[Math.floor(Math.random() * lanes.length)];
    this.banters.push({
      text,
      highlight,
      x: LOGICAL_W + 20,
      y: laneY,
      speed: highlight ? 112 : 126 + Math.random() * 24,
      alpha: 1,
    });
  }

  _makeSteam(seedProgress = 0) {
    return {
      x: HERO_X + (Math.random() - 0.5) * 210,
      y: HERO_Y + 35 - seedProgress * 170,
      vx: (Math.random() - 0.5) * 14,
      vy: -28 - Math.random() * 24,
      r: 18 + Math.random() * 22,
      life: seedProgress,
      phase: Math.random() * Math.PI * 2,
    };
  }

  update(rawDt) {
    const dt = this.slowMoTime > 0 ? rawDt * 0.28 : rawDt;
    if (this.slowMoTime > 0) this.slowMoTime = Math.max(0, this.slowMoTime - rawDt);

    this.time += dt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
    }

    // Spring-damper for dish Mouth-Cam scale bounce
    const k = 210;
    const damp = 18;
    const force = (1 - this.dishScaleSpring) * k;
    this.dishScaleVel += (force - this.dishScaleVel * damp) * dt;
    this.dishScaleSpring += this.dishScaleVel * dt;

    if (this.dishSlideT < 1) {
      this.dishSlideT = Math.min(1, this.dishSlideT + dt * 2.5);
    }

    if (this.pawLunge > 0) {
      this.pawLunge = Math.max(0, this.pawLunge - dt * 5.2);
    }

    if (this.feverFlash > 0) {
      this.feverFlash = Math.max(0, this.feverFlash - rawDt * 1.4);
    }

    if (this.spicyPuffTime > 0) {
      this.spicyPuffTime = Math.max(0, this.spicyPuffTime - rawDt);
    }

    if (this.packedUpReveal && this.packAnimT < 1) {
      this.packAnimT = Math.min(1, this.packAnimT + rawDt * 1.8);
    }

    // Rhythm ring cycle
    if (this.rhythmActive) {
      this.rhythmPhase = (this.rhythmPhase + dt / GAME_CONFIG.rhythmPeriodSec) % 1;
    }

    // Update steam wisps
    for (const w of this.steamWisps) {
      w.life += dt * 0.36;
      w.y += w.vy * dt;
      w.x += (w.vx + Math.sin(this.time * 2.1 + w.phase) * 14) * dt;
      if (w.life >= 1) {
        Object.assign(w, this._makeSteam(0));
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.alpha = clamp(p.life / (p.maxLife * 0.45), 0, 1);
    }

    // Update flying plates & bamboo skewers
    for (let i = this.flyingProps.length - 1; i >= 0; i--) {
      const fp = this.flyingProps[i];
      fp.t += dt / fp.dur;
      if (fp.t >= 1) {
        this.flyingProps.splice(i, 1);
        continue;
      }
      const et = easeOutCubic(fp.t);
      fp.x = lerp(fp.startX, fp.endX, et);
      fp.y = lerp(fp.startY, fp.endY, et) - Math.sin(fp.t * Math.PI) * 95;
      fp.rot = (fp.rot || 0) + dt * 9;
    }

    // Update SFX popups
    for (let i = this.sfxPopups.length - 1; i >= 0; i--) {
      const s = this.sfxPopups[i];
      s.t += rawDt / s.dur;
      s.y -= 52 * rawDt;
      if (s.t >= 1) this.sfxPopups.splice(i, 1);
    }

    // Update diner banter bubbles
    for (let i = this.banters.length - 1; i >= 0; i--) {
      const b = this.banters[i];
      b.x -= b.speed * rawDt;
      if (b.x < -360) this.banters.splice(i, 1);
    }

    // Ambient icy sparkles during FEVER
    if (this.feverTimeLeft > 0 && Math.random() < 0.45) {
      this.particles.push({
        x: 35 + Math.random() * (LOGICAL_W - 70),
        y: 180 + Math.random() * 520,
        vx: (Math.random() - 0.5) * 40,
        vy: -55 - Math.random() * 75,
        gravity: -20,
        size: 3 + Math.random() * 5,
        color: Math.random() > 0.4 ? "#a8f0ff" : "#ffffff",
        alpha: 0.9,
        life: 0.55,
        maxLife: 0.6,
        rot: 0,
        vrot: 4,
        shape: "diamond",
      });
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Camera micro-shake offset
    if (this.shakeTime > 0) {
      const factor = this.shakeTime * 6;
      const sx = (Math.random() - 0.5) * 2 * this.shakeMag * Math.min(1, factor);
      const sy = (Math.random() - 0.5) * 2 * this.shakeMag * Math.min(1, factor);
      ctx.translate(sx, sy);
    }

    // 1. Warm Lacquered Night-Market Table Backdrop
    this._drawBackdrop(ctx);

    // 2. Depth-of-Field Waiting Dishes on Table Edges (gives Day-0 abundant table thrill!)
    this._drawWaitingDishes(ctx);

    // 3. Clean-Plate & Bamboo Skewer Tower (OCD progress closure!)
    this._drawCleanPlateTower(ctx);

    // 4. Center Hero Dish Stage (unless Victory / Pack-up spotless reveal)
    if (this.victoryReveal) {
      this._drawSpotlessVictoryTable(ctx);
    } else if (this.packedUpReveal) {
      this._drawPackedBentoReveal(ctx);
    } else {
      this._drawHeroDish(ctx);
    }

    // 5. Flying Plates & Skewers
    this._drawFlyingProps(ctx);

    // 6. Active Hold Visuals (Bezier Cheese Pull / Continuous Vermicelli Slurp / Cola Pour)
    if (this.isHoldingStretch && !this.victoryReveal) {
      this._drawCheesePullStrands(ctx);
    }
    if (this.isHoldingSlurp && !this.victoryReveal) {
      this._drawVermicelliSlurp(ctx);
    }
    if (this.isHoldingCola) {
      this._drawColaPourEffect(ctx);
    }

    // 7. Rising Steam + Crunchy Particles
    this._drawSteam(ctx);
    this._drawParticles(ctx);

    // 8. Heat/Spice Edge Haze & Icy FEVER Aura
    this._drawAtmosphereOverlays(ctx);

    // 9. First-Person Bottom-15% POV Hand (Taotie Paw or Unlocked Chef White Glove)
    this._drawPovHand(ctx);

    // 10. Diner Banter Bubbles + Comic SFX Popups
    this._drawBanters(ctx);
    this._drawSfxPopups(ctx);

    // 11. Optional Douyin 9:16 Native UI Safe-Zone Guide (for creator preview)
    if (this.showSafeZones) {
      this._drawDouyinSafeZones(ctx);
    }

    ctx.restore();
  }

  _drawBackdrop(ctx) {
    const bg = this.images.bg_table;
    if (bg) {
      ctx.drawImage(bg, 0, 0, LOGICAL_W, LOGICAL_H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      grad.addColorStop(0, "#3b2216");
      grad.addColorStop(0.5, "#593522");
      grad.addColorStop(1, "#2a170e");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // Warm diner spotlight centered on the hero table area
    const spot = ctx.createRadialGradient(HERO_X, HERO_Y - 20, 40, HERO_X, HERO_Y, 340);
    spot.addColorStop(0, "rgba(255, 224, 160, 0.16)");
    spot.addColorStop(0.65, "rgba(255, 160, 80, 0.04)");
    spot.addColorStop(1, "rgba(18, 9, 5, 0.42)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  _drawWaitingDishes(ctx) {
    // Show upcoming dishes sitting in cozy depth-of-field around the upper table corners
    const slots = [
      { x: 92, y: 256, scale: 0.34 },
      { x: 246, y: 238, scale: 0.33 },
      { x: 76, y: 342, scale: 0.31 },
      { x: 404, y: 332, scale: 0.31 },
    ];
    let slotCursor = 0;
    for (let i = this.currentDishIndex + 1; i < DISHES.length; i++) {
      const dish = DISHES[i];
      const img = this.images[dish.id];
      const slot = slots[slotCursor % slots.length];
      slotCursor++;
      if (!img) continue;

      ctx.save();
      ctx.translate(slot.x, slot.y);
      ctx.globalAlpha = 0.84;

      // Shadow + miniature ceramic plate
      ctx.fillStyle = "rgba(15, 7, 3, 0.42)";
      ctx.beginPath();
      ctx.ellipse(0, 8, 52, 38, 0, 0, Math.PI * 2);
      ctx.fill();

      this._drawCeramicPlate(ctx, 0, 0, 49, 37, dish.plateColor, dish.plateRim);

      const maxDim = 80;
      const sc = Math.min(maxDim / img.width, maxDim / img.height);
      ctx.drawImage(img, (-img.width * sc) / 2, (-img.height * sc) / 2 - 4, img.width * sc, img.height * sc);

      // Soft warm steam wisp above waiting dish
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = "#fff3dc";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      const wave = Math.sin(this.time * 2.5 + i) * 5;
      ctx.beginPath();
      ctx.moveTo(-10, -24);
      ctx.quadraticCurveTo(-10 + wave, -42, -6 - wave, -58);
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawCleanPlateTower(ctx) {
    if (this.clearedCount === 0 && this.skewerTowerCount === 0) return;

    ctx.save();
    ctx.translate(TOWER_X, TOWER_Y);

    // Shadow on wood
    ctx.fillStyle = "rgba(15, 7, 3, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 14, 52, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stacked gleaming empty ceramic plates!
    for (let i = 0; i < this.clearedCount; i++) {
      const dish = DISHES[i];
      const py = -i * 11;
      ctx.fillStyle = dish?.plateRim || "#c94c38";
      ctx.beginPath();
      ctx.ellipse(0, py + 4, 46, 17, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = dish?.plateColor || "#f5efe6";
      ctx.beginPath();
      ctx.ellipse(0, py, 46, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      // Spotless specular glint on top plate
      if (i === this.clearedCount - 1) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(-14, py - 2, 16, Math.PI * 1.1, Math.PI * 1.65);
        ctx.stroke();
      }
    }

    // Bamboo skewer cup on right of plate stack
    if (this.skewerTowerCount > 0) {
      ctx.save();
      ctx.translate(46, -4);
      // Bamboo skewers sticking proudly out
      for (let s = 0; s < this.skewerTowerCount; s++) {
        const ang = -0.35 + (s % 5) * 0.17;
        ctx.save();
        ctx.rotate(ang);
        ctx.strokeStyle = "#e8c488";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(0, -48 - (s % 2) * 8);
        ctx.stroke();
        ctx.restore();
      }
      // Wooden skewer cup body
      ctx.fillStyle = "#8a532d";
      ctx.strokeStyle = "#472713";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -8, 28, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Tiny clean badge under tower
    ctx.fillStyle = "rgba(255, 224, 102, 0.95)";
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`✨光盘 ×${this.clearedCount}`, 0, 32);

    ctx.restore();
  }

  _drawHeroDish(ctx) {
    const dish = DISHES[this.currentDishIndex];
    if (!dish) return;

    const slideEase = easeOutBack(this.dishSlideT);
    const offsetX = (1 - slideEase) * -280;
    const offsetY = (1 - slideEase) * -120;
    const hoverBob = Math.sin(this.time * 3.1) * 3.5;

    ctx.save();
    ctx.translate(HERO_X + offsetX, HERO_Y + offsetY + hoverBob);

    // Reward-only pulsing rhythm halo (Dish 2+)
    if (this.rhythmActive && !this.isHoldingSlurp && !this.isHoldingStretch) {
      const sweet = this.isInRhythmSweetSpot();
      const ringRadius = HERO_PLATE_R + 12 + this.rhythmPhase * 28;
      ctx.save();
      ctx.strokeStyle = this.feverTimeLeft > 0
        ? "rgba(128, 237, 255, 0.85)"
        : sweet
        ? "rgba(255, 224, 102, 0.95)"
        : "rgba(255, 200, 130, 0.34)";
      ctx.lineWidth = sweet || this.feverTimeLeft > 0 ? 6 : 3;
      ctx.beginPath();
      ctx.ellipse(0, 6, ringRadius, ringRadius * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Warm shadow under plate
    ctx.fillStyle = "rgba(12, 5, 2, 0.5)";
    ctx.beginPath();
    ctx.ellipse(4, 24, HERO_PLATE_R * 0.96, HERO_PLATE_R * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ceramic serving plate (skip plate for tin-foil squid since it sits in its own foil boat!)
    if (dish.id !== "squid") {
      this._drawCeramicPlate(ctx, 0, 8, HERO_PLATE_R, HERO_PLATE_R * 0.77, dish.plateColor, dish.plateRim);
    }

    // Mouth-Cam 2.5D spring scale on the hero dish itself
    const scale = this.dishScaleSpring * (this.isHoldingStretch ? 1.05 + this.stretchProgress * 0.06 : 1);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.drawImage(this.dishCanvas, -DISH_DRAW_SIZE / 2, -DISH_DRAW_SIZE / 2 - 4, DISH_DRAW_SIZE, DISH_DRAW_SIZE);
    ctx.restore();

    // First-screen zero-menu pulsing prompt before Bite #1
    if (!this.hasFirstBite) {
      const pulse = 1 + Math.sin(this.time * 5.2) * 0.06;
      ctx.save();
      ctx.translate(0, -142);
      ctx.scale(pulse, pulse);
      this._drawPillBubble(ctx, "👆 点一下，咔哧开炫！", "#ff5938", "#fff9ed", 20);
      ctx.restore();
    } else if (dish.mode === "stretch" && !this.isHoldingStretch && this.biteIndex === 0) {
      const pulse = 1 + Math.sin(this.time * 4.8) * 0.05;
      ctx.save();
      ctx.translate(0, -142);
      ctx.scale(pulse, pulse);
      this._drawPillBubble(ctx, "👇 长按拉起黄金芝士丝！", "#e09f1f", "#fffdf5", 17);
      ctx.restore();
    } else if (dish.mode === "slurp" && !this.isHoldingSlurp && this.slurpProgress < 15) {
      const pulse = 1 + Math.sin(this.time * 4.8) * 0.05;
      ctx.save();
      ctx.translate(0, -142);
      ctx.scale(pulse, pulse);
      this._drawPillBubble(ctx, "👇 长按屏幕 · 疯狂吸溜粉丝！", "#d96528", "#fffdf5", 17);
      ctx.restore();
    }

    // Slurp progress ring around Dish 4
    if (dish.mode === "slurp") {
      const pct = clamp(this.slurpProgress / 100, 0, 1);
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, 146, -Math.PI / 2, Math.PI * 1.5);
      ctx.stroke();

      ctx.strokeStyle = "#ffd166";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, 146, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawCeramicPlate(ctx, cx, cy, rx, ry, fill, rim) {
    ctx.save();
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.96, ry * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rim;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.78, ry * 0.76, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle porcelain gloss
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.87, ry * 0.86, 0, Math.PI * 1.12, Math.PI * 1.48);
    ctx.stroke();
    ctx.restore();
  }

  _drawCheesePullStrands(ctx) {
    const p = clamp(this.stretchProgress, 0, 1);
    const liftY = HERO_Y - 35 - p * 170;
    const isGold = p >= 0.58 && p <= 0.92;

    ctx.save();
    // 3 thick glistening golden Bezier cheese strands
    const offsets = [-34, 0, 32];
    offsets.forEach((ox, idx) => {
      const startX = HERO_X + ox * 0.8;
      const startY = HERO_Y + 6;
      const endX = HERO_X + ox * (0.28 + 0.1 * Math.sin(this.time * 12 + idx));
      const endY = liftY;
      const ctrlX = (startX + endX) / 2 + Math.sin(this.time * 8 + idx * 2) * 14;
      const ctrlY = (startY + endY) / 2 + 12;

      // Outer golden cheddar strand
      ctx.strokeStyle = isGold ? "#ffe066" : "#f6b93b";
      ctx.lineWidth = Math.max(5, (15 - p * 6) * (idx === 1 ? 1.25 : 0.85));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
      ctx.stroke();

      // Glossy specular highlight ribbon
      ctx.strokeStyle = "#fff8d6";
      ctx.lineWidth = Math.max(2, (5 - p * 2));
      ctx.beginPath();
      ctx.moveTo(startX - 2, startY);
      ctx.quadraticCurveTo(ctrlX - 3, ctrlY, endX - 2, endY);
      ctx.stroke();
    });

    // Tension bar right above pulled cheese
    const barW = 190;
    const barH = 18;
    const bx = HERO_X - barW / 2;
    const by = liftY - 46;

    ctx.fillStyle = "rgba(28, 16, 10, 0.82)";
    ctx.beginPath();
    ctx.roundRect(bx - 4, by - 4, barW + 8, barH + 8, 12);
    ctx.fill();

    // Gold sweet zone marker (58% - 92%)
    ctx.fillStyle = "rgba(255, 214, 64, 0.35)";
    ctx.fillRect(bx + barW * 0.58, by, barW * 0.34, barH);
    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + barW * 0.58, by, barW * 0.34, barH);

    // Live fill
    ctx.fillStyle = isGold ? "#ffe066" : "#ff9f1c";
    ctx.beginPath();
    ctx.roundRect(bx, by, barW * p, barH, 8);
    ctx.fill();

    ctx.fillStyle = isGold ? "#ffe066" : "#fff5e4";
    ctx.font = "800 16px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(isGold ? "✨ 松手爆拉!!" : "🧀 拉丝蓄力中...", HERO_X, by - 10);
    ctx.restore();
  }

  _drawVermicelliSlurp(ctx) {
    ctx.save();
    // 6 glossy animated vermicelli noodles slurping upward toward mouth-cam!
    for (let i = 0; i < 6; i++) {
      const baseX = HERO_X + (i - 2.5) * 26;
      const baseY = HERO_Y + 20 + Math.sin(this.time * 18 + i) * 10;
      const mouthX = HERO_X + (i - 2.5) * 10;
      const mouthY = HERO_Y + 190; // Slurped right into viewer POV bottom mouth edge
      const wave1 = Math.sin(this.time * 24 + i * 1.4) * 22;
      const wave2 = Math.cos(this.time * 21 + i * 1.9) * 18;

      ctx.strokeStyle = "rgba(255, 224, 150, 0.85)";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.bezierCurveTo(baseX + wave1, baseY + 60, mouthX + wave2, baseY + 120, mouthX, mouthY);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 252, 235, 0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(baseX - 1, baseY);
      ctx.bezierCurveTo(baseX + wave1 - 1, baseY + 60, mouthX + wave2 - 1, baseY + 120, mouthX - 1, mouthY);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawColaPourEffect(ctx) {
    const p = clamp(this.colaDrinkProgress, 0, 1);
    const cola = this.images.prop_cola;
    ctx.save();
    // Lift frothy cola mug up into POV foreground with fizz bubbles
    const cx = lerp(388, HERO_X + 20, easeOutCubic(p));
    const cy = lerp(700, HERO_Y + 15, easeOutCubic(p));
    const tilt = -0.32 * p;
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    const sc = 0.65 + p * 0.35;
    ctx.scale(sc, sc);
    if (cola) {
      ctx.drawImage(cola, -cola.width / 2, -cola.height / 2);
    }
    ctx.restore();

    // Circular drink progress ring around center
    ctx.save();
    ctx.strokeStyle = "rgba(144, 241, 239, 0.95)";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(HERO_X + 10, HERO_Y + 15, 92, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();

    this._drawPillBubble(ctx, "🧊 吨！吨！吨！", "#00b4d8", "#ffffff", 22, HERO_X + 10, HERO_Y - 102);
    ctx.restore();
  }

  _drawSpotlessVictoryTable(ctx) {
    ctx.save();
    // Gleaming reflection sparkles on the empty clean wooden table!
    const pulse = 0.75 + Math.sin(this.time * 4) * 0.25;
    ctx.translate(HERO_X, HERO_Y);

    ctx.fillStyle = `rgba(255, 240, 180, ${0.14 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 165, 115, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Draw 4 gleaming star sparkles
    [
      [-70, -35, 18],
      [68, -22, 14],
      [-20, 48, 12],
      [42, 42, 16],
    ].forEach(([sx, sy, sr], idx) => {
      const s = sr * (0.7 + 0.35 * Math.sin(this.time * 5 + idx * 1.5));
      this._drawFourPointStar(ctx, sx, sy, s, "#fff6cc");
    });

    this._drawPillBubble(ctx, "✨ 全桌光盘 · 桌面反光太治愈了！", "#f59e0b", "#fffef8", 20, 0, -10);
    ctx.restore();
  }

  _drawPackedBentoReveal(ctx) {
    const t = easeOutBack(this.packAnimT);
    ctx.save();
    ctx.translate(HERO_X, HERO_Y);
    ctx.scale(t, t);

    // Cute warm kraft-paper takeaway bento box with ribbon ("粒米不浪费")
    ctx.fillStyle = "rgba(15, 7, 3, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 56, 122, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2b07a";
    ctx.strokeStyle = "#6c3f1d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-105, -52, 210, 108, 18);
    ctx.fill();
    ctx.stroke();

    // Kraft lid
    ctx.fillStyle = "#f0c896";
    ctx.beginPath();
    ctx.roundRect(-114, -68, 228, 42, 14);
    ctx.fill();
    ctx.stroke();

    // Red cozy ribbon + sticker
    ctx.fillStyle = "#d94130";
    ctx.fillRect(-18, -68, 36, 124);
    ctx.fillStyle = "#fff8eb";
    ctx.beginPath();
    ctx.roundRect(-64, -10, 128, 36, 10);
    ctx.fill();
    ctx.fillStyle = "#9c281c";
    ctx.font = "800 16px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("📦 粒米不浪费", 0, 14);

    ctx.restore();
  }

  _drawFlyingProps(ctx) {
    for (const fp of this.flyingProps) {
      ctx.save();
      ctx.translate(fp.x, fp.y);
      if (fp.type === "plate") {
        const sc = lerp(0.95, 0.34, easeOutCubic(fp.t));
        ctx.scale(sc, sc);
        this._drawCeramicPlate(ctx, 0, 0, 130, 92, fp.plateColor, fp.plateRim);
      } else if (fp.type === "skewer") {
        ctx.rotate(fp.rot);
        ctx.strokeStyle = "#f0cb8b";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.lineTo(42, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawSteam(ctx) {
    if (this.victoryReveal || this.packedUpReveal) return;
    ctx.save();
    for (const w of this.steamWisps) {
      const a = Math.sin(w.life * Math.PI) * 0.16;
      if (a <= 0.005) continue;
      const grad = ctx.createRadialGradient(w.x, w.y, 2, w.x, w.y, w.r);
      grad.addColorStop(0, `rgba(255, 246, 232, ${a})`);
      grad.addColorStop(1, "rgba(255, 246, 232, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawParticles(ctx) {
    ctx.save();
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;

      if (p.shape === "diamond") {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.72, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === "bubble") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === "drop") {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.roundRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.78, 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawAtmosphereOverlays(ctx) {
    // 1. Warm spicy/greasy vignette when heat > 55%
    if (this.heat > 55 && this.feverTimeLeft <= 0) {
      const intensity = clamp((this.heat - 55) / 45, 0, 1);
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 7);
      const vg = ctx.createRadialGradient(LOGICAL_W / 2, LOGICAL_H / 2, 160, LOGICAL_W / 2, LOGICAL_H / 2, 540);
      vg.addColorStop(0, "rgba(255, 80, 30, 0)");
      vg.addColorStop(1, `rgba(235, 58, 20, ${0.42 * intensity * pulse})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // 2. Cute spicy fire puff flash (no gross vomiting!)
    if (this.spicyPuffTime > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.spicyPuffTime * 1.4, 0, 0.75);
      const fg = ctx.createRadialGradient(HERO_X, LOGICAL_H - 120, 20, HERO_X, LOGICAL_H - 120, 220);
      fg.addColorStop(0, "rgba(255, 220, 90, 0.9)");
      fg.addColorStop(0.5, "rgba(255, 90, 20, 0.5)");
      fg.addColorStop(1, "rgba(255, 50, 10, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.restore();
    }

    // 3. Icy Sparkling FEVER frame & wave wash!
    if (this.feverTimeLeft > 0 || this.feverFlash > 0) {
      const a = Math.max(this.feverFlash * 0.75, this.feverTimeLeft > 0 ? 0.42 : 0);
      const ig = ctx.createRadialGradient(LOGICAL_W / 2, LOGICAL_H / 2, 175, LOGICAL_W / 2, LOGICAL_H / 2, 540);
      ig.addColorStop(0, "rgba(120, 240, 255, 0)");
      ig.addColorStop(1, `rgba(56, 217, 245, ${a})`);
      ctx.fillStyle = ig;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      if (this.feverTimeLeft > 0) {
        ctx.save();
        ctx.strokeStyle = `rgba(170, 248, 255, ${0.55 + 0.35 * Math.sin(this.time * 11)})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, LOGICAL_W - 10, LOGICAL_H - 10);
        ctx.restore();
      }
    }
  }

  _drawPovHand(ctx) {
    // Kept strictly at bottom ~15% edge (FPS grip anchor) so 85% belongs to appetizing food!
    const bobX = Math.sin(this.time * 2.2) * 5;
    const bobY = Math.cos(this.time * 2.2) * 4;
    const lungeY = -this.pawLunge * 72;
    const lungeX = -this.pawLunge * 26;
    const baseX = lerp(310, this.pawX, 0.35) + bobX + lungeX;
    const baseY = LOGICAL_H - 58 + bobY + lungeY;

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(-0.08 - this.pawLunge * 0.14);

    if (this.pawSkin === "taotie" && this.images.paw_taotie) {
      const img = this.images.paw_taotie;
      const h = 215;
      const w = (img.width / img.height) * h;
      ctx.drawImage(img, -w * 0.52, -h * 0.62, w, h);
    } else {
      // Unlocked Round 2 Skin: Stylized Anime Chef White Glove gripping golden wooden chopsticks!
      this._drawChefWhiteGlove(ctx);
    }
    ctx.restore();
  }

  _drawChefWhiteGlove(ctx) {
    ctx.save();
    // Wooden chopsticks angled up-left
    ctx.strokeStyle = "#b8742a";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(45, -18);
    ctx.lineTo(-108, -110);
    ctx.moveTo(52, -4);
    ctx.lineTo(-102, -88);
    ctx.stroke();

    // Gold tips
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-76, -91);
    ctx.lineTo(-108, -110);
    ctx.moveTo(-70, -72);
    ctx.lineTo(-102, -88);
    ctx.stroke();

    // Crisp anime chef sleeve (navy & gold trim)
    ctx.fillStyle = "#1f2b3e";
    ctx.strokeStyle = "#101622";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-42, 22, 92, 95, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f4c95d";
    ctx.fillRect(-40, 26, 88, 9);

    // Crisp white chef glove hand
    ctx.fillStyle = "#fffdf8";
    ctx.strokeStyle = "#4b3832";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(2, -14, 48, 44, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Curled fingers gripping chopsticks
    [-22, -4, 15].forEach((fx, i) => {
      ctx.beginPath();
      ctx.ellipse(fx, -44 + i * 5, 13, 19, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  }

  _drawBanters(ctx) {
    ctx.save();
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    for (const b of this.banters) {
      const tw = ctx.measureText(b.text).width;
      const bw = tw + 26;
      const bh = 30;

      ctx.fillStyle = b.highlight ? "rgba(217, 65, 48, 0.88)" : "rgba(28, 17, 11, 0.72)";
      ctx.strokeStyle = b.highlight ? "#ffe066" : "rgba(255, 228, 180, 0.35)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y - bh / 2, bw, bh, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = b.highlight ? "#fff8dc" : "#fff3df";
      ctx.textAlign = "left";
      ctx.fillText(b.text, b.x + 13, b.y + 1);
    }
    ctx.restore();
  }

  _drawSfxPopups(ctx) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const s of this.sfxPopups) {
      const scale = s.t < 0.22 ? easeOutBack(s.t / 0.22) : 1 + (s.t - 0.22) * 0.12;
      const alpha = s.t > 0.65 ? clamp(1 - (s.t - 0.65) / 0.35, 0, 1) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.scale(scale, scale);

      ctx.font = `900 ${s.size}px system-ui, -apple-system, sans-serif`;
      ctx.lineWidth = 7;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#3a1909";
      ctx.strokeText(s.text, 0, 0);
      ctx.fillStyle = s.color;
      ctx.fillText(s.text, 0, 0);

      if (s.sub) {
        ctx.font = "800 16px system-ui, -apple-system, sans-serif";
        ctx.lineWidth = 5;
        ctx.strokeText(s.sub, 0, 26);
        ctx.fillStyle = "#ffe066";
        ctx.fillText(s.sub, 0, 26);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawPillBubble(ctx, text, bgColor, fgColor, fontSize = 18, x = 0, y = 0) {
    ctx.save();
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const w = ctx.measureText(text).width + 32;
    const h = fontSize + 20;
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = "#fff4d6";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = fgColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  }

  _drawFourPointStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.28;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawDouyinSafeZones(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 65, 108, 0.24)";
    ctx.strokeStyle = "rgba(255, 110, 140, 0.85)";
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;

    // Top 11% status/tabs
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H * 0.11);
    // Right 15% native like/comment/share column
    ctx.fillRect(LOGICAL_W * 0.85, LOGICAL_H * 0.35, LOGICAL_W * 0.15, LOGICAL_H * 0.47);
    // Bottom 18% native author/caption bar
    ctx.fillRect(0, LOGICAL_H * 0.82, LOGICAL_W, LOGICAL_H * 0.18);

    ctx.strokeRect(2, LOGICAL_H * 0.11, LOGICAL_W * 0.85 - 4, LOGICAL_H * 0.71);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("抖音原生顶部避让区 (11%)", LOGICAL_W / 2, 54);
    ctx.fillText("抖音原生底部文案避让区 (18%)", LOGICAL_W / 2, LOGICAL_H - 70);
    ctx.save();
    ctx.translate(LOGICAL_W - 36, LOGICAL_H * 0.58);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("右侧互动按钮避让 (15%)", 0, 0);
    ctx.restore();
    ctx.restore();
  }

  getLogicalPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }
}
