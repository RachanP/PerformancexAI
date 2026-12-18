/**
 * Silenced Voices — Main Floor Projection App (p5.js + ml5.js + Keystone + ROS)
 * Designed for Extended Display / TV / Floor Projector on pure #000000 background.
 */
(function () {
  const CFG = window.SV_CONFIG;
  const STAGE_W = CFG.stage.width;
  const STAGE_H = CFG.stage.height;

  let keystone = null;
  let tracker = null;
  let rosBridge = null;
  let scenes = {};

  let activeSceneId = 1;
  let prevSceneId = 1;
  let transitionProgress = 1.0;
  let isBlackout = false;
  let blackoutAlpha = 0.0; // 0 = visible, 1 = full blackout
  let showDebug = false;
  let lastMouseMoveMs = performance.now();
  let lastSyncMs = 0;

  const channel =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CFG.channelName) : null;

  // DOM refs
  const wrapperEl = document.getElementById("stage-wrapper");
  const containerEl = document.getElementById("stage-container");
  const keystoneOverlayEl = document.getElementById("keystone-overlay");
  const keystoneSvgEl = document.getElementById("keystone-svg");
  const debugHudEl = document.getElementById("debug-hud");
  const debugVideoCanvas = document.getElementById("debug-video-canvas");
  const toastEl = document.getElementById("cue-toast");

  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  function switchScene(sceneId, fromBroadcast = false) {
    if (!scenes[sceneId]) return;
    isBlackout = false;
    if (sceneId !== activeSceneId) {
      prevSceneId = activeSceneId;
      activeSceneId = sceneId;
      transitionProgress = 0.0;
      scenes[sceneId].onEnter();
    }
    const meta = CFG.scenes[sceneId];
    rosBridge.triggerSceneCue(sceneId, meta);
    showToast(`CUE ${sceneId}: ${meta.name}`);
    if (!fromBroadcast) broadcastState();
  }

  function toggleBlackout(forceState) {
    isBlackout = typeof forceState === "boolean" ? forceState : !isBlackout;
    rosBridge.triggerBlackout(isBlackout);
    showToast(isBlackout ? "BLACKOUT ON" : `RESUME CUE ${activeSceneId}`);
    broadcastState();
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function toggleDebug() {
    showDebug = !showDebug;
    debugHudEl.classList.toggle("visible", showDebug);
    showToast(showDebug ? "Debug HUD: ON" : "Debug HUD: OFF");
  }

  function broadcastState() {
    if (!channel) return;
    channel.postMessage({
      type: "STATE_SYNC",
      role: "floor",
      payload: {
        role: "floor",
        activeSceneId,
        isBlackout,
        calibrationActive: keystone ? keystone.active : false,
        cornersNorm: keystone ? keystone.cornersNorm : null,
        tracking: tracker ? tracker.getStatusSummary() : null,
        actors: tracker
          ? tracker.actors.map((a) => ({
              x: Math.round(a.x),
              y: Math.round(a.y),
              source: a.source
            }))
          : [],
        ros: rosBridge ? rosBridge.getState() : null
      }
    });
  }

  // Listen to commands from Operator Console (operator.html)
  if (channel) {
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || !msg.type) return;
      switch (msg.type) {
        case "SET_SCENE":
          switchScene(Number(msg.sceneId), true);
          break;
        case "TOGGLE_BLACKOUT":
          toggleBlackout(msg.value);
          break;
        case "SET_TRACKING_MODE":
          tracker?.setMode(msg.mode);
          showToast(`Tracking: ${msg.mode}`);
          break;
        case "TOGGLE_FLIP_X":
          tracker?.toggleFlipX();
          break;
        case "TOGGLE_FLIP_Y":
          tracker?.toggleFlipY();
          break;
        case "TOGGLE_CALIBRATION":
          if (keystone) {
            const on = typeof msg.value === "boolean" ? msg.value : !keystone.active;
            keystone.setActive(on);
          }
          break;
        case "RESET_KEYSTONE":
          keystone?.resetCorners();
          showToast("Keystone reset");
          break;
        case "SET_ROS_URL":
          rosBridge?.connect(msg.url);
          break;
        case "TRIGGER_ROBOT":
          rosBridge?.triggerRobotAction(msg.robotId, msg.action, msg.extra);
          break;
        case "REQUEST_SYNC":
          broadcastState();
          break;
      }
    };
  }

  // Global hotkeys
  window.addEventListener("keydown", (ev) => {
    const key = ev.key;

    // Fine-nudge selected corner when Keystone Calibration is active
    if (keystone && keystone.active) {
      const step = ev.shiftKey ? 10 : 2;
      if (key === "ArrowLeft") {
        ev.preventDefault();
        keystone.nudgeSelected(-step, 0);
        return;
      }
      if (key === "ArrowRight") {
        ev.preventDefault();
        keystone.nudgeSelected(step, 0);
        return;
      }
      if (key === "ArrowUp") {
        ev.preventDefault();
        keystone.nudgeSelected(0, -step);
        return;
      }
      if (key === "ArrowDown") {
        ev.preventDefault();
        keystone.nudgeSelected(0, step);
        return;
      }
      if (key === "Tab") {
        ev.preventDefault();
        keystone.selectCorner((keystone.selectedCorner + 1) % 4);
        return;
      }
      if (key === "Escape") {
        keystone.setActive(false);
        showToast("Calibration closed");
        return;
      }
    }

    if (key === "1") switchScene(1);
    else if (key === "2") switchScene(2);
    else if (key === "3") switchScene(3);
    else if (key === "b" || key === "B") toggleBlackout();
    else if (key === "c" || key === "C") {
      const active = keystone.toggle();
      showToast(active ? "Keystone Calibration: ON" : "Keystone Saved & Locked");
      broadcastState();
    } else if (key === "s" || key === "S") {
      keystone.saveCorners();
      showToast("Keystone corners saved");
    } else if (key === "r" || key === "R") {
      keystone.resetCorners();
      showToast("Keystone corners reset");
    } else if (key === "d" || key === "D") toggleDebug();
    else if (key === "f" || key === "F") toggleFullscreen();
    else if (key === "m" || key === "M") {
      const mode = tracker.cycleMode();
      showToast(`Tracking Mode: ${mode.toUpperCase()}`);
      broadcastState();
    } else if (key === "x" || key === "X") {
      const fx = tracker.toggleFlipX();
      showToast(`Camera Flip X: ${fx ? "ON" : "OFF"}`);
    } else if (key === "y" || key === "Y") {
      const fy = tracker.toggleFlipY();
      showToast(`Camera Flip Y: ${fy ? "ON" : "OFF"}`);
    }
  });

  window.addEventListener("pointermove", (ev) => {
    lastMouseMoveMs = performance.now();
    wrapperEl.classList.remove("hide-cursor");
    tracker?.handlePointerMove(ev.clientX, ev.clientY);
  });

  // p5.js Instance Mode so globals stay encapsulated
  new p5((p) => {
    p.setup = () => {
      const canvas = p.createCanvas(STAGE_W, STAGE_H);
      p.pixelDensity(1);
      canvas.parent(containerEl);
      p.frameRate(60);

      keystone = new window.KeystoneCalibrator({
        stageW: STAGE_W,
        stageH: STAGE_H,
        containerEl,
        overlayEl: keystoneOverlayEl,
        svgEl: keystoneSvgEl,
        storageKey: CFG.storageKeys.keystone,
        onChange: () => broadcastState()
      });

      tracker = new window.StageTracker(CFG, STAGE_W, STAGE_H, keystone);
      tracker.initCameraAndModel(p);

      rosBridge = new window.RosRobotBridge(CFG);
      rosBridge.connect();

      scenes = {
        1: new window.Scene1Scan(STAGE_W, STAGE_H, CFG),
        2: new window.Scene2Silenced(STAGE_W, STAGE_H, CFG),
        3: new window.Scene3Toxic(STAGE_W, STAGE_H, CFG)
      };

      scenes[1].onEnter();
      rosBridge.triggerSceneCue(1, CFG.scenes[1]);
      broadcastState();
    };

    p.draw = () => {
      const dt = Math.min(0.05, p.deltaTime / 1000 || 1 / 60);
      const timeSec = p.millis() / 1000;

      // Pure #000000 stage floor background
      p.background(0, 0, 0);

      const actors = tracker.update();
      rosBridge.publishTrackingSnapshot(actors, STAGE_W, STAGE_H);

      // Update transitions & blackout fade
      if (transitionProgress < 1.0) {
        transitionProgress = Math.min(1.0, transitionProgress + dt * 1.8);
      }
      const targetBlackout = isBlackout ? 1.0 : 0.0;
      blackoutAlpha += (targetBlackout - blackoutAlpha) * Math.min(1, dt * 8);
      const masterVisibility = 1.0 - blackoutAlpha;

      if (masterVisibility > 0.01) {
        if (transitionProgress < 1.0 && prevSceneId !== activeSceneId) {
          scenes[prevSceneId].draw(p, actors, dt, timeSec, (1 - transitionProgress) * masterVisibility);
          scenes[activeSceneId].draw(p, actors, dt, timeSec, transitionProgress * masterVisibility);
        } else {
          scenes[activeSceneId].draw(p, actors, dt, timeSec, masterVisibility);
        }
      }

      // Calibration helper grid inside warped canvas when Keystone mode is open
      if (keystone.active) {
        p.push();
        p.stroke(0, 255, 170, 95);
        p.strokeWeight(1);
        for (let i = 1; i < 8; i++) {
          const gx = (i / 8) * STAGE_W;
          p.line(gx, 0, gx, STAGE_H);
        }
        for (let j = 1; j < 6; j++) {
          const gy = (j / 6) * STAGE_H;
          p.line(0, gy, STAGE_W, gy);
        }
        p.noFill();
        p.stroke(0, 255, 170, 200);
        p.strokeWeight(3);
        p.rect(1.5, 1.5, STAGE_W - 3, STAGE_H - 3);
        p.pop();
      }

      // Auto-hide cursor on projection screen during performance
      if (!keystone.active && performance.now() - lastMouseMoveMs > 2500) {
        wrapperEl.classList.add("hide-cursor");
      }

      // Update optional Debug HUD & Operator Console broadcast
      if (showDebug) {
        updateDebugHUD(p.frameRate());
      }

      const now = performance.now();
      if (now - lastSyncMs > 120) {
        lastSyncMs = now;
        broadcastState();
      }
    };
  });

  function updateDebugHUD(fps) {
    const t = tracker.getStatusSummary();
    const r = rosBridge.getState();
    const sceneMeta = CFG.scenes[activeSceneId];

    document.getElementById("hud-fps").textContent = `${Math.round(fps)} fps`;
    document.getElementById("hud-scene").textContent = `${activeSceneId} (${sceneMeta.name})`;
    document.getElementById("hud-mode").textContent = t.mode.toUpperCase();
    document.getElementById("hud-model").textContent = t.modelReady
      ? "MoveNet Ready"
      : t.modelLoading
      ? "Loading MoveNet..."
      : t.cameraError || "Standby";
    document.getElementById("hud-actors").textContent = `${t.actorCount} detected`;
    document.getElementById("hud-flip").textContent = `X:${t.flipX ? "ON" : "OFF"} Y:${t.flipY ? "ON" : "OFF"}`;
    document.getElementById("hud-ros").textContent = `${r.status.toUpperCase()} (${r.url})`;

    tracker.drawDebugPreview(debugVideoCanvas);
  }
})();
