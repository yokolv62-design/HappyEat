// Main Game Controller for 《干饭小饕餮：深夜光盘大作战》
// Handles 0-menu first-tap AudioContext unlock, Tap + Hold dual atomic gestures,
// 60s 5-dish pacing, 35s weird-order event, native <dialog> timeout & settlement modals,
// and visibilitychange / contentvisibilityautostatechange power-saving pauses.

import {
  DISHES,
  SAUCES,
  GAME_CONFIG,
  WEIRD_ORDER_EVENT,
  BANTER_POOL,
  RESULT_TITLES,
  NEXT_EPISODES,
} from "../data/gameData.js";
import { audio } from "./audio.js";
import { FeastEngine } from "./engine.js";

const STORAGE_KEY = "midnight_feast_v2_save";

const $ = (sel) => document.querySelector(sel);

const canvas = $("#game-canvas");
const stageContainer = $("#stage-shell");
const scoreEl = $("#score-val");
const timerEl = $("#timer-val");
const plateCountEl = $("#plate-count");
const dishTitleEl = $("#dish-title");
const dishSubEl = $("#dish-sub");
const heatFillEl = $("#heat-fill");
const heatLabelEl = $("#heat-label");
const feverBannerEl = $("#fever-banner");
const feverTimerEl = $("#fever-timer");
const eventBannerEl = $("#event-banner");
const eventCountdownEl = $("#event-countdown");
const eventChecklistEl = $("#event-checklist");
const sauceDockEl = $("#sauce-dock");
const colaBtnEl = $("#cola-btn");
const colaRingEl = $("#cola-ring");
const colaTagEl = $("#cola-tag");
const soundBtnEl = $("#btn-sound");
const skinBtnEl = $("#btn-skin");
const safeZoneBtnEl = $("#btn-safezone");
const resetBtnEl = $("#btn-reset");

const timeoutDialog = $("#timeout-dialog");
const resultDialog = $("#result-dialog");

const engine = new FeastEngine(canvas);

// Persistent save (round count, best score, unlocked chef white glove skin, voted next dish)
function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage issues
  }
  return { roundsPlayed: 0, bestScore: 0, gloveUnlocked: false, selectedSkin: "taotie", votedId: null };
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}

let save = loadSave();

// Live session state
let state = createInitialState();
let rafId = null;
let lastFrameTime = 0;
let isPausedByVisibility = false;

function createInitialState() {
  return {
    phase: "ready", // "ready" | "playing" | "timeout_prompt" | "ended"
    elapsed: 0,
    timeLeft: GAME_CONFIG.durationSeconds,
    overtimeUsed: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    dishIndex: 0,
    bitesOnDish: 0,
    slurpProgress: 0,
    heat: 0,
    feverLeft: 0,
    feverCount: 0,
    spicyLockLeft: 0,
    colaCharges: 3,
    activeSauceMult: 1,
    activeSauceId: null,
    weirdSaucesUsed: 0,
    badges: [],
    // Dish 4 weird-order event
    eventActive: false,
    eventDone: false,
    eventFailed: false,
    eventLeft: WEIRD_ORDER_EVENT.durationSec,
    eventSaucesDone: new Set(),
    // Pointer hold tracking
    holdingDish: false,
    holdStartMs: 0,
    stretchProg: 0,
    lastStretchTick: 0,
    holdingCola: false,
    colaHoldSec: 0,
    colaGulpStep: 0,
    hotWarningSent: false,
    banterCooldown: 0,
    endedByPackUp: false,
  };
}

function buildSauceDock() {
  sauceDockEl.innerHTML = "";
  SAUCES.forEach((sauce) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sauce-btn";
    btn.dataset.sauceId = sauce.id;
    btn.setAttribute("aria-label", `蘸${sauce.name}`);
    btn.innerHTML = `
      <span class="sauce-icon" aria-hidden="true">${sauce.icon}</span>
      <span class="sauce-name">${sauce.shortName}</span>
    `;
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleSauceTap(sauce, btn);
    });
    sauceDockEl.appendChild(btn);
  });
}

function syncHud() {
  scoreEl.textContent = Math.floor(state.score).toLocaleString("zh-CN");
  timerEl.textContent = `${Math.ceil(state.timeLeft)}s`;
  timerEl.classList.toggle("urgent", state.timeLeft <= 10 && state.phase === "playing");
  plateCountEl.textContent = `${engine.clearedCount}/${DISHES.length}`;

  const dish = DISHES[state.dishIndex];
  if (dish && state.phase !== "ended") {
    dishTitleEl.textContent = `${state.dishIndex + 1}/${DISHES.length} ${dish.name}`;
    dishSubEl.textContent = dish.subtitle;
  }

  // Heat bar
  const heatPct = Math.round(state.heat);
  heatFillEl.style.width = `${heatPct}%`;
  heatFillEl.classList.toggle("hot", state.heat >= 70);
  heatFillEl.classList.toggle("cool", state.feverLeft > 0);
  heatLabelEl.textContent = state.feverLeft > 0 ? "❄️ 冰爽锁零" : `🔥 油辣 ${heatPct}%`;

  // Fever banner
  if (state.feverLeft > 0) {
    feverBannerEl.hidden = false;
    feverTimerEl.textContent = `${state.feverLeft.toFixed(1)}s`;
  } else {
    feverBannerEl.hidden = true;
  }

  // Cola button pulse state
  const urgeCola = state.heat >= GAME_CONFIG.feverTriggerMinHeat && state.feverLeft <= 0 && state.colaCharges > 0;
  colaBtnEl.classList.toggle("urge", urgeCola);
  colaBtnEl.classList.toggle("super-urge", state.heat >= GAME_CONFIG.superFeverThreshold && state.feverLeft <= 0);
  colaBtnEl.disabled = state.colaCharges <= 0 || state.phase === "ended";
  colaTagEl.textContent =
    state.colaCharges <= 0
      ? "已喝光"
      : state.heat >= GAME_CONFIG.superFeverThreshold
      ? "长按暴走!"
      : `长按解腻×${state.colaCharges}`;

  // Event banner
  if (state.eventActive) {
    eventBannerEl.hidden = false;
    eventCountdownEl.textContent = `${Math.ceil(state.eventLeft)}s`;
    const items = WEIRD_ORDER_EVENT.requiredSauces.map((sid) => {
      const s = SAUCES.find((x) => x.id === sid);
      const done = state.eventSaucesDone.has(sid);
      return `<span class="ev-chip ${done ? "done" : ""}">${done ? "✅" : "⬜"} ${s.icon}${s.shortName}</span>`;
    });
    eventChecklistEl.innerHTML = items.join("");
  } else {
    eventBannerEl.hidden = true;
  }

  // Highlight needed sauces during event
  for (const btn of sauceDockEl.querySelectorAll(".sauce-btn")) {
    const sid = btn.dataset.sauceId;
    const needed = state.eventActive && WEIRD_ORDER_EVENT.requiredSauces.includes(sid) && !state.eventSaucesDone.has(sid);
    btn.classList.toggle("quest-glow", needed);
    btn.classList.toggle("active-sauce", state.activeSauceId === sid);
  }
}

function updateSkinButton() {
  if (!save.gloveUnlocked) {
    skinBtnEl.textContent = "🐾 小饕餮";
    skinBtnEl.title = "完成1局后免费解锁「漫画白手套」皮肤";
  } else {
    skinBtnEl.textContent = save.selectedSkin === "glove" ? "🧤 白手套" : "🐾 小饕餮";
    skinBtnEl.title = "点击切换第一视角手部皮肤";
  }
  engine.setPawSkin(save.selectedSkin);
}

function startSession() {
  audio.stopSlurp();
  state = createInitialState();
  engine.resetVisuals();
  engine.setPawSkin(save.selectedSkin);

  if (timeoutDialog.open) timeoutDialog.close();
  if (resultDialog.open) resultDialog.close();

  syncHud();
}

function ensureStartedOnFirstInput() {
  audio.unlock();
  if (state.phase === "ready") {
    state.phase = "playing";
    const firstDish = DISHES[0];
    engine.addBanter(firstDish.entryBanter[0], true);
  }
}

function handleSauceTap(sauce, btnEl) {
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;
  ensureStartedOnFirstInput();

  audio.playSauceSplash();
  engine.applySauceEffect(sauce);

  btnEl.classList.remove("pop");
  void btnEl.offsetWidth;
  btnEl.classList.add("pop");

  state.activeSauceId = sauce.id;
  state.activeSauceMult = sauce.scoreMult;
  if (sauce.isWeird) state.weirdSaucesUsed += 1;

  // Apply gentle heat from rich sauce unless FEVER is active
  if (state.feverLeft <= 0) {
    addHeat(sauce.heatDelta * (state.elapsed < GAME_CONFIG.gracePeriodSeconds ? 0.35 : 1));
  }

  const dish = DISHES[state.dishIndex];
  if (dish && dish.bestSauce === sauce.id) {
    state.score += 180;
    engine.addBanter(`绝配！${dish.name} × ${sauce.name} 香迷糊了！`, true);
  } else if (Math.random() < 0.72) {
    const line = sauce.banter[Math.floor(Math.random() * sauce.banter.length)];
    engine.addBanter(line, Boolean(sauce.isWeird));
  }

  // Check Dish 4 weird-order event completion!
  if (state.eventActive && WEIRD_ORDER_EVENT.requiredSauces.includes(sauce.id)) {
    state.eventSaucesDone.add(sauce.id);
    if (WEIRD_ORDER_EVENT.requiredSauces.every((id) => state.eventSaucesDone.has(id))) {
      completeWeirdOrderEvent();
    }
  }

  syncHud();
}

function completeWeirdOrderEvent() {
  state.eventActive = false;
  state.eventDone = true;
  state.score += WEIRD_ORDER_EVENT.rewardScore;
  if (!state.badges.includes(WEIRD_ORDER_EVENT.rewardBadge)) {
    state.badges.push(WEIRD_ORDER_EVENT.rewardBadge);
  }
  // Boss air-drops full cola refill!
  state.colaCharges = Math.min(3, state.colaCharges + 1);
  audio.playCleanPlate(false);
  engine.addSfxPopup("🏅 舌尖上的勇士!", 248, 340, "#ffe066", 34, `+${WEIRD_ORDER_EVENT.rewardScore} · 老板空投冰可乐!`);
  WEIRD_ORDER_EVENT.successBanter.forEach((line, idx) => {
    setTimeout(() => {
      if (state.phase === "playing") engine.addBanter(line, idx === 0);
    }, idx * 750);
  });
  syncHud();
}

function addHeat(delta) {
  if (state.feverLeft > 0) return;
  state.heat = Math.max(0, Math.min(100, state.heat + delta));
  engine.heat = state.heat;

  if (state.heat >= 74 && !state.hotWarningSent) {
    state.hotWarningSent = true;
    const msg = BANTER_POOL.hotWarning[Math.floor(Math.random() * BANTER_POOL.hotWarning.length)];
    engine.addBanter(msg, true);
  }

  if (state.heat >= 100 && state.spicyLockLeft <= 0) {
    // Cute comic fire-puff (0.8s brief pause, zero gross imagery!)
    state.spicyLockLeft = 0.8;
    state.heat = 82; // Drop back to warning zone so player immediately reaches for iced cola
    engine.heat = state.heat;
    audio.playSpicyPuff();
    engine.triggerSpicyPuff();
    engine.addBanter(BANTER_POOL.spicyFire[0], true);
  }
}

function executeDishBite(clientX, clientY, bonusMult = 1, customWord = null) {
  if (state.phase !== "playing" && state.phase !== "ready") return;
  if (state.spicyLockLeft > 0) return;
  ensureStartedOnFirstInput();

  const dish = DISHES[state.dishIndex];
  if (!dish || dish.mode === "slurp") return;

  const pt = engine.getLogicalPoint(clientX, clientY);
  const isFever = state.feverLeft > 0;
  const inGrace = state.elapsed < GAME_CONFIG.gracePeriodSeconds;
  const isPerfect = !inGrace && engine.isInRhythmSweetSpot();

  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);

  // During 6s FEVER, every bite is huge & double progress!
  const stepAdvance = isFever && dish.mode !== "crystal" ? 2 : 1;
  state.bitesOnDish = Math.min(dish.totalBites, state.bitesOnDish + stepAdvance);

  const heatBonus = 1 + (state.heat / 100) * 0.9; // High risk high reward!
  const perfectMult = isPerfect ? 1.5 : 1;
  const feverMult = isFever ? 1.8 : 1;
  const totalGain = Math.round(dish.baseScore * state.activeSauceMult * heatBonus * perfectMult * feverMult * bonusMult);
  state.score += totalGain;

  const isFinalBerry = dish.mode === "crystal" && state.bitesOnDish >= dish.totalBites;
  const launchSkewer =
    (dish.mode === "skewer" && state.bitesOnDish % 3 === 0) ||
    (dish.mode === "crystal" && state.bitesOnDish >= dish.totalBites);

  // Play dish-specific layered ASMR audio
  if (dish.soundType === "crystal") {
    audio.playCrystalCrack(state.bitesOnDish - 1, isFinalBerry);
  } else if (dish.soundType === "skewer") {
    audio.playSkewerStrip(state.combo, isPerfect);
    if (launchSkewer) setTimeout(() => audio.playSkewerClink(), 140);
  } else {
    audio.playCrunch(state.combo, isPerfect, isFever);
  }

  const word =
    customWord ||
    (isFever
      ? "暴风吸入!!"
      : isPerfect
      ? "绝佳咔哧!!"
      : dish.sfxWords[(state.bitesOnDish - 1) % dish.sfxWords.length]);

  engine.performBiteEffect({
    mode: dish.mode,
    biteStep: state.bitesOnDish,
    totalBites: dish.totalBites,
    isPerfect,
    isFever,
    sfxWord: word,
    scoreGain: totalGain,
    launchSkewer,
    isFinalBerry,
    tapX: pt.x,
    tapY: pt.y,
  });

  // Update heat (grace period keeps heat ultra mild; tanghulu cuts heat!)
  if (dish.heatPerBite < 0) {
    state.heat = Math.max(0, state.heat + dish.heatPerBite);
    engine.heat = state.heat;
  } else if (!isFever) {
    addHeat(dish.heatPerBite * (inGrace ? 0.3 : 1));
  }

  // Responsive diner banter
  if (isPerfect && state.banterCooldown <= 0) {
    engine.addBanter(BANTER_POOL.perfect[Math.floor(Math.random() * BANTER_POOL.perfect.length)], false);
    state.banterCooldown = 2.6;
  }

  // Check dish clear
  if (state.bitesOnDish >= dish.totalBites) {
    advanceToNextDish();
  }

  syncHud();
}

function advanceToNextDish() {
  audio.stopSlurp();
  state.holdingDish = false;
  engine.isHoldingStretch = false;
  engine.isHoldingSlurp = false;

  const finishedIdx = state.dishIndex;
  const finishedDish = DISHES[finishedIdx];
  const isAllCleared = finishedIdx >= DISHES.length - 1;

  audio.playCleanPlate(isAllCleared);
  engine.triggerDishClear(finishedIdx);

  if (finishedDish.clearBanter?.length) {
    engine.addBanter(finishedDish.clearBanter[0], true);
  }

  // End Dish 4 event if player cleared squid early
  if (state.eventActive) {
    state.eventActive = false;
  }

  if (isAllCleared) {
    state.phase = "ended";
    engine.victoryReveal = true;
    // Time-remaining speed bonus!
    const timeBonus = Math.round(state.timeLeft * 60);
    state.score += timeBonus;
    syncHud();
    setTimeout(() => openResultModal(true, timeBonus), 1100);
    return;
  }

  // Prepare next dish with physical slide-in camera motion!
  state.dishIndex += 1;
  state.bitesOnDish = 0;
  state.slurpProgress = 0;
  state.activeSauceMult = 1;
  state.activeSauceId = null;

  const nextDish = DISHES[state.dishIndex];
  engine.rhythmActive = state.dishIndex >= 1 && nextDish.mode !== "slurp" && nextDish.mode !== "stretch";
  engine.prepareDish(state.dishIndex, true);

  setTimeout(() => {
    if (state.phase === "playing" && nextDish.entryBanter?.length) {
      engine.addBanter(nextDish.entryBanter[0], false);
    }
  }, 550);

  // Trigger Dish 4 weird-order challenge!
  if (state.dishIndex === WEIRD_ORDER_EVENT.triggerDishIndex && !state.eventDone) {
    setTimeout(() => {
      if (state.phase === "playing" && state.dishIndex === WEIRD_ORDER_EVENT.triggerDishIndex) {
        state.eventActive = true;
        state.eventLeft = WEIRD_ORDER_EVENT.durationSec;
        state.eventSaucesDone.clear();
        engine.addBanter("🥟 邻桌起哄点菜：快淋折耳根+炼乳！", true);
        syncHud();
      }
    }, 900);
  }

  syncHud();
}

function triggerIcedColaFever() {
  if (state.colaCharges <= 0) return;
  state.colaCharges -= 1;
  state.holdingCola = false;
  state.colaHoldSec = 0;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");

  const isSuper = state.heat >= GAME_CONFIG.superFeverThreshold;
  state.heat = 0;
  state.spicyLockLeft = 0;
  state.hotWarningSent = false;
  engine.heat = 0;

  state.feverLeft = GAME_CONFIG.feverDurationSeconds + (isSuper ? 1.5 : 0);
  state.feverCount += 1;
  state.score += isSuper ? 900 : 450;
  engine.feverTimeLeft = state.feverLeft;

  audio.playFeverBurst();
  engine.triggerFeverVisual();
  engine.addBanter(BANTER_POOL.fever[Math.floor(Math.random() * BANTER_POOL.fever.length)], true);
  syncHud();
}

// === Pointer Interaction (Strictly Tap + Hold — Zero Swipe Conflicts!) ===
canvas.addEventListener("pointerdown", (e) => {
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;
  e.preventDefault();
  ensureStartedOnFirstInput();
  if (state.spicyLockLeft > 0) return;

  const dish = DISHES[state.dishIndex];
  if (!dish) return;

  if (dish.mode === "stretch") {
    state.holdingDish = true;
    state.holdStartMs = performance.now();
    state.stretchProg = 0;
    state.lastStretchTick = 0;
    engine.isHoldingStretch = true;
    engine.stretchProgress = 0;
    return;
  }

  if (dish.mode === "slurp") {
    state.holdingDish = true;
    engine.isHoldingSlurp = true;
    audio.startSlurp();
    return;
  }

  // Instant tap bite for Chicken, Skewers, and Tanghulu
  executeDishBite(e.clientX, e.clientY);
});

function releaseDishHold(e) {
  if (!state.holdingDish) return;
  state.holdingDish = false;

  const dish = DISHES[state.dishIndex];
  if (dish?.mode === "stretch") {
    const p = state.stretchProg;
    engine.isHoldingStretch = false;
    engine.stretchProgress = 0;
    state.stretchProg = 0;

    const isGold = p >= 0.58 && p <= 0.92;
    audio.playCheeseSnap(isGold);
    const clientX = e?.clientX ?? canvas.getBoundingClientRect().left + canvas.getBoundingClientRect().width / 2;
    const clientY = e?.clientY ?? canvas.getBoundingClientRect().top + canvas.getBoundingClientRect().height * 0.45;
    executeDishBite(
      clientX,
      clientY,
      isGold ? 2.0 : p > 0.25 ? 1.25 : 1.0,
      isGold ? "拉丝暴击!! ×2" : p > 0.25 ? "浓郁拉丝!" : "咬一口!"
    );
  } else if (dish?.mode === "slurp") {
    engine.isHoldingSlurp = false;
    audio.stopSlurp();
  }
}

window.addEventListener("pointerup", releaseDishHold);
window.addEventListener("pointercancel", releaseDishHold);

// Cola Mug Hold-to-Gulp Interaction
colaBtnEl.addEventListener("pointerdown", (e) => {
  if (state.phase === "ended" || state.phase === "timeout_prompt" || state.colaCharges <= 0) return;
  e.preventDefault();
  e.stopPropagation();
  ensureStartedOnFirstInput();
  state.holdingCola = true;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  engine.isHoldingCola = true;
  engine.colaDrinkProgress = 0;
  audio.playColaGulp(0);
});

function releaseColaHold() {
  if (!state.holdingCola) return;
  state.holdingCola = false;
  state.colaHoldSec = 0;
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
}

window.addEventListener("pointerup", releaseColaHold);
window.addEventListener("pointercancel", releaseColaHold);

// === Timeout Modal (Native <dialog> per Modern Web Guidance) ===
function openTimeoutModal() {
  audio.stopSlurp();
  state.phase = "timeout_prompt";
  state.holdingDish = false;
  state.holdingCola = false;
  engine.isHoldingStretch = false;
  engine.isHoldingSlurp = false;
  engine.isHoldingCola = false;

  const remaining = DISHES.length - engine.clearedCount;
  $("#timeout-summary").textContent = `还差最后 ${remaining} 盘就能全桌光盘啦！`;
  $("#btn-overtime").hidden = state.overtimeUsed;
  timeoutDialog.showModal();
}

timeoutDialog.addEventListener("close", () => {
  const action = timeoutDialog.returnValue;
  timeoutDialog.returnValue = ""; // Clear stale returnValue per modern-web-guidance
  if (action === "overtime" && !state.overtimeUsed) {
    state.overtimeUsed = true;
    state.timeLeft = GAME_CONFIG.overtimeSeconds;
    state.phase = "playing";
    state.colaCharges = Math.max(1, state.colaCharges);
    triggerIcedColaFever(); // Instantly reward player with icy burst!
    engine.addBanter("❄️ 加时15秒冲刺光盘！冲啊！！", true);
    syncHud();
  } else {
    // Pack up with zero food waste!
    state.phase = "ended";
    state.endedByPackUp = true;
    engine.triggerPackUpReveal();
    audio.playCleanPlate(false);
    engine.addBanter("📦 老板贴心打包带走，粒米不浪费！", true);
    setTimeout(() => openResultModal(false, 0), 950);
  }
});

// === Settlement Result Modal (Native <dialog>) ===
function openResultModal(clearedAll, timeBonus) {
  const wasUnlocked = save.gloveUnlocked;
  save.roundsPlayed += 1;
  save.bestScore = Math.max(save.bestScore, Math.floor(state.score));
  save.gloveUnlocked = true; // Unlock Chef White Glove right after Round 1!
  writeSave(save);
  updateSkinButton();

  // Compute fun title
  let titleObj = RESULT_TITLES[0];
  for (const item of RESULT_TITLES) {
    if (state.score >= item.minScore) titleObj = item;
  }
  if (state.badges.includes(WEIRD_ORDER_EVENT.rewardBadge)) {
    titleObj = { title: "折耳根炼乳战神", desc: "敢在深夜烤鱿鱼上浇双倍魔性酱的狠人！" };
  }

  const beatPct = Math.min(99, Math.max(58, Math.round(55 + (state.score / 14500) * 44)));

  $("#res-heading").textContent = clearedAll ? "✨ 全桌光盘大胜利！" : "📦 温馨打包 · 粒米不浪费";
  $("#res-title-badge").textContent = titleObj.title;
  $("#res-title-desc").textContent = titleObj.desc;
  $("#res-score").textContent = Math.floor(state.score).toLocaleString("zh-CN");
  $("#res-beat").textContent = `超过 ${beatPct}% 深夜干饭党`;
  $("#res-plates").textContent = `${engine.clearedCount}/${DISHES.length} 盘`;
  $("#res-skewers").textContent = `${engine.skewerTowerCount} 根签`;
  $("#res-after-visual").textContent = clearedAll ? "✨ 反光净桌" : "📦 温馨盒装";
  $("#res-time-bonus").textContent = timeBonus > 0 ? `含极速光盘加分 +${timeBonus}` : "已记录最佳战绩：" + save.bestScore.toLocaleString("zh-CN");

  // Badges + Round 2 Skin Unlock banner
  const badgeRow = $("#res-badges");
  badgeRow.innerHTML = "";
  state.badges.forEach((b) => {
    const span = document.createElement("span");
    span.className = "res-pill";
    span.textContent = b;
    badgeRow.appendChild(span);
  });
  if (!wasUnlocked) {
    const unlock = document.createElement("span");
    unlock.className = "res-pill unlock";
    unlock.textContent = "🎉 第2局新皮肤已解锁：🧤 漫画小厨师白手套！";
    badgeRow.appendChild(unlock);
  }

  // Next Episode Shadow Teaser Cards (Vote for next night-market dish!)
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
      <span class="teaser-votes">${(ep.votes + (voted ? 1 : 0)).toLocaleString()} 人想炫</span>
    `;
    card.addEventListener("click", () => {
      save.votedId = ep.id;
      writeSave(save);
      audio.playSauceSplash();
      openResultModal(clearedAll, timeBonus); // Refresh vote state cleanly
    });
    teaserGrid.appendChild(card);
  });

  if (!resultDialog.open) {
    resultDialog.showModal();
  }
}

resultDialog.addEventListener("close", () => {
  const val = resultDialog.returnValue;
  resultDialog.returnValue = "";
  if (val === "switch-glove") {
    save.selectedSkin = save.selectedSkin === "glove" ? "taotie" : "glove";
    writeSave(save);
    updateSkinButton();
  }
  startSession();
});

// === Toolbar Controls ===
soundBtnEl.addEventListener("click", () => {
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  soundBtnEl.textContent = nextMuted ? "🔇 静音" : "🔊 ASMR";
  soundBtnEl.setAttribute("aria-pressed", String(nextMuted));
});

skinBtnEl.addEventListener("click", () => {
  if (!save.gloveUnlocked) {
    engine.addBanter("完成1局即可免费解锁🧤漫画小厨师白手套！", true);
    return;
  }
  save.selectedSkin = save.selectedSkin === "glove" ? "taotie" : "glove";
  writeSave(save);
  updateSkinButton();
  audio.playSauceSplash();
});

safeZoneBtnEl.addEventListener("click", () => {
  engine.showSafeZones = !engine.showSafeZones;
  safeZoneBtnEl.classList.toggle("active", engine.showSafeZones);
  safeZoneBtnEl.setAttribute("aria-pressed", String(engine.showSafeZones));
});

resetBtnEl.addEventListener("click", () => {
  startSession();
});

// === Main 60fps Loop + Efficient Background Pausing ===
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
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.banterCooldown > 0) state.banterCooldown -= dt;
    if (state.spicyLockLeft > 0) state.spicyLockLeft = Math.max(0, state.spicyLockLeft - dt);

    // FEVER timer
    if (state.feverLeft > 0) {
      state.feverLeft = Math.max(0, state.feverLeft - dt);
      engine.feverTimeLeft = state.feverLeft;
    } else {
      // Gentle natural heat decay when resting
      state.heat = Math.max(0, state.heat - dt * 1.4);
      engine.heat = state.heat;
    }

    // Dish 4 weird-order countdown
    if (state.eventActive) {
      state.eventLeft -= dt;
      if (state.eventLeft <= 0) {
        state.eventActive = false;
        state.eventFailed = true;
        engine.addBanter("哈哈没关系，原味蒜蓉鱿鱼照样香！", false);
      }
    }

    // Active Hold: Cheese Stretch (Dish 3)
    const dish = DISHES[state.dishIndex];
    if (state.holdingDish && dish?.mode === "stretch") {
      state.stretchProg = Math.min(1, state.stretchProg + dt * 0.92);
      engine.stretchProgress = state.stretchProg;
      if (state.stretchProg - state.lastStretchTick >= 0.16) {
        state.lastStretchTick = state.stretchProg;
        audio.playStretchTick(state.stretchProg);
      }
      if (state.stretchProg >= 1) {
        // Auto snap if held all the way
        releaseDishHold(null);
      }
    }

    // Active Hold: Garlic Vermicelli Slurp (Dish 4)
    if (state.holdingDish && dish?.mode === "slurp") {
      const rate = state.feverLeft > 0 ? 52 : 31;
      const prevStep = Math.floor(state.slurpProgress / 12);
      state.slurpProgress = Math.min(100, state.slurpProgress + rate * dt);
      engine.slurpProgress = state.slurpProgress;
      const curStep = Math.floor(state.slurpProgress / 12);

      const gain = Math.round(dish.baseScore * state.activeSauceMult * (state.feverLeft > 0 ? 1.8 : 1) * dt * 22);
      state.score += gain;

      if (state.feverLeft <= 0) {
        addHeat(dish.heatPerBite * dt * 18);
      }

      if (curStep > prevStep) {
        engine.performBiteEffect({
          mode: "slurp",
          biteStep: state.slurpProgress,
          totalBites: 100,
          isFever: state.feverLeft > 0,
          sfxWord: dish.sfxWords[curStep % dish.sfxWords.length],
          scoreGain: Math.round(160 * state.activeSauceMult),
          tapX: 248,
          tapY: 445,
        });
      }

      if (state.slurpProgress >= 100) {
        advanceToNextDish();
      }
    }

    // Active Hold: Iced Cola Gulp (~0.55s triggers FEVER!)
    if (state.holdingCola && state.colaCharges > 0) {
      state.colaHoldSec += dt;
      const p = Math.min(1, state.colaHoldSec / 0.56);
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
    if (state.timeLeft <= 0 && state.phase === "playing") {
      openTimeoutModal();
    }

    syncHud();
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

stageContainer.addEventListener("contentvisibilityautostatechange", (event) => {
  if (event.skipped) pauseLoop();
  else resumeLoop();
});

// Boot!
async function init() {
  buildSauceDock();
  updateSkinButton();
  await engine.loadAssets();
  startSession();
  rafId = requestAnimationFrame(tick);
}

init();
