// Detail Scene (scenes/detail.js) — Dynamically loaded subpackage entry for 《快乐解馋小猪猪：深夜性感了吃壕点》
// Continues seamlessly from Feed state (or starts fresh cleanly on direct Detail cold start):
// - Full 45s midnight feast loop with 5 distinct gesture modes (bite, skewer, hold-to-stretch, hold-to-slurp, crystal tap)
// - Curved golden arc precision big-bite gauge + Clean-Plate & Bamboo Skewer Tower
// - Bottom 5 curated seasonings (with hidden viral combos!) + frosted-ice Cola Hold-to-FEVER button
// - Inline Canvas 2D views (NO DOM / NO modal overlays!) for Free Dish Ordering, Timeout Overtime/Packup, and Eating IQ Settlement!

import { SAUCES, SPECIAL_DISH_IDS } from "../js/gameCore.js";
import {
  pointInRect,
  drawStatusCapsule,
  drawBackPill,
  drawOrderPill,
  drawTopBanners,
  drawEditorialCaption,
  drawSeasoningAndColaDock,
  drawInlineTimeoutCard,
  drawInlineResultCard,
  drawInlineOrderView,
} from "../js/uiCanvas.js";

export async function prepareScene() {
  // Subpackage ready; detail dish images load progressively on demand without blocking mount
}

export function createScene() {
  let app = null;
  let core = null;
  let pressedKey = null;
  let pressPointerId = null;
  let cachedLayoutKey = "";
  let cachedLayout = null;
  let hitRects = {};
  let animTime = 0;

  function computeLayout() {
    const safe = app.safe || app.box;
    const box = app.box;
    const key = `${app.canvas.width}x${app.canvas.height}:${safe.left.toFixed(1)},${safe.top.toFixed(1)},${safe.right.toFixed(1)},${safe.bottom.toFixed(1)}:${box ? `${box.left.toFixed(1)},${box.right.toFixed(1)},${box.bottom.toFixed(1)}` : "n"}`;
    if (key === cachedLayoutKey && cachedLayout) return cachedLayout;

    const hudH = 64;
    const hudY = safe.top + 8;
    const topBand = app.centeredBand(hudY, hudY + hudH + 78);

    // Top row: Status capsule + compact Order pill inside safe top band
    const orderW = 132;
    const topGap = 10;
    const totalTopW = Math.min(topBand.width - 10, 668);
    const hudW = Math.max(300, totalTopW - orderW - topGap);
    const rowLeft = topBand.cx - (hudW + topGap + orderW) * 0.5;
    const hudRect = { x: rowLeft, y: hudY, w: hudW, h: hudH };
    const orderRect = { x: rowLeft + hudW + topGap, y: hudY, w: orderW, h: hudH };

    // Close-Up Back Pill
    const backRect = {
      x: rowLeft,
      y: hudY + hudH + 14,
      w: 174,
      h: 56,
    };

    // Unified Bottom Seasoning Dock (5 sauces) + Frosted-Ice Cola Hold Button
    // Lifted cleanly above Detail's bottom-right host audio toggle icon!
    const dockH = 114;
    const dockBottom = safe.bottom - 74;
    const dockTop = dockBottom - dockH;
    const dockBand = app.centeredBand(dockTop - 44, dockBottom);
    const dockW = Math.min(dockBand.width - 8, 664);
    const dockLeft = dockBand.cx - dockW * 0.5;
    const gap = 8;
    const colaW = Math.min(118, Math.max(92, dockW * 0.19));
    const saucesAreaW = dockW - colaW - gap * 2;
    const sauceW = (saucesAreaW - gap * 4) / 5;
    const sauceRects = [];
    for (let i = 0; i < SAUCES.length; i++) {
      sauceRects.push({
        x: dockLeft + i * (sauceW + gap),
        y: dockTop,
        w: sauceW,
        h: dockH,
      });
    }
    const colaRect = {
      x: dockLeft + dockW - colaW,
      y: dockTop - 6,
      w: colaW,
      h: dockH + 6,
    };

    // Middle playable stage centered cleanly between top HUD and bottom dock
    const tableCaptionY = hudY + hudH + 34;
    const stageTop = hudY + hudH + 56;
    const stageBottom = dockTop - 22;
    const midBand = app.centeredBand(stageTop, Math.max(stageTop + 180, stageBottom));
    const stageW = Math.max(240, midBand.width);
    const stageH = Math.max(240, stageBottom - stageTop);
    const stageCx = midBand.cx;
    const stageCy = stageTop + stageH * 0.5;
    const stageScaleDesign = Math.min(stageW / 462, stageH / 552);

    // Inline card safe area (Order / Timeout / Result)
    const cardTop = safe.top + 12;
    const cardBottom = safe.bottom - 12;
    const cardBandRaw = app.centeredBand(cardTop, cardBottom);
    const cardBand = {
      cx: cardBandRaw.cx,
      cy: (cardTop + cardBottom) * 0.5,
      width: cardBandRaw.width,
      h: cardBottom - cardTop,
    };

    cachedLayoutKey = key;
    cachedLayout = {
      safe,
      topBand,
      midBand,
      cardBand,
      hudRect,
      orderRect,
      backRect,
      dockLayout: { sauceRects, colaRect },
      tableCaptionY,
      closeupCaptionY: dockTop - 58,
      stageRect: { cx: stageCx, cy: stageCy, w: stageW, h: stageH, scaleDesign: stageScaleDesign },
    };
    return cachedLayout;
  }

  function designToEngineLogical(p, layout) {
    const sr = layout.stageRect;
    return {
      x: (p.x - sr.cx) / sr.scaleDesign + 270,
      y: (p.y - sr.cy) / sr.scaleDesign + 444,
    };
  }

  function handleInlineViewPointer(type, p, e) {
    const st = core.state;
    if (type === "pointerdown") {
      pressPointerId = e.pointerId;
      if (st.subView === "order") {
        if (pointInRect(p, hitRects.orderServe)) pressedKey = "order:serve";
        else if (pointInRect(p, hitRects.orderReset)) pressedKey = "order:reset";
        else if (pointInRect(p, hitRects.orderClose)) pressedKey = "order:close";
        else {
          const card = (hitRects.orderCards || []).find((c) => pointInRect(p, c));
          if (card) pressedKey = `order:card:${card.id}`;
        }
      } else if (st.phase === "timeout_prompt") {
        if (pointInRect(p, hitRects.timeoutOvertime)) pressedKey = "timeout:overtime";
        else if (pointInRect(p, hitRects.timeoutPackup)) pressedKey = "timeout:packup";
      } else if (st.phase === "ended" && st.resultData) {
        if (pointInRect(p, hitRects.resultReplay)) pressedKey = "result:replay";
        else {
          const tc = (hitRects.teaserCards || []).find((c) => pointInRect(p, c));
          if (tc) pressedKey = `result:teaser:${tc.id}`;
        }
      }
      app.invalidate();
      return;
    }

    if (e.pointerId !== pressPointerId) return;
    if (type === "pointerup") {
      const k = pressedKey;
      pressedKey = null;
      pressPointerId = null;
      if (!k) return;
      if (st.subView === "order") {
        if (k === "order:serve" && pointInRect(p, hitRects.orderServe)) core.confirmOrderMenu();
        else if (k === "order:reset" && pointInRect(p, hitRects.orderReset)) core.resetDraftMenu();
        else if (k === "order:close" && pointInRect(p, hitRects.orderClose)) core.closeOrderView();
        else if (k.startsWith("order:card:")) {
          const id = k.slice("order:card:".length);
          const card = (hitRects.orderCards || []).find((c) => c.id === id);
          if (card && pointInRect(p, card)) core.toggleDraftDish(id);
        }
      } else if (st.phase === "timeout_prompt") {
        if (k === "timeout:overtime" && pointInRect(p, hitRects.timeoutOvertime)) core.chooseTimeoutAction("overtime");
        else if (k === "timeout:packup" && pointInRect(p, hitRects.timeoutPackup)) core.chooseTimeoutAction("packup");
      } else if (st.phase === "ended" && st.resultData) {
        if (k === "result:replay" && pointInRect(p, hitRects.resultReplay)) core.startSession(true);
        else if (k.startsWith("result:teaser:")) {
          const id = k.slice("result:teaser:".length);
          const tc = (hitRects.teaserCards || []).find((c) => c.id === id);
          if (tc && pointInRect(p, tc)) core.toggleResultTeaserDish(id);
        }
      }
      app.invalidate();
    } else if (type === "pointercancel") {
      pressedKey = null;
      pressPointerId = null;
      app.invalidate();
    }
  }

  return {
    mount(hostApp) {
      app = hostApp;
      core = hostApp.core;
      pressedKey = null;
      pressPointerId = null;
      cachedLayoutKey = "";
      cachedLayout = null;
      hitRects = {};
      core.ensureAssetsLoading();
      core.preloadDetailDishes();
      core.engine.setFontFamily(app.font);
      core.audio.startBgmOnVisible();
    },

    unmount() {
      core?.cancelActiveHolds();
      pressedKey = null;
      pressPointerId = null;
      cachedLayoutKey = "";
      cachedLayout = null;
      app = null;
      core = null;
    },

    onLayout(sizeChanged) {
      if (sizeChanged) {
        pressedKey = null;
        pressPointerId = null;
      }
      cachedLayoutKey = "";
      cachedLayout = null;
    },

    cancelPress() {
      pressedKey = null;
      pressPointerId = null;
      core?.cancelActiveHolds();
    },

    update(dt) {
      if (!core) return false;
      animTime += dt;
      core.update(dt, { isFeed: false });
      return true;
    },

    onPointer(type, p, e) {
      if (!app || !core) return;
      const layout = computeLayout();
      const st = core.state;

      // Inline full-stage views (Order Menu, Timeout Prompt, Eating IQ Settlement Card)
      if (st.subView === "order" || st.phase === "timeout_prompt" || (st.phase === "ended" && st.resultData)) {
        handleInlineViewPointer(type, p, e);
        return;
      }

      if (type === "pointerdown") {
        // 1. Order pill button
        if (st.phase !== "ended" && pointInRect(p, layout.orderRect)) {
          pressedKey = "btn:order";
          pressPointerId = e.pointerId;
          app.invalidate();
          return;
        }
        // 2. Back to table pill (Close-Up)
        if (core.engine.cameraMode === "closeup" && st.phase !== "ended" && pointInRect(p, layout.backRect)) {
          pressedKey = "btn:back";
          pressPointerId = e.pointerId;
          app.invalidate();
          return;
        }
        // 3. Iced Cola Hold Button
        if (pointInRect(p, layout.dockLayout.colaRect)) {
          core.startColaHold(e.pointerId);
          pressedKey = "cola";
          pressPointerId = e.pointerId;
          app.invalidate();
          return;
        }
        // 4. 5 Curated Seasoning Buttons
        for (let i = 0; i < SAUCES.length; i++) {
          if (pointInRect(p, layout.dockLayout.sauceRects[i])) {
            pressedKey = `sauce:${SAUCES[i].id}`;
            pressPointerId = e.pointerId;
            core.handleSauceTap(SAUCES[i]);
            app.invalidate();
            return;
          }
        }
        // 5. Playable Dish Stage (inside interactive safe area excluding host avoid areas!)
        if (app.isPointInteractive(p)) {
          const lp = designToEngineLogical(p, layout);
          core.startDetailDishPointerDown(lp.x, lp.y, e.pointerId);
          app.invalidate();
        }
        return;
      }

      if (type === "pointerup" || type === "pointercancel") {
        core.releaseDishHold(e.pointerId);
        core.releaseColaHold(e.pointerId);
        if (type === "pointerup" && e.pointerId === pressPointerId) {
          if (pressedKey === "btn:order" && pointInRect(p, layout.orderRect)) {
            core.openOrderView();
          } else if (pressedKey === "btn:back" && pointInRect(p, layout.backRect)) {
            core.returnFromCloseup();
          }
        }
        if (e.pointerId === pressPointerId) {
          pressedKey = null;
          pressPointerId = null;
        }
        app.invalidate();
      }
    },

    render(ctx) {
      if (!app || !core) return;
      const layout = computeLayout();
      const sr = layout.stageRect;
      const view = app.view;
      core.engine.setFontFamily(app.font);

      const pxScale = sr.scaleDesign * view.scale;
      const pxOx = view.ox + (sr.cx - 270 * sr.scaleDesign) * view.scale;
      const pxOy = view.oy + (sr.cy - 444 * sr.scaleDesign) * view.scale;

      // Full-bleed background + full FeastEngine (golden arc, clean-plate tower, 5 modes, particles, FEVER!)
      core.engine.renderStage(
        ctx,
        app.canvas.width,
        app.canvas.height,
        { scale: pxScale, ox: pxOx, oy: pxOy },
        { showGoldenArc: true, showTower: true, showPills: true }
      );

      app.applyDesignTransform(ctx);
      const font = app.font;
      const st = core.state;

      // Inline full-stage views (zero modal dimmers over host chrome!)
      hitRects = {};
      if (st.subView === "order") {
        drawInlineOrderView(ctx, layout.cardBand, core, font, hitRects, pressedKey);
        return;
      }
      if (st.phase === "timeout_prompt") {
        drawStatusCapsule(ctx, layout.hudRect, core, font, { showTimer: true });
        drawInlineTimeoutCard(ctx, layout.cardBand, core, font, hitRects, pressedKey);
        return;
      }
      if (st.phase === "ended" && st.resultData) {
        drawInlineResultCard(ctx, layout.cardBand, core, font, hitRects, pressedKey);
        return;
      }

      // Active gameplay HUD & unified bottom dock
      drawStatusCapsule(ctx, layout.hudRect, core, font, { showTimer: true });
      const specialCount = core.save.selectedDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
      drawOrderPill(ctx, layout.orderRect, specialCount, font, pressedKey === "btn:order");

      if (core.engine.cameraMode === "closeup" && st.phase !== "ended") {
        drawBackPill(ctx, layout.backRect, font, pressedKey === "btn:back");
        drawTopBanners(ctx, layout.topBand, layout.hudRect.y + layout.hudRect.h + 18, core, font);
        drawEditorialCaption(ctx, layout.midBand, layout.closeupCaptionY, core, font, { isFeed: false });
      } else {
        drawTopBanners(ctx, layout.topBand, layout.hudRect.y + layout.hudRect.h + 14, core, font);
        drawEditorialCaption(ctx, layout.topBand, layout.tableCaptionY, core, font, { isFeed: false });
      }

      drawSeasoningAndColaDock(ctx, layout.dockLayout, core, font, pressedKey, animTime);
    },
  };
}
