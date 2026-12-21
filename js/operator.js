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
  const zonesProjOverlayBtn = document.getElementById("zones-proj-overlay-btn");
  const zoneEnBtns = {
    center: document.getElementById("zone-en-center"),
    left: document.getElementById("zone-en-left"),
    right: document.getElementById("zone-en-right"),
    platform: document.getElementById("zone-en-platform")
  };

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
  let zoneState = JSON.parse(
    JSON.stringify({
      preset: "pearly_3zone",
      activeZoneId: "center",
      editMode: "corners",
      zones: CFG.zonePresets?.pearly_3zone?.zones || {}
    })
  );
  let zoneHandleEls = [];
  let zoneDragging = null; // { zoneId, mode, idx }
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
    if (isZones) renderZoneEditor();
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
  function bilerpQuad(corners, u, v) {
    const topX = corners[0].x + (corners[1].x - corners[0].x) * u;
    const topY = corners[0].y + (corners[1].y - corners[0].y) * u;
    const botX = corners[3].x + (corners[2].x - corners[3].x) * u;
    const botY = corners[3].y + (corners[2].y - corners[3].y) * u;
    return { x: topX + (botX - topX) * v, y: topY + (botY - topY) * v };
  }

  function screenToZoneLocalApprox(corners, sx, sy) {
    // Bounding-box inverse approximation for smooth Operator-side mask dragging
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const u = Math.max(0, Math.min(1, (sx - minX) / Math.max(1e-4, maxX - minX)));
    const v = Math.max(0, Math.min(1, (sy - minY) / Math.max(1e-4, maxY - minY)));
    return { x: u, y: v };
  }

  function syncZoneButtonsUI() {
    if (zonePresetBadge) {
      const pName = CFG.zonePresets?.[zoneState.preset]?.name;
      zonePresetBadge.textContent = pName || "แบบ 2 · ปีกซ้าย-ขวา";
    }
    if (zoneActiveTag) zoneActiveTag.textContent = ZONE_LABELS[zoneState.activeZoneId] || "CENTER";
    document.querySelectorAll("[data-select-zone]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.selectZone === zoneState.activeZoneId);
    });
    document.querySelectorAll("[data-zone-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.zoneMode === zoneState.editMode);
    });
    document.querySelectorAll("[data-quick-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.quickPreset === zoneState.preset);
    });
    document.getElementById("preset-pearly-btn")?.classList.toggle("btn-primary", zoneState.preset === "pearly_3zone");
    document.getElementById("preset-raised-btn")?.classList.toggle("btn-primary", zoneState.preset === "raised_stage");
    document.getElementById("preset-hybrid-btn")?.classList.toggle("btn-primary", zoneState.preset === "hybrid_stage");
    document.getElementById("preset-single-btn")?.classList.toggle("btn-primary", zoneState.preset === "single_full");

    for (const zid of ZONE_IDS) {
      const btn = zoneEnBtns[zid];
      const z = zoneState.zones?.[zid];
      if (!btn || !z) continue;
      const lbl = zid === "center" ? "Center" : zid === "left" ? "ปีกซ้าย" : zid === "right" ? "ปีกขวา" : "แท่นยกพื้น";
      btn.classList.toggle("active", Boolean(z.enabled));
      btn.textContent = `${lbl}: ${z.enabled ? "เปิด" : "ปิด"}`;
    }
  }

  function renderZoneEditor() {
    if (!zoneEditorBox || !zoneEditorSvg || !zoneState.zones) return;
    syncZoneButtonsUI();

    const rect = zoneEditorBox.getBoundingClientRect();
    const w = rect.width || 640;
    const h = rect.height || 360;

    let markup = "";
    for (const zid of ZONE_IDS) {
      const z = zoneState.zones[zid];
      if (!z || !Array.isArray(z.corners)) continue;
      const col = ZONE_COLORS[zid] || "#38bdf8";
      const isAct = zid === zoneState.activeZoneId;
      const pts = z.corners.map((c) => [c.x * w, c.y * h]);
      const ptsStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
      markup += `<polygon data-zpick="${zid}" points="${ptsStr}" fill="${col}" fill-opacity="${!z.enabled ? 0.03 : isAct ? 0.16 : 0.06}" stroke="${col}" stroke-opacity="${!z.enabled ? 0.25 : isAct ? 0.98 : 0.48}" stroke-width="${isAct ? 2.4 : 1.3}" stroke-dasharray="${isAct ? "" : "5 4"}" style="pointer-events:auto;cursor:pointer;" />`;

      if (Array.isArray(z.mask) && z.mask.length >= 3) {
        const mPts = z.mask.map((p) => {
          const mapped = bilerpQuad(z.corners, p.x, p.y);
          return [mapped.x * w, mapped.y * h];
        });
        const mStr = mPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        markup += `<polygon points="${mStr}" fill="none" stroke="${isAct && zoneState.editMode === "mask" ? "#facc15" : col}" stroke-opacity="${isAct ? 0.9 : 0.4}" stroke-width="${isAct && zoneState.editMode === "mask" ? 2.4 : 1.1}" stroke-dasharray="4 3" style="pointer-events:none;" />`;
      }

      const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
      const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
      markup += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" fill="${col}" fill-opacity="${z.enabled ? 0.95 : 0.4}" font-size="11" font-family="monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="pointer-events:none;">${ZONE_LABELS[zid]}${z.enabled ? "" : " (OFF)"}</text>`;
    }

    zoneEditorSvg.innerHTML = markup;
    zoneEditorSvg.querySelectorAll("polygon[data-zpick]").forEach((poly) => {
      poly.addEventListener("pointerdown", (ev) => {
        const zid = poly.getAttribute("data-zpick");
        if (zid && zid !== zoneState.activeZoneId) {
          ev.stopPropagation();
          zoneState.activeZoneId = zid;
          zoneSelectedIdx = 0;
          send({ type: "SET_ACTIVE_ZONE", zoneId: zid });
          renderZoneEditor();
        }
      });
    });

    // Rebuild draggable handles for active zone
    for (const hEl of zoneHandleEls) hEl.remove();
    zoneHandleEls = [];

    const activeZ = zoneState.zones[zoneState.activeZoneId];
    if (!activeZ) return;
    const isMask = zoneState.editMode === "mask";
    const list = isMask ? activeZ.mask : activeZ.corners;
    const col = isMask ? "#facc15" : ZONE_COLORS[zoneState.activeZoneId] || "#38bdf8";

    list.forEach((pt, idx) => {
      const el = document.createElement("div");
      el.className = "zone-handle" + (idx === zoneSelectedIdx ? " selected" : "");
      el.textContent = isMask ? `M${idx + 1}` : CAL_LABELS[idx];
      el.style.borderColor = col;
      el.style.color = col;

      const pos = isMask ? bilerpQuad(activeZ.corners, pt.x, pt.y) : pt;
      el.style.left = `${(pos.x * 100).toFixed(2)}%`;
      el.style.top = `${(pos.y * 100).toFixed(2)}%`;

      el.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        zoneDragging = { zoneId: zoneState.activeZoneId, mode: zoneState.editMode, idx };
        zoneSelectedIdx = idx;
        el.setPointerCapture(ev.pointerId);
        renderZoneEditor();
      });

      el.addEventListener("pointermove", (ev) => {
        if (!zoneDragging || zoneDragging.idx !== idx || zoneDragging.zoneId !== zoneState.activeZoneId) return;
        const r = zoneEditorBox.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const nx = Math.max(-0.15, Math.min(1.15, (ev.clientX - r.left) / r.width));
        const ny = Math.max(-0.15, Math.min(1.15, (ev.clientY - r.top) / r.height));
        if (zoneDragging.mode === "corners") {
          activeZ.corners[idx] = { x: nx, y: ny };
          send({ type: "SET_ZONE_CORNERS", zoneId: zoneState.activeZoneId, corners: activeZ.corners });
        } else {
          activeZ.mask[idx] = screenToZoneLocalApprox(activeZ.corners, nx, ny);
          send({ type: "SET_ZONE_MASK", zoneId: zoneState.activeZoneId, mask: activeZ.mask });
        }
        renderZoneEditor();
      });

      const endDrag = () => {
        if (zoneDragging && zoneDragging.idx === idx) {
          zoneDragging = null;
        }
      };
      el.addEventListener("pointerup", endDrag);
      el.addEventListener("pointercancel", endDrag);

      zoneEditorBox.appendChild(el);
      zoneHandleEls.push(el);
    });
  }

  // Wire Multi-Zone Studio Controls
  document.querySelectorAll("[data-quick-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      send({ type: "SET_ZONE_PRESET", preset: btn.dataset.quickPreset });
    });
  });
  document.getElementById("preset-pearly-btn")?.addEventListener("click", () => {
    send({ type: "SET_ZONE_PRESET", preset: "pearly_3zone" });
  });
  document.getElementById("preset-raised-btn")?.addEventListener("click", () => {
    send({ type: "SET_ZONE_PRESET", preset: "raised_stage" });
  });
  document.getElementById("preset-hybrid-btn")?.addEventListener("click", () => {
    send({ type: "SET_ZONE_PRESET", preset: "hybrid_stage" });
  });
  document.getElementById("preset-single-btn")?.addEventListener("click", () => {
    send({ type: "SET_ZONE_PRESET", preset: "single_full" });
  });
  toggleTestGridBtn?.addEventListener("click", () => send({ type: "TOGGLE_TEST_GRID" }));
  zonesTestGridBtn?.addEventListener("click", () => send({ type: "TOGGLE_TEST_GRID" }));
  zonesProjOverlayBtn?.addEventListener("click", () => send({ type: "TOGGLE_CALIBRATION" }));

  document.querySelectorAll("[data-select-zone]").forEach((btn) => {
    btn.addEventListener("click", () => {
      zoneState.activeZoneId = btn.dataset.selectZone;
      zoneSelectedIdx = 0;
      send({ type: "SET_ACTIVE_ZONE", zoneId: zoneState.activeZoneId });
      renderZoneEditor();
    });
  });

  document.querySelectorAll("[data-zone-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      zoneState.editMode = btn.dataset.zoneMode;
      zoneSelectedIdx = 0;
      send({ type: "SET_ZONE_EDIT_MODE", mode: zoneState.editMode });
      renderZoneEditor();
    });
  });

  for (const zid of ZONE_IDS) {
    zoneEnBtns[zid]?.addEventListener("click", () => {
      const z = zoneState.zones?.[zid];
      const next = !(z?.enabled ?? true);
      if (z) z.enabled = next;
      send({ type: "SET_ZONE_ENABLED", zoneId: zid, enabled: next });
      syncZoneButtonsUI();
      if (activeTab === "zones") renderZoneEditor();
    });
  }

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
    if (activeTab === "zones") renderZoneEditor();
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

    if (msg.type === "TRACK_SYNC" && msg.payload) {
      const tp = msg.payload;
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
    zonesProjOverlayBtn?.classList.toggle("active", Boolean(s.calibrationActive));

    if (s.zoneState && !zoneDragging) {
      zoneState = s.zoneState;
      syncZoneButtonsUI();
      if (activeTab === "zones") renderZoneEditor();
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

  updateLocalCueHighlight();
  send({ type: "REQUEST_SYNC", opSessionId: OP_SESSION_ID });
})();
