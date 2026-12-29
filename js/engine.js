// 60fps Dual-Camera (Table ↔ Macro Close-Up) Photorealistic Food Biting Engine
// Pure food-as-hero tactile ASMR renderer:
//   - Persistent real-time bite state across all 5 dishes (seamless Table ↔ Close-Up sync)
//   - Sub-10ms dirty-rect 3D cross-section updates via biteRenderer.js
//   - Continuous 3D glossy drips, elastic cheese/vermicelli pull strands, real-cropped crumb sprites
//   - Delicate rising warm steam tightly anchored to freshly bitten hot cross-sections (OFF for cold tanghulu)
//   - Zero legacy cartoon clutter (no paws/gloves, no rhythm line, no banter/SFX popups, no sauce dock)

import { DISHES } from "../data/gameData.js";
import {
  WORK_SIZE,
  SCALE,
  createDishState,
  resetDishState,
  performBiteOnDish,
  isPointOnRemainingFood,
  stampOilDroplet,
} from "./biteRenderer.js";

export const LOGICAL_W = 540;
export const LOGICAL_H = 960;

const ZOOM_DURATION = 0.32; // 320ms easeOutCubic Table ↔ Close-Up camera glide
const DRAG_TAP_THRESHOLD = 16; // <16 logical px = clean single tap bite
const DRAG_SNAP_DIST = 66;     // >=66 logical px = elastic cheese/noodle tear snap!
const DRAG_RELEASE_TEAR = 24;  // 24..65px drag release = medium tear bite

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export class FeastEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.logicalW = LOGICAL_W;
    this.logicalH = LOGICAL_H;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = LOGICAL_W * this.dpr;
    this.canvas.height = LOGICAL_H * this.dpr;

    // Asset cache & pre-baked shallow-DoF background copy
    this.images = {};
    this.bgBlurCanvas = null;
    this.assetsReady = false;

    // Persistent 5-dish bite states
    this.dishStates = [];

    // Camera state (Table Overview ↔ Macro Close-Up)
    this.cameraMode = "table"; // "table" | "closeup"
    this.activeDishIndex = -1; // -1 on table, 0..4 when zoomed in or transitioning back
    this.zoomT = 0;            // 0 = full table, 1 = full closeup
    this._zoomFrom = 0;
    this._zoomTo = 0;
    this._zoomElapsed = ZOOM_DURATION;

    // Readable/Writable gameplay visual mirrors (synced by main.js)
    this.showSafeZones = false;
    this.heat = 0;             // 0..100
    this.feverTimeLeft = 0;    // seconds
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0; // 0..1
    this.clearedCount = 0;
    this.skewerCount = 0;
    this.totalBites = 0;

    // 60fps tactile physics & atmosphere state
    this.time = 0;
    this.shakeTime = 0;
    this.shakeDur = 0.12;
    this.shakeMag = 0;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    this.feverFlash = 0;
    this.spicyFlash = 0;
    this.victoryGlow = 0;
    this.packUpDim = 0;

    // Interactive finger-drag pull state
    this._drag = {
      active: false,
      dishIndex: -1,
      startLogX: 0,
      startLogY: 0,
      curLogX: 0,
      curLogY: 0,
      prevLogX: 0,
      prevLogY: 0,
      anchorWorkX: 0,
      anchorWorkY: 0,
      maxDist: 0,
      didSnap: false,
      strands: [],
    };

    // 60fps particle & steam pools
    this.particles = [];
    this.steamWisps = [];
    this._seedSteamWisps();
  }

  // ===========================================================================
  // Asset Loading & Reset
  // ===========================================================================

  async loadAssets() {
    const entries = [
      ["bg_table", "assets/bg_table.webp"],
      ["prop_cola", "assets/prop_cola.webp"],
      ...DISHES.map((d) => [`dish_${d.id}`, d.asset]),
      ...DISHES.map((d) => [`inner_${d.id}`, d.innerAsset]),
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

    this._bakeSoftBgTable();

    this.dishStates = DISHES.map((dish, idx) => {
      const dishImg = this.images[`dish_${dish.id}`];
      const innerImg = this.images[`inner_${dish.id}`];
      if (!dishImg || !innerImg) return null;
      return createDishState(dish, idx, dishImg, innerImg);
    });

    this.assetsReady = true;
    this.resetVisuals();
  }

  // Pre-bake a downsampled optical shallow-DoF version of bg_table.webp once (0ms blur cost at 60fps!)
  _bakeSoftBgTable() {
    const bg = this.images.bg_table;
    if (!bg) return;
    const sw = 180;
    const sh = 320;
    const c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // Match the 1.18x upper-left warm sunlit crop from ui_closeup_mockup.png
    const zoom = 1.18;
    const cw = bg.width / zoom;
    const ch = bg.height / zoom;
    const cx = (bg.width - cw) * 0.46;
    const cy = (bg.height - ch) * 0.44;
    ctx.drawImage(bg, cx, cy, cw, ch, 0, 0, sw, sh);
    // Second soft resample pass for dreamy macro lens bokeh
    const c2 = document.createElement("canvas");
    c2.width = 110;
    c2.height = 196;
    const ctx2 = c2.getContext("2d");
    ctx2.imageSmoothingEnabled = true;
    ctx2.drawImage(c, 0, 0, 110, 196);
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(c2, 0, 0, sw, sh);
    this.bgBlurCanvas = c;
  }

  resetVisuals() {
    this.cameraMode = "table";
    this.activeDishIndex = -1;
    this.zoomT = 0;
    this._zoomFrom = 0;
    this._zoomTo = 0;
    this._zoomElapsed = ZOOM_DURATION;

    this.heat = 0;
    this.feverTimeLeft = 0;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0;
    this.clearedCount = 0;
    this.skewerCount = 0;
    this.totalBites = 0;

    this.shakeTime = 0;
    this.shakeMag = 0;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    this.feverFlash = 0;
    this.spicyFlash = 0;
    this.victoryGlow = 0;
    this.packUpDim = 0;
    this._drag.active = false;
    this._drag.strands = [];
    this.particles = [];

    for (const ds of this.dishStates) {
      if (ds) resetDishState(ds);
    }
    this._seedSteamWisps();
  }

  // ===========================================================================
  // Coordinate Mapping & Camera Navigation
  // ===========================================================================

  getLogicalPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: LOGICAL_W * 0.5, y: LOGICAL_H * 0.5 };
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  _getDishTransform(dishIndex) {
    const dish = DISHES[dishIndex];
    const tl = dish.tableLayout;
    const cl = dish.closeupLayout;

    if (dishIndex === this.activeDishIndex && this.zoomT > 0.0001) {
      const t = this.zoomT;
      const cx = lerp(tl.cx, cl.cx, t) + this.dishTugX * t;
      const cy = lerp(tl.cy, cl.cy, t) + this.dishTugY * t;
      const drawSize = lerp(tl.drawSize, cl.drawSize, t) * lerp(1, this.dishScaleSpring, t);
      const rotDeg = lerp(tl.rotDeg, cl.rotDeg, t);
      return {
        cx,
        cy,
        drawSize,
        rotRad: (rotDeg * Math.PI) / 180,
        alpha: 1,
        shadowScale: lerp(0.82, 1.32, t),
      };
    }

    // Non-selected dishes gently drift outward and fade away during close-up push-in
    let dx = 0;
    let dy = 0;
    if (this.activeDishIndex >= 0 && this.zoomT > 0.001) {
      const sel = DISHES[this.activeDishIndex].tableLayout;
      const vx = tl.cx - sel.cx;
      const vy = tl.cy - sel.cy;
      const l = Math.hypot(vx, vy) || 1;
      dx = (vx / l) * 76 * this.zoomT;
      dy = (vy / l) * 76 * this.zoomT;
    }

    return {
      cx: tl.cx + dx,
      cy: tl.cy + dy,
      drawSize: tl.drawSize * (1 + 0.12 * this.zoomT),
      rotRad: (tl.rotDeg * Math.PI) / 180,
      alpha: clamp(1 - this.zoomT * 1.65, 0, 1),
      shadowScale: 0.82,
    };
  }

  _logicalToWork(dishIndex, lx, ly) {
    const tf = this._getDishTransform(dishIndex);
    const dx = lx - tf.cx;
    const dy = ly - tf.cy;
    const cos = Math.cos(-tf.rotRad);
    const sin = Math.sin(-tf.rotRad);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    const invS = WORK_SIZE / tf.drawSize;
    return {
      x: rx * invS + WORK_SIZE * 0.5,
      y: ry * invS + WORK_SIZE * 0.5,
    };
  }

  _workToLogical(dishIndex, wx, wy) {
    const tf = this._getDishTransform(dishIndex);
    const sx = ((wx - WORK_SIZE * 0.5) / WORK_SIZE) * tf.drawSize;
    const sy = ((wy - WORK_SIZE * 0.5) / WORK_SIZE) * tf.drawSize;
    const cos = Math.cos(tf.rotRad);
    const sin = Math.sin(tf.rotRad);
    return {
      x: tf.cx + sx * cos - sy * sin,
      y: tf.cy + sx * sin + sy * cos,
    };
  }

  hitTestTableDish(clientX, clientY) {
    if (this.cameraMode !== "table" || this.zoomT > 0.35 || !this.assetsReady) return null;
    const pt = this.getLogicalPoint(clientX, clientY);

    let bestIdx = -1;
    let bestNormD = Infinity;

    for (let i = 0; i < DISHES.length; i++) {
      const dish = DISHES[i];
      const tl = dish.tableLayout;
      // Include both dish body AND its name pill right beneath it as one intuitive tap target!
      const dishCenterY = tl.cy + 10;
      const dx = (pt.x - tl.cx) / (tl.hitRx + 8);
      const dy = (pt.y - dishCenterY) / (tl.hitRy + 16);
      const normD = Math.hypot(dx, dy);
      if (normD <= 1.05 && normD < bestNormD) {
        bestNormD = normD;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) return null;
    const ds = this.dishStates[bestIdx];
    return {
      index: bestIdx,
      dish: DISHES[bestIdx],
      cleared: Boolean(ds?.cleared),
    };
  }

  enterCloseup(dishIndex, { allowCleared = false } = {}) {
    if (dishIndex < 0 || dishIndex >= DISHES.length || !this.assetsReady) return false;
    const ds = this.dishStates[dishIndex];
    if (!ds) return false;
    if (ds.cleared && !allowCleared) return false;

    this.activeDishIndex = dishIndex;
    this.cameraMode = "closeup";
    this._zoomFrom = this.zoomT;
    this._zoomTo = 1;
    this._zoomElapsed = 0;
    this._drag.active = false;
    this._drag.strands = [];
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    return true;
  }

  returnToTable() {
    if (this.cameraMode === "table" && this._zoomTo === 0) return;
    this.cameraMode = "table";
    this._zoomFrom = this.zoomT;
    this._zoomTo = 0;
    this._zoomElapsed = 0;
    this._drag.active = false;
    this._drag.strands = [];
    this.dishTugX = 0;
    this.dishTugY = 0;
  }

  // ===========================================================================
  // Core Biting & Interactive Drag-to-Tear API
  // ===========================================================================

  biteAt(clientX, clientY, { isFever = false, scaleMult = 1.0 } = {}) {
    if (this.cameraMode !== "closeup" || this.activeDishIndex < 0 || !this.assetsReady) return null;
    const idx = this.activeDishIndex;
    const ds = this.dishStates[idx];
    const dish = DISHES[idx];
    if (!ds || ds.cleared) return null;

    const pt = this.getLogicalPoint(clientX, clientY);
    return this._executeLogicalBite(idx, pt.x, pt.y, { isFever, scaleMult });
  }

  _executeLogicalBite(dishIndex, lx, ly, { isFever = false, scaleMult = 1.0 } = {}) {
    const ds = this.dishStates[dishIndex];
    const dish = DISHES[dishIndex];
    if (!ds || ds.cleared) return null;

    const wk = this._logicalToWork(dishIndex, lx, ly);
    const res = performBiteOnDish(ds, wk.x, wk.y, { isFever, scaleMult });
    if (!res || !res.hit) return null;

    this.totalBites += 1;
    this.skewerCount = this._computeSkewerCount();
    if (res.justCleared) {
      this.clearedCount = this.dishStates.filter((s) => s && s.cleared).length;
    }

    // Soft organic physical rebound + tactile micro-shake!
    this.dishScaleSpring = res.justCleared ? 1.06 : isFever ? 1.055 : 1.042;
    this.dishScaleVel = 0;
    this.shakeDur = res.justCleared ? 0.16 : isFever ? 0.13 : 0.095;
    this.shakeTime = this.shakeDur;
    this.shakeMag = res.justCleared ? 5.2 : isFever ? 4.4 : 2.8;

    const worldPt = this._workToLogical(dishIndex, res.impactX, res.impactY);
    this._spawnBiteParticles(ds, worldPt.x, worldPt.y, isFever, res.justCleared);

    return {
      hit: true,
      dishIndex,
      dishId: dish.id,
      soundProfile: dish.soundProfile,
      stage: res.stage,
      bitesOnDish: ds.bites,
      remainingRatio: ds.remainingRatio,
      progress: clamp(1 - ds.remainingRatio, 0, 1),
      justCleared: res.justCleared,
      allCleared: this.isAllCleared(),
      skewerExposed: res.skewerExposed,
      isFirstBiteOnDish: ds.bites === 1,
      worldX: worldPt.x,
      worldY: worldPt.y,
    };
  }

  startDrag(clientX, clientY) {
    if (this.cameraMode !== "closeup" || this.activeDishIndex < 0 || !this.assetsReady) return null;
    const idx = this.activeDishIndex;
    const ds = this.dishStates[idx];
    const dish = DISHES[idx];
    if (!ds || ds.cleared) return null;

    const pt = this.getLogicalPoint(clientX, clientY);
    const wk = this._logicalToWork(idx, pt.x, pt.y);
    const onFood = isPointOnRemainingFood(ds, wk.x, wk.y, 44);

    this._drag.active = true;
    this._drag.dishIndex = idx;
    this._drag.startLogX = pt.x;
    this._drag.startLogY = pt.y;
    this._drag.curLogX = pt.x;
    this._drag.curLogY = pt.y;
    this._drag.prevLogX = pt.x;
    this._drag.prevLogY = pt.y;
    this._drag.anchorWorkX = clamp(wk.x, 16, WORK_SIZE - 16);
    this._drag.anchorWorkY = clamp(wk.y, 16, WORK_SIZE - 16);
    this._drag.maxDist = 0;
    this._drag.didSnap = false;
    this._drag.strands = [];

    if (onFood && dish.hasPullStrands) {
      const count = dish.id === "coldnoodle" ? 5 : dish.id === "squid" ? 4 : 3;
      for (let i = 0; i < count; i++) {
        this._drag.strands.push({
          offX: (Math.random() - 0.5) * 26,
          offY: (Math.random() - 0.5) * 26,
          tipOffX: (Math.random() - 0.5) * 14,
          tipOffY: (Math.random() - 0.5) * 14,
          thickness: dish.id === "squid" ? 2.2 + Math.random() * 1.4 : 3.2 + Math.random() * 2.8,
          sagFactor: 0.14 + Math.random() * 0.18,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    return {
      active: true,
      dishIndex: idx,
      soundProfile: dish.soundProfile,
    };
  }

  moveDrag(clientX, clientY, { isFever = false } = {}) {
    const d = this._drag;
    if (!d.active || this.cameraMode !== "closeup" || d.dishIndex !== this.activeDishIndex) {
      return { dragging: false, pullDist: 0, snapped: false, biteResult: null, soundProfile: "", speed: 0 };
    }

    const idx = d.dishIndex;
    const dish = DISHES[idx];
    const ds = this.dishStates[idx];
    if (!ds || ds.cleared) {
      d.active = false;
      d.strands = [];
      return { dragging: false, pullDist: 0, snapped: false, biteResult: null, soundProfile: dish.soundProfile, speed: 0 };
    }

    const pt = this.getLogicalPoint(clientX, clientY);
    const stepSpeed = Math.hypot(pt.x - d.curLogX, pt.y - d.curLogY);
    d.prevLogX = d.curLogX;
    d.prevLogY = d.curLogY;
    d.curLogX = pt.x;
    d.curLogY = pt.y;

    const pullDist = Math.hypot(pt.x - d.startLogX, pt.y - d.startLogY);
    if (pullDist > d.maxDist) d.maxDist = pullDist;

    // Gentle elastic tug toward player's finger so food feels warm & plush!
    const pullCap = Math.min(1, pullDist / DRAG_SNAP_DIST);
    if (pullDist > 4) {
      const ux = (pt.x - d.startLogX) / pullDist;
      const uy = (pt.y - d.startLogY) / pullDist;
      this.dishTugX = ux * 5.2 * pullCap;
      this.dishTugY = uy * 5.2 * pullCap;
    }

    // Auto-snap tear bite when stretched past DRAG_SNAP_DIST!
    if (pullDist >= DRAG_SNAP_DIST) {
      d.didSnap = true;
      // Spawn elastic recoiling cheese/oil droplets along snapped strands!
      if (d.strands.length > 0) {
        this._spawnSnapDroplets(dish, d.startLogX, d.startLogY, pt.x, pt.y);
      }

      // Bite cleanly right where the tear originated!
      const biteResult = this._executeLogicalBite(idx, d.startLogX, d.startLogY, {
        isFever,
        scaleMult: 1.08,
      });

      // Reset anchor for seamless continuous tearing if finger keeps moving!
      d.startLogX = pt.x;
      d.startLogY = pt.y;
      const wk = this._logicalToWork(idx, pt.x, pt.y);
      d.anchorWorkX = clamp(wk.x, 16, WORK_SIZE - 16);
      d.anchorWorkY = clamp(wk.y, 16, WORK_SIZE - 16);
      this.dishTugX = 0;
      this.dishTugY = 0;
      if (ds.cleared) {
        d.active = false;
        d.strands = [];
      }

      return {
        dragging: true,
        pullDist,
        snapped: true,
        biteResult,
        soundProfile: dish.soundProfile,
        speed: clamp(stepSpeed / 12, 0.4, 2.2),
      };
    }

    return {
      dragging: true,
      pullDist,
      snapped: false,
      biteResult: null,
      soundProfile: dish.soundProfile,
      speed: clamp(stepSpeed / 12, 0.2, 2.0),
    };
  }

  endDrag(clientX, clientY, { isFever = false } = {}) {
    const d = this._drag;
    if (!d.active) {
      return { wasDrag: false, biteResult: null };
    }

    const idx = d.dishIndex;
    const dish = DISHES[idx];
    const maxDist = d.maxDist;
    const didSnap = d.didSnap;
    const startX = d.startLogX;
    const startY = d.startLogY;
    const curX = d.curLogX;
    const curY = d.curLogY;
    const hadStrands = d.strands.length > 0;

    d.active = false;
    d.strands = [];
    this.dishTugX = 0;
    this.dishTugY = 0;

    // Short tap (< 16px) -> let main.js invoke crisp biteAt()!
    if (!didSnap && maxDist < DRAG_TAP_THRESHOLD) {
      return { wasDrag: false, biteResult: null };
    }

    // Medium drag released without auto-snap -> trigger one satisfying tear-release bite!
    if (!didSnap && maxDist >= DRAG_RELEASE_TEAR && this.cameraMode === "closeup" && idx === this.activeDishIndex) {
      if (hadStrands) {
        this._spawnSnapDroplets(dish, startX, startY, curX, curY);
      }
      const biteResult = this._executeLogicalBite(idx, startX, startY, {
        isFever,
        scaleMult: 0.98,
      });
      return { wasDrag: true, biteResult };
    }

    return { wasDrag: true, biteResult: null };
  }

  // ===========================================================================
  // Special Atmospheric Triggers & State Queries
  // ===========================================================================

  triggerFeverVisual() {
    this.feverFlash = 1.0;
    this.shakeDur = 0.22;
    this.shakeTime = 0.22;
    this.shakeMag = 5.5;

    // Burst crisp carbonated ice bubbles from lower-right cola area upward
    for (let i = 0; i < 32; i++) {
      const fromCola = i < 18;
      this.particles.push({
        kind: i % 3 === 0 ? "iceCrystal" : "bubble",
        x: fromCola ? 395 + (Math.random() - 0.5) * 75 : Math.random() * LOGICAL_W,
        y: fromCola ? 740 + (Math.random() - 0.5) * 55 : LOGICAL_H * 0.85 - Math.random() * 240,
        vx: (Math.random() - 0.5) * 110,
        vy: -220 - Math.random() * 290,
        gravity: -45,
        size: 3.5 + Math.random() * 6.5,
        alpha: 0.9,
        life: 0.65 + Math.random() * 0.55,
        maxLife: 1.2,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 5,
      });
    }
  }

  triggerSpicyPuff() {
    this.spicyFlash = 1.0;
    this.shakeDur = 0.24;
    this.shakeTime = 0.24;
    this.shakeMag = 6.2;
  }

  triggerPackUpReveal() {
    this.packUpDim = 0.01;
    this.returnToTable();
  }

  triggerVictoryReveal() {
    this.victoryGlow = 1.0;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const spd = 85 + Math.random() * 140;
      this.particles.push({
        kind: "goldSpark",
        x: LOGICAL_W * 0.5,
        y: LOGICAL_H * 0.46,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 50,
        gravity: 160,
        size: 3.5 + Math.random() * 4.5,
        alpha: 0.95,
        life: 0.7 + Math.random() * 0.35,
        maxLife: 1.05,
        rot: Math.random() * Math.PI,
        vrot: 6,
      });
    }
  }

  _computeSkewerCount() {
    let total = 0;
    for (let i = 0; i < this.dishStates.length; i++) {
      const ds = this.dishStates[i];
      if (!ds) continue;
      if (ds.skewerStates) {
        for (const sk of ds.skewerStates) {
          if (sk.cleared) total++;
        }
      } else if (ds.cfg.mode === "tanghulu" && ds.cleared) {
        total++;
      }
    }
    return total;
  }

  getDishState(idx) {
    const dish = DISHES[idx];
    const ds = this.dishStates[idx];
    if (!dish) return null;
    const rem = ds ? ds.remainingRatio : 1;
    return {
      index: idx,
      id: dish.id,
      name: dish.name,
      shortName: dish.shortName,
      shortTag: dish.shortTag,
      closeupHint: dish.closeupHint,
      finishQuote: dish.finishQuote,
      soundProfile: dish.soundProfile,
      bites: ds ? ds.bites : 0,
      remainingRatio: rem,
      progress: clamp(1 - rem, 0, 1),
      cleared: Boolean(ds?.cleared),
      started: Boolean(ds && ds.bites > 0),
    };
  }

  getAllDishStates() {
    return DISHES.map((_, idx) => this.getDishState(idx));
  }

  isAllCleared() {
    return this.dishStates.length === DISHES.length && this.dishStates.every((ds) => ds && ds.cleared);
  }

  getClearedCount() {
    return this.dishStates.filter((ds) => ds && ds.cleared).length;
  }

  // ===========================================================================
  // Particle & Steam Spawners
  // ===========================================================================

  _seedSteamWisps() {
    this.steamWisps = [];
    for (let i = 0; i < 18; i++) {
      this.steamWisps.push({
        t: Math.random(),
        speed: 0.24 + Math.random() * 0.18,
        seed: Math.random() * Math.PI * 2,
        amp: 7 + Math.random() * 10,
        freq: 1.3 + Math.random() * 0.8,
        width: 11 + Math.random() * 12,
        height: 82 + Math.random() * 58,
        dishHint: i % 4, // Hot dishes: 0, 1, 2, 3 (never 4=tanghulu!)
        anchorIdx: i,
      });
    }
  }

  _spawnBiteParticles(dishState, wx, wy, isFever, isFinal) {
    const dish = dishState.dishDef;
    const cfg = dishState.cfg;

    // 1. Tanghulu faceted amber sugar-glass shards!
    if (cfg.mode === "tanghulu") {
      const count = isFinal ? 22 : isFever ? 18 : 13;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * (isFinal ? 260 : 195);
        const rad = 3.5 + Math.random() * 6.5;
        const nv = 3 + ((Math.random() * 3) | 0);
        const poly = [];
        for (let v = 0; v < nv; v++) {
          const a = (v / nv) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
          const r = rad * (0.45 + Math.random() * 0.6);
          poly.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        this.particles.push({
          kind: "glassShard",
          poly,
          x: wx + (Math.random() - 0.5) * 26,
          y: wy + (Math.random() - 0.5) * 26,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 95,
          gravity: 520,
          alpha: 0.92,
          life: 0.48 + Math.random() * 0.34,
          maxLife: 0.82,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          tint: i % 3 === 0 ? "rgba(255, 244, 198, 0.78)" : "rgba(244, 174, 58, 0.68)",
        });
      }
    } else if (dishState.crumbChips && dishState.crumbChips.length > 0) {
      // 2. Real-cropped polygonal crumb sprites directly from dish_*.webp!
      const count = isFinal ? 20 : isFever ? 16 : 11;
      for (let i = 0; i < count; i++) {
        const chip = dishState.crumbChips[(Math.random() * dishState.crumbChips.length) | 0];
        const ang = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * (isFinal ? 225 : 175);
        this.particles.push({
          kind: "crumbChip",
          chip,
          scale: 0.78 + Math.random() * 0.62,
          x: wx + (Math.random() - 0.5) * 30,
          y: wy + (Math.random() - 0.5) * 30,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          gravity: 560,
          alpha: 1,
          life: 0.42 + Math.random() * 0.34,
          maxLife: 0.76,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 13,
        });
      }
    }

    // 3. Subtle glossy warm oil / molten cheese micro-droplets
    const dropCount = isFever ? 7 : 4;
    const dropColor = cfg.dripBody || "rgba(232, 134, 34, 0.85)";
    for (let i = 0; i < dropCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 145;
      this.particles.push({
        kind: "oilDrop",
        color: dropColor,
        x: wx + (Math.random() - 0.5) * 20,
        y: wy + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 70,
        gravity: 480,
        size: 2.5 + Math.random() * 3.4,
        alpha: 0.92,
        life: 0.36 + Math.random() * 0.28,
        maxLife: 0.64,
        rot: 0,
        vrot: 0,
      });
    }

    // 4. Subtle cool FEVER ice crystals (zero cartoon noise)
    if (isFever) {
      for (let i = 0; i < 6; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 160;
        this.particles.push({
          kind: "iceCrystal",
          x: wx + (Math.random() - 0.5) * 24,
          y: wy + (Math.random() - 0.5) * 24,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 105,
          gravity: 190,
          size: 3.5 + Math.random() * 4.2,
          alpha: 0.88,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 9,
        });
      }
    }
  }

  _spawnSnapDroplets(dish, x0, y0, x1, y1) {
    const col = dish.biteCfg.strandColor || "rgba(255, 200, 56, 0.9)";
    for (let i = 0; i < 8; i++) {
      const t = 0.15 + (i / 8) * 0.75;
      const px = lerp(x0, x1, t) + (Math.random() - 0.5) * 10;
      const py = lerp(y0, y1, t) + (Math.random() - 0.5) * 10;
      this.particles.push({
        kind: "oilDrop",
        color: col,
        x: px,
        y: py,
        vx: (x0 - x1) * 1.4 + (Math.random() - 0.5) * 85,
        vy: (y0 - y1) * 1.4 - 55 + (Math.random() - 0.5) * 65,
        gravity: 480,
        size: 2.6 + Math.random() * 3.0,
        alpha: 0.92,
        life: 0.34 + Math.random() * 0.24,
        maxLife: 0.58,
        rot: 0,
        vrot: 0,
      });
    }
  }

  // ===========================================================================
  // 60fps Update Loop
  // ===========================================================================

  update(dt) {
    const d = Math.min(0.05, Math.max(0, dt));
    this.time += d;

    // 1. Camera zoom glide (320ms easeOutCubic)
    if (this._zoomElapsed < ZOOM_DURATION) {
      this._zoomElapsed = Math.min(ZOOM_DURATION, this._zoomElapsed + d);
      const e = easeOutCubic(this._zoomElapsed / ZOOM_DURATION);
      this.zoomT = lerp(this._zoomFrom, this._zoomTo, e);
      if (this._zoomElapsed >= ZOOM_DURATION && this._zoomTo === 0) {
        this.activeDishIndex = -1;
      }
    }

    // 2. Soft damped spring bounce on food bite
    const springForce = (1 - this.dishScaleSpring) * 195;
    this.dishScaleVel = (this.dishScaleVel + springForce * d) * Math.exp(-14 * d);
    this.dishScaleSpring += this.dishScaleVel * d;
    if (!this._drag.active) {
      const decay = Math.exp(-16 * d);
      this.dishTugX *= decay;
      this.dishTugY *= decay;
    }

    // 3. Micro screen shake & subtle ambient flashes
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - d);
    if (this.feverFlash > 0) this.feverFlash = Math.max(0, this.feverFlash - d * 2.0);
    if (this.spicyFlash > 0) this.spicyFlash = Math.max(0, this.spicyFlash - d * 2.4);
    if (this.victoryGlow > 0) this.victoryGlow = Math.max(0, this.victoryGlow - d * 0.55);
    if (this.packUpDim > 0) this.packUpDim = Math.min(1, this.packUpDim + d * 1.4);

    // 4. Cola hold carbonated fizz micro-bubbles
    if (this.isHoldingCola && Math.random() < 0.65) {
      this.particles.push({
        kind: "bubble",
        x: 415 + (Math.random() - 0.5) * 44,
        y: 718 + (Math.random() - 0.5) * 24,
        vx: (Math.random() - 0.5) * 35,
        vy: -135 - Math.random() * 145,
        gravity: -40,
        size: 2.5 + Math.random() * 4.5,
        alpha: 0.85,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        rot: 0,
        vrot: 0,
      });
    }

    // 5. Gentle FEVER floating frost sparkles around perimeter
    if (this.feverTimeLeft > 0 && Math.random() < 0.22) {
      const onSide = Math.random() < 0.7;
      this.particles.push({
        kind: "iceCrystal",
        x: onSide ? (Math.random() < 0.5 ? 18 + Math.random() * 48 : LOGICAL_W - 18 - Math.random() * 48) : Math.random() * LOGICAL_W,
        y: LOGICAL_H * 0.84,
        vx: (Math.random() - 0.5) * 28,
        vy: -95 - Math.random() * 110,
        gravity: -15,
        size: 2.8 + Math.random() * 3.5,
        alpha: 0.75,
        life: 0.9 + Math.random() * 0.6,
        maxLife: 1.5,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 4,
      });
    }

    // 6. Update slow viscous 3D drips & elastic cheese strands on active dishes
    for (let i = 0; i < this.dishStates.length; i++) {
      const ds = this.dishStates[i];
      if (!ds || ds.cleared) continue;

      for (let j = ds.drips.length - 1; j >= 0; j--) {
        const dr = ds.drips[j];
        const rem = dr.targetLen - dr.len;
        if (rem > 0.25) {
          // Viscous gravity creep: starts gently, eases smoothly as bulb reaches table!
          dr.len += Math.min(rem, dr.speed * (0.28 + 0.72 * (rem / dr.targetLen)) * d);
        } else if (!dr.stained) {
          dr.stained = true;
          const tipX = dr.x + dr.nx * dr.len;
          const tipY = dr.y + dr.ny * dr.len;
          stampOilDroplet(ds, tipX, tipY, dr.width * 1.15);
        }
      }

      // Prune strands whose endpoints got eaten by later bites & animate gentle sag
      for (let j = ds.strands.length - 1; j >= 0; j--) {
        const st = ds.strands[j];
        st.age += d;
        const i1 = clamp(st.y1 | 0, 0, WORK_SIZE - 1) * WORK_SIZE + clamp(st.x1 | 0, 0, WORK_SIZE - 1);
        const i2 = clamp(st.y2 | 0, 0, WORK_SIZE - 1) * WORK_SIZE + clamp(st.x2 | 0, 0, WORK_SIZE - 1);
        if (ds.remainAlpha[i1] < 0.15 || ds.remainAlpha[i2] < 0.15 || st.age > 26) {
          ds.strands.splice(j, 1);
        }
      }
    }

    // 7. Update flying particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= d;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * d;
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.rot += p.vrot * d;
      p.alpha = clamp(p.life / (p.maxLife * 0.45), 0, 1);
    }

    // 8. Advance delicate rising steam wisps
    for (let i = 0; i < this.steamWisps.length; i++) {
      const sw = this.steamWisps[i];
      sw.t += sw.speed * d;
      if (sw.t >= 1) {
        sw.t -= 1;
        sw.seed = Math.random() * Math.PI * 2;
      }
    }
  }

  // ===========================================================================
  // 60fps GPU-Accelerated Render Pipeline
  // ===========================================================================

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Subtle micro-shake on bite impact
    if (this.shakeTime > 0 && this.shakeMag > 0) {
      const ratio = this.shakeTime / (this.shakeDur || 0.1);
      const amp = this.shakeMag * ratio * ratio;
      ctx.translate((Math.random() - 0.5) * 2 * amp, (Math.random() - 0.5) * 2 * amp);
    }

    // 1. Rustic sunlit walnut table background (smooth 1.0 -> 1.18 optical push-in + subtle shallow DoF + cinema vignette)
    this._renderBackground(ctx);

    // 2. Render dishes (non-selected first, selected dish on top so push-in is clean!)
    if (this.assetsReady) {
      for (let i = 0; i < this.dishStates.length; i++) {
        if (i === this.activeDishIndex) continue;
        const tf = this._getDishTransform(i);
        if (tf.alpha > 0.01) {
          this._renderDish(ctx, i, tf);
        }
      }
      if (this.activeDishIndex >= 0 && this.activeDishIndex < this.dishStates.length) {
        this._renderDish(ctx, this.activeDishIndex, this._getDishTransform(this.activeDishIndex));
      }

      // 3. Delicate rising warm steam (anchored tightly to fresh hot cross-sections; OFF on tanghulu!)
      this._renderSteam(ctx);

      // 4. Table-view frosted dish name capsules (smoothly fade out when pushing into close-up!)
      if (this.zoomT < 0.55) {
        this._renderTableDishPills(ctx, clamp(1 - this.zoomT * 2.2, 0, 1));
      }

      // 5. Active finger-drag elastic cheese / vermicelli pull strands!
      if (this._drag.active && this._drag.strands.length > 0) {
        this._renderActiveDragStrands(ctx);
      }

      // 6. Flying real-cropped crumb sprites, amber sugar-glass shards, oil drops & ice bubbles
      this._renderParticles(ctx);
    }

    // 7. Subtle edge atmospheric overlays (FEVER cool frost shimmer / spicy warmth / pack-up veil)
    this._renderAtmosphericOverlays(ctx);

    // 8. Optional Douyin safe-zone technical guidelines
    if (this.showSafeZones) {
      this._renderSafeZones(ctx);
    }

    ctx.restore();
  }

  _renderBackground(ctx) {
    const bg = this.images.bg_table;
    if (bg) {
      const zoom = lerp(1.0, 1.18, this.zoomT);
      const cw = bg.width / zoom;
      const ch = bg.height / zoom;
      const sx = (bg.width - cw) * 0.46;
      const sy = (bg.height - ch) * 0.44;
      ctx.drawImage(bg, sx, sy, cw, ch, 0, 0, LOGICAL_W, LOGICAL_H);

      // Smooth optical shallow-DoF background softness when zoomed into macro close-up!
      if (this.bgBlurCanvas && this.zoomT > 0.04) {
        ctx.save();
        ctx.globalAlpha = this.zoomT * 0.58;
        ctx.drawImage(this.bgBlurCanvas, 0, 0, LOGICAL_W, LOGICAL_H);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = "#2b170e";
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // Soft warm key-light glow from upper-left matching bg_table.webp sunbeams
    const keyGrad = ctx.createRadialGradient(
      LOGICAL_W * 0.24,
      LOGICAL_H * 0.30,
      20,
      LOGICAL_W * 0.24,
      LOGICAL_H * 0.30,
      LOGICAL_W * 0.92
    );
    const warmA = lerp(0.09, 0.12, this.zoomT);
    keyGrad.addColorStop(0, `rgba(255, 200, 118, ${warmA.toFixed(3)})`);
    keyGrad.addColorStop(0.6, `rgba(255, 170, 84, ${(warmA * 0.32).toFixed(3)})`);
    keyGrad.addColorStop(1, "rgba(255, 170, 84, 0)");
    ctx.fillStyle = keyGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Smooth elliptical cinema vignette (0.34 in table -> 0.52 in close-up for crisp focus!)
    const vigStr = lerp(0.34, 0.52, this.zoomT);
    const vig = ctx.createRadialGradient(
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.49,
      LOGICAL_W * 0.30,
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.5,
      LOGICAL_H * 0.68
    );
    vig.addColorStop(0, "rgba(14, 6, 2, 0)");
    vig.addColorStop(0.65, `rgba(14, 6, 2, ${(vigStr * 0.32).toFixed(3)})`);
    vig.addColorStop(1, `rgba(12, 5, 2, ${vigStr.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Gentle top & bottom margin scrim for crystal-clear frosted HUD & caption legibility
    const topScrim = ctx.createLinearGradient(0, 0, 0, LOGICAL_H * 0.22);
    topScrim.addColorStop(0, `rgba(14, 6, 2, ${lerp(0.24, 0.34, this.zoomT).toFixed(3)})`);
    topScrim.addColorStop(1, "rgba(14, 6, 2, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H * 0.22);

    const botScrim = ctx.createLinearGradient(0, LOGICAL_H * 0.72, 0, LOGICAL_H);
    botScrim.addColorStop(0, "rgba(14, 6, 2, 0)");
    botScrim.addColorStop(1, `rgba(12, 5, 2, ${lerp(0.28, 0.50, this.zoomT).toFixed(3)})`);
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, LOGICAL_H * 0.72, LOGICAL_W, LOGICAL_H * 0.28);
  }

  _renderDish(ctx, dishIndex, tf) {
    const ds = this.dishStates[dishIndex];
    if (!ds) return;

    const half = tf.drawSize * 0.5;
    const sc = tf.shadowScale;
    const isClearedNonFoil = ds.cleared && ds.cfg.mode !== "foil_bowl";

    ctx.save();
    ctx.globalAlpha = tf.alpha;
    ctx.translate(tf.cx, tf.cy);

    // Keep directional lighting shadow offsets aligned in WORLD space (upper-left key -> lower-right cast shadow!)
    const castDx = 11 * sc;
    const castDy = 16 * sc;
    const aoDx = 3.2 * sc;
    const aoDy = 4.8 * sc;

    // 1. Persistent table oil/grease sheen underneath dish
    if (ds.cfg.tableOilStrength > 0.01) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.stainCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    // 2. Bamboo stick cast shadow on walnut wood (for skewers & tanghulu)
    if (ds.underShadowCanvas) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.underShadowCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    // 3. Dynamic Wide Soft Cast Shadow (toward bottom-right matching studio key light!)
    if (!isClearedNonFoil) {
      ctx.save();
      ctx.translate(castDx, castDy);
      ctx.rotate(tf.rotRad);
      ctx.globalAlpha = tf.alpha * lerp(0.42, 0.48, this.zoomT);
      ctx.drawImage(ds.shadowSoftCanvas, -half * 1.03, -half * 1.03, tf.drawSize * 1.06, tf.drawSize * 1.06);
      ctx.restore();
    }

    // 4. Physical under-structure (charred bamboo sticks for skewers / clean stick for tanghulu)
    if (ds.underCanvas) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.underCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    // 5. Dynamic Tight AO Contact Shadow (sits cleanly BETWEEN sticks & meat so meat casts real shadow on sticks!)
    if (!isClearedNonFoil) {
      ctx.save();
      ctx.translate(aoDx, aoDy);
      ctx.rotate(tf.rotRad);
      ctx.globalAlpha = tf.alpha * lerp(0.56, 0.64, this.zoomT);
      ctx.drawImage(ds.shadowTightCanvas, -half * 1.006, -half * 1.006, tf.drawSize * 1.012, tf.drawSize * 1.012);
      ctx.restore();
    }

    // 6. Main live 3D bitten dish canvas (or gleaming empty foil bowl!)
    ctx.save();
    ctx.rotate(tf.rotRad);
    if (!isClearedNonFoil) {
      ctx.drawImage(ds.dishCanvas, -half, -half, tf.drawSize, tf.drawSize);
    }

    // 7. Tanghulu radiating white-gold sugar-glass hairline cracks on intact berries
    if (ds.cracksCanvas && !ds.cleared) {
      ctx.drawImage(ds.cracksCanvas, -half, -half, tf.drawSize, tf.drawSize);
    }

    // 8. Settled real-cropped crumbs / faceted amber sugar-glass shards
    ctx.drawImage(ds.crumbCanvas, -half, -half, tf.drawSize, tf.drawSize);

    // 9. Live 60fps continuous 3D viscous drips & auto-bridged silky cheese pull strands!
    if (!ds.cleared && (ds.drips.length > 0 || ds.strands.length > 0)) {
      const workScale = tf.drawSize / WORK_SIZE;
      ctx.save();
      ctx.translate(-half, -half);
      ctx.scale(workScale, workScale);
      this._renderDishDrips(ctx, ds);
      this._renderDishStrands(ctx, ds);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  // Continuous smooth 3D meniscus tapered viscous drips (ZERO beaded circles!)
  _renderDishDrips(ctx, ds) {
    const cfg = ds.cfg;
    for (let i = 0; i < ds.drips.length; i++) {
      const dr = ds.drips[i];
      const steps = 12;
      const leftPts = [];
      const rightPts = [];
      const specPts = [];

      const perpX = -dr.ny;
      const perpY = dr.nx;

      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const wig = Math.sin(u * 4.4 + dr.wigglePhase) * 2.1 * SCALE * u;
        const cx = dr.x + dr.nx * dr.len * u + perpX * wig;
        const cy = dr.y + dr.ny * dr.len * u + perpY * wig;

        // Swollen anchor -> slender viscous neck -> plump bulbous teardrop head!
        const profile =
          1.05 * Math.exp(-(((u - 0.05) / 0.24) ** 2)) +
          0.36 * (1 - 0.28 * u) +
          0.84 * Math.exp(-(((u - 0.90) / 0.14) ** 2));
        const r = Math.max(1.1, dr.width * profile * 0.56);

        leftPts.push([cx + perpX * r, cy + perpY * r]);
        rightPts.push([cx - perpX * r, cy - perpY * r]);
        specPts.push([cx - r * 0.32, cy - r * 0.30]);
      }

      const traceDrip = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(leftPts[0][0] + ox, leftPts[0][1] + oy);
        for (let k = 1; k < leftPts.length; k++) {
          ctx.lineTo(leftPts[k][0] + ox, leftPts[k][1] + oy);
        }
        // Smooth round teardrop cap
        const tipX = dr.x + dr.nx * dr.len + ox;
        const tipY = dr.y + dr.ny * dr.len + oy;
        ctx.quadraticCurveTo(tipX + dr.nx * dr.width * 0.45, tipY + dr.ny * dr.width * 0.45, rightPts[steps][0] + ox, rightPts[steps][1] + oy);
        for (let k = steps - 1; k >= 0; k--) {
          ctx.lineTo(rightPts[k][0] + ox, rightPts[k][1] + oy);
        }
        ctx.closePath();
      };

      // Directional drop shadow onto wood/food
      traceDrip(2.4, 3.2);
      ctx.fillStyle = "rgba(22, 10, 4, 0.34)";
      ctx.fill();

      // Rich glossy translucent liquid gradient body
      const grad = ctx.createLinearGradient(dr.x, dr.y, dr.x + dr.nx * dr.len, dr.y + dr.ny * dr.len);
      grad.addColorStop(0, cfg.dripDeep || "rgba(198, 96, 16, 0.9)");
      grad.addColorStop(0.55, cfg.dripBody || "rgba(255, 180, 38, 0.92)");
      grad.addColorStop(1, cfg.dripDeep || "rgba(198, 96, 16, 0.92)");
      traceDrip(0, 0);
      ctx.fillStyle = grad;
      ctx.fill();

      // Razor-thin continuous wet specular highlight ridge!
      ctx.beginPath();
      for (let k = 1; k < specPts.length; k++) {
        if (k === 1) ctx.moveTo(specPts[k][0], specPts[k][1]);
        else ctx.lineTo(specPts[k][0], specPts[k][1]);
      }
      ctx.strokeStyle = cfg.dripSpec || "rgba(255, 250, 224, 0.92)";
      ctx.lineWidth = Math.max(0.85, dr.width * 0.2);
      ctx.lineCap = "round";
      ctx.stroke();

      // Pinpoint glossy light bead on the teardrop bulb
      const tipX = dr.x + dr.nx * (dr.len * 0.90) - dr.width * 0.16;
      const tipY = dr.y + dr.ny * (dr.len * 0.90) - dr.width * 0.16;
      ctx.fillStyle = cfg.dripSpec || "rgba(255, 252, 232, 0.95)";
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(0.9, dr.width * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Silky translucent stretched cheese pull strands bridging bite concavities (拉丝!)
  _renderDishStrands(ctx, ds) {
    const cfg = ds.cfg;
    for (let i = 0; i < ds.strands.length; i++) {
      const st = ds.strands[i];
      const wobble = Math.sin(this.time * 4.5 + st.wobblePhase) * st.wobbleAmp * Math.exp(-st.age * 0.9);
      const sag = st.sag + Math.min(10 * SCALE, st.age * 0.9) + wobble;

      for (let sub = 0; sub < st.subFilaments; sub++) {
        const subOff = (sub - (st.subFilaments - 1) * 0.5) * 4.5 * SCALE;
        const x1 = st.x1 + subOff;
        const y1 = st.y1 + subOff * 0.5;
        const x2 = st.x2 - subOff * 0.6;
        const y2 = st.y2 + subOff * 0.5;
        const cx = (x1 + x2) * 0.5;
        const cy = (y1 + y2) * 0.5 + sag + sub * 3.5 * SCALE;
        const wEnd = st.baseWidth * (sub === 0 ? 1.0 : 0.55);

        this._drawElasticStrandRibbon(
          ctx,
          x1,
          y1,
          cx,
          cy,
          x2,
          y2,
          wEnd,
          cfg.strandColor,
          cfg.strandDeep,
          cfg.strandSpec,
          5.0,
          6.8
        );
      }
    }
  }

  // Live finger-drag stretchy cheese / glossy garlic-oil vermicelli strands!
  _renderActiveDragStrands(ctx) {
    const d = this._drag;
    const dish = DISHES[d.dishIndex];
    const cfg = dish.biteCfg;
    const pullDist = Math.hypot(d.curLogX - d.startLogX, d.curLogY - d.startLogY);
    if (pullDist < 6) return;

    const tension = clamp(pullDist / DRAG_SNAP_DIST, 0, 1);
    const origin = this._workToLogical(d.dishIndex, d.anchorWorkX, d.anchorWorkY);

    ctx.save();
    for (let i = 0; i < d.strands.length; i++) {
      const s = d.strands[i];
      const x1 = origin.x + s.offX;
      const y1 = origin.y + s.offY;
      const x2 = d.curLogX + s.tipOffX * (1 - tension * 0.4);
      const y2 = d.curLogY + s.tipOffY * (1 - tension * 0.4);
      const vib = Math.sin(this.time * 16 + s.phase) * (1.2 + tension * 2.2);
      const sag = pullDist * s.sagFactor * (1 - tension * 0.42) + vib;
      const cx = (x1 + x2) * 0.5;
      const cy = (y1 + y2) * 0.5 + sag;
      // Thins realistically as tension stretches!
      const wEnd = s.thickness * (1.15 - tension * 0.35);

      this._drawElasticStrandRibbon(
        ctx,
        x1,
        y1,
        cx,
        cy,
        x2,
        y2,
        wEnd,
        cfg.strandColor || "rgba(255, 200, 52, 0.9)",
        cfg.strandDeep || "rgba(220, 120, 20, 0.78)",
        cfg.strandSpec || "rgba(255, 252, 232, 0.96)",
        6.5,
        9.0
      );
    }
    ctx.restore();
  }

  // Draws one continuous flared-anchor -> gossamer-waist 3D elastic filament ribbon (ZERO stepping!)
  _drawElasticStrandRibbon(ctx, x1, y1, cx, cy, x2, y2, wEnd, bodyCol, deepCol, specCol, shOx, shOy) {
    const steps = 14;
    const leftPts = [];
    const rightPts = [];
    const specPts = [];

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const omt = 1 - t;
      const px = omt * omt * x1 + 2 * omt * t * cx + t * t * x2;
      const py = omt * omt * y1 + 2 * omt * t * cy + t * t * y2;
      // Tangent vector of quadratic Bézier
      const tx = 2 * omt * (cx - x1) + 2 * t * (x2 - cx);
      const ty = 2 * omt * (cy - y1) + 2 * t * (y2 - cy);
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;

      // Classic mozzarella pull profile: flared webbed anchors, silky pinched waist!
      const pinch = 0.16 + 0.84 * Math.pow(Math.abs(2 * t - 1), 1.65);
      const r = Math.max(0.55, wEnd * pinch);

      leftPts.push([px + nx * r, py + ny * r]);
      rightPts.push([px - nx * r, py - ny * r]);
      specPts.push([px + nx * r * 0.25 - 0.35, py + ny * r * 0.25 - 0.35]);
    }

    const traceRibbon = (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0] + ox, leftPts[0][1] + oy);
      for (let k = 1; k <= steps; k++) ctx.lineTo(leftPts[k][0] + ox, leftPts[k][1] + oy);
      for (let k = steps; k >= 0; k--) ctx.lineTo(rightPts[k][0] + ox, rightPts[k][1] + oy);
      ctx.closePath();
    };

    // Soft cast shadow onto wood/food underneath
    traceRibbon(shOx, shOy);
    ctx.fillStyle = "rgba(20, 9, 4, 0.24)";
    ctx.fill();

    // Translucent golden amber body gradient
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, deepCol || "rgba(218, 122, 20, 0.85)");
    grad.addColorStop(0.5, bodyCol || "rgba(255, 200, 56, 0.88)");
    grad.addColorStop(1, deepCol || "rgba(218, 122, 20, 0.85)");
    traceRibbon(0, 0);
    ctx.fillStyle = grad;
    ctx.fill();

    // Razor-thin silky wet specular highlight filament!
    ctx.beginPath();
    for (let k = 0; k <= steps; k++) {
      if (k === 0) ctx.moveTo(specPts[k][0], specPts[k][1]);
      else ctx.lineTo(specPts[k][0], specPts[k][1]);
    }
    ctx.strokeStyle = specCol || "rgba(255, 252, 232, 0.94)";
    ctx.lineWidth = Math.max(0.65, wEnd * 0.24);
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Delicate low-frequency curling warm rising steam (strictly alpha <= 0.19, ZERO steam on cold tanghulu!)
  _renderSteam(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";

    const heatBoost = 1 + (this.heat / 100) * 0.22;

    if (this.zoomT > 0.35 && this.activeDishIndex >= 0) {
      // Close-Up Mode: anchor rising warm wisps directly to freshly bitten hot cross-sections!
      const ds = this.dishStates[this.activeDishIndex];
      const dish = DISHES[this.activeDishIndex];
      if (ds && !ds.cleared && !dish.isCold && ds.cfg.steamStrength > 0.01) {
        const tf = this._getDishTransform(this.activeDishIndex);
        const vis = clamp((this.zoomT - 0.35) / 0.45, 0, 1);
        const cliffPts = ds.cliffPoints;
        const maxWisps = cliffPts.length > 0 ? 9 : 6;

        for (let i = 0; i < maxWisps; i++) {
          const sw = this.steamWisps[i];
          let baseX = tf.cx + (i - (maxWisps - 1) * 0.5) * 32;
          let baseY = tf.cy - 22 + Math.sin(i * 1.9) * 34;

          if (cliffPts.length > 0) {
            const cp = cliffPts[(sw.anchorIdx * 7 + i * 3) % cliffPts.length];
            const lp = this._workToLogical(this.activeDishIndex, cp.x, cp.y);
            baseX = lp.x;
            baseY = lp.y;
          }

          this._drawSingleSteamRibbon(
            ctx,
            baseX,
            baseY,
            sw,
            ds.cfg.steamStrength * vis * heatBoost * (cliffPts.length > 0 ? 1.05 : 0.72),
            1.15
          );
        }
      }
    }

    if (this.zoomT < 0.65) {
      // Table Overview Mode: gentle warm steam above the 4 hot, non-cleared dishes (never tanghulu!)
      const tableVis = clamp(1 - this.zoomT * 1.7, 0, 1);
      for (let di = 0; di < DISHES.length; di++) {
        const dish = DISHES[di];
        const ds = this.dishStates[di];
        if (dish.isCold || !ds || ds.cleared) continue;
        const tl = dish.tableLayout;
        for (let k = 0; k < 3; k++) {
          const sw = this.steamWisps[(di * 3 + k) % this.steamWisps.length];
          const bx = tl.cx + (k - 1) * (tl.steamW * 0.34);
          const by = tl.cy - 18;
          this._drawSingleSteamRibbon(ctx, bx, by, sw, 0.13 * tableVis * heatBoost, 0.64);
        }
      }
    }

    ctx.restore();
  }

  _drawSingleSteamRibbon(ctx, baseX, baseY, sw, peakAlpha, sizeScale) {
    const fade = Math.sin(sw.t * Math.PI);
    const alpha = Math.min(0.185, peakAlpha * fade * fade);
    if (alpha < 0.006) return;

    const h = sw.height * sizeScale;
    const rise = sw.t * h;
    const segLen = h * 0.56;
    const yStart = baseY - rise * 0.35;
    const yEnd = yStart - segLen;
    const steps = 8;

    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x =
        baseX +
        Math.sin((sw.t + u * 0.7) * Math.PI * sw.freq + sw.seed) * sw.amp * sizeScale * (0.35 + 0.65 * u) +
        u * 9 * sizeScale;
      const y = lerp(yStart, yEnd, u);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    const grad = ctx.createLinearGradient(baseX, yStart, baseX, yEnd);
    grad.addColorStop(0, "rgba(255, 248, 236, 0)");
    grad.addColorStop(0.35, `rgba(255, 248, 236, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.72, `rgba(255, 248, 236, ${(alpha * 0.62).toFixed(3)})`);
    grad.addColorStop(1, "rgba(255, 248, 236, 0)");

    // Soft outer warm halo
    ctx.strokeStyle = grad;
    ctx.lineWidth = sw.width * sizeScale * (0.85 + 0.55 * sw.t);
    ctx.stroke();

    // Fine silky inner tendril
    ctx.lineWidth = sw.width * sizeScale * 0.34;
    ctx.stroke();
  }

  // Exact frosted-glass dish name capsules from ui_table_mockup.png (and subtle ✓ 已光盘 when cleared!)
  _renderTableDishPills(ctx, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < DISHES.length; i++) {
      const dish = DISHES[i];
      const ds = this.dishStates[i];
      const tl = dish.tableLayout;
      const cleared = Boolean(ds?.cleared);
      const started = Boolean(ds && ds.bites > 0 && !cleared);
      const label = cleared ? "✓ 已光盘" : dish.shortName;

      ctx.font = '600 11.5px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + (cleared ? 22 : 26);
      const pillH = 22;
      const x0 = tl.cx - pillW * 0.5;
      const y0 = tl.pillY - pillH * 0.5;
      const r = 11;

      // Grounding soft drop shadow
      ctx.save();
      ctx.fillStyle = "rgba(8, 3, 1, 0.36)";
      this._roundRect(ctx, x0, y0 + 2.5, pillW, pillH, r);
      ctx.fill();

      // Translucent espresso frosted body (muted sage-tinted dark when cleared!)
      ctx.fillStyle = cleared ? "rgba(22, 26, 20, 0.58)" : "rgba(18, 10, 5, 0.64)";
      this._roundRect(ctx, x0, y0, pillW, pillH, r);
      ctx.fill();

      // Top-edge delicate glass sheen
      const sheenGrad = ctx.createLinearGradient(x0, y0, x0, y0 + pillH * 0.55);
      sheenGrad.addColorStop(0, "rgba(255, 246, 232, 0.12)");
      sheenGrad.addColorStop(1, "rgba(255, 246, 232, 0)");
      ctx.fillStyle = sheenGrad;
      this._roundRect(ctx, x0, y0, pillW, pillH, r);
      ctx.fill();

      // Delicate hairline rim border
      ctx.strokeStyle = cleared ? "rgba(186, 218, 178, 0.30)" : "rgba(255, 234, 202, 0.30)";
      ctx.lineWidth = 0.85;
      this._roundRect(ctx, x0 + 0.4, y0 + 0.4, pillW - 0.8, pillH - 0.8, r);
      ctx.stroke();

      // Tiny golden partial-eaten underline when player already took bites and switched dishes!
      if (started && ds) {
        const prog = clamp(1 - ds.remainingRatio, 0.08, 0.95);
        const barW = (pillW - 18) * prog;
        ctx.fillStyle = "rgba(255, 198, 92, 0.78)";
        this._roundRect(ctx, x0 + 9, y0 + pillH - 2.6, barW, 1.6, 1);
        ctx.fill();
      }

      if (cleared) {
        ctx.fillStyle = "rgba(210, 232, 204, 0.84)";
        ctx.fillText(label, tl.cx, tl.pillY + 0.5);
      } else {
        // Warm amber indicator dot
        ctx.fillStyle = started ? "rgba(255, 214, 102, 0.98)" : "rgba(255, 194, 92, 0.92)";
        ctx.beginPath();
        ctx.arc(x0 + 9.5, tl.pillY, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 248, 238, 0.96)";
        ctx.fillText(label, tl.cx + 3.5, tl.pillY + 0.5);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _renderParticles(ctx) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);

      if (p.kind === "crumbChip") {
        const s = p.chip.size * p.scale;
        ctx.rotate(p.rot);
        ctx.drawImage(p.chip.canvas, -s * 0.5, -s * 0.5, s, s);
      } else if (p.kind === "glassShard") {
        ctx.rotate(p.rot);
        ctx.fillStyle = p.tint;
        ctx.strokeStyle = "rgba(255, 246, 212, 0.92)";
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let k = 0; k < p.poly.length; k++) {
          if (k === 0) ctx.moveTo(p.poly[k][0], p.poly[k][1]);
          else ctx.lineTo(p.poly[k][0], p.poly[k][1]);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crisp bright candy glint edge
        ctx.strokeStyle = "rgba(255, 255, 250, 0.96)";
        ctx.beginPath();
        ctx.moveTo(p.poly[0][0], p.poly[0][1]);
        ctx.lineTo(p.poly[1][0], p.poly[1][1]);
        ctx.stroke();
      } else if (p.kind === "oilDrop") {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 252, 236, 0.92)";
        ctx.beginPath();
        ctx.arc(-p.size * 0.3, -p.size * 0.3, p.size * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "bubble") {
        ctx.strokeStyle = "rgba(205, 248, 255, 0.85)";
        ctx.fillStyle = "rgba(155, 236, 255, 0.22)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.beginPath();
        ctx.arc(-p.size * 0.3, -p.size * 0.3, p.size * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "iceCrystal" || p.kind === "goldSpark") {
        ctx.rotate(p.rot);
        const s = p.size;
        ctx.fillStyle = p.kind === "iceCrystal" ? "rgba(186, 246, 255, 0.92)" : "rgba(255, 224, 128, 0.95)";
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.55, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  _renderAtmosphericOverlays(ctx) {
    // 1. Subtle glacial rim glow during FEVER (keeps 100% center food crystal clear!)
    if (this.feverTimeLeft > 0 || this.feverFlash > 0) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 5.2);
      const edgeA = Math.min(0.32, (this.feverTimeLeft > 0 ? 0.14 + 0.06 * pulse : 0) + this.feverFlash * 0.24);
      const grad = ctx.createRadialGradient(
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.48,
        LOGICAL_W * 0.36,
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.5,
        LOGICAL_H * 0.62
      );
      grad.addColorStop(0, "rgba(120, 236, 255, 0)");
      grad.addColorStop(0.75, `rgba(110, 226, 250, ${(edgeA * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(148, 242, 255, ${edgeA.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // 2. Subtle warm ember edge pulse when oil/spice hits peak
    if (this.spicyFlash > 0 || (this.heat >= 75 && this.feverTimeLeft <= 0)) {
      const hotFactor = this.heat >= 75 ? ((this.heat - 75) / 25) * 0.14 : 0;
      const edgeA = Math.min(0.30, hotFactor + this.spicyFlash * 0.22);
      if (edgeA > 0.01) {
        const grad = ctx.createRadialGradient(
          LOGICAL_W * 0.5,
          LOGICAL_H * 0.48,
          LOGICAL_W * 0.38,
          LOGICAL_W * 0.5,
          LOGICAL_H * 0.5,
          LOGICAL_H * 0.62
        );
        grad.addColorStop(0, "rgba(255, 92, 32, 0)");
        grad.addColorStop(1, `rgba(255, 76, 24, ${edgeA.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      }
    }

    // 3. Celebratory warm golden sheen on full-table clean plate victory
    if (this.victoryGlow > 0.01) {
      const grad = ctx.createRadialGradient(
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.45,
        20,
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.45,
        LOGICAL_W * 0.8
      );
      grad.addColorStop(0, `rgba(255, 228, 152, ${(this.victoryGlow * 0.18).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 228, 152, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // 4. Gentle warm dim veil on zero-waste timeout pack-up
    if (this.packUpDim > 0.01) {
      ctx.fillStyle = `rgba(18, 9, 4, ${(this.packUpDim * 0.32).toFixed(3)})`;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }
  }

  _renderSafeZones(ctx) {
    const topH = LOGICAL_H * 0.11;
    const rightW = LOGICAL_W * 0.15;
    const botH = LOGICAL_H * 0.18;

    ctx.save();
    ctx.fillStyle = "rgba(230, 57, 70, 0.22)";
    ctx.fillRect(0, 0, LOGICAL_W, topH);
    ctx.fillRect(LOGICAL_W - rightW, topH, rightW, LOGICAL_H - topH - botH);
    ctx.fillRect(0, LOGICAL_H - botH, LOGICAL_W, botH);

    ctx.strokeStyle = "rgba(128, 237, 153, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(2, topH, LOGICAL_W - rightW - 2, LOGICAL_H - topH - botH);

    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255, 240, 240, 0.92)";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("抖音顶部避让区 (11%)", LOGICAL_W * 0.5, topH * 0.55);
    ctx.fillText("抖音底部避让区 (18%)", LOGICAL_W * 0.5, LOGICAL_H - botH * 0.48);

    ctx.save();
    ctx.translate(LOGICAL_W - rightW * 0.5, LOGICAL_H * 0.48);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("右侧互动避让区 (15%)", 0, 0);
    ctx.restore();
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}
