// 60fps Dual-Camera (Table ↔ Macro Close-Up) Photorealistic Food Biting Engine (pure + jq merged -> dev)
// Unites:
//   - pure: 5 photorealistic macro dishes, 8-layer 3D biting cross-sections (biteRenderer.js),
//     Table Overview free dish selection -> smooth 320ms Close-Up zoom, persistent bite states,
//     continuous 3D glossy drips, delicate hot steam, zero cat paw / zero 4 sauces / zero danmaku.
//   - jq: Top night-market lantern curtain backdrop, curved golden arc precision timing gauge beside food,
//     Clean-Plate & Bamboo Skewer Tower + flying plates/skewers, 5 gesture mode visuals (cheese pull strands,
//     vermicelli slurp streams + ring, slow-mo tanghulu finale), foreground iced cola pour + FEVER border,
//     spicy red haze / fire puff, spotless victory sparkles, kraft pack-up bento box & compact SFX popups.

import { ALL_DISHES, DISHES, GAME_CONFIG } from "../data/gameData.js";
import {
  WORK_SIZE,
  SCALE,
  createDishState,
  resetDishState,
  performBiteOnDish,
  isPointOnRemainingFood,
  stampOilDroplet,
  pruneSauceLayer,
  maskWorkCanvasToFood,
  sampleEdibleFoodPoints,
} from "./biteRenderer.js";

export const LOGICAL_W = 540;
export const LOGICAL_H = 960;

const ZOOM_DURATION = 0.42;
const DRAG_TAP_THRESHOLD = 16;
const DRAG_SNAP_DIST = 66;
const DRAG_RELEASE_TEAR = 24;

// Curved golden arc timing gauge geometry (placed cleanly on the LEFT side x=30..75,
// keeping the close-up hero food unobstructed and leaving room for the right 15% safe zone!)
const ARC_CX = 248;
const ARC_CY = 444;
const GOLD_ARC_R = 196;
const GOLD_ARC_MID = (GAME_CONFIG.goldArcMinAngle + GAME_CONFIG.goldArcMaxAngle) * 0.5;

const TOWER_X = 434;
const TOWER_Y = 186;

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

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export class FeastEngine {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext("2d") : null;
    this.logicalW = LOGICAL_W;
    this.logicalH = LOGICAL_H;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fontFamily = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    this.stageTransform = { scale: 1, ox: 0, oy: 0 };
    if (canvas && opts.manageCanvasSize !== false) {
      this.canvas.width = LOGICAL_W * this.dpr;
      this.canvas.height = LOGICAL_H * this.dpr;
    }

    this.images = {};
    this._imagePromises = new Map();
    this._imageLoadedAt = Object.create(null);
    this._loadingStarted = false;
    this._bakeQueue = [];
    this._bakeScheduled = false;
    this.bgBlurCanvas = null;
    this._overlayCache = null;
    this.tableReady = false;
    this.assetsReady = false;

    this.dishes = [...DISHES];
    this._dishStateCache = new Map();
    this.dishStates = [];

    // Dual-camera state (Table Overview ↔ Macro Close-Up)
    this.cameraMode = "table";
    this.activeDishIndex = -1;
    this.zoomT = 0;
    this._zoomFrom = 0;
    this._zoomTo = 0;
    this._zoomElapsed = ZOOM_DURATION;

    // Gameplay visual mirrors (synced by main.js)
    this.showSafeZones = false;
    this.heat = 0;
    this.feverTimeLeft = 0;
    this.isHoldingCola = false;
    this.colaDrinkProgress = 0;
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.slurpProgress = 0;

    this.clearedCount = 0;
    this.clearedOrder = []; // Ordered list of cleared dish indices for Clean-Plate Tower stack
    this.skewerCount = 0;
    this.skewerTowerCount = 0;
    this.totalBites = 0;

    // Curved golden arc timing gauge state (jq migration, zero cat paw!)
    this.goldActive = true;
    this.goldOscPhase = 0;
    this.movingAngle = GOLD_ARC_MID;
    this.prevMovingAngle = GOLD_ARC_MID;
    this.targetAngle = GOLD_ARC_MID;
    this.coincidenceFlash = 0;
    this.coincidenceFlashAngle = GOLD_ARC_MID;
    this.hasPerfectBite = false;

    // 60fps tactile physics & atmosphere state
    this.time = 0;
    this.slowMoTime = 0;
    this.shakeTime = 0;
    this.shakeDur = 0.12;
    this.shakeMag = 0;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    this.feverFlash = 0;
    this.spicyFlash = 0;
    this.victoryReveal = false;
    this.packedUpReveal = false;
    this.packAnimT = 0;

    // Interactive finger-drag pull state (for chicken free drag)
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

    // Pools
    this.particles = [];
    this.steamWisps = [];
    this.flyingProps = [];
    this.sfxPopups = [];
    this.saucePours = [];
    this.sauceWisps = [];
    this._seedSteamWisps();
  }

  // ===========================================================================
  // Asset Loading & Reset
  // ===========================================================================

  _loadImage(key, src) {
    if (this.images[key]) {
      return Promise.resolve(this.images[key]);
    }
    if (this._imagePromises.has(key)) {
      return this._imagePromises.get(key);
    }
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.images[key] = img;
        this._imageLoadedAt[key] = performance.now();
        this._imagePromises.delete(key);
        if (key === "bg_table") {
          this._bakeSoftBgTable();
        }
        resolve(img);
      };
      img.onerror = () => {
        this._imagePromises.delete(key);
        resolve(null);
      };
      img.src = src;
    });
    this._imagePromises.set(key, p);
    return p;
  }

  _enqueueBake(dishId) {
    if (!dishId || this._dishStateCache.has(dishId)) return;
    if (!this._bakeQueue.includes(dishId)) {
      this._bakeQueue.push(dishId);
    }
    this._scheduleNextBake();
  }

  _scheduleNextBake() {
    if (this._bakeScheduled || this._bakeQueue.length === 0) return;
    this._bakeScheduled = true;

    const run = () => {
      this._bakeScheduled = false;
      if (this._bakeQueue.length === 0) return;
      // Defer heavy pixel bake while a camera zoom animation is active for silky 60fps
      if (this._zoomElapsed < ZOOM_DURATION) {
        this._scheduleNextBake();
        return;
      }

      // Prioritize dishes currently placed on the active table
      let pickIdx = this._bakeQueue.findIndex((id) => this.dishes.some((d) => d.id === id));
      if (pickIdx < 0) {
        this._bakeQueue.length = 0;
        return;
      }
      const [dishId] = this._bakeQueue.splice(pickIdx, 1);
      const dishIndex = this.dishes.findIndex((d) => d.id === dishId);
      if (dishIndex >= 0 && !this._dishStateCache.has(dishId)) {
        this.ensureDishState(dishIndex);
      }
      if (this._bakeQueue.length > 0) {
        this._scheduleNextBake();
      }
    };

    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 220 });
    } else {
      setTimeout(run, 24);
    }
  }

  _preloadInnerAndWarm(dishes = this.dishes) {
    const activeDishes = Array.isArray(dishes) && dishes.length > 0 ? dishes : [...this.dishes];
    const activeIds = new Set(activeDishes.map((d) => d.id));

    const innerTasks = activeDishes.map((d) =>
      this._loadImage(`inner_${d.id}`, d.innerAsset).then((img) => {
        if (img && this.images[`dish_${d.id}`]) {
          this._enqueueBake(d.id);
        }
        return img;
      })
    );

    // After active table inner cuts finish, warm remaining orderable dishes only when requested
    Promise.all(innerTasks).then(() => {
      if (!this._preloadOrderableDishes) return;
      for (const d of ALL_DISHES) {
        if (activeIds.has(d.id)) continue;
        this._loadImage(`dish_${d.id}`, d.asset);
        this._loadImage(`inner_${d.id}`, d.innerAsset);
      }
    });
  }

  preloadDetailDishes() {
    this._preloadOrderableDishes = true;
    for (const d of ALL_DISHES) {
      if (!this.images[`dish_${d.id}`]) this._loadImage(`dish_${d.id}`, d.asset);
      if (!this.images[`inner_${d.id}`]) this._loadImage(`inner_${d.id}`, d.innerAsset);
    }
  }

  setFontFamily(font) {
    if (font) this.fontFamily = font;
  }

  setStageTransform(scale, ox, oy) {
    this.stageTransform = { scale, ox, oy };
  }

  _ensureOverlayCache() {
    if (this._overlayCache) return this._overlayCache;
    const W = 270;
    const H = 480;
    const make = (drawFn) => {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");
      drawFn(g, W, H);
      return c;
    };
    const keyGlow = make((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.24, h * 0.32, 10, w * 0.24, h * 0.32, w * 0.92);
      gr.addColorStop(0, "rgba(255, 200, 118, 0.14)");
      gr.addColorStop(0.6, "rgba(255, 170, 84, 0.045)");
      gr.addColorStop(1, "rgba(255, 170, 84, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const vignette = make((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.5, w * 0.34, w * 0.5, h * 0.5, h * 0.68);
      gr.addColorStop(0, "rgba(14, 6, 2, 0)");
      gr.addColorStop(0.65, "rgba(14, 6, 2, 0.16)");
      gr.addColorStop(1, "rgba(12, 5, 2, 0.54)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const botScrim = make((g, w, h) => {
      const gr = g.createLinearGradient(0, h * 0.72, 0, h);
      gr.addColorStop(0, "rgba(14, 6, 2, 0)");
      gr.addColorStop(1, "rgba(12, 5, 2, 0.48)");
      g.fillStyle = gr;
      g.fillRect(0, h * 0.72, w, h * 0.28);
    });
    const spicyVig = make((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.5, w * 0.3, w * 0.5, h * 0.5, h * 0.56);
      gr.addColorStop(0, "rgba(255, 80, 30, 0)");
      gr.addColorStop(1, "rgba(235, 58, 20, 0.42)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const spicyFlash = make((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.44, h * 0.87, 10, w * 0.44, h * 0.87, w * 0.42);
      gr.addColorStop(0, "rgba(255, 220, 90, 0.9)");
      gr.addColorStop(0.5, "rgba(255, 90, 20, 0.5)");
      gr.addColorStop(1, "rgba(255, 50, 10, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const feverVig = make((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.5, w * 0.32, w * 0.5, h * 0.5, h * 0.56);
      gr.addColorStop(0, "rgba(120, 240, 255, 0)");
      gr.addColorStop(1, "rgba(56, 217, 245, 0.55)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    this._overlayCache = { keyGlow, vignette, botScrim, spicyVig, spicyFlash, feverVig };
    return this._overlayCache;
  }

  async loadInitialAssets(dishes = this.dishes) {
    this._loadingStarted = true;
    this.tableReady = false;
    const activeDishes = Array.isArray(dishes) && dishes.length > 0 ? dishes : [...this.dishes];

    const criticalEntries = [
      ["bg_table", "assets/bg_table.jpg"],
      ["prop_cola", "assets/prop_cola.png"],
      ...activeDishes.map((d) => [`dish_${d.id}`, d.asset]),
    ];

    await Promise.all(criticalEntries.map(([key, src]) => this._loadImage(key, src)));

    this.tableReady = true;
    this.assetsReady = true;

    // Non-blocking background stage: inner slices -> idle per-dish bake -> remaining orderable dishes
    this._preloadInnerAndWarm(activeDishes);
  }

  async loadAssets() {
    return this.loadInitialAssets(this.dishes);
  }

  async loadDishesAssets(dishes = this.dishes) {
    const activeDishes = Array.isArray(dishes) && dishes.length > 0 ? dishes : [...this.dishes];
    await Promise.all(activeDishes.map((d) => this._loadImage(`dish_${d.id}`, d.asset)));
    this._preloadInnerAndWarm(activeDishes);
  }

  ensureDishState(dishIndex) {
    if (dishIndex < 0 || dishIndex >= this.dishes.length) return null;
    const dish = this.dishes[dishIndex];
    if (!dish) return null;

    if (this.dishStates[dishIndex] && this.dishStates[dishIndex].dishDef?.id === dish.id) {
      return this.dishStates[dishIndex];
    }

    let ds = this._dishStateCache.get(dish.id);
    if (ds) {
      ds.index = dishIndex;
      ds.dishDef = dish;
      resetDishState(ds);
      this.dishStates[dishIndex] = ds;
      return ds;
    }

    const dishImg = this.images[`dish_${dish.id}`];
    const innerImg = this.images[`inner_${dish.id}`];
    if (!dishImg || !innerImg) return null;

    ds = createDishState(dish, dishIndex, dishImg, innerImg);
    this._dishStateCache.set(dish.id, ds);
    this.dishStates[dishIndex] = ds;
    return ds;
  }

  async prepareDish(dishIndex) {
    const immediate = this.ensureDishState(dishIndex);
    if (immediate) return immediate;

    const dish = this.dishes[dishIndex];
    if (!dish) return null;

    await Promise.all([
      this._loadImage(`dish_${dish.id}`, dish.asset),
      this._loadImage(`inner_${dish.id}`, dish.innerAsset),
    ]);

    if (this.dishes[dishIndex]?.id !== dish.id) return null;
    return this.ensureDishState(dishIndex);
  }

  setDishes(dishes) {
    this.dishes = Array.isArray(dishes) && dishes.length > 0 ? dishes : [...DISHES];
    this.dishStates = this.dishes.map((dish, idx) => {
      const ds = this._dishStateCache.get(dish.id);
      if (!ds) return null;
      ds.index = idx;
      ds.dishDef = dish;
      resetDishState(ds);
      return ds;
    });
    this.resetVisuals();
    if (this._loadingStarted) {
      this.loadDishesAssets(this.dishes);
    }
  }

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
    const zoom = 1.18;
    const cw = bg.width / zoom;
    const ch = bg.height / zoom;
    const cx = (bg.width - cw) * 0.46;
    const cy = (bg.height - ch) * 0.56; // Gently shifts top curtain slightly upward in macro close-up
    ctx.drawImage(bg, cx, cy, cw, ch, 0, 0, sw, sh);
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
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.slurpProgress = 0;

    this.clearedCount = 0;
    this.clearedOrder = [];
    this.skewerCount = 0;
    this.skewerTowerCount = 0;
    this.totalBites = 0;

    this.goldActive = true;
    this.goldOscPhase = 0;
    this.movingAngle = GOLD_ARC_MID;
    this.prevMovingAngle = GOLD_ARC_MID;
    this.targetAngle = GOLD_ARC_MID;
    this.coincidenceFlash = 0;
    this.coincidenceFlashAngle = GOLD_ARC_MID;
    this.hasPerfectBite = false;

    this.slowMoTime = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    this.feverFlash = 0;
    this.spicyFlash = 0;
    this.victoryReveal = false;
    this.packedUpReveal = false;
    this.packAnimT = 0;

    this._drag.active = false;
    this._drag.strands = [];
    this.particles = [];
    this.flyingProps = [];
    this.sfxPopups = [];
    this.saucePours = [];
    this.sauceWisps = [];

    for (const ds of this.dishStates) {
      if (ds) resetDishState(ds);
    }
    this._seedSteamWisps();
  }

  // ===========================================================================
  // Curved Golden Arc Precision Timing API (jq migration)
  // ===========================================================================

  isInGoldSweetSpot() {
    if (!this.goldActive || this.cameraMode !== "closeup") return false;
    if (this.feverTimeLeft > 0) return true;
    return Math.abs(this.movingAngle - this.targetAngle) <= GAME_CONFIG.goldSweetHalfAngle;
  }

  triggerCoincidenceFlash() {
    this.hasPerfectBite = true;
    this.coincidenceFlash = 1.0;
    this.coincidenceFlashAngle = this.targetAngle;
  }

  repositionTargetAngle(dishIdx = 0) {
    if (dishIdx === 0 && !this.hasPerfectBite) {
      this.targetAngle = GOLD_ARC_MID;
      return;
    }
    const minT = GAME_CONFIG.goldArcMinAngle + 0.16;
    const maxT = GAME_CONFIG.goldArcMaxAngle - 0.16;
    let nextA = this.targetAngle;
    for (let i = 0; i < 8; i++) {
      const candidate = minT + Math.random() * (maxT - minT);
      if (Math.abs(candidate - this.targetAngle) >= 0.28) {
        nextA = candidate;
        break;
      }
    }
    this.targetAngle = nextA;
  }

  // ===========================================================================
  // Coordinate Mapping & Dual-Camera Navigation
  // ===========================================================================

  getLogicalPoint(clientX, clientY) {
    if (!this.canvas) return { x: LOGICAL_W * 0.5, y: LOGICAL_H * 0.5 };
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: LOGICAL_W * 0.5, y: LOGICAL_H * 0.5 };
    const px = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const py = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const st = this.stageTransform;
    if (st && st.scale > 0) {
      return { x: (px - st.ox) / st.scale, y: (py - st.oy) / st.scale };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  _getDishTransform(dishIndex) {
    const dish = this.dishes[dishIndex];
    const tl = dish.tableLayout;
    const cl = dish.closeupLayout;

    if (dishIndex === this.activeDishIndex && this.zoomT > 0.0001) {
      const t = this.zoomT;
      const stretchScale = this.isHoldingStretch ? 1 + this.stretchProgress * 0.05 : 1;
      const cx = lerp(tl.cx, cl.cx, t) + this.dishTugX * t;
      const cy = lerp(tl.cy, cl.cy, t) + this.dishTugY * t;
      const drawSize = lerp(tl.drawSize, cl.drawSize, t) * lerp(1, this.dishScaleSpring * stretchScale, t);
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

    let dx = 0;
    let dy = 0;
    if (this.activeDishIndex >= 0 && this.zoomT > 0.001) {
      const sel = this.dishes[this.activeDishIndex].tableLayout;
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

  hitTestTableDishLogical(lx, ly) {
    if (this.cameraMode !== "table" || this.zoomT > 0.35) return null;

    let bestIdx = -1;
    let bestNormD = Infinity;

    for (let i = 0; i < this.dishes.length; i++) {
      const dish = this.dishes[i];
      const tl = dish.tableLayout;
      const dishCenterY = tl.cy + 10;
      const dx = (lx - tl.cx) / (tl.hitRx + 8);
      const dy = (ly - dishCenterY) / (tl.hitRy + 16);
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
      dish: this.dishes[bestIdx],
      cleared: Boolean(ds?.cleared),
    };
  }

  hitTestTableDish(clientX, clientY) {
    const pt = this.getLogicalPoint(clientX, clientY);
    return this.hitTestTableDishLogical(pt.x, pt.y);
  }

  enterCloseup(dishIndex, { allowCleared = false } = {}) {
    if (dishIndex < 0 || dishIndex >= this.dishes.length) return false;
    const ds = this.ensureDishState(dishIndex);
    if (!ds) return false;
    if (ds.cleared && !allowCleared) return false;

    this.activeDishIndex = dishIndex;
    this.cameraMode = "closeup";
    this._zoomFrom = this.zoomT;
    this._zoomTo = 1;
    this._zoomElapsed = 0;
    this._drag.active = false;
    this._drag.strands = [];
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.slurpProgress = Math.round((1 - ds.remainingRatio) * 100);
    this.dishScaleSpring = 1;
    this.dishScaleVel = 0;
    this.dishTugX = 0;
    this.dishTugY = 0;
    this.repositionTargetAngle(dishIndex);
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
    this.isHoldingStretch = false;
    this.stretchProgress = 0;
    this.isHoldingSlurp = false;
    this.dishTugX = 0;
    this.dishTugY = 0;
  }

  // ===========================================================================
  // Core 3D Biting, Auto-Slurp/Stretch Biting & Drag-to-Tear API
  // ===========================================================================

  biteAt(clientX, clientY, opts = {}) {
    if (this.cameraMode !== "closeup" || this.activeDishIndex < 0) return null;
    const pt = this.getLogicalPoint(clientX, clientY);
    return this.biteAtLogical(pt.x, pt.y, opts);
  }

  biteAtLogical(lx, ly, { isFever = false, scaleMult = 1.0, isPerfect = false, sfxWord = "", scoreGain = 0 } = {}) {
    if (this.cameraMode !== "closeup" || this.activeDishIndex < 0) return null;
    return this._executeLogicalBite(this.activeDishIndex, lx, ly, {
      isFever,
      scaleMult,
      isPerfect,
      sfxWord,
      scoreGain,
    });
  }

  // Smart target selector for hold-to-stretch (Cold Noodle) and continuous hold-to-slurp (Squid)
  biteAutoTarget(dishIndex, { isFever = false, scaleMult = 1.0, isPerfect = false, sfxWord = "", scoreGain = 0 } = {}) {
    const ds = this.dishStates[dishIndex];
    const dish = this.dishes[dishIndex];
    if (!ds || ds.cleared || !dish) return null;

    // Sample a natural remaining edible coordinate on the dish so hold gestures always bite real food!
    const W = WORK_SIZE;
    let pickX = W * 0.55;
    let pickY = W * 0.48;
    const angleBias = ds.bites * 1.15;
    let found = false;
    const isEdiblePixel = (idx) =>
      ds.remainAlpha[idx] > 0.45 &&
      (!ds.silverRim || ds.silverRim[idx] < 0.25) &&
      (!ds.innerBasin || ds.innerBasin[idx] > 0.4);
    for (let attempt = 0; attempt < 28; attempt++) {
      const ang = angleBias + attempt * 0.85;
      const rad = (0.14 + (attempt % 5) * 0.08) * W;
      const cx = clamp(W * 0.5 + Math.cos(ang) * rad, 36, W - 36);
      const cy = clamp(W * 0.5 + Math.sin(ang) * rad * 0.78, 36, W - 36);
      const idx = ((cy | 0) * W) + (cx | 0);
      if (isEdiblePixel(idx)) {
        pickX = cx;
        pickY = cy;
        found = true;
        break;
      }
    }
    if (!found) {
      // Fallback scan for any remaining edible pixel
      outer: for (let y = 24; y < W - 24; y += 10) {
        const row = y * W;
        for (let x = 24; x < W - 24; x += 10) {
          if (isEdiblePixel(row + x)) {
            pickX = x;
            pickY = y;
            break outer;
          }
        }
      }
    }

    const lp = this._workToLogical(dishIndex, pickX, pickY);
    return this._executeLogicalBite(dishIndex, lp.x, lp.y, {
      isFever,
      scaleMult,
      isPerfect,
      sfxWord,
      scoreGain,
    });
  }

  _executeLogicalBite(dishIndex, lx, ly, { isFever = false, scaleMult = 1.0, isPerfect = false, sfxWord = "", scoreGain = 0 } = {}) {
    const ds = this.dishStates[dishIndex];
    const dish = this.dishes[dishIndex];
    if (!ds || ds.cleared) return null;

    const prevSkewers = this._computeSkewerCount();
    const wk = this._logicalToWork(dishIndex, lx, ly);
    const res = performBiteOnDish(ds, wk.x, wk.y, { isFever, scaleMult });
    if (!res || !res.hit) return null;

    // On Tanghulu, a Perfect golden-arc hit or FEVER eats a crisp bonus step ("一口两颗!!")
    let finalRes = res;
    if (dish.mode === "crystal" && (isPerfect || isFever) && !ds.cleared && ds.remainingRatio > 0.08) {
      const follow = performBiteOnDish(ds, wk.x, wk.y, { isFever: true, scaleMult: 1.38 });
      if (follow && follow.hit) {
        finalRes = follow;
      }
    }

    this.totalBites += 1;
    const newSkewers = this._computeSkewerCount();
    const newlyExposedSkewers = Math.max(0, newSkewers - prevSkewers);
    this.skewerCount = newSkewers;

    if (dish.mode === "slurp") {
      this.slurpProgress = Math.round(clamp(1 - ds.remainingRatio, 0, 1) * 100);
    }

    const isFinalCrystal = dish.mode === "crystal" && finalRes.justCleared;
    if (isFinalCrystal) {
      this.slowMoTime = 0.35; // jq iconic glass-shatter slow-mo finale!
    }

    // Soft organic physical rebound + micro-shake (stronger on Perfect big bite / final crunch)
    this.dishScaleSpring = isFinalCrystal ? 1.09 : isPerfect || isFever ? 1.075 : 1.045;
    this.dishScaleVel = 0;
    this.shakeDur = isFinalCrystal ? 0.24 : isPerfect || isFever ? 0.16 : 0.095;
    this.shakeTime = this.shakeDur;
    this.shakeMag = isFinalCrystal ? 7.5 : isPerfect || isFever ? 5.6 : 2.8;

    const worldPt = this._workToLogical(dishIndex, finalRes.impactX, finalRes.impactY);
    this._spawnBiteParticles(ds, worldPt.x, worldPt.y, isFever, finalRes.justCleared, isPerfect);

    // Launch spinning bamboo skewer(s) straight into the Clean-Plate Tower skewer cup!
    for (let s = 0; s < newlyExposedSkewers; s++) {
      this.launchFlyingSkewer(worldPt.x, worldPt.y);
    }

    // Restrained compact SFX feedback (highlight sits right beside the left golden arc)
    if (sfxWord) {
      const isHighlight = isPerfect || isFever;
      const popX = isHighlight ? 128 : clamp(worldPt.x, 108, 412);
      const popY = isHighlight
        ? clamp(ARC_CY + Math.sin(this.targetAngle) * GOLD_ARC_R - 26, 224, 620)
        : clamp(worldPt.y - 34, 232, 610);
      this.addSfxPopup(
        sfxWord,
        popX,
        popY,
        isFever ? "#72efdd" : isPerfect ? "#ffe066" : "#fff4d6",
        isHighlight ? 26 : 20,
        scoreGain > 0 ? `+${scoreGain}` : ""
      );
    }

    if (finalRes.justCleared) {
      this.clearedCount = this.dishStates.filter((s) => s && s.cleared).length;
      if (!this.clearedOrder.includes(dishIndex)) {
        this.clearedOrder.push(dishIndex);
      }
      this.launchDishClearPlate(dishIndex);
    }

    return {
      hit: true,
      dishIndex,
      dishId: dish.id,
      mode: dish.mode,
      soundType: dish.soundType,
      stage: finalRes.stage,
      bitesOnDish: ds.bites,
      remainingRatio: ds.remainingRatio,
      progress: clamp(1 - ds.remainingRatio, 0, 1),
      justCleared: finalRes.justCleared,
      allCleared: this.isAllCleared(),
      skewerExposed: newlyExposedSkewers > 0 || finalRes.skewerExposed,
      isFirstBiteOnDish: ds.bites === 1,
      worldX: worldPt.x,
      worldY: worldPt.y,
    };
  }

  startDrag(clientX, clientY) {
    if (this.cameraMode !== "closeup" || this.activeDishIndex < 0) return null;
    const idx = this.activeDishIndex;
    const ds = this.dishStates[idx];
    const dish = this.dishes[idx];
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
      const count = dish.id === "coldnoodle" ? 5 : 3;
      for (let i = 0; i < count; i++) {
        this._drag.strands.push({
          offX: (Math.random() - 0.5) * 26,
          offY: (Math.random() - 0.5) * 26,
          tipOffX: (Math.random() - 0.5) * 14,
          tipOffY: (Math.random() - 0.5) * 14,
          thickness: 3.2 + Math.random() * 2.8,
          sagFactor: 0.14 + Math.random() * 0.18,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    return { active: true, dishIndex: idx, mode: dish.mode };
  }

  moveDrag(clientX, clientY, { isFever = false } = {}) {
    const d = this._drag;
    if (!d.active || this.cameraMode !== "closeup" || d.dishIndex !== this.activeDishIndex) {
      return { dragging: false, pullDist: 0, snapped: false, biteResult: null, speed: 0 };
    }
    const idx = d.dishIndex;
    const dish = this.dishes[idx];
    const ds = this.dishStates[idx];
    if (!ds || ds.cleared) {
      d.active = false;
      d.strands = [];
      return { dragging: false, pullDist: 0, snapped: false, biteResult: null, speed: 0 };
    }

    const pt = this.getLogicalPoint(clientX, clientY);
    const stepSpeed = Math.hypot(pt.x - d.curLogX, pt.y - d.curLogY);
    d.prevLogX = d.curLogX;
    d.prevLogY = d.curLogY;
    d.curLogX = pt.x;
    d.curLogY = pt.y;

    const pullDist = Math.hypot(pt.x - d.startLogX, pt.y - d.startLogY);
    if (pullDist > d.maxDist) d.maxDist = pullDist;

    const pullCap = Math.min(1, pullDist / DRAG_SNAP_DIST);
    if (pullDist > 4) {
      const ux = (pt.x - d.startLogX) / pullDist;
      const uy = (pt.y - d.startLogY) / pullDist;
      this.dishTugX = ux * 5.2 * pullCap;
      this.dishTugY = uy * 5.2 * pullCap;
    }

    if (pullDist >= DRAG_SNAP_DIST) {
      d.didSnap = true;
      if (d.strands.length > 0) {
        this._spawnSnapDroplets(dish, d.startLogX, d.startLogY, pt.x, pt.y);
      }
      const biteResult = this._executeLogicalBite(idx, d.startLogX, d.startLogY, {
        isFever,
        scaleMult: 1.12,
        sfxWord: "爆拉!!",
      });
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
      return { dragging: true, pullDist, snapped: true, biteResult, speed: clamp(stepSpeed / 12, 0.4, 2.2) };
    }
    return { dragging: true, pullDist, snapped: false, biteResult: null, speed: clamp(stepSpeed / 12, 0.2, 2.0) };
  }

  endDrag(clientX, clientY, { isFever = false } = {}) {
    const d = this._drag;
    if (!d.active) return { wasDrag: false, biteResult: null };
    const idx = d.dishIndex;
    const dish = this.dishes[idx];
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

    if (!didSnap && maxDist < DRAG_TAP_THRESHOLD) {
      return { wasDrag: false, biteResult: null };
    }
    if (!didSnap && maxDist >= DRAG_RELEASE_TEAR && this.cameraMode === "closeup" && idx === this.activeDishIndex) {
      if (hadStrands) this._spawnSnapDroplets(dish, startX, startY, curX, curY);
      const biteResult = this._executeLogicalBite(idx, startX, startY, { isFever, scaleMult: 1.05 });
      return { wasDrag: true, biteResult };
    }
    return { wasDrag: true, biteResult: null };
  }

  // ===========================================================================
  // Curated Seasonings: Animated Pour/Shower + Food-Clipped Stamping & Live VFX
  // ===========================================================================

  applySauceToDish(dishIndex, sauce) {
    const ds = this.dishStates[dishIndex];
    const dish = this.dishes[dishIndex];
    if (!ds || !dish || ds.cleared || !sauce) return null;

    const sampled = sampleEdibleFoodPoints(ds, 44);
    if (sampled.points.length === 0) return null;

    const wasAlreadyApplied = ds.appliedSauces.has(sauce.id);
    ds.appliedSauces.add(sauce.id);

    const b = sampled.bounds;
    const spanX = Math.max(48, b.maxX - b.minX);
    const spanY = Math.max(48, b.maxY - b.minY);
    const seed = Math.random() * 100;

    if (sauce.id === "houttuynia") {
      // 24 chopped pale-celadon root segments (with signature reddish-brown node) + 16 torn emerald leaves
      const items = [];
      const total = Math.min(40, sampled.points.length);
      for (let i = 0; i < total; i++) {
        const pt = sampled.points[i];
        const isRoot = i < 24;
        items.push({
          kind: isRoot ? "root" : "leaf",
          x: pt.x,
          y: pt.y,
          len: isRoot ? (15 + Math.random() * 8) * SCALE : (10.5 + Math.random() * 6.5) * SCALE,
          wid: isRoot ? (5.8 + Math.random() * 1.8) * SCALE : (7.5 + Math.random() * 4.5) * SCALE,
          rot: Math.random() * Math.PI * 2,
          delay: (i / total) * 0.42 + Math.random() * 0.08,
          leafColor: ["#2d6a4f", "#40916c", "#62b687"][i % 3],
          seed: seed + i * 2.7,
          stamped: false,
        });
      }
      this.saucePours.push({
        type: "houttuynia",
        dishIndex,
        sauce,
        items,
        t: 0,
        dur: 0.48,
      });
    } else if (sauce.id === "suansun") {
      // 24 golden pickled bamboo shoot shreds + crimson chili-oil sheen pools + toasted sesame + playful aroma wisps!
      const items = [];
      const total = Math.min(34, sampled.points.length);
      for (let i = 0; i < total; i++) {
        const pt = sampled.points[i];
        const isShoot = i < 24;
        items.push({
          kind: isShoot ? "shoot" : "oilPool",
          x: pt.x,
          y: pt.y,
          len: (18 + Math.random() * 11) * SCALE,
          wid: (4.4 + Math.random() * 2.2) * SCALE,
          curve: (Math.random() - 0.5) * 8.5 * SCALE,
          r: (18 + Math.random() * 13) * SCALE,
          rot: Math.random() * Math.PI * 2,
          delay: (i / total) * 0.40 + Math.random() * 0.08,
          seed: seed + i * 3.1,
          stamped: false,
        });
      }
      this.saucePours.push({
        type: "suansun",
        dishIndex,
        sauce,
        items,
        t: 0,
        dur: 0.46,
      });

      // Spawn 4 playful curling aroma wisps rising gently off the dish!
      const cl = dish.closeupLayout;
      for (let w = 0; w < 4; w++) {
        this.sauceWisps.push({
          kind: "aroma",
          x: cl.cx + (w - 1.5) * 58 + (Math.random() - 0.5) * 18,
          y: cl.cy - 20 + (Math.random() - 0.5) * 44,
          t: 0,
          dur: 1.55 + Math.random() * 0.35,
          phase: Math.random() * Math.PI * 2,
          amp: 12 + Math.random() * 8,
        });
      }
    } else if (sauce.id === "wasabi") {
      // Seamless sculpted emerald-lime wasabi paste S-ribbon extruded from piping nozzle!
      const steps = 18;
      const pts = [];
      const isNarrow = dish.mode === "crystal";
      const padX = Math.min(22, spanX * 0.14);
      const padY = Math.min(22, spanY * 0.14);
      const x0 = b.minX + padX;
      const x1 = b.maxX - padX;
      const yMid = b.cy;
      const ampY = Math.max(24, (spanY - padY * 2) * (isNarrow ? 0.38 : 0.35));

      for (let i = 0; i < steps; i++) {
        const u = i / (steps - 1);
        const x = isNarrow
          ? b.cx + Math.sin(u * Math.PI * 4.0 + seed * 0.2) * Math.max(18, spanX * 0.28)
          : lerp(x0, x1, u);
        const y = isNarrow
          ? lerp(b.minY + padY, b.maxY - padY, u)
          : yMid + Math.sin(u * Math.PI * 3.0 + seed * 0.25) * ampY;
        pts.push({
          x: clamp(x, 16, WORK_SIZE - 16),
          y: clamp(y, 16, WORK_SIZE - 16),
          dripLen: 0,
          seedOffset: (Math.random() - 0.5) * 4,
          seedAngle: Math.random() * Math.PI,
        });
      }
      const liveCanvas = document.createElement("canvas");
      liveCanvas.width = WORK_SIZE;
      liveCanvas.height = WORK_SIZE;
      this.saucePours.push({
        type: "wasabi",
        dishIndex,
        sauce,
        ribbons: [pts],
        baseWidth: 10.5 * SCALE,
        liveCanvas,
        liveCtx: liveCanvas.getContext("2d"),
        t: 0,
        dur: 0.42,
      });

      // Cool nostril-zing lime-mint mist bursts!
      const cl = dish.closeupLayout;
      for (let i = 0; i < 14; i++) {
        const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
        const spd = 85 + Math.random() * 145;
        this.particles.push({
          kind: "zingSpark",
          x: cl.cx + (Math.random() - 0.5) * 140,
          y: cl.cy + (Math.random() - 0.5) * 100,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          gravity: -35,
          size: 3.2 + Math.random() * 4.2,
          alpha: 0.92,
          life: 0.48 + Math.random() * 0.34,
          maxLife: 0.82,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 7,
        });
      }
    } else if (sauce.id === "sesame") {
      // Seamless rich velvety Beijing 二八 sesame-paste silk waterfall ribbons + toasted sesame!
      const isNarrow = dish.mode === "crystal";
      const ribbonCount = isNarrow ? 1 : 2;
      const ribbons = [];
      const padX = Math.min(22, spanX * 0.13);
      const padY = Math.min(22, spanY * 0.15);
      for (let r = 0; r < ribbonCount; r++) {
        const steps = 14;
        const baseY = ribbonCount === 1 ? b.cy : b.cy + (r === 0 ? -spanY * 0.19 : spanY * 0.19);
        const ribbonPts = [];
        for (let i = 0; i < steps; i++) {
          const u = i / (steps - 1);
          const x = isNarrow
            ? b.cx + Math.sin(u * Math.PI * 2.8 + seed) * Math.max(16, spanX * 0.24)
            : lerp(b.minX + padX, b.maxX - padX, r % 2 === 0 ? u : 1 - u);
          const y = isNarrow
            ? lerp(b.minY + padY, b.maxY - padY, u)
            : clamp(baseY + Math.sin(u * Math.PI * 2.2 + seed + r * 1.9) * (spanY * 0.14), b.minY + 12, b.maxY - 12);
          ribbonPts.push({
            x: clamp(x, 16, WORK_SIZE - 16),
            y: clamp(y, 16, WORK_SIZE - 16),
            dripLen: u > 0.18 && u < 0.85 && i % 4 === 2 ? (14 + Math.random() * 14) * SCALE : 0,
            seedOffset: (Math.random() - 0.5) * 4.5,
            seedAngle: Math.random() * Math.PI,
          });
        }
        ribbons.push(ribbonPts);
      }
      const liveCanvas = document.createElement("canvas");
      liveCanvas.width = WORK_SIZE;
      liveCanvas.height = WORK_SIZE;
      this.saucePours.push({
        type: "sesame",
        dishIndex,
        sauce,
        ribbons,
        baseWidth: 15.5 * SCALE,
        liveCanvas,
        liveCtx: liveCanvas.getContext("2d"),
        t: 0,
        dur: 0.44,
      });
    } else if (sauce.id === "poprocks") {
      // 42 vibrant multicolor popping candy crystals raining down + 18 live surface crackling poppers!
      const palette = ["#ff5ca8", "#48e5ff", "#ffe066", "#c084fc", "#80ff72"];
      const items = [];
      const total = Math.min(42, sampled.points.length);
      for (let i = 0; i < total; i++) {
        const pt = sampled.points[i];
        items.push({
          x: pt.x,
          y: pt.y,
          size: (3.6 + Math.random() * 3.6) * SCALE,
          color: palette[i % palette.length],
          rot: Math.random() * Math.PI * 2,
          delay: (i / total) * 0.36 + Math.random() * 0.08,
          seed: seed + i * 4.1,
          stamped: false,
        });
      }
      this.saucePours.push({
        type: "poprocks",
        dishIndex,
        sauce,
        items,
        t: 0,
        dur: 0.44,
      });
    }

    // Spawn matching splash/sparkle burst around hero food
    const cl = dish.closeupLayout;
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 135;
      this.particles.push({
        kind: sauce.id === "poprocks" ? "popSpark" : "oilDrop",
        color:
          sauce.id === "poprocks"
            ? ["#ff66b2", "#5ce1e6", "#ffe066", "#c084fc"][i % 4]
            : sauce.color,
        x: cl.cx + (Math.random() - 0.5) * 140,
        y: cl.cy + (Math.random() - 0.5) * 90,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        gravity: sauce.id === "poprocks" ? 260 : 440,
        size: 2.6 + Math.random() * 3.2,
        alpha: 0.94,
        life: 0.36 + Math.random() * 0.28,
        maxLife: 0.64,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 10,
      });
    }

    this.dishScaleSpring = 1.055;
    this.dishScaleVel = 0;
    return {
      wasAlreadyApplied,
      appliedIds: [...ds.appliedSauces],
      appliedCount: ds.appliedSauces.size,
      triggeredCombos: ds.triggeredCombos,
    };
  }

  triggerTableSauceArmVisual(sauce) {
    if (!sauce) return;
    this.addSfxPopup(sauce.sfxWord, 224, 650, sauce.highlight || "#ffe066", 22, sauce.tableArmMsg);
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 70 + Math.random() * 120;
      this.particles.push({
        kind: sauce.id === "poprocks" ? "popSpark" : "oilDrop",
        color: sauce.id === "poprocks" ? ["#ff66b2", "#5ce1e6", "#ffe066", "#c084fc"][i % 4] : sauce.accent || sauce.color,
        x: 196 + (Math.random() - 0.5) * 180,
        y: 706,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 50,
        gravity: 300,
        size: 2.8 + Math.random() * 3,
        alpha: 0.94,
        life: 0.4 + Math.random() * 0.25,
        maxLife: 0.65,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 8,
      });
    }
  }

  _stampSauceItem(ds, pour, item) {
    const ctx = ds.sauceCtx;
    if (!ctx) return;
    ctx.save();

    if (pour.type === "houttuynia") {
      // Subtle glistening chili-vinegar dressing oil dot beneath landing piece
      ctx.fillStyle = "rgba(210, 68, 24, 0.22)";
      ctx.beginPath();
      ctx.ellipse(item.x + 1.5, item.y + 1.5, 6.2 * SCALE, 4.4 * SCALE, item.rot, 0, Math.PI * 2);
      ctx.fill();
      this._drawHouttuyniaPiece(ctx, item, item.x, item.y, item.rot, 1);
    } else if (pour.type === "suansun") {
      if (item.kind === "oilPool") {
        // Glossy translucent red chili-oil pool + crushed chili flakes + toasted sesame!
        ctx.fillStyle = "rgba(236, 92, 24, 0.22)";
        ctx.beginPath();
        ctx.ellipse(item.x, item.y, item.r, item.r * 0.76, item.rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(218, 46, 16, 0.36)";
        ctx.beginPath();
        ctx.ellipse(item.x, item.y, item.r * 0.62, item.r * 0.46, item.rot, 0, Math.PI * 2);
        ctx.fill();

        // Crushed red chili flake + white sesame
        ctx.fillStyle = "#9c160b";
        ctx.beginPath();
        ctx.ellipse(item.x + 3 * SCALE, item.y - 2 * SCALE, 2.8 * SCALE, 1.8 * SCALE, item.rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff1c9";
        ctx.beginPath();
        ctx.ellipse(item.x - 3.5 * SCALE, item.y + 2 * SCALE, 2.4 * SCALE, 1.2 * SCALE, item.rot + 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        this._drawSuansunStrip(ctx, item, item.x, item.y, item.rot, 1);
      }
    } else if (pour.type === "poprocks") {
      this._drawPopRockCrystal(ctx, item, item.x, item.y, item.rot, 1);
      // Keep up to 24 active crackling pop-rock sparkles on the dish surface!
      if (ds.activePopRocks.length < 28 && Math.random() < 0.55) {
        ds.activePopRocks.push({
          x: item.x,
          y: item.y,
          color: item.color,
          size: item.size,
          life: 1.45 + Math.random() * 0.65,
          maxLife: 2.1,
          phase: Math.random() * Math.PI * 2,
          freq: 14 + Math.random() * 14,
        });
      }
    }

    ctx.restore();
  }

  // Seamless 4-pass continuous quadratic-spline ribbon renderer (ZERO capsule seams!)
  _renderSmoothRibbonLayer(ctx, pour, progress) {
    const ribbons = pour.ribbons;
    if (!ctx || !ribbons || ribbons.length === 0) return;

    const isWasabi = pour.type === "wasabi";
    const w = pour.baseWidth;
    const totalPts = ribbons.reduce((sum, r) => sum + r.length, 0);
    let budget = Math.max(2, Math.floor(clamp(progress, 0, 1) * totalPts));

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let rIdx = 0; rIdx < ribbons.length && budget >= 2; rIdx++) {
      const fullPts = ribbons[rIdx];
      const count = Math.min(fullPts.length, budget);
      budget -= count;
      if (count < 2) continue;

      const pts = fullPts.slice(0, count);

      const traceSpline = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
        if (pts.length === 2) {
          ctx.lineTo(pts[1].x + ox, pts[1].y + oy);
        } else {
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) * 0.5 + ox;
            const my = (pts[i].y + pts[i + 1].y) * 0.5 + oy;
            ctx.quadraticCurveTo(pts[i].x + ox, pts[i].y + oy, mx, my);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x + ox, last.y + oy);
        }
      };

      const pStart = pts[0];
      const pEnd = pts[pts.length - 1];

      // Pass 1: Soft organic underside contact shadow along entire spline
      traceSpline(1.4, 3.6);
      ctx.strokeStyle = isWasabi ? "rgba(28, 56, 12, 0.36)" : "rgba(42, 18, 6, 0.42)";
      ctx.lineWidth = w + 4.2;
      ctx.stroke();

      // Pass 2: Rich outer rim along entire spline (+ downward gravity drips for sesame!)
      ctx.strokeStyle = isWasabi ? "#4e9218" : "#80471a";
      ctx.lineWidth = w + 2.2;
      traceSpline(0, 0);
      ctx.stroke();
      if (!isWasabi) {
        for (let i = 1; i < pts.length - 1; i++) {
          const pt = pts[i];
          if (pt.dripLen <= 0) continue;
          const dw = Math.max(4.8, w * 0.46);
          ctx.strokeStyle = "rgba(42, 18, 6, 0.32)";
          ctx.lineWidth = dw + 3;
          ctx.beginPath();
          ctx.moveTo(pt.x + 1, pt.y + 3);
          ctx.lineTo(pt.x + 1, pt.y + pt.dripLen + 2);
          ctx.stroke();
          ctx.strokeStyle = "#80471a";
          ctx.lineWidth = dw + 1.8;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y + 1);
          ctx.lineTo(pt.x, pt.y + pt.dripLen);
          ctx.stroke();
        }
      }

      // Pass 3: Silky continuous creamy sauce body (two-tone layered strokes, zero per-frame gradient)
      ctx.strokeStyle = isWasabi ? "#84d130" : "#b97932";
      ctx.lineWidth = w;
      traceSpline(0, 0);
      ctx.stroke();
      ctx.strokeStyle = isWasabi ? "#a4ec50" : "#d89c52";
      ctx.lineWidth = w * 0.68;
      traceSpline(-0.4, -w * 0.08);
      ctx.stroke();

      if (!isWasabi) {
        for (let i = 1; i < pts.length - 1; i++) {
          const pt = pts[i];
          if (pt.dripLen <= 0) continue;
          const dw = Math.max(4.8, w * 0.46);
          ctx.strokeStyle = "#c98b44";
          ctx.lineWidth = dw;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y + 1);
          ctx.lineTo(pt.x, pt.y + pt.dripLen);
          ctx.stroke();
          ctx.fillStyle = "rgba(255, 246, 224, 0.82)";
          ctx.beginPath();
          ctx.arc(pt.x - 0.9, pt.y + pt.dripLen - 1.2, dw * 0.26, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Pass 4: Continuous wet specular crest highlight
      traceSpline(-0.8, -w * 0.22);
      ctx.strokeStyle = isWasabi ? "rgba(242, 255, 212, 0.86)" : "rgba(255, 246, 222, 0.72)";
      ctx.lineWidth = Math.max(2.0, w * 0.24);
      ctx.stroke();

      // Pass 5: Embedded toasted white sesame seeds on 老麻酱
      if (!isWasabi) {
        for (let i = 1; i < pts.length; i += 2) {
          const pt = pts[i];
          ctx.save();
          ctx.translate(pt.x + pt.seedOffset, pt.y + pt.seedOffset * 0.5);
          ctx.rotate(pt.seedAngle);
          ctx.fillStyle = "#fff6db";
          ctx.strokeStyle = "#754114";
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.7 * SCALE, 1.4 * SCALE, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    ctx.restore();
  }

  _drawHouttuyniaPiece(ctx, item, x, y, rot, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    if (item.kind === "root") {
      const hw = item.len * 0.5;
      const hh = item.wid * 0.5;
      ctx.fillStyle = "rgba(32, 24, 12, 0.30)";
      ctx.beginPath();
      ctx.roundRect(-hw + 0.8, -hh + 1.4, item.len, item.wid, hh);
      ctx.fill();

      ctx.fillStyle = "#e6f0d2";
      ctx.strokeStyle = "#6e824c";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, item.len, item.wid, hh);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 255, 245, 0.42)";
      ctx.fillRect(-hw + 1, -hh + 0.5, item.len - 2, item.wid * 0.36);

      // Signature reddish-brown houttuynia node band!
      ctx.fillStyle = "#9e533e";
      ctx.fillRect(-1.1 * SCALE, -hh + 0.3, 2.2 * SCALE, item.wid - 0.6);

      ctx.fillStyle = "#fffef6";
      ctx.beginPath();
      ctx.ellipse(-hw + 1.0, 0, 1.1, hh * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const r = item.len * 0.56;
      ctx.fillStyle = "rgba(18, 38, 22, 0.28)";
      ctx.beginPath();
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2 + item.seed;
        const rad = r * (0.72 + 0.34 * Math.sin(v * 2.1 + item.seed));
        const px = Math.cos(a) * rad + 0.9;
        const py = Math.sin(a) * rad * 0.72 + 1.2;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = item.leafColor;
      ctx.beginPath();
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2 + item.seed;
        const rad = r * (0.72 + 0.34 * Math.sin(v * 2.1 + item.seed));
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad * 0.72;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(214, 250, 224, 0.58)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, 0);
      ctx.lineTo(r * 0.38, 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawSuansunStrip(ctx, item, x, y, rot, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    const hl = item.len * 0.5;
    const c = item.curve;

    // Contact shadow
    ctx.strokeStyle = "rgba(52, 16, 6, 0.34)";
    ctx.lineWidth = item.wid + 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-hl + 1, 1.4);
    ctx.quadraticCurveTo(0 + 1, c + 1.4, hl + 1, 1.4);
    ctx.stroke();

    // Chili-oil coated border
    ctx.strokeStyle = "#cc4218";
    ctx.lineWidth = item.wid + 1.1;
    ctx.beginPath();
    ctx.moveTo(-hl, 0);
    ctx.quadraticCurveTo(0, c, hl, 0);
    ctx.stroke();

    // Golden-amber crispy bamboo shoot body
    ctx.strokeStyle = "#f2c15a";
    ctx.lineWidth = item.wid;
    ctx.beginPath();
    ctx.moveTo(-hl, 0);
    ctx.quadraticCurveTo(0, c, hl, 0);
    ctx.stroke();

    // Wet oil glint filament
    ctx.strokeStyle = "rgba(255, 248, 220, 0.78)";
    ctx.lineWidth = Math.max(0.7, item.wid * 0.28);
    ctx.beginPath();
    ctx.moveTo(-hl * 0.7, -item.wid * 0.18);
    ctx.quadraticCurveTo(0, c - item.wid * 0.18, hl * 0.7, -item.wid * 0.18);
    ctx.stroke();

    ctx.restore();
  }

  _drawPopRockCrystal(ctx, item, x, y, rot, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    const r = item.size;
    // Soft shadow
    ctx.fillStyle = "rgba(18, 8, 24, 0.34)";
    ctx.beginPath();
    ctx.moveTo(1, -r + 1.2);
    ctx.lineTo(r * 0.85 + 1, 0.8);
    ctx.lineTo(0.8, r * 0.9 + 1.2);
    ctx.lineTo(-r * 0.85 + 1, 0.8);
    ctx.closePath();
    ctx.fill();

    // Faceted translucent neon crystal body
    ctx.fillStyle = item.color;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.85, -r * 0.12);
    ctx.lineTo(r * 0.45, r * 0.88);
    ctx.lineTo(-r * 0.72, r * 0.56);
    ctx.lineTo(-r * 0.86, -r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Razor crystal glint
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.25, Math.max(0.7, r * 0.26), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawSaucePours(ctx) {
    if (!this.saucePours || this.saucePours.length === 0) return;

    for (const pour of this.saucePours) {
      const tf = this._getDishTransform(pour.dishIndex);
      if (tf.alpha <= 0.05) continue;

      if (pour.items) {
        // Tumbling airborne particles (houttuynia / suansun / poprocks)
        const workScale = tf.drawSize / WORK_SIZE;
        for (const item of pour.items) {
          if (item.stamped) continue;
          const localT = (pour.t - item.delay) / Math.max(0.18, 1 - item.delay);
          if (localT < 0 || localT >= 1) continue;
          const ease = localT * localT;
          const land = this._workToLogical(pour.dishIndex, item.x, item.y);
          const startY = tf.cy - 210;
          const curX = land.x + Math.sin(localT * Math.PI) * 14 * (Math.floor(item.seed) % 2 === 0 ? 1 : -1);
          const curY = lerp(startY, land.y, ease);
          const spin = item.rot + (1 - localT) * 3.8;
          const sc = workScale * (1.26 - ease * 0.26);

          if (pour.type === "houttuynia") {
            this._drawHouttuyniaPiece(ctx, item, curX, curY, spin, sc);
          } else if (pour.type === "suansun") {
            if (item.kind === "oilPool") {
              ctx.save();
              ctx.fillStyle = "rgba(224, 58, 18, 0.88)";
              ctx.beginPath();
              ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else {
              this._drawSuansunStrip(ctx, item, curX, curY, spin, sc);
            }
          } else if (pour.type === "poprocks") {
            this._drawPopRockCrystal(ctx, item, curX, curY, spin, sc * 1.15);
          }
        }
        continue;
      }

      // Pouring liquid/paste stream from above into current landing point (wasabi / sesame)
      const ribbons = pour.ribbons;
      if (!ribbons || ribbons.length === 0) continue;
      const flatPts = ribbons.flat();
      if (flatPts.length === 0) continue;
      const curIdx = clamp(Math.floor(pour.t * (flatPts.length - 1)), 0, flatPts.length - 1);
      const curPt = flatPts[curIdx];
      const hit = this._workToLogical(pour.dishIndex, curPt.x, curPt.y);
      const spoutX = hit.x + Math.sin(this.time * 12) * 5 - 10;
      const spoutY = tf.cy - 210;
      const fade = pour.t > 0.84 ? clamp(1 - (pour.t - 0.84) / 0.16, 0, 1) : 1;

      const isWasabi = pour.type === "wasabi";
      const streamW = isWasabi ? 9.5 : 13.5;
      const outerCol = isWasabi ? "#569c1c" : "#8c5120";
      const bodyCol = isWasabi ? "#9ce848" : "#c98b44";
      const glintCol = isWasabi ? "#f2ffdc" : "rgba(255, 245, 220, 0.82)";

      ctx.save();
      ctx.globalAlpha = fade * 0.94;
      ctx.lineCap = "round";

      ctx.strokeStyle = outerCol;
      ctx.lineWidth = streamW + 2.5;
      ctx.beginPath();
      ctx.moveTo(spoutX, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 8, (spoutY + hit.y) * 0.5, hit.x, hit.y);
      ctx.stroke();

      ctx.strokeStyle = bodyCol;
      ctx.lineWidth = streamW;
      ctx.beginPath();
      ctx.moveTo(spoutX, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 8, (spoutY + hit.y) * 0.5, hit.x, hit.y);
      ctx.stroke();

      ctx.strokeStyle = glintCol;
      ctx.lineWidth = Math.max(2, streamW * 0.22);
      ctx.beginPath();
      ctx.moveTo(spoutX - 1.5, spoutY);
      ctx.quadraticCurveTo((spoutX + hit.x) * 0.5 + 6.5, (spoutY + hit.y) * 0.5, hit.x - 1.5, hit.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawSauceWisps(ctx) {
    if (!this.sauceWisps || this.sauceWisps.length === 0) return;
    ctx.save();
    ctx.lineCap = "round";
    for (const w of this.sauceWisps) {
      const p = w.t / w.dur;
      const alpha = Math.sin(p * Math.PI) * 0.42;
      if (alpha <= 0.01) continue;

      const baseY = w.y - p * 95;
      ctx.beginPath();
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const wx = w.x + Math.sin(u * Math.PI * 2.4 + this.time * 5 + w.phase) * w.amp * (0.5 + 0.5 * u);
        const wy = baseY - u * 44;
        if (s === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = `rgba(218, 245, 134, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 168, 92, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ===========================================================================
  // Clean-Plate Tower Launchers, Special Visual Triggers & Queries
  // ===========================================================================

  launchDishClearPlate(dishIndex) {
    const dish = this.dishes[dishIndex];
    const cl = dish?.closeupLayout || { cx: 224, cy: 472 };
    const stackIdx = Math.max(0, this.clearedOrder.indexOf(dishIndex));

    this.flyingProps.push({
      type: "plate",
      x: cl.cx,
      y: cl.cy,
      startX: cl.cx,
      startY: cl.cy,
      endX: TOWER_X,
      endY: TOWER_Y - stackIdx * 8.5,
      t: 0,
      dur: 0.54,
      plateColor: dish?.plateColor || "#f4efe6",
      plateRim: dish?.plateRim || "#d64535",
    });

    this.addSfxPopup("✨ 光盘 +1", cl.cx + 12, cl.cy - 68, "#ffe066", 30, "一粒不剩!");

    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const spd = 110 + Math.random() * 190;
      this.particles.push({
        kind: "goldSpark",
        x: cl.cx,
        y: cl.cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        gravity: 220,
        size: 4.5 + Math.random() * 4.5,
        alpha: 1,
        life: 0.62 + Math.random() * 0.25,
        maxLife: 0.87,
        rot: Math.random() * Math.PI,
        vrot: 8,
      });
    }
  }

  launchFlyingSkewer(x, y) {
    this.skewerTowerCount += 1;
    this.flyingProps.push({
      type: "skewer",
      x,
      y,
      startX: x,
      startY: y,
      endX: TOWER_X + 36 + (this.skewerTowerCount % 3) * 4,
      endY: TOWER_Y - 12,
      t: 0,
      dur: 0.46,
      rot: -0.4,
    });
  }

  addSfxPopup(text, x, y, color = "#fff4d6", size = 24, sub = "", dur = 0.72) {
    if (this.sfxPopups.length >= 5) this.sfxPopups.shift();
    this.sfxPopups.push({
      text,
      sub,
      x: clamp(x, 86, 412),
      y: clamp(y, 210, 620),
      color,
      size,
      t: 0,
      dur,
      rot: (Math.random() - 0.5) * 0.16,
    });
  }

  triggerFeverVisual() {
    this.feverFlash = 1.0;
    this.shakeDur = 0.24;
    this.shakeTime = 0.24;
    this.shakeMag = 7.0;
    this.addSfxPopup("哈——❄️ 冰爽暴走!", 234, 342, "#90f1ef", 28, "6秒超大口暴风吸入!");

    for (let i = 0; i < 36; i++) {
      const fromCola = i < 16;
      this.particles.push({
        kind: i % 3 === 0 ? "iceCrystal" : "bubble",
        x: fromCola ? 395 + (Math.random() - 0.5) * 80 : Math.random() * LOGICAL_W,
        y: fromCola ? 730 + (Math.random() - 0.5) * 60 : LOGICAL_H * 0.85 - Math.random() * 260,
        vx: (Math.random() - 0.5) * 140,
        vy: -250 - Math.random() * 320,
        gravity: -40,
        size: 4 + Math.random() * 8,
        alpha: 0.94,
        life: 0.7 + Math.random() * 0.5,
        maxLife: 1.2,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 5,
      });
    }
  }

  triggerSpicyPuff() {
    this.spicyFlash = 1.0;
    this.shakeDur = 0.28;
    this.shakeTime = 0.28;
    this.shakeMag = 7.2;
    this.addSfxPopup("🔥 油辣满格啦!!", 252, 344, "#ff8a5b", 26, "快长按右下冰可乐解腻!", 1.45);
    for (let i = 0; i < 14; i++) {
      const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 110 + Math.random() * 140;
      this.particles.push({
        kind: "goldSpark",
        x: 252 + (Math.random() - 0.5) * 80,
        y: 380 + (Math.random() - 0.5) * 30,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        gravity: 120,
        size: 3.5 + Math.random() * 4.5,
        alpha: 0.95,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        rot: Math.random() * Math.PI,
        vrot: 6,
      });
    }
  }

  triggerPackUpReveal() {
    this.packedUpReveal = true;
    this.packAnimT = 0;
    this.returnToTable();
  }

  triggerVictoryReveal() {
    this.victoryReveal = true;
    this.returnToTable();
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const spd = 95 + Math.random() * 155;
      this.particles.push({
        kind: "goldSpark",
        x: LOGICAL_W * 0.45,
        y: LOGICAL_H * 0.46,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 55,
        gravity: 170,
        size: 4 + Math.random() * 4.5,
        alpha: 0.96,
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
    const dish = this.dishes[idx];
    const ds = this.dishStates[idx];
    if (!dish) return null;
    const rem = ds ? ds.remainingRatio : 1;
    return {
      index: idx,
      id: dish.id,
      name: dish.name,
      shortName: dish.shortName,
      shortTag: dish.shortTag,
      mode: dish.mode,
      soundType: dish.soundType,
      guideMain: dish.guideMain || null,
      closeupHint: dish.closeupHint,
      finishQuote: dish.finishQuote,
      bites: ds ? ds.bites : 0,
      remainingRatio: rem,
      progress: clamp(1 - rem, 0, 1),
      cleared: Boolean(ds?.cleared),
      started: Boolean(ds && ds.bites > 0),
      appliedSauces: ds && ds.appliedSauces ? [...ds.appliedSauces] : [],
    };
  }

  getAllDishStates() {
    return this.dishes.map((_, idx) => this.getDishState(idx));
  }

  isAllCleared() {
    return this.dishStates.length === this.dishes.length && this.dishStates.every((ds) => ds && ds.cleared);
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
        dishHint: i % 4,
        anchorIdx: i,
      });
    }
  }

  _spawnBiteParticles(dishState, wx, wy, isFever, isFinal, isPerfect = false) {
    const cfg = dishState.cfg;
    const big = isPerfect || isFever;

    if (cfg.mode === "tanghulu") {
      const count = isFinal ? 24 : big ? 19 : 13;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * (isFinal || big ? 260 : 195);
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
      const count = isFinal ? 20 : big ? 17 : 11;
      for (let i = 0; i < count; i++) {
        const chip = dishState.crumbChips[(Math.random() * dishState.crumbChips.length) | 0];
        const ang = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * (isFinal || big ? 235 : 175);
        this.particles.push({
          kind: "crumbChip",
          chip,
          scale: 0.74 + Math.random() * 0.58,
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

    const dropCount = big ? 8 : 4;
    const dropColor = cfg.dripBody || "rgba(232, 134, 34, 0.85)";
    for (let i = 0; i < dropCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * (big ? 190 : 145);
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

    if (isFever || isPerfect) {
      const sparkCount = isFever ? 8 : 5;
      for (let i = 0; i < sparkCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * 170;
        this.particles.push({
          kind: isFever ? "iceCrystal" : "goldSpark",
          x: wx + (Math.random() - 0.5) * 24,
          y: wy + (Math.random() - 0.5) * 24,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 105,
          gravity: 190,
          size: 3.5 + Math.random() * 4.2,
          alpha: 0.9,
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
  // 60fps Update Loop (with Tanghulu slow-mo support!)
  // ===========================================================================

  update(rawDt) {
    const rd = Math.min(0.05, Math.max(0, rawDt));
    const d = this.slowMoTime > 0 ? rd * 0.28 : rd;
    if (this.slowMoTime > 0) this.slowMoTime = Math.max(0, this.slowMoTime - rd);

    this.time += d;

    // 1. Camera zoom glide (320ms easeOutCubic)
    if (this._zoomElapsed < ZOOM_DURATION) {
      this._zoomElapsed = Math.min(ZOOM_DURATION, this._zoomElapsed + rd);
      const e = easeOutCubic(this._zoomElapsed / ZOOM_DURATION);
      this.zoomT = lerp(this._zoomFrom, this._zoomTo, e);
      if (this._zoomElapsed >= ZOOM_DURATION && this._zoomTo === 0) {
        this.activeDishIndex = -1;
      }
    }

    // 2. Curved golden arc pointer oscillation (only ticks actively in Close-Up!)
    if (this.goldActive && this.cameraMode === "closeup" && this.activeDishIndex >= 0) {
      const dish = this.dishes[this.activeDishIndex];
      const gentleMult = dish && (dish.mode === "stretch" || dish.mode === "slurp") ? 0.72 : 1.0;
      const currentSpeed = (GAME_CONFIG.goldBaseSpeed + this.activeDishIndex * GAME_CONFIG.goldSpeedStep) * gentleMult;
      this.prevMovingAngle = this.movingAngle;
      this.goldOscPhase += d * currentSpeed;
      const osc = 0.5 + 0.5 * Math.sin(this.goldOscPhase);
      this.movingAngle = lerp(GAME_CONFIG.goldArcMinAngle, GAME_CONFIG.goldArcMaxAngle, osc);
    }

    if (this.coincidenceFlash > 0) {
      this.coincidenceFlash = Math.max(0, this.coincidenceFlash - rd * 2.4);
    }

    // 3. Soft damped spring bounce on food bite
    const springForce = (1 - this.dishScaleSpring) * 195;
    this.dishScaleVel = (this.dishScaleVel + springForce * d) * Math.exp(-14 * d);
    this.dishScaleSpring += this.dishScaleVel * d;
    if (!this._drag.active) {
      const decay = Math.exp(-16 * d);
      this.dishTugX *= decay;
      this.dishTugY *= decay;
    }

    // 4. Micro screen shake & atmosphere timers
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - rd);
    if (this.feverFlash > 0) this.feverFlash = Math.max(0, this.feverFlash - rd * 1.45);
    if (this.spicyFlash > 0) this.spicyFlash = Math.max(0, this.spicyFlash - rd * 1.8);
    if (this.packedUpReveal && this.packAnimT < 1) {
      this.packAnimT = Math.min(1, this.packAnimT + rd * 1.8);
    }

    // 5. Cola hold carbonated fizz micro-bubbles
    if (this.isHoldingCola && Math.random() < 0.7) {
      this.particles.push({
        kind: "bubble",
        x: lerp(415, 252, this.colaDrinkProgress) + (Math.random() - 0.5) * 60,
        y: lerp(718, 468, this.colaDrinkProgress) + (Math.random() - 0.5) * 35,
        vx: (Math.random() - 0.5) * 45,
        vy: -145 - Math.random() * 155,
        gravity: -40,
        size: 3 + Math.random() * 5,
        alpha: 0.88,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        rot: 0,
        vrot: 0,
      });
    }

    // 6. Ambient FEVER frost sparkles
    if (this.feverTimeLeft > 0 && Math.random() < 0.35) {
      this.particles.push({
        kind: "iceCrystal",
        x: 30 + Math.random() * (LOGICAL_W - 60),
        y: 180 + Math.random() * 560,
        vx: (Math.random() - 0.5) * 40,
        vy: -60 - Math.random() * 85,
        gravity: -20,
        size: 3 + Math.random() * 4.5,
        alpha: 0.85,
        life: 0.55 + Math.random() * 0.3,
        maxLife: 0.85,
        rot: Math.random() * Math.PI,
        vrot: 4,
      });
    }

    // 7. Update slow viscous 3D drips & auto-bridged cheese strands
    for (let i = 0; i < this.dishStates.length; i++) {
      const ds = this.dishStates[i];
      if (!ds || ds.cleared) continue;

      for (let j = ds.drips.length - 1; j >= 0; j--) {
        const dr = ds.drips[j];
        const rem = dr.targetLen - dr.len;
        if (rem > 0.25) {
          dr.len += Math.min(rem, dr.speed * (0.28 + 0.72 * (rem / dr.targetLen)) * d);
        } else if (!dr.stained) {
          dr.stained = true;
          stampOilDroplet(ds, dr.x + dr.nx * dr.len, dr.y + dr.ny * dr.len, dr.width * 1.15);
        }
      }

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

    // 8. Update flying plates & bamboo skewers
    for (let i = this.flyingProps.length - 1; i >= 0; i--) {
      const fp = this.flyingProps[i];
      fp.t += d / fp.dur;
      if (fp.t >= 1) {
        this.flyingProps.splice(i, 1);
        continue;
      }
      const et = easeOutCubic(fp.t);
      fp.x = lerp(fp.startX, fp.endX, et);
      fp.y = lerp(fp.startY, fp.endY, et) - Math.sin(fp.t * Math.PI) * 90;
      fp.rot = (fp.rot || 0) + d * 9;
    }

    // 9. Update restrained compact SFX popups
    for (let i = this.sfxPopups.length - 1; i >= 0; i--) {
      const s = this.sfxPopups[i];
      s.t += rd / s.dur;
      s.y -= 44 * rd;
      if (s.t >= 1) this.sfxPopups.splice(i, 1);
    }

    // 10. Update flying particles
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

    // 11. Advance delicate rising steam wisps
    for (let i = 0; i < this.steamWisps.length; i++) {
      const sw = this.steamWisps[i];
      sw.t += sw.speed * d;
      if (sw.t >= 1) {
        sw.t -= 1;
        sw.seed = Math.random() * Math.PI * 2;
      }
    }

    // 12. Advance animated sauce pours & stamp landed steps clipped cleanly to remaining food!
    for (let i = this.saucePours.length - 1; i >= 0; i--) {
      const pour = this.saucePours[i];
      const ds = this.dishStates[pour.dishIndex];
      pour.t += rd / pour.dur;
      let stampedAny = false;

      if (ds && !ds.cleared) {
        if (pour.items) {
          for (const item of pour.items) {
            if (!item.stamped && pour.t >= 0.96 * (item.delay + (1 - item.delay) * 0.92)) {
              item.stamped = true;
              this._stampSauceItem(ds, pour, item);
              stampedAny = true;
            }
          }
          if (stampedAny) {
            pruneSauceLayer(ds);
          }
        } else if (pour.ribbons && pour.liveCtx) {
          // Re-render silky seamless ribbon into liveCanvas clipped cleanly to food silhouette!
          pour.liveCtx.clearRect(0, 0, WORK_SIZE, WORK_SIZE);
          this._renderSmoothRibbonLayer(pour.liveCtx, pour, pour.t);
          maskWorkCanvasToFood(pour.liveCtx, ds);
        }
      }

      if (pour.t >= 1.05) {
        if (ds && !ds.cleared) {
          if (pour.items) {
            for (const item of pour.items) {
              if (!item.stamped) {
                item.stamped = true;
                this._stampSauceItem(ds, pour, item);
                stampedAny = true;
              }
            }
            if (stampedAny) pruneSauceLayer(ds);
          } else if (pour.ribbons) {
            this._renderSmoothRibbonLayer(ds.sauceCtx, pour, 1);
            pruneSauceLayer(ds);
          }
        }
        this.saucePours.splice(i, 1);
      }
    }

    // 13. Advance playful aroma wisps & live crackling Pop-Rock surface glints
    for (let i = this.sauceWisps.length - 1; i >= 0; i--) {
      this.sauceWisps[i].t += rd;
      if (this.sauceWisps[i].t >= this.sauceWisps[i].dur) {
        this.sauceWisps.splice(i, 1);
      }
    }
    for (let i = 0; i < this.dishStates.length; i++) {
      const ds = this.dishStates[i];
      if (!ds || !ds.activePopRocks || ds.activePopRocks.length === 0) continue;
      for (let j = ds.activePopRocks.length - 1; j >= 0; j--) {
        ds.activePopRocks[j].life -= rd;
        if (ds.activePopRocks[j].life <= 0) {
          ds.activePopRocks.splice(j, 1);
        }
      }
    }
  }

  // ===========================================================================
  // 60fps Render Pipeline
  // ===========================================================================

  renderStage(ctx, cw, ch, stageTransform, opts = {}) {
    const st = stageTransform || this.stageTransform || { scale: 1, ox: 0, oy: 0 };
    this.stageTransform = st;
    const showGoldenArc = opts.showGoldenArc !== false;
    const showTower = opts.showTower !== false;
    const showPills = opts.showPills !== false;

    // 1. Full-bleed 100% viewport background (ZERO black bars, ZERO picture-in-picture!)
    this._renderFullBleedBackground(ctx, cw, ch);

    ctx.save();
    let sx = st.ox;
    let sy = st.oy;
    if (this.shakeTime > 0 && this.shakeMag > 0) {
      const ratio = this.shakeTime / (this.shakeDur || 0.1);
      const amp = this.shakeMag * ratio * ratio * st.scale;
      sx += (Math.random() - 0.5) * 2 * amp;
      sy += (Math.random() - 0.5) * 2 * amp;
    }
    ctx.setTransform(st.scale, 0, 0, st.scale, sx, sy);

    // 2. Clean-Plate & Bamboo Skewer Tower
    if (showTower) {
      this._drawCleanPlateTower(ctx);
    }

    // 3. Render dishes (non-selected first, selected dish on top)
    if (!this.victoryReveal && !this.packedUpReveal) {
      for (let i = 0; i < this.dishes.length; i++) {
        if (i === this.activeDishIndex) continue;
        const tf = this._getDishTransform(i);
        if (tf.alpha > 0.01) {
          this._renderDish(ctx, i, tf);
        }
      }
      if (this.activeDishIndex >= 0 && this.activeDishIndex < this.dishes.length) {
        this._renderDish(ctx, this.activeDishIndex, this._getDishTransform(this.activeDishIndex));
      }
    } else {
      for (let i = 0; i < this.dishes.length; i++) {
        const tf = this._getDishTransform(i);
        if (tf.alpha > 0.01) {
          this._renderDish(ctx, i, tf);
        }
      }
    }

    // 4. Close-Up Mode Overlays: Curved Golden Arc Gauge + Squid Slurp Ring + Cheese Pull / Slurp Strands
    if (this.zoomT > 0.35 && this.activeDishIndex >= 0 && !this.victoryReveal && !this.packedUpReveal) {
      const activeDs = this.dishStates[this.activeDishIndex];
      const activeDish = this.dishes[this.activeDishIndex];
      const closeAlpha = clamp((this.zoomT - 0.35) / 0.45, 0, 1);

      if (activeDs && !activeDs.cleared) {
        if (showGoldenArc && activeDish.mode === "slurp") {
          this._drawSquidSlurpRing(ctx, closeAlpha, activeDs);
        }
        if (showGoldenArc) {
          this._drawGoldenTimingGuide(ctx, closeAlpha);
        }
      }
      if (this.isHoldingStretch) {
        this._drawCheesePullStrands(ctx);
      }
      if (this.isHoldingSlurp) {
        this._drawVermicelliSlurp(ctx);
      }
    }

    // 5. Airborne Seasoning Pours & Playful Aroma Wisps + Flying Plates/Skewers
    this._drawSaucePours(ctx);
    this._drawSauceWisps(ctx);
    this._drawFlyingProps(ctx);

    // 6. Delicate Rising Hot Steam (anchored tightly to fresh hot cross-sections; OFF on tanghulu!)
    if (!this.victoryReveal && !this.packedUpReveal) {
      this._renderSteam(ctx);
    }

    // 7. Table-view frosted dish name capsules (smoothly fade out on zoom-in)
    if (showPills && this.zoomT < 0.55 && !this.victoryReveal && !this.packedUpReveal) {
      this._renderTableDishPills(ctx, clamp(1 - this.zoomT * 2.2, 0, 1));
    }

    // 8. Active finger-drag elastic cheese strands
    if (this._drag.active && this._drag.strands.length > 0 && !this.isHoldingStretch) {
      this._renderActiveDragStrands(ctx);
    }

    // 9. Spotless Victory Sparkles / Zero-Waste Packed Bento Box
    if (this.victoryReveal) {
      this._drawSpotlessVictoryTable(ctx);
    } else if (this.packedUpReveal) {
      this._drawPackedBentoReveal(ctx);
    }

    // 10. Foreground Iced Cola Hold-to-Gulp Animation
    if (this.isHoldingCola) {
      this._drawColaPourEffect(ctx);
    }

    // 11. Flying Crumb Sprites, Glass Shards, Oil Drops, Bubbles & Ice Crystals
    this._renderParticles(ctx);

    // 12. Restrained Compact SFX Popups
    this._drawSfxPopups(ctx);

    ctx.restore();

    // 13. Full-viewport atmospheric overlays (Spicy haze, Spicy puff, Icy FEVER wave)
    this._renderAtmosphericOverlays(ctx, cw, ch);
  }

  render() {
    if (!this.ctx || !this.canvas) return;
    this.renderStage(this.ctx, this.canvas.width, this.canvas.height, {
      scale: this.dpr,
      ox: 0,
      oy: 0,
    });
  }

  _renderFullBleedBackground(ctx, cw, ch) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = this.images.bg_table;
    if (!bg) {
      // Warm walnut table fallback bands while bg_table.jpg streams in (zero black screen!)
      const y1 = Math.floor(ch * 0.14);
      const y2 = Math.floor(ch * 0.55);
      ctx.fillStyle = "#2b160b";
      ctx.fillRect(0, 0, cw, y1);
      ctx.fillStyle = "#482a17";
      ctx.fillRect(0, y1, cw, y2 - y1);
      ctx.fillStyle = "#351d0f";
      ctx.fillRect(0, y2, cw, ch - y2);
      return;
    }

    // Cover-fill 100% of viewport with smooth zoom interpolation (ZERO letterboxing / black bars!)
    const coverScale = Math.max(cw / bg.width, ch / bg.height);
    const zoom = lerp(1.0, 1.18, this.zoomT);
    const drawW = bg.width * coverScale * zoom;
    const drawH = bg.height * coverScale * zoom;
    const dx = (cw - drawW) * 0.46;
    const dy = (ch - drawH) * lerp(0.18, 0.46, this.zoomT);
    ctx.drawImage(bg, dx, dy, drawW, drawH);

    if (this.bgBlurCanvas && this.zoomT > 0.04) {
      ctx.save();
      ctx.globalAlpha = this.zoomT * 0.52;
      ctx.drawImage(this.bgBlurCanvas, 0, 0, cw, ch);
      ctx.restore();
    }

    const ov = this._ensureOverlayCache();
    ctx.save();
    ctx.globalAlpha = lerp(0.62, 0.86, this.zoomT);
    ctx.drawImage(ov.keyGlow, 0, 0, cw, ch);
    ctx.globalAlpha = lerp(0.55, 0.92, this.zoomT);
    ctx.drawImage(ov.vignette, 0, 0, cw, ch);
    ctx.globalAlpha = lerp(0.54, 0.95, this.zoomT);
    ctx.drawImage(ov.botScrim, 0, 0, cw, ch);
    ctx.restore();
  }

  // ===========================================================================
  // jq Migrated: Clean-Plate & Bamboo Skewer Tower + Flying Props
  // ===========================================================================

  _drawCleanPlateTower(ctx) {
    if (this.clearedOrder.length === 0 && this.skewerTowerCount === 0) return;

    ctx.save();
    ctx.translate(TOWER_X, TOWER_Y);
    ctx.scale(0.80, 0.80);

    // Warm grounding shadow on walnut wood
    ctx.fillStyle = "rgba(12, 5, 2, 0.48)";
    ctx.beginPath();
    ctx.ellipse(2, 13, 50, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stacked gleaming empty ceramic plates in exact order cleared
    for (let i = 0; i < this.clearedOrder.length; i++) {
      const dish = this.dishes[this.clearedOrder[i]];
      const py = -i * 10;
      ctx.fillStyle = dish?.plateRim || "#c94c38";
      ctx.beginPath();
      ctx.ellipse(0, py + 4, 44, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = dish?.plateColor || "#f5efe6";
      ctx.beginPath();
      ctx.ellipse(0, py, 44, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      if (i === this.clearedOrder.length - 1) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(-13, py - 2, 15, Math.PI * 1.1, Math.PI * 1.65);
        ctx.stroke();
      }
    }

    // Wooden bamboo skewer cup beside the plate stack
    if (this.skewerTowerCount > 0) {
      ctx.save();
      ctx.translate(45, -4);
      for (let s = 0; s < this.skewerTowerCount; s++) {
        const ang = -0.34 + (s % 5) * 0.17;
        ctx.save();
        ctx.rotate(ang);
        ctx.strokeStyle = "#e8c488";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(0, -44 - (s % 2) * 8);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = "#7a4726";
      ctx.strokeStyle = "#3f200f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-13, -8, 26, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Crisp warm gold badge under tower
    ctx.font = `700 13.5px ${this.fontFamily}`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(18, 9, 4, 0.72)";
    ctx.fillText(`★ 光盘 ×${this.clearedOrder.length}`, 1, 32);
    ctx.fillStyle = "rgba(255, 224, 102, 0.96)";
    ctx.fillText(`★ 光盘 ×${this.clearedOrder.length}`, 0, 31);

    ctx.restore();
  }

  _drawFlyingProps(ctx) {
    for (const fp of this.flyingProps) {
      ctx.save();
      ctx.translate(fp.x, fp.y);
      if (fp.type === "plate") {
        const sc = lerp(0.92, 0.30, easeOutCubic(fp.t));
        ctx.scale(sc, sc);
        this._drawCeramicPlate(ctx, 0, 0, 126, 88, fp.plateColor, fp.plateRim);
      } else if (fp.type === "skewer") {
        ctx.rotate(fp.rot);
        ctx.strokeStyle = "#f0cb8b";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-40, 0);
        ctx.lineTo(40, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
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

    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.87, ry * 0.86, 0, Math.PI * 1.12, Math.PI * 1.48);
    ctx.stroke();
    ctx.restore();
  }

  // ===========================================================================
  // jq Migrated: Curved Golden Arc Precision Timing Gauge (Zero Cat Paw!)
  // ===========================================================================

  _drawGoldenTimingGuide(ctx, alphaScale = 1) {
    if (!this.goldActive || this.isHoldingCola || alphaScale <= 0.02) return;

    const dish = this.dishes[this.activeDishIndex];
    const isSoft = dish && (dish.mode === "stretch" || dish.mode === "slurp");
    const isFever = this.feverTimeLeft > 0;
    const sweet = this.isInGoldSweetSpot();
    const minA = GAME_CONFIG.goldArcMinAngle;
    const maxA = GAME_CONFIG.goldArcMaxAngle;
    const halfA = GAME_CONFIG.goldSweetHalfAngle;
    const R = GOLD_ARC_R;

    const targetX = ARC_CX + Math.cos(this.targetAngle) * R;
    const targetY = ARC_CY + Math.sin(this.targetAngle) * R;
    const orbX = ARC_CX + Math.cos(this.movingAngle) * R;
    const orbY = ARC_CY + Math.sin(this.movingAngle) * R;

    ctx.save();
    ctx.globalAlpha = alphaScale * 0.96;
    ctx.lineCap = "round";

    // 1. Lacquer & gold curved channel cleanly right of the food (never obscuring food!)
    ctx.strokeStyle = "rgba(12, 5, 2, 0.54)";
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.arc(ARC_CX + 2, ARC_CY + 3, R, minA, maxA);
    ctx.stroke();

    ctx.strokeStyle = "rgba(42, 20, 10, 0.84)";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(ARC_CX, ARC_CY, R, minA, maxA);
    ctx.stroke();

    // Subtle inner & outer gold rim trim
    ctx.strokeStyle = "rgba(255, 208, 126, 0.36)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(ARC_CX, ARC_CY, R + 7, minA, maxA);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ARC_CX, ARC_CY, R - 7, minA, maxA);
    ctx.stroke();

    // Golden end-beads framing the arc
    [minA, maxA].forEach((endA) => {
      const ex = ARC_CX + Math.cos(endA) * R;
      const ey = ARC_CY + Math.sin(endA) * R;
      ctx.fillStyle = "#d9a04a";
      ctx.beginPath();
      ctx.arc(ex, ey, 3.8, 0, Math.PI * 2);
      ctx.fill();
    });

    // 2. Target sweet arc segment (layered halo glow, zero shadowBlur!)
    const segStart = Math.max(minA, this.targetAngle - halfA);
    const segEnd = Math.min(maxA, this.targetAngle + halfA);
    if (sweet || isFever) {
      ctx.strokeStyle = isFever ? "rgba(114, 239, 221, 0.30)" : "rgba(255, 214, 10, 0.32)";
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(ARC_CX, ARC_CY, R, segStart, segEnd);
      ctx.stroke();
    }
    ctx.strokeStyle = isFever
      ? "rgba(144, 241, 239, 0.85)"
      : sweet
      ? "#ffe66d"
      : "rgba(255, 198, 70, 0.56)";
    ctx.lineWidth = sweet ? 10.5 : 9.5;
    ctx.beginPath();
    ctx.arc(ARC_CX, ARC_CY, R, segStart, segEnd);
    ctx.stroke();

    // 3. Target coincidence emblem (crisp diamond -> glowing 4-point star when aligned!)
    const tickInX = ARC_CX + Math.cos(this.targetAngle) * (R - 11);
    const tickInY = ARC_CY + Math.sin(this.targetAngle) * (R - 11);
    const tickOutX = ARC_CX + Math.cos(this.targetAngle) * (R + 11);
    const tickOutY = ARC_CY + Math.sin(this.targetAngle) * (R + 11);
    ctx.strokeStyle = sweet || isFever ? "#fff9d6" : "#ffd166";
    ctx.lineWidth = sweet ? 2.8 : 2;
    ctx.beginPath();
    ctx.moveTo(tickInX, tickInY);
    ctx.lineTo(tickOutX, tickOutY);
    ctx.stroke();

    if (sweet) {
      ctx.fillStyle = isFever ? "rgba(114, 239, 221, 0.32)" : "rgba(255, 224, 102, 0.34)";
      ctx.beginPath();
      ctx.arc(targetX, targetY, 18, 0, Math.PI * 2);
      ctx.fill();
      this._drawFourPointStar(ctx, targetX, targetY, 13.5, "#fffbe6");
    } else {
      this._drawDiamond(ctx, targetX, targetY, 7.2, "#ffe066");
    }

    // 4. Moving golden comet pointer + glowing arc tail
    const dir = Math.sign(this.movingAngle - this.prevMovingAngle) || 1;
    const tailA = clamp(this.movingAngle - dir * 0.16, minA, maxA);
    const tailStart = Math.min(tailA, this.movingAngle);
    const tailEnd = Math.max(tailA, this.movingAngle);
    const pointerColor = isFever ? "#a8f0ff" : sweet ? "#ffffff" : "#ffe066";

    if (Math.abs(tailEnd - tailStart) > 0.01) {
      ctx.strokeStyle = isFever ? "rgba(168, 240, 255, 0.55)" : "rgba(255, 224, 102, 0.62)";
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(ARC_CX, ARC_CY, R, tailStart, tailEnd);
      ctx.stroke();
    }

    ctx.fillStyle = isFever
      ? "rgba(0, 180, 216, 0.34)"
      : sweet
      ? "rgba(255, 214, 10, 0.40)"
      : "rgba(255, 159, 28, 0.28)";
    ctx.beginPath();
    ctx.arc(orbX, orbY, sweet ? 16 : 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pointerColor;
    ctx.beginPath();
    ctx.arc(orbX, orbY, sweet ? 9.2 : 6.8, 0, Math.PI * 2);
    ctx.fill();

    // 5. Brief micro-hint beneath the lower-left arc tip until first Perfect big bite
    if (!this.hasPerfectBite) {
      const hintX = Math.max(74, ARC_CX + Math.cos(minA) * R);
      const hintY = ARC_CY + Math.sin(minA) * R + 24;
      ctx.font = `800 12.5px ${this.fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillStyle = sweet ? "#ffffff" : "#ffe066";
      ctx.strokeStyle = "#3a1909";
      ctx.lineWidth = 3.5;
      const hint = sweet ? "★ 就现在!" : "★ 重合=大吃一口";
      ctx.strokeText(hint, hintX, hintY);
      ctx.fillText(hint, hintX, hintY);
    }

    // 6. Coincidence hit starburst right on the arc!
    if (this.coincidenceFlash > 0) {
      const f = this.coincidenceFlash;
      const fx = ARC_CX + Math.cos(this.coincidenceFlashAngle) * R;
      const fy = ARC_CY + Math.sin(this.coincidenceFlashAngle) * R;
      ctx.save();
      ctx.globalAlpha = f * alphaScale;

      ctx.strokeStyle = "#fff9d6";
      ctx.lineWidth = 13 * f;
      ctx.beginPath();
      ctx.arc(
        ARC_CX,
        ARC_CY,
        R,
        Math.max(minA, this.coincidenceFlashAngle - halfA),
        Math.min(maxA, this.coincidenceFlashAngle + halfA)
      );
      ctx.stroke();

      const ringR = 12 + (1 - f) * 52;
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 4 * f;
      ctx.beginPath();
      ctx.arc(fx, fy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      this._drawFourPointStar(ctx, fx, fy, 17 + (1 - f) * 16, "#ffffff");
      ctx.restore();
    }

    ctx.restore();
  }

  // ===========================================================================
  // jq Migrated: Cheese Stretch Strands, Vermicelli Slurp, Cola Pour & Finale FX
  // ===========================================================================

  _drawCheesePullStrands(ctx) {
    const p = clamp(this.stretchProgress, 0, 1);
    const dish = this.dishes[this.activeDishIndex];
    const hx = dish?.closeupLayout.cx ?? 222;
    const hy = dish?.closeupLayout.cy ?? 472;
    const liftY = hy - 32 - p * 165;
    const isGold = p >= 0.58 && p <= 0.92;

    ctx.save();
    const offsets = [-34, 0, 32];
    offsets.forEach((ox, idx) => {
      const startX = hx + ox * 0.8;
      const startY = hy + 6;
      const endX = hx + ox * (0.28 + 0.1 * Math.sin(this.time * 12 + idx));
      const endY = liftY;
      const ctrlX = (startX + endX) / 2 + Math.sin(this.time * 8 + idx * 2) * 14;
      const ctrlY = (startY + endY) / 2 + 12;

      ctx.strokeStyle = isGold ? "#ffe066" : "#f6b93b";
      ctx.lineWidth = Math.max(5, (15 - p * 6) * (idx === 1 ? 1.25 : 0.85));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
      ctx.stroke();

      ctx.strokeStyle = "#fff8d6";
      ctx.lineWidth = Math.max(2, 5 - p * 2);
      ctx.beginPath();
      ctx.moveTo(startX - 2, startY);
      ctx.quadraticCurveTo(ctrlX - 3, ctrlY, endX - 2, endY);
      ctx.stroke();
    });

    // Tension bar right above pulled cheese
    const barW = 186;
    const barH = 16;
    const bx = hx - barW / 2;
    const by = Math.max(210, liftY - 42);

    ctx.fillStyle = "rgba(28, 16, 10, 0.84)";
    ctx.beginPath();
    ctx.roundRect(bx - 4, by - 4, barW + 8, barH + 8, 12);
    ctx.fill();

    // Gold sweet zone (58% - 92%)
    ctx.fillStyle = "rgba(255, 214, 64, 0.35)";
    ctx.fillRect(bx + barW * 0.58, by, barW * 0.34, barH);
    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + barW * 0.58, by, barW * 0.34, barH);

    ctx.fillStyle = isGold ? "#ffe066" : "#ff9f1c";
    ctx.beginPath();
    ctx.roundRect(bx, by, barW * p, barH, 8);
    ctx.fill();

    ctx.fillStyle = isGold ? "#ffe066" : "#fff5e4";
    ctx.font = '800 15px "PingFang SC", system-ui, -apple-system, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(isGold ? "✨ 松手爆拉!!" : "🧀 拉丝蓄力中...", hx, by - 10);
    ctx.restore();
  }

  _drawSquidSlurpRing(ctx, alphaScale, ds) {
    const dish = this.dishes[this.activeDishIndex];
    const hx = dish?.closeupLayout.cx ?? 220;
    const hy = dish?.closeupLayout.cy ?? 472;
    const pct = clamp(1 - ds.remainingRatio, 0, 1);
    if (pct <= 0.01 && !this.isHoldingSlurp) return;

    ctx.save();
    ctx.globalAlpha = alphaScale * (this.isHoldingSlurp ? 0.9 : 0.55);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(hx, hy, 162, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();

    ctx.strokeStyle = "#ffd166";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(hx, hy, 162, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawVermicelliSlurp(ctx) {
    const dish = this.dishes[this.activeDishIndex];
    const isLuosifen = dish?.id === "luosifen";
    const hx = dish?.closeupLayout.cx ?? 274;
    const hy = dish?.closeupLayout.cy ?? 444;

    ctx.save();
    for (let i = 0; i < 6; i++) {
      const baseX = hx + (i - 2.5) * 26;
      const baseY = hy + 18 + Math.sin(this.time * 18 + i) * 10;
      const mouthX = hx + (i - 2.5) * 10;
      const mouthY = hy + 210;
      const wave1 = Math.sin(this.time * 24 + i * 1.4) * 22;
      const wave2 = Math.cos(this.time * 21 + i * 1.9) * 18;

      if (isLuosifen) {
        // Plump glossy white rice noodles coated with vibrant crimson chili-oil sheen
        ctx.strokeStyle = "#e63d1e";
        ctx.lineWidth = 7.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.bezierCurveTo(baseX + wave1, baseY + 65, mouthX + wave2, baseY + 135, mouthX, mouthY);
        ctx.stroke();

        ctx.strokeStyle = "#fff5e6";
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.bezierCurveTo(baseX + wave1, baseY + 65, mouthX + wave2, baseY + 135, mouthX, mouthY);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(baseX - 1, baseY);
        ctx.bezierCurveTo(baseX + wave1 - 1, baseY + 65, mouthX + wave2 - 1, baseY + 135, mouthX - 1, mouthY);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "rgba(255, 224, 150, 0.85)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.bezierCurveTo(baseX + wave1, baseY + 65, mouthX + wave2, baseY + 135, mouthX, mouthY);
        ctx.stroke();

        ctx.strokeStyle = "rgba(255, 252, 235, 0.92)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(baseX - 1, baseY);
        ctx.bezierCurveTo(baseX + wave1 - 1, baseY + 65, mouthX + wave2 - 1, baseY + 135, mouthX - 1, mouthY);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawColaPourEffect(ctx) {
    const p = clamp(this.colaDrinkProgress, 0, 1);
    const cola = this.images.prop_cola;
    const targetX = 270;
    const targetY = 468;

    ctx.save();
    const cx = lerp(415, targetX, easeOutCubic(p));
    const cy = lerp(736, targetY, easeOutCubic(p));
    const tilt = -0.32 * p;
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    const sc = 0.62 + p * 0.38;
    ctx.scale(sc, sc);
    if (cola) {
      ctx.drawImage(cola, -cola.width / 2, -cola.height / 2);
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(144, 241, 239, 0.95)";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(targetX, targetY, 92, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();

    this._drawPillBubble(ctx, "吨！吨！吨！", "#00b4d8", "#ffffff", 20, targetX, targetY - 106);
    ctx.restore();
  }

  _drawSpotlessVictoryTable(ctx) {
    ctx.save();
    const pulse = 0.75 + Math.sin(this.time * 4) * 0.25;
    ctx.translate(270, 468);

    ctx.fillStyle = `rgba(255, 240, 180, ${0.14 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 165, 115, -0.15, 0, Math.PI * 2);
    ctx.fill();

    [
      [-74, -38, 18],
      [72, -24, 15],
      [-22, 50, 13],
      [46, 44, 17],
    ].forEach(([sx, sy, sr], idx) => {
      const s = sr * (0.7 + 0.35 * Math.sin(this.time * 5 + idx * 1.5));
      this._drawFourPointStar(ctx, sx, sy, s, "#fff6cc");
    });

    this._drawPillBubble(ctx, "★ 全桌光盘 · 桌面反光太治愈了！", "#f59e0b", "#fffef8", 18, 0, -8);
    ctx.restore();
  }

  _drawPackedBentoReveal(ctx) {
    const t = easeOutBack(this.packAnimT);
    ctx.save();
    ctx.translate(270, 468);
    ctx.scale(t, t);

    ctx.fillStyle = "rgba(15, 7, 3, 0.48)";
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

    ctx.fillStyle = "#f0c896";
    ctx.beginPath();
    ctx.roundRect(-114, -68, 228, 42, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#d94130";
    ctx.fillRect(-18, -68, 36, 124);
    ctx.fillStyle = "#fff8eb";
    ctx.beginPath();
    ctx.roundRect(-64, -10, 128, 36, 10);
    ctx.fill();
    ctx.fillStyle = "#9c281c";
    ctx.font = `800 16px ${this.fontFamily}`;
    ctx.textAlign = "center";
    ctx.fillText("粒米不浪费", 0, 14);

    ctx.restore();
  }

  _drawSfxPopups(ctx) {
    if (this.sfxPopups.length === 0) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const s of this.sfxPopups) {
      const scale = s.t < 0.22 ? easeOutBack(s.t / 0.22) : 1 + (s.t - 0.22) * 0.08;
      const alpha = s.t > 0.62 ? clamp(1 - (s.t - 0.62) / 0.38, 0, 1) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.scale(scale, scale);

      ctx.font = `900 ${s.size}px ${this.fontFamily}`;
      ctx.lineWidth = 6;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#3a1909";
      ctx.strokeText(s.text, 0, 0);
      ctx.fillStyle = s.color;
      ctx.fillText(s.text, 0, 0);

      if (s.sub) {
        ctx.font = `800 14px ${this.fontFamily}`;
        ctx.lineWidth = 4.5;
        ctx.strokeText(s.sub, 0, 23);
        ctx.fillStyle = "#ffe066";
        ctx.fillText(s.sub, 0, 23);
      }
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

  _drawPillBubble(ctx, text, bgColor, fgColor, fontSize = 18, x = 0, y = 0) {
    ctx.save();
    ctx.font = `800 ${fontSize}px ${this.fontFamily}`;
    const w = ctx.measureText(text).width + 28;
    const h = fontSize + 18;
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = "#fff4d6";
    ctx.lineWidth = 2.5;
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

  // ===========================================================================
  // pure Photorealistic Dish, Drips, Elastic Strands, Steam & Table Pills
  // ===========================================================================

  _renderDish(ctx, dishIndex, tf) {
    const ds = this.dishStates[dishIndex];
    const dish = this.dishes[dishIndex];
    if (!ds) {
      if (!dish) return;
      const imgKey = `dish_${dish.id}`;
      const dishImg = this.images[imgKey];
      const half = tf.drawSize * 0.5;
      const sc = tf.shadowScale;

      if (!dishImg) {
        // Warm ceramic-plate silhouette shimmer while dish image streams in (never a black box!)
        const pulse = 0.72 + 0.28 * Math.sin(this.time * 3.2 + dishIndex * 1.1);
        ctx.save();
        ctx.globalAlpha = tf.alpha * 0.52 * pulse;
        ctx.translate(tf.cx, tf.cy + 6 * sc);
        const rx = half * 0.66;
        const ry = half * 0.48;
        ctx.fillStyle = "rgba(180, 118, 68, 0.16)";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 224, 176, 0.20)";
        ctx.beginPath();
        ctx.ellipse(-rx * 0.12, -ry * 0.15, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 218, 164, ${(0.22 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.84, ry * 0.84, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Smooth 200ms fade + subtle scale settle once outer dish photo arrives
      const loadedAt = this._imageLoadedAt[imgKey] || 0;
      const fadeT = loadedAt > 0 ? clamp((performance.now() - loadedAt) / 200, 0, 1) : 1;
      const easeFade = easeOutCubic(fadeT);
      const settle = lerp(0.95, 1.0, easeFade);
      const drawSize = tf.drawSize * settle;
      const drawHalf = drawSize * 0.5;

      ctx.save();
      ctx.globalAlpha = tf.alpha * easeFade;
      ctx.translate(tf.cx, tf.cy);

      // Soft warm grounding shadow on walnut table (layered ellipses, zero per-frame gradient)
      ctx.fillStyle = "rgba(20, 9, 3, 0.18)";
      ctx.beginPath();
      ctx.ellipse(8 * sc, 13 * sc, drawHalf * 0.72, drawHalf * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(20, 9, 3, 0.24)";
      ctx.beginPath();
      ctx.ellipse(8 * sc, 13 * sc, drawHalf * 0.48, drawHalf * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(tf.rotRad);
      ctx.drawImage(dishImg, -drawHalf, -drawHalf, drawSize, drawSize);
      ctx.restore();
      return;
    }

    const half = tf.drawSize * 0.5;
    const sc = tf.shadowScale;
    const isClearedNonFoil = ds.cleared && ds.cfg.mode !== "foil_bowl" && ds.cfg.mode !== "bowl_broth";

    ctx.save();
    ctx.globalAlpha = tf.alpha;
    ctx.translate(tf.cx, tf.cy);

    const castDx = 11 * sc;
    const castDy = 16 * sc;
    const aoDx = 3.2 * sc;
    const aoDy = 4.8 * sc;

    if (ds.cfg.tableOilStrength > 0.01) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.stainCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    if (ds.underShadowCanvas) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.underShadowCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    if (!isClearedNonFoil) {
      ctx.save();
      ctx.translate(castDx, castDy);
      ctx.rotate(tf.rotRad);
      ctx.globalAlpha = tf.alpha * lerp(0.42, 0.48, this.zoomT);
      ctx.drawImage(ds.shadowSoftCanvas, -half * 1.03, -half * 1.03, tf.drawSize * 1.06, tf.drawSize * 1.06);
      ctx.restore();
    }

    if (ds.underCanvas) {
      ctx.save();
      ctx.rotate(tf.rotRad);
      ctx.drawImage(ds.underCanvas, -half, -half, tf.drawSize, tf.drawSize);
      ctx.restore();
    }

    if (!isClearedNonFoil) {
      ctx.save();
      ctx.translate(aoDx, aoDy);
      ctx.rotate(tf.rotRad);
      ctx.globalAlpha = tf.alpha * lerp(0.56, 0.64, this.zoomT);
      ctx.drawImage(ds.shadowTightCanvas, -half * 1.006, -half * 1.006, tf.drawSize * 1.012, tf.drawSize * 1.012);
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(tf.rotRad);
    if (!isClearedNonFoil) {
      ctx.drawImage(ds.dishCanvas, -half, -half, tf.drawSize, tf.drawSize);
    }

    // Persistent curated seasoning toppings (clipped strictly to remaining edible food!)
    if (!ds.cleared && ds.sauceCanvas) {
      ctx.drawImage(ds.sauceCanvas, -half, -half, tf.drawSize, tf.drawSize);
    }

    // Active seamless growing ribbons (wasabi / sesame) clipped live to food silhouette
    if (!ds.cleared && this.saucePours.length > 0) {
      for (let i = 0; i < this.saucePours.length; i++) {
        const pour = this.saucePours[i];
        if (pour.dishIndex === dishIndex && pour.liveCanvas) {
          ctx.drawImage(pour.liveCanvas, -half, -half, tf.drawSize, tf.drawSize);
        }
      }
    }

    // Live crackling Pop-Rocks sparkles dancing right on top of remaining food!
    if (!ds.cleared && ds.activePopRocks && ds.activePopRocks.length > 0) {
      const workScale = tf.drawSize / WORK_SIZE;
      ctx.save();
      ctx.translate(-half, -half);
      ctx.scale(workScale, workScale);
      for (let p = 0; p < ds.activePopRocks.length; p++) {
        const pr = ds.activePopRocks[p];
        const pulse = Math.sin(this.time * pr.freq + pr.phase);
        if (pulse < 0.25) continue;
        const fade = clamp(pr.life / 0.45, 0, 1);
        const hop = (pulse - 0.25) * 4.5 * SCALE;
        const r = pr.size * (0.9 + pulse * 0.85);
        ctx.save();
        ctx.globalAlpha = fade * (0.55 + pulse * 0.45);
        this._drawFourPointStar(ctx, pr.x, pr.y - hop, r * 1.45, "#ffffff");
        this._drawFourPointStar(ctx, pr.x, pr.y - hop, r * 0.9, pr.color);
        ctx.restore();
      }
      ctx.restore();
    }

    if (ds.cracksCanvas && !ds.cleared) {
      ctx.drawImage(ds.cracksCanvas, -half, -half, tf.drawSize, tf.drawSize);
    }

    ctx.drawImage(ds.crumbCanvas, -half, -half, tf.drawSize, tf.drawSize);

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
        for (let k = 1; k < leftPts.length; k++) ctx.lineTo(leftPts[k][0] + ox, leftPts[k][1] + oy);
        const tipX = dr.x + dr.nx * dr.len + ox;
        const tipY = dr.y + dr.ny * dr.len + oy;
        ctx.quadraticCurveTo(tipX + dr.nx * dr.width * 0.45, tipY + dr.ny * dr.width * 0.45, rightPts[steps][0] + ox, rightPts[steps][1] + oy);
        for (let k = steps - 1; k >= 0; k--) ctx.lineTo(rightPts[k][0] + ox, rightPts[k][1] + oy);
        ctx.closePath();
      };

      traceDrip(2.4, 3.2);
      ctx.fillStyle = "rgba(22, 10, 4, 0.34)";
      ctx.fill();

      traceDrip(0, 0);
      ctx.fillStyle = cfg.dripBody || "rgba(255, 180, 38, 0.92)";
      ctx.fill();

      ctx.beginPath();
      for (let k = 1; k < specPts.length; k++) {
        if (k === 1) ctx.moveTo(specPts[k][0], specPts[k][1]);
        else ctx.lineTo(specPts[k][0], specPts[k][1]);
      }
      ctx.strokeStyle = cfg.dripSpec || "rgba(255, 250, 224, 0.92)";
      ctx.lineWidth = Math.max(0.85, dr.width * 0.2);
      ctx.lineCap = "round";
      ctx.stroke();

      const tipX = dr.x + dr.nx * (dr.len * 0.90) - dr.width * 0.16;
      const tipY = dr.y + dr.ny * (dr.len * 0.90) - dr.width * 0.16;
      ctx.fillStyle = cfg.dripSpec || "rgba(255, 252, 232, 0.95)";
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(0.9, dr.width * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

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

  _renderActiveDragStrands(ctx) {
    const d = this._drag;
    const dish = this.dishes[d.dishIndex];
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
      const tx = 2 * omt * (cx - x1) + 2 * t * (x2 - cx);
      const ty = 2 * omt * (cy - y1) + 2 * t * (y2 - cy);
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;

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

    traceRibbon(shOx, shOy);
    ctx.fillStyle = "rgba(20, 9, 4, 0.24)";
    ctx.fill();

    traceRibbon(0, 0);
    ctx.fillStyle = bodyCol || "rgba(255, 200, 56, 0.88)";
    ctx.fill();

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

  _renderSteam(ctx) {
    ctx.save();
    ctx.lineCap = "round";

    const heatBoost = 1 + (this.heat / 100) * 0.22;

    if (this.zoomT > 0.35 && this.activeDishIndex >= 0) {
      const ds = this.dishStates[this.activeDishIndex];
      const dish = this.dishes[this.activeDishIndex];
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
      const tableVis = clamp(1 - this.zoomT * 1.7, 0, 1);
      for (let di = 0; di < this.dishes.length; di++) {
        const dish = this.dishes[di];
        const ds = this.dishStates[di];
        const canSteam = ds ? !ds.cleared : Boolean(this.images[`dish_${dish.id}`]);
        if (dish.isCold || !canSteam) continue;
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

    ctx.strokeStyle = `rgba(255, 248, 236, ${(alpha * 0.58).toFixed(3)})`;
    ctx.lineWidth = sw.width * sizeScale * (0.85 + 0.55 * sw.t);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 250, 240, ${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = sw.width * sizeScale * 0.34;
    ctx.stroke();
  }

  _renderTableDishPills(ctx, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < this.dishes.length; i++) {
      const dish = this.dishes[i];
      const ds = this.dishStates[i];
      const tl = dish.tableLayout;
      const cleared = Boolean(ds?.cleared);
      const started = Boolean(ds && ds.bites > 0 && !cleared);
      const isSpecial = Boolean(dish.isOrderedSpecial && !cleared);
      const label = cleared ? "已光盘" : isSpecial ? `★ ${dish.shortName}` : dish.shortName;

      ctx.font = `600 12px ${this.fontFamily}`;
      const tw = ctx.measureText(label).width;
      const pillW = tw + (cleared ? 24 : 28);
      const pillH = 24;
      const x0 = tl.cx - pillW * 0.5;
      const y0 = tl.pillY - pillH * 0.5;
      const r = 12;

      ctx.save();
      ctx.fillStyle = "rgba(8, 3, 1, 0.38)";
      this._roundRect(ctx, x0, y0 + 2.5, pillW, pillH, r);
      ctx.fill();

      ctx.fillStyle = cleared ? "rgba(22, 26, 20, 0.62)" : "rgba(18, 10, 5, 0.68)";
      this._roundRect(ctx, x0, y0, pillW, pillH, r);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 246, 232, 0.08)";
      this._roundRect(ctx, x0 + 2, y0 + 1, pillW - 4, pillH * 0.44, r * 0.5);
      ctx.fill();

      ctx.strokeStyle = cleared
        ? "rgba(186, 218, 178, 0.30)"
        : isSpecial
        ? "rgba(255, 224, 128, 0.62)"
        : "rgba(255, 234, 202, 0.30)";
      ctx.lineWidth = isSpecial ? 1.15 : 0.85;
      this._roundRect(ctx, x0 + 0.4, y0 + 0.4, pillW - 0.8, pillH - 0.8, r);
      ctx.stroke();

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
        ctx.drawImage(p.chip.atlas, p.chip.sx, p.chip.sy, p.chip.size, p.chip.size, -s * 0.5, -s * 0.5, s, s);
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
        ctx.strokeStyle = "rgba(205, 248, 255, 0.88)";
        ctx.fillStyle = "rgba(155, 236, 255, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.beginPath();
        ctx.arc(-p.size * 0.3, -p.size * 0.3, p.size * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "iceCrystal" || p.kind === "goldSpark" || p.kind === "zingSpark" || p.kind === "popSpark") {
        ctx.rotate(p.rot);
        const s = p.size;
        ctx.fillStyle =
          p.kind === "iceCrystal"
            ? "rgba(186, 246, 255, 0.92)"
            : p.kind === "zingSpark"
            ? "rgba(196, 255, 134, 0.92)"
            : p.kind === "popSpark"
            ? p.color || "#ff85c8"
            : "rgba(255, 224, 128, 0.95)";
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

  _renderAtmosphericOverlays(ctx, cw = LOGICAL_W, ch = LOGICAL_H) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ov = this._ensureOverlayCache();

    // 1. Warm spicy/greasy vignette when heat > 55% (pre-baked offscreen overlay!)
    if (this.heat > 55 && this.feverTimeLeft <= 0) {
      const intensity = clamp((this.heat - 55) / 45, 0, 1);
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 7);
      ctx.save();
      ctx.globalAlpha = clamp(intensity * pulse * 0.9, 0, 0.92);
      ctx.drawImage(ov.spicyVig, 0, 0, cw, ch);
      ctx.restore();
    }

    // 2. Cute spicy fire puff flash
    if (this.spicyFlash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.spicyFlash * 1.1, 0, 0.75);
      ctx.drawImage(ov.spicyFlash, 0, 0, cw, ch);
      ctx.restore();
    }

    // 3. Icy sparkling FEVER wave wash + pulsing icy cyan frame!
    if (this.feverTimeLeft > 0 || this.feverFlash > 0) {
      const a = Math.max(this.feverFlash * 0.85, this.feverTimeLeft > 0 ? 0.65 : 0);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 0.9);
      ctx.drawImage(ov.feverVig, 0, 0, cw, ch);
      ctx.restore();

      if (this.feverTimeLeft > 0) {
        ctx.save();
        ctx.strokeStyle = `rgba(170, 248, 255, ${(0.52 + 0.32 * Math.sin(this.time * 11)).toFixed(3)})`;
        ctx.lineWidth = Math.max(6, Math.round(Math.min(cw, ch) * 0.016));
        ctx.strokeRect(4, 4, cw - 8, ch - 8);
        ctx.restore();
      }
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
