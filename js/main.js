// Main UI & Input Controller for 《干饭小饕餮：深夜食堂微距吃播》 (pure + jq merged -> dev)
// Unites:
//   - pure's Table Overview free dish selection -> Macro Close-Up zoom & minimalist zero-clutter UI
//   - jq's 5 distinct gesture modes (precision bite, skewer strip + flying sticks, hold-to-stretch
//     gold cheese snap, hold-to-slurp vermicelli loop, rapid crystal tanghulu sprint + slow-mo finale)
//   - jq's curved golden arc precision big-bite timing, dish-linked ASMR audio, iced cola foreground pour & FEVER

import {
  DISHES,
  GAME_CONFIG,
  RESULT_TITLES,
  NEXT_EPISODES,
} from "../data/gameData.js";
import { audio } from "./audio.js";
import { FeastEngine } from "./engine.js";

const STORAGE_KEY = "midnight_feast_dev_v4_save";

const $ = (sel) => document.querySelector(sel);

const canvas = $("#game-canvas");
const stageShell = $("#stage-shell");

// Shared top status capsule
const scoreEl = $("#score-val");
const plateCountEl = $("#plate-count");
const timerEl = $("#timer-val");
const heatLabelEl = $("#heat-label");
const heatFillEl = $("#heat-fill");

// Close-Up chrome & FEVER badge
const backBtnEl = $("#btn-back-table");
const closeupHeaderEl = $("#closeup-header");
const closeupTitleEl = $("#closeup-title");
const closeupTagEl = $("#closeup-tag");
const feverBannerEl = $("#fever-banner");
const feverTimerEl = $("#fever-timer");

// Borderless editorial captions
const captionTableEl = $("#caption-table");
const captionGuideEl = $("#caption-guide");
const guideMainEl = $("#guide-main");
const guideSubEl = $("#guide-sub");
const captionClearEl = $("#caption-clear");
const clearMainEl = $("#clear-main");
const clearSubEl = $("#clear-sub");
const clearHintEl = $("#clear-hint");

// Bottom-right iced cola button
const colaBtnEl = $("#cola-btn");
const colaRingEl = $("#cola-ring");
const colaTagEl = $("#cola-tag");

// Compact 3-button toolbar
const soundBtnEl = $("#btn-sound");
const safeZoneBtnEl = $("#btn-safezone");
const resetBtnEl = $("#btn-reset");

// Native dialogs
const timeoutDialog = $("#timeout-dialog");
const resultDialog = $("#result-dialog");

const engine = new FeastEngine(canvas);

const MODE_GUIDE_MAIN = {
  bite: "金点重合 · 超大口开炫",
  skewer: "金点重合 · 大口撸串飞签",
  stretch: "长按拉丝 · 金区松手暴击",
  slurp: "长按屏幕 · 疯狂吸溜粉丝",
  crystal: "高频狂点 · 玻璃脆冲刺！",
};

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage issues
  }
  return { roundsPlayed: 0, bestScore: 0, votedId: null };
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}

let save = loadSave();
let state = createInitialState();
let rafId = null;
let lastFrameTime = 0;
let isPausedByVisibility = false;
let pendingModalTimer = null;

function createInitialState() {
  return {
    phase: "ready", // "ready" | "playing" | "timeout_prompt" | "ended"
    elapsed: 0,
    timeLeft: GAME_CONFIG.durationSeconds ?? 60,
    overtimeUsed: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    heat: 0,
    feverLeft: 0,
    feverCount: 0,
    spicyLockLeft: 0,
    colaCharges: GAME_CONFIG.colaCharges ?? 3,
    clearedOverlay: null, // { dishIndex, bites, quote, allCleared, shownAt }
    // Hold-to-stretch (Cold Noodle) & Hold-to-slurp (Squid) state
    holdingDish: false,
    holdPointerId: null,
    stretchProg: 0,
    lastStretchTick: 0,
    stretchGoldBoost: false,
    slurpGoldBoost: false,
    slurpAccumSec: 0,
    // Iced cola hold state
    holdingCola: false,
    colaPointerId: null,
    colaHoldSec: 0,
    colaGulpStep: 0,
    lastClearedAll: false,
    lastTimeBonus: 0,
  };
}

function clearPendingModalTimer() {
  if (pendingModalTimer !== null) {
    clearTimeout(pendingModalTimer);
    pendingModalTimer = null;
  }
}

function setToggleVisibility(el, visible) {
  el.classList.toggle("is-visible", visible);
  el.setAttribute("aria-hidden", String(!visible));
}

// === UI Synchronization ===
function syncUi() {
  const cameraMode = engine.cameraMode;
  const inCloseup = cameraMode === "closeup";
  const dishIndex = engine.activeDishIndex;
  const dishState = inCloseup && dishIndex >= 0 ? engine.getDishState(dishIndex) : null;

  stageShell.dataset.view = cameraMode;

  // 1. Shared top status capsule
  scoreEl.textContent = Math.floor(state.score).toLocaleString("zh-CN");
  plateCountEl.textContent = `${engine.clearedCount}/${DISHES.length}`;
  timerEl.textContent = `${Math.ceil(state.timeLeft)}s`;
  timerEl.classList.toggle("urgent", state.timeLeft <= 10 && state.phase === "playing" && !state.clearedOverlay);

  const isFever = state.feverLeft > 0;
  const heatRatio = Math.max(0, Math.min(1, state.heat / 100));
  heatFillEl.style.setProperty("--heat", String(isFever ? 1 : heatRatio));
  heatFillEl.classList.toggle("hot", !isFever && state.heat >= (GAME_CONFIG.superFeverThreshold ?? 72));
  heatFillEl.classList.toggle("cool", isFever);
  heatLabelEl.textContent = isFever ? "冰爽" : "油辣";
  heatLabelEl.classList.toggle("is-cool", isFever);

  // 2. Close-Up Back Pill (`← 换一道菜`)
  const showBack = inCloseup && state.phase !== "ended";
  setToggleVisibility(backBtnEl, showBack);
  backBtnEl.tabIndex = showBack ? 0 : -1;

  // 3. Close-Up Minimalist Opening Dish Header (fades cleanly on first bite!)
  const isUntouchedCloseup = Boolean(
    inCloseup &&
      dishState &&
      !dishState.started &&
      !dishState.cleared &&
      !state.holdingDish &&
      !state.clearedOverlay &&
      state.phase !== "ended"
  );
  if (dishState) {
    closeupTitleEl.textContent = dishState.shortName || dishState.name;
    closeupTagEl.textContent = dishState.shortTag || "微距开吃";
  }
  setToggleVisibility(closeupHeaderEl, isUntouchedCloseup);

  // 4. Slim Icy FEVER Top Badge
  setToggleVisibility(feverBannerEl, isFever);
  if (isFever) {
    feverTimerEl.textContent = `${state.feverLeft.toFixed(1)}s`;
  }

  // 5. Borderless Editorial Captions
  const hasAnyBite = engine.totalBites > 0 || engine.clearedCount > 0;
  const showTableCue = !inCloseup && !isFever && state.phase !== "ended" && !hasAnyBite;
  const showTableDimCue =
    !inCloseup && !isFever && state.phase !== "ended" && hasAnyBite && engine.clearedCount === 0;
  captionTableEl.classList.toggle("is-visible", showTableCue);
  captionTableEl.classList.toggle("is-dimmed", showTableDimCue);
  captionTableEl.setAttribute("aria-hidden", String(!showTableCue && !showTableDimCue));
  captionTableEl.textContent = "轻点任意菜品 · 推近开吃";

  if (dishState) {
    guideMainEl.textContent = MODE_GUIDE_MAIN[dishState.mode] || "点哪里，啃哪里";
    guideSubEl.textContent = dishState.closeupHint || "酥皮掉渣 · 满口留香";
  }
  setToggleVisibility(captionGuideEl, isUntouchedCloseup);

  const showClearedFinale = Boolean(inCloseup && state.clearedOverlay);
  if (state.clearedOverlay) {
    clearMainEl.textContent = `咬了 ${state.clearedOverlay.bites} 口，光盘了`;
    clearSubEl.textContent = state.clearedOverlay.quote || "酥香满口 · 粒米不剩";
    clearHintEl.textContent = state.clearedOverlay.allCleared ? "全桌五道光盘达成 ✨" : "点一下，换下一道";
  }
  setToggleVisibility(captionClearEl, showClearedFinale);

  // 6. Refined Bottom-Right Iced Cola Button
  const minHeatUrge = GAME_CONFIG.feverTriggerMinHeat ?? 45;
  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;
  const hasCola = state.colaCharges > 0;
  const urgeCola = hasCola && !isFever && state.heat >= minHeatUrge && state.phase !== "ended";
  const superUrge = hasCola && !isFever && state.heat >= superThreshold && state.phase !== "ended";

  colaBtnEl.classList.toggle("urge", urgeCola);
  colaBtnEl.classList.toggle("super-urge", superUrge);
  colaBtnEl.disabled = !hasCola || state.phase === "ended";
  colaTagEl.textContent = !hasCola
    ? "已喝光"
    : superUrge
    ? "长按暴走!"
    : `长按解腻×${state.colaCharges}`;
}

// === Session Lifecycle ===
function startSession() {
  clearPendingModalTimer();
  audio.stopSlurp();
  state = createInitialState();
  engine.resetVisuals();
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");
  canvas.style.cursor = "default";

  if (timeoutDialog.open) timeoutDialog.close();
  if (resultDialog.open) resultDialog.close();

  syncUi();
}

function ensureStartedOnFirstInput() {
  audio.unlock();
  if (state.phase === "ready") {
    state.phase = "playing";
  }
}

// === Heat, Precision Timing & 5-Mode Biting ===
function addHeat(delta) {
  if (state.feverLeft > 0) return;
  state.heat = Math.max(0, Math.min(100, state.heat + delta));
  engine.heat = state.heat;

  if (state.heat >= 100 && state.spicyLockLeft <= 0) {
    state.spicyLockLeft = 0.75;
    state.heat = 82;
    engine.heat = state.heat;
    audio.playSpicyPuff();
    engine.triggerSpicyPuff();
  }
}

function executeDishBite(clientX, clientY, { bonusMult = 1, customWord = null, autoTarget = false, skipAudio = false } = {}) {
  if (state.phase !== "playing" && state.phase !== "ready") return null;
  if (state.spicyLockLeft > 0) return null;
  if (engine.cameraMode !== "closeup" || engine.activeDishIndex < 0) return null;

  ensureStartedOnFirstInput();
  const dishIndex = engine.activeDishIndex;
  const dish = DISHES[dishIndex];
  const ds = engine.getDishState(dishIndex);
  if (!dish || !ds || ds.cleared) return null;

  const isFever = state.feverLeft > 0;
  const inGrace = state.elapsed < (GAME_CONFIG.gracePeriodSeconds ?? 8);
  const isPerfect = dish.mode === "stretch" || dish.mode === "slurp" ? false : engine.isInGoldSweetSpot();

  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);

  const heatBonus = 1 + (state.heat / 100) * 0.9;
  const perfectMult = isPerfect ? GAME_CONFIG.goldBigBiteScoreMult : 1;
  const feverMult = isFever ? 1.8 : 1;
  const totalGain = Math.round(dish.baseScore * heatBonus * perfectMult * feverMult * bonusMult);

  const scaleMult = isFever ? 1.48 : isPerfect ? 1.46 : bonusMult >= 1.8 ? 1.46 : bonusMult > 1.1 ? 1.16 : 0.94;

  const sfxWord =
    customWord ||
    (isFever
      ? "冰爽超大口!!"
      : isPerfect
      ? dish.mode === "crystal"
        ? "一口两颗!!"
        : "超大口!!"
      : dish.sfxWords[ds.bites % dish.sfxWords.length]);

  const biteRes = autoTarget
    ? engine.biteAutoTarget(dishIndex, { isFever, scaleMult, isPerfect, sfxWord, scoreGain: totalGain })
    : engine.biteAt(clientX, clientY, { isFever, scaleMult, isPerfect, sfxWord, scoreGain: totalGain });

  if (!biteRes || !biteRes.hit) return null;

  state.score += totalGain + (biteRes.justCleared ? 320 : 0);

  // Play exact jq dish-linked ASMR audio!
  if (!skipAudio) {
    if (dish.soundType === "crystal") {
      audio.playCrystalCrack(biteRes.bitesOnDish - 1, biteRes.justCleared);
    } else if (dish.soundType === "skewer") {
      audio.playSkewerStrip(state.combo, isPerfect, isFever);
      if (biteRes.skewerExposed) setTimeout(() => audio.playSkewerClink(), 130);
    } else if (dish.soundType === "slurp") {
      // Continuous slurp audio already running while holding; play light wet crunch on tap fallback
      if (!state.holdingDish) audio.playCrunch(state.combo, isPerfect, isFever);
    } else {
      audio.playCrunch(state.combo, isPerfect, isFever);
    }
  } else if (biteRes.skewerExposed) {
    setTimeout(() => audio.playSkewerClink(), 130);
  }

  if (isPerfect) {
    engine.triggerCoincidenceFlash();
    engine.repositionTargetAngle(dishIndex);
  }

  // Update heat (grace period keeps heat gentle; cold tanghulu cools grease!)
  if (dish.heatPerBite < 0) {
    state.heat = Math.max(0, state.heat + dish.heatPerBite);
    engine.heat = state.heat;
  } else if (!isFever) {
    addHeat(dish.heatPerBite * (inGrace ? 0.35 : 1));
  }

  if (biteRes.allCleared) {
    handleAllCleared(biteRes);
  } else if (biteRes.justCleared) {
    handleSingleDishCleared(biteRes);
  }

  syncUi();
  return biteRes;
}

function handleSingleDishCleared(biteRes) {
  audio.stopSlurp();
  state.holdingDish = false;
  state.holdPointerId = null;
  engine.isHoldingStretch = false;
  engine.stretchProgress = 0;
  engine.isHoldingSlurp = false;

  const dishState = engine.getDishState(biteRes.dishIndex);
  audio.playCleanPlate(false);
  state.clearedOverlay = {
    dishIndex: biteRes.dishIndex,
    bites: biteRes.bitesOnDish ?? dishState?.bites ?? 1,
    quote: dishState?.finishQuote || DISHES[biteRes.dishIndex]?.finishQuote || "酥香满口 · 光盘达成",
    allCleared: false,
    shownAt: performance.now(),
  };
}

function handleAllCleared(biteRes) {
  audio.stopSlurp();
  const dishState = engine.getDishState(biteRes.dishIndex);
  state.phase = "ended";
  state.feverLeft = 0;
  state.holdingDish = false;
  state.holdPointerId = null;
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;

  engine.feverTimeLeft = 0;
  engine.isHoldingStretch = false;
  engine.stretchProgress = 0;
  engine.isHoldingSlurp = false;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");

  const timeBonus = Math.round(state.timeLeft * 60);
  state.score += timeBonus;
  state.lastClearedAll = true;
  state.lastTimeBonus = timeBonus;

  state.clearedOverlay = {
    dishIndex: biteRes.dishIndex,
    bites: biteRes.bitesOnDish ?? dishState?.bites ?? 1,
    quote: dishState?.finishQuote || DISHES[biteRes.dishIndex]?.finishQuote || "满桌硬菜 · 全部光盘",
    allCleared: true,
    shownAt: performance.now(),
  };

  audio.playCleanPlate(true);
  engine.triggerVictoryReveal();

  clearPendingModalTimer();
  pendingModalTimer = setTimeout(() => {
    pendingModalTimer = null;
    if (state.phase === "ended" && !resultDialog.open) {
      openResultModal(true, timeBonus);
    }
  }, 1150);
}

function returnFromCloseup() {
  if (engine.cameraMode !== "closeup") return;
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;

  audio.stopSlurp();
  state.clearedOverlay = null;
  state.holdingDish = false;
  state.holdPointerId = null;
  state.stretchProg = 0;
  engine.isHoldingStretch = false;
  engine.stretchProgress = 0;
  engine.isHoldingSlurp = false;

  audio.playCameraZoom(false);
  engine.returnToTable();
  syncUi();
}

// === Iced Cola Hold-to-FEVER ===
function triggerIcedColaFever() {
  if (state.colaCharges <= 0) return;
  state.colaCharges -= 1;
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  colaBtnEl.classList.remove("is-holding");
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");

  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;
  const isSuper = state.heat >= superThreshold;
  state.heat = 0;
  state.spicyLockLeft = 0;
  engine.heat = 0;

  state.feverLeft = (GAME_CONFIG.feverDurationSeconds ?? 6) + (isSuper ? 1.5 : 0);
  state.feverCount += 1;
  state.score += isSuper ? 900 : 450;
  engine.feverTimeLeft = state.feverLeft;

  audio.playFeverBurst();
  engine.triggerFeverVisual();
  syncUi();
}

// === Canvas Pointer Handling (Table Select + 5-Mode Close-Up Gestures) ===
canvas.addEventListener("pointerdown", (e) => {
  if (state.phase === "timeout_prompt") return;
  e.preventDefault();

  if (state.phase === "ended") {
    if (state.clearedOverlay?.allCleared && !resultDialog.open && performance.now() - state.clearedOverlay.shownAt >= 450) {
      clearPendingModalTimer();
      openResultModal(state.lastClearedAll, state.lastTimeBonus);
    }
    return;
  }

  ensureStartedOnFirstInput();

  // Single-dish clean-plate finale -> tap anywhere to glide back to Table Overview!
  if (state.clearedOverlay) {
    if (performance.now() - state.clearedOverlay.shownAt >= 260) {
      returnFromCloseup();
    }
    return;
  }

  // Table Overview: tap any uneaten dish to push-in to Macro Close-Up!
  if (engine.cameraMode === "table") {
    const hit = engine.hitTestTableDish(e.clientX, e.clientY);
    if (hit && !hit.cleared) {
      const entered = engine.enterCloseup(hit.index, { allowCleared: false });
      if (entered) {
        audio.playCameraZoom(true);
        syncUi();
      }
    }
    return;
  }

  // Close-Up View: dispatch by dish's dedicated jq gesture mode!
  if (engine.cameraMode === "closeup") {
    if (state.spicyLockLeft > 0) return;
    const dish = DISHES[engine.activeDishIndex];
    if (!dish) return;

    // Mode: Cold Noodle Hold-to-Stretch Golden Cheese!
    if (dish.mode === "stretch") {
      state.holdingDish = true;
      state.holdPointerId = e.pointerId;
      state.stretchProg = 0;
      state.lastStretchTick = 0;
      state.stretchGoldBoost = engine.isInGoldSweetSpot();
      engine.isHoldingStretch = true;
      engine.stretchProgress = 0;
      if (state.stretchGoldBoost) {
        engine.triggerCoincidenceFlash();
        engine.repositionTargetAngle(engine.activeDishIndex);
        engine.addSfxPopup("✨ 卡点加速!", 222, 336, "#ffe066", 24);
      }
      syncUi();
      return;
    }

    // Mode: Garlic Squid Continuous Hold-to-Slurp!
    if (dish.mode === "slurp") {
      state.holdingDish = true;
      state.holdPointerId = e.pointerId;
      state.slurpGoldBoost = engine.isInGoldSweetSpot();
      state.slurpAccumSec = 0;
      engine.isHoldingSlurp = true;
      if (state.slurpGoldBoost) {
        engine.triggerCoincidenceFlash();
        engine.repositionTargetAngle(engine.activeDishIndex);
        engine.addSfxPopup("✨ 卡点加速!", 220, 336, "#ffe066", 24);
      }
      audio.startSlurp();
      // Immediate first slurp bite so quick taps also feel super responsive!
      executeDishBite(e.clientX, e.clientY, { bonusMult: state.slurpGoldBoost ? 1.25 : 1.0, skipAudio: true });
      syncUi();
      return;
    }

    // Modes: Chicken (precision tap), Skewers (precision strip), Tanghulu (rapid crystal tap) -> 0ms instant bite!
    executeDishBite(e.clientX, e.clientY);
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" && engine.cameraMode === "table" && state.phase !== "ended") {
    const hit = engine.hitTestTableDish(e.clientX, e.clientY);
    canvas.style.cursor = hit && !hit.cleared ? "pointer" : "default";
  } else if (e.pointerType === "mouse" && engine.cameraMode === "closeup") {
    canvas.style.cursor = "pointer";
  }
});

function releaseDishHold(e) {
  if (!state.holdingDish) return;
  if (e && state.holdPointerId !== null && e.pointerId !== state.holdPointerId) return;

  state.holdingDish = false;
  state.holdPointerId = null;

  const dish = DISHES[engine.activeDishIndex];
  if (dish?.mode === "stretch") {
    const p = state.stretchProg;
    engine.isHoldingStretch = false;
    engine.stretchProgress = 0;
    state.stretchProg = 0;

    if (engine.cameraMode === "closeup" && !state.clearedOverlay && state.phase === "playing") {
      const isGold = p >= 0.58 && p <= 0.92;
      audio.playCheeseSnap(isGold);
      executeDishBite(0, 0, {
        autoTarget: true,
        skipAudio: true,
        bonusMult: isGold ? 2.0 : p > 0.25 ? 1.25 : 1.0,
        customWord: isGold ? "拉丝暴击!! ×2" : p > 0.25 ? "浓郁拉丝!" : "咬一口!",
      });
    }
  } else if (dish?.mode === "slurp") {
    engine.isHoldingSlurp = false;
    audio.stopSlurp();
  }
  syncUi();
}

window.addEventListener("pointerup", releaseDishHold);
window.addEventListener("pointercancel", releaseDishHold);

// === Close-Up Back Pill & Escape Shortcut ===
backBtnEl.addEventListener("click", (e) => {
  e.stopPropagation();
  returnFromCloseup();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !timeoutDialog.open && !resultDialog.open && engine.cameraMode === "closeup") {
    e.preventDefault();
    returnFromCloseup();
  }
});

// === Iced Cola Hold-to-Gulp Button ===
colaBtnEl.addEventListener("pointerdown", (e) => {
  if (state.phase === "ended" || state.phase === "timeout_prompt" || state.colaCharges <= 0) return;
  e.preventDefault();
  e.stopPropagation();
  ensureStartedOnFirstInput();

  state.holdingCola = true;
  state.colaPointerId = e.pointerId;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  colaBtnEl.classList.add("is-holding");
  engine.isHoldingCola = true;
  engine.colaDrinkProgress = 0;

  try {
    colaBtnEl.setPointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
  audio.playColaGulp(0);
});

function releaseColaHold(e) {
  if (!state.holdingCola) return;
  if (e && state.colaPointerId !== null && e.pointerId !== state.colaPointerId) return;

  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  colaBtnEl.classList.remove("is-holding");
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
}

window.addEventListener("pointerup", releaseColaHold);
window.addEventListener("pointercancel", releaseColaHold);

// === Native Modal Dialog 1: Zero-Waste Timeout Pack / Overtime ===
function openTimeoutModal() {
  audio.stopSlurp();
  state.phase = "timeout_prompt";
  state.holdingDish = false;
  state.holdPointerId = null;
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  engine.isHoldingStretch = false;
  engine.isHoldingSlurp = false;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");

  const remaining = Math.max(1, DISHES.length - engine.clearedCount);
  const overtimeSec = GAME_CONFIG.overtimeSeconds ?? 15;
  $("#timeout-summary").textContent = `还差最后 ${remaining} 道菜就能全桌光盘啦！`;
  const overtimeBtn = $("#btn-overtime");
  overtimeBtn.textContent = `❄️ 冰饮加时 +${overtimeSec}秒冲刺光盘！`;
  overtimeBtn.hidden = state.overtimeUsed;

  if (!timeoutDialog.open) {
    timeoutDialog.showModal();
  }
}

timeoutDialog.addEventListener("close", () => {
  const action = timeoutDialog.returnValue;
  timeoutDialog.returnValue = "";

  if (action === "overtime" && !state.overtimeUsed) {
    state.overtimeUsed = true;
    state.timeLeft = GAME_CONFIG.overtimeSeconds ?? 15;
    state.phase = "playing";
    state.colaCharges = Math.max(1, state.colaCharges);
    triggerIcedColaFever();
    syncUi();
  } else {
    state.phase = "ended";
    state.lastClearedAll = false;
    state.lastTimeBonus = 0;
    engine.triggerPackUpReveal();
    audio.playCleanPlate(false);
    syncUi();

    clearPendingModalTimer();
    pendingModalTimer = setTimeout(() => {
      pendingModalTimer = null;
      if (state.phase === "ended" && !resultDialog.open) {
        openResultModal(false, 0);
      }
    }, 950);
  }
});

// === Native Modal Dialog 2: Settlement Card & Next-Episode Voting ===
function renderTeaserGrid() {
  const teaserGrid = $("#teaser-grid");
  teaserGrid.innerHTML = "";
  NEXT_EPISODES.forEach((ep) => {
    const voted = save.votedId === ep.id;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `teaser-card ${voted ? "voted" : ""}`;
    card.innerHTML = `
      <span class="teaser-lock">${voted ? "✅ 已点菜" : "🔒 下期预告"}</span>
      <span class="teaser-icon" aria-hidden="true">${ep.icon}</span>
      <span class="teaser-name">${ep.name}</span>
      <span class="teaser-votes">${(ep.votes + (voted ? 1 : 0)).toLocaleString("zh-CN")} 人想炫</span>
    `;
    card.addEventListener("click", () => {
      save.votedId = ep.id;
      writeSave(save);
      audio.playSoftClick();
      renderTeaserGrid();
    });
    teaserGrid.appendChild(card);
  });
}

function openResultModal(clearedAll, timeBonus) {
  save.roundsPlayed += 1;
  save.bestScore = Math.max(save.bestScore, Math.floor(state.score));
  writeSave(save);

  let titleObj = RESULT_TITLES[0];
  for (const item of RESULT_TITLES) {
    if (state.score >= item.minScore) titleObj = item;
  }

  const beatPct = Math.min(99, Math.max(58, Math.round(56 + (state.score / 13500) * 43)));

  $("#res-heading").textContent = clearedAll ? "✨ 全桌光盘大胜利！" : "📦 温馨打包 · 粒米不浪费";
  $("#res-beat").textContent = `超过 ${beatPct}% 深夜干饭党`;
  $("#res-title-badge").textContent = titleObj.title;
  $("#res-title-desc").textContent = titleObj.desc;
  $("#res-after-visual").textContent = clearedAll ? "✨ 反光净桌" : "📦 温馨盒装";
  $("#res-score").textContent = Math.floor(state.score).toLocaleString("zh-CN");
  $("#res-plates").textContent = `${engine.clearedCount}/${DISHES.length} 盘`;
  $("#res-bites").textContent = `${engine.totalBites} 口`;
  $("#res-time-bonus").textContent =
    timeBonus > 0
      ? `含极速光盘加分 +${timeBonus.toLocaleString("zh-CN")}`
      : `最佳战绩：${save.bestScore.toLocaleString("zh-CN")}`;

  const badgeRow = $("#res-badges");
  badgeRow.innerHTML = "";
  const earned = [];
  if (clearedAll) earned.push({ text: "🍽️ 五道硬菜全光盘", cool: false });
  if (clearedAll && state.timeLeft >= 12) earned.push({ text: "⚡ 极速清桌达人", cool: false });
  if (state.feverCount >= 2) earned.push({ text: "❄️ 冰爽解腻大师", cool: true });
  if (engine.skewerTowerCount > 0) earned.push({ text: `🍡 签子塔 ×${engine.skewerTowerCount}`, cool: false });

  earned.forEach((b) => {
    const span = document.createElement("span");
    span.className = `res-pill${b.cool ? " cool" : ""}`;
    span.textContent = b.text;
    badgeRow.appendChild(span);
  });

  renderTeaserGrid();

  if (!resultDialog.open) {
    resultDialog.showModal();
  }
}

resultDialog.addEventListener("close", () => {
  resultDialog.returnValue = "";
  startSession();
});

// === Compact 3-Key Preview Toolbar ===
soundBtnEl.addEventListener("click", () => {
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  soundBtnEl.textContent = nextMuted ? "🔇 静音" : "🔊 ASMR";
  soundBtnEl.setAttribute("aria-pressed", String(nextMuted));
  if (!nextMuted) {
    audio.unlock();
    audio.playSoftClick();
  }
});

safeZoneBtnEl.addEventListener("click", () => {
  engine.showSafeZones = !engine.showSafeZones;
  safeZoneBtnEl.classList.toggle("active", engine.showSafeZones);
  safeZoneBtnEl.setAttribute("aria-pressed", String(engine.showSafeZones));
});

resetBtnEl.addEventListener("click", () => {
  startSession();
});

// === Main 60fps Loop + Power-Saving Visibility Pause ===
function tick(now) {
  if (isPausedByVisibility) {
    rafId = null;
    return;
  }
  if (!lastFrameTime) lastFrameTime = now;
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (state.phase === "playing") {
    state.elapsed += dt;
    if (!state.clearedOverlay) {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
    }
    if (state.spicyLockLeft > 0) {
      state.spicyLockLeft = Math.max(0, state.spicyLockLeft - dt);
    }

    // FEVER timer or gentle natural heat decay
    if (state.feverLeft > 0) {
      state.feverLeft = Math.max(0, state.feverLeft - dt);
      engine.feverTimeLeft = state.feverLeft;
    } else {
      state.heat = Math.max(0, state.heat - dt * 1.4);
      engine.heat = state.heat;
    }

    // Active Hold: Cold Noodle Cheese Stretch
    const activeDish = engine.cameraMode === "closeup" && engine.activeDishIndex >= 0 ? DISHES[engine.activeDishIndex] : null;
    if (state.holdingDish && activeDish?.mode === "stretch" && !state.clearedOverlay) {
      const stretchSpeed = state.stretchGoldBoost ? 1.24 : 0.92;
      state.stretchProg = Math.min(1, state.stretchProg + dt * stretchSpeed);
      engine.stretchProgress = state.stretchProg;
      if (state.stretchProg - state.lastStretchTick >= 0.16) {
        state.lastStretchTick = state.stretchProg;
        audio.playStretchTick(state.stretchProg);
      }
      if (state.stretchProg >= 1) {
        releaseDishHold(null);
      }
    }

    // Active Hold: Garlic Squid Continuous Vermicelli Slurp!
    if (state.holdingDish && activeDish?.mode === "slurp" && !state.clearedOverlay) {
      const interval = (state.feverLeft > 0 ? 0.16 : 0.25) / (state.slurpGoldBoost ? 1.3 : 1.0);
      state.slurpAccumSec += dt;
      if (state.slurpAccumSec >= interval) {
        state.slurpAccumSec -= interval;
        executeDishBite(0, 0, {
          autoTarget: true,
          skipAudio: true,
          bonusMult: state.slurpGoldBoost ? 1.25 : 1.0,
        });
      }
    }

    // Active Hold: Iced Cola Gulp (~0.56s triggers FEVER!)
    if (state.holdingCola && state.colaCharges > 0) {
      state.colaHoldSec += dt;
      const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.56;
      const p = Math.min(1, state.colaHoldSec / holdTarget);
      engine.colaDrinkProgress = p;
      colaRingEl.style.setProperty("--p", String(p));

      const gulpIdx = Math.floor(p * 3);
      if (gulpIdx > state.colaGulpStep && gulpIdx < 3) {
        state.colaGulpStep = gulpIdx;
        audio.playColaGulp(gulpIdx);
      }

      if (p >= 1) {
        triggerIcedColaFever();
      }
    }

    // Timeout check
    if (state.timeLeft <= 0 && state.phase === "playing") {
      openTimeoutModal();
    }

    syncUi();
  }

  engine.update(dt);
  engine.render();
  rafId = requestAnimationFrame(tick);
}

function pauseLoop() {
  isPausedByVisibility = true;
  audio.stopSlurp();
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function resumeLoop() {
  if (!isPausedByVisibility) return;
  isPausedByVisibility = false;
  lastFrameTime = 0;
  rafId = requestAnimationFrame(tick);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseLoop();
  else resumeLoop();
});

stageShell.addEventListener("contentvisibilityautostatechange", (event) => {
  if (event.skipped) pauseLoop();
  else resumeLoop();
});

async function init() {
  await engine.loadAssets();
  startSession();
  rafId = requestAnimationFrame(tick);
}

init();
