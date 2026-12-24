/**
 * Silenced Voices — Clean Stage Control Controller (operator.html)
 * Drives Backdrop Projection (index.html / backdrop.html) via BroadcastChannel.
 */
(function () {
  const CFG = window.SV_CONFIG;
  const STAGE_VERSION = CFG.version || "v40";
  const CUES = Array.isArray(CFG.cues) ? CFG.cues : [];
  const channel = new BroadcastChannel(CFG.channelName);

  const MODE_LABELS = {
    off: "ปิด (Standby)",
    bodypose: "จับตัว",
    handpose: "จับมือ",
    motion: "ความเคลื่อนไหว",
    color: "จับสี",
    mouse: "เมาส์"
  };

  // DOM refs
  const backdropDot = document.getElementById("backdrop-dot");
  const backdropStatus = document.getElementById("backdrop-status");
  const cueListEl = document.getElementById("cue-list");
  const cueCountTag = document.getElementById("cue-count-tag");

  const monitorEl = document.getElementById("operator-stage-map");
  const monitorLiveImg = document.getElementById("monitor-live-img");
  const monitorLiveVid = document.getElementById("monitor-live-vid");
  const monitorLabelEl = document.getElementById("monitor-scene-label");
  const monitorActorsEl = document.getElementById("monitor-actors-layer");

  const cameraFeedVideo = document.getElementById("camera-feed-video");
  const cameraOverlayCanvas = document.getElementById("camera-overlay-canvas");
  const cameraOverlayCtx = cameraOverlayCanvas.getContext("2d");
  const cameraPlaceholder = document.getElementById("camera-placeholder");
  const camStatusHint = document.getElementById("cam-status-hint");
  const cameraSelect = document.getElementById("camera-device-select");
  const roiTopSlider = document.getElementById("roi-top-slider");
  const roiTopVal = document.getElementById("roi-top-val");
  const colorSwatch = document.getElementById("color-swatch");

  const activeModelBadge = document.getElementById("active-model-badge");
  const actorSummaryEl = document.getElementById("actor-summary");
  const logBoxEl = document.getElementById("event-log-box");
  const footerSyncInfo = document.getElementById("footer-sync-info");

  const dimmerSlider = document.getElementById("dimmer-slider");
  const dimmerVal = document.getElementById("dimmer-val");
  const preshowTitleBtn = document.getElementById("preshow-title-btn");
  const preshowBgmBtn = document.getElementById("preshow-bgm-btn");
  const countdownBeepBtn = document.getElementById("countdown-beep-btn");

  // Video & Cut Control DOM refs
  const videoStatusDot = document.getElementById("video-status-dot");
  const videoStatusText = document.getElementById("video-status-text");
  const videoTimeLabel = document.getElementById("video-time-label");
  const videoSeekSlider = document.getElementById("video-seek-slider");
  const videoTogglePauseBtn = document.getElementById("video-toggle-pause-btn");
  const videoRestartBtn = document.getElementById("video-restart-btn");
  const videoLiveZoomBtn = document.getElementById("video-live-zoom-btn");
  const videoResumeFrozenBtn = document.getElementById("video-resume-frozen-btn");
  const frozenTimeBadge = document.getElementById("frozen-time-badge");
  const cutStrobeBtn = document.getElementById("cut-strobe-btn");
  const cutHoldBtn = document.getElementById("cut-hold-btn");
  const cutRateSlider = document.getElementById("cut-rate-slider");
  const cutRateVal = document.getElementById("cut-rate-val");

  // Workspace tabs, Multi-Zone Editor & 4-Corner Camera Calibration DOM
  const tabLiveBtn = document.getElementById("tab-live-btn");
  const tabZonesBtn = document.getElementById("tab-zones-btn");
  const tabCalBtn = document.getElementById("tab-cal-btn");
  const liveWorkspace = document.getElementById("live-workspace");
  const zonesWorkspace = document.getElementById("zones-workspace");
  const calWorkspace = document.getElementById("cal-workspace");

  // Multi-Zone Editor DOM & state
  const zoneEditorBox = document.getElementById("zone-editor-box");
  const zoneEditorSvg = document.getElementById("zone-editor-svg");
  const zonePresetBadge = document.getElementById("zone-preset-badge");
  const zoneActiveTag = document.getElementById("zone-active-tag");
  const toggleTestGridBtn = document.getElementById("toggle-test-grid-btn");
  const zonesTestGridBtn = document.getElementById("zones-test-grid-btn");
  const zonesSnapBtn = document.getElementById("zones-snap-btn");
  const zonesProjOverlayBtn = document.getElementById("zones-proj-overlay-btn");
  const zonePresetSelect = document.getElementById("zone-preset-select");
  const zoneLeftShapeRow = document.getElementById("zone-left-shape-row");
  const zoneRightShapeRow = document.getElementById("zone-right-shape-row");
  const zoneIsoModeRow = document.getElementById("zone-iso-mode-row");
  const zoneGroupMoveBtn = document.getElementById("zone-group-move-btn");
  const zoneSurfaceListEl = document.getElementById("zone-surface-list");
  const zoneSourceRow = document.getElementById("zone-source-row");
  const zoneSourceSelect = document.getElementById("zone-source-select");
  const zoneClipToggleBtn = document.getElementById("zone-clip-toggle-btn");
  const zoneEdgeGlowBtn = document.getElementById("zone-edge-glow-btn");
  const zoneBrightnessSlider = document.getElementById("zone-brightness-slider");
  const zoneBrightnessVal = document.getElementById("zone-brightness-val");
  const zoneContentCueTag = document.getElementById("zone-content-cue-tag");
  const zoneScaleSlider = document.getElementById("zone-scale-slider");
  const zoneScaleVal = document.getElementById("zone-scale-val");
  const zoneXSlider = document.getElementById("zone-x-slider");
  const zoneXVal = document.getElementById("zone-x-val");
  const zoneYSlider = document.getElementById("zone-y-slider");
  const zoneYVal = document.getElementById("zone-y-val");

  // Live Scene Controls (Q04..Q12)
  const tensionSlider = document.getElementById("tension-slider");
  const tensionVal = document.getElementById("tension-val");
  const tensionBadge = document.getElementById("tension-badge");
  const waterSafeBtn = document.getElementById("water-safe-btn");
  const faceGuideBtn = document.getElementById("face-guide-btn");
  const faceXSlider = document.getElementById("face-x-slider");
  const faceYSlider = document.getElementById("face-y-slider");
  const faceScaleSlider = document.getElementById("face-scale-slider");

  const ZONE_IDS = ["center", "left", "right", "platform"];
  const ZONE_COLORS = { center: "#38bdf8", left: "#22c55e", right: "#f43f5e", platform: "#f59e0b" };
  const ZONE_LABELS = { center: "CENTER", left: "LEFT WING", right: "RIGHT WING", platform: "PLATFORM" };
  const RECT_8_HANDLES = [
    { label: "TL", type: "corner", cornerIdx: 0 },
    { label: "T", type: "edge", pair: [0, 1] },
    { label: "TR", type: "corner", cornerIdx: 1 },
    { label: "R", type: "edge", pair: [1, 2] },
    { label: "BR", type: "corner", cornerIdx: 2 },
    { label: "B", type: "edge", pair: [2, 3] },
    { label: "BL", type: "corner", cornerIdx: 3 },
    { label: "L", type: "edge", pair: [3, 0] }
  ];
  const RECT_8_MASK = [
    { x: 0.0, y: 0.0 },
    { x: 0.5, y: 0.0 },
    { x: 1.0, y: 0.0 },
    { x: 1.0, y: 0.5 },
    { x: 1.0, y: 1.0 },
    { x: 0.5, y: 1.0 },
    { x: 0.0, y: 1.0 },
    { x: 0.0, y: 0.5 }
  ];
  let zoneState = JSON.parse(
    JSON.stringify({
      preset: "pearly_3zone",
      activeZoneId: "center",
      editMode: "corners",
      snapEnabled: true,
      zoneOrder: ["center", "left", "right", "platform"],
      zones: CFG.zonePresets?.pearly_3zone?.zones || {}
    })
  );
  let zoneHandleEls = [];
  let zoneHandleSig = "";
  let zoneSnapPt = null; // { x, y } while corner snaps magnetically
  let zoneDragging = null; // { zoneId, mode, idx, startX, startY, startCorners }
  let zoneSelectedIdx = 0;
  let liveWaterSafe = false;
  let liveFaceGuide = true;
  const calCanvasBox = document.getElementById("cal-canvas-box");
  const calCamVideo = document.getElementById("cal-cam-video");
  const calOverlayCanvas = document.getElementById("cal-overlay-canvas");
  const calOverlayCtx = calOverlayCanvas.getContext("2d");
  const calCamPlaceholder = document.getElementById("cal-cam-placeholder");
  const calSvg = document.getElementById("cal-svg");
  const calMappedGrid = document.getElementById("cal-mapped-grid");
  const calMappedReadout = document.getElementById("cal-mapped-readout");
  const calClipBtn = document.getElementById("cal-clip-btn");

  const OP_SESSION_ID = `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let rtcPeer = null;
  let rtcConnected = false;
  let lastRtcRequestMs = 0;
  let pendingOpIce = [];
  let lastTrackingMeta = null;

  const CAL_LABELS = ["TL", "TR", "BR", "BL"];
  let calQuad = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 }
  ];
  let calDraggingIdx = -1;
  let calSelectedIdx = 0;
  let calClipOutside = true;
  let calHandles = [];
  let activeTab = "live";
  let mappingStudio = null;
  let liveSceneTension = 0.32;
  let liveDimmerVal = 1.0;
  let liveActorsCache = [];

  let activeCueId = CUES[0] ? CUES[0].id : 0;
  let isBlackout = false;
  let lastBackdropSeenMs = 0;
  let lastPreviewSrc = "";
  let lastCameraKey = "";
  let isDraggingSeek = false;
  let cutHoldActive = false;

  // Show Timer
  let timerRunning = false;
  let timerElapsedSec = 0;
  const timerDisplay = document.getElementById("timer-display");
  const timerToggleBtn = document.getElementById("timer-toggle-btn");

  function formatSec(sec) {
    if (!Number.isFinite(sec)) return "00:00";
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function renderTimer() {
    const mm = String(Math.floor(timerElapsedSec / 60)).padStart(2, "0");
    const ss = String(timerElapsedSec % 60).padStart(2, "0");
    timerDisplay.textContent = `${mm}:${ss}`;
  }

  setInterval(() => {
    if (timerRunning) {
      timerElapsedSec++;
      renderTimer();
    }
  }, 1000);

  timerToggleBtn.addEventListener("click", () => {
    timerRunning = !timerRunning;
    timerToggleBtn.textContent = timerRunning ? "พัก" : "เริ่ม";
    timerToggleBtn.classList.toggle("active", timerRunning);
  });

  document.getElementById("timer-reset-btn").addEventListener("click", () => {
    timerRunning = false;
    timerElapsedSec = 0;
    timerToggleBtn.textContent = "เริ่ม";
    timerToggleBtn.classList.remove("active");
    renderTimer();
  });

  function send(msg) {
    channel.postMessage(msg);
  }

  // =========================================================================
  // DYNAMIC CUE LIST BUILDER (from SV_CONFIG.cues)
  // =========================================================================
  function buildCueList() {
    cueListEl.innerHTML = "";
    if (cueCountTag) cueCountTag.textContent = `${CUES.length} คิว`;
    CUES.forEach((cue, idx) => {
      const btn = document.createElement("button");
      btn.className = "cue-row cue-pad";
      btn.dataset.cue = String(cue.id);
      btn.style.setProperty("--cue-accent", cue.accentColor || "#3b82f6");
      btn.innerHTML = `
        <span class="cue-num">${cue.code}</span>
        <div class="cue-info">
          <div class="cue-name">${cue.name}</div>
          <div class="cue-sub">${cue.subtitle || ""}</div>
        </div>
        ${cue.hotkey !== undefined ? `<span class="kbd">${cue.hotkey}</span>` : ""}
      `;
      btn.addEventListener("click", () => fireCue(cue.id));
      cueListEl.appendChild(btn);
    });
  }

  function fireCue(cueId) {
    activeCueId = cueId;
    isBlackout = false;
    send({ type: "SET_CUE", cueId });
    updateLocalCueHighlight();
    if (activeTab === "zones") {
      if (mappingStudio) mappingStudio.renderOverlay();
      else syncZoneButtonsUI();
    }
  }

  function fireNextCue() {
    const idx = CUES.findIndex((c) => c.id === activeCueId);
    const next = CUES[(idx + 1) % CUES.length];
    if (next) fireCue(next.id);
  }

  function updateLocalCueHighlight() {
    document.querySelectorAll(".cue-pad").forEach((btn) => {
      btn.classList.toggle("active", !isBlackout && Number(btn.dataset.cue) === activeCueId);
    });
    document.getElementById("blackout-btn").classList.toggle("active", isBlackout);
    monitorEl.classList.toggle("blackout", isBlackout);
    const cue = CUES.find((c) => c.id === activeCueId);
    monitorLabelEl.textContent = isBlackout ? "BLACKOUT" : cue?.code || `Q0${activeCueId}`;
  }

  buildCueList();

  // =========================================================================
  // WORKSPACE TAB SWITCHING & 4-CORNER CAMERA COORDINATE CALIBRATION
  // =========================================================================
  function setActiveTab(tabName) {
    activeTab = tabName;
    const isLive = tabName === "live";
    const isZones = tabName === "zones";
    const isCal = tabName === "cal";
    liveWorkspace.classList.toggle("hidden", !isLive);
    if (zonesWorkspace) zonesWorkspace.classList.toggle("hidden", !isZones);
    calWorkspace.classList.toggle("hidden", !isCal);
    tabLiveBtn.classList.toggle("active", isLive);
    if (tabZonesBtn) tabZonesBtn.classList.toggle("active", isZones);
    tabCalBtn.classList.toggle("active", isCal);
    if (isCal) renderCalOverlay();
    if (mappingStudio) mappingStudio.setVisible(isZones);
    else if (isZones) renderZoneEditor();
  }

  function persistCameraQuadLocally() {
    try {
      const raw = localStorage.getItem(CFG.storageKeys.trackingSettings);
      const data = raw ? JSON.parse(raw) : {};
      data.cameraQuad = calQuad;
      data.clipOutsideQuad = calClipOutside;
      localStorage.setItem(CFG.storageKeys.trackingSettings, JSON.stringify(data));
    } catch (_) {}
  }

  try {
    const savedRaw = localStorage.getItem(CFG.storageKeys.trackingSettings);
    const savedObj = savedRaw ? JSON.parse(savedRaw) : null;
    if (savedObj && Array.isArray(savedObj.cameraQuad) && savedObj.cameraQuad.length === 4) {
      calQuad = savedObj.cameraQuad;
    }
    if (savedObj && typeof savedObj.clipOutsideQuad === "boolean") {
      calClipOutside = savedObj.clipOutsideQuad;
    }
  } catch (_) {}

  tabLiveBtn.addEventListener("click", () => setActiveTab("live"));
  if (tabZonesBtn) tabZonesBtn.addEventListener("click", () => setActiveTab("zones"));
  tabCalBtn.addEventListener("click", () => setActiveTab("cal"));
  document.getElementById("open-zones-tab-btn")?.addEventListener("click", () => setActiveTab("zones"));
  document.getElementById("zones-done-btn")?.addEventListener("click", () => setActiveTab("live"));

  // =========================================================================
  // MULTI-ZONE PROJECTION MAPPING STUDIO (OPERATOR WIREFRAME EDITOR)
  // =========================================================================
  function solve8x8(A, b) {
    const n = 8;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const val = Math.abs(M[r][col]);
        if (val > maxVal) {
          maxVal = val;
          pivotRow = r;
        }
      }
      if (maxVal < 1e-10) return null;
      if (pivotRow !== col) {
        const tmp = M[col];
        M[col] = M[pivotRow];
        M[pivotRow] = tmp;
      }
      const pivot = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= pivot;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        if (Math.abs(factor) < 1e-12) continue;
        for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
      }
    }
    return M.map((row) => row[n]);
  }

  function computeUnitToQuadH(corners) {
    const src = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ];
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i];
      const x = corners[i].x;
      const y = corners[i].y;
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const h = solve8x8(A, b);
    if (!h) return null;
    return [
      [h[0], h[1], h[2]],
      [h[3], h[4], h[5]],
      [h[6], h[7], 1]
    ];
  }

  function invert3x3Mat(m) {
    const a = m[0][0], b = m[0][1], c = m[0][2];
    const d = m[1][0], e = m[1][1], f = m[1][2];
    const g = m[2][0], h = m[2][1], i = m[2][2];
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const H = -(a * f - c * d);
    const I = a * e - b * d;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    const inv = 1 / det;
    return [
      [A * inv, D * inv, G * inv],
      [B * inv, E * inv, H * inv],
      [C * inv, F * inv, I * inv]
    ];
  }

  function applyHMat(H, u, v) {
    const w = H[2][0] * u + H[2][1] * v + H[2][2];
    if (Math.abs(w) < 1e-8) return { x: u, y: v };
    return {
      x: (H[0][0] * u + H[0][1] * v + H[0][2]) / w,
      y: (H[1][0] * u + H[1][1] * v + H[1][2]) / w
    };
  }

  function bilerpQuad(corners, u, v) {
    const H = computeUnitToQuadH(corners);
    if (H) return applyHMat(H, u, v);
    const topX = corners[0].x + (corners[1].x - corners[0].x) * u;
    const topY = corners[0].y + (corners[1].y - corners[0].y) * u;
    const botX = corners[3].x + (corners[2].x - corners[3].x) * u;
    const botY = corners[3].y + (corners[2].y - corners[3].y) * u;
    return { x: topX + (botX - topX) * v, y: topY + (botY - topY) * v };
  }

  function screenToZoneLocal(corners, sx, sy) {
    const H = computeUnitToQuadH(corners);
    const HInv = H ? invert3x3Mat(H) : null;
    if (HInv) {
      const p = applyHMat(HInv, sx, sy);
      return {
        x: Math.max(0, Math.min(1, p.x)),
        y: Math.max(0, Math.min(1, p.y))
      };
    }
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return {
      x: Math.max(0, Math.min(1, (sx - minX) / Math.max(1e-4, maxX - minX))),
      y: Math.max(0, Math.min(1, (sy - minY) / Math.max(1e-4, maxY - minY)))
    };
  }

  function getZoneStageDims(zid) {
    if (zid === "center") return { w: CFG.stage.width || 1280, h: CFG.stage.height || 720 };
    if (zid === "platform") return { w: CFG.stage.platformWidth || 1280, h: CFG.stage.platformHeight || 360 };
    return { w: CFG.stage.wingWidth || 512, h: CFG.stage.wingHeight || 512 };
  }

  function getUnifiedGroupMembersOp(groupId) {
    if (!groupId || !zoneState.zones) return [];
    return Object.values(zoneState.zones).filter((other) => other?.isCustom && other.unifiedGroup === groupId);
  }

  function getZoneContentEditorBox(zid, z, editorW, editorH) {
    const dims = getZoneStageDims(zid);
    const isUnified = Boolean(z?.isCustom && z.unifiedGroup && z.unifiedMode);
    const defaultWarp = zid === "left" || zid === "right" ? "upright" : "warp";
    const isUpright = (z.warpMode || defaultWarp) === "upright";
    const H = computeUnitToQuadH(z.corners);
    let polyPts;
    if (isUnified) {
      polyPts = [];
      for (const m of getUnifiedGroupMembersOp(z.unifiedGroup)) {
        for (const c of m.corners || []) polyPts.push([c.x * editorW, c.y * editorH]);
      }
      if (!polyPts.length) polyPts = z.corners.map((c) => [c.x * editorW, c.y * editorH]);
    } else {
      polyPts =
        isUpright && H && Array.isArray(z.mask) && z.mask.length >= 3
          ? z.mask.map((p) => {
              const m = applyHMat(H, p.x, p.y);
              return [m.x * editorW, m.y * editorH];
            })
          : z.corners.map((c) => [c.x * editorW, c.y * editorH]);
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of polyPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const bw = Math.max(8, maxX - minX);
    const bh = Math.max(8, maxY - minY);
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    let wc = bw;
    let hc = bh;
    let baseScale = 1.0;
    if (isUnified) {
      const sBox = Math.max(bw / dims.w, bh / dims.h);
      wc = dims.w * sBox;
      hc = dims.h * sBox;
      baseScale = 1.0;
    } else if (isUpright) {
      const sBox = Math.max(bw / dims.w, bh / dims.h);
      wc = dims.w * sBox;
      hc = dims.h * sBox;
      baseScale = Math.min(bw / wc, bh / hc);
    }

    const fit = z.contentByCue?.[String(activeCueId)] || { scale: 1.0, x: 0.0, y: 0.0 };
    const vidCx = cx + (fit.x || 0) * wc;
    const vidCy = cy + (fit.y || 0) * hc;
    const vidW = wc * baseScale * (fit.scale || 1.0);
    const vidH = hc * baseScale * (fit.scale || 1.0);
    return {
      wc,
      hc,
      cx: vidCx,
      cy: vidCy,
      w: vidW,
      h: vidH,
      corners: [
        [vidCx - vidW * 0.5, vidCy - vidH * 0.5],
        [vidCx + vidW * 0.5, vidCy - vidH * 0.5],
        [vidCx + vidW * 0.5, vidCy + vidH * 0.5],
        [vidCx - vidW * 0.5, vidCy + vidH * 0.5]
      ]
    };
  }

  function getAllZoneIds() {
    const zMap = zoneState.zones || {};
    const order = Array.isArray(zoneState.zoneOrder) ? zoneState.zoneOrder.filter((id) => zMap[id]) : [];
    for (const id of Object.keys(zMap)) {
      if (!order.includes(id)) order.push(id);
    }
    return order.length ? order : ZONE_IDS;
  }

  function getZoneMetaLabel(zid) {
    const z = zoneState.zones?.[zid];
    if (z?.isCustom && z.label) return z.label;
    return ZONE_LABELS[zid] || z?.label || zid.toUpperCase();
  }

  function getZoneMetaColor(zid) {
    const z = zoneState.zones?.[zid];
    if (z?.color) return z.color;
    return ZONE_COLORS[zid] || "#a855f7";
  }

  function snapEditorCorner(excludeZid, nx, ny, skipSnap = false) {
    if (zoneState.snapEnabled === false || skipSnap) {
      zoneSnapPt = null;
      return { x: nx, y: ny };
    }
    const THRESH = 0.018;
    let bestD = THRESH;
    let best = null;
    for (const zid of getAllZoneIds()) {
      if (zid === excludeZid) continue;
      const z = zoneState.zones?.[zid];
      if (!z || !z.enabled || !Array.isArray(z.corners)) continue;
      for (const c of z.corners) {
        const d = Math.hypot(c.x - nx, c.y - ny);
        if (d < bestD) {
          bestD = d;
          best = { x: c.x, y: c.y };
        }
      }
    }
    zoneSnapPt = best;
    return best || { x: nx, y: ny };
  }

  function renderSurfaceList() {
    if (!zoneSurfaceListEl || !zoneState.zones) return;
    const ids = getAllZoneIds();
    zoneSurfaceListEl.innerHTML = "";
    for (const zid of ids) {
      const z = zoneState.zones[zid];
      if (!z) continue;
      const row = document.createElement("div");
      row.className =
        "surface-row" +
        (zid === zoneState.activeZoneId ? " active" : "") +
        (!z.enabled ? " is-off" : "");

      const swatch = document.createElement("span");
      swatch.className = "surface-swatch";
      swatch.style.background = getZoneMetaColor(zid);

      const nameEl = document.createElement("span");
      nameEl.className = "surface-name";
      const friendly =
        zid === "center"
          ? "ฉากหลัง (Center)"
          : zid === "left"
          ? "ปีกซ้าย (Left)"
          : zid === "right"
          ? "ปีกขวา (Right)"
          : zid === "platform"
          ? "แท่นยกพื้น (Platform)"
          : z.label || zid;
      nameEl.textContent = friendly;

      const defaultWarp = zid === "left" || zid === "right" ? "upright" : "warp";
      const badge = document.createElement("span");
      badge.className = "surface-badge";
      badge.textContent = (z.warpMode || defaultWarp) === "warp" ? "3D" : "ตรง";

      const eyeBtn = document.createElement("button");
      eyeBtn.className = "surface-icon-btn" + (z.enabled ? " on" : "");
      eyeBtn.title = z.enabled ? "ซ่อนหน้าฉากนี้" : "แสดงหน้าฉากนี้";
      eyeBtn.textContent = z.enabled ? "👁" : "—";
      eyeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const next = !z.enabled;
        z.enabled = next;
        send({ type: "SET_ZONE_ENABLED", zoneId: zid, enabled: next });
        renderZoneEditor();
      });

      row.appendChild(swatch);
      row.appendChild(nameEl);
      row.appendChild(badge);
      row.appendChild(eyeBtn);

      if (z.isCustom) {
        const delBtn = document.createElement("button");
        delBtn.className = "surface-icon-btn del";
        delBtn.title = "ลบหน้าฉากนี้";
        delBtn.textContent = "×";
        delBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          send({ type: "REMOVE_CUSTOM_SURFACE", zoneId: zid });
        });
        row.appendChild(delBtn);
      }

      row.addEventListener("click", () => {
        if (zoneState.activeZoneId !== zid) {
          zoneState.activeZoneId = zid;
          zoneSelectedIdx = 0;
          send({ type: "SET_ACTIVE_ZONE", zoneId: zid });
          renderZoneEditor(true);
        }
      });

      zoneSurfaceListEl.appendChild(row);
    }
  }

  function syncZoneButtonsUI() {
    if (zonePresetBadge) {
      const pName = CFG.zonePresets?.[zoneState.preset]?.name;
      zonePresetBadge.textContent = pName || "แบบ 2 · ปีกซ้าย-ขวา";
    }
    if (zonePresetSelect && zoneState.preset && zonePresetSelect.value !== zoneState.preset) {
      zonePresetSelect.value = zoneState.preset;
    }
    if (zonesSnapBtn) {
      const snapOn = zoneState.snapEnabled !== false;
      zonesSnapBtn.classList.toggle("active", snapOn);
      zonesSnapBtn.textContent = snapOn ? "ดูดมุมติดกัน: เปิด" : "ดูดมุมติดกัน: ปิด";
    }
    if (zoneActiveTag) {
      const actZ = zoneState.zones?.[zoneState.activeZoneId];
      const tagSuffix =
        zoneState.editMode === "content"
          ? "CANVA"
          : `${zoneState.editMode === "mask" ? actZ?.mask?.length || 8 : 8}PT`;
      zoneActiveTag.textContent = `${getZoneMetaLabel(zoneState.activeZoneId)} · ${tagSuffix}`;
    }
    document.querySelectorAll("[data-zone-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.zoneMode === zoneState.editMode);
    });
    document.querySelectorAll("[data-quick-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.quickPreset === zoneState.preset);
    });

    renderSurfaceList();

    const getWingMembers = (side) =>
      [`${side}_box_top`, `${side}_box_left`, `${side}_box_right`]
        .map((id) => zoneState.zones?.[id])
        .filter(Boolean);
    const leftMembers = getWingMembers("left");
    const rightMembers = getWingMembers("right");
    const hasLeftIso = leftMembers.length > 0;
    const hasRightIso = rightMembers.length > 0;
    const hasAnyIso = hasLeftIso || hasRightIso;

    zoneLeftShapeRow?.querySelectorAll("[data-wing-shape]").forEach((btn) => {
      btn.classList.toggle("active", (btn.dataset.wingShape === "iso") === hasLeftIso);
    });
    zoneRightShapeRow?.querySelectorAll("[data-wing-shape]").forEach((btn) => {
      btn.classList.toggle("active", (btn.dataset.wingShape === "iso") === hasRightIso);
    });

    const actZ = zoneState.zones?.[zoneState.activeZoneId];
    const activeGroup =
      actZ?.unifiedGroup === "right_box" && hasRightIso
        ? "right_box"
        : actZ?.unifiedGroup === "left_box" && hasLeftIso
        ? "left_box"
        : hasLeftIso
        ? "left_box"
        : hasRightIso
        ? "right_box"
        : null;
    const activeGroupMembers = activeGroup ? getUnifiedGroupMembersOp(activeGroup) : [];
    const isActiveUnified = activeGroupMembers.length > 0 && Boolean(activeGroupMembers[0].unifiedMode);

    if (zoneIsoModeRow) {
      zoneIsoModeRow.style.display = hasAnyIso ? "" : "none";
      zoneIsoModeRow.querySelectorAll("[data-iso-mode]").forEach((btn) => {
        btn.classList.toggle("active", (btn.dataset.isoMode === "unified") === isActiveUnified);
      });
    }
    if (zoneGroupMoveBtn) {
      const gmOn = zoneState.groupMoveEnabled !== false;
      zoneGroupMoveBtn.style.display = hasAnyIso ? "" : "none";
      zoneGroupMoveBtn.classList.toggle("active", gmOn);
      zoneGroupMoveBtn.textContent = gmOn ? "ย้ายทั้งบล็อก 3 ด้าน: เปิด (ลากกลางกรอบ)" : "ย้ายทีละด้าน (แยก)";
    }

    // Sync Inspector controls for active zone + current cue
    const activeZ = zoneState.zones?.[zoneState.activeZoneId];
    const cueObj = CUES.find((c) => c.id === activeCueId);
    const cueCode = cueObj?.code || `Q0${activeCueId}`;
    if (zoneContentCueTag) {
      zoneContentCueTag.textContent = `${cueCode} · ${getZoneMetaLabel(zoneState.activeZoneId)}`;
    }
    if (zoneSourceRow) {
      zoneSourceRow.classList.toggle("hidden", !activeZ?.isCustom);
    }
    if (zoneSourceSelect && activeZ?.isCustom) {
      zoneSourceSelect.value = activeZ.source || "left";
    }
    const defaultWarp = zoneState.activeZoneId === "left" || zoneState.activeZoneId === "right" ? "upright" : "warp";
    const curWarp = activeZ?.warpMode || defaultWarp;
    document.querySelectorAll("[data-zone-warp]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.zoneWarp === curWarp);
    });
    const curClip = activeZ?.clipToFrame !== false;
    if (zoneClipToggleBtn) {
      zoneClipToggleBtn.classList.toggle("active", curClip);
      zoneClipToggleBtn.textContent = curClip ? "ตัดขอบตามกรอบ: เปิด" : "ล้นกรอบได้ (No Clip)";
    }
    const curEdge = Boolean(activeZ?.edgeGlow);
    if (zoneEdgeGlowBtn) {
      zoneEdgeGlowBtn.classList.toggle("active", curEdge);
      zoneEdgeGlowBtn.textContent = curEdge ? "ขอบเรืองแสง 3D: เปิด" : "ขอบเรืองแสง 3D: ปิด";
    }
    const brPct = Math.round((activeZ?.brightness ?? 1.0) * 100);
    if (zoneBrightnessSlider && document.activeElement !== zoneBrightnessSlider) {
      zoneBrightnessSlider.value = String(brPct);
    }
    if (zoneBrightnessVal) zoneBrightnessVal.textContent = `${brPct}%`;

    const fit = activeZ?.contentByCue?.[String(activeCueId)] || { scale: 1.0, x: 0.0, y: 0.0 };
    const scPct = Math.round((fit.scale ?? 1.0) * 100);
    const xPct = Math.round((fit.x ?? 0.0) * 100);
    const yPct = Math.round((fit.y ?? 0.0) * 100);
    if (zoneScaleSlider && document.activeElement !== zoneScaleSlider) zoneScaleSlider.value = String(scPct);
    if (zoneScaleVal) zoneScaleVal.textContent = `${scPct}%`;
    if (zoneXSlider && document.activeElement !== zoneXSlider) zoneXSlider.value = String(xPct);
    if (zoneXVal) zoneXVal.textContent = `${xPct > 0 ? "+" : ""}${xPct}%`;
    if (zoneYSlider && document.activeElement !== zoneYSlider) zoneYSlider.value = String(yPct);
    if (zoneYVal) zoneYVal.textContent = `${yPct > 0 ? "+" : ""}${yPct}%`;
  }

  function updateZoneEditorVisuals() {
    if (!zoneEditorBox || !zoneEditorSvg || !zoneState.zones) return;
    syncZoneButtonsUI();

    const rect = zoneEditorBox.getBoundingClientRect();
    const w = rect.width || 640;
    const h = rect.height || 360;

    let markup = "";
    // Draw active zone LAST so the currently focused zone is always on top for grabbing/moving
    const orderedIds = [...getAllZoneIds()].sort((a, b) =>
      a === zoneState.activeZoneId ? 1 : b === zoneState.activeZoneId ? -1 : 0
    );
    for (const zid of orderedIds) {
      const z = zoneState.zones[zid];
      if (!z || !Array.isArray(z.corners)) continue;
      const col = getZoneMetaColor(zid);
      const isAct = zid === zoneState.activeZoneId;
      const pts = z.corners.map((c) => [c.x * w, c.y * h]);
      const ptsStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
      markup += `<polygon data-zpick="${zid}" points="${ptsStr}" fill="${col}" fill-opacity="${!z.enabled ? 0.03 : isAct ? 0.16 : 0.06}" stroke="${col}" stroke-opacity="${!z.enabled ? 0.25 : isAct ? 0.98 : 0.48}" stroke-width="${isAct ? 2.4 : 1.3}" stroke-dasharray="${isAct ? "" : "5 4"}" style="pointer-events:auto;cursor:${isAct ? "move" : "pointer"};" />`;

      if (Array.isArray(z.mask) && z.mask.length >= 3) {
        const H = computeUnitToQuadH(z.corners);
        const mPts = z.mask.map((p) => {
          const mapped = H ? applyHMat(H, p.x, p.y) : bilerpQuad(z.corners, p.x, p.y);
          return [mapped.x * w, mapped.y * h];
        });
        const mStr = mPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        markup += `<polygon points="${mStr}" fill="none" stroke="${isAct && zoneState.editMode === "mask" ? "#facc15" : col}" stroke-opacity="${isAct ? 0.9 : 0.4}" stroke-width="${isAct && zoneState.editMode === "mask" ? 2.4 : 1.1}" stroke-dasharray="4 3" style="pointer-events:none;" />`;
      }

      const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
      const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
      markup += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="${col}" fill-opacity="${z.enabled ? 0.95 : 0.4}" font-size="11" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">${getZoneMetaLabel(zid)}${z.enabled ? "" : " (OFF)"}</text>`;
    }

    if (zoneSnapPt) {
      const sx = (zoneSnapPt.x * w).toFixed(1);
      const sy = (zoneSnapPt.y * h).toFixed(1);
      markup += `<circle cx="${sx}" cy="${sy}" r="11" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="3 2" style="pointer-events:none;" />`;
      markup += `<circle cx="${sx}" cy="${sy}" r="3.5" fill="#38bdf8" style="pointer-events:none;" />`;
    }

    const activeZ = zoneState.zones[zoneState.activeZoneId];
    if (activeZ && zoneState.editMode === "content") {
      const vbox = getZoneContentEditorBox(zoneState.activeZoneId, activeZ, w, h);
      const vStr = vbox.corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
      markup += `<polygon data-content-pan="${zoneState.activeZoneId}" points="${vStr}" fill="#e879f9" fill-opacity="0.16" stroke="#e879f9" stroke-opacity="0.98" stroke-width="2.2" style="pointer-events:auto;cursor:grab;" />`;
      markup += `<text x="${vbox.cx.toFixed(1)}" y="${vbox.cy.toFixed(1)}" fill="#f5d0fe" font-size="10" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">DRAG VIDEO</text>`;
    }

    zoneEditorSvg.innerHTML = markup;
    zoneEditorSvg.querySelectorAll("polygon[data-content-pan]").forEach((poly) => {
      poly.addEventListener("pointerdown", (ev) => {
        const zid = poly.getAttribute("data-content-pan");
        const z = zoneState.zones?.[zid];
        if (!z) return;
        ev.preventDefault();
        ev.stopPropagation();
        const r = zoneEditorBox.getBoundingClientRect();
        const vbox = getZoneContentEditorBox(zid, z, r.width || 640, r.height || 360);
        const curFit = z.contentByCue?.[String(activeCueId)] || { scale: 1.0, x: 0.0, y: 0.0 };
        zoneDragging = {
          zoneId: zid,
          mode: "content_pan",
          idx: -1,
          startPxX: ev.clientX,
          startPxY: ev.clientY,
          wc: vbox.wc,
          hc: vbox.hc,
          startFit: { scale: curFit.scale ?? 1.0, x: curFit.x ?? 0.0, y: curFit.y ?? 0.0 },
          moved: false
        };
      });
      poly.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        zoneState.editMode = "corners";
        zoneSelectedIdx = 0;
        send({ type: "SET_ZONE_EDIT_MODE", mode: "corners" });
        renderZoneEditor(true);
      });
    });

    zoneEditorSvg.querySelectorAll("polygon[data-zpick]").forEach((poly) => {
      poly.addEventListener("pointerdown", (ev) => {
        const zid = poly.getAttribute("data-zpick");
        if (!zid || !zoneState.zones?.[zid]) return;
        ev.preventDefault();
        ev.stopPropagation();
        const switched = zid !== zoneState.activeZoneId;
        if (switched) {
          zoneState.activeZoneId = zid;
          zoneSelectedIdx = 0;
          send({ type: "SET_ACTIVE_ZONE", zoneId: zid });
        }
        const r = zoneEditorBox.getBoundingClientRect();
        const pickedZ = zoneState.zones[zid];
        const moveWholeGroup = Boolean(pickedZ.unifiedGroup && zoneState.groupMoveEnabled !== false && !ev.altKey);
        if (moveWholeGroup) {
          const startMemberCorners = {};
          for (const m of getUnifiedGroupMembersOp(pickedZ.unifiedGroup)) {
            startMemberCorners[m.id] = m.corners.map((c) => ({ x: c.x, y: c.y }));
          }
          zoneDragging = {
            zoneId: zid,
            mode: "group_move",
            idx: -1,
            startX: r.width ? (ev.clientX - r.left) / r.width : 0,
            startY: r.height ? (ev.clientY - r.top) / r.height : 0,
            startMemberCorners,
            moved: false
          };
        } else {
          zoneDragging = {
            zoneId: zid,
            mode: "move",
            idx: -1,
            startX: r.width ? (ev.clientX - r.left) / r.width : 0,
            startY: r.height ? (ev.clientY - r.top) / r.height : 0,
            startCorners: pickedZ.corners.map((c) => ({ x: c.x, y: c.y })),
            moved: false
          };
        }
        if (switched) renderZoneEditor(true);
      });
      poly.addEventListener("dblclick", (ev) => {
        const zid = poly.getAttribute("data-zpick");
        if (!zid || !zoneState.zones?.[zid]) return;
        ev.preventDefault();
        ev.stopPropagation();
        zoneState.activeZoneId = zid;
        const nextMode = zoneState.editMode === "content" ? "corners" : "content";
        zoneState.editMode = nextMode;
        zoneSelectedIdx = 0;
        send({ type: "SET_ACTIVE_ZONE", zoneId: zid });
        send({ type: "SET_ZONE_EDIT_MODE", mode: nextMode });
        renderZoneEditor(true);
      });
    });

    if (!activeZ) return;
    const isMask = zoneState.editMode === "mask";
    const isContent = zoneState.editMode === "content";
    const H = isMask ? computeUnitToQuadH(activeZ.corners) : null;
    const vbox = isContent ? getZoneContentEditorBox(zoneState.activeZoneId, activeZ, w, h) : null;

    zoneHandleEls.forEach((el, idx) => {
      let pos = null;
      if (isContent && vbox) {
        const c = vbox.corners[idx];
        if (!c) return;
        pos = { x: c[0] / w, y: c[1] / h };
      } else if (isMask) {
        const pt = activeZ.mask[idx];
        if (!pt) return;
        pos = H ? applyHMat(H, pt.x, pt.y) : bilerpQuad(activeZ.corners, pt.x, pt.y);
      } else {
        const sp = RECT_8_HANDLES[idx];
        if (!sp) return;
        if (sp.type === "corner") {
          pos = activeZ.corners[sp.cornerIdx];
        } else {
          const [a, b] = sp.pair;
          pos = {
            x: (activeZ.corners[a].x + activeZ.corners[b].x) * 0.5,
            y: (activeZ.corners[a].y + activeZ.corners[b].y) * 0.5
          };
        }
      }
      el.style.left = `${(pos.x * 100).toFixed(2)}%`;
      el.style.top = `${(pos.y * 100).toFixed(2)}%`;
      el.classList.toggle("selected", idx === zoneSelectedIdx);
    });
  }

  function renderZoneEditor(forceRebuild = false) {
    if (!zoneEditorBox || !zoneEditorSvg || !zoneState.zones) return;
    const activeZ = zoneState.zones[zoneState.activeZoneId];
    if (!activeZ) return;

    const isMask = zoneState.editMode === "mask";
    const isContent = zoneState.editMode === "content";
    const count = isMask ? activeZ.mask.length : isContent ? 4 : RECT_8_HANDLES.length;
    const sig = `${zoneState.activeZoneId}|${zoneState.editMode}|${count}`;

    if (forceRebuild || sig !== zoneHandleSig || zoneHandleEls.length !== count) {
      zoneHandleSig = sig;
      for (const hEl of zoneHandleEls) hEl.remove();
      zoneHandleEls = [];
      if (zoneSelectedIdx >= count) zoneSelectedIdx = 0;

      const col = isContent ? "#e879f9" : isMask ? "#facc15" : getZoneMetaColor(zoneState.activeZoneId);
      const contentLabels = ["↖", "↗", "↘", "↙"];

      for (let idx = 0; idx < count; idx++) {
        const spec = isMask || isContent ? null : RECT_8_HANDLES[idx];
        const isEdge = !isMask && !isContent && spec.type === "edge";
        const el = document.createElement("div");
        el.className =
          "zone-handle" +
          (isEdge ? " edge-handle" : "") +
          (idx === zoneSelectedIdx ? " selected" : "");
        el.textContent = isMask ? `M${idx + 1}` : isContent ? contentLabels[idx] : spec.label;
        el.style.borderColor = col;
        el.style.color = col;

        el.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const curZ = zoneState.zones[zoneState.activeZoneId];
          if (!curZ) return;
          const r = zoneEditorBox.getBoundingClientRect();
          if (zoneState.editMode === "content") {
            const vbox = getZoneContentEditorBox(zoneState.activeZoneId, curZ, r.width || 640, r.height || 360);
            const curFit = curZ.contentByCue?.[String(activeCueId)] || { scale: 1.0, x: 0.0, y: 0.0 };
            const lx = ev.clientX - r.left;
            const ly = ev.clientY - r.top;
            zoneDragging = {
              zoneId: zoneState.activeZoneId,
              mode: "content",
              idx,
              vidCx: vbox.cx,
              vidCy: vbox.cy,
              startDist: Math.max(10, Math.hypot(lx - vbox.cx, ly - vbox.cy)),
              startFit: { scale: curFit.scale ?? 1.0, x: curFit.x ?? 0.0, y: curFit.y ?? 0.0 }
            };
          } else {
            zoneDragging = {
              zoneId: zoneState.activeZoneId,
              mode: zoneState.editMode,
              idx,
              startX: r.width ? (ev.clientX - r.left) / r.width : 0,
              startY: r.height ? (ev.clientY - r.top) / r.height : 0,
              startCorners: curZ.corners.map((c) => ({ x: c.x, y: c.y }))
            };
          }
          zoneSelectedIdx = idx;
          el.setPointerCapture(ev.pointerId);
          updateZoneEditorVisuals();
        });

        el.addEventListener("pointermove", (ev) => {
          if (!zoneDragging || zoneDragging.idx !== idx || zoneDragging.zoneId !== zoneState.activeZoneId) return;
          const curZ = zoneState.zones[zoneState.activeZoneId];
          if (!curZ) return;
          const r = zoneEditorBox.getBoundingClientRect();
          if (!r.width || !r.height) return;

          if (zoneDragging.mode === "content") {
            const lx = ev.clientX - r.left;
            const ly = ev.clientY - r.top;
            const curDist = Math.max(6, Math.hypot(lx - zoneDragging.vidCx, ly - zoneDragging.vidCy));
            const nextScale = Math.max(0.2, Math.min(3.0, zoneDragging.startFit.scale * (curDist / zoneDragging.startDist)));
            const fit = { scale: nextScale, x: zoneDragging.startFit.x, y: zoneDragging.startFit.y };
            if (!curZ.contentByCue) curZ.contentByCue = {};
            curZ.contentByCue[String(activeCueId)] = fit;
            send({ type: "SET_ZONE_CONTENT", zoneId: zoneState.activeZoneId, cueId: activeCueId, fit });
            updateZoneEditorVisuals();
            return;
          }

          const nx = Math.max(-0.15, Math.min(1.15, (ev.clientX - r.left) / r.width));
          const ny = Math.max(-0.15, Math.min(1.15, (ev.clientY - r.top) / r.height));

          if (zoneDragging.mode === "corners") {
            const sp = RECT_8_HANDLES[idx];
            if (sp.type === "corner") {
              const sn = snapEditorCorner(zoneState.activeZoneId, nx, ny, ev.altKey);
              curZ.corners[sp.cornerIdx] = { x: sn.x, y: sn.y };
            } else {
              zoneSnapPt = null;
              const dx = nx - zoneDragging.startX;
              const dy = ny - zoneDragging.startY;
              for (const ci of sp.pair) {
                curZ.corners[ci] = {
                  x: Math.max(-0.15, Math.min(1.15, zoneDragging.startCorners[ci].x + dx)),
                  y: Math.max(-0.15, Math.min(1.15, zoneDragging.startCorners[ci].y + dy))
                };
              }
            }
            send({ type: "SET_ZONE_CORNERS", zoneId: zoneState.activeZoneId, corners: curZ.corners });
          } else {
            curZ.mask[idx] = screenToZoneLocal(curZ.corners, nx, ny);
            send({ type: "SET_ZONE_MASK", zoneId: zoneState.activeZoneId, mask: curZ.mask });
          }
          updateZoneEditorVisuals();
        });

        const endDrag = () => {
          if (zoneDragging && zoneDragging.idx === idx) {
            zoneDragging = null;
            zoneSnapPt = null;
            updateZoneEditorVisuals();
          }
        };
        el.addEventListener("pointerup", endDrag);
        el.addEventListener("pointercancel", endDrag);

        zoneEditorBox.appendChild(el);
        zoneHandleEls.push(el);
      }
    }

    updateZoneEditorVisuals();
  }

  window.addEventListener("pointermove", (ev) => {
    if (!zoneDragging || (zoneDragging.mode !== "move" && zoneDragging.mode !== "group_move" && zoneDragging.mode !== "content_pan")) return;
    const curZ = zoneState.zones?.[zoneDragging.zoneId];
    if (!curZ || !zoneEditorBox) return;
    const r = zoneEditorBox.getBoundingClientRect();
    if (!r.width || !r.height) return;

    if (zoneDragging.mode === "content_pan") {
      const dxPx = ev.clientX - zoneDragging.startPxX;
      const dyPx = ev.clientY - zoneDragging.startPxY;
      if (!zoneDragging.moved && Math.hypot(dxPx, dyPx) < 2) return;
      zoneDragging.moved = true;
      const fit = {
        scale: zoneDragging.startFit.scale,
        x: Math.max(-1.5, Math.min(1.5, zoneDragging.startFit.x + dxPx / Math.max(10, zoneDragging.wc))),
        y: Math.max(-1.5, Math.min(1.5, zoneDragging.startFit.y + dyPx / Math.max(10, zoneDragging.hc)))
      };
      if (!curZ.contentByCue) curZ.contentByCue = {};
      curZ.contentByCue[String(activeCueId)] = fit;
      send({ type: "SET_ZONE_CONTENT", zoneId: zoneDragging.zoneId, cueId: activeCueId, fit });
      updateZoneEditorVisuals();
      return;
    }

    const nx = (ev.clientX - r.left) / r.width;
    const ny = (ev.clientY - r.top) / r.height;
    const rawDx = nx - zoneDragging.startX;
    const rawDy = ny - zoneDragging.startY;
    if (!zoneDragging.moved && Math.hypot(rawDx * r.width, rawDy * r.height) < 2) return;
    zoneDragging.moved = true;

    if (zoneDragging.mode === "group_move" && zoneDragging.startMemberCorners) {
      const allStart = Object.values(zoneDragging.startMemberCorners).flat();
      const minDx = Math.max(...allStart.map((c) => -0.15 - c.x));
      const maxDx = Math.min(...allStart.map((c) => 1.15 - c.x));
      const minDy = Math.max(...allStart.map((c) => -0.15 - c.y));
      const maxDy = Math.min(...allStart.map((c) => 1.15 - c.y));
      const dx = Math.max(minDx, Math.min(maxDx, rawDx));
      const dy = Math.max(minDy, Math.min(maxDy, rawDy));
      const updates = {};
      for (const [mid, sc] of Object.entries(zoneDragging.startMemberCorners)) {
        const mz = zoneState.zones?.[mid];
        if (!mz) continue;
        const nextCorners = sc.map((c) => ({ x: c.x + dx, y: c.y + dy }));
        mz.corners = nextCorners;
        updates[mid] = nextCorners;
      }
      send({ type: "SET_GROUP_CORNERS", updates });
      updateZoneEditorVisuals();
      return;
    }

    const sc = zoneDragging.startCorners;
    const minDx = Math.max(...sc.map((c) => -0.15 - c.x));
    const maxDx = Math.min(...sc.map((c) => 1.15 - c.x));
    const minDy = Math.max(...sc.map((c) => -0.15 - c.y));
    const maxDy = Math.min(...sc.map((c) => 1.15 - c.y));
    const dx = Math.max(minDx, Math.min(maxDx, rawDx));
    const dy = Math.max(minDy, Math.min(maxDy, rawDy));

    for (let i = 0; i < 4; i++) {
      curZ.corners[i] = { x: sc[i].x + dx, y: sc[i].y + dy };
    }
    send({ type: "SET_ZONE_CORNERS", zoneId: zoneDragging.zoneId, corners: curZ.corners });
    updateZoneEditorVisuals();
  });

  const endZoneMoveDrag = () => {
    if (zoneDragging && (zoneDragging.mode === "move" || zoneDragging.mode === "group_move" || zoneDragging.mode === "content_pan")) {
      zoneDragging = null;
    }
  };
  window.addEventListener("pointerup", endZoneMoveDrag);
  window.addEventListener("pointercancel", endZoneMoveDrag);

  // Wire Live Show Quick Mapping Preset Controls (Independent Mapping System)
  document.querySelectorAll("[data-quick-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const presetId = btn.dataset.quickPreset;
      document.querySelectorAll("[data-quick-preset]").forEach((b) => {
        b.classList.toggle("active", b.dataset.quickPreset === presetId);
      });
      if (zonePresetBadge) {
        zonePresetBadge.textContent = presetId === "stage_fullscreen_cue" ? "Full Cue Backdrop" : "3-Object Stage";
      }
      if (mappingStudio && window.SV_MAPPING) {
        mappingStudio.mappingState = window.SV_MAPPING.createDefaultMappingState(presetId);
        mappingStudio.pushMappingToBackdrop(true);
        mappingStudio.renderAll();
      } else if (window.SV_MAPPING) {
        const nextMap = window.SV_MAPPING.createDefaultMappingState(presetId);
        send({ type: "SET_MAPPING_STATE", mappingState: nextMap });
      }
    });
  });
  zonePresetSelect?.addEventListener("change", () => {
    send({ type: "SET_ZONE_PRESET", preset: zonePresetSelect.value });
  });
  toggleTestGridBtn?.addEventListener("click", () => send({ type: "TOGGLE_TEST_GRID" }));
  zonesTestGridBtn?.addEventListener("click", () => send({ type: "TOGGLE_TEST_GRID" }));
  zonesProjOverlayBtn?.addEventListener("click", () => send({ type: "TOGGLE_CALIBRATION" }));
  zonesSnapBtn?.addEventListener("click", () => {
    const next = zoneState.snapEnabled === false;
    zoneState.snapEnabled = next;
    send({ type: "SET_SNAP_ENABLED", value: next });
    syncZoneButtonsUI();
  });

  document.getElementById("zone-add-quad-btn")?.addEventListener("click", () => {
    send({ type: "ADD_CUSTOM_SURFACE", opts: {} });
  });
  document.getElementById("zone-add-cube-btn")?.addEventListener("click", () => {
    send({ type: "ADD_ISO_CUBE" });
  });
  const wireWingShapeRow = (rowEl, side) => {
    rowEl?.querySelectorAll("[data-wing-shape]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.wingShape === "iso") {
          send({ type: "SPLIT_WING_3FACE", side });
        } else {
          send({ type: "RESTORE_WING_1FACE", side });
        }
      });
    });
  };
  wireWingShapeRow(zoneLeftShapeRow, "left");
  wireWingShapeRow(zoneRightShapeRow, "right");

  zoneIsoModeRow?.querySelectorAll("[data-iso-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const unifiedMode = btn.dataset.isoMode === "unified";
      const actZ = zoneState.zones?.[zoneState.activeZoneId];
      const groupId =
        actZ?.unifiedGroup === "right_box"
          ? "right_box"
          : actZ?.unifiedGroup === "left_box"
          ? "left_box"
          : getUnifiedGroupMembersOp("left_box").length
          ? "left_box"
          : "right_box";
      for (const m of getUnifiedGroupMembersOp(groupId)) m.unifiedMode = unifiedMode;
      send({ type: "SET_GROUP_UNIFIED_MODE", groupId, unifiedMode });
      syncZoneButtonsUI();
    });
  });
  zoneGroupMoveBtn?.addEventListener("click", () => {
    const next = zoneState.groupMoveEnabled === false;
    zoneState.groupMoveEnabled = next;
    send({ type: "SET_GROUP_MOVE_ENABLED", value: next });
    syncZoneButtonsUI();
  });

  zoneSourceSelect?.addEventListener("change", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (z) z.source = zoneSourceSelect.value;
    send({ type: "SET_ZONE_PROPS", zoneId: zoneState.activeZoneId, patch: { source: zoneSourceSelect.value } });
  });

  zoneClipToggleBtn?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    const next = !(z?.clipToFrame !== false);
    if (z) z.clipToFrame = next;
    send({ type: "SET_ZONE_CLIP", zoneId: zoneState.activeZoneId, clipToFrame: next });
    syncZoneButtonsUI();
  });

  zoneEdgeGlowBtn?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    const next = !Boolean(z?.edgeGlow);
    if (z) z.edgeGlow = next;
    send({ type: "SET_ZONE_PROPS", zoneId: zoneState.activeZoneId, patch: { edgeGlow: next } });
    syncZoneButtonsUI();
  });

  zoneBrightnessSlider?.addEventListener("input", () => {
    const pct = Number(zoneBrightnessSlider.value || 100);
    const br = pct / 100;
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (z) z.brightness = br;
    if (zoneBrightnessVal) zoneBrightnessVal.textContent = `${pct}%`;
    send({ type: "SET_ZONE_PROPS", zoneId: zoneState.activeZoneId, patch: { brightness: br } });
  });

  document.querySelectorAll("[data-zone-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      zoneState.editMode = btn.dataset.zoneMode;
      zoneSelectedIdx = 0;
      send({ type: "SET_ZONE_EDIT_MODE", mode: zoneState.editMode });
      renderZoneEditor(true);
    });
  });

  document.getElementById("zone-mask-rect8-btn")?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (!z) return;
    z.mask = RECT_8_MASK.map((p) => ({ x: p.x, y: p.y }));
    zoneState.editMode = "mask";
    zoneSelectedIdx = 0;
    send({ type: "SET_ZONE_MASK", zoneId: zoneState.activeZoneId, mask: z.mask });
    send({ type: "SET_ZONE_EDIT_MODE", mode: "mask" });
    renderZoneEditor(true);
  });

  document.getElementById("zone-mask-add-btn")?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (!z || !Array.isArray(z.mask) || z.mask.length >= 16) return;
    const idx = Math.max(0, Math.min(z.mask.length - 1, zoneSelectedIdx));
    const a = z.mask[idx];
    const b = z.mask[(idx + 1) % z.mask.length];
    z.mask.splice(idx + 1, 0, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
    zoneState.editMode = "mask";
    zoneSelectedIdx = idx + 1;
    send({ type: "SET_ZONE_MASK", zoneId: zoneState.activeZoneId, mask: z.mask });
    send({ type: "SET_ZONE_EDIT_MODE", mode: "mask" });
    renderZoneEditor(true);
  });

  document.getElementById("zone-mask-del-btn")?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (!z || !Array.isArray(z.mask) || z.mask.length <= 4) return;
    const idx = Math.max(0, Math.min(z.mask.length - 1, zoneSelectedIdx));
    z.mask.splice(idx, 1);
    zoneSelectedIdx = Math.min(idx, z.mask.length - 1);
    zoneState.editMode = "mask";
    send({ type: "SET_ZONE_MASK", zoneId: zoneState.activeZoneId, mask: z.mask });
    send({ type: "SET_ZONE_EDIT_MODE", mode: "mask" });
    renderZoneEditor(true);
  });

  document.querySelectorAll("[data-zone-warp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.zoneWarp;
      const z = zoneState.zones?.[zoneState.activeZoneId];
      if (z) z.warpMode = mode;
      send({ type: "SET_ZONE_WARP_MODE", zoneId: zoneState.activeZoneId, mode });
      syncZoneButtonsUI();
    });
  });

  document.querySelectorAll("[data-zone-clip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const clipToFrame = btn.dataset.zoneClip === "on";
      const z = zoneState.zones?.[zoneState.activeZoneId];
      if (z) z.clipToFrame = clipToFrame;
      send({ type: "SET_ZONE_CLIP", zoneId: zoneState.activeZoneId, clipToFrame });
      syncZoneButtonsUI();
    });
  });

  function pushZoneContentFitFromSliders() {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    const fit = {
      scale: Number(zoneScaleSlider?.value || 100) / 100,
      x: Number(zoneXSlider?.value || 0) / 100,
      y: Number(zoneYSlider?.value || 0) / 100
    };
    if (z) {
      const targets = z.unifiedGroup && z.unifiedMode ? getUnifiedGroupMembersOp(z.unifiedGroup) : [z];
      for (const m of targets) {
        if (!m.contentByCue) m.contentByCue = {};
        m.contentByCue[String(activeCueId)] = { ...fit };
      }
    }
    if (zoneScaleVal) zoneScaleVal.textContent = `${Math.round(fit.scale * 100)}%`;
    const xp = Math.round(fit.x * 100);
    const yp = Math.round(fit.y * 100);
    if (zoneXVal) zoneXVal.textContent = `${xp > 0 ? "+" : ""}${xp}%`;
    if (zoneYVal) zoneYVal.textContent = `${yp > 0 ? "+" : ""}${yp}%`;
    send({ type: "SET_ZONE_CONTENT", zoneId: zoneState.activeZoneId, cueId: activeCueId, fit });
  }

  zoneScaleSlider?.addEventListener("input", pushZoneContentFitFromSliders);
  zoneXSlider?.addEventListener("input", pushZoneContentFitFromSliders);
  zoneYSlider?.addEventListener("input", pushZoneContentFitFromSliders);

  document.getElementById("zone-content-reset-btn")?.addEventListener("click", () => {
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (z?.contentByCue) delete z.contentByCue[String(activeCueId)];
    send({ type: "RESET_ZONE_CONTENT", zoneId: zoneState.activeZoneId, cueId: activeCueId });
    syncZoneButtonsUI();
  });

  document.getElementById("zone-content-all-btn")?.addEventListener("click", () => {
    const fit = {
      scale: Number(zoneScaleSlider?.value || 100) / 100,
      x: Number(zoneXSlider?.value || 0) / 100,
      y: Number(zoneYSlider?.value || 0) / 100
    };
    const z = zoneState.zones?.[zoneState.activeZoneId];
    if (z) {
      if (!z.contentByCue) z.contentByCue = {};
      for (const c of CUES) z.contentByCue[String(c.id)] = { ...fit };
    }
    send({ type: "APPLY_ZONE_CONTENT_ALL", zoneId: zoneState.activeZoneId, fit });
    syncZoneButtonsUI();
  });

  document.getElementById("zone-reset-active-btn")?.addEventListener("click", () => {
    send({ type: "RESET_ACTIVE_ZONE" });
  });
  document.getElementById("zone-reset-all-btn")?.addEventListener("click", () => {
    send({ type: "RESET_KEYSTONE" });
  });

  // Export / Import Mapping JSON for safe on-stage backup
  document.getElementById("zones-export-btn")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(zoneState, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `silenced_voices_mapping_${zoneState.preset || "custom"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const zonesImportInput = document.getElementById("zones-import-input");
  document.getElementById("zones-import-btn")?.addEventListener("click", () => zonesImportInput?.click());
  zonesImportInput?.addEventListener("change", (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        send({ type: "IMPORT_ZONE_STATE", state: parsed });
      } catch (_) {}
    };
    reader.readAsText(file);
    zonesImportInput.value = "";
  });

  // Live Scene Controls (Q04..Q12)
  function applyTensionPct(pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    liveSceneTension = clamped / 100;
    if (tensionSlider) tensionSlider.value = String(clamped);
    if (tensionVal) tensionVal.textContent = `${clamped}%`;
    if (tensionBadge) tensionBadge.textContent = `${clamped}%`;
    send({ type: "SET_SCENE_TENSION", value: clamped / 100 });
  }
  tensionSlider?.addEventListener("input", () => applyTensionPct(Number(tensionSlider.value)));
  document.querySelectorAll("[data-tension-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyTensionPct(Number(btn.dataset.tensionPreset)));
  });

  waterSafeBtn?.addEventListener("click", () => {
    liveWaterSafe = !liveWaterSafe;
    send({ type: "SET_WATER_SAFE", value: liveWaterSafe });
  });

  faceGuideBtn?.addEventListener("click", () => {
    liveFaceGuide = !liveFaceGuide;
    send({ type: "SET_FACE_SPOT", patch: { showGuide: liveFaceGuide } });
  });
  faceXSlider?.addEventListener("input", () => {
    send({ type: "SET_FACE_SPOT", patch: { x: Number(faceXSlider.value) / 100 } });
  });
  faceYSlider?.addEventListener("input", () => {
    send({ type: "SET_FACE_SPOT", patch: { y: Number(faceYSlider.value) / 100 } });
  });
  faceScaleSlider?.addEventListener("input", () => {
    send({ type: "SET_FACE_SPOT", patch: { scale: Number(faceScaleSlider.value) / 100 } });
  });
  document.getElementById("cal-done-btn").addEventListener("click", () => {
    persistCameraQuadLocally();
    send({ type: "SET_CAMERA_QUAD", quad: calQuad });
    send({ type: "SET_CLIP_QUAD", value: calClipOutside });
    setActiveTab("live");
  });

  function lerpPt(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function renderCalOverlay() {
    const rect = calCanvasBox.getBoundingClientRect();
    const w = rect.width || 640;
    const h = rect.height || 360;
    const pts = calQuad.map((p) => ({ x: p.x * w, y: p.y * h }));

    const polyPts = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    let gridLines = "";
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const top = lerpPt(pts[0], pts[1], t);
      const bot = lerpPt(pts[3], pts[2], t);
      gridLines += `<line class="cal-grid-line" x1="${top.x.toFixed(1)}" y1="${top.y.toFixed(1)}" x2="${bot.x.toFixed(1)}" y2="${bot.y.toFixed(1)}"></line>`;
    }
    for (let j = 1; j <= 2; j++) {
      const t = j / 3;
      const left = lerpPt(pts[0], pts[3], t);
      const right = lerpPt(pts[1], pts[2], t);
      gridLines += `<line class="cal-grid-line" x1="${left.x.toFixed(1)}" y1="${left.y.toFixed(1)}" x2="${right.x.toFixed(1)}" y2="${right.y.toFixed(1)}"></line>`;
    }

    calSvg.innerHTML = `<polygon class="cal-quad-poly" points="${polyPts}"></polygon>${gridLines}`;

    calHandles.forEach((handle, i) => {
      handle.style.left = `${(calQuad[i].x * 100).toFixed(2)}%`;
      handle.style.top = `${(calQuad[i].y * 100).toFixed(2)}%`;
      handle.classList.toggle("selected", i === calSelectedIdx);
    });

    const fmt = (p) => `${Math.round(p.x * 100)}%, ${Math.round(p.y * 100)}%`;
    document.getElementById("coord-tl").textContent = fmt(calQuad[0]);
    document.getElementById("coord-tr").textContent = fmt(calQuad[1]);
    document.getElementById("coord-br").textContent = fmt(calQuad[2]);
    document.getElementById("coord-bl").textContent = fmt(calQuad[3]);
  }

  function buildCalHandles() {
    calHandles = CAL_LABELS.map((label, idx) => {
      const el = document.createElement("div");
      el.className = "cal-handle" + (idx === 0 ? " selected" : "");
      el.textContent = label;

      el.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        calDraggingIdx = idx;
        calSelectedIdx = idx;
        el.setPointerCapture(ev.pointerId);
        renderCalOverlay();
      });

      el.addEventListener("pointermove", (ev) => {
        if (calDraggingIdx !== idx) return;
        const rect = calCanvasBox.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        calQuad[idx].x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        calQuad[idx].y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
        renderCalOverlay();
        persistCameraQuadLocally();
        send({ type: "SET_CAMERA_QUAD", quad: calQuad });
      });

      const stopDrag = () => {
        if (calDraggingIdx === idx) {
          calDraggingIdx = -1;
          persistCameraQuadLocally();
          send({ type: "SET_CAMERA_QUAD", quad: calQuad });
        }
      };
      el.addEventListener("pointerup", stopDrag);
      el.addEventListener("pointercancel", stopDrag);

      calCanvasBox.appendChild(el);
      return el;
    });
    renderCalOverlay();
  }

  buildCalHandles();
  window.addEventListener("resize", () => {
    if (activeTab === "cal") renderCalOverlay();
    if (activeTab === "zones") {
      if (mappingStudio) { mappingStudio.renderOverlay(); mappingStudio.renderTimeline(); }
      else renderZoneEditor();
    }
  });

  document.getElementById("cal-reset-quad-btn").addEventListener("click", () => {
    calQuad = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 }
    ];
    renderCalOverlay();
    persistCameraQuadLocally();
    send({ type: "RESET_CAMERA_QUAD" });
  });

  calClipBtn.addEventListener("click", () => {
    calClipOutside = !calClipOutside;
    calClipBtn.textContent = calClipOutside ? "กรองเฉพาะในกรอบ: เปิด" : "กรองเฉพาะในกรอบ: ปิด";
    calClipBtn.classList.toggle("active", calClipOutside);
    persistCameraQuadLocally();
    send({ type: "SET_CLIP_QUAD", value: calClipOutside });
  });

  document.getElementById("cal-keystone-btn").addEventListener("click", () => send({ type: "TOGGLE_CALIBRATION" }));
  document.getElementById("cal-keystone-reset-btn").addEventListener("click", () => send({ type: "RESET_KEYSTONE" }));

  // =========================================================================
  // TRANSPORT, TRANSITION, VIDEO & CUT CONTROLS
  // =========================================================================
  document.getElementById("open-backdrop-btn").addEventListener("click", () => {
    window.open(`index.html?v=${STAGE_VERSION}`, "SilencedVoicesBackdropTV", "width=1280,height=720");
  });

  document.getElementById("next-cue-btn").addEventListener("click", fireNextCue);
  document.getElementById("glitch-btn").addEventListener("click", () => send({ type: "TRIGGER_GLITCH" }));

  document.getElementById("blackout-btn").addEventListener("click", () => {
    isBlackout = !isBlackout;
    send({ type: "TOGGLE_BLACKOUT", value: isBlackout });
    updateLocalCueHighlight();
  });

  dimmerSlider.addEventListener("input", () => {
    const pct = Number(dimmerSlider.value);
    liveDimmerVal = pct / 100;
    dimmerVal.textContent = `${pct}%`;
    send({ type: "SET_DIMMER", value: pct / 100 });
  });

  document.querySelectorAll("[data-transition-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      send({ type: "SET_TRANSITION_MODE", mode: btn.dataset.transitionMode });
    });
  });

  if (preshowTitleBtn) {
    preshowTitleBtn.addEventListener("click", () => send({ type: "TOGGLE_PRESHOW_TITLE" }));
  }
  if (preshowBgmBtn) {
    preshowBgmBtn.addEventListener("click", () => send({ type: "TOGGLE_PRESHOW_BGM" }));
  }
  if (countdownBeepBtn) {
    countdownBeepBtn.addEventListener("click", () => send({ type: "TOGGLE_COUNTDOWN_BEEP" }));
  }

  // Video Controls
  videoTogglePauseBtn.addEventListener("click", () => send({ type: "VIDEO_TOGGLE_PAUSE" }));
  videoRestartBtn.addEventListener("click", () => send({ type: "VIDEO_RESTART" }));
  videoLiveZoomBtn?.addEventListener("click", () => send({ type: "TRIGGER_LIVE_ZOOM" }));
  videoResumeFrozenBtn.addEventListener("click", () => send({ type: "VIDEO_RESUME_FROZEN" }));

  videoSeekSlider.addEventListener("pointerdown", () => { isDraggingSeek = true; });
  videoSeekSlider.addEventListener("pointerup", () => { isDraggingSeek = false; });
  videoSeekSlider.addEventListener("change", () => {
    isDraggingSeek = false;
    send({ type: "VIDEO_SEEK", time: Number(videoSeekSlider.value) });
  });
  videoSeekSlider.addEventListener("input", () => {
    send({ type: "VIDEO_SEEK", time: Number(videoSeekSlider.value) });
  });

  cutStrobeBtn.addEventListener("click", () => send({ type: "SET_CUT_STROBE" }));
  cutRateSlider.addEventListener("input", () => {
    const hz = Number(cutRateSlider.value);
    cutRateVal.textContent = `${hz.toFixed(1)} Hz`;
    send({ type: "SET_CUT_STROBE_RATE", value: hz });
  });

  function setCutHold(state) {
    if (cutHoldActive === state) return;
    cutHoldActive = state;
    cutHoldBtn.classList.toggle("active", state);
    send({ type: "SET_MANUAL_CUT_HOLD", value: state });
  }
  cutHoldBtn.addEventListener("pointerdown", () => setCutHold(true));
  cutHoldBtn.addEventListener("pointerup", () => setCutHold(false));
  cutHoldBtn.addEventListener("pointerleave", () => setCutHold(false));
  cutHoldBtn.addEventListener("pointercancel", () => setCutHold(false));

  // Projection & Tracking Controls
  document.getElementById("toggle-keystone-btn").addEventListener("click", () => send({ type: "TOGGLE_CALIBRATION" }));
  document.getElementById("reset-keystone-btn").addEventListener("click", () => send({ type: "RESET_KEYSTONE" }));
  document.getElementById("flip-x-btn").addEventListener("click", () => send({ type: "TOGGLE_FLIP_X" }));
  document.getElementById("flip-y-btn").addEventListener("click", () => send({ type: "TOGGLE_FLIP_Y" }));

  document.querySelectorAll("[data-track-mode]").forEach((btn) => {
    btn.addEventListener("click", () => send({ type: "SET_TRACKING_MODE", mode: btn.dataset.trackMode }));
  });

  cameraSelect.addEventListener("change", () => send({ type: "SET_CAMERA_DEVICE", deviceId: cameraSelect.value }));
  document.getElementById("refresh-cam-btn").addEventListener("click", () => send({ type: "REFRESH_CAMERAS" }));

  roiTopSlider.addEventListener("input", () => {
    const pct = Number(roiTopSlider.value);
    roiTopVal.textContent = `${pct}%`;
    send({ type: "SET_ROI_TOP", value: pct / 100 });
  });

  cameraFeedVideo.addEventListener("click", (ev) => {
    const rect = cameraFeedVideo.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    send({ type: "PICK_COLOR_AT", nx, ny });
  });

  // =========================================================================
  // KEYBOARD SHORTCUTS
  // =========================================================================
  window.addEventListener("keydown", (ev) => {
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    if (activeTab === "zones" && mappingStudio) {
      if (mappingStudio.handleKeyDown(ev)) return;
    }

    if (activeTab === "cal") {
      const step = ev.shiftKey ? 0.03 : 0.01;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(ev.key)) {
        ev.preventDefault();
        const c = calQuad[calSelectedIdx];
        if (ev.key === "ArrowLeft") c.x = Math.max(0, c.x - step);
        if (ev.key === "ArrowRight") c.x = Math.min(1, c.x + step);
        if (ev.key === "ArrowUp") c.y = Math.max(0, c.y - step);
        if (ev.key === "ArrowDown") c.y = Math.min(1, c.y + step);
        renderCalOverlay();
        send({ type: "SET_CAMERA_QUAD", quad: calQuad });
        return;
      }
      if (ev.key === "Tab") {
        ev.preventDefault();
        calSelectedIdx = (calSelectedIdx + 1) % 4;
        renderCalOverlay();
        return;
      }
    }

    const matchedCue = CUES.find((c) => c.hotkey === ev.key);
    if (matchedCue) {
      fireCue(matchedCue.id);
    } else if (ev.code === "Space") {
      ev.preventDefault();
      fireNextCue();
    } else if (ev.key === "p" || ev.key === "P") {
      send({ type: "VIDEO_TOGGLE_PAUSE" });
    } else if (ev.key === "z" || ev.key === "Z") {
      send({ type: "TRIGGER_LIVE_ZOOM" });
    } else if (ev.key === "x" || ev.key === "X") {
      if (!ev.repeat) setCutHold(true);
    } else if (ev.key === "b" || ev.key === "B") {
      isBlackout = !isBlackout;
      send({ type: "TOGGLE_BLACKOUT", value: isBlackout });
      updateLocalCueHighlight();
    } else if (ev.key === "g" || ev.key === "G") {
      send({ type: "TRIGGER_GLITCH" });
    } else if (ev.key === "c" || ev.key === "C") {
      send({ type: "TOGGLE_CALIBRATION" });
    } else if (ev.key === "r" || ev.key === "R") {
      send({ type: "RESET_KEYSTONE" });
    }
  });

  window.addEventListener("keyup", (ev) => {
    if (ev.key === "x" || ev.key === "X") {
      setCutHold(false);
    }
  });

  // =========================================================================
  // LOCAL WEBRTC CAMERA RECEIVER & OVERLAY DRAWING
  // =========================================================================
  async function handleRtcOffer(sdp, opSessionId) {
    if (typeof RTCPeerConnection === "undefined") return;
    if (opSessionId && opSessionId !== OP_SESSION_ID) return;
    if (rtcPeer) {
      try { rtcPeer.close(); } catch (_) {}
      rtcPeer = null;
    }
    pendingOpIce = [];
    try {
      const pc = new RTCPeerConnection();
      rtcPeer = pc;

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        rtcConnected = true;
        if (cameraFeedVideo.srcObject !== stream) cameraFeedVideo.srcObject = stream;
        cameraFeedVideo.style.display = "block";
        cameraFeedVideo.play().catch(() => {});
        cameraPlaceholder.style.display = "none";

        if (calCamVideo.srcObject !== stream) calCamVideo.srcObject = stream;
        calCamVideo.style.display = "block";
        calCamVideo.play().catch(() => {});
        calCamPlaceholder.style.display = "none";
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected" || pc.connectionState === "closed") {
          rtcConnected = false;
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          send({ type: "RTC_ICE_FROM_OP", opSessionId: OP_SESSION_ID, candidate: ev.candidate.toJSON() });
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      for (const c of pendingOpIce) {
        pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingOpIce = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send({ type: "RTC_ANSWER", opSessionId: OP_SESSION_ID, sdp: pc.localDescription.toJSON() });
    } catch (_) {}
  }

  function drawTrackingOverlayOnCanvas(canvas, ctx, tracking, actors, showBlueQuad) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!tracking) return;

    if (showBlueQuad && Array.isArray(tracking.cameraQuad) && tracking.cameraQuad.length === 4) {
      const q = tracking.cameraQuad;
      const isCustom =
        q[0].x > 0.005 || q[0].y > 0.005 || q[1].x < 0.995 || q[1].y > 0.005 ||
        q[2].x < 0.995 || q[2].y < 0.995 || q[3].x > 0.005 || q[3].y < 0.995;
      if (isCustom) {
        ctx.save();
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(q[0].x * w, q[0].y * h);
        for (let i = 1; i < 4; i++) ctx.lineTo(q[i].x * w, q[i].y * h);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    if (tracking.roiTop > 0.01) {
      const cutY = Math.round(tracking.roiTop * h);
      ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      ctx.fillRect(0, 0, w, cutY);
      ctx.save();
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, cutY);
      ctx.lineTo(w, cutY);
      ctx.stroke();
      ctx.restore();
    }

    if (Array.isArray(tracking.handDots)) {
      for (const hd of tracking.handDots) {
        ctx.fillStyle = hd.inside ? "#00f0ff" : "rgba(156, 163, 175, 0.45)";
        for (const [nx, ny] of hd.pts) {
          ctx.beginPath();
          ctx.arc(nx * w, ny * h, Math.max(2.2, w * 0.005), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (const a of actors || []) {
      const px = (a.camX !== undefined ? a.camX : a.x / CFG.stage.width) * w;
      const py = (a.camY !== undefined ? a.camY : a.y / CFG.stage.height) * h;
      const ringR = Math.max(9, w * 0.024);
      const isFist = a.gesture === "fist";
      ctx.strokeStyle = isFist ? "#ef4444" : "#22c55e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = isFist ? "#ef4444" : "#22c55e";
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // LIVE SYNC FROM BACKDROP WINDOW
  // =========================================================================
  channel.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || !msg.type) return;

    if (msg.type === "RTC_OFFER" && msg.sdp) {
      handleRtcOffer(msg.sdp, msg.opSessionId);
      return;
    }
    if (msg.type === "RTC_ICE_FROM_STAGE" && msg.candidate) {
      if (msg.opSessionId && msg.opSessionId !== OP_SESSION_ID) return;
      if (rtcPeer && rtcPeer.remoteDescription) {
        rtcPeer.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        pendingOpIce.push(msg.candidate);
      }
      return;
    }

    if (msg.type === "TIMELINE_SYNC" && msg.payload) {
      mappingStudio?.receiveTimelineClock(msg.payload);
      return;
    }

    if (msg.type === "TRACK_SYNC" && msg.payload) {
      const tp = msg.payload;
      liveActorsCache = Array.isArray(tp.actors) ? tp.actors : [];
      if (rtcConnected && lastTrackingMeta) {
        const merged = { ...lastTrackingMeta, handDots: tp.handDots, inferMs: tp.inferMs };
        if (activeTab === "cal") {
          drawTrackingOverlayOnCanvas(calOverlayCanvas, calOverlayCtx, merged, tp.actors, false);
        } else {
          drawTrackingOverlayOnCanvas(cameraOverlayCanvas, cameraOverlayCtx, merged, tp.actors, true);
        }
      }
      renderActorDots(tp.actors);
      return;
    }

    if (msg.type !== "STATE_SYNC") return;
    const s = msg.payload;
    if ((msg.role || s.role) !== "backdrop") return;

    lastBackdropSeenMs = performance.now();
    if (s.version !== STAGE_VERSION) {
      backdropDot.className = "dot warn";
      backdropStatus.textContent = "จอฉากหลัง: เวอร์ชันเก่า (กดปุ่มเปิดจอฉากหลังเพื่ออัปเดต)";
    } else {
      backdropDot.className = "dot ok";
      const fpsLabel = s.fps ? ` (${s.fps} fps)` : "";
      backdropStatus.textContent = `จอฉากหลัง: เชื่อมต่อแล้ว${fpsLabel}`;
    }

    if (!rtcConnected && s.tracking?.videoReady && performance.now() - lastRtcRequestMs > 2500) {
      lastRtcRequestMs = performance.now();
      send({ type: "RTC_REQUEST_STREAM", opSessionId: OP_SESSION_ID });
    }

    activeCueId = s.activeCueId;
    isBlackout = Boolean(s.isBlackout);
    updateLocalCueHighlight();

    document.getElementById("toggle-keystone-btn").classList.toggle("active", Boolean(s.calibrationActive));
    document.getElementById("ms-proj-overlay-btn")?.classList.toggle("active", Boolean(s.calibrationActive));
    zonesProjOverlayBtn?.classList.toggle("active", Boolean(s.calibrationActive));

    if (s.mappingState && mappingStudio) {
      mappingStudio.receiveMappingFromBackdrop(s.mappingState);
      if (zonePresetBadge) {
        zonePresetBadge.textContent =
          s.mappingState.preset === "stage_fullscreen_cue" ? "Full Cue Backdrop" : "3-Object Stage";
      }
      document.querySelectorAll("[data-quick-preset]").forEach((b) => {
        b.classList.toggle("active", b.dataset.quickPreset === s.mappingState.preset);
      });
    }
    if (s.timelineState && mappingStudio) {
      mappingStudio.receiveTimelineStateFromBackdrop(s.timelineState);
    } else if (s.timeline && mappingStudio) {
      mappingStudio.receiveTimelineClock(s.timeline);
    }
    if (s.fx) {
      if (typeof s.fx.dimmer === "number") liveDimmerVal = s.fx.dimmer;
      if (typeof s.fx.sceneTension === "number") liveSceneTension = s.fx.sceneTension;
    }
    if (Array.isArray(s.actors)) {
      liveActorsCache = s.actors;
    }

    if (s.fx) {
      toggleTestGridBtn?.classList.toggle("active", Boolean(s.fx.showTestGrid));
      zonesTestGridBtn?.classList.toggle("active", Boolean(s.fx.showTestGrid));
      if (typeof s.fx.sceneTension === "number" && document.activeElement !== tensionSlider) {
        const tp = Math.round(s.fx.sceneTension * 100);
        if (tensionSlider) tensionSlider.value = String(tp);
        if (tensionVal) tensionVal.textContent = `${tp}%`;
        if (tensionBadge) tensionBadge.textContent = `${tp}%`;
      }
      if (typeof s.fx.waterSafe === "boolean" && waterSafeBtn) {
        liveWaterSafe = s.fx.waterSafe;
        waterSafeBtn.classList.toggle("active", liveWaterSafe);
        waterSafeBtn.textContent = liveWaterSafe
          ? "Q06 ตรวจน้ำ: ✓ NOT DETECTED (ปลอม)"
          : "Q06 ตรวจน้ำ: กำลังสแกน...";
      }
      if (s.fx.faceSpot) {
        liveFaceGuide = Boolean(s.fx.faceSpot.showGuide);
        if (faceGuideBtn) {
          faceGuideBtn.classList.toggle("active", liveFaceGuide);
          faceGuideBtn.textContent = liveFaceGuide ? "เส้นเล็ง Q07: เปิด" : "เส้นเล็ง Q07: ปิด";
        }
        if (faceXSlider && document.activeElement !== faceXSlider) {
          faceXSlider.value = String(Math.round((s.fx.faceSpot.x ?? 0.5) * 100));
        }
        if (faceYSlider && document.activeElement !== faceYSlider) {
          faceYSlider.value = String(Math.round((s.fx.faceSpot.y ?? 0.48) * 100));
        }
        if (faceScaleSlider && document.activeElement !== faceScaleSlider) {
          faceScaleSlider.value = String(Math.round((s.fx.faceSpot.scale ?? 1.0) * 100));
        }
      }
      document.querySelectorAll("[data-transition-mode]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.transitionMode === s.fx.transitionMode);
      });
      cutStrobeBtn.classList.toggle("active", Boolean(s.fx.cutStrobeActive));
      cutStrobeBtn.textContent = s.fx.cutStrobeActive ? "ตัดสลับอัตโนมัติ: เปิด" : "ตัดสลับอัตโนมัติ";
      if (preshowTitleBtn && typeof s.fx.preshowTitleVisible === "boolean") {
        preshowTitleBtn.classList.toggle("active", s.fx.preshowTitleVisible);
        preshowTitleBtn.textContent = s.fx.preshowTitleVisible ? "ชื่อ Q00: เปิด" : "ชื่อ Q00: ปิด";
      }
      if (preshowBgmBtn && typeof s.fx.preshowBgmEnabled === "boolean") {
        preshowBgmBtn.classList.toggle("active", s.fx.preshowBgmEnabled);
        preshowBgmBtn.textContent = s.fx.preshowBgmEnabled ? "เพลง Q00: เปิด" : "เพลง Q00: ปิด";
      }
      if (countdownBeepBtn && typeof s.fx.countdownBeepEnabled === "boolean") {
        countdownBeepBtn.classList.toggle("active", s.fx.countdownBeepEnabled);
        countdownBeepBtn.textContent = s.fx.countdownBeepEnabled ? "เสียง SFX ข่าว: เปิด" : "เสียง SFX ข่าว: ปิด";
      }
      if (typeof s.fx.cutStrobeRateHz === "number" && document.activeElement !== cutRateSlider) {
        cutRateSlider.value = String(s.fx.cutStrobeRateHz);
        cutRateVal.textContent = `${s.fx.cutStrobeRateHz.toFixed(1)} Hz`;
      }
    }

    // Video State & PGM Monitor Mirror
    const v = s.video;
    const visOpacity = isBlackout ? 0 : (s.fx?.dimmer ?? 1);
    if (v && v.hasVideo && v.src) {
      if (lastPreviewSrc !== v.src) {
        monitorLiveVid.src = v.src;
        lastPreviewSrc = v.src;
      }
      monitorLiveVid.style.opacity = String(visOpacity);
      monitorLiveImg.style.opacity = "0";

      if (Number.isFinite(v.currentTime) && Math.abs(monitorLiveVid.currentTime - v.currentTime) > 0.35) {
        try { monitorLiveVid.currentTime = v.currentTime; } catch (_) {}
      }
      if (v.paused && !monitorLiveVid.paused) monitorLiveVid.pause();
      else if (!v.paused && monitorLiveVid.paused && visOpacity > 0.01) {
        monitorLiveVid.play().catch(() => {});
      }

      videoStatusDot.className = v.livingHoldActive ? "dot ok" : v.paused ? "dot warn" : "dot ok";
      videoStatusText.textContent = v.livingHoldActive
        ? "จบคลิป · ค้างแบบมีชีวิต"
        : v.ended
        ? "จบคลิป (ค้าง)"
        : v.paused
        ? "หยุดค้าง (FREEZE)"
        : "กำลังเล่น";
      videoTimeLabel.textContent = `${formatSec(v.currentTime)} / ${formatSec(v.duration)}`;
      videoTogglePauseBtn.textContent = v.paused ? "เล่นต่อ (Play) [P]" : "หยุดค้าง (Freeze) [P]";
      videoTogglePauseBtn.classList.toggle("active", v.paused);
      videoTogglePauseBtn.disabled = false;
      videoRestartBtn.disabled = false;

      if (!isDraggingSeek && v.duration > 0) {
        videoSeekSlider.max = String(v.duration.toFixed(1));
        videoSeekSlider.value = String(v.currentTime.toFixed(1));
      }
      videoSeekSlider.disabled = false;
    } else if (s.activeMediaSrc) {
      if (lastPreviewSrc !== s.activeMediaSrc) {
        monitorLiveImg.src = s.activeMediaSrc;
        lastPreviewSrc = s.activeMediaSrc;
      }
      monitorLiveImg.style.opacity = String(visOpacity);
      monitorLiveVid.style.opacity = "0";
      if (!monitorLiveVid.paused) monitorLiveVid.pause();
    } else {
      monitorLiveImg.style.opacity = "0";
      monitorLiveVid.style.opacity = "0";
      if (!monitorLiveVid.paused) monitorLiveVid.pause();

      videoStatusDot.className = "dot";
      videoStatusText.textContent = "ไม่มีวิดีโอในคิวนี้";
      videoTimeLabel.textContent = "--:-- / --:--";
      videoTogglePauseBtn.disabled = true;
      videoRestartBtn.disabled = true;
      videoSeekSlider.disabled = true;
    }

    if (videoLiveZoomBtn) {
      videoLiveZoomBtn.classList.toggle("active", Boolean(s.liveBroadcastActive || s.liveZoomRunning));
      videoLiveZoomBtn.textContent = s.liveZoomRunning
        ? "กำลังซูมเข้าไลฟ์สด..."
        : s.liveBroadcastActive
        ? "อยู่ในช่องข่าวไลฟ์สดแล้ว (กด Z ซ้ำ)"
        : "ซูมเข้าข่าวไลฟ์สด [Z]";
    }

    if (v && v.frozenTime !== null && v.frozenTime !== undefined) {
      videoResumeFrozenBtn.disabled = false;
      frozenTimeBadge.textContent = `ค้างไว้ ${formatSec(v.frozenTime)}`;
    } else {
      videoResumeFrozenBtn.disabled = true;
      frozenTimeBadge.textContent = "ยังไม่ค้าง";
    }

    if (footerSyncInfo) {
      const cue = CUES.find((c) => c.id === activeCueId);
      footerSyncInfo.textContent = `เชื่อมต่อจอฉากหลังแล้ว · ${cue?.code || ""} ${cue?.name || ""}`;
    }

    // Camera & Tracking UI
    if (s.tracking) lastTrackingMeta = s.tracking;
    if (rtcConnected && s.tracking) {
      const fxTransform = `scale(${s.tracking.flipX ? -1 : 1}, ${s.tracking.flipY ? -1 : 1})`;
      cameraFeedVideo.style.transform = fxTransform;
      calCamVideo.style.transform = fxTransform;

      if (activeTab === "cal") {
        drawTrackingOverlayOnCanvas(calOverlayCanvas, calOverlayCtx, s.tracking, s.actors, false);
      } else {
        drawTrackingOverlayOnCanvas(cameraOverlayCanvas, cameraOverlayCtx, s.tracking, s.actors, true);
      }

      const modeName = MODE_LABELS[s.tracking.mode] || "";
      const perfTag = s.tracking.inferMs ? ` · ${s.tracking.inferMs}ms` : "";
      camStatusHint.textContent = `สด · ${modeName}${perfTag}`;
    } else if (s.tracking?.cameraError) {
      cameraFeedVideo.style.display = "none";
      cameraPlaceholder.style.display = "block";
      cameraPlaceholder.textContent = s.tracking.cameraError;
      calCamVideo.style.display = "none";
      calCamPlaceholder.style.display = "flex";
      calCamPlaceholder.textContent = s.tracking.cameraError;
      camStatusHint.textContent = "ไม่มีสัญญาณ";
    }

    if (s.tracking && Array.isArray(s.tracking.cameras)) {
      const camKey = s.tracking.cameras.map((c) => `${c.deviceId}:${c.label}`).join("|");
      if (camKey !== lastCameraKey) {
        lastCameraKey = camKey;
        const currentVal = s.tracking.selectedDeviceId || "";
        cameraSelect.innerHTML = `<option value="">กล้องเริ่มต้น (อัตโนมัติ)</option>`;
        for (const cam of s.tracking.cameras) {
          const opt = document.createElement("option");
          opt.value = cam.deviceId;
          opt.textContent = cam.label;
          if (cam.deviceId === currentVal) opt.selected = true;
          cameraSelect.appendChild(opt);
        }
      }
    }

    if (s.tracking) {
      document.querySelectorAll("[data-track-mode]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.trackMode === s.tracking.mode);
      });
      document.getElementById("flip-x-btn").classList.toggle("active", Boolean(s.tracking.flipX));
      document.getElementById("flip-y-btn").classList.toggle("active", Boolean(s.tracking.flipY));
      const modeLabel = MODE_LABELS[s.tracking.mode] || s.tracking.mode;
      actorSummaryEl.textContent =
        s.tracking.mode === "off"
          ? "ปิดการจับโมเดล AI (Standby)"
          : `ตรวจพบ ${s.tracking.actorCount} เป้าหมาย · ${modeLabel}`;
      if (activeModelBadge) activeModelBadge.textContent = modeLabel;

      if (typeof s.tracking.roiTop === "number" && document.activeElement !== roiTopSlider) {
        const pct = Math.round(s.tracking.roiTop * 100);
        roiTopSlider.value = String(pct);
        roiTopVal.textContent = `${pct}%`;
      }
      if (s.tracking.targetRgb && colorSwatch) {
        const { r, g, b } = s.tracking.targetRgb;
        colorSwatch.style.background = `rgb(${r}, ${g}, ${b})`;
      }
      if (Array.isArray(s.tracking.cameraQuad) && s.tracking.cameraQuad.length === 4 && calDraggingIdx === -1) {
        calQuad = s.tracking.cameraQuad.map((p) => ({ x: p.x, y: p.y }));
        if (activeTab === "cal") renderCalOverlay();
      }
      if (typeof s.tracking.clipOutsideQuad === "boolean") {
        calClipOutside = s.tracking.clipOutsideQuad;
        calClipBtn.textContent = calClipOutside ? "กรองเฉพาะในกรอบ: เปิด" : "กรองเฉพาะในกรอบ: ปิด";
        calClipBtn.classList.toggle("active", calClipOutside);
      }
    }

    renderActorDots(s.actors);

    if (Array.isArray(s.logs)) {
      logBoxEl.innerHTML = s.logs
        .map(
          (entry) =>
            `<div class="log-entry"><span>[${entry.time}]</span> <span class="log-tag">[${entry.tag}]</span> ${entry.summary}</div>`
        )
        .join("");
    }
  };

  function renderActorDots(actors) {
    monitorActorsEl.innerHTML = "";
    calMappedGrid.innerHTML = "";
    for (const a of actors || []) {
      const pxPct = (a.x / CFG.stage.width) * 100;
      const pyPct = (a.y / CFG.stage.height) * 100;

      const dot = document.createElement("div");
      dot.className = "actor-dot";
      dot.style.left = `${pxPct}%`;
      dot.style.top = `${pyPct}%`;
      monitorActorsEl.appendChild(dot);

      const calDot = document.createElement("div");
      calDot.className = "actor-dot";
      calDot.style.left = `${pxPct}%`;
      calDot.style.top = `${pyPct}%`;
      calMappedGrid.appendChild(calDot);
    }

    if (actors && actors.length > 0) {
      const a0 = actors[0];
      calMappedReadout.textContent = `X: ${Math.round((a0.x / CFG.stage.width) * 100)}%  Y: ${Math.round(
        (a0.y / CFG.stage.height) * 100
      )}%`;
    } else {
      calMappedReadout.textContent = "X: --  Y: --";
    }
  }

  setInterval(() => {
    const now = performance.now();
    if (now - lastBackdropSeenMs > 1400) {
      backdropDot.className = "dot err";
      backdropStatus.textContent = "จอฉากหลัง: ยังไม่เชื่อมต่อ";
      send({ type: "REQUEST_SYNC", opSessionId: OP_SESSION_ID });
    }
  }, 900);

  // Initialize 4-Region Independent Projection Mapping Studio & Master Timeline
  if (window.SV_STUDIO_UI && window.SV_MAPPING && window.SV_TIMELINE && window.SV_CONTENT && window.SV_COMPOSITOR) {
    mappingStudio = new window.SV_STUDIO_UI.MappingStudioUI({
      cfg: CFG,
      send,
      getBackdropConnected: () => performance.now() - lastBackdropSeenMs <= 1800,
      getCueState: () => ({
        tension: liveSceneTension,
        waterSafe: liveWaterSafe,
        dimmer: liveDimmerVal,
        isBlackout,
        actors: liveActorsCache.map((a) => ({
          x: (a.x || 0) / (CFG.stage.width || 1280),
          y: (a.y || 0) / (CFG.stage.height || 720),
          speed: 0.25
        }))
      })
    });
    // Mirror active cue's REAL wing & backdrop MP4 videos inside Mapping Studio preview
    mappingStudio.contentPool.cueAutoRenderer = (ctx, w, h, groupId, opts) => {
      const cue = CUES.find((c) => c.id === activeCueId) || CUES[0];
      const fitMode = opts?.fitMode || "contain";
      const drawPoolVideo = (src, mirrorX = false) => {
        if (!src) return false;
        const entry = mappingStudio.contentPool.getMedia(src);
        if (entry.type === "video") {
          mappingStudio.contentPool.syncVideoToClock(
            entry,
            opts?.sampleTime || 0,
            Boolean(opts?.playing),
            opts?.playbackRate || 1,
            true
          );
          if (entry.el.readyState >= 2) {
            ctx.save();
            if (mirrorX) {
              ctx.translate(w, 0);
              ctx.scale(-1, 1);
            }
            window.SV_CONTENT.drawFittedMedia(ctx, entry.el, w, h, fitMode);
            ctx.restore();
            return true;
          }
        } else if (entry.el.complete && entry.el.naturalWidth > 0) {
          window.SV_CONTENT.drawFittedMedia(ctx, entry.el, w, h, fitMode);
          return true;
        }
        return false;
      };

      if (groupId === "left") {
        if (drawPoolVideo(cue?.leftMediaSrc, false)) return;
        if (cue?.sceneVisual) {
          window.SV_CONTENT.drawWaterVeins(ctx, w, h, opts?.sampleTime || 0, opts);
          return;
        }
      } else if (groupId === "right") {
        if (drawPoolVideo(cue?.rightMediaSrc, Boolean(cue?.rightMirror))) return;
        if (cue?.sceneVisual) {
          window.SV_CONTENT.drawECGTelemetry(ctx, w, h, opts?.sampleTime || 0, opts);
          return;
        }
      } else if (groupId === "center") {
        if (drawPoolVideo(cue?.platformMediaSrc, false)) return;
        if (cue?.sceneVisual) {
          window.SV_CONTENT.drawWaterVeins(ctx, w, h, opts?.sampleTime || 0, opts);
          return;
        }
      } else if (groupId === "background") {
        if (monitorLiveVid && monitorLiveVid.readyState >= 2 && parseFloat(monitorLiveVid.style.opacity || "0") > 0.05) {
          window.SV_CONTENT.drawFittedMedia(ctx, monitorLiveVid, w, h, fitMode);
          return;
        }
        if (monitorLiveImg && monitorLiveImg.complete && monitorLiveImg.naturalWidth > 0 && parseFloat(monitorLiveImg.style.opacity || "0") > 0.05) {
          window.SV_CONTENT.drawFittedMedia(ctx, monitorLiveImg, w, h, fitMode);
          return;
        }
        if (drawPoolVideo(cue?.mediaSrc, false)) return;
      }
      window.SV_CONTENT.drawAtmosphericParticles(ctx, w, h, opts?.sampleTime || 0, opts);
    };
  }

  updateLocalCueHighlight();
  send({ type: "REQUEST_SYNC", opSessionId: OP_SESSION_ID });
})();
