// Feed Scene (scenes/feed.js) for 《快乐解馋小猪猪：深夜性感了吃壕点》
// Strictly follows container.md Feed rules:
// - Full-bleed 100% viewport walnut table & lantern glow (zero letterboxing / picture-in-picture)
// - Independent single-tap ONLY (no hold, drag, swipe, double-tap, rapid-combo, or modal popups)
// - Tap any dish on the table to zoom in & tap to take crisp photorealistic ASMR bites right in Feed!
// - Single distinct on-theme self-drawn CTA button ("开炫完整深夜吃播") triggers dy.enterDetail()
// - Shares exact gameCore & FeastEngine state seamlessly when entering Detail!

import {
  pointInRect,
  roundRectPath,
  drawStatusCapsule,
  drawBackPill,
  drawTopBanners,
  drawEditorialCaption,
  drawFeedDetailEntryButton,
} from "../js/uiCanvas.js";

const TAP_SLOP = 22;
const TAP_TIME = 750;
const ENTRY_MIN_WIDTH = 140;

export function createScene() {
  let app = null;
  let core = null;
  let press = null;
  let cachedLayoutKey = "";
  let cachedLayout = null;
  let animTime = 0;

  function computeLayout() {
    const safe = app.safe || app.box;
    const box = app.box;
    const key = `${app.canvas.width}x${app.canvas.height}:${safe.left.toFixed(1)},${safe.top.toFixed(1)},${safe.right.toFixed(1)},${safe.bottom.toFixed(1)}:${box ? `${box.left.toFixed(1)},${box.right.toFixed(1)},${box.bottom.toFixed(1)}` : "n"}`;
    if (key === cachedLayoutKey && cachedLayout) return cachedLayout;

    const safeW = safe.right - safe.left;
    const safeH = safe.bottom - safe.top;
    const hudH = 66;
    const hudY = safe.top + 8;
    const topBand = app.centeredBand(hudY, hudY + hudH + 74);
    const hudW = Math.min(topBand.width - 12, 620);
    const hudRect = { x: topBand.cx - hudW * 0.5, y: hudY, w: hudW, h: hudH };

    // Single distinct self-drawn Detail entry button (36px above safe.bottom, height 92px)
    const entryBox = app.selfDrawnDetail
      ? app.placeCenteredHitbox({
          width: Math.min(420, safeW - 24),
          height: 92,
          preferredY: safe.bottom - 46 - 38,
          hardMinWidth: ENTRY_MIN_WIDTH,
          minHeight: 88,
          bottomGap: 36,
        })
      : null;
    const entryRect = entryBox
      ? { x: entryBox.x, y: entryBox.y, w: entryBox.width, h: entryBox.height }
      : null;

    // Back pill (only visible in Close-Up, left-aligned cleanly inside top safe band)
    const backRect = {
      x: Math.max(topBand.left + 8, hudRect.x),
      y: hudY + hudH + 14,
      w: 174,
      h: 56,
    };

    // Caption sits cleanly below HUD (Table) or above entry CTA (Close-Up)
    const tableCaptionY = hudY + hudH + 34;
    const stageTop = hudY + hudH + 58;
    const stageBottom = entryRect ? entryRect.y - 24 : safe.bottom - 36;
    const midBand = app.centeredBand(stageTop, Math.max(stageTop + 160, stageBottom));
    const stageW = Math.max(220, midBand.width);
    const stageH = Math.max(220, stageBottom - stageTop);
    const stageCx = midBand.cx;
    const stageCy = stageTop + stageH * 0.5;
    const stageScaleDesign = Math.min(stageW / 440, stageH / 548);

    // Secondary inline replay pill (shown only when all dishes are cleared in Feed)
    const replayRect = {
      x: midBand.cx - 110,
      y: entryRect ? entryRect.y - 78 : stageBottom - 68,
      w: 220,
      h: 62,
    };

    cachedLayoutKey = key;
    cachedLayout = {
      safe,
      topBand,
      midBand,
      hudRect,
      backRect,
      entryRect,
      replayRect,
      tableCaptionY,
      closeupCaptionY: entryRect ? entryRect.y - 54 : stageBottom - 44,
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

  function hitClassify(p, layout) {
    if (layout.entryRect && pointInRect(p, layout.entryRect)) return "entry";
    if (core.state.phase === "ended" && pointInRect(p, layout.replayRect)) return "replay";
    if (core.engine.cameraMode === "closeup" && core.state.phase !== "ended" && pointInRect(p, layout.backRect)) {
      return "back";
    }
    if (app.isPointInteractive(p)) return "stage";
    return null;
  }

  return {
    mount(hostApp) {
      app = hostApp;
      core = hostApp.core;
      press = null;
      cachedLayoutKey = "";
      cachedLayout = null;
      core.ensureAssetsLoading();
      core.engine.setFontFamily(app.font);
      core.audio.startBgmOnVisible();
    },

    unmount() {
      press = null;
      cachedLayoutKey = "";
      cachedLayout = null;
      app = null;
      core = null;
    },

    onLayout(sizeChanged) {
      if (sizeChanged) press = null;
      cachedLayoutKey = "";
      cachedLayout = null;
    },

    cancelPress() {
      press = null;
    },

    update(dt) {
      if (!core) return false;
      animTime += dt;
      core.update(dt, { isFeed: true });
      return true;
    },

    // Strictly independent single-tap ONLY (no hold, drag, swipe, or rapid-tap bonus!)
    onPointer(type, p, e) {
      if (!app || !core) return;
      const layout = computeLayout();
      if (type === "pointerdown") {
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          const hit = hitClassify(p, layout);
          if (hit) {
            press = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              time: e.timeStamp,
              moved: false,
              hit,
              layout,
            };
            app.invalidate();
          }
        }
        return;
      }

      if (!press || e.pointerId !== press.id) return;
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) {
        press.moved = true;
        app.invalidate();
      }

      let action;
      if (type === "pointerup" && !press.moved && e.timeStamp - press.time <= TAP_TIME) {
        const currentHit = hitClassify(p, press.layout);
        if (press.hit === "entry" && currentHit === "entry") {
          core.audio.playSoftClick();
          action = "enter-detail";
        } else if (press.hit === "replay" && currentHit === "replay") {
          core.audio.playSoftClick();
          core.startSession(true);
        } else if (press.hit === "back" && currentHit === "back") {
          core.returnFromCloseup();
        } else if (press.hit === "stage") {
          const lp = designToEngineLogical(p, press.layout);
          core.handleFeedStageTap(lp.x, lp.y);
        }
      }

      if (type === "pointerup" || type === "pointercancel") {
        press = null;
        app.invalidate();
      }
      return action;
    },

    render(ctx) {
      if (!app || !core) return;
      const layout = computeLayout();
      const sr = layout.stageRect;
      const view = app.view;
      core.engine.setFontFamily(app.font);

      // Compute pixel transform for FeastEngine's 540x960 stage centered cleanly in midBand
      const pxScale = sr.scaleDesign * view.scale;
      const pxOx = view.ox + (sr.cx - 270 * sr.scaleDesign) * view.scale;
      const pxOy = view.oy + (sr.cy - 444 * sr.scaleDesign) * view.scale;

      // Render full-bleed background + dishes + particles + steam (no golden timing arc in Feed single-tap mode)
      core.engine.renderStage(
        ctx,
        app.canvas.width,
        app.canvas.height,
        { scale: pxScale, ox: pxOx, oy: pxOy },
        { showGoldenArc: false, showTower: true, showPills: true }
      );

      // Render Canvas 2D UI in 720x1560 design coordinates
      app.applyDesignTransform(ctx);
      const font = app.font;

      drawStatusCapsule(ctx, layout.hudRect, core, font, { showTimer: false });

      if (core.engine.cameraMode === "closeup" && core.state.phase !== "ended") {
        drawBackPill(ctx, layout.backRect, font, press?.hit === "back" && !press.moved);
        drawTopBanners(ctx, layout.topBand, layout.hudRect.y + layout.hudRect.h + 18, core, font);
        drawEditorialCaption(ctx, layout.midBand, layout.closeupCaptionY, core, font, { isFeed: true });
      } else {
        drawEditorialCaption(ctx, layout.topBand, layout.tableCaptionY, core, font, { isFeed: true });
      }

      // Secondary inline replay pill if user cleared the whole table right in Feed
      if (core.state.phase === "ended") {
        const rr = layout.replayRect;
        const rp = press?.hit === "replay" && !press.moved;
        ctx.save();
        ctx.fillStyle = rp ? "rgba(74, 42, 20, 0.92)" : "rgba(32, 18, 9, 0.84)";
        roundRectPath(ctx, rr.x, rr.y, rr.w, rr.h, rr.h / 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 224, 172, 0.45)";
        ctx.lineWidth = 2;
        roundRectPath(ctx, rr.x + 1, rr.y + 1, rr.w - 2, rr.h - 2, rr.h / 2);
        ctx.stroke();
        ctx.fillStyle = "#fff5e4";
        ctx.font = `700 24px ${font}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("再来一桌", rr.x + rr.w * 0.5, rr.y + rr.h * 0.5 + 1);
        ctx.restore();
      }

      // Single prominent on-theme Detail Entry CTA Button
      if (layout.entryRect) {
        drawFeedDetailEntryButton(
          ctx,
          layout.entryRect,
          font,
          press?.hit === "entry" && !press.moved,
          animTime,
          app.drawFittedText
        );
      }
    },
  };
}
