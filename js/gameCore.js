// Shared Game Core for 《快乐解馋小猪猪：深夜性感了吃壕点》
// Unifies FeastEngine, round state, 5-mode biting, seasonings & hidden combos,
// iced cola FEVER, Eating IQ diagnosis, free ordering, and dy cloud archive.
// Shared cleanly by both scenes/feed.js (single-tap preview) and scenes/detail.js (full experience).

import {
  ALL_DISHES,
  DISHES,
  ORDERABLE_DISHES,
  SAUCES,
  SAUCE_COMBOS,
  GAME_CONFIG,
  EATING_IQ_RANKS,
  NEXT_EPISODES,
  assignTableSlots,
} from "../data/gameData.js";
import { createCloudProgress } from "../cloud-progress.js";
import { audio } from "./audio.js";
import { FeastEngine, LOGICAL_W, LOGICAL_H } from "./engine.js";

export const DEFAULT_DISH_IDS = DISHES.map((d) => d.id);
export const SPECIAL_DISH_IDS = new Set(ORDERABLE_DISHES.map((d) => d.id));
export const VALID_DISH_IDS = new Set(ALL_DISHES.map((d) => d.id));
export { ALL_DISHES, DISHES, ORDERABLE_DISHES, SAUCES, SAUCE_COMBOS, GAME_CONFIG, NEXT_EPISODES, LOGICAL_W, LOGICAL_H };

export const MODE_GUIDE_MAIN = {
  bite: "金点重合 · 大吃一口开炫",
  skewer: "金点重合 · 大口撸串飞签",
  stretch: "长按拉丝 · 金区松手暴击",
  slurp: "长按屏幕 · 疯狂吸溜粉丝",
  crystal: "高频狂点 · 玻璃脆冲刺！",
};

export function sanitizeDishIds(ids) {
  if (!Array.isArray(ids)) return [...DEFAULT_DISH_IDS];
  const filtered = [...new Set(ids.filter((id) => VALID_DISH_IDS.has(id)))].slice(0, 6);
  return filtered.length > 0 ? filtered : [...DEFAULT_DISH_IDS];
}

export function buildSessionDishes(ids) {
  const ordered = sanitizeDishIds(ids)
    .map((id) => ALL_DISHES.find((d) => d.id === id))
    .filter(Boolean);
  return assignTableSlots(ordered);
}

export function createGameCore(canvas, onStateChange) {
  const save = {
    roundsPlayed: 0,
    bestScore: 0,
    bestEatIQ: 0,
    votedId: null,
    selectedDishIds: [...DEFAULT_DISH_IDS],
    recentRankCodes: [],
    unlockedRankCodes: [],
  };

  let sessionDishes = buildSessionDishes(save.selectedDishIds);
  const engine = new FeastEngine(canvas, { manageCanvasSize: false });
  engine.setDishes(sessionDishes);

  const cloud = createCloudProgress(
    () => ({
      roundsPlayed: save.roundsPlayed,
      bestScore: save.bestScore,
      bestEatIQ: save.bestEatIQ,
      votedId: save.votedId,
      selectedDishIds: save.selectedDishIds,
      recentRankCodes: save.recentRankCodes.slice(-5),
      unlockedRankCodes: save.unlockedRankCodes.slice(-20),
    }),
    (record) => {
      if (!record || typeof record !== "object") throw new Error("无效存档");
      if (Number.isSafeInteger(record.roundsPlayed) && record.roundsPlayed > save.roundsPlayed) {
        save.roundsPlayed = record.roundsPlayed;
      }
      if (Number.isSafeInteger(record.bestScore) && record.bestScore > save.bestScore) {
        save.bestScore = record.bestScore;
      }
      if (Number.isSafeInteger(record.bestEatIQ) && record.bestEatIQ > save.bestEatIQ) {
        save.bestEatIQ = record.bestEatIQ;
      }
      if (typeof record.votedId === "string" && VALID_DISH_IDS.has(record.votedId) && !save.votedId) {
        save.votedId = record.votedId;
      }
      if (Array.isArray(record.recentRankCodes)) {
        save.recentRankCodes = [...new Set([...record.recentRankCodes, ...save.recentRankCodes])].slice(-5);
      }
      if (Array.isArray(record.unlockedRankCodes)) {
        save.unlockedRankCodes = [...new Set([...record.unlockedRankCodes, ...save.unlockedRankCodes])];
      }
      if (Array.isArray(record.selectedDishIds) && state.phase === "ready" && engine.totalBites === 0) {
        const sanitized = sanitizeDishIds(record.selectedDishIds);
        // Only apply special dishes if detail assets can be loaded later
        save.selectedDishIds = sanitized;
      }
      onStateChange?.();
    }
  );

  function createInitialState() {
    return {
      phase: "ready", // "ready" | "playing" | "timeout_prompt" | "ended"
      subView: "game", // "game" | "order"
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
      armedSauceId: null,
      activeSauceId: null,
      activeSauceMult: 1,
      usedSauceIds: new Set(),
      triggeredComboBadges: new Set(),
      clearedOverlay: null,
      holdingDish: false,
      holdPointerId: null,
      stretchProg: 0,
      stretchBigBitOnDown: false,
      slurpAccumSec: 0,
      holdingCola: false,
      colaPointerId: null,
      colaHoldSec: 0,
      colaGulpStep: 0,
      lastClearedAll: false,
      lastTimeBonus: 0,
      resultData: null,
      draftDishIds: [...save.selectedDishIds],
      orderNoticeText: "",
    };
  }

  let state = createInitialState();
  let pendingModalTimer = null;
  let pendingArmedSauceTimer = null;
  let pendingAutoReturnTimer = null;
  let pendingEnterToken = 0;
  let initialLoadStarted = false;

  function clearTimers() {
    if (pendingModalTimer !== null) {
      clearTimeout(pendingModalTimer);
      pendingModalTimer = null;
    }
    if (pendingArmedSauceTimer !== null) {
      clearTimeout(pendingArmedSauceTimer);
      pendingArmedSauceTimer = null;
    }
    if (pendingAutoReturnTimer !== null) {
      clearTimeout(pendingAutoReturnTimer);
      pendingAutoReturnTimer = null;
    }
  }

  function ensureAssetsLoading() {
    if (initialLoadStarted) return;
    initialLoadStarted = true;
    audio.preload();
    engine.loadInitialAssets(sessionDishes).then(() => {
      onStateChange?.();
    });
  }

  function preloadDetailDishes() {
    engine.preloadDetailDishes();
  }

  function ensureStartedOnFirstInput() {
    audio.unlock();
    if (state.phase === "ready") {
      state.phase = "playing";
    }
  }

  function startSession(useSavedMenu = true) {
    pendingEnterToken += 1;
    clearTimers();
    audio.stopAllLoops();
    audio.setBgmMode("table");
    if (useSavedMenu) {
      sessionDishes = buildSessionDishes(save.selectedDishIds);
      engine.setDishes(sessionDishes);
    }
    state = createInitialState();
    engine.resetVisuals();
    onStateChange?.();
  }

  function addHeat(delta) {
    if (state.feverLeft > 0) return;
    const prevHeat = state.heat;
    state.heat = Math.max(0, Math.min(100, state.heat + delta));
    engine.heat = state.heat;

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

    const isBestMatch = Boolean(dish?.bestSauces?.includes(sauce.id));
    let pourBonus = res.wasAlreadyApplied ? 50 : 120;
    if (!res.wasAlreadyApplied && isBestMatch) pourBonus += 180;
    state.score += pourBonus;

    if (sauce.heatDelta < 0) {
      state.heat = Math.max(0, state.heat + sauce.heatDelta);
      engine.heat = state.heat;
    } else if (state.feverLeft <= 0) {
      const inGrace = state.elapsed < (GAME_CONFIG.gracePeriodSeconds ?? 8);
      addHeat(sauce.heatDelta * (inGrace ? 0.4 : 1));
    }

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

    const cl = dish?.closeupLayout || { cx: 288, cy: 444 };
    if (newlyTriggered.length > 0) {
      audio.playSauceCombo();
      const lead = newlyTriggered[newlyTriggered.length - 1];
      engine.addSfxPopup(lead.title, cl.cx, cl.cy - 108, lead.color, 27, lead.sub);
      if (newlyTriggered.length > 1) {
        const first = newlyTriggered[0];
        engine.addSfxPopup(first.title, cl.cx - 12, cl.cy - 54, first.color, 22, first.sub);
      }
    } else {
      const note =
        isBestMatch && !res.wasAlreadyApplied
          ? `绝配！+${pourBonus}`
          : sauce.pourNotes[Math.floor(Math.random() * sauce.pourNotes.length)];
      engine.addSfxPopup(sauce.sfxWord, cl.cx, cl.cy - 98, sauce.highlight || "#ffe066", 24, note);
    }

    onStateChange?.();
    return true;
  }

  function handleSauceTap(sauce) {
    if (state.phase === "ended" || state.phase === "timeout_prompt" || state.subView !== "game") return;
    ensureStartedOnFirstInput();
    audio.playSauceSplash(sauce.id);

    if (engine.cameraMode === "closeup" && engine.activeDishIndex >= 0 && !state.clearedOverlay) {
      applySauceOnActiveDish(sauce);
      return;
    }

    state.armedSauceId = sauce.id;
    state.usedSauceIds.add(sauce.id);
    engine.triggerTableSauceArmVisual(sauce);
    onStateChange?.();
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

    const candidates = [];
    for (const rank of EATING_IQ_RANKS) {
      const minIQ = rank.minIQ ?? 0;
      const maxIQ = rank.maxIQ ?? 100;
      if (iq < minIQ || iq > maxIQ) continue;

      let weight = 1.0 + Math.random() * 1.45;
      const dist = Math.abs(iq - (rank.idealIQ ?? (minIQ + maxIQ) * 0.5));
      weight += Math.max(0, 0.55 - dist / 52);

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

      if (!unlockedSet.has(rank.code)) weight *= 1.5;

      const lastIdx = recentCodes.lastIndexOf(rank.code);
      if (lastIdx >= 0) {
        const ago = recentCodes.length - 1 - lastIdx;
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

    const scorePart = 46 * Math.min(1, Math.pow(Math.max(0, score) / 30000, 0.9));
    const perBitePart = 27 * Math.min(1, avgPerBite / 920);
    const clearPart = 19 * Math.min(1, clearedCount / totalDishes);
    const flairPart = Math.min(
      8,
      state.usedSauceIds.size * 1.4 + state.feverCount * 1.8 + state.triggeredComboBadges.size * 1.5
    );
    const jitter = Math.round((Math.random() - 0.5) * 6);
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

  function buildResultData(clearedAll, timeBonus) {
    const finalScore = Math.floor(state.score);
    const iqRes = computeEatingIQ(finalScore, engine.totalBites, engine.clearedCount, clearedAll);

    save.roundsPlayed += 1;
    save.bestScore = Math.max(save.bestScore || 0, finalScore);
    save.bestEatIQ = Math.max(save.bestEatIQ || 0, iqRes.iq);
    save.recentRankCodes = [...(save.recentRankCodes || []), iqRes.rank.code].slice(-5);
    save.unlockedRankCodes = [...new Set([...(save.unlockedRankCodes || []), iqRes.rank.code])];
    cloud.changed();

    const beatPct = iqRes.iq === 0 ? 12 : Math.min(99, Math.max(35, Math.round(28 + iqRes.iq * 0.71)));
    const badges = [];
    if (clearedAll) badges.push({ text: `${sessionDishes.length}道硬菜全光盘`, cool: false });
    if (clearedAll && state.timeLeft >= 12) badges.push({ text: "极速清桌达人", cool: false });
    if (state.feverCount >= 2) badges.push({ text: "冰爽解腻大师", cool: true });
    if (engine.skewerTowerCount > 0) badges.push({ text: `签子塔 ×${engine.skewerTowerCount}`, cool: false });
    if (state.usedSauceIds.has("houttuynia")) badges.push({ text: "云贵川DNA觉醒", cool: false });
    if (state.usedSauceIds.size >= SAUCES.length) badges.push({ text: "五味全能食神", cool: true });
    state.triggeredComboBadges.forEach((b) => badges.push({ text: b, cool: false }));

    return {
      clearedAll,
      timeBonus,
      finalScore,
      iq: iqRes.iq,
      beatPct,
      rank: iqRes.rank,
      plates: `${engine.clearedCount}/${sessionDishes.length} 盘`,
      bites: `${engine.totalBites} 口`,
      badges: badges.slice(0, 5),
    };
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

    if (pendingAutoReturnTimer !== null) clearTimeout(pendingAutoReturnTimer);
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

  function handleAllCleared(biteRes, isFeed = false) {
    clearTimers();
    audio.stopAllLoops();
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

    if (!isFeed) {
      pendingModalTimer = setTimeout(() => {
        pendingModalTimer = null;
        if (state.phase === "ended" && !state.resultData) {
          state.resultData = buildResultData(true, timeBonus);
          onStateChange?.();
        }
      }, 1500);
    }
  }

  function executeDishBiteLogical(
    lx,
    ly,
    {
      bonusMult = 1,
      customWord = null,
      autoTarget = false,
      skipAudio = false,
      forcePerfect = null,
      isFeed = false,
    } = {}
  ) {
    if (state.phase !== "playing" && state.phase !== "ready") return null;
    if (engine.cameraMode !== "closeup" || engine.activeDishIndex < 0) return null;

    ensureStartedOnFirstInput();
    const dishIndex = engine.activeDishIndex;
    const dish = sessionDishes[dishIndex];
    const ds = engine.getDishState(dishIndex);
    if (!dish || !ds || ds.cleared) return null;

    const isFever = state.feverLeft > 0;
    const inGrace = state.elapsed < (GAME_CONFIG.gracePeriodSeconds ?? 8);
    // Feed uses independent single-tap only (no combo bonus / no rapid-tap mechanic!)
    const isPerfect = isFeed
      ? false
      : forcePerfect !== null
      ? Boolean(forcePerfect)
      : dish.mode === "stretch" || dish.mode === "slurp"
      ? false
      : engine.isInGoldSweetSpot();

    if (!isFeed) {
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
    }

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
      : engine.biteAtLogical(lx, ly, { isFever, scaleMult, isPerfect, sfxWord, scoreGain: totalGain });

    if (!biteRes || !biteRes.hit) return null;

    state.score += totalGain + (biteRes.justCleared ? 320 : 0);
    if (Math.floor(state.score) > save.bestScore) {
      save.bestScore = Math.floor(state.score);
      cloud.changed();
    }

    if (!skipAudio) {
      if (dish.soundType === "crystal") {
        audio.playCrystalCrack(biteRes.bitesOnDish - 1, biteRes.justCleared);
      } else if (dish.soundType === "skewer") {
        audio.playSkewerStrip(isFeed ? 0 : state.combo, isPerfect, isFever);
        if (biteRes.skewerExposed) setTimeout(() => audio.playSkewerClink(), 160);
      } else if (dish.soundType === "juicy") {
        audio.playJuicyBite(isFeed ? 0 : state.combo, isPerfect, isFever);
      } else if (dish.soundType === "chewy") {
        audio.playChewyBite(isFeed ? 0 : state.combo, isPerfect, isFever);
      } else if (dish.soundType === "slurp") {
        if (isPerfect || !state.holdingDish) audio.playJuicyBite(isFeed ? 0 : state.combo, isPerfect, isFever);
      } else {
        audio.playCrunch(isFeed ? 0 : state.combo, isPerfect, isFever);
      }
    } else if (biteRes.skewerExposed) {
      setTimeout(() => audio.playSkewerClink(), 160);
    }

    if (isPerfect) {
      engine.triggerCoincidenceFlash();
      engine.repositionTargetAngle(dishIndex);
    }

    if (dish.heatPerBite < 0) {
      state.heat = Math.max(0, state.heat + dish.heatPerBite);
      engine.heat = state.heat;
    } else if (!isFever) {
      addHeat(dish.heatPerBite * (inGrace ? 0.35 : 0.85));
    }

    if (biteRes.allCleared) {
      handleAllCleared(biteRes, isFeed);
    } else if (biteRes.justCleared) {
      handleSingleDishCleared(biteRes);
    }

    onStateChange?.();
    return biteRes;
  }

  function returnFromCloseup() {
    pendingEnterToken += 1;
    if (engine.cameraMode !== "closeup") return;
    if (state.phase === "ended" || state.phase === "timeout_prompt") return;

    if (pendingArmedSauceTimer !== null) {
      clearTimeout(pendingArmedSauceTimer);
      pendingArmedSauceTimer = null;
    }
    if (pendingAutoReturnTimer !== null) {
      clearTimeout(pendingAutoReturnTimer);
      pendingAutoReturnTimer = null;
    }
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
    onStateChange?.();
  }

  function enterDishCloseup(dishIndex) {
    const readyDs = engine.ensureDishState(dishIndex);
    if (!readyDs) {
      const dish = sessionDishes[dishIndex];
      if (!dish) return false;
      const token = ++pendingEnterToken;
      engine.addSfxPopup(`${dish.shortName}马上上桌...`, 270, 320, "#ffe294", 19);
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
      if (pendingArmedSauceTimer !== null) clearTimeout(pendingArmedSauceTimer);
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

    onStateChange?.();
    return true;
  }

  function triggerIcedColaFever() {
    if (state.colaCharges <= 0) return;
    state.colaCharges -= 1;
    state.holdingCola = false;
    state.colaPointerId = null;
    state.colaHoldSec = 0;
    state.colaGulpStep = 0;
    engine.isHoldingCola = false;
    engine.colaDrinkProgress = 0;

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
    onStateChange?.();
  }

  function startColaHold(pointerId) {
    if (state.phase === "ended" || state.phase === "timeout_prompt" || state.colaCharges <= 0) return false;
    ensureStartedOnFirstInput();
    state.holdingCola = true;
    state.colaPointerId = pointerId;
    state.colaHoldSec = 0;
    state.colaGulpStep = 0;
    engine.isHoldingCola = true;
    engine.colaDrinkProgress = 0;
    audio.playColaGulp(0);
    onStateChange?.();
    return true;
  }

  function releaseColaHold(pointerId) {
    if (!state.holdingCola) return;
    if (pointerId !== null && state.colaPointerId !== null && pointerId !== state.colaPointerId) return;

    const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.95;
    if (state.colaHoldSec > 0 && state.colaHoldSec < holdTarget && state.colaCharges > 0 && state.phase === "playing") {
      state.colaTapHintLeft = 1.6;
    }
    audio.stopColaLoop();
    state.holdingCola = false;
    state.colaPointerId = null;
    state.colaHoldSec = 0;
    state.colaGulpStep = 0;
    engine.isHoldingCola = false;
    engine.colaDrinkProgress = 0;
    onStateChange?.();
  }

  function startDetailDishPointerDown(lx, ly, pointerId) {
    if (state.phase === "timeout_prompt" || state.subView !== "game") return;

    if (state.phase === "ended") {
      if (state.clearedOverlay?.allCleared && !state.resultData && performance.now() - state.clearedOverlay.shownAt >= 450) {
        if (pendingModalTimer !== null) {
          clearTimeout(pendingModalTimer);
          pendingModalTimer = null;
        }
        state.resultData = buildResultData(state.lastClearedAll, state.lastTimeBonus);
        onStateChange?.();
      }
      return;
    }

    ensureStartedOnFirstInput();

    if (state.clearedOverlay) {
      if (performance.now() - state.clearedOverlay.shownAt >= 180) {
        returnFromCloseup();
      }
      return;
    }

    if (engine.cameraMode === "table") {
      const hit = engine.hitTestTableDishLogical(lx, ly);
      if (hit && !hit.cleared) {
        enterDishCloseup(hit.index);
      } else if (engine.clearedCount > 0) {
        const uneaten = engine.getAllDishStates().filter((d) => !d.cleared);
        if (uneaten.length > 0) {
          const pick = uneaten[Math.floor(Math.random() * uneaten.length)];
          enterDishCloseup(pick.index);
          engine.addSfxPopup(`随机上菜 · ${pick.shortName}`, 270, 290, "#ffe066", 20);
        }
      }
      return;
    }

    if (engine.cameraMode === "closeup") {
      const dish = sessionDishes[engine.activeDishIndex];
      if (!dish) return;

      if (dish.mode === "stretch") {
        const hitGold = engine.isInGoldSweetSpot();
        state.stretchBigBitOnDown = hitGold;
        if (hitGold) {
          executeDishBiteLogical(lx, ly, { forcePerfect: true, customWord: "大吃一口!!" });
        }
        if (!state.clearedOverlay && !engine.getDishState(engine.activeDishIndex)?.cleared) {
          state.holdingDish = true;
          state.holdPointerId = pointerId;
          state.stretchProg = 0;
          engine.isHoldingStretch = true;
          engine.stretchProgress = 0;
          audio.startStretch();
        }
        onStateChange?.();
        return;
      }

      if (dish.mode === "slurp") {
        const hitGold = engine.isInGoldSweetSpot();
        executeDishBiteLogical(lx, ly, {
          forcePerfect: hitGold,
          skipAudio: !hitGold,
          customWord: hitGold ? "大吃一口!!" : null,
        });
        if (!state.clearedOverlay && !engine.getDishState(engine.activeDishIndex)?.cleared) {
          state.holdingDish = true;
          state.holdPointerId = pointerId;
          state.slurpAccumSec = 0;
          engine.isHoldingSlurp = true;
          audio.startSlurp();
        }
        onStateChange?.();
        return;
      }

      executeDishBiteLogical(lx, ly);
    }
  }

  function releaseDishHold(pointerId) {
    if (!state.holdingDish) return;
    if (pointerId !== null && state.holdPointerId !== null && pointerId !== state.holdPointerId) return;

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
          executeDishBiteLogical(0, 0, {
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
    onStateChange?.();
  }

  function handleFeedStageTap(lx, ly) {
    ensureStartedOnFirstInput();
    if (state.phase === "ended") return false;
    if (state.clearedOverlay) {
      if (performance.now() - state.clearedOverlay.shownAt >= 180) {
        returnFromCloseup();
      }
      return true;
    }
    if (engine.cameraMode === "table") {
      const hit = engine.hitTestTableDishLogical(lx, ly);
      if (hit && !hit.cleared) {
        enterDishCloseup(hit.index);
        return true;
      }
      return false;
    }
    if (engine.cameraMode === "closeup") {
      return Boolean(executeDishBiteLogical(lx, ly, { isFeed: true }));
    }
    return false;
  }

  function enterTimeoutPrompt() {
    clearTimers();
    audio.stopAllLoops();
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
    onStateChange?.();
  }

  function chooseTimeoutAction(action) {
    if (state.phase !== "timeout_prompt") return;
    audio.playSoftClick();
    if (action === "overtime" && !state.overtimeUsed) {
      state.overtimeUsed = true;
      state.timeLeft = GAME_CONFIG.overtimeSeconds ?? 20;
      state.phase = "playing";
      state.colaCharges = Math.max(1, state.colaCharges);
      triggerIcedColaFever();
    } else {
      state.phase = "ended";
      state.lastClearedAll = false;
      state.lastTimeBonus = 0;
      engine.triggerPackUpReveal();
      audio.playCleanPlate(false);
      pendingModalTimer = setTimeout(() => {
        pendingModalTimer = null;
        if (state.phase === "ended" && !state.resultData) {
          state.resultData = buildResultData(false, 0);
          onStateChange?.();
        }
      }, 950);
    }
    onStateChange?.();
  }

  function openOrderView() {
    if (state.phase === "ended" || state.phase === "timeout_prompt") return;
    audio.unlock();
    audio.playSoftClick();
    audio.stopSlurp();
    audio.stopStretch();
    state.holdingDish = false;
    state.holdingCola = false;
    engine.isHoldingStretch = false;
    engine.isHoldingSlurp = false;
    engine.isHoldingCola = false;
    state.draftDishIds = [...save.selectedDishIds];
    state.orderNoticeText = "";
    state.subView = "order";
    preloadDetailDishes();
    onStateChange?.();
  }

  function toggleDraftDish(dishId) {
    audio.playSoftClick();
    state.orderNoticeText = "";
    const idx = state.draftDishIds.indexOf(dishId);
    if (idx >= 0) {
      if (state.draftDishIds.length <= 1) {
        state.orderNoticeText = "至少保留 1 道菜在桌上喔";
      } else {
        state.draftDishIds.splice(idx, 1);
      }
    } else if (state.draftDishIds.length >= 6) {
      state.orderNoticeText = "最多同桌摆 6 道菜，先取消一道再换";
    } else {
      state.draftDishIds.push(dishId);
    }
    onStateChange?.();
  }

  function resetDraftMenu() {
    audio.playSoftClick();
    state.draftDishIds = [...DEFAULT_DISH_IDS];
    state.orderNoticeText = "已恢复默认 6 道经典菜";
    onStateChange?.();
  }

  function confirmOrderMenu() {
    audio.playSoftClick();
    save.selectedDishIds = sanitizeDishIds(state.draftDishIds);
    cloud.changed();
    state.subView = "game";
    startSession(true);
  }

  function closeOrderView() {
    audio.playSoftClick();
    state.subView = "game";
    onStateChange?.();
  }

  function toggleResultTeaserDish(dishId) {
    audio.playSoftClick();
    const next = [...save.selectedDishIds];
    const idx = next.indexOf(dishId);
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
      next.push(dishId);
    }
    save.selectedDishIds = sanitizeDishIds(next);
    save.votedId = dishId;
    cloud.changed();
    onStateChange?.();
  }

  function cancelActiveHolds() {
    releaseDishHold(null);
    releaseColaHold(null);
    audio.stopAllLoops();
  }

  function update(dt, { isFeed = false } = {}) {
    if (state.phase === "playing" && state.subView === "game") {
      state.elapsed += dt;
      if (!isFeed && !state.clearedOverlay) {
        state.timeLeft = Math.max(0, state.timeLeft - dt);
      }
      if (state.spicyAlertLeft > 0) state.spicyAlertLeft = Math.max(0, state.spicyAlertLeft - dt);
      if (state.colaTapHintLeft > 0) state.colaTapHintLeft = Math.max(0, state.colaTapHintLeft - dt);
      if (state.spicyHoldFullLeft > 0) {
        state.spicyHoldFullLeft = Math.max(0, state.spicyHoldFullLeft - dt);
        if (state.spicyHoldFullLeft === 0 && state.feverLeft <= 0 && state.heat > 86) {
          state.heat = 86;
          engine.heat = state.heat;
        }
      }

      if (state.feverLeft > 0) {
        state.feverLeft = Math.max(0, state.feverLeft - dt);
        engine.feverTimeLeft = state.feverLeft;
      } else {
        state.heat = Math.max(0, state.heat - dt * 1.4);
        engine.heat = state.heat;
      }

      if (!isFeed) {
        const activeDish =
          engine.cameraMode === "closeup" && engine.activeDishIndex >= 0
            ? sessionDishes[engine.activeDishIndex]
            : null;
        if (state.holdingDish && activeDish?.mode === "stretch" && !state.clearedOverlay) {
          state.stretchProg = Math.min(1, state.stretchProg + dt * 0.56);
          engine.stretchProgress = state.stretchProg;
          audio.updateStretch(state.stretchProg);
          if (state.stretchProg >= 1) releaseDishHold(null);
        }
        if (state.holdingDish && activeDish?.mode === "slurp" && !state.clearedOverlay) {
          const interval = state.feverLeft > 0 ? 0.30 : 0.42;
          state.slurpAccumSec += dt;
          if (state.slurpAccumSec >= interval) {
            state.slurpAccumSec -= interval;
            executeDishBiteLogical(0, 0, { autoTarget: true, skipAudio: true, bonusMult: 1.0 });
          }
        }
        if (state.holdingCola && state.colaCharges > 0) {
          state.colaHoldSec += dt;
          const holdTarget = GAME_CONFIG.colaHoldSeconds ?? 0.95;
          const p = Math.min(1, state.colaHoldSec / holdTarget);
          engine.colaDrinkProgress = p;
          const gulpIdx = Math.floor(p * 3);
          if (gulpIdx > state.colaGulpStep && gulpIdx < 3) {
            state.colaGulpStep = gulpIdx;
            audio.playColaGulp(gulpIdx);
          }
          if (p >= 1) triggerIcedColaFever();
        }
        if (state.timeLeft <= 0 && state.phase === "playing") {
          enterTimeoutPrompt();
        }
      }
    }

    engine.update(dt);
  }

  return {
    engine,
    audio,
    cloud,
    get save() { return save; },
    get state() { return state; },
    get sessionDishes() { return sessionDishes; },
    ensureAssetsLoading,
    preloadDetailDishes,
    startSession,
    enterDishCloseup,
    returnFromCloseup,
    handleFeedStageTap,
    startDetailDishPointerDown,
    releaseDishHold,
    handleSauceTap,
    startColaHold,
    releaseColaHold,
    chooseTimeoutAction,
    openOrderView,
    toggleDraftDish,
    resetDraftMenu,
    confirmOrderMenu,
    closeOrderView,
    toggleResultTeaserDish,
    cancelActiveHolds,
    update,
  };
}
