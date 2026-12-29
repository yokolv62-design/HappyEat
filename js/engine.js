// 60fps First-Person POV Mukbang Canvas 2D Engine
// Features: Depth-of-field 5-dish night-market table, offscreen destination-out crescent bites
// with procedural crispy crust / molten cheese rims, sauce glaze clipping, Bezier cheese pull,
// continuous vermicelli slurp, flying bamboo skewers & clean-plate tower, icy FEVER wave,
// comic SFX popups, diner banter bubbles, and bottom-15% POV Taotie Paw / Chef White Glove.

import { DISHES, ORDERABLE_DISHES, SAUCES, GAME_CONFIG } from "../data/gameData.js";

const LOGICAL_W = 540;
const LOGICAL_H = 960;

// Hero center positioned cleanly inside Douyin safe zone with room on the right for the curved golden arc + visible moving paw
const HERO_X = 186;
const HERO_Y = 452;
const HERO_PLATE_R = 142;
const DISH_DRAW_SIZE = 280;
const GOLD_ARC_R = 166; // 24px clear gap outside plate rim, cleanly off the food!

// Clean-plate & skewer tower spot (upper-right, safely left of Douyin right-15% bar)
const TOWER_X = 418;
const TOWER_Y = 248;

// Inner bowl/pot ellipses in 480x480 dishCanvas coordinates (preserves intact outer rims!)
const SQUID_FOIL_INNER = { cx: 240, cy: 246, rx: 152, ry: 88, rot: -0.60 };
const LUOSIFEN_BOWL_INNER = { cx: 240, cy: 223, rx: 160, ry: 108, rot: 0 };
const HOTPOT_INNER = { cx: 240, cy: 228, rx: 150, ry: 102, rot: 0 };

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
    this.pawLungeBig = 0; // >0 boosts lunge amplitude for Perfect big bites
    this.pawX = HERO_X + 60;
    this.pawSkin = "taotie"; // "taotie" | "glove"

    // Gameplay visual mirrors
    this.dishes = [...DISHES];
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
    this.hasPerfectBite = false;

    // Hold states
    this.isHoldingStretch = false;
    this.stretchProgress = 0; // 0..1
    this.isHoldingSlurp = false;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0; // 0..1

    // Right-side hand + curved plate-side golden arc gauge state
    this.goldOscPhase = 0;
    this.goldActive = true;
    this.movingAngle = 0;
    this.prevMovingAngle = 0;
    this.targetAngle = 0;
    this.coincidenceFlash = 0;
    this.coincidenceFlashAngle = 0;
    this.rhythmActive = true;

    // Effects pools
    this.particles = [];
    this.steamWisps = [];
    this.sfxPopups = [];
    this.banters = [];
    this.flyingProps = [];
    this.sauceSplashes = [];
    this.saucePours = [];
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
      ...[...DISHES, ...ORDERABLE_DISHES].map((d) => [d.id, d.asset]),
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
    this.hasPerfectBite = false;
    this.pawLungeBig = 0;
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0;
    this.goldOscPhase = 0;
    this.goldActive = true;
    this.movingAngle = 0;
    this.prevMovingAngle = 0;
    this.targetAngle = 0;
    this.coincidenceFlash = 0;
    this.coincidenceFlashAngle = 0;
    this.rhythmActive = true;
    this.particles = [];
    this.sfxPopups = [];
    this.banters = [];
    this.flyingProps = [];
    this.sauceSplashes = [];
    this.saucePours = [];
    this.appliedSauces.clear();
    this.prepareDish(0, false);
  }

  setDishes(dishes) {
    this.dishes = Array.isArray(dishes) && dishes.length > 0 ? [...dishes] : [...DISHES];
  }

  setPawSkin(skin) {
    this.pawSkin = skin === "glove" ? "glove" : "taotie";
  }

  prepareDish(dishIdx, animateSlide = true) {
    this.currentDishIndex = dishIdx;
    this.biteIndex = 0;
    this.slurpProgress = 0;
    this.appliedSauces.clear();
    this.saucePours = [];
    this.dishSlideT = animateSlide ? 0 : 1;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;

    const dish = this.dishes[dishIdx];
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

  isInGoldSweetSpot() {
    if (!this.goldActive) return false;
    if (this.feverTimeLeft > 0) return true;
    return Math.abs(this.movingAngle - this.targetAngle) <= GAME_CONFIG.goldSweetHalfAngle;
  }

  isInRhythmSweetSpot() {
    return this.isInGoldSweetSpot();
  }

  triggerCoincidenceFlash() {
    this.hasPerfectBite = true;
    this.coincidenceFlash = 1.0;
    this.coincidenceFlashAngle = this.targetAngle;
    this.pawLungeBig = 1.0;
  }

  repositionTargetLine(dishIdx) {
    if (dishIdx === 0) {
      this.targetAngle = 0;
      return;
    }
    const minA = -0.48;
    const maxA = 0.48;
    let nextA = this.targetAngle;
    for (let i = 0; i < 8; i++) {
      const candidate = minA + Math.random() * (maxA - minA);
      if (Math.abs(candidate - this.targetAngle) >= 0.24) {
        nextA = candidate;
        break;
      }
    }
    this.targetAngle = nextA;
  }

  // Trigger a visceral bite on the current dish offscreen mask + juice effects
  performBiteEffect({
    mode,
    prevBiteStep,
    biteStep,
    totalBites,
    biteScale,
    isPerfect = false,
    isFever = false,
    sfxWord = "咔哧!!",
    scoreGain = 200,
    launchSkewer = false,
    isFinalBerry = false,
    tapX = HERO_X,
    tapY = HERO_Y,
  }) {
    const dish = this.dishes[this.currentDishIndex];
    if (!dish) return;

    const prevStep = typeof prevBiteStep === "number" ? prevBiteStep : Math.max(0, biteStep - 1);
    const scaleMult = typeof biteScale === "number" ? biteScale : isFever ? 1.55 : isPerfect ? 1.48 : 0.92;

    this.hasFirstBite = true;
    this.biteIndex = biteStep;
    this.pawLunge = 1.0;
    if (isPerfect || isFever) {
      this.pawLungeBig = 1.0;
    }
    this.pawX = clamp(tapX + 45, 160, 390);

    // 2.5D Mouth-Cam lunge + micro-shake
    this.dishScaleSpring = isFever || isPerfect ? 1.2 : 1.1;
    this.dishScaleVel = 0;
    this.shakeTime = isFinalBerry ? 0.28 : isPerfect || isFever ? 0.19 : 0.09;
    this.shakeMag = isFinalBerry ? 11 : isPerfect || isFever ? 8.5 : 4;

    if (isFinalBerry) {
      this.slowMoTime = 0.35;
    }

    // Carve destructive organic bite on offscreen dish canvas
    const biteCoord = this._carveDishMask(dish, mode, prevStep, biteStep, totalBites, scaleMult, isFever);

    // Convert offscreen coord (0..480) to logical stage coord
    const worldX = HERO_X + ((biteCoord.x - 240) / 480) * DISH_DRAW_SIZE;
    const worldY = HERO_Y + ((biteCoord.y - 240) / 480) * DISH_DRAW_SIZE;

    // Spawn crunchy crumbs, oil sparkles, molten droplets
    const count = isFever ? 24 : isPerfect ? 22 : 11;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * (isFever || isPerfect ? 340 : 220);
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

    // Comic SFX Popup ("咔哧!!" / "超大口!!")
    this.addSfxPopup(
      sfxWord,
      worldX + (Math.random() - 0.5) * 38,
      worldY - 26,
      isFever ? "#72efdd" : isPerfect ? "#ffe066" : "#fff4d6",
      isFever || isPerfect ? 36 : 26,
      `+${scoreGain}`
    );

    if (launchSkewer) {
      this._launchFlyingSkewer(worldX, worldY);
    }
  }

  // Asymmetric jagged organic bite contour (no circles, no uniform petals!)
  _traceOrganicBite(ctx, cx, cy, rx, ry, angle = 0, seed = 1, jaggedness = 1.0) {
    const s1 = seed * 1.73 + 0.4;
    const s2 = seed * 3.19 + 1.1;
    const s3 = seed * 5.41 + 2.3;
    const s4 = seed * 7.87 + 0.7;
    const steps = 48;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      // Multi-harmonic torn-edge roughness
      const harmonic =
        0.10 * Math.sin(2 * a + s1) +
        0.09 * Math.cos(5 * a + s2) +
        0.065 * Math.sin(8 * a + s3) +
        0.045 * Math.cos(13 * a + s4);
      // Slight crescent indentation on trailing edge & subtle tooth arch on leading edge
      const toothBias = Math.cos(a) > 0.15 ? 0.055 * Math.sin(6 * a + seed) : -0.09 * Math.pow(Math.max(0, -Math.cos(a)), 1.5);
      const radialMod = clamp(1 + harmonic * jaggedness + toothBias * jaggedness, 0.62, 1.34);

      const lx = Math.cos(a) * rx * radialMod;
      const ly = Math.sin(a) * ry * radialMod;
      const px = cx + lx * cosA - ly * sinA;
      const py = cy + lx * sinA + ly * cosA;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  _drawExposedBambooSegment(ctx, x0, y0, x1, y1, width = 7) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.lineCap = "round";
    // Dark outline
    ctx.strokeStyle = "#6b4423";
    ctx.lineWidth = width + 3;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    // Warm bamboo body
    ctx.strokeStyle = "#e7c283";
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    // Glossy highlight strip
    ctx.strokeStyle = "rgba(255, 244, 214, 0.65)";
    ctx.lineWidth = Math.max(1.5, width * 0.28);
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 1);
    ctx.lineTo(x1, y1 - 1);
    ctx.stroke();
    ctx.restore();
  }

  _carveDishMask(dish, mode, prevStep, step, total, biteScale = 1.0, isFever = false) {
    const dctx = this.dishCtx;
    const progress = clamp(step / Math.max(1, total), 0, 1);
    const startIdx = Math.max(1, Math.floor(prevStep) + 1);
    const endIdx = Math.max(startIdx, Math.floor(step));

    if (mode === "crystal") {
      // Tanghulu: preserve the bamboo stick while shattering berries from top downward
      const stickTop = { x: 278, y: 42 };
      const berryPoints = [
        { x: 265, y: 102 },
        { x: 252, y: 159 },
        { x: 239, y: 216 },
        { x: 226, y: 273 },
        { x: 213, y: 333 },
      ];
      let lastPt = berryPoints[0];

      for (let s = startIdx; s <= Math.min(endIdx, berryPoints.length); s++) {
        const bp = berryPoints[s - 1];
        lastPt = bp;
        const jx = (Math.random() - 0.5) * 6;
        const jy = (Math.random() - 0.5) * 6;
        dctx.save();
        dctx.globalCompositeOperation = "destination-out";
        this._traceOrganicBite(
          dctx,
          bp.x + jx,
          bp.y + jy,
          50 * (isFever ? 1.12 : 1.0),
          44 * (isFever ? 1.12 : 1.0),
          (Math.random() - 0.5) * 0.5,
          s * 13.7 + this.time,
          1.25
        );
        dctx.fill();
        dctx.restore();
      }

      if (step < total) {
        // Redraw bare bamboo stick segment from top tip down to just above next remaining berry
        const nextBerry = berryPoints[Math.min(berryPoints.length - 1, Math.floor(step))];
        const segEndX = lerp(stickTop.x, nextBerry.x, 0.88);
        const segEndY = lerp(stickTop.y, nextBerry.y, 0.88);
        this._drawExposedBambooSegment(dctx, stickTop.x, stickTop.y, segEndX, segEndY, 6.5);

        // Tiny bright sugar-crystal glint specks clinging to the bare stick
        dctx.save();
        dctx.globalCompositeOperation = "source-over";
        for (let g = 0; g < 3; g++) {
          const gt = 0.28 + g * 0.24;
          const gx = lerp(stickTop.x, segEndX, gt) + (Math.random() - 0.5) * 7;
          const gy = lerp(stickTop.y, segEndY, gt) + (Math.random() - 0.5) * 5;
          dctx.fillStyle = g % 2 === 0 ? "rgba(255,255,255,0.9)" : "rgba(255,214,102,0.85)";
          dctx.beginPath();
          dctx.moveTo(gx, gy - 4);
          dctx.lineTo(gx + 3, gy);
          dctx.lineTo(gx, gy + 4);
          dctx.lineTo(gx - 3, gy);
          dctx.closePath();
          dctx.fill();
        }
        dctx.restore();
      } else {
        // All berries eaten — clear canvas so the bare stick launches cleanly into the cup
        dctx.clearRect(0, 0, 480, 480);
      }
      return lastPt;
    }

    if (mode === "skewer") {
      // 3 diagonal skewers tilted ~ -0.34 rad; strip meat tip -> middle -> handle while exposing bamboo
      const skewers = [
        { p0: { x: 48, y: 224 }, p1: { x: 362, y: 119 } },
        { p0: { x: 88, y: 286 }, p1: { x: 404, y: 178 } },
        { p0: { x: 128, y: 350 }, p1: { x: 444, y: 240 } },
      ];
      const tPositions = [0.22, 0.44, 0.66];
      let lastPt = { x: 240, y: 240 };

      for (let s = startIdx; s <= Math.min(endIdx, 9); s++) {
        const skewerIdx = Math.min(2, Math.floor((s - 1) / 3));
        const chunkIdx = (s - 1) % 3;
        const sk = skewers[skewerIdx];
        const ang = Math.atan2(sk.p1.y - sk.p0.y, sk.p1.x - sk.p0.x);
        const t = tPositions[chunkIdx];
        const bx = lerp(sk.p0.x, sk.p1.x, t) + (Math.random() - 0.5) * 6;
        const by = lerp(sk.p0.y, sk.p1.y, t) + (Math.random() - 0.5) * 6;
        lastPt = { x: bx, y: by };

        const rx = 52 * clamp(biteScale, 0.88, 1.35);
        const ry = 40 * clamp(biteScale, 0.88, 1.25);

        // Subtle seared cross-section rim before carving
        dctx.save();
        dctx.globalCompositeOperation = "source-atop";
        this._traceOrganicBite(dctx, bx, by, rx + 5, ry + 4, ang, s * 9.3, 1.05);
        dctx.fillStyle = "#5c1f0e";
        dctx.fill();
        dctx.restore();

        // Erase jagged torn meat chunk along skewer axis
        dctx.save();
        dctx.globalCompositeOperation = "destination-out";
        this._traceOrganicBite(dctx, bx, by, rx, ry, ang, s * 9.3, 1.1);
        dctx.fill();
        dctx.restore();

        const skewerDone = step >= (skewerIdx + 1) * 3;
        if (chunkIdx < 2 && !skewerDone) {
          // Expose bamboo stick from tip up to the freshly stripped meat edge!
          const exposedEndT = tPositions[chunkIdx + 1] - 0.11;
          this._drawExposedBambooSegment(
            dctx,
            sk.p0.x,
            sk.p0.y,
            lerp(sk.p0.x, sk.p1.x, exposedEndT),
            lerp(sk.p0.y, sk.p1.y, exposedEndT),
            7
          );
        } else if (skewerDone) {
          // Entire skewer finished — erase remaining meat & stick since it flies to the skewer cup!
          const ext0x = lerp(sk.p0.x, sk.p1.x, -0.08);
          const ext0y = lerp(sk.p0.y, sk.p1.y, -0.08);
          const ext1x = lerp(sk.p0.x, sk.p1.x, 1.14);
          const ext1y = lerp(sk.p0.y, sk.p1.y, 1.14);
          dctx.save();
          dctx.globalCompositeOperation = "destination-out";
          dctx.lineCap = "round";
          dctx.lineWidth = 82;
          dctx.beginPath();
          dctx.moveTo(ext0x, ext0y);
          dctx.lineTo(ext1x, ext1y);
          dctx.stroke();
          dctx.restore();
        }
      }
      return lastPt;
    }

    if (mode === "slurp") {
      // Clip strictly to the bowl/foil interior ellipse so outer rim stays 100% intact!
      const isLuosifen = dish.id === "luosifen";
      const bowl = isLuosifen ? LUOSIFEN_BOWL_INNER : SQUID_FOIL_INNER;
      const p = clamp(step / 100, 0, 1);
      const sweepX = isLuosifen
        ? Math.cos(step * 0.55) * (1 - p * 0.45) * 95
        : lerp(-96, 108, (p * 1.15) % 1);
      const sweepY = isLuosifen
        ? Math.sin(step * 0.55) * (1 - p * 0.45) * 62
        : lerp(24, -22, p) + Math.sin(step * 0.42) * 38;
      const cosR = Math.cos(bowl.rot);
      const sinR = Math.sin(bowl.rot);
      const bx = bowl.cx + sweepX * cosR - sweepY * sinR;
      const by = bowl.cy + sweepX * sinR + sweepY * cosR;
      const rx = (48 + p * 26) * clamp(biteScale, 0.9, 1.3);
      const ry = (34 + p * 18) * clamp(biteScale, 0.9, 1.25);

      dctx.save();
      dctx.beginPath();
      dctx.ellipse(bowl.cx, bowl.cy, bowl.rx, bowl.ry, bowl.rot, 0, Math.PI * 2);
      dctx.clip();

      dctx.globalCompositeOperation = "destination-out";
      this._traceOrganicBite(dctx, bx, by, rx, ry, bowl.rot + (Math.random() - 0.5) * 0.6, step * 0.9, 1.25);
      dctx.fill();
      dctx.restore();

      return { x: bx, y: by };
    }

    if (mode === "stretch") {
      // Pizza: 5 organic slice-wedge bites sweeping clockwise with molten cheese rims
      if (dish.id === "pizza") {
        const pizzaAnchors = [
          { x: 356, y: 158, rx: 94, ry: 82, ang: -0.45 },
          { x: 374, y: 282, rx: 96, ry: 84, ang: 0.35 },
          { x: 248, y: 344, rx: 102, ry: 88, ang: 1.45 },
          { x: 132, y: 274, rx: 104, ry: 90, ang: 2.55 },
          { x: 215, y: 162, rx: 156, ry: 130, ang: -1.1 },
        ];
        let lastPt = pizzaAnchors[0];
        for (let s = startIdx; s <= Math.min(endIdx, pizzaAnchors.length); s++) {
          const a = pizzaAnchors[s - 1];
          const bx = a.x + (Math.random() - 0.5) * 10;
          const by = a.y + (Math.random() - 0.5) * 10;
          const rx = a.rx * clamp(biteScale, 0.88, 1.32);
          const ry = a.ry * clamp(biteScale, 0.88, 1.30);
          lastPt = { x: bx, y: by };

          // 3-layer marinara + melted triple-cheese torn edge
          dctx.save();
          dctx.globalCompositeOperation = "source-atop";
          this._traceOrganicBite(dctx, bx, by, rx + 11, ry + 10, a.ang, s * 8.1, 1.2);
          dctx.fillStyle = "#c93822";
          dctx.fill();
          this._traceOrganicBite(dctx, bx, by, rx + 6.5, ry + 6, a.ang, s * 8.1, 1.2);
          dctx.fillStyle = "#ffd23f";
          dctx.fill();
          this._traceOrganicBite(dctx, bx, by, rx + 2.5, ry + 2.5, a.ang, s * 8.1, 1.2);
          dctx.fillStyle = "#fff3b0";
          dctx.fill();
          dctx.restore();

          dctx.save();
          dctx.globalCompositeOperation = "destination-out";
          this._traceOrganicBite(dctx, bx, by, rx, ry, a.ang, s * 8.1, 1.25);
          dctx.fill();
          dctx.restore();
        }
        if (progress >= 1) dctx.clearRect(0, 0, 480, 480);
        return lastPt;
      }

      // Cold noodle: 4 folded flatbread segments torn edge-inward from top-right down-left
      const stretchAnchors = [
        { x: 368, y: 152, rx: 98, ry: 78, ang: -0.52 },
        { x: 294, y: 168, rx: 102, ry: 82, ang: -0.48 },
        { x: 214, y: 236, rx: 112, ry: 88, ang: -0.42 },
        { x: 185, y: 295, rx: 168, ry: 128, ang: -0.35 },
      ];
      let lastPt = stretchAnchors[0];
      for (let s = startIdx; s <= Math.min(endIdx, stretchAnchors.length); s++) {
        const a = stretchAnchors[s - 1];
        const bx = a.x + (Math.random() - 0.5) * 10;
        const by = a.y + (Math.random() - 0.5) * 10;
        const rx = a.rx * clamp(biteScale, 0.88, 1.35);
        const ry = a.ry * clamp(biteScale, 0.88, 1.32);
        lastPt = { x: bx, y: by };

        // Molten golden cheese torn edge
        dctx.save();
        dctx.globalCompositeOperation = "source-atop";
        this._traceOrganicBite(dctx, bx, by, rx + 11, ry + 10, a.ang, s * 7.3, 1.22);
        dctx.fillStyle = "#b8501c";
        dctx.fill();
        this._traceOrganicBite(dctx, bx, by, rx + 6.5, ry + 6, a.ang, s * 7.3, 1.22);
        dctx.fillStyle = "#ffd23f";
        dctx.fill();
        this._traceOrganicBite(dctx, bx, by, rx + 2.5, ry + 2.5, a.ang, s * 7.3, 1.22);
        dctx.fillStyle = "#fff3b0";
        dctx.fill();
        dctx.restore();

        // Carve irregular torn dough contour
        dctx.save();
        dctx.globalCompositeOperation = "destination-out";
        this._traceOrganicBite(dctx, bx, by, rx, ry, a.ang, s * 7.3, 1.28);
        dctx.fill();
        dctx.restore();
      }
      if (progress >= 1) dctx.clearRect(0, 0, 480, 480);
      return lastPt;
    }

    // Hotpot 9-grid: scoop toppings organically inside the intact copper pot rim!
    if (dish.id === "hotpot") {
      const potAnchors = [
        { x: 325, y: 185, rx: 66, ry: 54, ang: -0.3 },
        { x: 242, y: 165, rx: 68, ry: 54, ang: 0.2 },
        { x: 168, y: 198, rx: 66, ry: 54, ang: -0.4 },
        { x: 245, y: 230, rx: 76, ry: 60, ang: 0.1 },
        { x: 318, y: 258, rx: 72, ry: 58, ang: -0.2 },
        { x: 188, y: 278, rx: 78, ry: 62, ang: 0.35 },
        { x: 242, y: 242, rx: 148, ry: 108, ang: 0 },
      ];
      let lastPt = potAnchors[0];
      dctx.save();
      dctx.beginPath();
      dctx.ellipse(HOTPOT_INNER.cx, HOTPOT_INNER.cy, HOTPOT_INNER.rx, HOTPOT_INNER.ry, HOTPOT_INNER.rot, 0, Math.PI * 2);
      dctx.clip();

      for (let s = startIdx; s <= Math.min(endIdx, potAnchors.length); s++) {
        const a = potAnchors[s - 1];
        const bx = a.x + (Math.random() - 0.5) * 12;
        const by = a.y + (Math.random() - 0.5) * 10;
        const rx = a.rx * clamp(biteScale, 0.85, 1.32);
        const ry = a.ry * clamp(biteScale, 0.85, 1.28);
        lastPt = { x: bx, y: by };

        dctx.globalCompositeOperation = "destination-out";
        this._traceOrganicBite(dctx, bx, by, rx, ry, a.ang, s * 12.1 + (this.time % 5), 1.18);
        dctx.fill();
      }
      dctx.restore();
      return lastPt;
    }

    // Default "bite" (爆汁脆皮鸡排): 7 edge-inward diagonal anchors sweeping upper-right -> lower-left
    const chickenAnchors = [
      { x: 395, y: 148, rx: 76, ry: 58, ang: -0.68 },
      { x: 345, y: 126, rx: 78, ry: 60, ang: -0.64 },
      { x: 318, y: 204, rx: 82, ry: 64, ang: -0.70 },
      { x: 262, y: 158, rx: 84, ry: 66, ang: -0.65 },
      { x: 228, y: 246, rx: 90, ry: 72, ang: -0.62 },
      { x: 176, y: 220, rx: 96, ry: 76, ang: -0.66 },
      { x: 145, y: 295, rx: 148, ry: 118, ang: -0.60 },
    ];

    let lastPt = chickenAnchors[0];
    const isMergedBig = endIdx > startIdx;
    for (let s = startIdx; s <= Math.min(endIdx, chickenAnchors.length); s++) {
      const a = chickenAnchors[s - 1];
      const bx = a.x + (Math.random() - 0.5) * 16;
      const by = a.y + (Math.random() - 0.5) * 16;
      const rx = a.rx * clamp(biteScale * (isMergedBig ? 1.06 : 1.0), 0.78, 1.48);
      const ry = a.ry * clamp(biteScale * (isMergedBig ? 1.06 : 1.0), 0.78, 1.42);
      const seed = s * 11.3 + (this.time % 5);
      lastPt = { x: bx, y: by };

      // 3-layer realistic cross-section (dark fried crust shadow -> juicy golden meat/oil -> tender interior)
      dctx.save();
      dctx.globalCompositeOperation = "source-atop";
      this._traceOrganicBite(dctx, bx, by, rx + 10, ry + 10, a.ang, seed, 1.12);
      dctx.fillStyle = "#7a340f";
      dctx.fill();
      this._traceOrganicBite(dctx, bx, by, rx + 5.5, ry + 5.5, a.ang, seed, 1.12);
      dctx.fillStyle = dish.juiceColor;
      dctx.fill();
      this._traceOrganicBite(dctx, bx, by, rx + 2, ry + 2, a.ang, seed, 1.12);
      dctx.fillStyle = "#fff4d9";
      dctx.fill();
      dctx.restore();

      // Carve clean organic jagged bite opening
      dctx.save();
      dctx.globalCompositeOperation = "destination-out";
      this._traceOrganicBite(dctx, bx, by, rx, ry, a.ang, seed, 1.15);
      dctx.fill();
      dctx.restore();
    }

    if (progress >= 1) {
      dctx.clearRect(0, 0, 480, 480);
    }
    return lastPt;
  }

  _clipToDishInterior(dctx, dish) {
    if (!dish) return;
    let inner = null;
    if (dish.id === "squid") inner = SQUID_FOIL_INNER;
    else if (dish.id === "luosifen") inner = LUOSIFEN_BOWL_INNER;
    else if (dish.id === "hotpot") inner = HOTPOT_INNER;
    if (!inner) return;
    dctx.beginPath();
    dctx.ellipse(inner.cx, inner.cy, inner.rx, inner.ry, inner.rot, 0, Math.PI * 2);
    dctx.clip();
  }

  _dishToWorld(dx, dy) {
    return {
      x: HERO_X + ((dx - 240) / 480) * DISH_DRAW_SIZE,
      y: HERO_Y - 4 + ((dy - 240) / 480) * DISH_DRAW_SIZE,
    };
  }

  _getSaucePourBounds(dish) {
    if (dish?.mode === "crystal") {
      return { minX: 192, maxX: 288, minY: 112, maxY: 326 };
    }
    if (dish?.id === "squid") {
      return { minX: 145, maxX: 335, minY: 175, maxY: 308 };
    }
    if (dish?.id === "luosifen") {
      return { minX: 132, maxX: 348, minY: 158, maxY: 286 };
    }
    if (dish?.id === "hotpot") {
      return { minX: 138, maxX: 342, minY: 162, maxY: 292 };
    }
    return { minX: 120, maxX: 360, minY: 148, maxY: 312 };
  }

  // Trigger realistic animated per-sauce pour/shower clipped cleanly to the food interior
  applySauceEffect(sauce) {
    this.appliedSauces.add(sauce.id);
    const dish = this.dishes[this.currentDishIndex];
    const b = this._getSaucePourBounds(dish);
    const cx = (b.minX + b.maxX) * 0.5;
    const cy = (b.minY + b.maxY) * 0.5;
    const halfW = (b.maxX - b.minX) * 0.5;
    const halfH = (b.maxY - b.minY) * 0.5;
    const seed = Math.random() * 100;

    if (sauce.id === "chili") {
      // Sweeping glossy red-oil arc with organic sheen pools, crushed chili flakes & sesame
      const count = 14;
      const pts = [];
      const dir = Math.random() > 0.5 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const ang = u * Math.PI * 1.9 + seed;
        const radX = halfW * lerp(0.18, 0.84, Math.sin(u * Math.PI * 0.88));
        const radY = halfH * lerp(0.22, 0.78, Math.sin(u * Math.PI * 0.82));
        pts.push({
          x: cx + Math.cos(ang * dir) * radX + (Math.random() - 0.5) * 14,
          y: cy + Math.sin(ang * dir) * radY + (Math.random() - 0.5) * 12,
          r: 18 + Math.random() * 16,
          seed: seed + i * 3.7,
        });
      }
      this.saucePours.push({
        type: "chili",
        sauce,
        dish,
        pts,
        t: 0,
        dur: 0.38,
        stampedIdx: -1,
      });
    } else if (sauce.id === "cheese") {
      // Lush wavy cascading cheddar-mozzarella ribbons with gravity drips
      const ribbons = dish?.mode === "crystal" ? 1 : 2;
      const segs = [];
      for (let r = 0; r < ribbons; r++) {
        const baseY = ribbons === 1 ? cy : cy + (r === 0 ? -halfH * 0.34 : halfH * 0.28);
        const steps = 12;
        const ribbonPts = [];
        for (let i = 0; i < steps; i++) {
          const u = i / (steps - 1);
          const x = lerp(b.minX + 12, b.maxX - 12, r % 2 === 0 ? u : 1 - u);
          const wave = Math.sin(u * Math.PI * 2.4 + seed + r * 1.8) * (halfH * 0.22);
          const y = clamp(baseY + wave, b.minY + 12, b.maxY - 12);
          ribbonPts.push({
            x,
            y,
            width: 16 + Math.sin(u * Math.PI * 3.1 + seed) * 5.5,
            dripLen: u > 0.14 && u < 0.88 && (i % 3 === 1) ? 14 + Math.random() * 18 : 0,
          });
        }
        segs.push(...ribbonPts.map((pt, idx) => ({ ...pt, ribbon: r, isStart: idx === 0, prev: idx > 0 ? ribbonPts[idx - 1] : null })));
      }
      this.saucePours.push({
        type: "cheese",
        sauce,
        dish,
        pts: segs,
        t: 0,
        dur: 0.40,
        stampedIdx: -1,
      });
    } else if (sauce.id === "milk") {
      // Classic dessert-chef continuous silky S-curve condensed-milk drizzle
      const steps = 24;
      const pts = [];
      for (let i = 0; i < steps; i++) {
        const u = i / (steps - 1);
        const x = lerp(b.minX + 14, b.maxX - 14, u);
        const zig = Math.sin(u * Math.PI * (dish?.mode === "crystal" ? 3.5 : 5.5) + seed * 0.2);
        const y = cy + zig * (halfH * 0.68) + (Math.random() - 0.5) * 6;
        const w = 7.5 + (0.5 + 0.5 * Math.cos(u * Math.PI * 4)) * 4.5;
        pts.push({
          x,
          y: clamp(y, b.minY + 10, b.maxY - 10),
          width: w,
          pool: i === 0 || i === steps - 1 || Math.abs(zig) > 0.94,
          prev: i > 0 ? pts[i - 1] : null,
        });
      }
      this.saucePours.push({
        type: "milk",
        sauce,
        dish,
        pts,
        t: 0,
        dur: 0.36,
        stampedIdx: -1,
      });
    } else {
      // Houttuynia: 22 chopped root segments (with signature reddish-brown node) + 14 torn herb leaves
      const items = [];
      const totalItems = 36;
      for (let i = 0; i < totalItems; i++) {
        const isRoot = i < 22;
        const u = Math.random();
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random());
        const tx = clamp(cx + Math.cos(ang) * halfW * 0.88 * dist, b.minX + 10, b.maxX - 10);
        const ty = clamp(cy + Math.sin(ang) * halfH * 0.86 * dist, b.minY + 10, b.maxY - 10);
        items.push({
          kind: isRoot ? "root" : "leaf",
          x: tx,
          y: ty,
          len: isRoot ? 12 + Math.random() * 7 : 7 + Math.random() * 5,
          wid: isRoot ? 4.5 + Math.random() * 1.5 : 5 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          delay: u * 0.48,
          flightDur: 0.44 + Math.random() * 0.08,
          leafColor: ["#2d6a4f", "#40916c", "#74c69d"][i % 3],
          seed: seed + i * 2.9,
          stamped: false,
        });
      }
      this.saucePours.push({
        type: "houttuynia",
        sauce,
        dish,
        items,
        t: 0,
        dur: 0.48,
      });
    }

    // Modest, realistic micro-splash droplets right at the initial pour landing zone
    const dropCount = sauce.id === "houttuynia" ? 6 : 9;
    const mid = this._dishToWorld(cx, cy);
    for (let i = 0; i < dropCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 48 + Math.random() * 110;
      this.particles.push({
        x: mid.x + (Math.random() - 0.5) * 44,
        y: mid.y + (Math.random() - 0.5) * 30,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 65,
        gravity: 460,
        size: sauce.id === "houttuynia" ? 3 + Math.random() * 3.5 : 3.5 + Math.random() * 4,
        color:
          sauce.id === "houttuynia"
            ? i % 2 === 0
              ? "#52b788"
              : "#d8e6be"
            : i % 3 === 0
            ? sauce.highlight
            : sauce.color,
        alpha: 0.92,
        life: 0.32 + Math.random() * 0.22,
        maxLife: 0.54,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 6,
        shape: sauce.id === "houttuynia" ? "crumb" : "drop",
      });
    }

    this.dishScaleSpring = 1.06;
    this.addSfxPopup(`${sauce.icon}${sauce.sfxWord}`, HERO_X, HERO_Y - 78, sauce.highlight, 29);
  }

  _stampSauceStep(pour, idx) {
    const dctx = this.dishCtx;
    const pt = pour.pts[idx];
    if (!pt) return;

    dctx.save();
    this._clipToDishInterior(dctx, pour.dish);
    dctx.globalCompositeOperation = "source-atop";

    if (pour.type === "chili") {
      // 1) Translucent organic chili-oil sheen pool (keeps crispy food detail shining through!)
      dctx.save();
      this._traceOrganicBite(dctx, pt.x, pt.y, pt.r, pt.r * 0.72, idx * 0.7, pt.seed, 1.05);
      const grad = dctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, pt.r);
      grad.addColorStop(0, "rgba(218, 44, 18, 0.42)");
      grad.addColorStop(0.62, "rgba(235, 86, 24, 0.20)");
      grad.addColorStop(1, "rgba(235, 86, 24, 0)");
      dctx.fillStyle = grad;
      dctx.fill();
      dctx.restore();

      // 2) Irregular polygonal crushed chili flakes (never rectangles!)
      const flakeColors = ["#8f1108", "#b81d13", "#d9381e"];
      for (let f = 0; f < 3; f++) {
        const fx = pt.x + (Math.random() - 0.5) * pt.r * 1.1;
        const fy = pt.y + (Math.random() - 0.5) * pt.r * 0.85;
        const verts = 4 + (f % 2);
        const rad = 2.8 + Math.random() * 2.8;
        dctx.save();
        dctx.translate(fx, fy);
        dctx.rotate(Math.random() * Math.PI * 2);
        dctx.fillStyle = flakeColors[(idx + f) % flakeColors.length];
        dctx.beginPath();
        for (let v = 0; v < verts; v++) {
          const a = (v / verts) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
          const r = rad * (0.68 + Math.random() * 0.5);
          if (v === 0) dctx.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.75);
          else dctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.75);
        }
        dctx.closePath();
        dctx.fill();
        dctx.restore();
      }

      // 3) Toasted golden-white sesame seeds
      for (let s = 0; s < 2; s++) {
        const sx = pt.x + (Math.random() - 0.5) * pt.r * 1.25;
        const sy = pt.y + (Math.random() - 0.5) * pt.r * 0.9;
        dctx.save();
        dctx.translate(sx, sy);
        dctx.rotate(Math.random() * Math.PI);
        dctx.fillStyle = "#fff1c9";
        dctx.strokeStyle = "#a66a22";
        dctx.lineWidth = 0.8;
        dctx.beginPath();
        dctx.ellipse(0, 0, 3.2, 1.7, 0, 0, Math.PI * 2);
        dctx.fill();
        dctx.stroke();
        dctx.restore();
      }

      // 4) Tiny wet-oil specular glint dots
      dctx.fillStyle = "rgba(255, 242, 204, 0.78)";
      dctx.beginPath();
      dctx.arc(pt.x - pt.r * 0.2, pt.y - pt.r * 0.16, 2.2 + Math.random() * 1.5, 0, Math.PI * 2);
      dctx.fill();
    } else if (pour.type === "cheese" && pt.prev) {
      const p0 = pt.prev;
      const w = pt.width;
      dctx.lineCap = "round";
      dctx.lineJoin = "round";

      // 4-layer 3D melty cheddar-mozzarella ribbon
      // 1) Soft warm underside shadow
      dctx.strokeStyle = "rgba(120, 52, 8, 0.40)";
      dctx.lineWidth = w + 4;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y + 4);
      dctx.lineTo(pt.x, pt.y + 4);
      dctx.stroke();

      // 2) Warm cheddar rim
      dctx.strokeStyle = "#d97706";
      dctx.lineWidth = w + 2;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y);
      dctx.lineTo(pt.x, pt.y);
      dctx.stroke();

      // 3) Creamy melted body
      const cg = dctx.createLinearGradient(p0.x, p0.y - w * 0.5, pt.x, pt.y + w * 0.5);
      cg.addColorStop(0, "#ffd94a");
      cg.addColorStop(1, "#ffbe0b");
      dctx.strokeStyle = cg;
      dctx.lineWidth = w;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y);
      dctx.lineTo(pt.x, pt.y);
      dctx.stroke();

      // 4) Glossy upper-crest highlight
      dctx.strokeStyle = "rgba(255, 252, 224, 0.85)";
      dctx.lineWidth = Math.max(2.2, w * 0.24);
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y - w * 0.22);
      dctx.lineTo(pt.x, pt.y - w * 0.22);
      dctx.stroke();

      // Occasional melty downward gravity drip
      if (pt.dripLen > 0) {
        const dw = Math.max(5.5, w * 0.42);
        dctx.strokeStyle = "#d97706";
        dctx.lineWidth = dw + 2;
        dctx.beginPath();
        dctx.moveTo(pt.x, pt.y + 2);
        dctx.lineTo(pt.x, pt.y + pt.dripLen);
        dctx.stroke();
        dctx.strokeStyle = "#ffcb2b";
        dctx.lineWidth = dw;
        dctx.beginPath();
        dctx.moveTo(pt.x, pt.y + 2);
        dctx.lineTo(pt.x, pt.y + pt.dripLen);
        dctx.stroke();
        dctx.fillStyle = "#fff8cf";
        dctx.beginPath();
        dctx.arc(pt.x - 1, pt.y + pt.dripLen - 1, dw * 0.28, 0, Math.PI * 2);
        dctx.fill();
      }
    } else if (pour.type === "milk" && pt.prev) {
      const p0 = pt.prev;
      const w = pt.width;
      dctx.lineCap = "round";
      dctx.lineJoin = "round";

      // 1) Warm caramel-soft underside shadow
      dctx.strokeStyle = "rgba(140, 96, 48, 0.34)";
      dctx.lineWidth = w + 3;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y + 3);
      dctx.lineTo(pt.x, pt.y + 3);
      dctx.stroke();

      // 2) Creamy ivory outer rim
      dctx.strokeStyle = "#ead7b4";
      dctx.lineWidth = w + 1.5;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y);
      dctx.lineTo(pt.x, pt.y);
      dctx.stroke();

      // 3) Silky condensed-milk body
      dctx.strokeStyle = "#fff8e6";
      dctx.lineWidth = w;
      dctx.beginPath();
      dctx.moveTo(p0.x, p0.y);
      dctx.lineTo(pt.x, pt.y);
      dctx.stroke();

      // 4) Crisp wet-gloss white specular ridge
      dctx.strokeStyle = "#ffffff";
      dctx.lineWidth = 2.2;
      dctx.beginPath();
      dctx.moveTo(p0.x - 0.5, p0.y - w * 0.18);
      dctx.lineTo(pt.x - 0.5, pt.y - w * 0.18);
      dctx.stroke();

      // Tiny glossy pearl where drizzle loops/turns
      if (pt.pool) {
        dctx.fillStyle = "#fff8e6";
        dctx.beginPath();
        dctx.arc(pt.x, pt.y, w * 0.62, 0, Math.PI * 2);
        dctx.fill();
        dctx.fillStyle = "#ffffff";
        dctx.beginPath();
        dctx.arc(pt.x - w * 0.18, pt.y - w * 0.2, 2.2, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    dctx.restore();
  }

  _drawHouttuyniaPiece(ctx, item, x = item.x, y = item.y, rot = item.rot, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    if (item.kind === "root") {
      const hw = item.len * 0.5;
      const hh = item.wid * 0.5;
      // Soft contact shadow
      ctx.fillStyle = "rgba(42, 34, 18, 0.28)";
      ctx.beginPath();
      ctx.roundRect(-hw + 1, -hh + 1.8, item.len, item.wid, hh);
      ctx.fill();

      // Crisp off-white / pale-celadon root segment body
      const rg = ctx.createLinearGradient(0, -hh, 0, hh);
      rg.addColorStop(0, "#f4f7e8");
      rg.addColorStop(1, "#d8e6be");
      ctx.fillStyle = rg;
      ctx.strokeStyle = "#7a8c58";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, item.len, item.wid, hh);
      ctx.fill();
      ctx.stroke();

      // Signature reddish-brown houttuynia node band in the middle
      ctx.fillStyle = "#9c5a44";
      ctx.fillRect(-1.4, -hh + 0.4, 2.8, item.wid - 0.8);

      // Subtle cut end caps
      ctx.fillStyle = "#fffdf5";
      ctx.beginPath();
      ctx.ellipse(-hw + 1.2, 0, 1.3, hh * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Torn irregular 5-vertex fresh herb leaf (zero rectangles!)
      const r = item.len * 0.56;
      ctx.fillStyle = "rgba(20, 42, 24, 0.25)";
      ctx.beginPath();
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2 + item.seed;
        const rad = r * (0.72 + 0.35 * Math.sin(v * 2.1 + item.seed));
        const px = Math.cos(a) * rad + 1;
        const py = Math.sin(a) * rad * 0.72 + 1.5;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = item.leafColor;
      ctx.beginPath();
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2 + item.seed;
        const rad = r * (0.72 + 0.35 * Math.sin(v * 2.1 + item.seed));
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad * 0.72;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Tiny pale leaf vein highlight
      ctx.strokeStyle = "rgba(210, 248, 222, 0.55)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, 0);
      ctx.lineTo(r * 0.4, 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  _stampHouttuyniaItem(pour, item) {
    const dctx = this.dishCtx;
    dctx.save();
    this._clipToDishInterior(dctx, pour.dish);
    dctx.globalCompositeOperation = "source-atop";

    // Subtle glistening dressing oil droplet around landing spot
    dctx.fillStyle = "rgba(214, 72, 28, 0.24)";
    dctx.beginPath();
    dctx.ellipse(item.x + 2, item.y + 2, 7.5, 5.2, item.rot, 0, Math.PI * 2);
    dctx.fill();

    this._drawHouttuyniaPiece(dctx, item);
    dctx.restore();
  }

  _drawSaucePours(ctx) {
    if (!this.saucePours || this.saucePours.length === 0) return;

    for (const pour of this.saucePours) {
      if (pour.type === "houttuynia") {
        // Draw tumbling chopped stems & torn herb leaves falling down from above
        for (const item of pour.items) {
          if (item.stamped) continue;
          const localT = (pour.t - item.delay) / (1 - item.delay);
          if (localT < 0 || localT >= 1) continue;
          const ease = localT * localT;
          const land = this._dishToWorld(item.x, item.y);
          const startY = HERO_Y - 195;
          const curX = land.x + Math.sin(localT * Math.PI) * 14 * (item.seed % 2 === 0 ? 1 : -1);
          const curY = lerp(startY, land.y, ease);
          const spin = item.rot + (1 - localT) * 3.8;
          this._drawHouttuyniaPiece(ctx, item, curX, curY, spin, (DISH_DRAW_SIZE / 480) * (1.28 - ease * 0.28));
        }
        continue;
      }

      // Liquid stream (chili / cheese / milk) pouring from above into current landing point
      const pts = pour.pts;
      if (!pts || pts.length === 0) continue;
      const curIdx = clamp(Math.floor(pour.t * (pts.length - 1)), 0, pts.length - 1);
      const curPt = pts[curIdx];
      const hit = this._dishToWorld(curPt.x, curPt.y);
      const spoutX = hit.x + Math.sin(this.time * 12) * 5 - 12;
      const spoutY = HERO_Y - 195;
      const fade = pour.t > 0.85 ? clamp(1 - (pour.t - 0.85) / 0.15, 0, 1) : 1;

      const streamW = pour.type === "cheese" ? 13 : pour.type === "milk" ? 7 : 8.5;
      const outerCol = pour.type === "cheese" ? "#d97706" : pour.type === "milk" ? "#ead7b4" : "#9c190e";
      const bodyCol = pour.type === "cheese" ? "#ffcb2b" : pour.type === "milk" ? "#fff8e6" : "#e63928";
      const glintCol = pour.type === "chili" ? "rgba(255, 226, 178, 0.85)" : "#ffffff";

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.lineCap = "round";

      // Tapered outer stream body
      ctx.strokeStyle = outerCol;
      ctx.lineWidth = streamW + 2.5;
      ctx.beginPath();
      ctx.moveTo(spoutX, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 8, (spoutY + hit.y) * 0.5, hit.x, hit.y);
      ctx.stroke();

      // Main glossy liquid stream
      ctx.strokeStyle = bodyCol;
      ctx.lineWidth = streamW;
      ctx.beginPath();
      ctx.moveTo(spoutX, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 8, (spoutY + hit.y) * 0.5, hit.x, hit.y);
      ctx.stroke();

      // Specular vertical highlight ribbon
      ctx.strokeStyle = glintCol;
      ctx.lineWidth = Math.max(1.8, streamW * 0.25);
      ctx.beginPath();
      ctx.moveTo(spoutX - 1.5, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 6.5, (spoutY + hit.y) * 0.5, hit.x - 1.5, hit.y);
      ctx.stroke();

      // Tiny glossy splash crown right where stream contacts the food
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(hit.x, hit.y, streamW * 1.1, streamW * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = glintCol;
      ctx.beginPath();
      ctx.arc(hit.x - streamW * 0.3, hit.y - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  triggerDishClear(clearedDishIndex) {
    const dish = this.dishes[clearedDishIndex];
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
      this.pawLunge = Math.max(0, this.pawLunge - dt * 5.0);
    }
    if (this.pawLungeBig > 0) {
      this.pawLungeBig = Math.max(0, this.pawLungeBig - rawDt * 2.8);
    }
    if (this.coincidenceFlash > 0) {
      this.coincidenceFlash = Math.max(0, this.coincidenceFlash - rawDt * 2.4);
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

    // Right-side hand + curved plate-side golden arc oscillation
    if (this.goldActive) {
      this.prevMovingAngle = this.movingAngle;
      const dish = this.dishes[this.currentDishIndex];
      const gentleMult = dish && (dish.mode === "stretch" || dish.mode === "slurp") ? 0.72 : 1.0;
      const currentSpeed = (GAME_CONFIG.goldBaseSpeed + this.currentDishIndex * GAME_CONFIG.goldSpeedStep) * gentleMult;
      this.goldOscPhase += dt * currentSpeed;
      const osc = 0.5 + 0.5 * Math.sin(this.goldOscPhase);
      this.movingAngle = lerp(GAME_CONFIG.goldArcMinAngle, GAME_CONFIG.goldArcMaxAngle, osc);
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

    // Update active animated sauce pours & stamp segments onto dishCanvas
    if (this.saucePours.length > 0) {
      for (let i = this.saucePours.length - 1; i >= 0; i--) {
        const pour = this.saucePours[i];
        pour.t = Math.min(1, pour.t + rawDt / pour.dur);

        if (pour.type === "houttuynia") {
          for (const item of pour.items) {
            if (!item.stamped && pour.t >= 0.99 || (!item.stamped && (pour.t - item.delay) / (1 - item.delay) >= 1)) {
              item.stamped = true;
              this._stampHouttuyniaItem(pour, item);
            }
          }
        } else {
          const targetIdx = Math.min(pour.pts.length - 1, Math.floor(pour.t * (pour.pts.length - 1)));
          while (pour.stampedIdx < targetIdx) {
            pour.stampedIdx += 1;
            this._stampSauceStep(pour, pour.stampedIdx);
          }
        }

        if (pour.t >= 1) {
          this.saucePours.splice(i, 1);
        }
      }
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
      this._drawGoldenTimingGuide(ctx);
      this._drawSaucePours(ctx);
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
    const maxShow = Math.min(this.dishes.length, this.currentDishIndex + 5);
    for (let i = this.currentDishIndex + 1; i < maxShow; i++) {
      const dish = this.dishes[i];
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
      const dish = this.dishes[i];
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
    const dish = this.dishes[this.currentDishIndex];
    if (!dish) return;

    const slideEase = easeOutBack(this.dishSlideT);
    const offsetX = (1 - slideEase) * -280;
    const offsetY = (1 - slideEase) * -120;
    const hoverBob = Math.sin(this.time * 3.1) * 3.5;

    ctx.save();
    ctx.translate(HERO_X + offsetX, HERO_Y + offsetY + hoverBob);

    // Warm shadow under plate
    ctx.fillStyle = "rgba(12, 5, 2, 0.5)";
    ctx.beginPath();
    ctx.ellipse(4, 24, HERO_PLATE_R * 0.96, HERO_PLATE_R * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ceramic serving plate (skip plate for self-contained foil boat / ceramic bowl / copper pot)
    if (!dish.skipPlate) {
      this._drawCeramicPlate(ctx, 0, 8, HERO_PLATE_R, HERO_PLATE_R * 0.77, dish.plateColor, dish.plateRim);
    }

    // Mouth-Cam 2.5D spring scale on the hero dish itself
    const scale = this.dishScaleSpring * (this.isHoldingStretch ? 1.05 + this.stretchProgress * 0.06 : 1);
    ctx.save();
    ctx.scale(scale, scale);

    // Vessel broth/foil underlays so clearing toppings keeps the outer rim 100% intact!
    if (dish.id === "squid") {
      this._drawSquidFoilUnderlay(ctx);
    } else if (dish.id === "luosifen") {
      this._drawLuosifenBrothUnderlay(ctx);
    } else if (dish.id === "hotpot") {
      this._drawHotpotBrothUnderlay(ctx);
    }

    ctx.drawImage(this.dishCanvas, -DISH_DRAW_SIZE / 2, -DISH_DRAW_SIZE / 2 - 4, DISH_DRAW_SIZE, DISH_DRAW_SIZE);
    ctx.restore();

    // First-screen zero-menu pulsing prompt before Bite #1
    if (!this.hasFirstBite) {
      const pulse = 1 + Math.sin(this.time * 5.2) * 0.06;
      ctx.save();
      ctx.translate(0, -142);
      ctx.scale(pulse, pulse);
      this._drawPillBubble(ctx, "👆 右侧金点重合时点一下，超大口！", "#ff5938", "#fff9ed", 17);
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

  _drawSquidFoilUnderlay(ctx) {
    const ratio = DISH_DRAW_SIZE / 480;
    const cx = (SQUID_FOIL_INNER.cx - 240) * ratio;
    const cy = (SQUID_FOIL_INNER.cy - 240) * ratio - 4;
    const rx = SQUID_FOIL_INNER.rx * ratio;
    const ry = SQUID_FOIL_INNER.ry * ratio;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, SQUID_FOIL_INNER.rot, 0, Math.PI * 2);
    ctx.clip();

    // Brushed metallic foil base
    const foilGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    foilGrad.addColorStop(0, "#aeb6bf");
    foilGrad.addColorStop(0.35, "#dfe5ec");
    foilGrad.addColorStop(0.65, "#9aa3ad");
    foilGrad.addColorStop(1, "#cfd6de");
    ctx.fillStyle = foilGrad;
    ctx.fillRect(cx - rx * 1.4, cy - ry * 1.4, rx * 2.8, ry * 2.8);

    // Subtle crinkled foil facet highlights
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.moveTo(cx - 80, cy - 30);
    ctx.lineTo(cx - 10, cy - 55);
    ctx.lineTo(cx + 22, cy - 8);
    ctx.lineTo(cx - 52, cy + 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(65,72,80,0.2)";
    ctx.beginPath();
    ctx.moveTo(cx + 5, cy + 10);
    ctx.lineTo(cx + 85, cy - 22);
    ctx.lineTo(cx + 68, cy + 38);
    ctx.closePath();
    ctx.fill();

    // Glossy residual garlic-chili oil pool in the center of the empty foil bowl
    const oilGrad = ctx.createRadialGradient(cx, cy + 4, 6, cx, cy + 4, rx * 0.78);
    oilGrad.addColorStop(0, "rgba(186, 86, 26, 0.72)");
    oilGrad.addColorStop(0.55, "rgba(214, 128, 38, 0.44)");
    oilGrad.addColorStop(1, "rgba(214, 128, 38, 0)");
    ctx.fillStyle = oilGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx * 0.88, ry * 0.76, SQUID_FOIL_INNER.rot, 0, Math.PI * 2);
    ctx.fill();

    // Tiny golden minced garlic specks left behind on the slick foil
    ctx.fillStyle = "rgba(255, 222, 130, 0.78)";
    for (let i = 0; i < 16; i++) {
      const a = i * 2.399;
      const dist = 14 + (i % 5) * 14;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist * 1.15, cy + Math.sin(a) * dist * 0.65, 3, 2, a, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawLuosifenBrothUnderlay(ctx) {
    const ratio = DISH_DRAW_SIZE / 480;
    const cx = (LUOSIFEN_BOWL_INNER.cx - 240) * ratio;
    const cy = (LUOSIFEN_BOWL_INNER.cy - 240) * ratio - 4;
    const rx = LUOSIFEN_BOWL_INNER.rx * ratio;
    const ry = LUOSIFEN_BOWL_INNER.ry * ratio;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Glossy fiery crimson red-oil broth remaining inside the intact ceramic bowl
    const broth = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    broth.addColorStop(0, "#d93b1a");
    broth.addColorStop(0.65, "#9c220e");
    broth.addColorStop(1, "#5c1106");
    ctx.fillStyle = broth;
    ctx.fillRect(cx - rx * 1.2, cy - ry * 1.2, rx * 2.4, ry * 2.4);

    // Floating chili-oil rings & glossy highlights
    for (let i = 0; i < 8; i++) {
      const a = i * 2.1 + this.time * 0.25;
      const dist = 16 + (i % 4) * 18;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 130, 48, 0.42)" : "rgba(255, 224, 150, 0.28)";
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist * 0.65, 10 + (i % 3) * 4, 6 + (i % 2) * 3, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tiny chopped green scallions & sesame specks left floating
    for (let i = 0; i < 12; i++) {
      const a = i * 1.9;
      const dist = 12 + (i % 5) * 14;
      ctx.fillStyle = i % 3 === 0 ? "#52b788" : "#ffe6a7";
      ctx.fillRect(cx + Math.cos(a) * dist * 1.1, cy + Math.sin(a) * dist * 0.68, 4, 3);
    }

    ctx.restore();
  }

  _drawHotpotBrothUnderlay(ctx) {
    const ratio = DISH_DRAW_SIZE / 480;
    const cx = (HOTPOT_INNER.cx - 240) * ratio;
    const cy = (HOTPOT_INNER.cy - 240) * ratio - 4;
    const rx = HOTPOT_INNER.rx * ratio;
    const ry = HOTPOT_INNER.ry * ratio;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Rich Sichuan crimson butter-broth
    const broth = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    broth.addColorStop(0, "#c82d16");
    broth.addColorStop(0.7, "#82180c");
    broth.addColorStop(1, "#4a0c05");
    ctx.fillStyle = broth;
    ctx.fillRect(cx - rx * 1.2, cy - ry * 1.2, rx * 2.4, ry * 2.4);

    // Subtle animated simmer bubbles
    for (let i = 0; i < 10; i++) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + i * 1.7);
      const a = i * 2.3;
      const dist = 14 + (i % 4) * 16;
      ctx.strokeStyle = `rgba(255, 198, 120, ${0.28 + pulse * 0.35})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist * 0.66, 3 + pulse * 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Gleaming metallic 9-grid divider bars matching Chengdu 9-grid hotpot!
    ctx.strokeStyle = "#cfd6de";
    ctx.lineWidth = 3.5;
    [-rx * 0.34, rx * 0.34].forEach((ox) => {
      ctx.beginPath();
      ctx.moveTo(cx + ox * 0.9 - 14, cy - ry);
      ctx.lineTo(cx + ox * 1.1 + 14, cy + ry);
      ctx.stroke();
    });
    [-ry * 0.32, ry * 0.32].forEach((oy) => {
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy + oy - 8);
      ctx.lineTo(cx + rx, cy + oy + 8);
      ctx.stroke();
    });

    ctx.restore();
  }

  _drawGoldenTimingGuide(ctx) {
    if (!this.goldActive || this.isHoldingCola) return;

    const dish = this.dishes[this.currentDishIndex];
    const isSoft = dish && (dish.mode === "stretch" || dish.mode === "slurp");
    const isFever = this.feverTimeLeft > 0;
    const sweet = this.isInGoldSweetSpot();
    const minA = GAME_CONFIG.goldArcMinAngle;
    const maxA = GAME_CONFIG.goldArcMaxAngle;
    const halfA = GAME_CONFIG.goldSweetHalfAngle;
    const R = GOLD_ARC_R;

    const targetX = HERO_X + Math.cos(this.targetAngle) * R;
    const targetY = HERO_Y + Math.sin(this.targetAngle) * R;
    const orbX = HERO_X + Math.cos(this.movingAngle) * R;
    const orbY = HERO_Y + Math.sin(this.movingAngle) * R;

    ctx.save();
    if (isSoft) ctx.globalAlpha = 0.72;

    // 1. Lacquer & gold curved channel cleanly outside the plate rim (zero food obstruction!)
    ctx.lineCap = "round";

    // Soft outer drop shadow
    ctx.strokeStyle = "rgba(12, 5, 2, 0.52)";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(HERO_X + 2, HERO_Y + 3, R, minA, maxA);
    ctx.stroke();

    // Deep warm lacquered-wood groove
    ctx.strokeStyle = "rgba(44, 21, 10, 0.84)";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(HERO_X, HERO_Y, R, minA, maxA);
    ctx.stroke();

    // Subtle outer & inner gold rim trim
    ctx.strokeStyle = "rgba(255, 206, 120, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(HERO_X, HERO_Y, R + 7.5, minA, maxA);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(HERO_X, HERO_Y, R - 7.5, minA, maxA);
    ctx.stroke();

    // Small golden end-beads framing the arc
    [minA, maxA].forEach((endA) => {
      const ex = HERO_X + Math.cos(endA) * R;
      const ey = HERO_Y + Math.sin(endA) * R;
      ctx.fillStyle = "#d9a04a";
      ctx.beginPath();
      ctx.arc(ex, ey, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // 2. Target sweet arc segment
    const segStart = Math.max(minA, this.targetAngle - halfA);
    const segEnd = Math.min(maxA, this.targetAngle + halfA);
    ctx.save();
    if (sweet || isFever) {
      ctx.shadowColor = isFever ? "#72efdd" : "#ffd60a";
      ctx.shadowBlur = 16;
    }
    ctx.strokeStyle = isFever
      ? "rgba(144, 241, 239, 0.85)"
      : sweet
      ? "#ffe66d"
      : "rgba(255, 198, 70, 0.55)";
    ctx.lineWidth = sweet ? 11 : 10;
    ctx.beginPath();
    ctx.arc(HERO_X, HERO_Y, R, segStart, segEnd);
    ctx.stroke();
    ctx.restore();

    // 3. Target coincidence emblem (crisp diamond + tick, blooming to glowing 4-point star when sweet)
    const tickInX = HERO_X + Math.cos(this.targetAngle) * (R - 12);
    const tickInY = HERO_Y + Math.sin(this.targetAngle) * (R - 12);
    const tickOutX = HERO_X + Math.cos(this.targetAngle) * (R + 12);
    const tickOutY = HERO_Y + Math.sin(this.targetAngle) * (R + 12);
    ctx.strokeStyle = sweet || isFever ? "#fff9d6" : "#ffd166";
    ctx.lineWidth = sweet ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(tickInX, tickInY);
    ctx.lineTo(tickOutX, tickOutY);
    ctx.stroke();

    if (sweet) {
      ctx.save();
      ctx.shadowColor = isFever ? "#72efdd" : "#ffe066";
      ctx.shadowBlur = 18;
      this._drawFourPointStar(ctx, targetX, targetY, 14, "#fffbe6");
      ctx.restore();
    } else {
      this._drawDiamond(ctx, targetX, targetY, 7.5, "#ffe066");
    }

    // 4. Moving golden comet pointer + short radial pointer tick toward chopstick tip
    const dir = Math.sign(this.movingAngle - this.prevMovingAngle) || 1;
    const tailLen = 0.16;
    const tailA = clamp(this.movingAngle - dir * tailLen, minA, maxA);
    const tailStart = Math.min(tailA, this.movingAngle);
    const tailEnd = Math.max(tailA, this.movingAngle);
    const pointerColor = isFever ? "#a8f0ff" : sweet ? "#ffffff" : "#ffe066";
    const pointerGlow = isFever ? "#00b4d8" : sweet ? "#ffd60a" : "#ff9f1c";

    if (Math.abs(tailEnd - tailStart) > 0.01) {
      ctx.save();
      ctx.strokeStyle = isFever ? "rgba(168, 240, 255, 0.55)" : "rgba(255, 224, 102, 0.62)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(HERO_X, HERO_Y, R, tailStart, tailEnd);
      ctx.stroke();
      ctx.restore();
    }

    // Sleek outward radial tick linking the moving orb directly to the chopstick tip
    const pTickX = HERO_X + Math.cos(this.movingAngle) * (R + 16);
    const pTickY = HERO_Y + Math.sin(this.movingAngle) * (R + 16);
    ctx.save();
    ctx.shadowColor = pointerGlow;
    ctx.shadowBlur = sweet || isFever ? 16 : 9;
    ctx.strokeStyle = pointerColor;
    ctx.lineWidth = sweet ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(orbX, orbY);
    ctx.lineTo(pTickX, pTickY);
    ctx.stroke();

    // Luminous moving golden orb
    ctx.fillStyle = pointerColor;
    ctx.beginPath();
    ctx.arc(orbX, orbY, sweet ? 9.5 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5. Subtle off-dish first-time hint below the lower arc tip
    if (!this.hasPerfectBite && this.currentDishIndex === 0 && !isSoft) {
      const hintX = HERO_X + Math.cos(maxA) * R + 28;
      const hintY = HERO_Y + Math.sin(maxA) * R + 22;
      ctx.font = "800 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = sweet ? "#ffffff" : "#ffe066";
      ctx.strokeStyle = "#3a1909";
      ctx.lineWidth = 4;
      const hint = sweet ? "✨ 就现在!" : "✨ 重合=超大口";
      ctx.strokeText(hint, hintX, hintY);
      ctx.fillText(hint, hintX, hintY);
    }

    // 6. Coincidence hit burst right on the arc (never covering the food!)
    if (this.coincidenceFlash > 0) {
      const f = this.coincidenceFlash;
      const fx = HERO_X + Math.cos(this.coincidenceFlashAngle) * R;
      const fy = HERO_Y + Math.sin(this.coincidenceFlashAngle) * R;
      ctx.save();
      ctx.globalAlpha = f;

      // Bright flash arc across the sweet zone
      ctx.strokeStyle = "#fff9d6";
      ctx.lineWidth = 14 * f;
      ctx.beginPath();
      ctx.arc(
        HERO_X,
        HERO_Y,
        R,
        Math.max(minA, this.coincidenceFlashAngle - halfA),
        Math.min(maxA, this.coincidenceFlashAngle + halfA)
      );
      ctx.stroke();

      // Expanding golden ring + blooming star
      const ringR = 12 + (1 - f) * 58;
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 4.5 * f;
      ctx.beginPath();
      ctx.arc(fx, fy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      this._drawFourPointStar(ctx, fx, fy, 18 + (1 - f) * 18, "#ffffff");
      ctx.restore();
    }

    ctx.restore();
  }

  _drawDiamond(ctx, x, y, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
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
    // Right-side dynamic POV hand hovering cleanly outside the golden arc, lunging inward on bite!
    const bobX = Math.sin(this.time * 2.2) * 2.5;
    const bobY = Math.cos(this.time * 2.2) * 3;
    const lungeDist = this.pawLunge * (this.pawLungeBig > 0 ? 104 : 52);
    const tipR = GOLD_ARC_R + 14 - lungeDist;
    const tipTargetX = HERO_X + Math.cos(this.movingAngle) * tipR + bobX;
    const tipTargetY = HERO_Y + Math.sin(this.movingAngle) * tipR + bobY;
    const wristTilt = this.movingAngle * 0.36;

    ctx.save();
    if (this.pawSkin === "taotie" && this.images.paw_taotie) {
      const img = this.images.paw_taotie;
      const h = 176;
      const w = (img.width / img.height) * h;
      const rot = -0.90 + wristTilt - this.pawLunge * 0.14;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      // Local chopstick tip inside scaled drawn image coordinates (0.88x of h=200)
      const localTipX = -75;
      const localTipY = -105;
      const rotTipX = localTipX * cosR - localTipY * sinR;
      const rotTipY = localTipX * sinR + localTipY * cosR;
      const baseX = tipTargetX - rotTipX;
      const baseY = tipTargetY - rotTipY;

      ctx.translate(baseX, baseY);
      ctx.rotate(rot);
      ctx.shadowColor = "rgba(18, 8, 3, 0.35)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
      ctx.drawImage(img, -w * 0.50, -h * 0.62, w, h);
    } else {
      // Unlocked Round 2 Skin: Anime Chef White Glove oriented from the right edge pointing left
      const rot = wristTilt - this.pawLunge * 0.10;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const localTipX = -108;
      const localTipY = -36;
      const rotTipX = localTipX * cosR - localTipY * sinR;
      const rotTipY = localTipX * sinR + localTipY * cosR;
      ctx.translate(tipTargetX - rotTipX, tipTargetY - rotTipY);
      ctx.rotate(rot);
      this._drawChefWhiteGlove(ctx);
    }
    ctx.restore();
  }

  _drawChefWhiteGlove(ctx) {
    ctx.save();
    // Wooden chopsticks extending horizontally left toward the moving golden arc pointer
    ctx.strokeStyle = "#b8742a";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(18, -28);
    ctx.lineTo(-110, -44);
    ctx.moveTo(22, -14);
    ctx.lineTo(-106, -28);
    ctx.stroke();

    // Gold chopstick tips meeting the golden pointer
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-82, -41);
    ctx.lineTo(-110, -44);
    ctx.moveTo(-78, -30);
    ctx.lineTo(-106, -28);
    ctx.stroke();

    // Crisp proportional anime chef cuff (navy & gold trim)
    ctx.fillStyle = "#1f2b3e";
    ctx.strokeStyle = "#101622";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(30, -36, 84, 66, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f4c95d";
    ctx.fillRect(34, -34, 9, 62);

    // Crisp white chef glove hand
    ctx.fillStyle = "#fffdf8";
    ctx.strokeStyle = "#4b3832";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(2, -10, 40, 35, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Curled fingers gripping chopsticks
    [-20, -9, 3].forEach((fy, i) => {
      ctx.beginPath();
      ctx.ellipse(-24 + i * 6, fy, 15, 10, -0.18, 0, Math.PI * 2);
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

  getLogicalPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }
}
