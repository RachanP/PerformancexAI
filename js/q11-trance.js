/**
 * Silenced Voices — Scene 11 (Q11: trance_waves) Real-Time Renderer
 * 4-edge solid black water & thick ink lines creeping inward over 30s,
 * driven by actor position/velocity in Mode B ("chase": black waves lunge toward actor).
 *
 * Designed to run in browser (window.SV_Q11_TRANCE) and export pure helpers for Node tests.
 */
(function (global) {
  const MAX_TRAILS = 28;
  const TRAIL_LIFETIME_SEC = 2.6;
  const TRAIL_MIN_DIST = 0.014;
  const TRAIL_MIN_DT = 0.075;

  const trailPool = [];
  let lastTrailUpdateTime = -1;
  let lastSampleTime = -1;
  let lastSampleX = null;
  let lastSampleY = null;
  const smoothShift = { x: 0, y: 0 };

  // Reverse-synced watercolor/ink luma matte video slots ("center" at p, "wing" at wingP)
  const maskSlots = Object.create(null);
  const maskBlobUrlBySrc = Object.create(null);

  function computeReverseMaskTime(progress, durationSec = 6.0) {
    const p = clamp(progress, 0, 1);
    const dur = Math.max(0.2, Number.isFinite(durationSec) ? durationSec : 6.0);
    // Start slightly below pure-white tail (88% of clip) so ink begins creeping in early
    const maxT = Math.max(0.05, Math.min(dur - 0.05, dur * 0.88));
    const minT = 0.02;
    return clamp(minT + (1 - p) * (maxT - minT), minT, maxT);
  }

  function resolveMaskBlobUrl(src, onUrl) {
    if (maskBlobUrlBySrc[src]) {
      onUrl(maskBlobUrlBySrc[src]);
      return;
    }
    if (typeof fetch !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      onUrl(src);
      return;
    }
    fetch(src)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob) {
          onUrl(src);
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        maskBlobUrlBySrc[src] = blobUrl;
        onUrl(blobUrl);
      })
      .catch(() => onUrl(src));
  }

  function getOrCreateMaskSlot(slotKey, src) {
    if (typeof document === "undefined" || !src) return null;
    const existing = maskSlots[slotKey];
    if (existing && existing.src === src) return existing;

    const vid = document.createElement("video");
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = "auto";
    vid.style.position = "fixed";
    vid.style.left = "-9999px";
    vid.style.top = "0";
    vid.style.width = "16px";
    vid.style.height = "9px";
    vid.style.opacity = "0.001";
    vid.style.pointerEvents = "none";
    document.body?.appendChild(vid);

    const prevBuf = document.createElement("canvas");
    prevBuf.width = 480;
    prevBuf.height = 270;
    const prevCtx = prevBuf.getContext("2d");

    const curBuf = document.createElement("canvas");
    curBuf.width = 480;
    curBuf.height = 270;
    const curCtx = curBuf.getContext("2d");

    const slot = {
      src,
      video: vid,
      duration: 6.0,
      ready: false,
      hasFrame: false,
      hasPrev: false,
      lastTargetP: 0,
      prevBuf,
      prevCtx,
      curBuf,
      curCtx,
      blendStartMs: 0,
      blendDurMs: 170
    };

    const captureFrame = () => {
      if (!vid.videoWidth || !vid.videoHeight) return;
      if (slot.hasFrame) {
        prevCtx.clearRect(0, 0, prevBuf.width, prevBuf.height);
        prevCtx.drawImage(curBuf, 0, 0);
        slot.hasPrev = true;
      }
      curCtx.clearRect(0, 0, curBuf.width, curBuf.height);
      curCtx.drawImage(vid, 0, 0, curBuf.width, curBuf.height);
      slot.hasFrame = true;
      slot.blendStartMs = typeof performance !== "undefined" ? performance.now() : 0;
    };

    vid.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0.2) {
        slot.duration = vid.duration;
      }
      slot.ready = true;
      try {
        vid.currentTime = computeReverseMaskTime(slot.lastTargetP, slot.duration);
      } catch (_) {}
    });

    vid.addEventListener("seeked", captureFrame);

    // Load via Blob URL so exact reverse seeking works 100% reliably on ANY static server (even python http.server)
    resolveMaskBlobUrl(src, (playableUrl) => {
      vid.src = playableUrl;
      try { vid.load(); } catch (_) {}
    });

    maskSlots[slotKey] = slot;
    return slot;
  }

  function syncMaskSlot(slot, p) {
    if (!slot) return;
    slot.lastTargetP = clamp(p, 0, 1);
    if (!slot.ready || slot.video.seeking) return;
    const target = computeReverseMaskTime(p, slot.duration);
    if (!slot.hasFrame || Math.abs(slot.video.currentTime - target) >= 0.045) {
      try {
        slot.video.currentTime = target;
      } catch (_) {}
    }
  }

  function drawReverseInkMask(ctx, w, h, slot, p, shiftX, shiftY, scale = 1.12) {
    if (!slot || !slot.hasFrame) return false;
    const nowMs = typeof performance !== "undefined" ? performance.now() : 0;
    const blend = slot.hasPrev ? clamp((nowMs - slot.blendStartMs) / slot.blendDurMs, 0, 1) : 1;
    // Unified fade-in for surround, video, and feathered edges -> zero 1px seam at any p
    const fadeIn = clamp(p / 0.10, 0, 1);
    if (fadeIn <= 0.001) return true;

    const dw = w * scale;
    const dh = h * scale;
    const dx = (w - dw) * 0.5 + shiftX * w;
    const dy = (h - dh) * 0.5 + shiftY * h;

    ctx.save();
    // Flood outside the shifted watercolor mask with matching opacity black
    ctx.fillStyle = `rgba(0, 0, 0, ${fadeIn.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);

    // Draw reversed watercolor video centered on performer (white = open water, black = creeping ink)
    if (slot.hasPrev && blend < 0.999) {
      ctx.globalAlpha = fadeIn;
      ctx.drawImage(slot.prevBuf, dx, dy, dw, dh);
      ctx.globalAlpha = fadeIn * blend;
      ctx.drawImage(slot.curBuf, dx, dy, dw, dh);
    } else {
      ctx.globalAlpha = fadeIn;
      ctx.drawImage(slot.curBuf, dx, dy, dw, dh);
    }

    // Soft feathered black border along all 4 inside edges of the shifted video rect
    ctx.globalAlpha = fadeIn;
    const fx = dw * 0.2;
    const fy = dh * 0.22;

    const gL = ctx.createLinearGradient(dx, 0, dx + fx, 0);
    gL.addColorStop(0, "rgba(0,0,0,1)");
    gL.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gL;
    ctx.fillRect(dx, dy, fx, dh);

    const gR = ctx.createLinearGradient(dx + dw, 0, dx + dw - fx, 0);
    gR.addColorStop(0, "rgba(0,0,0,1)");
    gR.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gR;
    ctx.fillRect(dx + dw - fx, dy, fx, dh);

    const gT = ctx.createLinearGradient(0, dy, 0, dy + fy);
    gT.addColorStop(0, "rgba(0,0,0,1)");
    gT.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gT;
    ctx.fillRect(dx, dy, dw, fy);

    const gB = ctx.createLinearGradient(0, dy + dh, 0, dy + dh - fy);
    gB.addColorStop(0, "rgba(0,0,0,1)");
    gB.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gB;
    ctx.fillRect(dx, dy + dh - fy, dw, fy);

    ctx.restore();
    return true;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  }

  function lerp(a, b, t) {
    return a + (b - a) * clamp(t, 0, 1);
  }

  /**
   * Monotonic easing curve mapping normalized time p (0..1) -> encroachment depth (0..1).
   * Slow dread buildup early, heavier closing surge during the final 10 seconds.
   */
  function computeEncroachAmount(progress) {
    const p = clamp(progress, 0, 1);
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return clamp(0.55 * p * p + 0.45 * Math.pow(p, 1.3), 0, 1);
  }

  /**
   * Option B staging: outer wings close earlier (~0..55% of scene, i.e. first ~16.5s)
   * so darkness sweeps from outer wings inward to the center backdrop before sealing at 30s.
   */
  function computeWingProgress(progress) {
    const p = clamp(progress, 0, 1);
    if (p <= 0) return 0;
    return clamp(p / 0.55, 0, 1);
  }

  function normalizeActors(actors) {
    if (!Array.isArray(actors) || actors.length === 0) return [];
    const out = [];
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
      out.push({
        x: clamp(a.x, 0, 1),
        y: clamp(a.y, 0, 1),
        vx: Number.isFinite(a.vx) ? clamp(a.vx, -0.25, 0.25) : 0,
        vy: Number.isFinite(a.vy) ? clamp(a.vy, -0.25, 0.25) : 0,
        radius: Number.isFinite(a.radius) ? clamp(a.radius, 0.03, 0.35) : 0.09,
        speed: Number.isFinite(a.speed) ? clamp(a.speed, 0, 1) : 0
      });
    }
    return out;
  }

  /**
   * Computes how far inward (0..0.64 of dimension) a single encroaching edge reaches at coordNorm (0..1).
   * edge: "top" | "bottom" | "left" | "right"
   * opts.mode: "chase" (default Mode B) | "pocket" | "hybrid"
   * opts.baseScale: per-edge depth multiplier (e.g. wings push harder from outer side)
   * opts.zoneBias: "center" | "left" | "right" | "platform"
   */
  function computeWaveEdgeOffset(coordNorm, progress, timeSec, edge, actors, opts = {}) {
    const p = clamp(progress, 0, 1);
    if (p >= 1) return 0.64;

    const u = clamp(coordNorm, 0, 1);
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const mode = opts.mode || "chase";
    const baseScale = Number.isFinite(opts.baseScale) ? opts.baseScale : 1.0;
    const edgeIdx = edge === "top" ? 0 : edge === "bottom" ? 1 : edge === "left" ? 2 : 3;

    const base = computeEncroachAmount(p);
    // Multi-harmonic organic wave crest (fades smoothly to 0 at p = 1 so seal is airtight)
    const waveFade = 1 - Math.pow(p, 2.2) * 0.65;
    const wave =
      (Math.sin(u * 10.2 + t * 1.48 + edgeIdx * 1.73) * 0.034 +
        Math.cos(u * 21.4 - t * 2.15 + edgeIdx * 0.91) * 0.016 +
        Math.sin(u * 35.0 + t * 3.1 + edgeIdx * 2.4) * 0.007) *
      (0.55 + 0.78 * p) *
      waveFade;

    let reach = base * 0.58 * baseScale + wave * (0.45 + 0.55 * baseScale);

    const list = normalizeActors(actors);
    if (list.length > 0) {
      const fade = clamp(1 - Math.pow(p, 2.8), 0, 1);
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const distAxis = edge === "top" || edge === "bottom" ? Math.abs(u - a.x) : Math.abs(u - a.y);
        const sigmaSq = Math.max(0.022, a.radius * a.radius * 5.2);
        const gauss = Math.exp(-(distAxis * distAxis) / sigmaSq);

        // Strongest attraction on the edge nearest the performer
        const edgeDist =
          edge === "top" ? a.y :
          edge === "bottom" ? 1 - a.y :
          edge === "left" ? a.x :
          1 - a.x;
        const nearBoost = clamp(1.22 - edgeDist * 1.18, 0.28, 1.22);

        if (mode === "pocket") {
          reach -= gauss * (0.14 + a.speed * 0.09) * fade * nearBoost;
        } else if (mode === "hybrid") {
          const centerPocket = Math.exp(-(distAxis * distAxis) / (sigmaSq * 0.42));
          const flankDist = Math.abs(distAxis - 0.17);
          const flankLunge = Math.exp(-(flankDist * flankDist) / 0.014);
          reach -= centerPocket * (0.12 + a.speed * 0.07) * fade * nearBoost;
          reach += flankLunge * (0.095 + a.speed * 0.085) * (0.35 + 0.75 * p) * (1 - p * 0.28);
        } else {
          // Mode B ("chase"): black water lunges inward aggressively toward actor position
          const pulse = 0.028 * Math.sin(t * 4.4 + u * 8.5 + edgeIdx);
          const pull = 0.165 + a.speed * 0.12 + pulse;
          reach += gauss * pull * (0.48 + 0.62 * fade) * (0.62 + nearBoost * 0.52) * Math.max(0.5, baseScale);
        }
      }
    }

    // Smoothly guarantee airtight closure >= 0.56 on all edges right before p = 1.0
    if (p > 0.88) {
      const k = clamp((p - 0.88) / 0.12, 0, 1);
      reach = lerp(reach, 0.62, k * k);
    }

    return clamp(reach, 0.012, 0.64);
  }

  /**
   * Computes displaced Y position (0..1) of a horizontal wave line ("เส้น").
   * In Mode B ("chase"), lines visibly bend/curve toward actor height a.y and quiver around a.x.
   */
  function computeWaveLineY(xNorm, baseYNorm, lineIdx, lineCount, progress, timeSec, actors, opts = {}) {
    const u = clamp(xNorm, 0, 1);
    const baseY = clamp(baseYNorm, 0, 1);
    const p = clamp(progress, 0, 1);
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const mode = opts.mode || "chase";
    const frac = lineCount > 1 ? lineIdx / (lineCount - 1) : 0.5;

    let y =
      baseY +
      Math.sin(u * 11.8 + t * (1.35 + p * 0.9) + lineIdx * 0.68) * (0.012 + p * 0.018) +
      Math.cos(u * 23.0 - t * 1.9 + lineIdx * 0.42) * (0.004 + p * 0.008);

    const list = normalizeActors(actors);
    if (list.length > 0) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const dx = u - a.x;
        const g = Math.exp(-(dx * dx) / Math.max(0.024, a.radius * 0.34));
        const dyToActor = a.y - baseY;

        if (mode === "pocket") {
          const push = dyToActor >= 0 ? -1 : 1;
          y += push * g * (0.048 + a.speed * 0.075) * (1 - p * 0.42);
        } else if (mode === "hybrid") {
          const lag = -a.vx * 4.5 * clamp(1 - Math.abs(dx) * 3, 0, 1);
          const push = dyToActor >= 0 ? -1 : 1;
          y += push * g * (0.032 + a.speed * 0.055) * (1 - p * 0.38);
          y += Math.sin((dx + lag) * 30 - t * 4.5 + frac * 3) * g * (0.014 + a.speed * 0.04);
        } else {
          // Mode B ("chase"): lines bend inward toward actor Y and oscillate with velocity lag
          const lag = -a.vx * 6.0 * clamp(1 - Math.abs(dx) * 2.5, 0, 1);
          const attraction = (0.34 + p * 0.24 + a.speed * 0.28) * g;
          y += dyToActor * attraction * 0.56;
          y += Math.sin((dx + lag) * 28.0 - t * 5.2 + lineIdx * 0.55) * g * (0.015 + a.speed * 0.042);
        }
      }
    }

    return clamp(y, -0.15, 1.15);
  }

  /**
   * Computes solid black wave line thickness (in canvas pixels scaled to height h).
   * Starts as crisp drifting lines and thickens into heavy ink bars swallowing the frame by p = 1.
   */
  function computeLineThickness(lineIdx, lineCount, progress, canvasH = 720) {
    const p = clamp(progress, 0, 1);
    const scale = Math.max(0.45, canvasH / 720);
    const variety = (lineIdx % 3) * 0.38;
    const isHero = lineIdx === Math.floor(lineCount * 0.5);
    const basePx = (isHero ? 3.8 : 1.9) + variety * 1.4;
    const growPx = Math.pow(p, 1.38) * ((isHero ? 42 : 24) + variety * 18);
    return (basePx + growPx) * scale;
  }

  function reset() {
    trailPool.length = 0;
    lastTrailUpdateTime = -1;
    lastSampleTime = -1;
    lastSampleX = null;
    lastSampleY = null;
    smoothShift.x = 0;
    smoothShift.y = 0;
    for (const key of Object.keys(maskSlots)) {
      const slot = maskSlots[key];
      if (slot && slot.ready) {
        slot.hasPrev = false;
        try {
          slot.video.currentTime = computeReverseMaskTime(0, slot.duration);
        } catch (_) {}
      }
    }
  }

  function updateTrails(timeSec, actors) {
    if (timeSec === lastTrailUpdateTime) return;
    lastTrailUpdateTime = timeSec;

    // Prune expired points
    while (trailPool.length > 0 && timeSec - trailPool[0].born > TRAIL_LIFETIME_SEC) {
      trailPool.shift();
    }

    const list = normalizeActors(actors);
    if (list.length === 0) {
      smoothShift.x += (0 - smoothShift.x) * 0.04;
      smoothShift.y += (0 - smoothShift.y) * 0.04;
      return;
    }

    // Primary performer (1 actor confirmed for Q11): track actor across the full stage so the
    // reversed watercolor ink opening & surrounding darkness visibly follow wherever they walk!
    const a = list[0];
    const targetShiftX = clamp((a.x - 0.5) * 0.85, -0.44, 0.44);
    const targetShiftY = clamp((a.y - 0.5) * 0.68, -0.34, 0.34);
    smoothShift.x += (targetShiftX - smoothShift.x) * 0.16;
    smoothShift.y += (targetShiftY - smoothShift.y) * 0.16;
    const moved =
      lastSampleX === null
        ? 1
        : Math.hypot(a.x - lastSampleX, a.y - lastSampleY);

    if (
      (moved >= TRAIL_MIN_DIST || (a.speed > 0.04 && timeSec - lastSampleTime >= TRAIL_MIN_DT)) &&
      timeSec - lastSampleTime >= 0.05
    ) {
      lastSampleTime = timeSec;
      lastSampleX = a.x;
      lastSampleY = a.y;
      trailPool.push({
        x: a.x,
        y: a.y,
        vx: a.vx,
        vy: a.vy,
        speed: a.speed,
        born: timeSec
      });
      if (trailPool.length > MAX_TRAILS) trailPool.shift();
    }
  }

  function buildEdgePolygonPath(ctx, w, h, edge, p, t, actors, reachMul, opts) {
    const steps = opts.steps || 44;
    ctx.beginPath();
    if (edge === "top") {
      ctx.moveTo(0, 0);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const r = Math.min(0.72, computeWaveEdgeOffset(u, p, t, "top", actors, opts) * reachMul);
        ctx.lineTo(u * w, r * h);
      }
      ctx.lineTo(w, 0);
    } else if (edge === "bottom") {
      ctx.moveTo(0, h);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const r = Math.min(0.72, computeWaveEdgeOffset(u, p, t, "bottom", actors, opts) * reachMul);
        ctx.lineTo(u * w, h - r * h);
      }
      ctx.lineTo(w, h);
    } else if (edge === "left") {
      ctx.moveTo(0, 0);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const r = Math.min(0.72, computeWaveEdgeOffset(u, p, t, "left", actors, opts) * reachMul);
        ctx.lineTo(r * w, u * h);
      }
      ctx.lineTo(0, h);
    } else {
      ctx.moveTo(w, 0);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const r = Math.min(0.72, computeWaveEdgeOffset(u, p, t, "right", actors, opts) * reachMul);
        ctx.lineTo(w - r * w, u * h);
      }
      ctx.lineTo(w, h);
    }
    ctx.closePath();
  }

  function strokeEdgeRim(ctx, w, h, edge, p, t, actors, alpha, opts) {
    if (alpha <= 0.02) return;
    const steps = opts.steps || 44;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const r = computeWaveEdgeOffset(u, p, t, edge, actors, opts);
      let x = 0;
      let y = 0;
      if (edge === "top") { x = u * w; y = r * h; }
      else if (edge === "bottom") { x = u * w; y = h - r * h; }
      else if (edge === "left") { x = r * w; y = u * h; }
      else { x = w - r * w; y = u * h; }
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, (opts.rimWidth || 2.2) * (1 - p * 0.5));
    ctx.stroke();
  }

  function drawCreepingTendrils(ctx, w, h, p, t, actors, count = 6) {
    if (p <= 0.03) return;
    const list = normalizeActors(actors);
    const targetY = list.length > 0 ? list[0].y : 0.52;
    const speedBoost = list.length > 0 ? list[0].speed * 0.14 : 0;

    ctx.save();
    ctx.fillStyle = "#000000";
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      const baseFrac = (i + 0.5) / count;
      // Tendrils subtly angle toward performer height in Mode B
      const rootY = lerp(baseFrac, targetY, 0.25 + p * 0.25) * h;
      const tipY = lerp(rootY, targetY * h, 0.55) + Math.sin(t * 2.3 + i * 1.4) * (18 + p * 26);
      const edgeBase = computeEncroachAmount(p) * 0.58;
      const len = w * clamp(edgeBase + 0.08 + Math.pow(p, 1.15) * 0.12 + 0.04 * Math.sin(t * 1.8 + i) + speedBoost, 0.06, 0.78);
      const halfThick = (7 + Math.pow(p, 1.3) * 38) * (0.72 + (i % 3) * 0.2);

      const x0 = fromLeft ? -4 : w + 4;
      const xTip = fromLeft ? len : w - len;
      const xMid = (x0 + xTip) * 0.5;
      const sway = Math.cos(t * 1.6 + i * 1.9) * (14 + p * 20);

      ctx.beginPath();
      ctx.moveTo(x0, rootY - halfThick);
      ctx.quadraticCurveTo(xMid, lerp(rootY, tipY, 0.45) - halfThick * 0.48 + sway, xTip, tipY);
      ctx.quadraticCurveTo(xMid, lerp(rootY, tipY, 0.55) + halfThick * 0.45 + sway, x0, rootY + halfThick);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawInkWakes(ctx, w, h, p, t, mode) {
    if (trailPool.length === 0) return;
    ctx.save();
    for (let i = 0; i < trailPool.length; i++) {
      const tr = trailPool[i];
      const age = t - tr.born;
      if (age < 0 || age > TRAIL_LIFETIME_SEC) continue;
      const k = 1 - age / TRAIL_LIFETIME_SEC;
      const rx = (28 + age * 64 + tr.speed * 44) * (w / 1280);
      const ry = (10 + age * 22 + p * 26) * (h / 720);
      const px = tr.x * w - tr.vx * w * 0.65;
      const py = tr.y * h - tr.vy * h * 0.35;

      // Dark chasing ink wake
      ctx.fillStyle = `rgba(0, 0, 0, ${(k * (0.28 + p * 0.5)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, rx * 1.18, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle cold water crest rim while still visible
      if (p < 0.85 && mode !== "chase") {
        ctx.strokeStyle = `rgba(186, 230, 253, ${(k * 0.28 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 1.32, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p < 0.82) {
        ctx.strokeStyle = `rgba(125, 211, 252, ${(k * 0.2 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 1.05, ry * 0.85, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawAbyssalWaterBg(ctx, w, h, p, t, actors) {
    const lum = clamp(1 - p * 0.76, 0.06, 1);
    const list = normalizeActors(actors);
    const focusX = list.length > 0 ? lerp(0.5, list[0].x, 0.22) : 0.5;
    const focusY = list.length > 0 ? lerp(0.5, list[0].y, 0.16) : 0.5;

    const grad = ctx.createRadialGradient(
      w * focusX,
      h * focusY,
      Math.min(w, h) * 0.04,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.64
    );
    grad.addColorStop(0, `rgb(${Math.round(31 * lum)}, ${Math.round(110 * lum)}, ${Math.round(141 * lum)})`);
    grad.addColorStop(0.58, `rgb(${Math.round(13 * lum)}, ${Math.round(59 * lum)}, ${Math.round(84 * lum)})`);
    grad.addColorStop(1, "#02080e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft drifting caustic glow bands so solid black waves & lines pop cleanly on stage projector
    if (p < 0.92) {
      const cAlpha = 0.15 * (1 - p);
      for (let i = 0; i < 4; i++) {
        const cx = ((t * (28 + i * 11) + i * (w * 0.29)) % (w + 260)) - 130;
        const cy = h * (0.24 + i * 0.17) + Math.sin(t * 0.9 + i) * (h * 0.05);
        const cg = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(w, h) * 0.22);
        cg.addColorStop(0, `rgba(125, 211, 252, ${cAlpha.toFixed(3)})`);
        cg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = cg;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  function drawWaveLines(ctx, w, h, lineCount, p, t, actors, mode, minYFrac, maxYFrac, stepPx, isMultiply = false) {
    for (let l = 0; l < lineCount; l++) {
      const frac = lineCount > 1 ? l / (lineCount - 1) : 0.5;
      const baseYNorm = lerp(minYFrac, maxYFrac, frac);
      const thick = computeLineThickness(l, lineCount, p, h);

      ctx.beginPath();
      for (let x = 0; x <= w; x += stepPx) {
        const u = x / w;
        const ny = computeWaveLineY(u, baseYNorm, l, lineCount, p, t, actors, { mode });
        const py = ny * h;
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }

      // Faint cyan rim halo in normal blend mode (skipped in multiply mode where white=identity)
      if (!isMultiply && p < 0.88) {
        ctx.strokeStyle = `rgba(148, 226, 255, ${(0.28 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = thick + Math.max(1.6, 2.8 * (h / 720));
        ctx.stroke();
      }

      ctx.strokeStyle = `rgba(0, 0, 0, ${(0.42 + p * 0.58).toFixed(3)})`;
      ctx.lineWidth = thick;
      ctx.stroke();
    }
  }

  function drawFourEdges(ctx, w, h, p, t, actors, mode, edgeScales, rimWidth, steps) {
    const edges = ["top", "bottom", "left", "right"];
    // 1. Outer wet-shadow bleed layer
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      buildEdgePolygonPath(ctx, w, h, edge, p, t, actors, 1.11, {
        mode,
        baseScale: edgeScales[edge] ?? 1.0,
        steps
      });
      ctx.fillStyle = "rgba(0, 6, 14, 0.54)";
      ctx.fill();
    }
    // 2. Stroke cold cyan rim crests along all 4 edge boundaries FIRST (doubled width because
    //    the inner half is cleanly masked by step 3, eliminating any overlapping corner whiskers)
    const rimAlpha = 0.48 * (1 - p);
    if (rimAlpha > 0.02) {
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        strokeEdgeRim(ctx, w, h, edge, p, t, actors, rimAlpha, {
          mode,
          baseScale: edgeScales[edge] ?? 1.0,
          rimWidth: (rimWidth || 2.2) * 2.0,
          steps
        });
      }
    }
    // 3. Primary solid pure #000000 creeping wave masses cleanly cover outer rim half & corners
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      buildEdgePolygonPath(ctx, w, h, edge, p, t, actors, 1.0, {
        mode,
        baseScale: edgeScales[edge] ?? 1.0,
        steps
      });
      ctx.fillStyle = "#000000";
      ctx.fill();
    }
  }

  function drawFinalSeal(ctx, w, h, p) {
    if (p < 0.92) return;
    if (p >= 0.998) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const seal = clamp((p - 0.92) / 0.08, 0, 1);
    ctx.fillStyle = `rgba(0, 0, 0, ${(seal * seal).toFixed(4)})`;
    ctx.fillRect(0, 0, w, h);
  }

  /**
   * Zone 1: Center Main Backdrop (1280x720)
   * When cue.inkMaskSrc is mounted, canvas runs in CSS `mix-blend-mode: multiply` over q11_water_loop.mp4:
   *  - #ffffff base = 100% bright water video
   *  - Reversed watercolor ink mask video shifts smoothly with actor (x, y) as black ink closes inward
   *  - Thick black wave lines ("เส้น") & ink wakes react to actor movement in Mode B ("chase")
   *  - Seals cleanly to 100% pure #000000 at 30s
   */
  function drawCenter(ctx, w, h, cue, state) {
    const t = Number.isFinite(state?.timeSec) ? state.timeSec : 0;
    const p = clamp(state?.q11?.progress ?? 0, 0, 1);
    const mode = cue?.interactionMode || state?.q11?.interactionMode || "chase";
    const actors = normalizeActors(state?.actors);
    const hasVideoBackdrop = Boolean(cue?.mediaSrc);
    const hasInkMask = Boolean(cue?.inkMaskSrc);

    updateTrails(t, actors);

    if (p >= 0.998) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      return;
    }

    ctx.save();
    if (hasInkMask) {
      // Pure reversed watercolor edge ink only (no horizontal lines or oval ink blotches)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);

      const slot = getOrCreateMaskSlot("center", cue.inkMaskSrc);
      syncMaskSlot(slot, p);
      const drewMask = drawReverseInkMask(ctx, w, h, slot, p, smoothShift.x, smoothShift.y, 1.12);

      if (!drewMask) {
        drawFourEdges(ctx, w, h, p, t, actors, mode, { top: 1, bottom: 1, left: 1, right: 1 }, 0, 40);
      }
      drawFinalSeal(ctx, w, h, p);
      ctx.restore();
      return;
    }

    // Standard procedural / transparent overlay fallback (when inkMaskSrc is absent)
    if (hasVideoBackdrop) {
      if (p > 0.02) {
        ctx.fillStyle = `rgba(0, 6, 12, ${(p * 0.46).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      drawAbyssalWaterBg(ctx, w, h, p, t, actors);
    }

    drawInkWakes(ctx, w, h, p, t, mode);
    drawWaveLines(ctx, w, h, 14, p, t, actors, mode, 0.12, 0.88, 16, false);
    drawCreepingTendrils(ctx, w, h, p, t, actors, 6);
    drawFourEdges(
      ctx,
      w,
      h,
      p,
      t,
      actors,
      mode,
      { top: 1.0, bottom: 1.0, left: 1.0, right: 1.0 },
      2.4,
      48
    );
    drawFinalSeal(ctx, w, h, p);
    ctx.restore();
  }

  /**
   * Zones 2 & 3: Left & Right Draped Scenic Wings (512x512)
   * Option B: Wings share the live water video initially, then darken completely in the first ~55%
   * of the scene (~0..16.5s) using the reversed watercolor ink bleed so focus converges onto center.
   */
  function drawWing(ctx, w, h, side, cue, state) {
    const t = Number.isFinite(state?.timeSec) ? state.timeSec : 0;
    const p = clamp(state?.q11?.progress ?? 0, 0, 1);
    const wingP = computeWingProgress(p);
    const mode = cue?.interactionMode || state?.q11?.interactionMode || "chase";
    const rawActors = normalizeActors(state?.actors);
    const hasWingVideo = Boolean(side === "left" ? cue?.leftMediaSrc : cue?.rightMediaSrc);
    const hasInkMask = Boolean(cue?.inkMaskSrc);

    const wingActors = rawActors.map((a) => ({
      ...a,
      x: side === "left" ? clamp(a.x * 1.8, 0, 1) : clamp((a.x - 0.45) * 1.8, 0, 1),
      speed:
        side === "left"
          ? a.speed * lerp(1.15, 0.35, a.x)
          : a.speed * lerp(0.35, 1.15, a.x)
    }));

    if (wingP >= 0.998) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      return;
    }

    ctx.save();
    if (hasInkMask) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);

      const slot = getOrCreateMaskSlot("wing", cue.inkMaskSrc);
      syncMaskSlot(slot, wingP);
      const sideBiasX = side === "left" ? 0.08 : -0.08;
      const drewMask = drawReverseInkMask(ctx, w, h, slot, wingP, sideBiasX + smoothShift.x * 0.5, smoothShift.y * 0.6, 1.38);
      if (!drewMask) {
        const edgeScales =
          side === "left"
            ? { top: 0.95, bottom: 0.98, left: 1.38, right: 0.72 }
            : { top: 0.95, bottom: 0.98, left: 0.72, right: 1.38 };
        drawFourEdges(ctx, w, h, wingP, t, wingActors, mode, edgeScales, 0, 28);
      }
      drawFinalSeal(ctx, w, h, wingP);
      ctx.restore();
      return;
    }

    if (hasWingVideo) {
      if (wingP > 0.02) {
        ctx.fillStyle = `rgba(0, 6, 12, ${(wingP * 0.44).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      drawAbyssalWaterBg(ctx, w, h, wingP, t, wingActors);
    }
    drawWaveLines(ctx, w, h, 7, wingP, t, wingActors, mode, 0.16, 0.86, 16, false);

    const edgeScales =
      side === "left"
        ? { top: 0.95, bottom: 0.98, left: 1.38, right: 0.72 }
        : { top: 0.95, bottom: 0.98, left: 0.72, right: 1.38 };

    drawFourEdges(ctx, w, h, wingP, t, wingActors, mode, edgeScales, 2.0, 28);
    drawFinalSeal(ctx, w, h, wingP);
    ctx.restore();
  }

  /**
   * Zone 4: Raised Stage Platform Front Cloth (1280x360)
   * Composites the reversed watercolor ink mask & dark wave lines over q11_water_loop.mp4.
   */
  function drawPlatformOverlay(ctx, w, h, cue, state) {
    const t = Number.isFinite(state?.timeSec) ? state.timeSec : 0;
    const p = clamp(state?.q11?.progress ?? 0, 0, 1);
    const mode = cue?.interactionMode || state?.q11?.interactionMode || "chase";
    const actors = normalizeActors(state?.actors);
    const hasInkMask = Boolean(cue?.inkMaskSrc);

    if (p >= 0.998) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);
      return;
    }

    ctx.save();
    if (hasInkMask) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);

      const slot = getOrCreateMaskSlot("center", cue.inkMaskSrc);
      syncMaskSlot(slot, p);
      const drewMask = drawReverseInkMask(ctx, w, h, slot, p, smoothShift.x, smoothShift.y * 0.5, 1.12);
      if (!drewMask) {
        drawFourEdges(ctx, w, h, p, t, actors, mode, { top: 0.95, bottom: 1.15, left: 1.05, right: 1.05 }, 0, 40);
      }
      drawFinalSeal(ctx, w, h, p);
      ctx.restore();
      return;
    }

    if (p > 0.02) {
      ctx.fillStyle = `rgba(0, 6, 12, ${(p * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    drawWaveLines(ctx, w, h, 6, p, t, actors, mode, 0.18, 0.85, 20, false);
    drawFourEdges(
      ctx,
      w,
      h,
      p,
      t,
      actors,
      mode,
      { top: 0.95, bottom: 1.15, left: 1.05, right: 1.05 },
      2.2,
      40
    );
    drawFinalSeal(ctx, w, h, p);
    ctx.restore();
  }

  const api = {
    computeEncroachAmount,
    computeWingProgress,
    computeReverseMaskTime,
    computeWaveEdgeOffset,
    computeWaveLineY,
    computeLineThickness,
    reset,
    updateTrails,
    drawCenter,
    drawWing,
    drawPlatformOverlay
  };

  global.SV_Q11_TRANCE = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
