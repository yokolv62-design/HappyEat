// Main UI & Input Controller for 《干饭小饕餮：深夜食堂微距吃播》 (pure + jq merged -> dev)
// Unites:
//   - pure's Table Overview free dish selection -> Macro Close-Up zoom & minimalist zero-clutter UI
//   - jq's 5 distinct gesture modes (precision bite, skewer strip + flying sticks, hold-to-stretch
//     gold cheese snap, hold-to-slurp vermicelli loop, rapid crystal tanghulu sprint + slow-mo finale)
//   - jq's curved golden arc precision big-bite timing, dish-linked ASMR audio, iced cola foreground pour & FEVER

import {
  ALL_DISHES,
  DISHES,
  ORDERABLE_DISHES,
  SAUCES,
  SAUCE_COMBOS,
  GAME_CONFIG,
  RESULT_TITLES,
  EATING_IQ_RANKS,
  NEXT_EPISODES,
  assignTableSlots,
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
const heatBannerEl = $("#heat-banner");
const heatBannerTextEl = $("#heat-banner-text");

// Borderless editorial captions
const captionTableEl = $("#caption-table");
const captionGuideEl = $("#caption-guide");
const guideMainEl = $("#guide-main");
const guideSubEl = $("#guide-sub");
const captionClearEl = $("#caption-clear");
const clearMainEl = $("#clear-main");
const clearSubEl = $("#clear-sub");
const clearHintEl = $("#clear-hint");

// Bottom seasoning toolbar & iced cola button
const sauceDockEl = $("#sauce-dock");
const sauceStatusEl = $("#sauce-status");
const colaBtnEl = $("#cola-btn");
const colaRingEl = $("#cola-ring");
const colaTagEl = $("#cola-tag");
const colaCalloutEl = $("#cola-callout");
const colaCalloutTextEl = $("#cola-callout-text");

// Hand-crafted food-illustration inline SVGs for the 5 curated seasonings (crisp at all DPIs!)
const SAUCE_SVGS = {
  // 1) 折耳根: crossed pale-celadon root segments with reddish-brown nodes + emerald heart leaves
  houttuynia: `<svg class="sauce-ico" viewBox="0 0 36 36" aria-hidden="true">
    <path d="M18 16 C12 9 7 12 9 18 C11 22 16 21 18 16Z" fill="#2d8a5b" stroke="#184d32" stroke-width="1"/>
    <path d="M18 15 C24 7 29 10 27 17 C25 21 20 20 18 15Z" fill="#44b578" stroke="#184d32" stroke-width="1"/>
    <path d="M18 14 C16 6 20 4 22 9 C23 12 20 15 18 14Z" fill="#67d495" stroke="#1f5e3e" stroke-width="0.9"/>
    <g transform="translate(18 22) rotate(-22)">
      <rect x="-11" y="-3.2" width="22" height="6.4" rx="3.2" fill="#eef4dc" stroke="#6c8248" stroke-width="1"/>
      <rect x="-1.4" y="-3.1" width="2.8" height="6.2" fill="#a2543d"/>
      <ellipse cx="-9.5" cy="0" rx="1.4" ry="2.2" fill="#fffdf4"/>
    </g>
    <g transform="translate(19 25) rotate(26)">
      <rect x="-9.5" y="-2.8" width="19" height="5.6" rx="2.8" fill="#e5f0cb" stroke="#6c8248" stroke-width="1"/>
      <rect x="-1.2" y="-2.7" width="2.4" height="5.4" fill="#9c4b35"/>
      <ellipse cx="8.2" cy="0" rx="1.2" ry="1.9" fill="#fffdf4"/>
    </g>
  </svg>`,

  // 2) 爆酸笋: golden pickled bamboo shoot shreds bathed in glowing crimson chili oil + white sesame
  suansun: `<svg class="sauce-ico" viewBox="0 0 36 36" aria-hidden="true">
    <ellipse cx="18" cy="24" rx="13" ry="7" fill="rgba(218, 44, 16, 0.78)" stroke="#ff8647" stroke-width="1"/>
    <path d="M8 22 Q18 12 28 21" fill="none" stroke="#c83d14" stroke-width="5.2" stroke-linecap="round"/>
    <path d="M8 22 Q18 12 28 21" fill="none" stroke="#f5c65b" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M10 26 Q19 18 27 25" fill="none" stroke="#c83d14" stroke-width="4.8" stroke-linecap="round"/>
    <path d="M10 26 Q19 18 27 25" fill="none" stroke="#ffda75" stroke-width="3" stroke-linecap="round"/>
    <path d="M12 16 Q19 9 25 15" fill="none" stroke="#c83d14" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M12 16 Q19 9 25 15" fill="none" stroke="#f2ba49" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="15" cy="22" rx="1.7" ry="1" fill="#fff4cf" transform="rotate(-20 15 22)"/>
    <ellipse cx="22" cy="24" rx="1.6" ry="0.9" fill="#fff4cf" transform="rotate(18 22 24)"/>
    <path d="M12 9 Q10 6.5 13 4.5" fill="none" stroke="#d4f788" stroke-width="1.4" stroke-linecap="round" opacity="0.88"/>
    <path d="M23 8.5 Q25 6 22 4" fill="none" stroke="#d4f788" stroke-width="1.4" stroke-linecap="round" opacity="0.88"/>
  </svg>`,

  // 3) 青芥末: sculpted glossy 3D emerald-lime piped wasabi swirl mound + zing sparkle
  wasabi: `<svg class="sauce-ico" viewBox="0 0 36 36" aria-hidden="true">
    <ellipse cx="18" cy="26.5" rx="12" ry="4.5" fill="#417a14"/>
    <path d="M8 25 C8 19 28 19 28 25 C28 29 8 29 8 25Z" fill="#78c92a" stroke="#458214" stroke-width="1.1"/>
    <path d="M10.5 21.5 C10.5 16 25.5 16 25.5 21.5 C25.5 24.8 10.5 24.8 10.5 21.5Z" fill="#95e242" stroke="#4e8f18" stroke-width="1"/>
    <path d="M13.5 17.5 C13.5 12.5 22.5 12.5 22.5 17.5 C22.5 20.2 13.5 20.2 13.5 17.5Z" fill="#aef05d" stroke="#5ca31f" stroke-width="0.9"/>
    <path d="M16.5 14 C16.5 9.5 19.8 8 21.5 10.8 C20 12.5 19.5 14.5 16.5 14Z" fill="#c7f984" stroke="#5ca31f" stroke-width="0.8"/>
    <path d="M12.5 24.5 Q18 22.5 23.5 24.2" fill="none" stroke="#ebffd0" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>
    <path d="M27.5 8 L28.4 10.4 L30.8 11.3 L28.4 12.2 L27.5 14.6 L26.6 12.2 L24.2 11.3 L26.6 10.4 Z" fill="#e6ffb8"/>
  </svg>`,

  // 4) 老麻酱: velvety caramel-amber sesame sauce pool & swirl dotted with toasted sesame seeds
  sesame: `<svg class="sauce-ico" viewBox="0 0 36 36" aria-hidden="true">
    <path d="M6.5 22 C6 15.5 13 11 20.5 12 C27.5 12.8 30.5 18 29 23.5 C27.5 28.5 19 30 12.5 28.5 C8 27.5 6.8 25 6.5 22Z" fill="#9a5c24" stroke="#5c300f" stroke-width="1.2"/>
    <path d="M8.2 21.2 C8 16 14 12.5 20.2 13.4 C26 14.2 28.5 18.2 27.2 22.6 C26 26.8 18.5 28.2 13.2 26.8 C9.5 25.8 8.3 23.8 8.2 21.2Z" fill="#cf9149"/>
    <path d="M12.5 20 C13.5 16.2 21.5 15.5 23.5 19 C25 21.8 19.5 25 14.8 23.2 C12.5 22.2 14.8 18.8 18.5 19.5" fill="none" stroke="#f5deb0" stroke-width="2" stroke-linecap="round" opacity="0.86"/>
    <path d="M18 6.5 Q20 10.5 18 14.5" fill="none" stroke="#c8873d" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M17.3 7 Q19 10.5 17.5 13.8" fill="none" stroke="#f7e3bb" stroke-width="1.3" stroke-linecap="round"/>
    <ellipse cx="12.5" cy="24.5" rx="1.6" ry="0.95" fill="#fff6da" transform="rotate(-25 12.5 24.5)"/>
    <ellipse cx="23.5" cy="22.8" rx="1.6" ry="0.95" fill="#fff6da" transform="rotate(20 23.5 22.8)"/>
    <ellipse cx="21.5" cy="16.2" rx="1.5" ry="0.9" fill="#fff6da" transform="rotate(-12 21.5 16.2)"/>
  </svg>`,

  // 5) 跳跳糖: vibrant neon multicolor popping candy crystals + crisp starburst pop sparks
  poprocks: `<svg class="sauce-ico" viewBox="0 0 36 36" aria-hidden="true">
    <polygon points="11,15 16,13 18,19 13,22 9,19" fill="#ff5ca8" stroke="#fff0f8" stroke-width="0.9"/>
    <polygon points="21,14 27,15 28,21 22,23 19,18" fill="#46e3ff" stroke="#ecfcff" stroke-width="0.9"/>
    <polygon points="15,21 21,21 23,27 17,29 13,26" fill="#ffe05c" stroke="#fffbe0" stroke-width="0.9"/>
    <polygon points="8,23 13,23 14,28 9,29 6,26" fill="#c084fc" stroke="#f5ecff" stroke-width="0.9"/>
    <polygon points="24,22 29,23 30,27 25,29 22,26" fill="#7cf572" stroke="#eeffea" stroke-width="0.9"/>
    <path d="M18 5.5 L19.1 8.8 L22.4 9.9 L19.1 11 L18 14.3 L16.9 11 L13.6 9.9 L16.9 8.8 Z" fill="#fff8c8"/>
    <path d="M8.5 8 L9.2 10 L11.2 10.7 L9.2 11.4 L8.5 13.4 L7.8 11.4 L5.8 10.7 L7.8 10 Z" fill="#ff9ed2"/>
    <path d="M27.5 7.5 L28.2 9.4 L30.1 10.1 L28.2 10.8 L27.5 12.7 L26.8 10.8 L24.9 10.1 L26.8 9.4 Z" fill="#9ef6ff"/>
  </svg>`,
};

// Compact ordering & sound toggle toolbar
const orderBtnEl = $("#btn-order");
const soundBtnEl = $("#btn-sound");

// Native dialogs
const timeoutDialog = $("#timeout-dialog");
const resultDialog = $("#result-dialog");
const orderDialog = $("#order-dialog");
const orderSummaryEl = $("#order-summary");
const orderSpecialListEl = $("#order-special-list");
const orderBaseListEl = $("#order-base-list");
const resetMenuBtnEl = $("#btn-reset-menu");
const resReplayBtnEl = $("#res-replay-btn");

const engine = new FeastEngine(canvas);

const MODE_GUIDE_MAIN = {
  bite: "金点重合 · 大吃一口开炫",
  skewer: "金点重合 · 大口撸串飞签",
  stretch: "长按拉丝 · 金区松手暴击",
  slurp: "长按屏幕 · 疯狂吸溜粉丝",
  crystal: "高频狂点 · 玻璃脆冲刺！",
};

const VALID_DISH_IDS = new Set(ALL_DISHES.map((d) => d.id));
const DEFAULT_DISH_IDS = DISHES.map((d) => d.id);
const SPECIAL_DISH_IDS = new Set(ORDERABLE_DISHES.map((d) => d.id));

function sanitizeDishIds(ids) {
  if (!Array.isArray(ids)) return [...DEFAULT_DISH_IDS];
  const filtered = [...new Set(ids.filter((id) => VALID_DISH_IDS.has(id)))].slice(0, 6);
  return filtered.length > 0 ? filtered : [...DEFAULT_DISH_IDS];
}

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        roundsPlayed: parsed.roundsPlayed || 0,
        bestScore: parsed.bestScore || 0,
        bestEatIQ: parsed.bestEatIQ || 0,
        votedId: parsed.votedId || null,
        selectedDishIds: sanitizeDishIds(parsed.selectedDishIds),
        recentRankCodes: Array.isArray(parsed.recentRankCodes) ? parsed.recentRankCodes.slice(-5) : [],
        unlockedRankCodes: Array.isArray(parsed.unlockedRankCodes) ? [...new Set(parsed.unlockedRankCodes)] : [],
      };
    }
  } catch {
    // Ignore storage issues
  }
  return {
    roundsPlayed: 0,
    bestScore: 0,
    bestEatIQ: 0,
    votedId: null,
    selectedDishIds: [...DEFAULT_DISH_IDS],
    recentRankCodes: [],
    unlockedRankCodes: [],
  };
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage issues
  }
}

function buildSessionDishes(ids = save.selectedDishIds) {
  const ordered = sanitizeDishIds(ids)
    .map((id) => ALL_DISHES.find((d) => d.id === id))
    .filter(Boolean);
  return assignTableSlots(ordered);
}

let save = loadSave();
let sessionDishes = buildSessionDishes();
let draftDishIds = [...save.selectedDishIds];
let orderNoticeText = "";
let state = createInitialState();
let rafId = null;
let lastFrameTime = 0;
let isPausedByVisibility = false;
let pendingModalTimer = null;
let pendingArmedSauceTimer = null;
let pendingAutoReturnTimer = null;
let pendingEnterToken = 0;
const sauceButtons = new Map();

function createInitialState() {
  return {
    phase: "ready", // "ready" | "playing" | "timeout_prompt" | "ended"
    elapsed: 0,
    timeLeft: GAME_CONFIG.durationSeconds ?? 45,
    overtimeUsed: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    heat: 0,
    feverLeft: 0,
    feverCount: 0,
    spicyAlertLeft: 0,
    spicyHoldFullLeft: 0,
    lastSpicyPuffMs: 0,
    colaTapHintLeft: 0,
    colaCharges: GAME_CONFIG.colaCharges ?? 3,
    // Curated seasoning state
    armedSauceId: null, // Selected while in Table View -> auto-pours when entering a dish!
    activeSauceId: null,
    activeSauceMult: 1,
    usedSauceIds: new Set(),
    triggeredComboBadges: new Set(),
    clearedOverlay: null, // { dishIndex, bites, quote, allCleared, shownAt }
    // Hold-to-stretch (Cold Noodle) & Hold-to-slurp (Squid) state
    holdingDish: false,
    holdPointerId: null,
    stretchProg: 0,
    lastStretchTick: 0,
    stretchBigBitOnDown: false,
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

function clearPendingArmedSauceTimer() {
  if (pendingArmedSauceTimer !== null) {
    clearTimeout(pendingArmedSauceTimer);
    pendingArmedSauceTimer = null;
  }
}

function clearPendingAutoReturnTimer() {
  if (pendingAutoReturnTimer !== null) {
    clearTimeout(pendingAutoReturnTimer);
    pendingAutoReturnTimer = null;
  }
}

function announceSauceStatus(msg) {
  if (sauceStatusEl) {
    sauceStatusEl.textContent = msg;
  }
}

// Build bottom curated seasoning toolbar (with Modern Web Guidance roving-tabindex fallback!)
function buildSauceDock() {
  if (!sauceDockEl) return;
  sauceDockEl.innerHTML = "";
  sauceButtons.clear();

  const items = [];
  SAUCES.forEach((sauce) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sauce-btn";
    btn.dataset.sauceId = sauce.id;
    btn.style.setProperty("--sauce-accent", sauce.accent);
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", `撒上${sauce.name}（${sauce.tag}）`);
    btn.title = `${sauce.name} · ${sauce.tag}`;
    btn.innerHTML = `
      <span class="sauce-pip" aria-hidden="true"></span>
      ${SAUCE_SVGS[sauce.id] || ""}
      <span class="sauce-name">${sauce.shortName}</span>
    `;

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.focus({ preventScroll: true });
      handleSauceTap(sauce, btn);
    });

    // Keyboard activation (Enter / Space triggers click with detail === 0)
    btn.addEventListener("click", (e) => {
      if (e.detail !== 0) return;
      e.stopPropagation();
      handleSauceTap(sauce, btn);
    });

    sauceDockEl.appendChild(btn);
    sauceButtons.set(sauce.id, btn);
    items.push(btn);
  });

  // Roving tabindex fallback ONLY when native focusgroup is unsupported
  if (!("focusGroup" in HTMLElement.prototype) && items.length > 0) {
    items.forEach((b, i) => (b.tabIndex = i === 0 ? 0 : -1));
    sauceDockEl.addEventListener("focusin", ({ target }) => {
      if (items.includes(target)) {
        items.forEach((b) => (b.tabIndex = b === target ? 0 : -1));
      }
    });
    sauceDockEl.addEventListener("keydown", (e) => {
      const idx = items.indexOf(document.activeElement);
      if (idx < 0) return;
      const rtl = getComputedStyle(sauceDockEl).direction === "rtl";
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + (rtl ? -1 : 1) + items.length) % items.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx + (rtl ? 1 : -1) + items.length) % items.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = items.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        items.forEach((b, i) => (b.tabIndex = i === nextIdx ? 0 : -1));
        items[nextIdx].focus();
      }
    });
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
  plateCountEl.textContent = `${engine.clearedCount}/${sessionDishes.length}`;
  timerEl.textContent = `${Math.ceil(state.timeLeft)}s`;
  timerEl.classList.toggle("urgent", state.timeLeft <= 10 && state.phase === "playing" && !state.clearedOverlay);

  const isFever = state.feverLeft > 0;
  const isHeatFull = !isFever && (state.heat >= 95 || state.spicyAlertLeft > 0);
  const heatRatio = Math.max(0, Math.min(1, state.heat / 100));
  heatFillEl.style.setProperty("--heat", String(isFever ? 1 : heatRatio));
  heatFillEl.classList.toggle("hot", !isFever && (isHeatFull || state.heat >= (GAME_CONFIG.superFeverThreshold ?? 72)));
  heatFillEl.classList.toggle("cool", isFever);
  heatLabelEl.textContent = isFever ? "冰爽" : isHeatFull ? "满辣!" : "油辣";
  heatLabelEl.classList.toggle("is-cool", isFever);
  heatLabelEl.classList.toggle("is-hot", !isFever && (isHeatFull || state.heat >= (GAME_CONFIG.superFeverThreshold ?? 72)));

  // 2. Close-Up Back Pill (`← 换一道菜`)
  const showBack = inCloseup && state.phase !== "ended";
  setToggleVisibility(backBtnEl, showBack);
  backBtnEl.tabIndex = showBack ? 0 : -1;

  // 3. Close-Up Minimalist Opening Dish Header (fades cleanly on first bite or first seasoning pour!)
  const hasDishActivity = Boolean(dishState && (dishState.started || (dishState.appliedSauces?.length || 0) > 0));
  const isUntouchedCloseup = Boolean(
    inCloseup &&
      dishState &&
      !hasDishActivity &&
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

  // 4. Slim Icy FEVER Top Badge & Heat / Overheat Alert Pill
  setToggleVisibility(feverBannerEl, isFever);
  if (isFever) {
    feverTimerEl.textContent = `${state.feverLeft.toFixed(1)}s`;
  }

  const hasCola = state.colaCharges > 0;
  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;
  const showHeatBanner =
    !isFever &&
    !isUntouchedCloseup &&
    state.phase !== "ended" &&
    (isHeatFull || (state.heat >= superThreshold && hasCola));
  if (heatBannerEl && heatBannerTextEl) {
    heatBannerEl.classList.toggle("is-full", isHeatFull);
    heatBannerTextEl.textContent = isHeatFull
      ? hasCola
        ? "🔥 辣度满格！可继续吃或长按冰可乐暴走"
        : "🔥 辣度满格！还能继续干饭（山楂/麻酱可缓辣）"
      : "🌶️ 油辣预警 · 可长按冰可乐解腻暴走！";
    setToggleVisibility(heatBannerEl, showHeatBanner);
  }

  // 5. Borderless Editorial Captions
  const hasAnyBite = engine.totalBites > 0 || engine.clearedCount > 0;
  const showTableCue = !inCloseup && !isFever && state.phase !== "ended" && !hasAnyBite;
  const showTableDimCue =
    !inCloseup && !isFever && state.phase !== "ended" && hasAnyBite && engine.clearedCount === 0;
  captionTableEl.classList.toggle("is-visible", showTableCue);
  captionTableEl.classList.toggle("is-dimmed", showTableDimCue);
  captionTableEl.setAttribute("aria-hidden", String(!showTableCue && !showTableDimCue));
  captionTableEl.textContent = engine.tableReady
    ? "轻点菜品开吃 · 下方调味随便撒"
    : "🍳 热菜陆续上桌中 · 稍候开炫";

  if (dishState) {
    guideMainEl.textContent = dishState.guideMain || MODE_GUIDE_MAIN[dishState.mode] || "点哪里，啃哪里";
    guideSubEl.textContent = dishState.closeupHint || "酥皮掉渣 · 满口留香";
  }
  setToggleVisibility(captionGuideEl, isUntouchedCloseup);

  const showClearedFinale = Boolean(inCloseup && state.clearedOverlay);
  if (state.clearedOverlay) {
    clearMainEl.textContent = `咬了 ${state.clearedOverlay.bites} 口，光盘了`;
    clearSubEl.textContent = state.clearedOverlay.quote || "酥香满口 · 粒米不剩";
    clearHintEl.textContent = state.clearedOverlay.allCleared
      ? `全桌${sessionDishes.length}道光盘达成 ✨`
      : "光盘 +1 · 返回餐桌";
  }
  setToggleVisibility(captionClearEl, showClearedFinale);

  // 6. Refined Bottom-Right Iced Cola Button & Floating Drink Callout
  const minHeatUrge = GAME_CONFIG.feverTriggerMinHeat ?? 35;
  const urgeCola = hasCola && !isFever && state.heat >= minHeatUrge && state.phase !== "ended";
  const superUrge = hasCola && !isFever && state.heat >= superThreshold && state.phase !== "ended";

  colaBtnEl.classList.toggle("urge", urgeCola || isHeatFull);
  colaBtnEl.classList.toggle("super-urge", superUrge || isHeatFull);
  colaBtnEl.disabled = !hasCola || state.phase === "ended";
  colaTagEl.textContent = !hasCola
    ? "已喝光"
    : isHeatFull
    ? "可长按暴走!"
    : superUrge
    ? "长按暴走!"
    : urgeCola
    ? "可长按解腻"
    : `长按解腻×${state.colaCharges}`;

  if (colaCalloutEl && colaCalloutTextEl) {
    const canShowCallout = hasCola && !isFever && !state.holdingCola && state.phase !== "ended";
    const showTapHint = canShowCallout && state.colaTapHintLeft > 0;
    const showCritical = canShowCallout && !showTapHint && isHeatFull;
    const showUrgent = canShowCallout && !showTapHint && !showCritical && state.heat >= superThreshold;
    const showMild = canShowCallout && !showTapHint && !showCritical && !showUrgent && state.heat >= minHeatUrge;
    const visible = showTapHint || showCritical || showUrgent || showMild;

    colaCalloutEl.classList.toggle("is-urgent", showTapHint || showUrgent);
    colaCalloutEl.classList.toggle("is-critical", showCritical);
    if (showTapHint) {
      colaCalloutTextEl.textContent = "🧊 按住半秒一口闷！";
    } else if (showCritical) {
      colaCalloutTextEl.textContent = "🔥 辣满了！可喝可乐暴走";
    } else if (showUrgent) {
      colaCalloutTextEl.textContent = "❄️ 可喝可乐触发暴走！";
    } else if (showMild) {
      colaCalloutTextEl.textContent = "🧊 可喝冰可乐解腻";
    }
    setToggleVisibility(colaCalloutEl, visible);
  }

  updateOrderButton();

  // 7. Bottom Curated Seasoning Toolbar States (aria-pressed + per-dish applied pips)
  const appliedSet = new Set(dishState?.appliedSauces || []);
  const selectedId = inCloseup && !state.clearedOverlay ? state.activeSauceId : state.armedSauceId;
  const disableSauces = state.phase === "ended" || state.phase === "timeout_prompt";
  sauceButtons.forEach((btn, id) => {
    btn.setAttribute("aria-pressed", String(selectedId === id));
    btn.classList.toggle("is-applied", inCloseup && appliedSet.has(id));
    btn.disabled = disableSauces;
  });
}

// === Session Lifecycle ===
function startSession() {
  pendingEnterToken += 1;
  clearPendingModalTimer();
  clearPendingArmedSauceTimer();
  clearPendingAutoReturnTimer();
  audio.stopSlurp();
  audio.stopStretch();
  audio.stopColaLoop();
  audio.stopDishAmbience();
  audio.setBgmMode("table");
  audio.stopSlurp();
  state = createInitialState();
  engine.resetVisuals();
  colaRingEl.style.setProperty("--p", "0");
  colaBtnEl.classList.remove("is-holding");
  canvas.style.cursor = "default";
  announceSauceStatus("");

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

// === Curated Seasonings: Table Arming, Close-Up Pouring & Hidden Viral Combos ===
function applySauceOnActiveDish(sauce) {
  if (engine.cameraMode !== "closeup" || engine.activeDishIndex < 0) return false;
  if (state.phase === "ended" || state.phase === "timeout_prompt" || state.clearedOverlay) return false;

  const dishIndex = engine.activeDishIndex;
  const dish = sessionDishes[dishIndex];
  const res = engine.applySauceToDish(dishIndex, sauce);
  if (!res) return false;

  state.activeSauceId = sauce.id;
  state.activeSauceMult = Math.max(state.activeSauceMult, sauce.scoreMult);
  state.usedSauceIds.add(sauce.id);

  // Instant flavor pour score + dish best-match bonus!
  const isBestMatch = Boolean(dish?.bestSauces?.includes(sauce.id));
  let pourBonus = res.wasAlreadyApplied ? 50 : 120;
  if (!res.wasAlreadyApplied && isBestMatch) pourBonus += 180;
  state.score += pourBonus;

  // Apply seasoning heat delta (cooling sauces like 老麻酱/跳跳糖 soothe heat; hot sauces gently build heat!)
  if (sauce.heatDelta < 0) {
    state.heat = Math.max(0, state.heat + sauce.heatDelta);
    engine.heat = state.heat;
  } else if (state.feverLeft <= 0) {
    const inGrace = state.elapsed < (GAME_CONFIG.gracePeriodSeconds ?? 8);
    addHeat(sauce.heatDelta * (inGrace ? 0.4 : 1));
  }

  // Check ALL newly satisfied Hidden Viral Combo Synergies (e.g. pair combo + 3-sauce master!)
  const newlyTriggered = [];
  for (const combo of SAUCE_COMBOS) {
    if (res.triggeredCombos.has(combo.id)) continue;
    const reqOk = combo.requires ? combo.requires.every((id) => res.appliedIds.includes(id)) : false;
    const minOk = combo.minUnique ? res.appliedCount >= combo.minUnique : false;
    if (reqOk || minOk) {
      res.triggeredCombos.add(combo.id);
      state.score += combo.bonus;
      state.triggeredComboBadges.add(combo.badge);
      newlyTriggered.push(combo);
    }
  }

  const cl = dish?.closeupLayout || { cx: 236, cy: 444 };
  if (newlyTriggered.length > 0) {
    audio.playSauceCombo();
    const lead = newlyTriggered[newlyTriggered.length - 1];
    engine.addSfxPopup(lead.title, cl.cx, cl.cy - 108, lead.color, 27, lead.sub);
    if (newlyTriggered.length > 1) {
      const first = newlyTriggered[0];
      engine.addSfxPopup(first.title, cl.cx - 12, cl.cy - 54, first.color, 22, first.sub);
    }
    announceSauceStatus(`触发隐藏组合：${newlyTriggered.map((c) => c.title).join(" + ")}`);
  } else {
    const note = isBestMatch && !res.wasAlreadyApplied
      ? `✨ 绝配！+${pourBonus}`
      : sauce.pourNotes[Math.floor(Math.random() * sauce.pourNotes.length)];
    engine.addSfxPopup(sauce.sfxWord, cl.cx, cl.cy - 98, sauce.highlight || "#ffe066", 24, note);
    announceSauceStatus(`已撒上${sauce.name}，${note}`);
  }

  syncUi();
  return true;
}

function handleSauceTap(sauce, btnEl) {
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;
  ensureStartedOnFirstInput();

  if (btnEl) {
    btnEl.classList.remove("pop");
    void btnEl.offsetWidth;
    btnEl.classList.add("pop");
  }

  audio.playSauceSplash(sauce.id);

  // If currently in Close-Up on an uneaten dish -> pour immediately onto the dish!
  if (engine.cameraMode === "closeup" && engine.activeDishIndex >= 0 && !state.clearedOverlay) {
    applySauceOnActiveDish(sauce);
    return;
  }

  // Otherwise (Table View or cleared overlay) -> arm seasoning so it auto-pours on the next dish!
  state.armedSauceId = sauce.id;
  state.usedSauceIds.add(sauce.id);
  engine.triggerTableSauceArmVisual(sauce);
  announceSauceStatus(`已备好${sauce.name}，点选任意菜品即可自动撒料`);
  syncUi();
}

// === Heat, Precision Timing & 5-Mode Biting ===
function addHeat(delta) {
  if (state.feverLeft > 0) return;
  const prevHeat = state.heat;
  state.heat = Math.max(0, Math.min(100, state.heat + delta));
  engine.heat = state.heat;

  // Non-blocking full-heat feedback: players can keep eating to clean all plates without drinking cola
  if (prevHeat < 100 && state.heat >= 100) {
    state.heat = 100;
    state.spicyHoldFullLeft = 0.75;
    state.spicyAlertLeft = 2.6;
    engine.heat = 100;
    const now = performance.now();
    if (now - state.lastSpicyPuffMs >= 4000) {
      state.lastSpicyPuffMs = now;
      audio.playSpicyPuff();
      engine.triggerSpicyPuff();
    }
  }
}

function executeDishBite(clientX, clientY, { bonusMult = 1, customWord = null, autoTarget = false, skipAudio = false, forcePerfect = null } = {}) {
  if (state.phase !== "playing" && state.phase !== "ready") return null;
  if (engine.cameraMode !== "closeup" || engine.activeDishIndex < 0) return null;

  ensureStartedOnFirstInput();
  const dishIndex = engine.activeDishIndex;
  const dish = sessionDishes[dishIndex];
  const ds = engine.getDishState(dishIndex);
  if (!dish || !ds || ds.cleared) return null;

  const isFever = state.feverLeft > 0;
  const inGrace = state.elapsed < (GAME_CONFIG.gracePeriodSeconds ?? 8);
  const isPerfect =
    forcePerfect !== null
      ? Boolean(forcePerfect)
      : dish.mode === "stretch" || dish.mode === "slurp"
      ? false
      : engine.isInGoldSweetSpot();

  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);

  const heatBonus = 1 + (state.heat / 100) * 0.9;
  const perfectMult = isPerfect ? GAME_CONFIG.goldBigBiteScoreMult : 1;
  const feverMult = isFever ? 1.8 : 1;
  const sauceMult = ds.appliedSauces && ds.appliedSauces.length > 0 ? Math.max(1, state.activeSauceMult) : 1;
  const totalGain = Math.round(dish.baseScore * heatBonus * perfectMult * feverMult * sauceMult * bonusMult);

  const scaleMult = isFever ? 1.62 : isPerfect ? 1.62 : bonusMult >= 1.8 ? 1.56 : bonusMult > 1.1 ? 1.16 : 0.94;

  const sfxWord =
    customWord ||
    (isFever
      ? "冰爽大吃一口!!"
      : isPerfect
      ? dish.mode === "crystal"
        ? "一口两颗!!"
        : "大吃一口!!"
      : dish.sfxWords[ds.bites % dish.sfxWords.length]);

  const biteRes = autoTarget
    ? engine.biteAutoTarget(dishIndex, { isFever, scaleMult, isPerfect, sfxWord, scoreGain: totalGain })
    : engine.biteAt(clientX, clientY, { isFever, scaleMult, isPerfect, sfxWord, scoreGain: totalGain });

  if (!biteRes || !biteRes.hit) return null;

  state.score += totalGain + (biteRes.justCleared ? 320 : 0);

  // Play dish-matched seamless real-recording ASMR eating audio (Tanghulu preserves crystal crack!)
  if (!skipAudio) {
    if (dish.soundType === "crystal") {
      audio.playCrystalCrack(biteRes.bitesOnDish - 1, biteRes.justCleared);
    } else if (dish.soundType === "skewer") {
      audio.playSkewerStrip(state.combo, isPerfect, isFever);
      if (biteRes.skewerExposed) setTimeout(() => audio.playSkewerClink(), 160);
    } else if (dish.soundType === "juicy") {
      audio.playJuicyBite(state.combo, isPerfect, isFever);
    } else if (dish.soundType === "chewy") {
      audio.playChewyBite(state.combo, isPerfect, isFever);
    } else if (dish.soundType === "slurp") {
      // Opening golden-arc big bite gets crisp juicy bite accent; tap fallback also bites lightly
      if (isPerfect || !state.holdingDish) audio.playJuicyBite(state.combo, isPerfect, isFever);
    } else {
      audio.playCrunch(state.combo, isPerfect, isFever);
    }
  } else if (biteRes.skewerExposed) {
    setTimeout(() => audio.playSkewerClink(), 160);
  }

  if (isPerfect) {
    engine.triggerCoincidenceFlash();
    engine.repositionTargetAngle(dishIndex);
  }

  // Update heat (gentle unhurried pace; cold tanghulu cools grease!)
  if (dish.heatPerBite < 0) {
    state.heat = Math.max(0, state.heat + dish.heatPerBite);
    engine.heat = state.heat;
  } else if (!isFever) {
    addHeat(dish.heatPerBite * (inGrace ? 0.35 : 0.85));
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
  audio.stopStretch();
  audio.stopDishAmbience();
  audio.setBgmMode("table");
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
    quote: dishState?.finishQuote || sessionDishes[biteRes.dishIndex]?.finishQuote || "酥香满口 · 光盘达成",
    allCleared: false,
    shownAt: performance.now(),
  };

  clearPendingAutoReturnTimer();
  pendingAutoReturnTimer = setTimeout(() => {
    pendingAutoReturnTimer = null;
    if (
      state.phase === "playing" &&
      state.clearedOverlay &&
      !state.clearedOverlay.allCleared &&
      engine.cameraMode === "closeup"
    ) {
      returnFromCloseup();
    }
  }, 1450);
}

function handleAllCleared(biteRes) {
  clearPendingAutoReturnTimer();
  audio.stopSlurp();
  audio.stopStretch();
  audio.stopDishAmbience();
  audio.setBgmMode("table");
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

  const timeBonus = Math.round(state.timeLeft * 35);
  state.score += timeBonus;
  state.lastClearedAll = true;
  state.lastTimeBonus = timeBonus;

  state.clearedOverlay = {
    dishIndex: biteRes.dishIndex,
    bites: biteRes.bitesOnDish ?? dishState?.bites ?? 1,
    quote: dishState?.finishQuote || sessionDishes[biteRes.dishIndex]?.finishQuote || "满桌硬菜 · 全部光盘",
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
  }, 1650);
}

function returnFromCloseup() {
  pendingEnterToken += 1;
  if (engine.cameraMode !== "closeup") return;
  if (state.phase === "ended" || state.phase === "timeout_prompt") return;

  clearPendingArmedSauceTimer();
  clearPendingAutoReturnTimer();
  audio.stopSlurp();
  audio.stopStretch();
  audio.stopDishAmbience();
  audio.setBgmMode("table");
  state.clearedOverlay = null;
  state.activeSauceId = null;
  state.activeSauceMult = 1;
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

function enterDishCloseup(dishIndex) {
  const readyDs = engine.ensureDishState(dishIndex);
  if (!readyDs) {
    const dish = sessionDishes[dishIndex];
    if (!dish) return false;
    const token = ++pendingEnterToken;
    engine.addSfxPopup(`🍳 ${dish.shortName}马上上桌...`, 270, 320, "#ffe294", 19);
    engine.prepareDish(dishIndex).then((ds) => {
      if (
        token !== pendingEnterToken ||
        !ds ||
        engine.cameraMode !== "table" ||
        state.phase === "ended" ||
        state.phase === "timeout_prompt"
      ) {
        return;
      }
      enterDishCloseup(dishIndex);
    });
    return false;
  }

  pendingEnterToken += 1;
  const entered = engine.enterCloseup(dishIndex, { allowCleared: false });
  if (!entered) return false;

  audio.playCameraZoom(true);
  const enteredDish = sessionDishes[dishIndex];
  if (enteredDish) {
    audio.startDishAmbience(enteredDish.id, Boolean(enteredDish.isCold));
  }
  audio.setBgmMode("closeup");
  const dsEntered = engine.getDishState(dishIndex);
  if (dsEntered?.appliedSauces?.length > 0) {
    const lastId = dsEntered.appliedSauces[dsEntered.appliedSauces.length - 1];
    const maxMult = dsEntered.appliedSauces.reduce((acc, id) => {
      const s = SAUCES.find((item) => item.id === id);
      return Math.max(acc, s?.scoreMult || 1);
    }, 1);
    state.activeSauceId = lastId;
    state.activeSauceMult = maxMult;
  } else {
    state.activeSauceId = null;
    state.activeSauceMult = 1;
  }

  if (state.armedSauceId) {
    const armedSauce = SAUCES.find((s) => s.id === state.armedSauceId);
    state.armedSauceId = null;
    clearPendingArmedSauceTimer();
    if (armedSauce) {
      pendingArmedSauceTimer = setTimeout(() => {
        pendingArmedSauceTimer = null;
        if (engine.cameraMode === "closeup" && engine.activeDishIndex === dishIndex && !state.clearedOverlay) {
          audio.playSauceSplash(armedSauce.id);
          applySauceOnActiveDish(armedSauce);
        }
      }, 240);
    }
  }
  syncUi();
  return true;
}

function updateOrderButton() {
  if (!orderBtnEl) return;
  const specialCount = save.selectedDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
  orderBtnEl.textContent = specialCount > 0 ? `📋 已加菜×${specialCount}` : "📋 点菜";
  orderBtnEl.classList.toggle("active", specialCount > 0);
}

function renderOrderDialog() {
  if (!orderSpecialListEl || !orderBaseListEl || !orderSummaryEl) return;
  const specialCount = draftDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
  orderSummaryEl.textContent =
    orderNoticeText || `已选 ${draftDishIds.length}/6 道 · 含 ${specialCount} 道招牌加菜`;

  const renderGroup = (container, list, isSpecial) => {
    container.innerHTML = "";
    list.forEach((dish) => {
      const selected = draftDishIds.includes(dish.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = `order-card${selected ? " is-selected" : ""}${isSpecial ? " is-special" : ""}`;
      card.setAttribute("aria-pressed", String(selected));
      card.innerHTML = `
        <span class="order-card-badge">${selected ? "✓" : "+"}</span>
        <span class="order-card-icon" aria-hidden="true">${dish.icon || "🍽️"}</span>
        <span class="order-card-name">${dish.shortName}</span>
        <span class="order-card-tag">${dish.playTag || dish.shortTag || ""}</span>
      `;
      card.addEventListener("click", () => {
        audio.playSoftClick();
        orderNoticeText = "";
        const idx = draftDishIds.indexOf(dish.id);
        if (idx >= 0) {
          if (draftDishIds.length <= 1) {
            orderNoticeText = "至少保留 1 道菜在桌上喔～";
          } else {
            draftDishIds.splice(idx, 1);
          }
        } else if (draftDishIds.length >= 6) {
          orderNoticeText = "最多同桌摆 6 道菜，先取消一道再换～";
        } else {
          draftDishIds.push(dish.id);
        }
        renderOrderDialog();
      });
      container.appendChild(card);
    });
  };

  renderGroup(orderSpecialListEl, ORDERABLE_DISHES, true);
  renderGroup(orderBaseListEl, DISHES, false);
}

function applySelectedMenu(newIds) {
  save.selectedDishIds = sanitizeDishIds(newIds);
  writeSave(save);
  sessionDishes = buildSessionDishes(save.selectedDishIds);
  engine.setDishes(sessionDishes);
  updateOrderButton();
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
  state.spicyAlertLeft = 0;
  state.spicyHoldFullLeft = 0;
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

  // Single-dish clean-plate finale -> auto-returns to Table Overview; tap skips early!
  if (state.clearedOverlay) {
    if (performance.now() - state.clearedOverlay.shownAt >= 180) {
      returnFromCloseup();
    }
    return;
  }

  // Table Overview: tap any uneaten dish to zoom in; after clearing >=1 dish,
  // missing a dish automatically serves a random remaining dish!
  if (engine.cameraMode === "table") {
    const hit = engine.hitTestTableDish(e.clientX, e.clientY);
    if (hit && !hit.cleared) {
      enterDishCloseup(hit.index);
    } else if (engine.clearedCount > 0) {
      const uneaten = engine.getAllDishStates().filter((d) => !d.cleared);
      if (uneaten.length > 0) {
        const pick = uneaten[Math.floor(Math.random() * uneaten.length)];
        enterDishCloseup(pick.index);
        engine.addSfxPopup(`🎲 随机上菜 · ${pick.shortName}`, 270, 290, "#ffe066", 20);
      }
    }
    return;
  }

  // Close-Up View: dispatch by dish's dedicated jq gesture mode!
  if (engine.cameraMode === "closeup") {
    const dish = sessionDishes[engine.activeDishIndex];
    if (!dish) return;

    // Mode: Cold Noodle Hold-to-Stretch Golden Cheese!
    if (dish.mode === "stretch") {
      const hitGold = engine.isInGoldSweetSpot();
      state.stretchBigBitOnDown = hitGold;
      if (hitGold) {
        executeDishBite(e.clientX, e.clientY, { forcePerfect: true, customWord: "大吃一口!!" });
      }
      if (!state.clearedOverlay && !engine.getDishState(engine.activeDishIndex)?.cleared) {
        state.holdingDish = true;
        state.holdPointerId = e.pointerId;
        state.stretchProg = 0;
        state.lastStretchTick = 0;
        engine.isHoldingStretch = true;
        engine.stretchProgress = 0;
        audio.startStretch();
      }
      syncUi();
      return;
    }

    // Mode: Garlic Squid & Luosifen Continuous Hold-to-Slurp!
    if (dish.mode === "slurp") {
      const hitGold = engine.isInGoldSweetSpot();
      executeDishBite(e.clientX, e.clientY, {
        forcePerfect: hitGold,
        skipAudio: !hitGold,
        customWord: hitGold ? "大吃一口!!" : null,
      });
      if (!state.clearedOverlay && !engine.getDishState(engine.activeDishIndex)?.cleared) {
        state.holdingDish = true;
        state.holdPointerId = e.pointerId;
        state.slurpAccumSec = 0;
        engine.isHoldingSlurp = true;
        audio.startSlurp();
      }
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

  const dish = sessionDishes[engine.activeDishIndex];
  if (dish?.mode === "stretch") {
    const p = state.stretchProg;
    const hadBigBiteOnDown = state.stretchBigBitOnDown;
    state.stretchBigBitOnDown = false;
    engine.isHoldingStretch = false;
    engine.stretchProgress = 0;
    state.stretchProg = 0;

    if (engine.cameraMode === "closeup" && !state.clearedOverlay && state.phase === "playing") {
      if (!(hadBigBiteOnDown && p < 0.22)) {
        const isGold = p >= 0.54 && p <= 0.94;
        audio.playCheeseSnap(isGold);
        executeDishBite(0, 0, {
          autoTarget: true,
          skipAudio: true,
          bonusMult: isGold ? 2.0 : p > 0.25 ? 1.25 : 1.0,
          customWord: isGold ? "拉丝暴击!! ×2" : p > 0.25 ? "浓郁拉丝!" : "咬一口!",
        });
      }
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

  const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.95;
  const releasedEarly =
    state.colaHoldSec > 0 && state.colaHoldSec < holdTarget && state.colaCharges > 0 && state.phase === "playing";
  if (releasedEarly) {
    state.colaTapHintLeft = 1.6;
  }

  audio.stopColaLoop();
  state.holdingCola = false;
  state.colaPointerId = null;
  state.colaHoldSec = 0;
  state.colaGulpStep = 0;
  colaBtnEl.classList.remove("is-holding");
  engine.isHoldingCola = false;
  engine.colaDrinkProgress = 0;
  colaRingEl.style.setProperty("--p", "0");
  syncUi();
}

window.addEventListener("pointerup", releaseColaHold);
window.addEventListener("pointercancel", releaseColaHold);

// === Native Modal Dialog 1: Zero-Waste Timeout Pack / Overtime ===
function openTimeoutModal() {
  clearPendingAutoReturnTimer();
  audio.stopSlurp();
  audio.stopStretch();
  audio.stopDishAmbience();
  audio.setBgmMode("table");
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

  const remaining = Math.max(1, sessionDishes.length - engine.clearedCount);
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

// === Native Modal Dialog 2: Settlement Card & Real Next-Round Ordering ===
function updateReplayButtonLabel() {
  if (!resReplayBtnEl) return;
  const specialCount = save.selectedDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
  resReplayBtnEl.textContent =
    specialCount > 0 ? `🔥 带已点 ${specialCount} 道加菜再来一桌` : "🔥 再来一桌";
}

function renderTeaserGrid() {
  const teaserGrid = $("#teaser-grid");
  teaserGrid.innerHTML = "";
  NEXT_EPISODES.forEach((ep) => {
    const ordered = save.selectedDishIds.includes(ep.id);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `teaser-card ${ordered ? "voted" : ""}`;
    card.setAttribute("aria-pressed", String(ordered));
    card.innerHTML = `
      <span class="teaser-lock">${ordered ? "✅ 已点上桌" : "➕ 下局加菜"}</span>
      <span class="teaser-icon" aria-hidden="true">${ep.icon}</span>
      <span class="teaser-name">${ep.name}</span>
      <span class="teaser-votes">${(ep.votes + (ordered ? 1 : 0)).toLocaleString("zh-CN")} 人已点</span>
    `;
    card.addEventListener("click", () => {
      const next = [...save.selectedDishIds];
      const idx = next.indexOf(ep.id);
      if (idx >= 0) {
        if (next.length > 1) {
          next.splice(idx, 1);
          const restore = DEFAULT_DISH_IDS.find((id) => !next.includes(id));
          if (restore && next.length < 6) next.push(restore);
        }
      } else {
        if (next.length >= 6) {
          let swapIdx = -1;
          for (let i = next.length - 1; i >= 0; i--) {
            if (!SPECIAL_DISH_IDS.has(next[i])) {
              swapIdx = i;
              break;
            }
          }
          if (swapIdx >= 0) next.splice(swapIdx, 1);
        }
        next.push(ep.id);
      }
      save.selectedDishIds = sanitizeDishIds(next);
      save.votedId = ep.id;
      writeSave(save);
      audio.playSoftClick();
      updateOrderButton();
      updateReplayButtonLabel();
      renderTeaserGrid();
    });
    teaserGrid.appendChild(card);
  });
  updateReplayButtonLabel();
}

function pickEatingArchetype(iq, ctx, recentCodes = [], unlockedCodes = []) {
  const {
    totalBites,
    clearedCount,
    totalDishes,
    clearedAll,
    elapsed,
    avgPerBite,
    maxCombo,
    feverCount,
    usedSauceIds,
    triggeredComboCount,
    eatenDishIds,
  } = ctx;

  const bitesPerSec = totalBites / Math.max(2, elapsed || 1);
  const clearRatio = clearedCount / Math.max(1, totalDishes || 1);
  const weirdSauceCount = ["houttuynia", "suansun", "wasabi", "poprocks"].filter((id) =>
    usedSauceIds.has(id)
  ).length;
  const unlockedSet = new Set(unlockedCodes);

  // Build candidate pool with wide overlapping score bands + play-style affinity + generous randomness + anti-repeat!
  const candidates = [];
  for (const rank of EATING_IQ_RANKS) {
    const minIQ = rank.minIQ ?? 0;
    const maxIQ = rank.maxIQ ?? 100;
    if (iq < minIQ || iq > maxIQ) continue;

    // Generous stochastic base so even similar rounds feel like opening a fresh blind-box card
    let weight = 1.0 + Math.random() * 1.45;

    // Gentle proximity nudge toward idealIQ (never monopolizing one tier!)
    const dist = Math.abs(iq - (rank.idealIQ ?? (minIQ + maxIQ) * 0.5));
    weight += Math.max(0, 0.55 - dist / 52);

    // Play-style flavor affinities (make the drawn card hilariously spot-on!)
    switch (rank.code) {
      case "NIAW":
        if (totalBites <= 16) weight += 1.2;
        if (bitesPerSec < 0.75) weight += 0.9;
        break;
      case "FADZ":
        if (!clearedAll) weight += 0.8;
        if (usedSauceIds.size <= 1) weight += 0.7;
        break;
      case "CUIP":
        if (eatenDishIds.has("chicken") || eatenDishIds.has("tanghulu")) weight += 1.1;
        break;
      case "TANS":
        if (eatenDishIds.has("coldnoodle") || eatenDishIds.has("pizza") || eatenDishIds.has("luosifen")) {
          weight += 1.2;
        }
        break;
      case "YESH":
        if (
          eatenDishIds.has("skewers") ||
          eatenDishIds.has("squid") ||
          eatenDishIds.has("crayfish") ||
          eatenDishIds.has("hotpot")
        ) {
          weight += 1.2;
        }
        break;
      case "XIEX":
        if (weirdSauceCount >= 2) weight += 1.4;
        if (triggeredComboCount > 0) weight += 1.1;
        break;
      case "XUAN":
        if (totalBites >= 24 || bitesPerSec >= 1.15) weight += 1.25;
        if (maxCombo >= 15) weight += 0.6;
        break;
      case "LOCH":
        if (feverCount >= 1) weight += 0.9;
        if (avgPerBite >= 420) weight += 0.65;
        break;
      case "GANF":
        if (clearedAll || clearRatio >= 0.75) weight += 1.25;
        break;
      case "TAOT":
        if (clearedAll && iq >= 80) weight += 1.45;
        else if (iq >= 86) weight += 0.85;
        break;
    }

    // Collector's luck: favor cards the player hasn't seen yet!
    if (!unlockedSet.has(rank.code)) {
      weight *= 1.5;
    }

    // Strong anti-repeat decay across the last 5 rounds so back-to-back duplicates almost never happen
    const lastIdx = recentCodes.lastIndexOf(rank.code);
    if (lastIdx >= 0) {
      const ago = recentCodes.length - 1 - lastIdx; // 0 = immediately last round
      if (ago === 0) weight *= 0.03;
      else if (ago <= 2) weight *= 0.16;
      else weight *= 0.42;
    }

    candidates.push({ rank, weight: Math.max(0.01, weight) });
  }

  if (candidates.length === 0) {
    return EATING_IQ_RANKS[Math.floor(Math.random() * EATING_IQ_RANKS.length)];
  }

  const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
  let r = Math.random() * totalWeight;
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) return c.rank;
  }
  return candidates[candidates.length - 1].rank;
}

function computeEatingIQ(score, totalBites, clearedCount, clearedAll = false) {
  if (totalBites <= 0 && score <= 0) {
    return { iq: 0, avgPerBite: 0, rank: EATING_IQ_RANKS[0] };
  }
  const totalDishes = Math.max(1, sessionDishes.length);
  const avgPerBite = totalBites > 0 ? score / totalBites : 0;

  // Wider, smoother spread from 8..100 (prevents clustering everyone into 80..89!)
  const scorePart = 46 * Math.min(1, Math.pow(Math.max(0, score) / 30000, 0.90));
  const perBitePart = 27 * Math.min(1, avgPerBite / 920);
  const clearPart = 19 * Math.min(1, clearedCount / totalDishes);
  const flairPart = Math.min(
    8,
    state.usedSauceIds.size * 1.4 + state.feverCount * 1.8 + state.triggeredComboBadges.size * 1.5
  );
  const jitter = Math.round((Math.random() - 0.5) * 6); // Organic ±3 taste variance

  const iq = Math.max(8, Math.min(100, Math.round(scorePart + perBitePart + clearPart + flairPart + jitter)));

  const eatenDishIds = new Set(
    engine
      .getAllDishStates()
      .filter((d) => d && (d.cleared || d.bites > 0))
      .map((d) => d.id)
  );

  const rank = pickEatingArchetype(
    iq,
    {
      totalBites,
      clearedCount,
      totalDishes,
      clearedAll,
      elapsed: state.elapsed,
      avgPerBite,
      maxCombo: state.maxCombo,
      feverCount: state.feverCount,
      usedSauceIds: state.usedSauceIds,
      triggeredComboCount: state.triggeredComboBadges.size,
      eatenDishIds,
    },
    save.recentRankCodes || [],
    save.unlockedRankCodes || []
  );

  return { iq, avgPerBite: Math.round(avgPerBite), rank };
}

function openResultModal(clearedAll, timeBonus) {
  const finalScore = Math.floor(state.score);
  const iqRes = computeEatingIQ(finalScore, engine.totalBites, engine.clearedCount, clearedAll);

  save.roundsPlayed += 1;
  save.bestScore = Math.max(save.bestScore || 0, finalScore);
  save.bestEatIQ = Math.max(save.bestEatIQ || 0, iqRes.iq);
  save.recentRankCodes = [...(save.recentRankCodes || []), iqRes.rank.code].slice(-5);
  save.unlockedRankCodes = [...new Set([...(save.unlockedRankCodes || []), iqRes.rank.code])];
  writeSave(save);

  const beatPct = iqRes.iq === 0 ? 12 : Math.min(99, Math.max(35, Math.round(28 + iqRes.iq * 0.71)));

  $("#res-heading").textContent = clearedAll ? "✨ 全桌光盘大胜利！" : "📦 温馨打包 · 粒米不浪费";
  $("#res-beat").textContent = `吃商 ${iqRes.iq} 分 · 超过 ${beatPct}% 深夜干饭党`;
  $("#res-iq-score").textContent = String(iqRes.iq);
  $("#res-type").textContent = iqRes.rank.type;
  $("#res-code").textContent = iqRes.rank.code;
  $("#res-line-1").textContent = iqRes.rank.lines[0];
  $("#res-line-2").textContent = iqRes.rank.lines[1];
  $("#res-score").textContent = finalScore.toLocaleString("zh-CN");
  $("#res-plates").textContent = `${engine.clearedCount}/${sessionDishes.length} 盘`;
  $("#res-bites").textContent = `${engine.totalBites} 口`;
  $("#res-time-bonus").textContent =
    timeBonus > 0
      ? `含极速光盘加分 +${timeBonus.toLocaleString("zh-CN")} · 最高吃商 ${save.bestEatIQ} 分`
      : `最佳战绩：${save.bestScore.toLocaleString("zh-CN")} · 最高吃商 ${save.bestEatIQ} 分`;

  const badgeRow = $("#res-badges");
  badgeRow.innerHTML = "";
  const earned = [];
  if (clearedAll) earned.push({ text: `🍽️ ${sessionDishes.length}道硬菜全光盘`, cool: false });
  if (clearedAll && state.timeLeft >= 12) earned.push({ text: "⚡ 极速清桌达人", cool: false });
  if (state.feverCount >= 2) earned.push({ text: "❄️ 冰爽解腻大师", cool: true });
  if (engine.skewerTowerCount > 0) earned.push({ text: `🍡 签子塔 ×${engine.skewerTowerCount}`, cool: false });
  if (state.usedSauceIds.has("houttuynia")) earned.push({ text: "🌿 云贵川DNA觉醒", cool: false });
  if (state.usedSauceIds.size >= SAUCES.length) earned.push({ text: "🎨 五味全能食神", cool: true });
  state.triggeredComboBadges.forEach((badge) => earned.push({ text: badge, cool: false }));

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
  sessionDishes = buildSessionDishes(save.selectedDishIds);
  engine.setDishes(sessionDishes);
  startSession();
});

// === Free Dish Ordering Dialog (#order-dialog) ===
if (orderBtnEl && orderDialog) {
  orderBtnEl.addEventListener("click", () => {
    audio.unlock();
    audio.playSoftClick();
    draftDishIds = [...save.selectedDishIds];
    orderNoticeText = "";
    renderOrderDialog();
    if (!orderDialog.open) orderDialog.showModal();
  });
}

if (resetMenuBtnEl) {
  resetMenuBtnEl.addEventListener("click", () => {
    audio.playSoftClick();
    draftDishIds = [...DEFAULT_DISH_IDS];
    orderNoticeText = "已恢复默认 6 道经典菜～";
    renderOrderDialog();
  });
}

if (orderDialog) {
  orderDialog.addEventListener("close", () => {
    const action = orderDialog.returnValue;
    orderDialog.returnValue = "";
    if (action === "serve") {
      applySelectedMenu(draftDishIds);
      startSession();
    }
  });
}

// === Compact Sound Toggle Toolbar ===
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
    if (state.spicyAlertLeft > 0) {
      state.spicyAlertLeft = Math.max(0, state.spicyAlertLeft - dt);
    }
    if (state.colaTapHintLeft > 0) {
      state.colaTapHintLeft = Math.max(0, state.colaTapHintLeft - dt);
    }
    if (state.spicyHoldFullLeft > 0) {
      state.spicyHoldFullLeft = Math.max(0, state.spicyHoldFullLeft - dt);
      if (state.spicyHoldFullLeft === 0 && state.feverLeft <= 0 && state.heat > 86) {
        state.heat = 86;
        engine.heat = state.heat;
      }
    }

    // FEVER timer or gentle natural heat decay
    if (state.feverLeft > 0) {
      state.feverLeft = Math.max(0, state.feverLeft - dt);
      engine.feverTimeLeft = state.feverLeft;
    } else {
      state.heat = Math.max(0, state.heat - dt * 1.4);
      engine.heat = state.heat;
    }

    // Active Hold: Cold Noodle / Pizza Cheese Stretch (continuous silky elastic swell)
    const activeDish = engine.cameraMode === "closeup" && engine.activeDishIndex >= 0 ? sessionDishes[engine.activeDishIndex] : null;
    if (state.holdingDish && activeDish?.mode === "stretch" && !state.clearedOverlay) {
      const stretchSpeed = 0.56;
      state.stretchProg = Math.min(1, state.stretchProg + dt * stretchSpeed);
      engine.stretchProgress = state.stretchProg;
      audio.updateStretch(state.stretchProg);
      if (state.stretchProg >= 1) {
        releaseDishHold(null);
      }
    }

    // Active Hold: Garlic Squid & Luosifen Continuous Slurp (relaxed pace)
    if (state.holdingDish && activeDish?.mode === "slurp" && !state.clearedOverlay) {
      const interval = state.feverLeft > 0 ? 0.30 : 0.42;
      state.slurpAccumSec += dt;
      if (state.slurpAccumSec >= interval) {
        state.slurpAccumSec -= interval;
        executeDishBite(0, 0, {
          autoTarget: true,
          skipAudio: true,
          bonusMult: 1.0,
        });
      }
    }

    // Active Hold: Iced Cola Gulp (~0.95s triggers FEVER!)
    if (state.holdingCola && state.colaCharges > 0) {
      state.colaHoldSec += dt;
      const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.95;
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
  audio.stopStretch();
  audio.stopDishAmbience();
  audio.pauseBgm();
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function resumeLoop() {
  if (!isPausedByVisibility) return;
  isPausedByVisibility = false;
  lastFrameTime = 0;
  audio.resumeBgm();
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

function init() {
  buildSauceDock();
  engine.setDishes(sessionDishes);
  updateOrderButton();
  startSession();
  rafId = requestAnimationFrame(tick);

  engine.loadInitialAssets(sessionDishes).then(() => {
    audio.preload();
    syncUi();
  });
}

init();
