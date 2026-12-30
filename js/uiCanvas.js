// Studio-Grade Canvas 2D UI Kit for 《快乐解馋小猪猪：深夜性感了吃壕点》
// Zero DOM, zero shadowBlur, zero per-frame CanvasGradient, zero emoji glyphs in fillText.
// Faithfully recreates the warm frosted dark-amber night-market aesthetic of HappyEat.

import { SAUCES, DISHES, ORDERABLE_DISHES, NEXT_EPISODES, GAME_CONFIG, SPECIAL_DISH_IDS } from "./gameCore.js";

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function pointInRect(p, r) {
  return Boolean(r && p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

// Crisp mini vector icons (replacing SVG/emoji in HUD & cards)
export function drawFlameIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#ff9238";
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.55);
  ctx.lineTo(s * 0.38, s * 0.04);
  ctx.lineTo(s * 0.30, s * 0.44);
  ctx.lineTo(0, s * 0.58);
  ctx.lineTo(-s * 0.30, s * 0.44);
  ctx.lineTo(-s * 0.38, s * 0.04);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffe892";
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.14);
  ctx.lineTo(s * 0.19, s * 0.22);
  ctx.lineTo(0, s * 0.44);
  ctx.lineTo(-s * 0.19, s * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawPlateIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "rgba(255, 236, 206, 0.88)";
  ctx.lineWidth = Math.max(1.8, s * 0.1);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 224, 168, 0.50)";
  ctx.lineWidth = Math.max(1.2, s * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.21, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawClockIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "rgba(255, 236, 206, 0.88)";
  ctx.lineWidth = Math.max(1.8, s * 0.1);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -s * 0.24);
  ctx.moveTo(0, 0);
  ctx.lineTo(s * 0.2, s * 0.08);
  ctx.stroke();
  ctx.restore();
}

export function drawSnowflakeIcon(ctx, cx, cy, s, color = "#90f1ef") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.6, s * 0.11);
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a) * s * 0.44;
    const dy = Math.sin(a) * s * 0.44;
    ctx.beginPath();
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(dx, dy);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawSparkleStar(ctx, cx, cy, r, color = "#ffe892") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.3;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawCheckIcon(ctx, cx, cy, s, color = "#fff6e6") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.2, s * 0.18);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.34, s * 0.02);
  ctx.lineTo(-s * 0.08, s * 0.30);
  ctx.lineTo(s * 0.38, -s * 0.28);
  ctx.stroke();
  ctx.restore();
}

export function drawBackArrowIcon(ctx, cx, cy, s, color = "#fff2dc") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.4, s * 0.15);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(s * 0.42, 0);
  ctx.lineTo(-s * 0.38, 0);
  ctx.moveTo(-s * 0.04, -s * 0.34);
  ctx.lineTo(-s * 0.38, 0);
  ctx.lineTo(-s * 0.04, s * 0.34);
  ctx.stroke();
  ctx.restore();
}

export function drawMenuIcon(ctx, cx, cy, s, color = "#ffe4b5") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.13);
  ctx.lineCap = "round";
  const w = s * 0.38;
  const g = s * 0.26;
  ctx.beginPath();
  ctx.moveTo(-w, -g);
  ctx.lineTo(w, -g);
  ctx.moveTo(-w, 0);
  ctx.lineTo(w, 0);
  ctx.moveTo(-w, g);
  ctx.lineTo(w * 0.65, g);
  ctx.stroke();
  ctx.restore();
}

// Hand-crafted vector illustrations matching all 5 curated seasonings from SAUCE_SVGS
export function drawSauceIcon(ctx, sauceId, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  const sc = size / 36;
  ctx.scale(sc, sc);
  ctx.translate(-18, -18);

  if (sauceId === "houttuynia") {
    // 3 heart leaves
    ctx.fillStyle = "#2d8a5b";
    ctx.strokeStyle = "#184d32";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(13, 15, 5.2, 3.6, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#44b578";
    ctx.beginPath();
    ctx.ellipse(23, 14, 5.2, 3.6, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#67d495";
    ctx.beginPath();
    ctx.ellipse(18.5, 10, 3.4, 4.6, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crossed root segments with signature reddish-brown nodes
    const drawRoot = (x, y, ang, w, h, fill) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = fill;
      ctx.strokeStyle = "#6c8248";
      ctx.lineWidth = 1;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#a2543d";
      ctx.fillRect(-1.4, -h / 2 + 0.2, 2.8, h - 0.4);
      ctx.restore();
    };
    drawRoot(18, 22, -0.38, 22, 6.4, "#eef4dc");
    drawRoot(19, 25, 0.45, 19, 5.6, "#e5f0cb");
  } else if (sauceId === "suansun") {
    ctx.fillStyle = "rgba(218, 44, 16, 0.82)";
    ctx.strokeStyle = "#ff8647";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(18, 24, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const drawStrip = (x1, y1, cx1, cy1, x2, y2, w1, w2, col) => {
      ctx.lineCap = "round";
      ctx.strokeStyle = "#c83d14";
      ctx.lineWidth = w1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx1, cy1, x2, y2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = w2;
      ctx.stroke();
    };
    drawStrip(8, 22, 18, 12, 28, 21, 5.2, 3.4, "#f5c65b");
    drawStrip(10, 26, 19, 18, 27, 25, 4.8, 3.0, "#ffda75");
    drawStrip(12, 16, 19, 9, 25, 15, 4.2, 2.6, "#f2ba49");

    ctx.fillStyle = "#fff4cf";
    ctx.beginPath();
    ctx.ellipse(15, 22, 1.8, 1.0, -0.3, 0, Math.PI * 2);
    ctx.ellipse(22, 24, 1.7, 0.9, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (sauceId === "wasabi") {
    ctx.fillStyle = "#417a14";
    ctx.beginPath();
    ctx.ellipse(18, 26.5, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const tiers = [
      [18, 24.5, 10, 4.2, "#78c92a", "#458214"],
      [18, 20.8, 7.6, 3.6, "#95e242", "#4e8f18"],
      [18, 16.8, 5.2, 3.0, "#aef05d", "#5ca31f"],
      [18.5, 12.6, 2.8, 2.8, "#c7f984", "#5ca31f"],
    ];
    for (const [x, y, rx, ry, fill, stroke] of tiers) {
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawSparkleStar(ctx, 27.5, 11, 3.4, "#e6ffb8");
  } else if (sauceId === "sesame") {
    ctx.fillStyle = "#9a5c24";
    ctx.strokeStyle = "#5c300f";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(18, 21.5, 12, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cf9149";
    ctx.beginPath();
    ctx.ellipse(18, 20.8, 10, 6.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#f5deb0";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(18, 20.5, 4.8, 0.3, Math.PI * 1.6);
    ctx.stroke();

    ctx.strokeStyle = "#c8873d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(18, 6.5);
    ctx.quadraticCurveTo(20, 10.5, 18, 14.5);
    ctx.stroke();

    ctx.fillStyle = "#fff6da";
    ctx.beginPath();
    ctx.ellipse(12.5, 24, 1.6, 1.0, -0.4, 0, Math.PI * 2);
    ctx.ellipse(23.5, 22.5, 1.6, 1.0, 0.35, 0, Math.PI * 2);
    ctx.ellipse(21.5, 16.5, 1.5, 0.9, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // poprocks
    const gems = [
      [13, 18, 4.5, "#ff5ca8", "#fff0f8"],
      [23.5, 18.5, 4.6, "#46e3ff", "#ecfcff"],
      [18, 25, 4.6, "#ffe05c", "#fffbe0"],
      [10, 26, 3.6, "#c084fc", "#f5ecff"],
      [26, 26, 3.6, "#7cf572", "#eeffea"],
    ];
    for (const [gx, gy, gr, fill, stroke] of gems) {
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      for (let v = 0; v < 5; v++) {
        const a = (v / 5) * Math.PI * 2 - Math.PI / 2;
        const px = gx + Math.cos(a) * gr;
        const py = gy + Math.sin(a) * gr;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    drawSparkleStar(ctx, 18, 9.8, 4.4, "#fff8c8");
    drawSparkleStar(ctx, 8.5, 10.7, 2.8, "#ff9ed2");
    drawSparkleStar(ctx, 27.5, 10.1, 2.8, "#9ef6ff");
  }
  ctx.restore();
}

// 1. Shared Top Single-Row Frosted Status Capsule (matches orig.png's amber-glass HUD!)
export function drawStatusCapsule(ctx, rect, core, font, opts = {}) {
  const { x, y, w, h } = rect;
  const st = core.state;
  const isFever = st.feverLeft > 0;
  const isHeatFull = !isFever && (st.heat >= 95 || st.spicyAlertLeft > 0);
  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;
  const isHot = !isFever && (isHeatFull || st.heat >= superThreshold);
  const showTimer = opts.showTimer !== false;

  ctx.save();
  // Soft drop shadow
  ctx.fillStyle = "rgba(10, 4, 1, 0.42)";
  roundRectPath(ctx, x, y + 4, w, h, h / 2);
  ctx.fill();

  // Frosted dark amber base
  ctx.fillStyle = "rgba(26, 14, 7, 0.80)";
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fill();

  // Subtle top highlight sheen
  ctx.fillStyle = "rgba(255, 240, 214, 0.08)";
  roundRectPath(ctx, x + 3, y + 2, w - 6, h * 0.44, h * 0.25);
  ctx.fill();

  // Crisp gold-cream border
  ctx.strokeStyle = isFever
    ? "rgba(144, 241, 239, 0.52)"
    : isHot
    ? "rgba(255, 128, 72, 0.52)"
    : "rgba(255, 224, 178, 0.28)";
  ctx.lineWidth = 2;
  roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, h / 2);
  ctx.stroke();

  const cy = y + h * 0.5;
  const fs = Math.max(20, Math.min(24, h * 0.42));
  const fsSmall = Math.max(18, Math.min(21, h * 0.36));
  ctx.textBaseline = "middle";

  // 4 balanced segments (or 3 in Feed if timer hidden)
  const padX = Math.max(16, w * 0.032);
  const innerW = w - padX * 2;
  const segScoreW = innerW * (showTimer ? 0.34 : 0.40);
  const segPlateW = innerW * (showTimer ? 0.17 : 0.22);
  const segTimerW = showTimer ? innerW * 0.17 : 0;
  const segHeatW = innerW - segScoreW - segPlateW - segTimerW;

  let curX = x + padX;

  // Segment 1: Flame + 馋哭值 + Score
  drawFlameIcon(ctx, curX + 10, cy, fs * 0.92);
  ctx.textAlign = "left";
  ctx.font = `600 ${fsSmall}px ${font}`;
  ctx.fillStyle = "rgba(255, 234, 206, 0.78)";
  ctx.fillText("馋哭值", curX + 22, cy + 1);
  ctx.font = `800 ${fs}px ${font}`;
  ctx.fillStyle = "#ffe08a";
  const scoreStr = String(Math.floor(st.score));
  const scoreX = curX + 24 + fsSmall * 3.12;
  ctx.fillText(scoreStr, scoreX, cy + 1, Math.max(36, curX + segScoreW - 8 - scoreX));

  curX += segScoreW;
  drawCapsuleDivider(ctx, curX, y, h);

  // Segment 2: Plate + 0/6
  const plateCenterX = curX + segPlateW * 0.5;
  drawPlateIcon(ctx, curX + 14, cy, fs * 0.88);
  ctx.textAlign = "left";
  ctx.font = `700 ${fs}px ${font}`;
  ctx.fillStyle = "#fff5e4";
  ctx.fillText(`${core.engine.clearedCount}/${core.sessionDishes.length}`, curX + 28, cy + 1, segPlateW - 30);

  curX += segPlateW;

  // Segment 3: Clock + Timer
  if (showTimer) {
    drawCapsuleDivider(ctx, curX, y, h);
    drawClockIcon(ctx, curX + 14, cy, fs * 0.88);
    ctx.textAlign = "left";
    ctx.font = `700 ${fs}px ${font}`;
    const urgent = st.timeLeft <= 10 && st.phase === "playing" && !st.clearedOverlay;
    ctx.fillStyle = urgent ? "#ff7b6b" : "#fff5e4";
    ctx.fillText(`${Math.ceil(st.timeLeft)}s`, curX + 28, cy + 1, segTimerW - 30);
    curX += segTimerW;
  }

  // Segment 4: Heat label + Progress track
  drawCapsuleDivider(ctx, curX, y, h);
  const heatLbl = isFever ? "冰爽" : isHeatFull ? "满辣" : "油辣";
  ctx.textAlign = "left";
  ctx.font = `700 ${fsSmall}px ${font}`;
  ctx.fillStyle = isFever ? "#90f1ef" : isHot ? "#ff8c5a" : "rgba(255, 234, 206, 0.84)";
  ctx.fillText(heatLbl, curX + 10, cy + 1);

  const trackX = curX + 10 + fsSmall * 2.25;
  const trackW = Math.max(36, x + w - padX - trackX);
  const trackH = Math.max(10, h * 0.20);
  const trackY = cy - trackH * 0.5;
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  roundRectPath(ctx, trackX, trackY, trackW, trackH, trackH / 2);
  ctx.fill();

  const ratio = isFever ? 1 : Math.max(0.03, Math.min(1, st.heat / 100));
  ctx.fillStyle = isFever ? "#5ce1e6" : isHot ? "#ff5a2a" : "#ff9b3d";
  roundRectPath(ctx, trackX, trackY, trackW * ratio, trackH, trackH / 2);
  ctx.fill();

  // Unused var guard
  void plateCenterX;
  ctx.restore();
}

function drawCapsuleDivider(ctx, x, y, h) {
  ctx.fillStyle = "rgba(255, 224, 178, 0.22)";
  ctx.fillRect(x, y + h * 0.24, 1.5, h * 0.52);
}

// 2. Close-Up Back Pill (`← 换一道菜`)
export function drawBackPill(ctx, rect, font, pressed) {
  const { x, y, w, h } = rect;
  ctx.save();
  ctx.fillStyle = pressed ? "rgba(62, 34, 16, 0.92)" : "rgba(26, 14, 7, 0.78)";
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = pressed ? "#ffe08a" : "rgba(255, 228, 184, 0.36)";
  ctx.lineWidth = 2;
  roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, h / 2);
  ctx.stroke();

  const cy = y + h * 0.5;
  drawBackArrowIcon(ctx, x + 28, cy, 24, "#fff2dc");
  ctx.fillStyle = "#fff5e4";
  ctx.font = `700 24px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("换一道菜", x + 48, cy + 1, w - 62);
  ctx.restore();
}

// 3. Compact Detail Order Pill (`点菜` / `已加菜×N`)
export function drawOrderPill(ctx, rect, specialCount, font, pressed) {
  const { x, y, w, h } = rect;
  const active = specialCount > 0;
  ctx.save();
  ctx.fillStyle = pressed
    ? "rgba(214, 118, 36, 0.92)"
    : active
    ? "rgba(182, 86, 26, 0.86)"
    : "rgba(30, 16, 8, 0.82)";
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = active ? "#ffd670" : "rgba(255, 224, 178, 0.36)";
  ctx.lineWidth = 2;
  roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, h / 2);
  ctx.stroke();

  const cy = y + h * 0.5;
  drawMenuIcon(ctx, x + 24, cy, 22, active ? "#fff8dc" : "#ffe4b5");
  ctx.fillStyle = "#fff7e8";
  ctx.font = `700 22px ${font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const label = active ? `加菜×${specialCount}` : "点菜";
  ctx.fillText(label, x + 42, cy + 1, w - 52);
  ctx.restore();
}

// 4. Close-Up Minimalist Opening Dish Header + FEVER / Heat Banners
export function drawTopBanners(ctx, band, yTop, core, font) {
  const st = core.state;
  const eng = core.engine;
  const inCloseup = eng.cameraMode === "closeup";
  const dishState = inCloseup && eng.activeDishIndex >= 0 ? eng.getDishState(eng.activeDishIndex) : null;
  const isFever = st.feverLeft > 0;
  const isHeatFull = !isFever && (st.heat >= 95 || st.spicyAlertLeft > 0);
  const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // FEVER badge
  if (isFever) {
    const bw = Math.min(280, band.width - 20);
    const bh = 46;
    const bx = band.cx - bw * 0.5;
    const by = yTop;
    ctx.fillStyle = "rgba(10, 56, 72, 0.86)";
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.strokeStyle = "#72efdd";
    ctx.lineWidth = 2;
    roundRectPath(ctx, bx + 1, by + 1, bw - 2, bh - 2, bh / 2);
    ctx.stroke();
    drawSnowflakeIcon(ctx, bx + 28, by + bh * 0.5, 22, "#90f1ef");
    ctx.font = `800 24px ${font}`;
    ctx.fillStyle = "#e6ffff";
    ctx.fillText(`冰爽 FEVER  ${st.feverLeft.toFixed(1)}s`, band.cx + 12, by + bh * 0.5 + 1, bw - 52);
    ctx.restore();
    return;
  }

  // Close-Up untouched dish title
  const hasDishActivity = Boolean(dishState && (dishState.started || (dishState.appliedSauces?.length || 0) > 0));
  const isUntouchedCloseup = Boolean(
    inCloseup &&
      dishState &&
      !hasDishActivity &&
      !dishState.cleared &&
      !st.holdingDish &&
      !st.clearedOverlay &&
      st.phase !== "ended"
  );
  if (isUntouchedCloseup) {
    const title = dishState.shortName || dishState.name;
    const tag = dishState.shortTag || "微距开吃";
    ctx.font = `800 40px ${font}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(22, 10, 4, 0.72)";
    ctx.strokeText(title, band.cx, yTop + 26, band.width);
    ctx.fillStyle = "#fff8ea";
    ctx.fillText(title, band.cx, yTop + 26, band.width);

    ctx.font = `600 22px ${font}`;
    ctx.fillStyle = "rgba(255, 224, 168, 0.88)";
    ctx.fillText(`—  ${tag}  —`, band.cx, yTop + 62, band.width);
    ctx.restore();
    return;
  }

  // Heat / Overheat alert pill (Detail only when hot)
  const hasCola = st.colaCharges > 0;
  const showHeatBanner = !isFever && st.phase !== "ended" && (isHeatFull || (st.heat >= superThreshold && hasCola));
  if (showHeatBanner) {
    const msg = isHeatFull
      ? hasCola
        ? "辣度满格！可继续吃或长按冰可乐暴走"
        : "辣度满格！继续干饭（山楂/麻酱可缓辣）"
      : "油辣预警 · 可长按冰可乐解腻暴走！";
    const bw = Math.min(band.width - 12, 520);
    const bh = 44;
    const bx = band.cx - bw * 0.5;
    const by = yTop;
    ctx.fillStyle = isHeatFull ? "rgba(138, 28, 12, 0.86)" : "rgba(92, 34, 12, 0.82)";
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.strokeStyle = isHeatFull ? "#ff8c5a" : "rgba(255, 198, 118, 0.45)";
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, bx + 1, by + 1, bw - 2, bh - 2, bh / 2);
    ctx.stroke();
    ctx.font = `700 21px ${font}`;
    ctx.fillStyle = "#fff3dc";
    ctx.fillText(msg, band.cx, by + bh * 0.5 + 1, bw - 24);
  }
  ctx.restore();
}

// 5. Borderless Editorial Caption (Table cue / Close-Up guide / Clean-Plate finale)
export function drawEditorialCaption(ctx, band, yCenter, core, font, opts = {}) {
  const st = core.state;
  const eng = core.engine;
  const inCloseup = eng.cameraMode === "closeup";
  const dishState = inCloseup && eng.activeDishIndex >= 0 ? eng.getDishState(eng.activeDishIndex) : null;
  const isFeed = Boolean(opts.isFeed);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Single-dish clean-plate editorial finale
  if (inCloseup && st.clearedOverlay) {
    const mainTxt = `咬了 ${st.clearedOverlay.bites} 口，光盘了`;
    const subTxt = st.clearedOverlay.quote || "酥香满口 · 粒米不剩";
    const hintTxt = st.clearedOverlay.allCleared
      ? `全桌${core.sessionDishes.length}道光盘达成`
      : "光盘 +1 · 点此返回餐桌";

    ctx.font = `800 34px ${font}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(18, 8, 2, 0.78)";
    ctx.strokeText(mainTxt, band.cx, yCenter - 26, band.width);
    ctx.fillStyle = "#ffe89a";
    ctx.fillText(mainTxt, band.cx, yCenter - 26, band.width);

    ctx.font = `600 22px ${font}`;
    ctx.fillStyle = "rgba(255, 244, 224, 0.92)";
    ctx.fillText(subTxt, band.cx, yCenter + 10, band.width);

    ctx.font = `600 20px ${font}`;
    ctx.fillStyle = "rgba(255, 214, 134, 0.82)";
    ctx.fillText(hintTxt, band.cx, yCenter + 40, band.width);
    ctx.restore();
    return;
  }

  // Close-Up pre-first-bite guide
  const hasDishActivity = Boolean(dishState && (dishState.started || (dishState.appliedSauces?.length || 0) > 0));
  if (inCloseup && dishState && !hasDishActivity && !dishState.cleared && !st.holdingDish && st.phase !== "ended") {
    const mainTxt = isFeed
      ? "轻点菜品开啃 · 尝一口解馋"
      : dishState.guideMain || "点哪里，啃哪里";
    const subTxt = isFeed
      ? "进完整版解锁拉丝、吸溜、五味蘸料与冰可乐"
      : dishState.closeupHint || "酥皮掉渣 · 满口留香";

    ctx.font = `800 30px ${font}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(18, 8, 2, 0.75)";
    ctx.strokeText(mainTxt, band.cx, yCenter - 14, band.width);
    ctx.fillStyle = "#fff5e0";
    ctx.fillText(mainTxt, band.cx, yCenter - 14, band.width);

    ctx.font = `600 21px ${font}`;
    ctx.fillStyle = "rgba(255, 224, 178, 0.86)";
    ctx.fillText(subTxt, band.cx, yCenter + 20, band.width);
    ctx.restore();
    return;
  }

  // Table view whisper cue
  if (!inCloseup && st.phase !== "ended") {
    const text = !eng.tableReady
      ? "热菜陆续上桌中 · 稍候开炫"
      : isFeed
      ? "轻点任意菜品开吃 · 进入享完整吃播"
      : "轻点菜品开吃 · 下方调味随便撒";
    ctx.font = `600 23px ${font}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(18, 8, 2, 0.72)";
    ctx.strokeText(text, band.cx, yCenter, band.width);
    ctx.fillStyle = "rgba(255, 240, 214, 0.92)";
    ctx.fillText(text, band.cx, yCenter, band.width);
  }
  ctx.restore();
}

// 6. Compelling On-Theme Self-Drawn Feed Detail Entry CTA Button (Warm Night-Market Lacquer Signboard!)
export function drawFeedDetailEntryButton(ctx, rect, font, pressed, time, drawFittedText, entering = false) {
  const { x, y, w, h } = rect;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const sc = pressed ? 0.96 : 1.0;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  const bx = -w * 0.5;
  const by = -h * 0.5;
  const r = h * 0.5;

  // Warm outer aura pulse
  const pulse = 0.24 + 0.10 * Math.sin(time * 3.6);
  ctx.fillStyle = `rgba(255, 168, 62, ${pulse.toFixed(3)})`;
  roundRectPath(ctx, bx - 7, by - 6, w + 14, h + 14, r + 7);
  ctx.fill();

  // Grounding shadow
  ctx.fillStyle = "rgba(12, 4, 1, 0.58)";
  roundRectPath(ctx, bx, by + 7, w, h, r);
  ctx.fill();

  // Rich warm crimson-amber signboard body (layered two-tone, zero per-frame gradient)
  ctx.fillStyle = pressed || entering ? "#d44b1e" : "#e35b24";
  roundRectPath(ctx, bx, by, w, h, r);
  ctx.fill();

  // Upper honey-gold warm bevel highlight
  ctx.fillStyle = pressed || entering ? "rgba(255, 198, 92, 0.22)" : "rgba(255, 214, 118, 0.30)";
  roundRectPath(ctx, bx + 5, by + 4, w - 10, h * 0.45, r * 0.55);
  ctx.fill();

  // Golden border rim
  ctx.strokeStyle = pressed || entering ? "#fff2c2" : "#ffd97d";
  ctx.lineWidth = 3.4;
  roundRectPath(ctx, bx + 1.7, by + 1.7, w - 3.4, h - 3.4, r);
  ctx.stroke();

  // Subtle decorative warm stars left & right (if wide enough)
  const showStars = w >= 340;
  if (showStars) {
    drawSparkleStar(ctx, bx + 34, 0, 10.5, "#fff5cc");
    drawSparkleStar(ctx, bx + w - 34, 0, 10.5, "#fff5cc");
  }

  // Crisp fitted CTA label (never squashed!)
  ctx.fillStyle = "#fffdf5";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = entering
    ? "正在进入大桌面…"
    : w < 180
    ? "进大桌面"
    : "进大桌面，看全部美食";
  const textMaxW = w - (showStars ? 88 : 28);
  if (typeof drawFittedText === "function") {
    drawFittedText(ctx, label, 0, 1, textMaxW, h - 18, {
      fontSize: 38,
      minFontSize: 24,
      fontFamily: font,
      fontWeight: "800",
      lineHeight: 1.12,
      maxLines: 2,
    });
  } else {
    ctx.font = `800 36px ${font}`;
    ctx.fillText(label, 0, 1, textMaxW);
  }
  ctx.restore();
}

// 7. Detail Bottom Unified Seasoning Dock + Frosted-Ice Cola Hold Button
export function drawSeasoningAndColaDock(ctx, layout, core, font, pressedKey, time) {
  const { sauceRects, colaRect } = layout;
  const st = core.state;
  const eng = core.engine;
  const inCloseup = eng.cameraMode === "closeup";
  const dishState = inCloseup && eng.activeDishIndex >= 0 ? eng.getDishState(eng.activeDishIndex) : null;
  const appliedSet = new Set(dishState?.appliedSauces || []);
  const selectedId = inCloseup && !st.clearedOverlay ? st.activeSauceId : st.armedSauceId;
  const disabled = st.phase === "ended" || st.phase === "timeout_prompt";

  ctx.save();
  for (let i = 0; i < SAUCES.length; i++) {
    const sauce = SAUCES[i];
    const r = sauceRects[i];
    if (!r) continue;
    const isSel = selectedId === sauce.id;
    const isApplied = inCloseup && appliedSet.has(sauce.id);
    const isPressed = pressedKey === `sauce:${sauce.id}`;

    ctx.save();
    if (disabled) ctx.globalAlpha = 0.55;

    // Grounding shadow
    ctx.fillStyle = "rgba(10, 4, 1, 0.44)";
    roundRectPath(ctx, r.x, r.y + 4, r.w, r.h, 20);
    ctx.fill();

    // Dark frosted amber tile
    ctx.fillStyle = isPressed
      ? "rgba(86, 48, 22, 0.92)"
      : isSel
      ? "rgba(64, 36, 16, 0.90)"
      : "rgba(32, 18, 9, 0.80)";
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 20);
    ctx.fill();

    // Subtle glass top lip
    ctx.fillStyle = "rgba(255, 240, 214, 0.08)";
    roundRectPath(ctx, r.x + 2, r.y + 2, r.w - 4, r.h * 0.42, 16);
    ctx.fill();

    // Border highlight
    ctx.strokeStyle = isSel ? sauce.accent : isApplied ? "rgba(255, 220, 130, 0.65)" : "rgba(255, 224, 178, 0.28)";
    ctx.lineWidth = isSel ? 2.6 : 1.6;
    roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 20);
    ctx.stroke();

    // Applied indicator dot in upper-right corner
    if (isApplied) {
      ctx.fillStyle = sauce.accent;
      ctx.beginPath();
      ctx.arc(r.x + r.w - 12, r.y + 12, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bespoke hand-crafted seasoning vector icon
    const icoSize = Math.min(r.w * 0.56, r.h * 0.48, 48);
    drawSauceIcon(ctx, sauce.id, r.x + r.w * 0.5, r.y + r.h * 0.40, icoSize);

    // Label
    ctx.fillStyle = isSel ? "#fffdf5" : "rgba(255, 244, 224, 0.92)";
    ctx.font = `700 ${Math.max(17, Math.min(20, Math.floor(r.w * 0.23)))}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sauce.shortName, r.x + r.w * 0.5, r.y + r.h * 0.79, r.w - 8);
    ctx.restore();
  }

  // Frosted-Ice Cola Hold Button
  if (colaRect) {
    const cr = colaRect;
    const isFever = st.feverLeft > 0;
    const hasCola = st.colaCharges > 0;
    const isHeatFull = !isFever && (st.heat >= 95 || st.spicyAlertLeft > 0);
    const minHeatUrge = GAME_CONFIG.feverTriggerMinHeat ?? 35;
    const superThreshold = GAME_CONFIG.superFeverThreshold ?? 72;
    const urge = hasCola && !isFever && (st.heat >= minHeatUrge || isHeatFull) && st.phase !== "ended";
    const superUrge = hasCola && !isFever && (st.heat >= superThreshold || isHeatFull) && st.phase !== "ended";

    ctx.save();
    if (!hasCola || st.phase === "ended") ctx.globalAlpha = 0.52;

    // Pulse aura when hot
    if (urge || st.holdingCola) {
      const p = 0.24 + 0.16 * Math.sin(time * (superUrge ? 8 : 5));
      ctx.fillStyle = isHeatFull
        ? `rgba(255, 118, 62, ${p.toFixed(3)})`
        : `rgba(88, 226, 245, ${p.toFixed(3)})`;
      roundRectPath(ctx, cr.x - 5, cr.y - 5, cr.w + 10, cr.h + 10, 24);
      ctx.fill();
    }

    // Shadow + icy frosted body
    ctx.fillStyle = "rgba(8, 16, 24, 0.48)";
    roundRectPath(ctx, cr.x, cr.y + 4, cr.w, cr.h, 20);
    ctx.fill();

    ctx.fillStyle = st.holdingCola
      ? "rgba(22, 82, 108, 0.94)"
      : superUrge
      ? "rgba(20, 62, 86, 0.90)"
      : "rgba(22, 42, 58, 0.86)";
    roundRectPath(ctx, cr.x, cr.y, cr.w, cr.h, 20);
    ctx.fill();

    ctx.strokeStyle = st.holdingCola
      ? "#90f1ef"
      : superUrge
      ? "#5ce1e6"
      : "rgba(156, 228, 245, 0.45)";
    ctx.lineWidth = st.holdingCola || superUrge ? 2.6 : 1.8;
    roundRectPath(ctx, cr.x + 1, cr.y + 1, cr.w - 2, cr.h - 2, 20);
    ctx.stroke();

    // Cola sprite image (or icy glass fallback)
    const colaImg = eng.images?.prop_cola;
    if (colaImg) {
      const ih = cr.h * 0.62;
      const iw = ih * (colaImg.width / Math.max(1, colaImg.height));
      ctx.drawImage(colaImg, cr.x + cr.w * 0.5 - iw * 0.5, cr.y + 6, iw, ih);
    } else {
      drawSnowflakeIcon(ctx, cr.x + cr.w * 0.5, cr.y + cr.h * 0.38, 28, "#90f1ef");
    }

    // Circular hold progress arc
    if (st.holdingCola && eng.colaDrinkProgress > 0) {
      const cx = cr.x + cr.w * 0.5;
      const cy = cr.y + cr.h * 0.44;
      const rr = Math.min(cr.w, cr.h) * 0.4;
      ctx.strokeStyle = "#90f1ef";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + eng.colaDrinkProgress * Math.PI * 2);
      ctx.stroke();
    }

    // Tag text
    const tagTxt = !hasCola
      ? "已喝光"
      : isHeatFull
      ? "长按暴走!"
      : superUrge
      ? "长按暴走!"
      : urge
      ? "长按解腻"
      : `解腻×${st.colaCharges}`;
    ctx.fillStyle = superUrge ? "#a8f8ff" : "#e4faff";
    ctx.font = `800 ${Math.max(16, Math.min(19, Math.floor(cr.w * 0.21)))}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagTxt, cr.x + cr.w * 0.5, cr.y + cr.h * 0.82, cr.w - 8);

    // Floating callout pill above cola button when hot or tapped early
    const canShowCallout = hasCola && !isFever && !st.holdingCola && st.phase !== "ended";
    if (canShowCallout && (st.colaTapHintLeft > 0 || isHeatFull || st.heat >= minHeatUrge)) {
      const calloutTxt =
        st.colaTapHintLeft > 0
          ? "按住半秒一口闷！"
          : isHeatFull
          ? "辣满！按住暴走"
          : st.heat >= superThreshold
          ? "按住触发暴走！"
          : "可喝冰可乐解腻";
      ctx.font = `700 18px ${font}`;
      const cw = Math.max(146, ctx.measureText(calloutTxt).width + 24);
      const ch = 34;
      const cx = Math.min(cr.x + cr.w - cw, cr.x + cr.w * 0.5 - cw * 0.5);
      const cy = cr.y - ch - 10;
      ctx.fillStyle = isHeatFull ? "rgba(182, 42, 16, 0.92)" : "rgba(14, 72, 92, 0.92)";
      roundRectPath(ctx, cx, cy, cw, ch, ch / 2);
      ctx.fill();
      ctx.strokeStyle = isHeatFull ? "#ffb26b" : "#90f1ef";
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, cx + 1, cy + 1, cw - 2, ch - 2, ch / 2);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(calloutTxt, cx + cw * 0.5, cy + ch * 0.5 + 1, cw - 14);
    }
    ctx.restore();
  }
  ctx.restore();
}

// 8. Detail Inline Zero-Waste Timeout Card (replaces #timeout-dialog)
export function drawInlineTimeoutCard(ctx, band, core, font, hitRects, pressedKey) {
  const st = core.state;
  const remaining = Math.max(1, core.sessionDishes.length - core.engine.clearedCount);
  const overtimeSec = GAME_CONFIG.overtimeSeconds ?? 20;
  const cardW = Math.min(band.width - 16, 560);
  const cardH = st.overtimeUsed ? 330 : 420;
  const x = band.cx - cardW * 0.5;
  const y = band.cy - cardH * 0.5;

  ctx.save();
  // Warm inline stage card (never darkens host chrome!)
  ctx.fillStyle = "rgba(14, 6, 2, 0.52)";
  roundRectPath(ctx, x, y + 8, cardW, cardH, 32);
  ctx.fill();

  ctx.fillStyle = "rgba(38, 20, 10, 0.95)";
  roundRectPath(ctx, x, y, cardW, cardH, 32);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 214, 134, 0.52)";
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, x + 1, y + 1, cardW - 2, cardH - 2, 32);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 36px ${font}`;
  ctx.fillStyle = "#ffe8a6";
  ctx.fillText("深夜食堂快打烊啦", band.cx, y + 66, cardW - 44);

  ctx.font = `600 24px ${font}`;
  ctx.fillStyle = "rgba(255, 238, 210, 0.88)";
  ctx.fillText(`还差最后 ${remaining} 道菜就能全桌光盘！`, band.cx, y + 122, cardW - 44);

  const btnW = cardW - 56;
  const btnH = 88;
  let btnY = y + 178;

  if (!st.overtimeUsed) {
    const rOver = { x: band.cx - btnW * 0.5, y: btnY, w: btnW, h: btnH };
    hitRects.timeoutOvertime = rOver;
    const pr = pressedKey === "timeout:overtime";
    ctx.fillStyle = pr ? "#1696b8" : "#1eb2d4";
    roundRectPath(ctx, rOver.x, rOver.y, rOver.w, rOver.h, 24);
    ctx.fill();
    ctx.strokeStyle = "#a8f8ff";
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, rOver.x + 1, rOver.y + 1, rOver.w - 2, rOver.h - 2, 24);
    ctx.stroke();
    ctx.font = `800 28px ${font}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`冰饮加时 +${overtimeSec}秒冲刺光盘！`, band.cx, rOver.y + rOver.h * 0.5 + 1, btnW - 24);
    btnY += btnH + 22;
  }

  const rPack = { x: band.cx - btnW * 0.5, y: btnY, w: btnW, h: btnH };
  hitRects.timeoutPackup = rPack;
  const pr2 = pressedKey === "timeout:packup";
  ctx.fillStyle = pr2 ? "rgba(86, 48, 22, 0.96)" : "rgba(62, 34, 16, 0.92)";
  roundRectPath(ctx, rPack.x, rPack.y, rPack.w, rPack.h, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 224, 172, 0.45)";
  ctx.lineWidth = 2;
  roundRectPath(ctx, rPack.x + 1, rPack.y + 1, rPack.w - 2, rPack.h - 2, 24);
  ctx.stroke();
  ctx.font = `700 26px ${font}`;
  ctx.fillStyle = "#fff2dc";
  ctx.fillText("老板免费打包带走（粒米不浪费）", band.cx, rPack.y + rPack.h * 0.5 + 1, btnW - 24);
  ctx.restore();
}

// 9. Detail Inline Eating IQ Settlement Card (replaces #result-dialog)
export function drawInlineResultCard(ctx, band, core, font, hitRects, pressedKey) {
  const res = core.state.resultData;
  if (!res) return;
  const cardW = Math.min(band.width - 12, 590);
  const cardH = Math.min(band.h - 16, 980);
  const x = band.cx - cardW * 0.5;
  const y = band.cy - cardH * 0.5;

  ctx.save();
  ctx.fillStyle = "rgba(14, 6, 2, 0.58)";
  roundRectPath(ctx, x, y + 8, cardW, cardH, 32);
  ctx.fill();

  ctx.fillStyle = "rgba(34, 18, 9, 0.96)";
  roundRectPath(ctx, x, y, cardW, cardH, 32);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 214, 134, 0.55)";
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, x + 1, y + 1, cardW - 2, cardH - 2, 32);
  ctx.stroke();

  const innerW = cardW - 44;
  let cy = y + 48;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Title + beat line
  ctx.font = `800 34px ${font}`;
  ctx.fillStyle = "#ffe89a";
  ctx.fillText(res.clearedAll ? "全桌光盘大胜利！" : "温馨打包 · 粒米不浪费", band.cx, cy, innerW);
  cy += 38;
  ctx.font = `600 22px ${font}`;
  ctx.fillStyle = "rgba(255, 234, 202, 0.86)";
  ctx.fillText(`吃商 ${res.iq} 分 · 超过 ${res.beatPct}% 深夜干饭党`, band.cx, cy, innerW);

  // Eating IQ Diagnosis Inner Card
  cy += 26;
  const diagH = 226;
  const diagX = x + 22;
  ctx.fillStyle = "rgba(56, 30, 14, 0.92)";
  roundRectPath(ctx, diagX, cy, innerW, diagH, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 210, 120, 0.42)";
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, diagX + 1, cy + 1, innerW - 2, diagH - 2, 24);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = `600 20px ${font}`;
  ctx.fillStyle = "rgba(255, 224, 172, 0.80)";
  ctx.fillText("你的吃商确诊为", diagX + 22, cy + 32);

  // IQ Pill upper-right
  const pillW = 136;
  const pillH = 40;
  const px = diagX + innerW - pillW - 18;
  const py = cy + 14;
  ctx.fillStyle = "rgba(232, 118, 32, 0.92)";
  roundRectPath(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.font = `800 22px ${font}`;
  ctx.fillStyle = "#fffdf5";
  ctx.fillText(`吃商 ${res.iq} 分`, px + pillW * 0.5, py + pillH * 0.5 + 1);

  // Archetype Title + 4-letter code
  ctx.textAlign = "left";
  ctx.font = `800 40px ${font}`;
  ctx.fillStyle = "#fff7df";
  ctx.fillText(res.rank.type, diagX + 22, cy + 90, innerW - 140);

  ctx.textAlign = "right";
  ctx.font = `800 24px ${font}`;
  ctx.fillStyle = "#ffd166";
  ctx.fillText(res.rank.code, diagX + innerW - 22, cy + 92);

  // Two funny signature lines
  const lines = res.rank.lines || [];
  ctx.textAlign = "left";
  ctx.font = `600 22px ${font}`;
  for (let i = 0; i < 2; i++) {
    const ly = cy + 146 + i * 42;
    ctx.fillStyle = i === 0 ? "#f5bd38" : "#77bf6d";
    ctx.beginPath();
    ctx.arc(diagX + 32, ly, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff3dc";
    ctx.fillText(lines[i] || "", diagX + 52, ly + 1, innerW - 72);
  }

  // 3 Stats boxes
  cy += diagH + 18;
  const statGap = 12;
  const statW = (innerW - statGap * 2) / 3;
  const statH = 88;
  const stats = [
    ["馋哭值", String(res.finalScore), "#ffe08a"],
    ["光盘数", res.plates, "#fff5e4"],
    ["总撕咬", res.bites, "#fff5e4"],
  ];
  for (let i = 0; i < 3; i++) {
    const sx = diagX + i * (statW + statGap);
    ctx.fillStyle = "rgba(255, 236, 206, 0.08)";
    roundRectPath(ctx, sx, cy, statW, statH, 18);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.font = `600 19px ${font}`;
    ctx.fillStyle = "rgba(255, 224, 178, 0.78)";
    ctx.fillText(stats[i][0], sx + statW * 0.5, cy + 28, statW - 10);
    ctx.font = `800 26px ${font}`;
    ctx.fillStyle = stats[i][2];
    ctx.fillText(stats[i][1], sx + statW * 0.5, cy + 62, statW - 10);
  }

  // Best score / time bonus line
  cy += statH + 26;
  ctx.textAlign = "center";
  ctx.font = `600 20px ${font}`;
  ctx.fillStyle = "rgba(255, 224, 168, 0.84)";
  const bonusStr =
    res.timeBonus > 0
      ? `含极速光盘加分 +${res.timeBonus} · 最高吃商 ${core.save.bestEatIQ} 分`
      : `最佳战绩 ${core.save.bestScore} · 最高吃商 ${core.save.bestEatIQ} 分`;
  ctx.fillText(bonusStr, band.cx, cy, innerW);

  // Badges row (up to 3 pills)
  cy += 24;
  if (res.badges.length > 0) {
    const showBadges = res.badges.slice(0, 3);
    const pillGap = 10;
    const bpW = (innerW - pillGap * (showBadges.length - 1)) / showBadges.length;
    for (let i = 0; i < showBadges.length; i++) {
      const b = showBadges[i];
      const bx = diagX + i * (bpW + pillGap);
      ctx.fillStyle = b.cool ? "rgba(22, 96, 118, 0.82)" : "rgba(132, 62, 22, 0.82)";
      roundRectPath(ctx, bx, cy, bpW, 38, 19);
      ctx.fill();
      ctx.font = `700 18px ${font}`;
      ctx.fillStyle = "#fff6e4";
      ctx.fillText(b.text, bx + bpW * 0.5, cy + 20, bpW - 14);
    }
    cy += 54;
  } else {
    cy += 16;
  }

  // Next-round special dish teaser toggles
  ctx.font = `700 21px ${font}`;
  ctx.fillStyle = "#ffd98a";
  ctx.fillText("招牌加菜点单 · 点选后下局立刻上桌！", band.cx, cy + 8, innerW);
  cy += 28;

  const tGap = 12;
  const tW = (innerW - tGap * (NEXT_EPISODES.length - 1)) / NEXT_EPISODES.length;
  const tH = 120;
  hitRects.teaserCards = [];
  for (let i = 0; i < NEXT_EPISODES.length; i++) {
    const ep = NEXT_EPISODES[i];
    const ordered = core.save.selectedDishIds.includes(ep.id);
    const tr = { x: diagX + i * (tW + tGap), y: cy, w: tW, h: tH, id: ep.id };
    hitRects.teaserCards.push(tr);

    ctx.fillStyle = ordered ? "rgba(166, 78, 22, 0.90)" : "rgba(255, 236, 206, 0.08)";
    roundRectPath(ctx, tr.x, tr.y, tr.w, tr.h, 18);
    ctx.fill();
    ctx.strokeStyle = ordered ? "#ffd670" : "rgba(255, 224, 178, 0.28)";
    ctx.lineWidth = ordered ? 2.4 : 1.5;
    roundRectPath(ctx, tr.x + 1, tr.y + 1, tr.w - 2, tr.h - 2, 18);
    ctx.stroke();

    ctx.font = `700 18px ${font}`;
    ctx.fillStyle = ordered ? "#ffe89a" : "rgba(255, 224, 178, 0.78)";
    ctx.fillText(ordered ? "已点上桌" : "+ 下局加菜", tr.x + tr.w * 0.5, tr.y + 28, tr.w - 10);

    ctx.font = `800 22px ${font}`;
    ctx.fillStyle = "#fff8ea";
    ctx.fillText(ep.shortName, tr.x + tr.w * 0.5, tr.y + 64, tr.w - 10);

    ctx.font = `600 17px ${font}`;
    ctx.fillStyle = "rgba(255, 230, 192, 0.72)";
    ctx.fillText(`${ep.votes + (ordered ? 1 : 0)}人点`, tr.x + tr.w * 0.5, tr.y + 96, tr.w - 10);
  }

  // Replay primary CTA at bottom of card
  const rBtnH = 88;
  const rBtnY = Math.min(y + cardH - rBtnH - 22, cy + tH + 22);
  const rReplay = { x: diagX, y: rBtnY, w: innerW, h: rBtnH };
  hitRects.resultReplay = rReplay;
  const pr = pressedKey === "result:replay";
  ctx.fillStyle = pr ? "#d44b1e" : "#e35b24";
  roundRectPath(ctx, rReplay.x, rReplay.y, rReplay.w, rReplay.h, 24);
  ctx.fill();
  ctx.strokeStyle = "#ffd97d";
  ctx.lineWidth = 2.6;
  roundRectPath(ctx, rReplay.x + 1, rReplay.y + 1, rReplay.w - 2, rReplay.h - 2, 24);
  ctx.stroke();

  const specialCount = core.save.selectedDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
  const replayLbl = specialCount > 0 ? `带已点 ${specialCount} 道加菜再来一桌` : "再来一桌";
  ctx.font = `800 30px ${font}`;
  ctx.fillStyle = "#fffdf5";
  ctx.fillText(replayLbl, band.cx, rReplay.y + rReplay.h * 0.5 + 1, innerW - 24);
  ctx.restore();
}

// 10. Detail Inline Free Dish Ordering View (replaces #order-dialog)
export function drawInlineOrderView(ctx, band, core, font, hitRects, pressedKey) {
  const st = core.state;
  const cardW = Math.min(band.width - 12, 600);
  const cardH = Math.min(band.h - 16, 736);
  const x = band.cx - cardW * 0.5;
  const y = band.cy - cardH * 0.5;
  const innerW = cardW - 44;
  const leftX = x + 22;

  ctx.save();
  ctx.fillStyle = "rgba(12, 5, 2, 0.56)";
  roundRectPath(ctx, x, y + 8, cardW, cardH, 32);
  ctx.fill();
  ctx.fillStyle = "rgba(34, 18, 9, 0.96)";
  roundRectPath(ctx, x, y, cardW, cardH, 32);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 214, 134, 0.55)";
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, x + 1, y + 1, cardW - 2, cardH - 2, 32);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let cy = y + 46;
  ctx.font = `800 34px ${font}`;
  ctx.fillStyle = "#ffe89a";
  ctx.fillText("深夜食堂 · 自由点菜", band.cx, cy, innerW);

  cy += 38;
  const specialCount = st.draftDishIds.filter((id) => SPECIAL_DISH_IDS.has(id)).length;
  ctx.font = `600 22px ${font}`;
  ctx.fillStyle = st.orderNoticeText ? "#ffb26b" : "rgba(255, 234, 202, 0.86)";
  ctx.fillText(
    st.orderNoticeText || `已选 ${st.draftDishIds.length}/6 道 · 含 ${specialCount} 道招牌加菜`,
    band.cx,
    cy,
    innerW
  );

  hitRects.orderCards = [];
  const drawGroup = (title, list, cols, startY, cardHeight, isSpecial) => {
    ctx.textAlign = "left";
    ctx.font = `700 22px ${font}`;
    ctx.fillStyle = isSpecial ? "#ffd670" : "rgba(255, 230, 192, 0.86)";
    ctx.fillText(title, leftX, startY);

    const gap = 12;
    const cw = (innerW - gap * (cols - 1)) / cols;
    let curY = startY + 24;
    for (let i = 0; i < list.length; i++) {
      const dish = list[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx0 = leftX + col * (cw + gap);
      const cy0 = curY + row * (cardHeight + gap);
      const selected = st.draftDishIds.includes(dish.id);
      const rect = { x: cx0, y: cy0, w: cw, h: cardHeight, id: dish.id };
      hitRects.orderCards.push(rect);

      ctx.fillStyle = selected
        ? isSpecial
          ? "rgba(176, 82, 22, 0.92)"
          : "rgba(128, 66, 24, 0.90)"
        : "rgba(255, 236, 206, 0.08)";
      roundRectPath(ctx, cx0, cy0, cw, cardHeight, 18);
      ctx.fill();
      ctx.strokeStyle = selected ? "#ffd670" : "rgba(255, 224, 178, 0.25)";
      ctx.lineWidth = selected ? 2.4 : 1.4;
      roundRectPath(ctx, cx0 + 1, cy0 + 1, cw - 2, cardHeight - 2, 18);
      ctx.stroke();

      // Badge top-right
      const badgeR = 14;
      const bx = cx0 + cw - 20;
      const by = cy0 + 20;
      ctx.fillStyle = selected ? "#ffd670" : "rgba(255, 236, 206, 0.16)";
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fill();
      if (selected) {
        drawCheckIcon(ctx, bx, by, 18, "#3a1909");
      } else {
        ctx.fillStyle = "#fff5e4";
        ctx.textAlign = "center";
        ctx.font = `700 20px ${font}`;
        ctx.fillText("+", bx, by + 1);
      }

      ctx.textAlign = "center";
      ctx.font = `800 22px ${font}`;
      ctx.fillStyle = "#fff8ea";
      ctx.fillText(dish.shortName, cx0 + cw * 0.5, cy0 + cardHeight * 0.44, cw - 14);

      ctx.font = `600 17px ${font}`;
      ctx.fillStyle = "rgba(255, 228, 186, 0.80)";
      ctx.fillText(dish.shortTag || "", cx0 + cw * 0.5, cy0 + cardHeight * 0.76, cw - 14);
    }
    const rows = Math.ceil(list.length / cols);
    return curY + rows * (cardHeight + gap) + 14;
  };

  cy += 36;
  cy = drawGroup("★ 招牌加菜", ORDERABLE_DISHES, 3, cy, 104, true);
  cy = drawGroup("经典常驻", DISHES, 3, cy, 100, false);

  // Action buttons at bottom
  const btnH = 84;
  const subH = 72;
  const serveY = Math.min(y + cardH - btnH - subH - 36, cy + 6);
  const rServe = { x: leftX, y: serveY, w: innerW, h: btnH };
  hitRects.orderServe = rServe;
  const prServe = pressedKey === "order:serve";
  ctx.fillStyle = prServe ? "#d44b1e" : "#e35b24";
  roundRectPath(ctx, rServe.x, rServe.y, rServe.w, rServe.h, 24);
  ctx.fill();
  ctx.strokeStyle = "#ffd97d";
  ctx.lineWidth = 2.6;
  roundRectPath(ctx, rServe.x + 1, rServe.y + 1, rServe.w - 2, rServe.h - 2, 24);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = `800 30px ${font}`;
  ctx.fillStyle = "#fffdf5";
  ctx.fillText("立刻上菜开炫！", band.cx, rServe.y + rServe.h * 0.5 + 1);

  const rowY = serveY + btnH + 14;
  const halfW = (innerW - 14) * 0.5;
  const rReset = { x: leftX, y: rowY, w: halfW, h: subH };
  const rClose = { x: leftX + halfW + 14, y: rowY, w: halfW, h: subH };
  hitRects.orderReset = rReset;
  hitRects.orderClose = rClose;

  for (const [r, lbl, key] of [
    [rReset, "恢复默认 6 道", "order:reset"],
    [rClose, "返回餐桌", "order:close"],
  ]) {
    ctx.fillStyle = pressedKey === key ? "rgba(86, 48, 22, 0.94)" : "rgba(58, 32, 15, 0.88)";
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 224, 178, 0.36)";
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 20);
    ctx.stroke();
    ctx.font = `700 24px ${font}`;
    ctx.fillStyle = "#fff3dc";
    ctx.fillText(lbl, r.x + r.w * 0.5, r.y + r.h * 0.5 + 1, r.w - 16);
  }
  ctx.restore();
}
