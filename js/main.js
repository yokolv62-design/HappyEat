// Main UI & Input Controller for 《干饭小饕餮：深夜食堂微距吃播》
// Orchestrates dual-camera Table <-> Close-Up transitions, point-and-bite & drag-to-tear input,
// minimalist frosted HUD, viral-style borderless editorial captions, iced cola hold-to-FEVER,
// native <dialog> timeout & settlement modals, and visibility / content-visibility power-saving pause.

import {
  DISHES,
  GAME_CONFIG,
  RESULT_TITLES,
  NEXT_EPISODES,
} from "../data/gameData.js";
import { audio } from "./audio.js";
import { FeastEngine } from "./engine.js";

const STORAGE_KEY = "midnight_feast_v3_save";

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

// === Persistent Save ===
function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage quota / privacy mode issues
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

// === Live Session State ===
let state = createInitialState();
let rafId = null;
let lastFrameTime = 0;
let isPausedByVisibility = false;
let pendingModalTimer = null;

function createInitialState() {
  return {
    phase: "ready", // "ready" | "playing" | "timeout_prompt" | "ended"
    timeLeft: GAME_CONFIG.durationSeconds ?? 75,
    overtimeUsed: false,
    score: 0,
    heat: 0,
    feverLeft: 0,
    feverCount: 0,
    spicyLockLeft: 0,
    colaCharges: GAME_CONFIG.colaCharges ?? 3,
    // Single-dish clean-plate editorial overlay (tap anywhere to return to table)
    clearedOverlay: null, // { dishIndex, bites, quote, allCleared, shownAt }
    // Pointer interaction on canvas
    activePointerId: null,
    dragActive: false,
    dragSnapped: false,
    downX: 0,
    downY: 0,
    // Iced cola hold interaction
    holdingCola: false,
    colaPointerId: null,
    colaHoldSec: 0,
    colaGulpStep: 0,
    // Victory modal state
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
  heatFillEl.classList.toggle("hot", !isFever && state.heat >= (GAME_CONFIG.superFeverThreshold ?? 70));
  heatFillEl.classList.toggle("cool", isFever);
  heatLabelEl.textContent = isFever ? "冰爽" : "油辣";
  heatLabelEl.classList.toggle("is-cool", isFever);

  // 2. Close-Up Back Pill (`← 换一道菜`)
  const showBack = inCloseup && state.phase !== "ended";
  setToggleVisibility(backBtnEl, showBack);
  backBtnEl.tabIndex = showBack ? 0 : -1;

  // 3. Close-Up Minimalist Opening Dish Header (only before 1st bite on this dish)
  const isUntouchedCloseup = Boolean(
    inCloseup &&
      dishState &&
      !dishState.started &&
      !dishState.cleared &&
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

  // 5. Borderless Editorial Captions (Table cue / Close-Up pre-bite guide / Single-dish cleared finale)
  const hasAnyBite = engine.totalBites > 0 || engine.clearedCount > 0;
  const showTableCue = !inCloseup && !isFever && state.phase !== "ended" && !hasAnyBite;
  const showTableDimCue =
    !inCloseup && !isFever && state.phase !== "ended" && hasAnyBite && engine.clearedCount === 0;
  captionTableEl.classList.toggle("is-visible", showTableCue);
  captionTableEl.classList.toggle("is-dimmed", showTableDimCue);
  captionTableEl.setAttribute("aria-hidden", String(!showTableCue && !showTableDimCue));
  captionTableEl.textContent = "轻点任意菜品 · 推近开吃";

  // Close-Up pre-first-bite guide (fades immediately on 1st bite!)
  if (dishState) {
    guideMainEl.textContent = "点哪里，啃哪里";
    guideSubEl.textContent = dishState.closeupHint || "酥皮掉渣 · 满口留香";
  }
  setToggleVisibility(captionGuideEl, isUntouchedCloseup);

  // Single-dish clean-plate editorial finale
  const showClearedFinale = Boolean(inCloseup && state.clearedOverlay);
  if (state.clearedOverlay) {
    clearMainEl.textContent = `咬了 ${state.clearedOverlay.bites} 口，光盘了`;
    clearSubEl.textContent = state.clearedOverlay.quote || "酥香满口 · 粒米不剩";
    clearHintEl.textContent = state.clearedOverlay.allCleared ? "全桌五道光盘达成 ✨" : "点一下，换下一道";
  }
  setToggleVisibility(captionClearEl, showClearedFinale);

  // 6. Refined Bottom-Right Iced Cola Button
  const minHeatUrge = GAME_CONFIG.feverTriggerMinHeat ?? 40;
  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 70;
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
  state = createInitialState();
  engine.resetVisuals();
  engine.heat = 0;
  engine.feverTimeLeft = 0;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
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

// === Heat, Biting & Dish Clear Flow ===
function addHeat(delta) {
  if (state.feverLeft > 0) return;
  state.heat = Math.max(0, Math.min(100, state.heat + delta));
  engine.heat = state.heat;

  if (state.heat >= 100 && state.spicyLockLeft <= 0) {
    state.spicyLockLeft = 0.65;
    state.heat = 80;
    engine.heat = state.heat;
    audio.playSpicyPuff();
    engine.triggerSpicyPuff();
  }
}

function processBiteResult(biteResult, { fromDrag = false } = {}) {
  if (!biteResult || !biteResult.hit) return;

  const isFever = state.feverLeft > 0;
  const dish = DISHES[biteResult.dishIndex];

  // Close-mic ASMR biting foley
  audio.playBiteFoley(biteResult.soundProfile || dish?.soundProfile || "crispy_juicy", biteResult.stage || "crack", isFever);
  if (biteResult.skewerExposed) {
    setTimeout(() => audio.playSkewerClink(), 120);
  }

  // Score calculation
  const baseScore = dish?.baseScore ?? 240;
  const heatBonus = 1 + (state.heat / 100) * 0.75;
  const feverMult = isFever ? 1.65 : 1.0;
  const dragMult = fromDrag ? 1.25 : 1.0;
  const clearBonus = biteResult.justCleared ? 360 : 0;
  state.score += Math.round(baseScore * heatBonus * feverMult * dragMult) + clearBonus;

  // Heat / grease meter update (cold tanghulu cuts grease!)
  if (dish) {
    if (dish.heatPerBite < 0) {
      state.heat = Math.max(0, state.heat + dish.heatPerBite);
      engine.heat = state.heat;
    } else if (!isFever) {
      addHeat(dish.heatPerBite);
    }
  }

  // Check single-dish or full-table clean plate!
  if (biteResult.allCleared) {
    handleAllCleared(biteResult);
  } else if (biteResult.justCleared) {
    handleSingleDishCleared(biteResult);
  }

  syncUi();
}

function handleSingleDishCleared(biteResult) {
  const dishState = engine.getDishState(biteResult.dishIndex);
  audio.playCleanPlate(false);
  state.clearedOverlay = {
    dishIndex: biteResult.dishIndex,
    bites: biteResult.bitesOnDish ?? dishState?.bites ?? 1,
    quote: dishState?.finishQuote || DISHES[biteResult.dishIndex]?.finishQuote || "酥香满口 · 光盘达成",
    allCleared: false,
    shownAt: performance.now(),
  };
}

function handleAllCleared(biteResult) {
  const dishState = engine.getDishState(biteResult.dishIndex);
  state.phase = "ended";
  state.feverLeft = 0;
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  state.activePointerId = null;
  state.dragActive = false;
  state.dragSnapped = false;
  engine.feverTimeLeft = 0;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");

  const timeBonus = Math.round(state.timeLeft * 60);
  state.score += timeBonus;
  state.lastClearedAll = true;
  state.lastTimeBonus = timeBonus;

  state.clearedOverlay = {
    dishIndex: biteResult.dishIndex,
    bites: biteResult.bitesOnDish ?? dishState?.bites ?? 1,
    quote: dishState?.finishQuote || DISHES[biteResult.dishIndex]?.finishQuote || "满桌硬菜 · 全部光盘",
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
  }, 1250);
}

function returnFromCloseup() {
  if (engine.cameraMode !== "closeup") return;
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;

  state.clearedOverlay = null;
  state.activePointerId = null;
  state.dragActive = false;
  state.dragSnapped = false;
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

  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 70;
  const isSuper = state.heat >= superThreshold;
  state.heat = 0;
  state.spicyLockLeft = 0;
  engine.heat = 0;

  state.feverLeft = (GAME_CONFIG.feverDurationSeconds ?? 6) + (isSuper ? 1.5 : 0);
  state.feverCount += 1;
  state.score += isSuper ? 800 : 400;
  engine.feverTimeLeft = state.feverLeft;

  audio.playFeverBurst();
  engine.triggerFeverVisual();
  syncUi();
}

// === Canvas Pointer Handling (Table Select + Close-Up Point-and-Bite + Drag-to-Tear) ===
canvas.addEventListener("pointerdown", (e) => {
  if (state.phase === "timeout_prompt") return;
  e.preventDefault();

  // If all 5 cleared and finale caption is showing, allow quick tap to open result dialog
  if (state.phase === "ended") {
    if (state.clearedOverlay?.allCleared && !resultDialog.open && performance.now() - state.clearedOverlay.shownAt >= 480) {
      clearPendingModalTimer();
      openResultModal(state.lastClearedAll, state.lastTimeBonus);
    }
    return;
  }

  ensureStartedOnFirstInput();

  // Single-dish clean-plate editorial finale -> tap anywhere to glide back to table!
  if (state.clearedOverlay) {
    if (performance.now() - state.clearedOverlay.shownAt >= 260) {
      returnFromCloseup();
    }
    return;
  }

  // Table View: tap any uncleared dish to push-in to macro Close-Up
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

  // Close-Up View: begin potential drag-to-tear (falls back to crisp tap-to-bite on pointerup)
  if (engine.cameraMode === "closeup") {
    if (state.spicyLockLeft > 0) return;

    state.activePointerId = e.pointerId;
    state.downX = e.clientX;
    state.downY = e.clientY;
    state.dragSnapped = false;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture
    }

    const dragInfo = engine.startDrag(e.clientX, e.clientY);
    state.dragActive = Boolean(dragInfo && dragInfo.active);
    if (state.dragActive) {
      canvas.style.cursor = "grabbing";
    }
  }
});

canvas.addEventListener("pointermove", (e) => {
  // Desktop hover pointer cursor hint in Table View
  if (state.activePointerId === null) {
    if (e.pointerType === "mouse" && engine.cameraMode === "table" && state.phase !== "ended") {
      const hit = engine.hitTestTableDish(e.clientX, e.clientY);
      canvas.style.cursor = hit && !hit.cleared ? "pointer" : "default";
    } else if (e.pointerType === "mouse" && engine.cameraMode === "closeup") {
      canvas.style.cursor = "pointer";
    }
    return;
  }

  if (e.pointerId !== state.activePointerId || !state.dragActive) return;
  if (engine.cameraMode !== "closeup" || state.clearedOverlay || state.phase !== "playing") return;

  const moveRes = engine.moveDrag(e.clientX, e.clientY, { isFever: state.feverLeft > 0 });
  if (moveRes && moveRes.dragging) {
    if ((moveRes.pullDist ?? 0) > 12) {
      audio.playTearDrag(moveRes.soundProfile || "crispy_juicy", moveRes.speed ?? 1);
    }
    if (moveRes.biteResult) {
      state.dragSnapped = true;
      processBiteResult(moveRes.biteResult, { fromDrag: true });
    }
  }
});

function handleCanvasPointerEnd(e) {
  if (e.pointerId !== state.activePointerId) return;

  const wasDragActive = state.dragActive;
  const alreadySnapped = state.dragSnapped;
  const downX = state.downX;
  const downY = state.downY;

  state.activePointerId = null;
  state.dragActive = false;
  state.dragSnapped = false;
  canvas.style.cursor = engine.cameraMode === "closeup" ? "pointer" : "default";

  try {
    if (canvas.hasPointerCapture?.(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  } catch {
    // Ignore
  }

  if (engine.cameraMode !== "closeup" || state.clearedOverlay || state.phase !== "playing") {
    if (wasDragActive) {
      engine.endDrag(e.clientX, e.clientY, { isFever: state.feverLeft > 0 });
    }
    return;
  }

  const isFever = state.feverLeft > 0;

  if (e.type === "pointercancel") {
    if (wasDragActive) {
      engine.endDrag(e.clientX, e.clientY, { isFever });
    }
    return;
  }

  if (wasDragActive) {
    const endRes = engine.endDrag(e.clientX, e.clientY, { isFever });
    if (endRes?.biteResult) {
      processBiteResult(endRes.biteResult, { fromDrag: true });
      return;
    }
    if (!endRes?.wasDrag && !alreadySnapped) {
      const biteRes = engine.biteAt(e.clientX, e.clientY, {
        isFever,
        scaleMult: isFever ? 1.24 : 1.0,
      });
      if (biteRes?.hit) {
        processBiteResult(biteRes, { fromDrag: false });
      }
    }
    return;
  }

  // Fallback tap-to-bite when tapping near outer food edge where startDrag did not grab a pull anchor
  if (!alreadySnapped && Math.hypot(e.clientX - downX, e.clientY - downY) < 22) {
    const biteRes = engine.biteAt(e.clientX, e.clientY, {
      isFever,
      scaleMult: isFever ? 1.24 : 1.0,
    });
    if (biteRes?.hit) {
      processBiteResult(biteRes, { fromDrag: false });
    }
  }
}

window.addEventListener("pointerup", handleCanvasPointerEnd);
window.addEventListener("pointercancel", handleCanvasPointerEnd);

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

// === Iced Cola Hold Button ===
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

// === Native Modal Dialog 1: Timeout Pack / Overtime ===
function openTimeoutModal() {
  state.phase = "timeout_prompt";
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  state.activePointerId = null;
  state.dragActive = false;
  state.dragSnapped = false;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");

  const remaining = Math.max(1, DISHES.length - engine.clearedCount);
  const overtimeSec = GAME_CONFIG.overtimeSeconds ?? 20;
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
  timeoutDialog.returnValue = ""; // Clear stale returnValue per Modern Web Guidance

  if (action === "overtime" && !state.overtimeUsed) {
    state.overtimeUsed = true;
    state.timeLeft = GAME_CONFIG.overtimeSeconds ?? 20;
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
    }, 900);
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
      <span class="teaser-votes">${(ep.votes + (voted ? 1 : 0)).toLocaleString("zh-CN")} 人想听</span>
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

  const beatPct = Math.min(99, Math.max(58, Math.round(56 + (state.score / 12000) * 43)));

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

  // Achievement pills
  const badgeRow = $("#res-badges");
  badgeRow.innerHTML = "";
  const earned = [];
  if (clearedAll) earned.push({ text: "🍽️ 五道硬菜全光盘", cool: false });
  if (clearedAll && state.timeLeft >= 15) earned.push({ text: "⚡ 极速清桌达人", cool: false });
  if (state.feverCount >= 2) earned.push({ text: "❄️ 冰爽解腻大师", cool: true });
  if (engine.skewerCount >= 4) earned.push({ text: `🍡 撸净 ${engine.skewerCount} 根空签`, cool: false });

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
  resultDialog.returnValue = ""; // Clear stale returnValue per Modern Web Guidance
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
    // Pause countdown only while admiring a single-dish clean-plate editorial overlay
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
      state.heat = Math.max(0, state.heat - dt * 1.2);
      engine.heat = state.heat;
    }

    // Iced Cola hold-to-gulp (~0.55s)
    if (state.holdingCola && state.colaCharges > 0) {
      state.colaHoldSec += dt;
      const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.55;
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

    // Timeout trigger
    if (state.timeLeft <= 0 && !state.clearedOverlay) {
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
  if (rafId !== null) {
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

// === Boot ===
async function init() {
  await engine.loadAssets();
  startSession();
  rafId = requestAnimationFrame(tick);
}

init();
