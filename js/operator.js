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
  const videoResumeFrozenBtn = document.getElementById("video-resume-frozen-btn");
  const frozenTimeBadge = document.getElementById("frozen-time-badge");
  const cutStrobeBtn = document.getElementById("cut-strobe-btn");
  const cutHoldBtn = document.getElementById("cut-hold-btn");
  const cutRateSlider = document.getElementById("cut-rate-slider");
  const cutRateVal = document.getElementById("cut-rate-val");

  // Workspace tabs & 4-Corner Camera Calibration DOM
  const tabLiveBtn = document.getElementById("tab-live-btn");
  const tabCalBtn = document.getElementById("tab-cal-btn");
  const liveWorkspace = document.getElementById("live-workspace");
  const calWorkspace = document.getElementById("cal-workspace");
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
    const isCal = tabName === "cal";
    liveWorkspace.classList.toggle("hidden", isCal);
    calWorkspace.classList.toggle("hidden", !isCal);
    tabLiveBtn.classList.toggle("active", !isCal);
    tabCalBtn.classList.toggle("active", isCal);
    if (isCal) renderCalOverlay();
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
  tabCalBtn.addEventListener("click", () => setActiveTab("cal"));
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

    if (s.fx) {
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
